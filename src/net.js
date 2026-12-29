/* 纸上风云 V2.0 无服务器 WebRTC P2P 联机模块（国内 STUN + TURN 中继穿透 + 心跳保活） */

const PEERJS_CDN = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'
const PREFIX = 'paperbattle-v2-'

const ICE_SERVERS = [
  // 国内低延迟 STUN（解决 Google STUN 国内超时）
  { urls: 'stun:stun.qq.com:3478' },
  { urls: 'stun:stun.miwifi.com:3478' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
  // 公共 TURN 中继（解决校园网/手机4G/5G 对称 NAT 无法 P2P 打洞问题）
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  }
]

let peerLibPromise = null
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer)
  if (!peerLibPromise) {
    peerLibPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = PEERJS_CDN
      s.onload = () => window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS 加载失败'))
      s.onerror = () => reject(new Error('无法加载联机库，请检查网络'))
      document.head.appendChild(s)
    })
  }
  return peerLibPromise
}

function genRoomCode() {
  return 'PB' + String(1000 + Math.floor(Math.random() * 9000))
}

function friendlyError(err) {
  const msg = String(err?.message || err || '')
  if (err?.type === 'peer-unavailable' || msg.includes('Could not connect to peer')) {
    return '连接握手失败（可能房间已关闭、对方刷新了页面，或双方网络 NAT 限制，请重新点击加入）'
  }
  if (err?.type === 'unavailable-id') return '房间号冲突，请重新点击创建房间'
  if (err?.type === 'network' || err?.type === 'server-error') return '信令服务器暂时波动，请稍后重试'
  return msg || '未知网络错误'
}

export function createNetSession() {
  let peer = null
  let conn = null
  let pingTimer = null
  let lastPongAt = 0

  function stopPing() {
    clearInterval(pingTimer)
    pingTimer = null
  }

  function startPing(onPing) {
    stopPing()
    lastPongAt = performance.now()
    const sendOne = () => {
      if (!conn || !conn.open) return
      if (performance.now() - lastPongAt > 8500) {
        onPing?.(-1) // 超时
      }
      try { conn.send({ type: 'ping', t: performance.now() }) } catch {}
    }
    sendOne()
    pingTimer = setInterval(sendOne, 2500)
  }

  function close() {
    stopPing()
    try { conn?.close() } catch {}
    try { peer?.destroy() } catch {}
    conn = null
    peer = null
  }

  function send(data) {
    if (conn && conn.open) {
      conn.send(data)
      return true
    }
    return false
  }

  async function host({ onReady, onConnect, onMessage, onClose, onError, onWarn, onPing }) {
    close()
    try {
      const Peer = await loadPeerJS()
      const code = genRoomCode()
      peer = new Peer(PREFIX + code, {
        debug: 0,
        config: { iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 }
      })
      peer.on('open', () => {
        const url = new URL(window.location.href)
        url.searchParams.set('room', code)
        onReady?.({ code, inviteUrl: url.toString() })
      })
      peer.on('connection', incoming => {
        if (conn && conn.open) { incoming.close(); return }
        conn = incoming
        conn.on('open', () => {
          startPing(onPing)
          onConnect?.()
        })
        conn.on('data', data => {
          if (data?.type === 'ping') {
            try { conn.send({ type: 'pong', t: data.t }) } catch {}
            return
          }
          if (data?.type === 'pong') {
            lastPongAt = performance.now()
            onPing?.(Math.max(1, Math.round(lastPongAt - data.t)))
            return
          }
          onMessage?.(data)
        })
        conn.on('close', () => {
          stopPing()
          conn = null
          onClose?.()
        })
        conn.on('error', err => {
          onWarn?.(friendlyError(err))
        })
      })
      peer.on('error', err => {
        // 房主端遇到单个访客连接失败（peer-unavailable）不销毁房间，继续等待好友重连！
        if (err?.type === 'peer-unavailable' && peer && !peer.destroyed) {
          onWarn?.('有好友尝试加入但握手超时，房间仍开启，请让好友刷新或重新点加入！')
          return
        }
        onError?.(new Error(friendlyError(err)))
      })
    } catch (err) {
      onError?.(new Error(friendlyError(err)))
    }
  }

  async function join(rawCode, { onConnect, onMessage, onClose, onError, onPing }) {
    close()
    const code = String(rawCode || '').trim().toUpperCase()
    if (!code) { onError?.(new Error('请输入房间号')); return }
    try {
      const Peer = await loadPeerJS()
      peer = new Peer(undefined, {
        debug: 0,
        config: { iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 }
      })
      peer.on('open', () => {
        conn = peer.connect(PREFIX + code, { reliable: true })
        conn.on('open', () => {
          startPing(onPing)
          onConnect?.(code)
        })
        conn.on('data', data => {
          if (data?.type === 'ping') {
            try { conn.send({ type: 'pong', t: data.t }) } catch {}
            return
          }
          if (data?.type === 'pong') {
            lastPongAt = performance.now()
            onPing?.(Math.max(1, Math.round(lastPongAt - data.t)))
            return
          }
          onMessage?.(data)
        })
        conn.on('close', () => {
          stopPing()
          conn = null
          onClose?.()
        })
        conn.on('error', err => onError?.(new Error(friendlyError(err))))
      })
      peer.on('error', err => onError?.(new Error(friendlyError(err))))
    } catch (err) {
      onError?.(new Error(friendlyError(err)))
    }
  }

  return { host, join, send, close, isOpen: () => !!(conn && conn.open) }
}

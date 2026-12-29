/* 纸上风云 V2.0 无服务器 WebRTC P2P 联机模块（基于 PeerJS，适配纯静态 GitHub Pages） */

const PEERJS_CDN = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'
const PREFIX = 'paperbattle-v2-'

let peerLibPromise = null
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer)
  if (!peerLibPromise) {
    peerLibPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = PEERJS_CDN
      s.onload = () => window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS 加载失败'))
      s.onerror = () => reject(new Error('无法连接联机信令库，请检查网络'))
      document.head.appendChild(s)
    })
  }
  return peerLibPromise
}

function genRoomCode() {
  return 'PB' + String(1000 + Math.floor(Math.random() * 9000))
}

export function createNetSession() {
  let peer = null
  let conn = null

  function close() {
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

  async function host({ onReady, onConnect, onMessage, onClose, onError }) {
    close()
    try {
      const Peer = await loadPeerJS()
      const code = genRoomCode()
      peer = new Peer(PREFIX + code, {
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
          ]
        }
      })
      peer.on('open', () => {
        const url = new URL(window.location.href)
        url.searchParams.set('room', code)
        onReady?.({ code, inviteUrl: url.toString() })
      })
      peer.on('connection', incoming => {
        if (conn && conn.open) { incoming.close(); return }
        conn = incoming
        conn.on('open', () => onConnect?.())
        conn.on('data', data => onMessage?.(data))
        conn.on('close', () => onClose?.())
        conn.on('error', err => onError?.(err))
      })
      peer.on('error', err => onError?.(err))
    } catch (err) {
      onError?.(err)
    }
  }

  async function join(rawCode, { onConnect, onMessage, onClose, onError }) {
    close()
    const code = String(rawCode || '').trim().toUpperCase()
    if (!code) { onError?.(new Error('请输入房间号')); return }
    try {
      const Peer = await loadPeerJS()
      peer = new Peer(undefined, {
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
          ]
        }
      })
      peer.on('open', () => {
        conn = peer.connect(PREFIX + code, { reliable: true })
        conn.on('open', () => onConnect?.(code))
        conn.on('data', data => onMessage?.(data))
        conn.on('close', () => onClose?.())
        conn.on('error', err => onError?.(err))
      })
      peer.on('error', err => onError?.(err))
    } catch (err) {
      onError?.(err)
    }
  }

  return { host, join, send, close, isOpen: () => !!(conn && conn.open) }
}

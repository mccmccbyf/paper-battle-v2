/* 纸上风云 V2.0 主入口：整合深度对战、肉鸽远征、视觉渲染与交互 */
import { Records, Demo, Realms, Relics, RedPenUpgrades } from './data.js'
import { DuelV2, roleOf, cardDef, isAttack, round1, fmtNum } from './engine.js'
import { Expedition } from './expedition.js'
import { cues, createBattleAudio, battleStage } from './audio.js'
import { createBattleEffects } from './vfx.js'
import { createCardDragSystem } from './drag.js'
import { createNetSession } from './net.js'

const $ = id => document.getElementById(id)
const imageFor = name => 'assets/' + name + '.webp'
const artLabel = (id, skin = 0) => 'roster/' + String(id).padStart(2, '0') + '-' + skin
const realmOf = key => Realms.find(x => x.key === key) || Realms[0]
const sceneImage = key => imageFor('scenes/' + key)

const icons = {
  skill:'<path d="M3 12L12 3L21 12L12 21ZM12 1V6M12 18V23M1 12H6M18 12H23"/><path fill="currentColor" d="M12 8L15 12L12 16L9 12Z"/>',
  world:'<path d="M1 19L9 5L14 13L17 8L23 19ZM6 11L9 13L11 9M13 19L15 16"/><circle cx="16" cy="4" r="1.7"/>',
  book:'<path d="M2 5Q7 3 12 6Q17 3 22 5V20Q17 18 12 21Q7 18 2 20ZM12 6V21M5 9L9 10M15 10L19 9M5 13L9 14M15 14L19 13"/>',
  log:'<path d="M5 3H19Q22 3 22 6V8H18M18 6Q18 3 20 3M18 6V18Q18 21 15 21H4Q2 21 2 18V16H14V18Q14 21 16 21M5 16V3M8 8H14M8 12H13"/>',
  help:'<circle cx="12" cy="12" r="9.5"/><path d="M9 9A3 3 0 1 1 13 12Q12 12.5 12 14M12 17V17.2"/>',
  back:'<path d="M3 10A9 9 0 1 1 5.5 18M3 4V10H9"/>',
  hand:'<g transform="rotate(-23 8 13)"><rect x="3" y="5" width="11" height="15" rx="1"/></g><path d="M9 4L17 4L17 18L16 18M17 5L22 7L19 20L15 19"/>',
  attack:'<path fill="currentColor" d="M8 14L18 3L22 2L21 6L11 16ZM10 7L6 3L2 2L3 6L7 10M14 14L20 21M5 12L12 19M8.5 15.5L3 21M18 12L12 19M2 19.5L4.5 22M19 22L22 19"/>',
  heart:'<path fill="currentColor" stroke="none" d="M12 22C9 19 1 14 1 8A5.8 5.8 0 0 1 12 5.5A5.8 5.8 0 0 1 23 8C23 14 15 19 12 22Z"/>',
  next:'<path d="M5 5L12 12L5 19M12 5L19 12L12 19"/>',
  volume:'<path d="M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 6Q24 12 19 18"/>',
  mute:'<path d="M3 9H7L12 5V19L7 15H3ZM16 9L22 15M16 15L22 9"/>',
  close:'<path d="M5 5L19 19M5 19L19 5"/>'
}
const icon = k => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${icons[k] || ''}</svg>`
const action = (key, label, ic = '', cls = '', extra = '') => `<button class="${cls}" data-act="${key}" ${extra}>${ic ? icon(ic) : ''}${label}</button>`

// 立绘去白底缓存
const figureCache = new Map()
function standee(id) {
  const art = artLabel(id, 0)
  if (!figureCache.has(art)) {
    const image = new Image()
    image.src = imageFor(art)
    const promise = image.decode().then(() => {
      const body = document.createElement('canvas')
      const h = body.height = Math.min(image.naturalHeight, 720)
      const w = body.width = Math.round(h * image.naturalWidth / image.naturalHeight)
      const ctx = body.getContext('2d')
      ctx.drawImage(image, 0, 0, w, h)
      const layer = ctx.getImageData(0, 0, w, h), data = layer.data
      const queue = new Int32Array(w * h), paper = new Uint8Array(w * h)
      let count = 0
      function visit(i) {
        if (paper[i]) return
        const j = 4 * i, min = Math.min(data[j], data[j + 1], data[j + 2])
        if (min < 200) return
        paper[i] = 1; queue[count++] = i; data[j + 3] = Math.max(0, (233 - min) * 6)
      }
      for (let i = 0; i < w; i++) { visit(i); visit(i + w * (h - 1)) }
      for (let i = 0; i < h; i++) { visit(w * i); visit(w * i + w - 1) }
      for (let i = 0; i < count; i++) {
        const n = queue[i]
        if (n >= w) visit(n - w)
        if (n < w * (h - 1)) visit(n + w)
        if (n % w) visit(n - 1)
        if (n % w < w - 1) visit(n + 1)
      }
      ctx.putImageData(layer, 0, 0)
      return new Promise(resolve => body.toBlob(blob => resolve(URL.createObjectURL(blob))))
    }).catch(() => imageFor(art))
    figureCache.set(art, promise)
  }
  return figureCache.get(art)
}
function figure(id, right = false) {
  const reversed = [23, 18].includes(id) !== right
  const fallback = imageFor(artLabel(id, 0))
  return `<img class="figure${reversed ? ' flip' : ''}" data-figure="${id}" src="${fallback}" draggable="false" alt="${Records.characters[id - 1]?.name || ''}">`
}
function mountFigures(parent) {
  for (const node of parent.querySelectorAll('[data-figure]')) {
    const id = Number(node.dataset.figure)
    standee(id).then(url => { if (node.isConnected && url) node.src = url })
  }
}

// 存档与设置
const storageKey = 'paper-battle.v20'
const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }
const save = (k, obj) => { try { localStorage.setItem(k, JSON.stringify(obj)) } catch {} }

let prefs = { music: true, sound: true, motion: true, speed: 1, ...read('paper-prefs-v2') }
let expedition = Expedition.load()
let game = (() => {
  const saved = read(storageKey)
  if (saved?.version === 20) {
    try { return DuelV2.restore(saved) } catch {}
  }
  return new DuelV2({ count: 2, scene: 'peak' })
})()

const battleAudio = createBattleAudio()
const battleEffects = createBattleEffects($('battleFx'), imageFor)
const modal = $('modal')
const net = createNetSession()

let netState = { active: false, role: null, mySeat: 0, roomCode: '', inviteUrl: '', status: '未联机', ping: null }
const mySeat = () => netState.active ? netState.mySeat : 0
const isMyTurn = () => game.active === mySeat()
const isMyDecision = () => game.actor === mySeat()
const displaySlot = side => (netState.active && game.players.length === 2) ? (side === mySeat() ? 0 : 1) : side

function pingBadge() {
  if (!netState.active || !net.isOpen()) return ''
  const ms = netState.ping
  if (ms == null) return ' · 测速中'
  if (ms < 0) return ' · 🔴超时'
  const dot = ms < 80 ? '🟢' : ms < 200 ? '🟡' : '🔴'
  return ` · ${dot}${ms}ms`
}

function updatePingUI(ms) {
  netState.ping = ms
  const btn = $('nav')?.querySelector('[data-act="pvp"] span')
  if (btn && netState.active) btn.textContent = '🌐 联机' + pingBadge()
  const modalPing = $('pvpPingLive')
  if (modalPing) modalPing.textContent = pingBadge().replace(/^ · /, '') || '测速中'
}

function syncToPeer(event = null) {
  if (netState.active && netState.role === 'host') {
    net.send({ type: 'state', state: JSON.parse(JSON.stringify(game)), event })
  }
}

function sendGuestAction(payload) {
  if (netState.active && netState.role === 'guest') {
    net.send({ type: 'action', ...payload })
    return true
  }
  return false
}

let draftRetryTimer = null
function stopDraftRetry() {
  clearInterval(draftRetryTimer)
  draftRetryTimer = null
}

function handlePeerMessage(msg) {
  if (!msg || typeof msg !== 'object') return
  if (netState.role === 'guest' && msg.type === 'draft') {
    stopDraftRetry()
    draftState = { context: 'pvp', options: msg.options, rerolls: 0, scene: msg.scene, lockedHero: null }
    openDraftPanel()
  } else if (netState.role === 'host' && msg.type === 'draftPick') {
    pvpDraft.guestHero = msg.heroId
    if (game.mode === 'pvp' && !draftState) {
      // 已经开局但访客可能漏掉了初始 state，立刻补发一次！
      syncToPeer(null)
    } else {
      tryStartPvpAfterDraft()
    }
  } else if (netState.role === 'host' && msg.type === 'needSync') {
    if (draftState) net.send({ type: 'draft', options: pvpDraft.guestOpts || drawThreeHeroes(), scene: pvpDraft.scene })
    else syncToPeer(null)
  } else if (netState.role === 'guest' && msg.type === 'state') {
    stopDraftRetry()
    draftState = null
    game = DuelV2.restore(msg.state)
    if (modal.open && ['pvp', 'draft', 'choices', 'target', 'proxy', 'skill'].includes(mode)) {
      modal.close(); mode = ''
    }
    advance(msg.event || null, true)
  } else if (netState.role === 'host' && msg.type === 'action') {
    // 校验是否为客机回合或客机决策阶段
    if (game.actor !== 1) return
    let ev = null
    if (msg.kind === 'play') ev = game.play(msg.uid, msg.as ?? null, msg.side, msg.slot)
    else if (msg.kind === 'trap') ev = game.setTrap(msg.uid)
    else if (msg.kind === 'burn') ev = game.burnCard(msg.uid)
    else if (msg.kind === 'skill') ev = game.activate(msg.index)
    else if (msg.kind === 'counter') ev = game.counter(msg.uid)
    else if (msg.kind === 'retain') game.retain(msg.slot)
    else if (msg.kind === 'rescue') ev = game.saveLife(msg.uid, msg.name)
    else if (msg.kind === 'giveup') game.concede()
    else if (msg.kind === 'choose') game.choose(msg.ids)
    else if (msg.kind === 'end') game.end()
    advance(ev)
  }
}

let selected = null, flash = null, timer, contactTimer, selection = [], mode = '', tab = '战斗卡', filter = '全部', setup = { count: 2, scene: 'peak' }, chosenAs = null
let campUpgradeTarget = null, campUpgradeChoices = []
let draftState = null
let pvpDraft = { hostHero: null, guestHero: null, scene: 'peak' }
let expPickAll = false

function drawThreeHeroes(exclude = []) {
  const pool = Records.characters.filter(c => c.power && !exclude.includes(c.id)).map(c => c.id)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, 3)
}

function startPvpDraft() {
  stopDraftRetry()
  const scene = Realms[Math.floor(Math.random() * Realms.length)].key
  const hostOpts = drawThreeHeroes()
  const guestOpts = drawThreeHeroes(hostOpts)
  pvpDraft = { hostHero: null, guestHero: null, guestOpts, scene }
  draftState = { context: 'pvp', options: hostOpts, rerolls: 0, scene, lockedHero: null }
  net.send({ type: 'draft', options: guestOpts, scene })
  openDraftPanel()
}

function tryStartPvpAfterDraft() {
  if (netState.role !== 'host' || !pvpDraft.hostHero || !pvpDraft.guestHero) return
  stopDraftRetry()
  game = new DuelV2({ count: 2, ids: [pvpDraft.hostHero, pvpDraft.guestHero], scene: pvpDraft.scene, mode: 'pvp' })
  draftState = null
  syncNav(); battleAudio.stopCue(); commit()
  // 500ms 后再补发一次初始状态防止弱网/代理丢首包
  setTimeout(() => syncToPeer(null), 500)
}

function openDraftPanel() {
  if (!draftState) return
  mode = 'draft'
  const rInfo = realmOf(draftState.scene || 'peak')
  const isExp = draftState.context === 'expedition'
  const isPvp = draftState.context === 'pvp'
  const title = isExp ? '🗺️ 纸上远征 · 三选一出征英雄' : isPvp ? '🌐 联机对战 · 双方三选一选将' : `⚔️ 自由对战（${draftState.count === 4 ? '2v2' : '1v1'}）· 三选一选将`

  if (draftState.lockedHero) {
    const picked = Records.characters[draftState.lockedHero - 1]
    panel(title, `<div class="camp-box" style="margin:14px 0">
      <h3>✅ 已锁定：${picked.name}</h3>
      <p style="min-height:0">⏳ 正在等待联机对手选择英雄，选完即刻开战...</p>
      <div class="row center" style="margin-top:12px">
        ${action('pvpResync', '🔄 重新同步状态', '', 'pill')}
        ${action('pvpLeave', '退出联机', '', 'pill')}
      </div>
    </div>`, true, true)
    return
  }

  const cards = draftState.options.map(id => {
    const r = Records.characters[id - 1]
    const home = realmOf(r.home)
    const hpVal = isExp ? r.hp + 4 : r.hp
    return `<button class="draft-card" data-act="draftPick:${id}">
      <div class="draft-art"><img src="${imageFor(artLabel(id, 0))}" alt="${r.name}"></div>
      <h3>${r.name}</h3>
      <div class="draft-badges">
        <span class="draft-tag">${r.archetype}</span>
        <span class="draft-tag hp">♥ ${hpVal}</span>
        <span class="draft-tag realm">${home.name}</span>
      </div>
      <p>${r.skill}</p>
      <span class="draft-cta">选择出战</span>
    </button>`
  }).join('')

  const headerNote = isExp
    ? `<div class="draft-realm-banner"><img src="${sceneImage('forest')}" alt=""><div><b>🗺️ 纸上远征 · 随机三选一</b><small>挑选 1 位英雄出征，附带 10 张专属初始牌组 + 1 件随机遗物，连闯 5 关挑战终极首领！</small></div></div>`
    : `<div class="draft-realm-banner"><img src="${sceneImage(rInfo.key)}" alt=""><div><b>开局空间：${rInfo.name} · 【${rInfo.law}】</b><small>${rInfo.lawDesc} — 挑一位最契合当前法则的英雄出战！</small></div></div>`

  const footerBtns = `
    <div class="row between" style="margin-top:8px">
      <div>${isExp ? action('expToggleAll', '切换全部 13 位自选', '', 'pill') : ''}</div>
      <div class="row">
        ${draftState.rerolls > 0 ? action('draftReroll', `🔄 换一批（剩 ${draftState.rerolls} 次）`, '', 'pill') : ''}
        ${!isPvp ? action('close', '返回', '', 'pill') : ''}
      </div>
    </div>`

  panel(title, headerNote + `<div class="draft-grid">${cards}</div>` + footerBtns, true, isPvp)
}

const categories = { 特殊:['特','teal'], 攻击:['攻','red'], 武器:['武','gold'], 防御:['防','blue'], 补血:['愈','green'], 效果:['效','purple'] }
const skillTitles = { craft:'制造装备', hide:'隐身', seal:'封印', boost:'星轨爆发', steal:'偷牌', burn:'燃纸', trap:'暗置盖牌' }

function skillControl(p) {
  const state = game.skillStatus(p)
  if (!state || p.dead || game.phase === 'over') return ''
  const title = skillTitles[roleOf(p).power]
  const ready = state === '就绪' && !flash && isMyTurn()
  const status = ready ? '发动技能' : state === '就绪' ? '结算中' : state
  return action('skill', `<span>${title}<small>${status}</small></span>`, 'skill', 'skillControl',
    `${ready ? '' : 'disabled '}title="${roleOf(p).skill || ''}"`)
}

function equippedItems(p) {
  const items = Object.entries(p.gear).map(([slot, piece]) => {
    const c = Demo.cards[piece.name]
    const stat = slot === 'shield'
      ? `耐久 ${fmtNum(piece.hp)}${piece.uses != null ? ` · 剩 ${piece.uses} 次` : ''}`
      : slot === 'weapon' || slot === 'second' ? `攻击 +${c.value}` : c.desc
    const badge = slot === 'shield' ? fmtNum(piece.hp) : (slot === 'weapon' || slot === 'second') ? `+${c.value}` : null
    return { slot, name: c.name, art: c.art, stat, badge, detail: c.detail || c.desc }
  })
  if (p.cage > 0) {
    items.push({ slot: 'cage', name: '囚笼', art: Demo.cards.囚笼.art, stat: `总耐久 ${fmtNum(p.cage)}`, badge: fmtNum(p.cage), detail: '必须先击破囚笼才能攻击其他角色。' })
  }
  if (p.traps?.length) {
    const isMine = p.side === mySeat()
    items.push({
      slot: 'trap', name: isMine ? `暗置：${p.traps.map(t => t.name).join('、')}` : '暗置盖牌',
      art: Demo.cards[isMine ? p.traps[0].name : '烟雾弹'].art,
      stat: `${p.traps.length} 张待触发`, badge: `×${p.traps.length}`,
      detail: isMine ? '敌方出招或蓄力核爆时自动触发反制！' : '对方埋伏了暗置盖牌，出招请小心反制！'
    })
  }
  return items
}

function equipmentRing(p) {
  const items = equippedItems(p)
  if (!items.length || p.dead) return ''
  const rows = Math.ceil(items.length / 2)
  return `<div class="equipmentRing" style="--rows:${rows}">${items.map((item, idx) => {
    const count = idx % 2 ? Math.floor(items.length / 2) : rows
    const y = Math.floor(idx / 2) - (count - 1) / 2
    const label = `${item.name} · ${item.stat}`
    const content = `<img draggable="false" alt="" src="${imageFor('art' + item.art)}">${item.badge != null ? `<b>${item.badge}</b>` : ''}`
    return action(`gear:${p.side}-${item.slot}`, content, '', `gearIcon ${item.slot}`,
      `title="${label}" style="--side:${idx % 2 ? 1 : -1};--y:${y};--bend:${Math.abs(y)}"`)
  }).join('')}</div>`
}

function heroName(i) { return roleOf(game.players[i]).name }
function sideName(i) {
  if (i === mySeat()) return '你'
  if (game.players[i].bossInfo) return '首领'
  if (netState.active) return '联机对手'
  return game.players[i].team === game.players[mySeat()].team ? '队友' : '敌方'
}

function refreshAudio() { battleAudio.update(prefs, battleStage(game)) }

function syncNav() {
  const enabled = prefs.music || prefs.sound
  $('nav').innerHTML =
    action('pvp', netState.active ? `<span>🌐 联机${pingBadge()}</span>` : `<span>🌐 联机对战</span>`, '', netState.active ? 'pill on' : 'pill') +
    action('expedition', '<span>🗺️ 纸上远征</span>', '', 'pill on') +
    action('setup', '<span>⚔️ 自由对战</span>', '', 'pill') +
    action('speed', `<span>⚡ ${prefs.speed}x</span>`, '', 'pill') +
    action('library', '<span>图鉴</span>', 'book') +
    action('history', '<span>战报</span>', 'log') +
    action('help', '<span>V2规则</span>', 'help') +
    action('audio', '', enabled ? 'volume' : 'mute', 'audio', `title="${enabled ? '静音' : '开启声音'}"`)
}

function paintRealm(field, animate = false) {
  const realm = realmOf(field.key)
  const stage = $('land')
  if (stage.dataset.scene !== realm.key) {
    const old = stage.firstElementChild
    const next = new Image()
    next.alt = ''; next.src = sceneImage(realm.key)
    stage.dataset.scene = realm.key
    stage.prepend(next)
    if (animate && old && old.animate) {
      old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: 'forwards' }).finished.then(() => old.remove())
      next.animate([{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(80% at 50% 50%)' }], { duration: 650, easing: 'cubic-bezier(.15,.68,.3,1)' })
    } else old?.remove()
    $('table').style.setProperty('--glint', realm.tint)
    $('dust').innerHTML = Array.from({ length: 22 }, (_, n) => `<i style="left:${(n * 131) % 97}%;animation-delay:-${n * .91}s;animation-duration:${4 + (n * 71 % 9)}s"></i>`).join('')
  }
  const ownerTxt = field.team === null ? '中立' : (field.team === 0 ? '我方攻+1' : '敌方攻+1')
  $('location').innerHTML = `${icon('world')}${realm.name} · ${realm.law} <span>⌄</span>`
  $('advantage').textContent = `[${ownerTxt}] ${realm.lawDesc}`
}

function gearText(piece) {
  const c = Demo.cards[piece.name]
  if (piece.uses) return `${piece.name} ${piece.hp}点/${piece.uses}次`
  if (c.slot === 'shield') return `${piece.name} ${piece.hp}盾`
  if (c.slot === 'weapon') return `${piece.name} +${c.value}`
  return piece.name
}

function renderPlayer(p, i) {
  const slotIdx = displaySlot(i)
  const el = $('p' + slotIdx)
  el.hidden = false
  el.dataset.side = String(i)
  const delta = flash?.before ? round1(p.hp - flash.before[i]) : 0
  const shield = p.gear.shield
  const totalShield = round1((shield ? shield.hp : 0) + (p.guard || 0))
  const totalCap = Math.max(p.max, round1(p.hp + totalShield))
  const pct = Math.max(0, Math.min(100, (p.hp / totalCap) * 100))
  const priorHp = Math.max(0, round1(p.hp - delta))
  const priorPct = Math.max(pct, Math.min(100, (priorHp / totalCap) * 100))
  const shieldPct = Math.max(0, Math.min(100 - pct, (totalShield / totalCap) * 100))
  const ring = totalShield > 0 ? `<div class="shieldState ${shield?.uses ? 'waterState' : 'steelState'}"><i style="--ring:0"></i></div>` : ''
  const hit = delta ? `<strong class="hit ${delta > 0 ? 'healed' : ''}">${delta > 0 ? '+' : ''}${fmtNum(delta)}</strong>` : ''
  const gear = Object.values(p.gear).map(gearText)
  const bonus = game.bonus(p)
  const summary = p.dead ? '已离场' : gear.length ? gear[0] + (gear.length > 1 ? ` 等${gear.length}件` : '') : (roleOf(p).archetype || '首领')

  // 意图预告 + 蓄力警报（联机对战隐藏真人对手意图）
  const intentHtml = (!p.dead && p.intent && !netState.active) ? `<div class="intent-badge ${p.intent.cls}">${p.intent.icon} ${p.intent.text}</div>` : ''
  const chargeHtml = (!p.dead && p.charging) ? `<div class="charge-warn">☄️ 蓄力中: ${p.charging.card} (${fmtNum(p.charging.damage)}伤)</div>` : ''

  // 元素标记与暗置
  const markTags = []
  if (p.marks?.wet) markTags.push(`<span class="mark-tag wet">💧湿润 ${p.marks.wet}</span>`)
  if (p.marks?.burn) markTags.push(`<span class="mark-tag burn">🔥灼热 ${p.marks.burn}</span>`)
  if (p.marks?.vuln) markTags.push(`<span class="mark-tag vuln">💔易伤 ${p.marks.vuln}</span>`)
  if (p.traps?.length) markTags.push(`<span class="mark-tag trap">🎴暗置×${p.traps.length}</span>`)
  if (game.mechCount(p) >= 2) markTags.push(`<span class="mark-tag mech">⚙️超频+1墨</span>`)
  for (const [k, n] of Object.entries(p.effects || {})) markTags.push(`<span class="mark-tag burn">🩸${k}${n}</span>`)
  if (p.hidden) markTags.push(`<span class="mark-tag">👤隐身</span>`)
  if (p.smoke != null) markTags.push(`<span class="mark-tag">💨烟雾</span>`)
  if (p.cage) markTags.push(`<span class="mark-tag">⛓️囚笼${fmtNum(p.cage)}</span>`)
  if (p.seal) markTags.push(`<span class="mark-tag vuln">🚫禁${p.seal}</span>`)
  if (p.sleep) markTags.push(`<span class="mark-tag">💤沉睡</span>`)

  el.classList.toggle('active', game.active === i && !p.dead)
  el.classList.toggle('fallen', p.dead && !delta)
  el.style.setProperty('--hit-delay', flash && prefs.motion ? Math.round(cueFor(flash).duration / prefs.speed * cueFor(flash).impact) + 'ms' : '0ms')
  el.innerHTML =
    intentHtml + chargeHtml +
    `<div class="portrait ${delta < 0 ? 'ouch' : ''}"><div class="pedestal"></div>${figure(p.id, slotIdx % 2 === 1)}${equipmentRing(p)}</div>` +
    ring + hit +
    `<div class="stats">
      <div class="nameplate">
        <h2>${heroName(i)}</h2>
        <span class="side ${p.team ? 'enemy' : ''}">${p.dead ? '阵亡' : sideName(i)}</span>
        <span class="opcards">${icon('hand')}${p.hand.length}</span>
        <div class="hp">${icon('heart')}<strong class="post">${fmtNum(p.hp)}</strong><strong class="prior">${fmtNum(p.hp - delta)}</strong><small>/${fmtNum(p.max)}</small>${totalShield > 0 ? `<span class="hp-shield-num" title="白色护盾">+${fmtNum(totalShield)}</span>` : ''}</div>
      </div>
      <div class="hp-track">
        ${delta < 0 ? `<div class="hp-ghost" style="width:${priorPct.toFixed(1)}%"></div>` : ''}
        <div class="hp-fill ${pct <= 28 ? 'low' : ''}" style="width:${pct.toFixed(1)}%"></div>
        ${totalShield > 0 ? `<div class="hp-shield-fill" style="left:${pct.toFixed(1)}%;width:${shieldPct.toFixed(1)}%"></div>` : ''}
      </div>
      <div class="loadout">${bonus ? `<b>攻+${fmtNum(bonus)}</b>` : ''}<span>${summary}</span></div>
      ${markTags.length ? `<div class="marks-row">${markTags.join('')}</div>` : ''}
    </div>` +
    action('profile:' + i, '', '', 'inspect', `aria-label="查看${heroName(i)}详情"`)
}

function renderExpBar() {
  const bar = $('expBar')
  if (game.mode !== 'expedition' || !expedition) {
    bar.hidden = true
    return
  }
  bar.hidden = false
  const relicsHtml = expedition.relics.map(id => {
    const r = Relics.find(x => x.id === id)
    return r ? `<span class="relic-pill" title="${r.name}：${r.desc}">${r.icon} ${r.name}</span>` : ''
  }).join('')
  bar.innerHTML = `<b>🗺️ ${expedition.currentNode?.title || '远征'}</b>${relicsHtml}${action('viewDeck', `牌库 (${expedition.deck.length})`, '', 'pill')}`
}

function cardView(piece, group = 'hand') {
  const c = cardDef(piece)
  const [type, color] = categories[c.type]
  const current = group === 'hand' ? selected === piece.uid : selection.includes(piece.uid)
  const me = game.players[mySeat()]
  const cost = game.cardCost(piece, null, me)
  const locked = group === 'hand' && game.phase === 'play' && isMyTurn() && game.reason(piece)
  const costCls = cost === 0 ? 'free' : (me.ap < cost ? 'unaffordable' : '')

  // 所见即所得伤害显示（支持一位小数）
  let effHtml = c.desc.replace(/([0-9.]+)/g, '<b>$1</b>')
  if (isAttack(c) && group === 'hand') {
    const dyn = game.previewDamage(piece, null, me)
    const boosted = dyn > c.value
    effHtml = (c.charge ? '蓄力 ' : '伤 ') + `<b class="${boosted ? 'boosted' : ''}">${fmtNum(dyn)}</b>` + (c.perk ? ' ★' : '')
  }

  const upg = piece.upgrade ? RedPenUpgrades.find(u => u.id === piece.upgrade) : null
  const tagsHtml = (c.tags || []).slice(0, 2).map(t => `<span class="elem-dot">${t}</span>`).join('')

  return `<button class="card ${color}${current ? ' chosen' : ''}${locked ? ' locked' : ''}" aria-pressed="${current}" data-act="${group}:${piece.uid}" title="${c.name} (${cost}墨) · ${c.detail || c.desc}${locked ? ' · ' + locked : ''}">
    <span class="cost-badge ${costCls}">${cost}</span>
    <span class="flag">${type}</span>
    ${upg ? `<span class="redpen-stamp">✒️${upg.tag}</span>` : ''}
    ${tagsHtml ? `<span class="elem-tags">${tagsHtml}</span>` : ''}
    <span class="cardName ${c.name.length > 4 ? 'long' : ''}">${c.name}</span>
    <img src="${imageFor('art' + c.art)}" draggable="false" alt="">
    <span class="fine"></span>
    <span class="effect">${effHtml}</span>
    ${current && group !== 'hand' ? '<span class="tick">✓</span>' : ''}
  </button>`
}

function details(piece) {
  const c = cardDef(piece), p = game.players[mySeat()]
  const cost = game.cardCost(piece, null, p)
  const upg = piece.upgrade ? RedPenUpgrades.find(u => u.id === piece.upgrade) : null
  const upgTxt = upg ? `【${upg.label}：${upg.desc}】` : ''
  if (isAttack(c)) {
    const dmg = game.previewDamage(piece, null, p)
    return `${cost}墨力 · ${c.family} · 预计伤害 ${dmg}${c.charge ? '（1回合蓄力核爆）' : ''} ${upgTxt}`
  }
  return `${cost}墨力 · ${c.detail || c.desc} ${upgTxt}`
}

function renderCenter() {
  const p = game.players[mySeat()]
  const item = p.hand.find(c => c.uid === selected)
  let html = ''
  if (flash) {
    const copied = flash.from && flash.from !== flash.card ? flash.from + ' → ' : ''
    const target = flash.target === flash.source ? '' : ' → ' + heroName(flash.target)
    const reactLine = flash.reactions?.length ? `<div style="color:#ffd86b;font-weight:700;margin-top:2px">${flash.reactions.join(' · ')}</div>` : ''
    html = `<div class="played"><small>${heroName(flash.source)}${target}</small><h3>${copied}${flash.card || skillTitles[flash.skill] || '行动'}</h3><p>${flash.result}</p>${reactLine}</div>`
  } else if (item) {
    const c = cardDef(item), reason = game.reason(item)
    const label = game.isProxy(c) ? '选牌' : c.type === '攻击' ? (c.charge ? '蓄力锁定' : '出击') : c.slot ? '装备' : '使用'
    const canTrap = game.canTrap(item) && p.ap >= Math.min(1, game.cardCost(item, null, p))
    const canBurn = !p.burnedThisTurn
    html = `<div class="preview">
      <h3>${c.name}</h3>
      <p>${details(item)}</p>
      <div class="preview-actions">
        ${action('play', reason || label, '', 'brush', reason ? 'disabled' : '')}
        ${c.trap ? action('trap', `🎴 暗置盖牌`, '', 'pill btn-trap', canTrap ? '' : 'disabled') : ''}
        ${action('burn', p.burnedThisTurn ? '已燃纸' : '🔥 燃纸(+1墨+1盾)', '', 'pill btn-burn', canBurn ? '' : 'disabled')}
        ${action('cancel', '取消', '', 'cancel')}
      </div>
    </div>`
  } else {
    const over = game.phase === 'over'
    const status = over ? outcome() : !isMyTurn() ? heroName(game.active) + (netState.active ? ' 思考中' : '行动') : '你的回合'
    html = `<div class="turnBox"><span>第 ${game.round} 轮 · ${game.realmInfo().law}${netState.active ? ' · 🌐联机' : ''}</span><h3 class="turn ornament">${status}</h3></div>`
    if (isMyTurn() && game.skill && game.skillOptions().length) {
      html += game.skill === 'boost'
        ? `<div class="boost">${game.skillOptions().map((o, i) => action('skillUse:' + i, o.name, '', 'pill on')).join('')}</div>`
        : action('skill', '⚡ 发动：' + skillTitles[game.skill], '', 'skillBtn')
    }
  }
  $('middle').innerHTML = html
}

function outcome() { return game.winner == null ? '平局' : game.winner === game.players[mySeat()].team ? '胜利' : '惜败' }
function motionOn() { return prefs.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches }
function cueFor(ev) {
  return ev.card ? (cues[Demo.cards[ev.card].art] || { duration: 1200, impact: .45, hold: 300, sound: 'shift' }) : { duration: 1000, impact: .35, hold: 300, sound: 'shift' }
}

function paint() {
  document.body.classList.toggle('still', !prefs.motion)
  $('table').classList.toggle('squad', game.players.length > 2)
  for (const node of document.querySelectorAll('.pending-hit')) node.classList.remove('pending-hit')
  const shifting = flash?.card && Demo.cards[flash.card].kind === 'realm' && motionOn()
  paintRealm(shifting ? flash.previousField : game.field)

  for (let i = 0; i < 4; i++) {
    if (game.players[i]) renderPlayer(game.players[i], i)
    else { $('p' + i).hidden = true; $('p' + i).replaceChildren() }
  }
  mountFigures($('table'))
  renderExpBar()
  renderCenter()

  const p = game.players[mySeat()], n = p.hand.length
  const pileLen = game.mode === 'expedition' ? game.playerPile.length : game.pile.length
  $('stock').innerHTML = action('pile', `<span class="cardback"></span><span>牌库 <b>${pileLen}</b></span>`, '', 'pile')
  $('handCount').innerHTML = `<span>手牌 <b>${n}</b>/${Demo.limit}</span>`
  $('hand').style.setProperty('--n', Math.min(8, Math.max(5, n)))
  $('hand').classList.toggle('many', n > 6)
  const scroll = $('hand').scrollLeft
  $('hand').innerHTML = p.hand.map(c => cardView(c)).join('') || `<div class="empty">${p.dead ? '观战中' : '暂无手牌'}</div>`
  $('hand').scrollLeft = scroll

  const over = game.phase === 'over', waiting = !isMyTurn()
  const orbs = Array.from({ length: Math.max(p.maxAp, p.ap) }, (_, idx) => `<i class="ap-orb ${idx < p.ap ? 'full' : ''}"></i>`).join('')
  const comboTxt = p.seal === '攻击' ? '攻击已封印' : (p.attacks > 0 ? `连击 <b>×${game.comboMult(p)}</b> (${p.attacks}段)` : '无限连攻 · 连击加倍')
  $('commands').innerHTML =
    skillControl(p) +
    `<div class="ap-bar" title="每回合回复墨力，燃烧手牌可+1墨力；只要墨力足够可无限连攻"><span>墨力</span><div class="ap-orbs">${orbs}</div><span>${p.ap}/${p.maxAp}</span></div>` +
    `<div class="attacks">${icon('attack')}<span>${comboTxt}</span></div>` +
    action(over ? (game.mode === 'expedition' ? 'expContinue' : netState.active ? 'pvp' : 'setup') : 'end',
      over ? (game.mode === 'expedition' ? '结算远征' : '再来一局') : waiting ? (netState.active ? '等待对手' : '电脑思考') : game.excess ? '回合末弃牌' : '结束回合' + icon('next'),
      '', 'brush end', !over && (waiting || game.phase !== 'play' || flash) ? 'disabled' : '') +
    action(game.mode === 'expedition' ? 'expedition' : netState.active ? 'pvp' : 'setup', game.mode === 'expedition' ? '远征地图' : netState.active ? '联机房间' : '重新开局', 'back', 'restart')

  if (!netState.active) save(storageKey, game)
}

function panel(title, content, wide = false, forced = false) {
  clearTimeout(timer)
  modal.className = (wide ? 'wide ' : '') + mode
  modal.innerHTML = `<div class="modalHeader"><h2>${title}</h2>${forced ? '' : action('close', '', 'close', 'x', 'aria-label="关闭"')}</div><div class="body">${content}</div>`
  if (!modal.open) modal.showModal()
}

// === 肉鸽远征界面 ===
function openExpeditionPanel() {
  mode = 'expedition'
  if (!expedition || expedition.status === 'victory' || expedition.status === 'defeat') {
    if (!expPickAll) {
      draftState = { context: 'expedition', options: drawThreeHeroes(), rerolls: 1, scene: 'forest' }
      openDraftPanel()
      return
    }
    const playable = Records.characters.filter(c => c.power)
    const banner = `<div class="row between" style="margin-bottom:8px"><p style="margin:0">全部 13 位英雄自由挑选（附带 10 张专属初始牌组 + 1 件随机遗物）：</p>${action('expToggleAll', '🎲 切回随机三选一', '', 'pill on')}</div>`
    const cards = playable.map(r => `
      <button class="hero-pick" data-act="expStart:${r.id}">
        <img src="${imageFor(artLabel(r.id, 0))}" alt="${r.name}">
        <b>${r.name}</b>
        <span class="arch">${r.archetype} · ${r.hp + 4}血</span>
        <small>${r.skill}</small>
      </button>`).join('')
    panel('🗺️ 纸上远征 · 自选出征英雄', banner + `<div class="hero-grid">${cards}</div>`, true)
    return
  }

  if (expedition.status === 'reward') {
    const relicObj = expedition.rewardRelic ? Relics.find(r => r.id === expedition.rewardRelic) : null
    const relicHtml = relicObj ? `<div class="camp-box" style="margin-bottom:12px"><h3>🎁 精英掉落遗物：${relicObj.icon} ${relicObj.name}</h3><p style="min-height:0">${relicObj.desc}（领牌时自动收入囊中）</p></div>` : ''
    const picks = expedition.rewardCards.map(name => {
      const c = Demo.cards[name]
      return `<button class="reward-card" data-act="expPick:${name}">
        <img src="${imageFor('art' + c.art)}" alt="${name}">
        <h4>${name} (${c.cost}墨)</h4>
        <p>${c.detail || c.desc}</p>
      </button>`
    }).join('')
    panel('🏆 战利品 · 构筑你的牌库', relicHtml + `<p>从 3 张卡牌中挑选 1 张加入你的远征牌库（战后已自动回复 2 血）：</p><div class="reward-cards">${picks}</div><div class="row center">${action('expPick:', '跳过拿牌（保持牌库精简）', '', 'pill')}</div>`, true, true)
    return
  }

  if (expedition.status === 'camp') {
    const healAmt = Math.ceil(expedition.maxHp * 0.5)
    panel('⛺ 笔墨营地 · 选择一项休整', `
      <p>当前生命：<b>${expedition.hp} / ${expedition.maxHp}</b>　牌库：<b>${expedition.deck.length} 张</b></p>
      <div class="camp-choices">
        <div class="camp-box">
          <h3>🍵 营地休整</h3>
          <p>恢复 ${healAmt} 点生命，以最佳状态迎接双雄合围与首领战。</p>
          ${action('campRest', '回复生命', '', 'brush')}
        </div>
        <div class="camp-box">
          <h3>✒️ 手稿红笔批注</h3>
          <p>用红笔永久强化牌库中的一张卡牌（+2伤 / -1费 / 连发摸牌 / 附电感电等）！</p>
          ${action('campUpgradeMenu', '选择卡牌改写', '', 'brush')}
        </div>
        <div class="camp-box">
          <h3>🔥 精简牌库</h3>
          <p>移除牌库中 1 张多余的弱牌，提高核心 Combo 的抽牌稳定性。</p>
          ${action('campRemoveMenu', '移除一张牌', '', 'pill', expedition.deck.length <= 6 ? 'disabled' : '')}
        </div>
      </div>`, true, true)
    return
  }

  // 默认显示 5 关路线图
  const r = Records.characters[expedition.heroId - 1]
  const nodesHtml = expedition.nodes.map((n, idx) => {
    const cls = idx < expedition.stage ? 'done' : idx === expedition.stage ? 'current' : ''
    const iconStr = n.type === 'boss' ? '👑' : n.type === 'camp' ? '⛺' : n.type === 'elite' ? '⚔️' : '🌲'
    return `<div class="exp-node ${cls} ${n.type === 'boss' ? 'boss' : ''}">
      <div style="font-size:22px">${iconStr}</div>
      <h4>${n.title.split(' · ')[1] || n.title}</h4>
      <small>${idx < expedition.stage ? '已通关' : idx === expedition.stage ? '当前关卡' : realmOf(n.scene).name}</small>
    </div>`
  }).join('')
  const relicsHtml = expedition.relics.map(id => {
    const x = Relics.find(rr => rr.id === id)
    return x ? `<span class="relic-pill">${x.icon} ${x.name}：${x.desc}</span>` : ''
  }).join(' ')
  panel(`🗺️ 纸上远征 · ${r.name} (${expedition.hp}/${expedition.maxHp} 血)`,
    `<div class="exp-map">${nodesHtml}</div>
     <div style="margin:8px 0">${relicsHtml}</div>
     <div class="row between">
       ${action('viewDeck', `查看牌库 (${expedition.deck.length}张)`, '', 'pill')}
       <div class="row">
         ${action('expReset', '放弃重开', '', 'pill')}
         ${action('expEnter', expedition.status === 'battle' ? '继续当前战斗' : '进入下一关 →', '', 'brush')}
       </div>
     </div>`, true)
}

function openCampUpgradeMenu() {
  const list = expedition.deck.map(item => {
    const c = Demo.cards[item.name]
    const upg = item.upgrade ? RedPenUpgrades.find(u => u.id === item.upgrade) : null
    return action('campPickUpgCard:' + item.id,
      `<img src="${imageFor('art' + c.art)}" alt=""><span><b>${c.name} ${upg ? '✒️' + upg.tag : ''}</b><small>${c.desc}</small></span>`,
      '', 'entry', item.upgrade ? 'disabled' : '')
  }).join('')
  panel('✒️ 红笔批注 · 选择要改造的卡牌', `<p>挑选一张尚未批注的卡牌，赋予它专属电子词条：</p><div class="catalog transformations">${list}</div><div class="row center">${action('expedition', '返回营地', '', 'pill')}</div>`, true, true)
}

function openCampUpgradeStamps(cardId) {
  campUpgradeTarget = cardId
  const item = expedition.deck.find(c => c.id === cardId)
  const pool = RedPenUpgrades.slice().sort(() => Math.random() - .5).slice(0, 3)
  campUpgradeChoices = pool
  const btns = pool.map(u => `<div class="camp-box"><h3>✒️ ${u.label}</h3><p>${u.desc}</p>${action('campApplyUpg:' + u.id, '盖章生效', '', 'brush')}</div>`).join('')
  panel(`✒️ 为「${item.name}」选择红笔批注`, `<div class="camp-choices">${btns}</div>`, true, true)
}

function openCampRemoveMenu() {
  const list = expedition.deck.map(item => {
    const c = Demo.cards[item.name]
    return action('campApplyRemove:' + item.id,
      `<img src="${imageFor('art' + c.art)}" alt=""><span><b>${c.name}</b><small>${c.desc}</small></span>`,
      '', 'entry')
  }).join('')
  panel('🔥 精简牌库 · 选择移除 1 张卡牌', `<div class="catalog transformations">${list}</div><div class="row center">${action('expedition', '返回营地', '', 'pill')}</div>`, true, true)
}

// === 通用弹窗 ===
function pickPanel() {
  const discard = game.phase === 'discard'
  const count = game.keep, pool = discard ? game.current.hand : game.offer
  const verb = discard ? '弃掉' : '保留'
  panel(discard ? '回合结束 · 弃牌' : '时间老人 · 四选二',
    `<p>请选择要${verb}的 ${count} 张牌。</p><div class="options">${pool.map(c => cardView(c, 'choose')).join('')}</div>
     <div class="row center">${action('confirm', `${verb} ${selection.length}/${count}`, '', 'brush', selection.length === count ? '' : 'disabled')}</div>`, true, true)
}

function proxyPanel() {
  const item = game.current.hand.find(c => c.uid === selected)
  const choices = game.options(item).map(name => {
    const c = Demo.cards[name], reason = game.reason(item, name)
    return action('as:' + name, `<img src="${imageFor('art' + c.art)}" alt=""><span><b>${c.name}</b><small>${reason || c.desc}</small></span>`, '', 'entry', reason ? 'disabled' : '')
  })
  mode = 'proxy'
  panel(item.name + ' · 选择变化牌效', `<div class="catalog transformations">${choices.join('')}</div>`, true)
}

function chooseTarget(as) {
  const piece = game.current.hand.find(c => c.uid === selected)
  if (!piece || game.reason(piece, as)) return
  chosenAs = as
  const c = as ? Demo.cards[as] : cardDef(piece)
  const options = game.targets(c)
  if (options.length === 1) {
    if (sendGuestAction({ kind: 'play', uid: selected, as: as ?? null, side: options[0].side, slot: options[0].slot })) {
      modal.close(); mode = ''; selected = null; paint()
      return
    }
    return commit(game.play(selected, as))
  }
  mode = 'target'
  const groups = [...new Set(options.map(t => t.side))].map(i => {
    const q = game.players[i]
    const items = options.map(({ side, slot }, index) => {
      if (side !== i) return ''
      let name = '选择 ' + heroName(i)
      if (slot === 'neutral') name = '回到中立空间'
      else if (slot === 'home') name = '进入 ' + game.home().name + '（' + game.home().law + '）'
      else if (slot) name = (c.slot ? '替换' : slot === 'shield' ? '攻击' : '拆除') + ' ' + gearText(q.gear[slot])
      else if (c.type === '攻击' && c.kind !== 'box') name = `攻击（预计 ${fmtNum(game.previewDamage(piece, as, game.players[mySeat()], q))} 伤）`
      return action('target:' + index, name, '', slot ? 'pill' : 'pill on')
    })
    return `<section class="targetRow"><img src="${imageFor(artLabel(q.id, 0))}" alt=""><div><h3>${sideName(i)} · ${heroName(i)}　${q.hp}/${q.max}血</h3><div class="row">${items.join('')}</div></div></section>`
  })
  panel(c.name + ' · 选择目标', `<p>${details(piece)}</p>${groups.join('')}`)
}

function decision() {
  mode = 'choices'
  const me = game.players[mySeat()]
  switch (game.phase) {
    case 'counter': {
      const e = game.pending
      panel('圣人 · 以攻抵消', `<p>${heroName(e.source)} 使用「${e.card}」（${e.damage}点）。选一张攻击牌抵消：</p>
        <div class="options">${game.counters(me).map(x => cardView(x, 'counter')).join('')}</div>
        <div class="row center">${action('counter', '保留手牌', '', 'pill')}</div>`, true, true)
      break
    }
    case 'rescue': {
      const q = game.players[game.dying]
      const opts = game.rescueOptions().map((o, i) => action('rescue:' + i, `${o.name} · ${Demo.cards[o.name].desc}`, '', 'pill on')).join('')
      panel('濒死救援', `<p>${roleOf(q).name} 目前 ${q.hp} 血，需回复 ${1 - q.hp} 点救活。</p><div class="row">${opts}</div><div class="row">${action('giveup', '跳过救援', '', 'pill')}</div>`, false, true)
      break
    }
    case 'retain':
      panel('机械臂已毁', `<p>选择保留一件武器：</p><div class="row">${['weapon', 'second'].map(k => action('retain:' + k, gearText(me.gear[k]), '', 'pill')).join('')}</div>`, false, true)
      break
    default: selection = []; pickPanel()
  }
}

function skillPanel() {
  const opts = game.skillOptions()
  if (!opts.length) return
  if (['hide', 'steal'].includes(game.skill)) {
    if (!sendGuestAction({ kind: 'skill', index: 0 })) commit(game.activate(0))
    return
  }
  if (game.skill === 'boost') {
    mode = 'skill'
    const list = opts.map((o, i) => action('skillUse:' + i, o.name, '', 'pill on')).join('')
    panel('星轨爆发 · 选择本回合增幅', `<p>${roleOf(game.current).skill}</p><div class="row center">${list}</div>`)
    return
  }
  mode = 'skill'
  const craft = game.skill === 'craft'
  const list = opts.map((o, i) => craft
    ? action('skillUse:' + i, `<img src="${imageFor('art' + Demo.cards[o.name].art)}" alt=""><span><b>${o.name}</b><small>${Demo.cards[o.name].desc}</small></span>`, '', 'entry')
    : action('skillUse:' + i, `${heroName(o.side)} · 禁${o.name}`, '', 'pill')).join('')
  panel(skillTitles[game.skill], `<p>${roleOf(game.current).skill}</p><div class="${craft ? 'catalog transformations' : 'row'}">${list}</div>`, craft)
}

function setupPanel() {
  panel('⚔️ 自由对战设置（V2.0 深度规则）',
    `<div class="row">${[2, 4].map(n => action('count:' + n, n === 4 ? '四人组队 · 2 对 2' : '双人单挑 · 1 对 1', '', 'pill' + (setup.count === n ? ' on' : ''))).join('')}</div>
     <p>全套 V2.0 电子化规则：墨力 AP、燃纸、暗置盖牌、蓄力核爆、元素反应、10大空间法则与战术 AI！</p>
     <label>开局空间　<select id="initialMap">${Realms.map(r => `<option value="${r.key}" ${r.key === setup.scene ? 'selected' : ''}>${r.name} · ${r.law}</option>`).join('')}</select></label>
     <div class="row between"><small>随时可在顶部切换到「🗺️ 纸上远征」</small>${action('start', '抽取角色开战', '', 'brush')}</div>`)
}

function show(name, arg) {
  if (flash) { clearTimeout(contactTimer); battleEffects.stop(); battleAudio.stopCue(); flash = null; paint(); refreshAudio() }
  mode = name
  switch (name) {
    case 'expedition': openExpeditionPanel(); break
    case 'map': {
      const list = Realms.map(r => `<div class="entry ${r.key === game.field.key ? 'trial' : ''}">
        <img src="${sceneImage(r.key)}" alt=""><span><b>${r.name} · 【${r.law}】</b><small>${r.lawDesc}</small></span></div>`).join('')
      panel('十大空间法则一览', `<p>当前场地：<b>${game.realmInfo().name}（${game.realmInfo().law}）</b>。使用「飞船」或「空间转换」可切换至本方空间激活对应法则！</p><div class="catalog">${list}</div>`, true)
      break
    }
    case 'library': {
      const types = ['全部', ...Object.keys(categories)]
      const list = Object.values(Demo.cards).filter(c => filter === '全部' || filter === c.type)
      const body = `<div class="row tabs">${types.map(t => action('filter:' + t, t, '', filter === t ? 'pill on' : 'pill')).join('')}</div>
        <div class="catalog">${list.map(c => `<div class="entry"><img src="${imageFor('art' + c.art)}" alt=""><span><b>${c.name} (${c.cost}墨)</b><small>${c.type} · ${(c.tags || []).join('/')} · ${c.detail || c.desc}</small></span></div>`).join('')}</div>`
      panel('V2.0 电子化手稿图鉴（93张，含复活神卡·拦截导弹）', body, true)
      break
    }
    case 'viewDeck': {
      if (!expedition) return
      const body = `<div class="catalog">${expedition.deck.map(item => {
        const c = Demo.cards[item.name], upg = item.upgrade ? RedPenUpgrades.find(u => u.id === item.upgrade) : null
        return `<div class="entry"><img src="${imageFor('art' + c.art)}" alt=""><span><b>${c.name} ${upg ? '✒️' + upg.tag : ''}</b><small>${c.cost}墨 · ${c.desc}</small></span></div>`
      }).join('')}</div>`
      panel(`远征个人牌库（${expedition.deck.length} 张）`, body, true)
      break
    }
    case 'history': {
      let last = 0
      const lines = game.history.map(log => {
        const title = last !== log.round ? `<h4>第 ${log.round} 轮</h4>` : ''
        last = log.round
        return `${title}<div class="event"><b>${heroName(log.side)}</b> ${log.text}</div>`
      }).join('')
      panel('对战记录', lines)
      modal.querySelector('.body').scrollTop = modal.querySelector('.body').scrollHeight
      break
    }
    case 'help': {
      const v2Rules = [
        ['1. 墨力（AP）与燃纸', '每回合回复 3 点墨力（第 4 轮起 4 点），不同牌消耗 0~3 点墨力。每回合可点击「🔥 燃纸」将任意 1 张手牌转化为 +1 墨力 & +1 临时护盾，彻底告别卡手！'],
        ['2. 元素反应与流派连击', '💧水 + ⚡电 =【感电】（无视护盾 +3 伤，且目标下回合墨力 -1）；🔥火 + 💥爆 =【殉爆】（额外溅射敌方全体 2 伤）；冷兵器打💔易伤 =【重创】×1.5倍；装备 ≥2 件机械道具激活【⚙️超频：每回合+1墨力】。'],
        ['3. 蓄力核爆与暗置盖牌', '6 伤以上的核弹（行星撞地球、洲际导弹等）需 1 回合蓄力预警，下回合砸落。可提前点「🎴 暗置盖牌」将拦截导弹/烟雾弹/水屏障/老鼠夹/麻醉剂盖在场上，敌方出招瞬间自动反制！'],
        ['4. 十大空间法则', '每个空间都有独特规则（点击顶部空间名称查看）。用「飞船/空间转换」抢夺场地能彻底逆转战局！'],
        ['5. 🗺️ 纸上远征（肉鸽模式）', '点击顶部「纸上远征」：挑选英雄携带 10 张专属牌组 + 遗物，连闯 5 关，战后三选一构筑牌库，在笔墨营地用「红笔批注」永久改造卡牌，最终挑战二阶段狂暴首领！']
      ]
      panel('纸上风云 V2.0 · 电子觉醒规则', v2Rules.map(([h, t]) => `<h3>${h}</h3><p>${t}</p>`).join(''))
      break
    }
    case 'pile': {
      const pile = game.mode === 'expedition' ? game.playerPile : game.pile
      const disc = game.mode === 'expedition' ? game.playerDiscard : game.discard
      panel('牌库状态', `<p>剩余抽牌堆 <b>${pile.length}</b> 张，弃牌堆 <b>${disc.length}</b> 张。摸空后自动洗回。</p>`)
      break
    }
    case 'gear': {
      const [side, slot] = arg.split('-')
      const item = equippedItems(game.players[+side]).find(x => x.slot === slot)
      if (!item) return closePanel()
      panel(`${heroName(+side)} · ${item.name}`, `<div class="gearDetail"><img src="${imageFor('art' + item.art)}" alt=""><div><h3>${item.stat}</h3><p>${item.detail}</p></div></div>`)
      break
    }
    case 'profile': {
      const p = game.players[+arg], r = roleOf(p)
      const gear = Object.values(p.gear)
      panel(`${r.name} · ${sideName(+arg)}`,
        `<p>生命 ${p.hp}/${p.max}　攻击 +${game.bonus(p)}　手牌 ${p.hand.length}　墨力 ${p.ap}/${p.maxAp}</p>
         <h3>固有能力</h3><p>${r.skill || r.desc || ''}</p>
         <h3>场上装备</h3><p>${gear.map(gearText).join('、') || '暂无装备'}</p>
         <h3>暗置盖牌</h3><p>${p.side === 0 ? (p.traps.map(t => t.name).join('、') || '无') : `暗置了 ${p.traps.length} 张牌`}</p>`)
      break
    }
    case 'setup':
      if (netState.active) { net.close(); netState = { active: false, role: null, mySeat: 0, roomCode: '', inviteUrl: '', status: '未联机' }; syncNav() }
      setup = { count: game.players.length === 4 ? 4 : 2, scene: game.initial }
      setupPanel()
      break
    case 'pvp':
      openPvpPanel()
      break
    case 'over': {
      if (game.mode === 'expedition' && expedition) {
        expedition.onBattleEnd(game)
        openExpeditionPanel()
        return
      }
      panel(outcome(), `<p>第 ${game.round} 轮 · ${game.alive.map(p => `${roleOf(p).name} 剩 ${fmtNum(p.hp)} 血`).join('，') || '双方全灭'}</p>
        <div class="row center">${action('history', '查看战报', 'log', 'pill')}${action(netState.active ? 'pvpRematch' : 'setup', '再来一局', '', 'brush')}</div>`)
      break
    }
  }
}

function openPvpPanel(prefillRoom = '') {
  mode = 'pvp'
  const connected = netState.active && net.isOpen()
  const hostWait = netState.active && netState.role === 'host' && !connected
  let body = ''
  if (connected) {
    body = `<p style="color:#167a34;font-weight:700">🟢 已建立 WebRTC 点对点实时联机！房间号：<b>${netState.roomCode}</b>（你是${netState.role === 'host' ? '房主 · 先手' : '访客 · 后手'}） · 实时延迟：<b id="pvpPingLive">${pingBadge().replace(/^ · /, '') || '测速中'}</b></p>
      <div class="row center">
        ${netState.role === 'host' ? action('pvpRematch', '重新洗牌开战', '', 'brush') : ''}
        ${action('close', '返回对局', '', 'pill on')}
        ${action('pvpLeave', '断开联机', '', 'pill')}
      </div>`
  } else if (hostWait) {
    body = `<p>房间已创建！将下方房间号或邀请链接发给好友，好友打开即可直连开战：</p>
      <div class="camp-box" style="margin:10px 0">
        <h3 style="font-size:26px;letter-spacing:3px">${netState.roomCode}</h3>
        <p style="min-height:0;word-break:break-all;font-size:12px">${netState.inviteUrl}</p>
        <div class="row center" style="margin-top:8px">
          ${action('pvpCopy', '📋 复制邀请链接', '', 'brush')}
          ${action('pvpLeave', '取消等待', '', 'pill')}
        </div>
      </div>
      <p style="text-align:center;color:#7a5a3a">⏳ ${netState.status}</p>`
  } else {
    body = `<p>基于 <b>WebRTC 点对点直连</b>，无需服务器，在 GitHub Pages 上即可直接与好友 1v1 联机对战！</p>
      <div class="camp-choices">
        <div class="camp-box">
          <h3>🏠 创建房间（房主）</h3>
          <p>生成房间号与一键邀请链接，好友点开即连。</p>
          ${action('pvpHost', '创建联机房间', '', 'brush')}
        </div>
        <div class="camp-box">
          <h3>🔗 加入房间（好友）</h3>
          <p>输入好友发来的 6 位房间号（如 PB1234）：</p>
          <input id="pvpRoomInput" value="${prefillRoom}" placeholder="例如 PB1234" style="width:86%;padding:6px 10px;border-radius:6px;border:1.5px solid #6b4e34;margin-bottom:8px;text-align:center;font-weight:700;text-transform:uppercase">
          ${action('pvpJoin', '加入对战', '', 'brush')}
        </div>
      </div>
      <p id="pvpStatusText" style="text-align:center;color:#a3281d;font-weight:700">${netState.status !== '未联机' ? netState.status : ''}</p>`
  }
  panel('🌐 实时联机对战（WebRTC P2P）', body, true)
}

function position(i) {
  const arena = $('battleFx').getBoundingClientRect()
  const slotIdx = displaySlot(i)
  const box = $('p' + slotIdx).querySelector('.portrait').getBoundingClientRect()
  return {
    x: (box.x + box.width / 2 - arena.x) / arena.width,
    y: (box.y + box.height * .48 - arena.y) / arena.height,
    scale: game.players.length === 2 ? 1 : Math.min(1, box.height / (arena.height * .59))
  }
}

function advance(result, fromRemote = false) {
  selected = null
  flash = result || null
  clearTimeout(contactTimer)
  battleEffects.stop()
  paint()
  if (!fromRemote) syncToPeer(result || null)
  if (!result) refreshAudio()
  if (result) {
    const card = result.card ? Demo.cards[result.card] : null
    const cue = cueFor(result)
    const inMotion = motionOn()
    const contact = () => {
      if (card?.kind === 'realm') paintRealm(game.field, inMotion)
      document.querySelectorAll('.pending-hit').forEach(el => el.classList.remove('pending-hit'))
      refreshAudio()
    }
    if (inMotion) {
      game.players.forEach((p, i) => { if (result.before && p.hp !== result.before[i]) $('p' + displaySlot(i)).classList.add('pending-hit') })
      $('middle').classList.add('pending-hit')
      contactTimer = setTimeout(contact, (cue.duration / prefs.speed) * cue.impact)
    } else contact()
    battleAudio.paper('place')
    battleAudio.cue(cue, result.barrier, displaySlot(result.target) % 2)
    if (inMotion && card) battleEffects.play({ ...result, point: position(result.target), origin: position(result.source) }, card.art, prefs.speed)
  }
  schedule()
}

function schedule() {
  clearTimeout(timer)
  if (modal.open) return
  if (flash) {
    const cue = cueFor(flash)
    timer = setTimeout(() => {
      if (game.pendingChargeEvent && (!netState.active || netState.role === 'host')) {
        const ev = game.pendingChargeEvent
        game.pendingChargeEvent = null
        advance(ev)
      } else advance(null, true)
    }, (prefs.motion ? cue.duration + 100 : 400) / prefs.speed)
  } else if (game.pendingChargeEvent && (!netState.active || netState.role === 'host')) {
    const ev = game.pendingChargeEvent
    game.pendingChargeEvent = null
    advance(ev)
  } else if (game.phase === 'over') show('over')
  else if (netState.active) {
    if (isMyDecision() && game.phase !== 'play') decision()
  } else if (game.actor !== 0) timer = setTimeout(() => advance(game.aiStep()), 340 / prefs.speed)
  else if (game.phase !== 'play') decision()
}

function commit(result) { modal.close(); mode = ''; advance(result) }
function closePanel() { modal.close(); mode = ''; if (game.phase !== 'over' || flash) schedule() }

function act(key) {
  const idx = key.indexOf(':')
  const a = idx === -1 ? key : key.slice(0, idx)
  const b = idx === -1 ? undefined : key.slice(idx + 1)
  battleAudio.unlock()
  if (a !== 'audio' && !flash) refreshAudio()

  switch (a) {
    case 'close': closePanel(); break
    case 'speed':
      prefs.speed = prefs.speed === 1 ? 2 : 1
      save('paper-prefs-v2', prefs)
      syncNav()
      break
    case 'audio': {
      const enable = !(prefs.music || prefs.sound)
      prefs.music = enable; prefs.sound = enable
      save('paper-prefs-v2', prefs)
      syncNav(); refreshAudio()
      break
    }
    case 'filter': filter = b; show('library'); break
    case 'count': setup.count = +b; setupPanel(); break
    case 'start':
      net.close()
      netState = { active: false, role: null, mySeat: 0, roomCode: '', inviteUrl: '', status: '未联机' }
      syncNav()
      draftState = { context: 'duel', count: setup.count || 2, scene: setup.scene || 'peak', options: drawThreeHeroes(), rerolls: 1 }
      openDraftPanel()
      break
    case 'draftReroll':
      if (draftState && draftState.rerolls > 0) {
        draftState.rerolls--
        draftState.options = drawThreeHeroes(draftState.options)
        openDraftPanel()
      }
      break
    case 'expToggleAll':
      expPickAll = !expPickAll
      openExpeditionPanel()
      break
    case 'draftPick': {
      const heroId = +b
      if (!draftState) break
      if (draftState.context === 'expedition') {
        draftState = null
        expedition = new Expedition(heroId)
        openExpeditionPanel()
      } else if (draftState.context === 'pvp') {
        draftState.lockedHero = heroId
        if (netState.role === 'host') {
          pvpDraft.hostHero = heroId
          openDraftPanel()
          tryStartPvpAfterDraft()
        } else {
          net.send({ type: 'draftPick', heroId })
          stopDraftRetry()
          draftRetryTimer = setInterval(() => {
            if (draftState?.lockedHero && netState.active && netState.role === 'guest') {
              net.send({ type: 'draftPick', heroId: draftState.lockedHero })
            } else stopDraftRetry()
          }, 1500)
          openDraftPanel()
        }
      } else {
        const count = draftState.count || 2
        const scene = draftState.scene || 'peak'
        const others = Records.characters.filter(c => c.power && c.id !== heroId).map(c => c.id)
        for (let i = others.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[others[i], others[j]] = [others[j], others[i]]
        }
        const ids = [heroId, ...others.slice(0, count - 1)]
        draftState = null
        game = new DuelV2({ count, ids, scene, mode: 'duel' })
        battleAudio.stopCue(); commit()
      }
      break
    }
    case 'pvpHost':
      netState = { active: true, role: 'host', mySeat: 0, roomCode: '生成中...', inviteUrl: '', status: '正在连接信令服务器...' }
      openPvpPanel()
      net.host({
        onReady: ({ code, inviteUrl }) => {
          netState.roomCode = code; netState.inviteUrl = inviteUrl; netState.status = '等待好友加入房间...'
          syncNav(); openPvpPanel()
        },
        onConnect: () => {
          netState.status = '好友已加入！进入三选一选将...'
          syncNav(); startPvpDraft()
        },
        onMessage: handlePeerMessage,
        onPing: updatePingUI,
        onClose: () => {
          netState.status = '对方已断开连接（房间仍可重连，或点击取消等待）'
          syncNav(); openPvpPanel()
        },
        onWarn: msg => {
          netState.status = '⚠️ ' + msg
          openPvpPanel()
        },
        onError: err => {
          netState.status = '联机出错：' + (err?.message || err)
          netState.active = false; syncNav(); openPvpPanel()
        }
      })
      break
    case 'pvpJoin': {
      const code = ($('pvpRoomInput')?.value || b || '').trim().toUpperCase()
      if (!code) return
      netState = { active: true, role: 'guest', mySeat: 1, roomCode: code, inviteUrl: '', status: `正在连接房间 ${code}...` }
      openPvpPanel(code)
      net.join(code, {
        onConnect: () => {
          netState.status = '连接成功！等待房主发牌...'
          syncNav(); openPvpPanel()
        },
        onMessage: handlePeerMessage,
        onPing: updatePingUI,
        onClose: () => {
          netState.status = '与房主断开连接'
          netState.active = false; syncNav(); openPvpPanel()
        },
        onError: err => {
          netState.status = '加入失败：' + (err?.message || '房间不存在或网络受限')
          netState.active = false; syncNav(); openPvpPanel(code)
        }
      })
      break
    }
    case 'pvpCopy':
      navigator.clipboard?.writeText(netState.inviteUrl).then(() => {
        netState.status = '✅ 邀请链接已复制！快发给好友吧'
        openPvpPanel()
      }).catch(() => {})
      break
    case 'pvpRematch':
      if (netState.active && netState.role === 'host') {
        startPvpDraft()
      }
      break
    case 'pvpResync':
      if (netState.active) {
        if (netState.role === 'guest') {
          if (draftState?.lockedHero) net.send({ type: 'draftPick', heroId: draftState.lockedHero })
          else net.send({ type: 'needSync' })
        } else if (netState.role === 'host') {
          if (draftState && pvpDraft.hostHero && pvpDraft.guestHero) tryStartPvpAfterDraft()
          else if (!draftState) syncToPeer(null)
        }
      }
      break
    case 'pvpLeave':
      stopDraftRetry()
      net.close()
      netState = { active: false, role: null, mySeat: 0, roomCode: '', inviteUrl: '', status: '已断开联机' }
      syncNav(); openPvpPanel()
      break
    case 'expStart':
      expedition = new Expedition(+b)
      openExpeditionPanel(); break
    case 'expReset':
      Expedition.clear(); expedition = null
      openExpeditionPanel(); break
    case 'expEnter': {
      if (expedition.status === 'battle' && game.mode === 'expedition' && game.phase !== 'over') {
        closePanel(); return
      }
      const nextDuel = expedition.startCurrentNode()
      if (nextDuel) { game = nextDuel; battleAudio.stopCue(); commit() }
      else openExpeditionPanel()
      break
    }
    case 'expContinue': show('over'); break
    case 'expPick':
      expedition.pickRewardCard(b || null)
      openExpeditionPanel(); break
    case 'campRest':
      expedition.campRest(); openExpeditionPanel(); break
    case 'campUpgradeMenu': openCampUpgradeMenu(); break
    case 'campPickUpgCard': openCampUpgradeStamps(+b); break
    case 'campApplyUpg':
      expedition.campUpgrade(campUpgradeTarget, b); openExpeditionPanel(); break
    case 'campRemoveMenu': openCampRemoveMenu(); break
    case 'campApplyRemove':
      expedition.campRemove(+b); openExpeditionPanel(); break
    case 'hand':
      if (!isMyTurn() || game.phase !== 'play' || flash) return
      battleAudio.paper(selected === +b ? 'place' : 'slide')
      selected = selected === +b ? null : +b
      paint(); break
    case 'cancel': selected = null; paint(); break
    case 'play': {
      if (!isMyTurn() || selected == null || flash) break
      const piece = game.current.hand.find(c => c.uid === selected)
      if (game.isProxy(cardDef(piece))) proxyPanel()
      else chooseTarget()
      break
    }
    case 'trap':
      if (isMyTurn() && selected != null && !flash) {
        if (!sendGuestAction({ kind: 'trap', uid: selected })) advance(game.setTrap(selected))
      }
      break
    case 'burn':
      if (isMyTurn() && selected != null && !flash) {
        if (!sendGuestAction({ kind: 'burn', uid: selected })) advance(game.burnCard(selected))
      }
      break
    case 'as': chooseTarget(b); break
    case 'target': {
      const item = game.current.hand.find(c => c.uid === selected)
      const c = chosenAs ? Demo.cards[chosenAs] : cardDef(item)
      const opt = game.targets(c)[+b]
      if (sendGuestAction({ kind: 'play', uid: selected, as: chosenAs, side: opt.side, slot: opt.slot })) {
        modal.close(); mode = ''; selected = null; paint()
      } else commit(game.play(selected, chosenAs, opt.side, opt.slot))
      break
    }
    case 'skill': skillPanel(); break
    case 'skillUse':
      if (sendGuestAction({ kind: 'skill', index: +b })) { modal.close(); mode = '' }
      else commit(game.activate(+b))
      break
    case 'counter':
      if (sendGuestAction({ kind: 'counter', uid: b == null ? null : +b })) { modal.close(); mode = '' }
      else commit(game.counter(b == null ? null : +b))
      break
    case 'retain':
      if (sendGuestAction({ kind: 'retain', slot: b })) { modal.close(); mode = '' }
      else { game.retain(b); commit() }
      break
    case 'rescue': {
      const pick = game.rescueOptions()[+b]
      if (sendGuestAction({ kind: 'rescue', uid: pick.uid, name: pick.name })) { modal.close(); mode = '' }
      else commit(game.saveLife(pick.uid, pick.name))
      break
    }
    case 'giveup':
      if (sendGuestAction({ kind: 'giveup' })) { modal.close(); mode = '' }
      else { game.concede(); commit() }
      break
    case 'end':
      if (!flash && isMyTurn()) {
        if (!sendGuestAction({ kind: 'end' }) && game.end()) advance()
      }
      break
    case 'choose': {
      const max = game.keep
      if (selection.includes(+b)) selection = selection.filter(c => c !== +b)
      else if (selection.length < max) selection.push(+b)
      pickPanel(); break
    }
    case 'confirm':
      if (sendGuestAction({ kind: 'choose', ids: selection })) { modal.close(); mode = '' }
      else if (game.choose(selection)) commit()
      break
    default: show(a, b)
  }
}

const dragSystem = createCardDragSystem({
  getGame: () => game,
  getMySeat: mySeat,
  canInteract: () => !modal.open && isMyTurn() && game.phase === 'play' && !flash,
  onSound: name => { battleAudio.unlock(); battleAudio.paper(name) },
  onBurn: uid => { if (!sendGuestAction({ kind: 'burn', uid })) advance(game.burnCard(uid)) },
  onTrap: uid => { if (!sendGuestAction({ kind: 'trap', uid })) advance(game.setTrap(uid)) },
  onProxy: uid => { selected = uid; proxyPanel() },
  onPlay: (uid, side) => {
    const piece = game.current.hand.find(c => c.uid === uid)
    if (!piece) return
    const c = cardDef(piece)
    if (side != null) {
      const opts = game.targets(c).filter(t => t.side === side)
      const direct = opts.find(t => t.slot === '' || t.slot === 'cage') || opts[0]
      if (direct) {
        if (!sendGuestAction({ kind: 'play', uid, as: null, side: direct.side, slot: direct.slot })) {
          advance(game.play(uid, null, direct.side, direct.slot))
        }
      }
    } else {
      const opts = game.targets(c)
      if (opts.length === 1) {
        if (!sendGuestAction({ kind: 'play', uid, as: null, side: opts[0].side, slot: opts[0].slot })) {
          advance(game.play(uid, null, opts[0].side, opts[0].slot))
        }
      } else { selected = uid; chooseTarget() }
    }
  }
})

document.addEventListener('visibilitychange', () => battleAudio.visibility(prefs, battleStage(game)))
document.addEventListener('pointerdown', () => { battleAudio.unlock(); refreshAudio() }, { once: true })
document.addEventListener('click', e => {
  if (dragSystem.shouldSuppressClick()) return
  const btn = e.target.closest('button[data-act]')
  if (btn) { act(btn.dataset.act); return }
  if (e.target === modal && !['choices', 'expedition'].includes(mode)) closePanel()
})
modal.addEventListener('cancel', e => { e.preventDefault(); if (mode !== 'choices') closePanel() })
modal.addEventListener('change', e => { if (e.target.id === 'initialMap') setup.scene = e.target.value })
document.addEventListener('keydown', e => {
  if (modal.open || game.active || game.phase !== 'play') return
  if (e.key === 'Escape') act('cancel')
  if (/^[1-9]$/.test(e.key)) {
    const piece = game.current.hand[Number(e.key) - 1]
    if (piece) act('hand:' + piece.uid)
  }
})

function openWelcomePanel() {
  mode = 'welcome'
  panel('纸上风云 · 电子觉醒 V2.0', `
    <p style="text-align:center;margin-bottom:12px">已全面重构为电子化策略卡牌：<b>贝塞尔曲线拖动释放</b> · <b>墨力无限连攻</b> · <b>概率暴击与小数乘区</b> · <b>十大空间法则</b></p>
    <div class="camp-choices">
      <div class="camp-box">
        <h3>🗺️ 纸上远征（肉鸽爬塔）</h3>
        <p>10 张专属构筑牌库 + 遗物 + 红笔改卡 + 二阶段狂暴首领战！</p>
        ${action('expedition', '开启远征', '', 'brush')}
      </div>
      <div class="camp-box">
        <h3>🌐 好友实时联机</h3>
        <p>生成房间号与邀请链接，WebRTC 点对点直连 1v1 对战！</p>
        ${action('pvp', '创建 / 加入房间', '', 'brush')}
      </div>
      <div class="camp-box">
        <h3>⚔️ 自由对战（1v1 / 2v2）</h3>
        <p>随机三选一挑选英雄，拖动卡牌体验贝塞尔瞄准与元素连招！</p>
        ${action('start', '🎲 三选一开战', '', 'brush')}
      </div>
    </div>`, true)
}

syncNav()
advance(null, true)

// 如果链接自带 ?room=PBxxxx，自动弹出联机加入并尝试直连；否则展示模式选择欢迎页
const inviteRoom = new URLSearchParams(window.location.search).get('room')
if (inviteRoom) {
  openPvpPanel(inviteRoom)
  act('pvpJoin:' + inviteRoom)
} else {
  openWelcomePanel()
}

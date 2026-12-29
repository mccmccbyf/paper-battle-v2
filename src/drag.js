/* 杀戮尖塔式贝塞尔曲线拖动释放与瞄准系统 */
import { Demo } from './data.js'
import { cardDef, isAttack, roleOf, fmtNum } from './engine.js'

export function createCardDragSystem({ getGame, getMySeat = () => 0, canInteract, onPlay, onProxy, onTrap, onBurn, onSound }) {
  const layer = document.getElementById('dragLayer')
  const svg = document.getElementById('bezierSvg')
  const ghostHost = document.getElementById('dragGhost')
  const dropZoneBurn = document.getElementById('dropBurn')
  const dropZoneTrap = document.getElementById('dropTrap')
  const dropZoneCenter = document.getElementById('dropCenter')
  const aimTip = document.getElementById('aimTip')

  let drag = null
  let suppressClickUntil = 0

  function isTargetedCard(game, piece) {
    const c = cardDef(piece)
    if (!c || game.isProxy(c)) return false
    return isAttack(c) || ['sleep', 'dot', 'cage', 'smoke', 'full', 'intercept'].includes(c.kind)
  }

  function isHelpfulCard(c) {
    return ['smoke', 'full', 'food', 'medics'].includes(c.kind)
  }

  function evalQuad(p0, p1, p2, t) {
    const u = 1 - t
    const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x
    const y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y
    const dx = 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x)
    const dy = 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y)
    return { x, y, angle: Math.atan2(dy, dx) * 180 / Math.PI }
  }

  function drawBezier(x0, y0, x2, y2, state = 'idle') {
    const dx = x2 - x0, dy = y2 - y0
    const dist = Math.hypot(dx, dy)
    const lift = Math.max(110, Math.min(280, dist * 0.45))
    const p0 = { x: x0, y: y0 }
    const p2 = { x: x2, y: y2 }
    const p1 = { x: x0 + dx * 0.42, y: Math.min(y0, y2) - lift }

    const colorMap = {
      idle: { fill: '#f6c866', stroke: '#3a220c', glow: 'rgba(255, 205, 95, 0.7)' },
      atk:  { fill: '#ff4d2e', stroke: '#450904', glow: 'rgba(255, 70, 40, 0.9)' },
      heal: { fill: '#4ee68a', stroke: '#0c3b1e', glow: 'rgba(78, 230, 138, 0.85)' },
      trap: { fill: '#b88aff', stroke: '#28114d', glow: 'rgba(184, 138, 255, 0.85)' },
      burn: { fill: '#ff8c3a', stroke: '#4a1b04', glow: 'rgba(255, 140, 58, 0.9)' }
    }
    const pal = colorMap[state] || colorMap.idle

    const steps = Math.max(10, Math.min(20, Math.floor(dist / 26)))
    let html = `<path class="bz-trail" d="M ${p0.x} ${p0.y} Q ${p1.x} ${p1.y} ${p2.x} ${p2.y}" stroke="${pal.fill}" />`

    for (let i = 1; i < steps; i++) {
      const t = i / steps
      const pt = evalQuad(p0, p1, p2, t)
      const scale = 0.52 + t * 0.62
      html += `<g transform="translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)}) rotate(${pt.angle.toFixed(1)}) scale(${scale.toFixed(2)})">
        <polygon points="-7,-5 8,0 -7,5 -3,0" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="1.3" />
      </g>`
    }

    // 箭头头部
    const head = evalQuad(p0, p1, p2, 0.995)
    html += `<g transform="translate(${p2.x.toFixed(1)},${p2.y.toFixed(1)}) rotate(${head.angle.toFixed(1)})">
      <polygon class="bz-head" points="-16,-12 14,0 -16,12 -8,0" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="2" style="filter:drop-shadow(0 0 8px ${pal.glow})" />
    </g>`

    svg.innerHTML = html
  }

  function clearTargetHighlights() {
    for (let i = 0; i < 4; i++) {
      const el = document.getElementById('p' + i)
      el?.classList.remove('drop-target-valid', 'drop-target-active', 'drop-target-heal')
    }
    dropZoneBurn.classList.remove('hot')
    dropZoneTrap.classList.remove('hot')
    dropZoneCenter.classList.remove('hot')
    aimTip.hidden = true
  }

  function fighterElForSide(side) {
    return document.querySelector(`.fighter[data-side="${side}"]`) || document.getElementById('p' + side)
  }

  function hitBox(el, x, y, pad = 12) {
    if (!el || el.hidden) return false
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return false
    return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad
  }

  function previewLabel(game, piece, targetSide) {
    const c = cardDef(piece), p = game.players[getMySeat()], q = game.players[targetSide]
    if (isAttack(c)) {
      if (p.cage) return `⛓️ 击打囚笼（剩余 ${fmtNum(p.cage)}）`
      const dmg = game.previewDamage(piece, null, p, q)
      const critPct = Math.round(game.critChance(piece, null, p, q) * 100)
      const tags = c.tags || []
      const extra = [`💥${critPct}%暴击`]
      if (game.alienResist(q, c)) extra.push('👽抗性×0.45')
      if (tags.includes('电') && q.marks?.wet) extra.push('⚡感电×1.35!')
      if (tags.includes('爆') && q.marks?.burn) extra.push('💥殉爆×1.25!')
      if (c.family === '生物') extra.push('🐾35%连啃')
      if (c.charge && !game.hasRelic('cosmos', p)) return `☄️ 锁定蓄力核爆 ~${fmtNum(dmg)} 伤 · ${extra.join(' ')}`
      return `⚔️ ${roleOf(q).name} · 基准 ${fmtNum(dmg)} 伤 · ${extra.join(' ')}`
    }
    if (c.kind === 'full') return `💚 ${roleOf(q).name} 回复满血`
    if (c.kind === 'smoke') return `💨 掩护 ${roleOf(q).name}`
    if (c.kind === 'cage') return `⛓️ 囚禁 ${roleOf(q).name} (${c.value}点)`
    if (c.kind === 'sleep') return `💤 催眠 ${roleOf(q).name}`
    if (c.kind === 'dot') return `☠️ 中毒 ${roleOf(q).name}`
    if (c.kind === 'intercept') return q.charging ? `🚀 摧毁蓄力大招并反伤3!` : `🚀 目标未蓄力（拖到左侧暗置！）`
    return `✨ 对 ${roleOf(q).name} 使用 ${c.name}`
  }

  function startVisualDrag(e) {
    const { game, piece, cardEl, targeted, reason, canBurn, canTrap } = drag
    drag.active = true
    cardEl.classList.add('dragging-origin')
    layer.hidden = false
    onSound?.('slide')

    // 克隆卡牌作为悬浮实体
    const clone = cardEl.cloneNode(true)
    clone.classList.remove('dragging-origin', 'chosen')
    clone.classList.add('drag-ghost-card', targeted ? 'docked' : 'floating')
    clone.removeAttribute('data-act')
    ghostHost.innerHTML = ''
    ghostHost.appendChild(clone)
    drag.ghost = clone

    // 显示快捷热区（燃纸 / 暗置）
    dropZoneBurn.hidden = !canBurn
    dropZoneTrap.hidden = !canTrap
    dropZoneCenter.hidden = targeted || !!reason

    // 标出所有合法目标
    if (targeted && !reason) {
      const c = cardDef(piece)
      const helpful = isHelpfulCard(c)
      for (const side of drag.validSides) {
        const el = fighterElForSide(side)
        el?.classList.add('drop-target-valid')
        if (helpful) el?.classList.add('drop-target-heal')
      }
    }
  }

  function updateDrag(e) {
    if (!drag) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (!drag.active) {
      if (Math.hypot(dx, dy) < 14) return
      startVisualDrag(e)
    }

    const { game, piece, targeted, reason, canBurn, canTrap, ghost } = drag
    const c = cardDef(piece)
    const x = e.clientX, y = e.clientY
    const vx = x - (drag.lastX ?? x)
    drag.lastX = x

    clearTargetHighlights()
    drag.hoverAction = null

    // 1. 优先检测快捷热区：燃纸 / 暗置
    if (canBurn && hitBox(dropZoneBurn, x, y, 10)) {
      dropZoneBurn.classList.add('hot')
      drag.hoverAction = { type: 'burn' }
      aimTip.textContent = '🔥 松手燃纸：+1 墨力 & +1 临时护盾'
      aimTip.style.left = x + 'px'; aimTip.style.top = (y - 36) + 'px'
      aimTip.hidden = false
    } else if (canTrap && hitBox(dropZoneTrap, x, y, 10)) {
      dropZoneTrap.classList.add('hot')
      drag.hoverAction = { type: 'trap' }
      aimTip.textContent = `🎴 松手暗置「${c.name}」：敌方出招瞬间自动反制`
      aimTip.style.left = x + 'px'; aimTip.style.top = (y - 36) + 'px'
      aimTip.hidden = false
    } else if (targeted) {
      // 指向型：检测是否瞄准合法角色
      if (!reason) {
        let hitSide = null
        for (const side of drag.validSides) {
          if (hitBox(fighterElForSide(side), x, y, 18)) {
            hitSide = side; break
          }
        }
        // 囚笼状态允许拖到中央任意高处击打自身囚笼
        const deskRect = document.querySelector('.desk').getBoundingClientRect()
        const mySide = getMySeat()
        if (hitSide == null && game.players[mySide].cage > 0 && isAttack(c) && y < deskRect.top - 24) {
          hitSide = mySide
        }
        if (hitSide != null) {
          const el = fighterElForSide(hitSide)
          el?.classList.add('drop-target-active')
          drag.hoverAction = { type: 'target', side: hitSide }
          aimTip.textContent = previewLabel(game, piece, hitSide)
          aimTip.style.left = x + 'px'; aimTip.style.top = (y - 38) + 'px'
          aimTip.hidden = false
        }
      } else {
        const deskRect = document.querySelector('.desk').getBoundingClientRect()
        if (y < deskRect.top - 20) {
          aimTip.textContent = `⚠️ ${reason}（可拖至右侧🔥燃纸）`
          aimTip.style.left = x + 'px'; aimTip.style.top = (y - 36) + 'px'
          aimTip.hidden = false
        }
      }
    } else {
      // 非指向型：拖到牌桌上方释放区即可打出
      const deskRect = document.querySelector('.desk').getBoundingClientRect()
      if (y < deskRect.top - 18) {
        if (!reason) {
          dropZoneCenter.classList.add('hot')
          drag.hoverAction = { type: 'play' }
        } else {
          aimTip.textContent = `⚠️ ${reason}（可拖至右侧🔥燃纸）`
          aimTip.style.left = x + 'px'; aimTip.style.top = (y - 36) + 'px'
          aimTip.hidden = false
        }
      }
    }

    // 渲染贝塞尔箭头或悬浮跟随卡牌
    if (targeted) {
      const originX = window.innerWidth * 0.5
      const deskTop = document.querySelector('.desk').getBoundingClientRect().top
      const originY = deskTop - 16
      ghost.style.left = originX + 'px'
      ghost.style.top = (originY + 34) + 'px'
      const bzState =
        drag.hoverAction?.type === 'burn' ? 'burn' :
        drag.hoverAction?.type === 'trap' ? 'trap' :
        drag.hoverAction?.type === 'target' ? (isHelpfulCard(c) ? 'heal' : 'atk') : 'idle'
      drawBezier(originX, originY, x, y, bzState)
    } else {
      svg.innerHTML = ''
      const tilt = Math.max(-18, Math.min(18, vx * 0.7))
      ghost.style.left = x + 'px'
      ghost.style.top = y + 'px'
      ghost.style.transform = `translate(-50%, -50%) rotate(${tilt.toFixed(1)}deg) scale(${drag.hoverAction ? 1.08 : 1.02})`
      ghost.classList.toggle('ready-glow', !!drag.hoverAction)
    }
  }

  function finishDrag(commit = true) {
    if (!drag) return
    const wasActive = drag.active
    const action = drag.hoverAction
    const uid = drag.uid
    const piece = drag.piece
    drag.cardEl?.classList.remove('dragging-origin')
    clearTargetHighlights()
    svg.innerHTML = ''
    ghostHost.innerHTML = ''
    layer.hidden = true
    drag = null

    if (wasActive) {
      suppressClickUntil = performance.now() + 220
      if (commit && action) {
        if (action.type === 'burn') onBurn(uid)
        else if (action.type === 'trap') onTrap(uid)
        else if (action.type === 'play') {
          const game = getGame()
          if (game.isProxy(cardDef(piece))) onProxy(uid)
          else onPlay(uid, null)
        } else if (action.type === 'target') {
          onPlay(uid, action.side)
        }
      }
    }
  }

  document.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !canInteract()) return
    const cardEl = e.target.closest('#hand button.card[data-act^="hand:"]')
    if (!cardEl) return
    const uid = Number(cardEl.dataset.act.split(':')[1])
    const game = getGame()
    const p = game.players[getMySeat()]
    const piece = p.hand.find(x => x.uid === uid)
    if (!piece) return
    const c = cardDef(piece)
    const reason = game.reason(piece)
    const targeted = isTargetedCard(game, piece)
    const validSides = targeted && !reason ? [...new Set(game.targets(c).map(t => t.side))] : []
    const canBurn = !p.burnedThisTurn
    const canTrap = game.canTrap(piece) && p.ap >= Math.min(1, game.cardCost(piece, null, p))

    drag = {
      uid, piece, cardEl, game, targeted, reason, validSides, canBurn, canTrap,
      startX: e.clientX, startY: e.clientY, lastX: e.clientX, active: false, hoverAction: null
    }
  })

  document.addEventListener('pointermove', e => { if (drag) updateDrag(e) })
  document.addEventListener('pointerup', () => { if (drag) finishDrag(true) })
  document.addEventListener('pointercancel', () => { if (drag) finishDrag(false) })
  document.addEventListener('contextmenu', e => {
    if (drag?.active) { e.preventDefault(); finishDrag(false) }
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && drag?.active) finishDrag(false)
  })

  return {
    cancel: () => finishDrag(false),
    shouldSuppressClick: () => performance.now() < suppressClickUntil
  }
}

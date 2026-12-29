/* 纸上风云 Canvas 招式特效 + 电子化元素反应/倍速支持 */
import { cues } from './audio.js'

const forged = ['axe', 'hammer', 'cleaver', 'spear']
const specialMoves = [...forged, 'club', 'meteor', 'bolt', 'tornado', 'shift']
let strikeTextures

function emissionMap(image) {
  const plane = document.createElement('canvas')
  const width = plane.width = image.naturalWidth
  const height = plane.height = image.naturalHeight
  const ctx = plane.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const frame = ctx.getImageData(0, 0, width, height)
  const data = frame.data
  const side = width / 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const peak = Math.max(data[i], data[i + 1], data[i + 2])
      const edge = Math.min(x % side, side - 1 - x % side, y % side, side - 1 - y % side)
      data[i + 3] = Math.max(0, peak - 5) * 1.02 * Math.min(1, edge / (side * .075))
      if (peak <= 5) continue
      for (let j = 0; j < 3; j++) data[i + j] *= 255 / peak
    }
  }
  ctx.putImageData(frame, 0, 0)
  return plane
}

function loadStrikeTextures(imageFor) {
  const textures = {}
  for (const name of ['rock', 'mace', 'blast', 'embers', ...forged]) {
    const image = new Image()
    image.onload = () => {
      textures[name] = ['embers', 'blast'].includes(name) ? emissionMap(image) : image
    }
    image.src = imageFor('fx/' + name)
  }
  return textures
}

function createStrikes(ctx, imageFor) {
  const textures = strikeTextures ||= loadStrikeTextures(imageFor)
  const clamp = v => Math.max(0, Math.min(1, v))
  const lerp = (a, b, t) => a + (b - a) * t
  const ease = v => { const t = clamp(v); return t * t * (3 - 2 * t) }
  const random = idx => { const v = Math.sin(idx * 31.218 + 4.273) * 43758.5453; return v - Math.floor(v) }

  function layer(key, frame, x, y, size, angle = 0, alpha = 1, stretch = 1) {
    const texture = textures[key]
    if (!texture?.width || alpha <= 0 || size < 1) return
    const vfx = key === 'blast' || key === 'embers'
    const columns = vfx ? 2 : forged.includes(key) ? 4 : 6
    const tile = texture.width / columns
    const index = Math.round(frame)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.globalAlpha = clamp(alpha)
    if (vfx) ctx.globalCompositeOperation = 'screen'
    ctx.drawImage(texture, (index % columns) * tile + 1, Math.floor(index / columns) * tile + 1, tile - 2, tile - 2,
      -size / 2, -size * stretch / 2, size, size * stretch)
    ctx.restore()
  }

  function glow(x, y, r, color, amount) {
    if (r < 1 || amount <= 0) return
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color); g.addColorStop(1, 'transparent')
    ctx.save(); ctx.globalAlpha = clamp(amount); ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.restore()
  }

  function stroke(points, color, thickness, opacity) {
    ctx.save(); ctx.lineWidth = thickness; ctx.globalAlpha = clamp(opacity); ctx.strokeStyle = color
    ctx.beginPath(); for (const [x, y] of points) ctx.lineTo(x, y); ctx.stroke(); ctx.restore()
  }

  function debris(x, y, radius, age, count, hue, force) {
    for (let i = 1; i <= count; i++) {
      const a = random(i) * 2 * Math.PI
      const life = age * (1.05 + random(i + 170) * .9) - random(i + 430) * .09
      if (life <= 0 || life >= 1) continue
      const speed = radius * (.38 + random(i + 120)) * force
      const vx = speed * Math.cos(a), vy = speed * Math.sin(a) * .83 - speed * .39
      const sx = x + vx * life, sy = y + vy * life + radius * life * life * 1.35
      const size = radius * (.003 + .024 * random(i + 91) ** 3)
      const opacity = 1 - ease((life - .52) * 2.1)
      if (i % 3) {
        const len = .023 + random(i + 37) * .064
        stroke([[sx, sy], [sx - vx * len, sy - (vy + radius * life * 2.7) * len]], hue, Math.max(.7, size * .4), opacity * .92)
      } else {
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(i + life * (i % 7 + 2)); ctx.globalAlpha = opacity
        ctx.fillStyle = i % 2 ? '#37251b' : '#674333'
        ctx.beginPath(); ctx.moveTo(-1.4 * size, -.2 * size); ctx.lineTo(-.2 * size, -.75 * size); ctx.lineTo(1.3 * size, .3 * size); ctx.lineTo(.22 * size, .95 * size); ctx.closePath(); ctx.fill()
        ctx.fillStyle = hue; ctx.fillRect(-size, -.42 * size, size * 1.6, size * .29); ctx.restore()
      }
    }
  }

  function barrier(x, y, radius, age, water) {
    const fade = 1 - ease(age)
    const light = water ? '#79eeff' : '#ffdb98'
    glow(x, y, radius * .75, water ? '#3096df' : '#e59e3c', fade * .88)
    ctx.save()
    for (let i = 0; i < 3; i++) {
      const t = clamp(age * 1.75 - i * .115)
      if (t === 0) continue
      ctx.strokeStyle = light; ctx.shadowColor = light; ctx.shadowBlur = 9; ctx.globalAlpha = (1 - t) * .94; ctx.lineWidth = 1 + 3 * (1 - t)
      ctx.beginPath(); ctx.ellipse(x, y, radius * (.12 + .27 * t), radius * (.18 + .48 * t), -.29, 0, 2 * Math.PI); ctx.stroke()
    }
    ctx.restore()
    debris(x, y, radius, age, 56, light, 1.24)
  }

  function macePose(t, target, h, size) {
    const load = ease(t / .36), strike = clamp((t - .32) / .68), sweep = strike ** 2.66, after = clamp((t - 1) / .56)
    const rebound = Math.sin(after * Math.PI) * Math.exp(-after * 1.1)
    const angle = -1.05 - load * 1.07 + sweep * 2.55 - rebound * .86
    const length = size * (.76 + load * .14 + .10 * strike + .09 * Math.sin(Math.PI * strike) - after * .26)
    const pivotX = lerp(target - size * 1.42, target - size * .62, .24 * load + .76 * strike ** 1.6) - size * after * .38
    const pivotY = h * .425 + size * (.36 - .14 * load - .17 * sweep + .24 * after + .19 * Math.sin(Math.PI * strike))
    return { x: pivotX + length * .398 * Math.cos(angle - .45), y: pivotY + length * .398 * Math.sin(angle - .45), angle, length, index: clamp(t * .74 + .14 * after) * 23 }
  }

  function mace(t, age, x, y, h, size) {
    const vis = ease(t / .2) * (1 - ease((age - .49) / .51)), pos = macePose(t, x, h, size)
    if (age > 0) { glow(x, y, size * .52, '#200e07', .83 * (1 - age)); layer('embers', 0, x, y, size * (.6 + age * 1.32), .06 * age, (1 - age) * .86) }
    layer('mace', pos.index, pos.x, pos.y, pos.length, pos.angle, vis)
    if (age <= 0) return
    layer('embers', 2, x, y - size * .23, size * (.69 + age), -.18, 1 - ease(age * 1.7))
    layer('blast', 0, x, y, size * (.38 + age * 1.21), .36, 1 - ease(age * 3.4))
    debris(x, y, size, age, 90, '#ffca68', 1.18)
  }

  function meteor(t, age, x, y, h, size) {
    if (t < 1.06) {
      const fall = t ** 2.66, radius = size * (.105 + .288 * t), dx = size * 1.45, dy = y + size * .06, angle = Math.atan2(dy, dx)
      const xx = x - dx * (1 - fall), yy = y - dy * (1 - fall), alpha = ease(t * 6) * (1 - ease(age * 9)), length = radius * (3.25 + t * 1.4)
      glow(xx, yy, radius * 2.7, '#fa7620', alpha * .87)
      for (let i = 0; i < 3; i++) {
        const a = angle + Math.sin(t * 13 + i * 4.2) * .063
        layer('embers', 1, xx - Math.cos(a) * length * .4, yy - Math.sin(a) * length * .4, length, a, alpha * .96, .64 + i * .13)
      }
      layer('rock', 23 * clamp(t), xx, yy, radius * 2.15, angle + t * 1.13, alpha)
      layer('blast', 0, xx + radius * .62, yy + radius * .44, radius * 1.8, angle, alpha * .68)
    }
    if (age <= 0) return
    const a = age, expand = 1 - (1 - a) ** 4
    glow(x, y, size * 1.64, '#ff8030', 1.1 * (1 - expand))
    layer('embers', 3, x, y + size * .11, size * (.48 + expand * 2.58), -.08, 1 - ease(a * 1.44), .68)
    layer('blast', 3, x, y - size * .24 * a, size * (.97 + a * 1.21), .12 * a, Math.sin(a * Math.PI))
    layer('blast', 1, x, y, size * (.43 + 1.42 * expand), .1 * a, 1 - ease((a - .18) * 2.1))
    debris(x, y, size, a, 140, '#ffb53b', 1.65)
  }

  function bolt(t, age, x, y, h, size) {
    glow(x, 0, size * .94, '#756dce', ease(t * 2) * (1 - age) * .56)
    if (t < .79 || age > .78) return
    const pulse = (1 - ease(age * 1.25)) * (.72 + .28 * Math.sin(60 * age)), variant = Math.floor(age * 6) * 13, path = []
    for (let i = 0; i <= 24; i++) {
      const u = i / 24
      const px = x + (random(i + variant) - .5) * size * .21 * Math.sin(u * Math.PI) - size * (1 - u) * .18
      path.push([px, y * u])
    }
    ctx.save(); ctx.shadowBlur = 22; ctx.shadowColor = '#9687ff'
    stroke(path, '#878cff', size * .042, pulse * .56); stroke(path, '#fafaff', size * .013, pulse); ctx.restore()
    if (age > 0) { glow(x, y, size * .58, '#bdcdff', pulse); layer('embers', 2, x, y - size * .24, size, .1, pulse); debris(x, y, size, age, 70, '#ecedff', 1.04) }
  }

  function weapon(name, t, age, x, y, size) {
    const stab = name === 'spear', heavy = name === 'hammer', cut = name === 'cleaver'
    const rise = ease(t / .38), drive = clamp((t - .29) / .71), power = drive ** (heavy ? 3.6 : 2.6)
    const bounce = Math.sin(age * 4.5) * Math.exp(-age * 4), scale = size * (cut ? .66 : stab ? 1.07 : .91)
    const fade = ease(t * 7) * (1 - ease((age - .38) * 1.61)), angle = stab ? -.14 : -(heavy ? 1.66 : cut ? 1.17 : 1.94)
    const grip = stab ? .41 : .22, drop = stab ? -.053 : heavy ? .225 : cut ? .17 : .25
    const a = stab ? angle + (1 - power) * .22 : angle * (.74 + .26 * rise) * (1 - power) - bounce * .75
    const xx = x - scale * grip * (stab ? 1 : Math.cos(a)) - (1 - power) * size * (.59 + .17 * rise) - size * (stab ? .85 * ease(age) : age * .16)
    const yy = y - scale * drop + (1 - power) * size * (stab ? .18 : .16 * rise) - size * .16 * bounce + age * age * size * .29
    layer(name, 11 * clamp(clamp(t) * .8 + age * .2), xx, yy, scale * (1 + .14 * Math.sin(Math.PI * drive)), a, fade)
    if (!age) return
    const color = stab ? '#acdeff' : cut ? '#fff1b5' : '#ffbc65'
    glow(x, y, size * .35, color, 1 - ease(age * 3.5))
    layer('embers', 2, x, y - size * .12, size * (.38 + age * .67), stab ? 1.27 : cut ? .26 : -.21, 1 - ease(age * 1.8))
    debris(x, y, size, age, heavy ? 72 : 40, color, heavy ? 1.33 : .91)
  }

  function vortex(u, age, x, y, w, h, size) {
    const gain = ease(u * 2.55) * (1 - ease(age)), center = lerp(w * .24, x, ease(u ** 2)) + size * (.1 * age)
    const swirl = 12 * (u + age), base = y + size * .35
    glow(center, y, size * .66, '#203142', gain * .6)
    for (let i = 0; i < 90; i++) {
      const v = (random(i) + swirl * .047) % 1, radius = size * (.052 + .38 * v * v) * gain
      const cx = center + size * (.035 * Math.sin(v * 7 + u * 6) - .11 * v), cy = base - size * v
      const a = swirl * (1.3 - v * .46) + i * 1.65
      glow(cx + radius * Math.cos(a), cy + radius * .16 * Math.sin(a), size * (.105 + .086 * v), Math.sin(a) > 0 ? '#d1d4dc' : '#112035', gain * .4)
    }
    if (age > 0) debris(x, y, size, age, 58, '#eee0bf', 1.3)
  }

  function portal(progress, contact, w, h) {
    const t = progress / contact, age = clamp((progress - contact) / (1 - contact))
    const x = w * .5, y = h * .415, size = Math.min(w * .43, h * .8)
    const power = ease(t * 2) * (1 - ease(age * 1.04)), radius = size * (.13 + .26 * ease(t) + 1.55 * age ** 1.17)
    glow(x, y, size * .85, '#00293e', power * .94)
    ctx.save(); ctx.globalCompositeOperation = 'lighter'
    for (let j = 0; j < 4; j++) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(progress * 3.4 + j * 1.5)
      ctx.strokeStyle = j % 2 ? '#ffbd5e' : '#8feeff'; ctx.globalAlpha = power * .83; ctx.lineWidth = 1.5 + j * .3
      ctx.beginPath(); ctx.arc(0, 0, radius * (1 + j * .052), 0, 2 * Math.PI); ctx.stroke(); ctx.restore()
    }
    glow(x, y, size * (.27 + age * 1.8), '#dafaff', Math.exp(-((t - 1) ** 2) * 29))
    ctx.restore()
  }

  function render(name, result, progress, contact, width, height) {
    const left = result.point ? result.point.x < .5 : result.target === 0
    if (name === 'shift') return portal(progress, contact, width, height)
    const h = height * (width < height * 1.32 ? .98 : 1.04)
    const size = Math.min(h * .77, width * .47) * (result.point?.scale || 1)
    const x = width * (result.point ? (left ? 1 - result.point.x : result.point.x) : .756)
    const y = result.point ? height * result.point.y : h * .425
    const age = clamp((progress - contact) / (1 - contact)), time = progress / contact
    ctx.save()
    if (left) { ctx.translate(width, 0); ctx.scale(-1, 1) }
    if (forged.includes(name)) weapon(name, time, age, x, y, size)
    if (name === 'tornado') vortex(time, age, x, y, width, h, size)
    if (name === 'club') mace(time, age, x, y, h, size)
    if (name === 'meteor') meteor(time, age, x, y, h, size)
    if (name === 'bolt') bolt(time, age, x, y, h, size)
    if (result.blocked && age > 0) barrier(x, y, size, age, result.barrier === '水屏障')
    ctx.restore()
  }
  return { render }
}

const spriteCache = new Map()
export function createBattleEffects(canvas, imageFor) {
  const ctx = canvas.getContext('2d')
  const strikes = createStrikes(ctx, imageFor)
  let frameId = 0, start

  function stop() {
    cancelAnimationFrame(frameId)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    canvas.removeAttribute('data-effect')
  }

  function sprite(art) {
    if (spriteCache.has(art)) return spriteCache.get(art)
    const source = new Image(), layer = document.createElement('canvas'), ink = layer.getContext('2d')
    source.onload = () => {
      layer.width = source.naturalWidth; layer.height = source.naturalHeight
      ink.drawImage(source, 0, 0)
      const pixels = ink.getImageData(0, 0, layer.width, layer.height), colors = pixels.data
      for (let i = 0; i < colors.length; i += 4) {
        const white = Math.min(colors[i], colors[i + 1], colors[i + 2]), alpha = 255 - white
        colors[i + 3] = alpha
        if (alpha < 1) continue
        for (let c = 0; c < 3; c++) colors[i + c] = (colors[i + c] - white) * 255 / alpha
      }
      ink.putImageData(pixels, 0, 0)
    }
    source.src = imageFor('art' + art)
    spriteCache.set(art, layer)
    return layer
  }

  function prop(layer, x, y, size, angle, opacity = 1, mirror = 1) {
    if (!layer.width || !layer.height || !Number.isFinite(opacity)) return
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(mirror, 1)
    ctx.globalAlpha = Math.max(0, Math.min(1, opacity))
    ctx.drawImage(layer, -size / 2, -size / 2, size, size); ctx.restore()
  }

  const clamp = n => Math.max(0, Math.min(1, n))
  const mix = (a, b, n) => a + (b - a) * n

  function play(result, art, speed = 1) {
    stop()
    if (!result.studio && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cue = cues[art] || { name: 'art' + art, attack: true, color: '#e76124', duration: 1200, impact: .5 }
    const duration = cue.duration / speed
    const area = canvas.getBoundingClientRect(), ratio = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(area.width * ratio); canvas.height = Math.round(area.height * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const width = area.width, height = area.height
    const x = width * (result.point?.x ?? (result.target === 0 ? .253 : .747))
    const origin = width * (result.origin?.x ?? (result.source === 0 ? .247 : .753))
    const y = height * (result.point?.y ?? .48)
    const size = Math.min(width * .28, height * .64, 300) * (result.point?.scale || 1)
    const facing = origin < width / 2 ? 1 : -1
    const layer = sprite(art)
    const { name, color, impact } = cue
    canvas.dataset.effect = name

    function draw(now) {
      const time = clamp((now - start) / duration)
      const windup = clamp(time / impact)
      const age = clamp((time - impact) / (1 - impact))
      const hold = (cue.hold || 0) / speed / (duration * (1 - impact))
      const exit = clamp((age - hold) / Math.max(0.01, 1 - hold))
      const fade = (1 - exit) * Math.min(time * 15, 1)
      ctx.clearRect(0, 0, width, height)

      if (specialMoves.includes(name) && !['spear'].includes(name)) {
        strikes.render(name, result, time, impact, width, height)
      } else if (cue.attack) {
        const arc = Math.sin(Math.PI * windup)
        const px = mix(origin, x, windup * windup)
        const py = mix(height * (result.origin?.y ?? .48), y, windup) - size * .38 * arc
        ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 14
        prop(layer, px, py, size * (.42 + .33 * windup) * (1 + .2 * age), -.38 * arc * facing, fade)
        ctx.restore()
      } else {
        ctx.save(); ctx.shadowColor = cue.heal ? '#95ffb9' : '#ffdf92'; ctx.shadowBlur = 14
        prop(layer, x, y + size * .15 * Math.cos(time * Math.PI), size * (.45 + .29 * windup), 0, fade)
        ctx.restore()
      }

      // 电子化元素反应浮动醒目标语
      if (age > 0 && result.reactions?.length) {
        ctx.save()
        ctx.font = 'bold ' + Math.max(18, Math.round(size * .11)) + 'px "Ma", serif'
        ctx.textAlign = 'center'
        ctx.shadowColor = '#140c06'; ctx.shadowBlur = 8
        ctx.fillStyle = '#ffe57f'
        ctx.globalAlpha = Math.max(0, 1 - age * 1.1)
        result.reactions.forEach((txt, idx) => {
          ctx.fillText(txt, x, y - size * (.32 + age * .25) - idx * 28)
        })
        ctx.restore()
      }

      if (time < 1) frameId = requestAnimationFrame(draw)
      else stop()
    }
    start = performance.now()
    frameId = requestAnimationFrame(draw)
  }
  return { play, stop }
}

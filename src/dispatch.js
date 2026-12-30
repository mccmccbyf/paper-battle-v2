import { Demo } from './data.js'
import { fmtNum, roleOf, round1 } from './engine.js'

// Keep the names and final numbers visible while another action can already begin.
const lifetime = 5200
const trapNotes = {
  拦截导弹:'拦截 · 反伤 3', 烟雾弹:'闪避本次攻击', 麻醉剂:'对方跳过一回合',
  老鼠夹:'反伤 2 · 易伤', 水屏障:'展开水屏障', 电子屏障:'展开电子屏障'
}

function outcome(ev, card, target) {
  const delta = round1(ev.after?.[ev.target] - ev.before?.[ev.target])
  if (ev.seal) return '禁用' + ev.seal + '牌'
  if (ev.skill === 'burn') return '墨力 +1　护盾 +1'
  if (ev.removed) return '拆掉' + ev.removed
  if (ev.charging) return '蓄力 · 下回合命中'
  if (ev.negated) return '未命中'
  if (ev.overclock && !ev.trap) return '超频 · 每回合 +1 墨'
  if (ev.realm && !ev.tick) {
    if (!card) return ev.result
    return ev.slot === 'neutral' ? '恢复中立' : '全队攻击 +1'
  }
  if (ev.slot === 'cage') return ev.result
  if (card?.kind === 'sacrifice') return '未受保护者 −3 血'
  if (card?.kind === 'medics') return '全场回满'
  if (ev.tick === '焚天炼狱') return '全场各 −1 血'
  if (delta) {
    const bonus = ev.combos?.reduce((n,c) => n+c.bonus,0)
    const suffix = bonus && delta < 0 ? ' · 含连招 +' + bonus : ''
    return (delta>0 ? '+' : '−') + fmtNum(Math.abs(delta)) + ' 血' + suffix
  }
  if (ev.blocked) return ev.barrier ? ev.barrier + '挡住了' : '已格挡'
  if (ev.reduced) return '已抵消 ' + fmtNum(ev.reduced) + ' 伤'
  if (ev.drawn != null) return '摸 ' + ev.drawn + ' 张牌'
  if (ev.tick === '沉睡') return '跳过本回合'
  if (ev.tickCards) return ev.result.includes('抵消') ? '正好抵消' : '生命已满'
  if (card?.slot && ev.result?.includes('吸回牌堆')) return '被磁铁吸走'
  switch (card?.kind) {
    case 'dot': return '每回合 −' + (target.marks.vuln ? 2 : 1) + ' 血 × 3'
    case 'barrier': return target.gear.shield?.uses ? '每次挡 3 点 × ' + target.gear.shield.uses : ev.result
    case 'mortar': return '攻击穿防'
    case 'arm': return '可双持武器'
    case 'double': return '首攻 −1 墨、+2 伤'
    case 'cage': return ev.result.includes('吸走') ? '被磁铁吸走' : '囚笼耐久 ' + target.cage
    case 'sleep': return '跳过下一回合'
    case 'smoke': return '回合结束后隐蔽'
    case 'acid': return ev.result.split(' · ')[0]
    case 'magnet': return ev.result.includes('双磁铁') ? '装备全部离场' : ev.result.split(' · ')[0]
    case 'weapon': return '攻击 +' + card.value
    case 'intercept': return '对方未蓄力'
    case 'food': case 'full': return '生命已满'
  }
  if (ev.skill === 'trap') return '等待触发'
  if (ev.skill === 'hide') return '隐身至下次摸牌'
  if (ev.skill === 'steal' || ev.skill === 'boost') return ev.result
  if (card?.type === '攻击') return '未造成伤害'
  return card?.desc || ''
}

export function postMove(feed, game, seat, ev, skills, imageFor) {
  const card = Demo.cards[ev.card]
  const source = game.players[ev.source], target = game.players[ev.target]
  const actor = p => p.side === seat ? '你' : p.team === game.players[seat].team ? '队友' : '对手'
  function add(p, label, art, verb, to) {
    const item = document.createElement('div')
    item.className = 'dispatch ' + (p.side === seat ? 'self' : p.team === game.players[seat].team ? 'ally' : 'foe')
    if (art != null) {
      const img = new Image()
      img.src = imageFor('art' + art)
      img.alt = ''
      item.append(img)
    }
    const by = document.createElement('small')
    const who = document.createElement('b')
    who.textContent = actor(p)
    by.append(who, roleOf(p).name)
    if (verb) by.append(' · ' + verb)
    if (to && to!==p) by.append(' → ' + (to.side === seat ? '你' : roleOf(to).name))
    const name = document.createElement('strong')
    const effect = document.createElement('span')
    name.textContent = label
    item.append(by,name,effect)
    feed.prepend(item)
    while (feed.children.length>2) feed.lastElementChild.remove()
    setTimeout(() => item.classList.add('fading'), lifetime - 320)
    setTimeout(() => item.remove(), lifetime)
    return effect
  }
  // Hidden traps only reveal their artwork and name when they spring.
  const tick = ev.tickCards?.length === 1 ? ev.tickCards[0] : ev.tick
  const label = ev.burned || tick || ev.card || skills[ev.skill] || '行动'
  const verb = ev.tick ? '结算' : ev.landed ? '命中' : ev.skill === 'burn' ? '燃纸'
    : ev.skill === 'craft' ? '制造' : ev.from && ev.from !== ev.card ? ev.from
      : card?.slot ? '装备' : ''
  const line = add(source,label,Demo.cards[label]?.art,verb,target)
  return () => {
    line.textContent = outcome(ev,card,target)
    if (ev.trap) {
      const reply = add(target,ev.trap,Demo.cards[ev.trap]?.art,'暗置反击')
      reply.textContent = ev.overclock ? '机械超频 +1 墨' : trapNotes[ev.trap]
    }
  }
}

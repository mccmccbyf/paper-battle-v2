import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realms } from '../src/data.js'
import { DuelV2 } from '../src/engine.js'
import { lessons, practice, statuses } from '../src/guide.js'

test('每个练习场都能直接出指定的第一张牌，牌序稳定', () => {
  for (const [key, lesson] of Object.entries(lessons)) {
    const g = practice(key)
    assert.equal(g.phase, 'play', key)
    assert.deepEqual(g.current.hand.map(c => c.name), lesson.cards.split(' '), key)
    assert.ok(!g.reason(g.current.hand[0]), key)
  }
})

test('陨星练习下回合命中，雾隐练习的酸雨实际会冲走武器', () => {
  const g = practice('meteor')
  assert.equal(play(g, '行星撞地球', 1).charging, true)
  assert.equal(g.players[1].hp, 40)
  g.end()
  for (let i=0; i<10 && g.active === 1; i++) g.aiStep()
  assert.ok(g.pulses.some(ev => ev.landed && ev.card === '行星撞地球'))
  assert.ok(g.players[1].hp < 40)
  const mist = practice('mist')
  assert.equal(mist.players[1].gear.weapon.name, '长矛')
  play(mist, '酸雨')
  assert.equal(mist.players[1].gear.weapon, undefined)
})

function battle(names, scene = 'stage', ids = [5, 25]) {
  const g = new DuelV2({ ids, scene })
  for (const p of g.players) p.hand = []
  g.current.hand = names.split(' ').map(name => ({ name, uid: g.uid++ }))
  g.current.ap = 15
  return g
}
function play(g, name, side) {
  return g.play(g.current.hand.find(x => x.name === name).uid, null, side)
}

test('火和爆前后顺序都可以，标记一次有效，只能对同一人引爆', () => {
  for (const pair of [['燃烧弹','炸弹'], ['炸弹','燃烧弹']]) {
    const g = battle([...pair, ...pair].join(' '), 'forest', [5,25,13,35])
    play(g, pair[0], 1)
    assert.equal(play(g, pair[1], 3).combos.length, 0)
    const piece = g.current.hand.at(-1)
    const expected = g.previewDamage(piece, null, g.current, g.players[1])
    const ev = play(g, pair[1], 1)
    assert.equal(ev.damage, expected)
    assert.equal(ev.combos[0].bonus, 3)
    assert.equal(play(g,pair[0],1).combos.length, 0)
  }
})

test('烈焰引爆被暗置烟雾弹闪避时保留灼热标记', () => {
  const g = battle('火棒 手榴弹 手榴弹', 'forest', [5, 25])
  play(g, '火棒', 1)
  assert.equal(g.players[1].marks.burn, 2)
  g.players[1].traps = [{ name: '烟雾弹', uid: g.uid++ }]
  const hp = g.players[1].hp
  const ev = play(g, '手榴弹', 1)
  assert.equal(ev.negated, true)
  assert.equal(ev.combos[0].key, 'blast')
  assert.equal(g.players[1].marks.burn, 2)
  assert.equal(g.players[1].hp, hp)
})

test('一起打按段扣费，支持存档恢复，换回合清空兽潮', () => {
  let g = practice('beast')
  const option = g.comboOptions(g.current.hand[0].uid)[0]
  assert.equal(option.cost, 3)
  assert.deepEqual(option.pieces.map(x => x.name), ['鲨鱼','毛毛虫','野猪'])
  const ids = option.pieces.map(x => x.uid)
  assert.equal(g.startCombo([ids[0],ids[0]],1),null)
  assert.equal(g.startCombo(ids,1).damage,3)
  g = DuelV2.restore(JSON.parse(JSON.stringify(g)))
  assert.equal(g.nextCombo().damage,3)
  assert.equal(g.nextCombo().damage,6)
  assert.equal(g.current.ap,2)
  assert.equal(g.players[1].hp,28)
  g.end(); g.end()
  assert.equal(g.current.beastsPlayed,0)
})

test('目标离场不浪费手牌，圣人反击后可以继续', () => {
  const g = battle('鲨鱼 毛毛虫 野猪','forest',[5,15,25,9])
  g.players[1].hp = 3
  g.players[1].hand = [{ name:'菜刀',uid:g.uid++ }]
  const ids = g.current.hand.map(x=>x.uid)
  assert.equal(g.startCombo(ids,1), null)
  assert.equal(g.phase,'counter')
  assert.equal(g.counter(g.players[1].hand[0].uid).reduced,1)
  assert.equal(g.nextCombo().damage,3)
  assert.equal(g.nextCombo(), null)
  assert.equal(g.current.hand[0].name,'野猪')
})

test('机械超频对应两件机械，首攻加伤与预览一致，装备被拆后不再回墨', () => {
  const g = battle('机械臂 CPU 炸弹 炸弹')
  assert.equal(play(g,'机械臂').overclock, undefined)
  assert.deepEqual(play(g,'CPU').overclock, ['机械臂','CPU'])
  const expected = g.previewDamage(g.current.hand[0])
  assert.equal(expected,5)
  assert.equal(play(g,'炸弹').damage,expected)
  assert.equal(play(g,'炸弹').damage,3)
  g.end(); g.end()
  assert.equal(g.current.ap,4)
  g.remove(g.current, 'arm')
  g.end(); g.end()
  assert.equal(g.current.ap,3)
})

test('水电穿防与下回合少墨，抵消流血时青霉素不溢出', () => {
  const g = practice('shock')
  play(g,'食人鱼')
  const shock = play(g,'光线')
  assert.equal(shock.piercing,true)
  assert.equal(shock.combos[0].bonus,3)
  g.end()
  assert.equal(g.current.ap,2)
  const t = practice('tick')
  play(t,'青霉素')
  t.end(); t.end()
  assert.equal(t.current.hp,14)
  assert.equal(t.current.effects.流血,2)
  assert.match(t.pulses.at(-1).result,/正好抵消/)
  assert.ok(statuses(t,t.current,true).some(x => x.key==='regen'))
})

test('暗置反制只在触发时公开。暗置屏障离场只弃一次', () => {
  const g = practice('trap')
  g.setTrap(g.current.hand[0].uid)
  assert.ok(!JSON.stringify(statuses(g,g.current,false)).includes('拦截导弹'))
  g.end()
  const ev = g.aiStep()
  assert.equal(ev.trap,'拦截导弹')
  assert.equal(g.current.hp,35)
  const t = battle('水屏障')
  const uid = t.current.hand[0].uid
  t.setTrap(uid)
  t.end()
  t.current.ap = 6
  for (let i=0;i<3;i++) {
    t.current.hand.push({ name:'炸弹', uid:t.uid++ })
    const hit = play(t,'炸弹')
    assert.ok(hit.blocked)
  }
  assert.equal(t.players[0].gear.shield,undefined)
  assert.equal(t.discard.filter(x=>x.uid===uid).length,1)
})

test('空间切换显示阵营，轮末灼烧只结算一次', () => {
  const g = practice('realm')
  assert.equal(play(g,'空间转换').realm,'abyss')
  assert.equal(g.fieldBonus(),1)
  g.end(); g.end()
  assert.equal(g.current.hp,15)
  assert.equal(g.pulses.at(-1).realm,'abyss')
  assert.equal(play(g,'飞船').realm,'sea')
  assert.equal(g.fieldBonus(),0)
})

test('科技卡按实际牌效结算，攻击囚笼不触发兽潮', () => {
  const g = battle('科技卡 炸弹 鲨鱼')
  const initial = g.current.ap
  assert.equal(g.cardCost(g.current.hand[0]), 0)
  const ev = g.play(g.current.hand[0].uid,'燃烧弹',1)
  assert.equal(initial, g.current.ap)
  assert.equal(ev.card,'燃烧弹')
  assert.equal(play(g,'炸弹').damage,6)
  g.current.cage = 3
  assert.equal(play(g,'鲨鱼').slot,'cage')
  assert.equal(g.current.cage,0)
  assert.equal(g.current.beastsPlayed,0)
})

test('流血濒死获救后蓄力按时命中，只摸一次牌', () => {
  const g = battle('草莓')
  const p = g.current
  p.hp = 1
  p.effects.流血 = 1
  p.charging = { card:'行星撞地球', from:'行星撞地球', target:1, damage:7 }
  g.begin()
  assert.equal(g.phase, 'rescue')
  g.saveLife(p.hand[0].uid, '草莓')
  assert.equal(g.phase, 'play')
  assert.equal(g.players[1].hp, 11)
  assert.equal(p.hand.length, 3)
  assert.equal(g.pulses.at(-1).landed, true)
})

test('500 局覆盖 10 个空间、单挑与四人组队，所有决策者有效且能结束', () => {
  const original = Math.random
  try {
    for (let i=0; i<500; i++) {
      let seed = i + 44
      Math.random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296)
      const g = new DuelV2({ count:i%2 ? 2 : 4, scene:Realms[Math.floor(i/2)%10].key })
      for (let step=0; step<1800 && g.phase!=='over'; step++) {
        assert.ok(g.players[g.actor], '无效行动位 · ' + i)
        g.aiStep()
        g.pulses = []
        for (const p of g.players) assert.ok(Number.isFinite(p.hp) && p.ap>=0)
      }
      assert.equal(g.phase,'over', '未结束 · ' + i)
    }
  } finally { Math.random = original }
})

test('拖向武器只拆目标格，失效的装备目标不改打角色、不扣费', () => {
  const g = battle('斧头 炸弹 菜刀','sea',[34,23,5,9])
  const [p,first,ally,second] = g.players
  for (const q of [first,ally,second]) {
    q.gear.weapon = {name:'长矛',uid:g.uid++}
    q.gear.shield = {name:'护盾',uid:g.uid++,hp:3}
  }
  const hp = second.hp
  const [axe,bomb,cleaver] = p.hand
  assert.equal(g.play(axe.uid,null,2,'weapon'),null)
  assert.equal(g.play(axe.uid,null,3,'weapon').removed,'长矛')
  assert.equal(second.hp,hp)
  assert.equal(second.gear.weapon,undefined)
  assert.equal(second.gear.shield.hp,3)
  assert.equal(first.gear.weapon.name,'长矛')
  const ap = p.ap
  assert.equal(g.play(bomb.uid,null,3,'weapon'),null)
  assert.equal(p.ap,ap)
  assert.equal(g.play(cleaver.uid,null,3,'shield').blocked,true)
  assert.equal(second.gear.shield.hp,2)
  assert.equal(g.play(bomb.uid,null,3,'').after[3],hp-1)
})

test('燃纸公开牌名，每回合只消耗一张，回合交接后重置', () => {
  const g = practice('siege')
  const p = g.current, [first,second] = p.hand
  assert.equal(g.burnCard(first.uid).burned,first.name)
  assert.equal(p.ap,6)
  assert.equal(p.guard,1)
  assert.equal(g.burnCard(second.uid),null)
  assert.ok(p.hand.includes(second))
  g.end();g.end()
  assert.equal(g.current,p)
  assert.equal(g.burnCard(second.uid).burned,second.name)
})

test('狱行者三种封印均指明目标与牌类，回合结束解除', () => {
  for (const [i,kind] of ['攻击','回血','装备'].entries()) {
    const g = practice('siege')
    const ev = g.activate(i)
    assert.equal(ev.seal,kind)
    assert.equal(ev.target,1)
    const q = g.players[ev.target]
    assert.ok(statuses(g,q,false).some(x => x.name === '禁用'+kind+'牌'))
    g.end()
    assert.equal(g.current,q)
    const card = { name:['斧头','草莓','水屏障'][i], uid:g.uid++ }
    q.hand.push(card)
    q.hp--
    assert.equal(g.reason(card),kind+'已封印')
    assert.ok(g.burnCard(card.uid))
    g.end()
    assert.equal(q.seal,null)
  }
})

test('蝗灾和细菌施放时没有治疗，后续结算保留来源和时长', () => {
  const g = practice('siege')
  for (const name of ['蝗灾','细菌']) {
    const ev = play(g,name)
    assert.equal(ev.before[1],ev.after[1])
    assert.equal(g.players[1].effects[name],3)
  }
  g.end()
  const tick = g.pulses.at(-1)
  assert.deepEqual(tick.tickCards,['蝗灾','细菌'])
  assert.equal(tick.after[1]-tick.before[1],-2)
  assert.equal(g.current.effects.蝗灾,2)
})

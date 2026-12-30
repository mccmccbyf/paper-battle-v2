import { Demo } from './data.js'
import { DuelV2, comboRules, cardDef, isAttack, isMech, fmtNum, roleOf } from './engine.js'

export const inkHelp = '墨力是出牌要花的能量。牌面右上角的数字就是费用，0 表示免费。每回合重新补满，剩余不累积。每回合可燃掉一张牌换 1 墨力和 1 护盾。'
export const lessons = {
  siege: { name: '破阵燃符', hero: 34, turn: 2, scene: 'snow', cards: '蝗灾 细菌 菜刀 斧头 暴风雨 草莓', hint: '拖菜刀到长矛上拆武器，拖草莓进炉燃纸。狱行者可立即封印。' },
  forge: { name: '百兵交锋', hero: 15, scene: 'snow', cards: '狼牙棒 斧头 菜刀 铁锤 火棒 手枪', hint: '试试狼牙棒重击、斧斩和菜刀。重试可换招。' },
  meteor: { name: '天外陨星', hero: 33, scene: 'orbit', cards: '行星撞地球 恒星大爆炸 水屏障 长矛', hint: '用行星撞地球蓄力，结束回合等待陨石落下。' },
  mist: { name: '雾隐迷踪', hero: 9, scene: 'ghost', cards: '梦游 酸雨 烟雾弹 细菌 囚笼 再摸两张', hint: '试试梦游、烟雾弹和酸雨。酸雨会冲走陪练的装备。' },
  blast: { name: '烈焰引爆', hero: 13, scene: 'peak', cards: '燃烧弹 炸弹 鲨鱼 毛毛虫 野猪 机械臂 CPU', hint: '选燃烧弹，再点「一起打」，炸弹额外 +3。' },
  beast: { name: '兽潮连击', hero: 25, scene: 'forest', cards: '鲨鱼 毛毛虫 野猪 鳄鱼 草莓 水屏障', hint: '选鲨鱼，点「一起打」试试三连击。' },
  mech: { name: '机械超频', hero: 5, scene: 'stage', cards: '机械臂 CPU 长矛 迫击炮筒 水屏障 再摸两张', hint: '装上机械臂和 CPU，下一回合多 1 墨。' },
  realm: { name: '焚天炼狱', hero: 23, scene: 'sea', cards: '空间转换 火棒 手榴弹 飞船 青霉素', hint: '先用空间转换，再试火棒和手榴弹。' },
  trap: { name: '暗置反击', hero: 9, scene: 'night', cards: '拦截导弹 烟雾弹 水屏障 电子屏障 老鼠夹', hint: '选拦截导弹，点「暗置」，再结束回合。' },
  tick: { name: '回合结算', hero: 25, scene: 'snow', cards: '青霉素 囚笼 菜刀 细菌 护盾 再摸两张', hint: '点流血图标看倒计时，装青霉素抵消流血。' },
  shock: { name: '水电感应', hero: 19, scene: 'sea', cards: '食人鱼 光线 水雷 雷电 酸雨', hint: '先用食人鱼，再用光线穿过护盾。' }
}

export function practice(key) {
  const l = lessons[key]
  const g = new DuelV2({ ids: [l.hero, l.hero === 23 ? 25 : 23], mode: 'practice', scene: l.scene })
  g.lesson = key
  const [p, q] = g.players
  g.pile.push(...p.hand.splice(0), ...q.hand.splice(0))
  const take = name => {
    const i = g.pile.findIndex(x => x.name === name)
    if (i < 0) throw new Error(l.name + ' 缺少练习牌「' + name + '」')
    return g.pile.splice(i, 1)[0]
  }
  p.hand = l.cards.split(' ').map(take)
  if (key === 'siege') {
    p.turn = l.turn
    p.hp -= 3
    q.gear.weapon = take('长矛')
    q.gear.shield = { ...take('护盾'), hp: 3 }
  }
  p.maxAp = p.ap = 5
  q.max = q.hp = 40
  q.hand = [take('步枪')]
  if (key === 'shock') q.gear.shield = { ...take('护盾'), hp: 3 }
  if (key === 'mist') q.gear.weapon = take('长矛')
  if (key === 'tick') { p.hp -= 4; p.effects.流血 = 3 }
  // Keep the first AI draw from randomly interrupting the lesson.
  if (key === 'trap' || key === 'meteor') g.pile.push(...['草莓','菠萝','鸡'].map(take))
  g.history = []
  g.record('练习场 · 初始 5 墨，陪练 40 血。' + l.hint)
  g.refreshIntents()
  return g
}

export const trapHelp = {
  拦截导弹: '敌人的远程或蓄力攻击落下时，挡下这次攻击并反伤 3 点。',
  水屏障: '受击前展开屏障，替换原防具。每次最多挡 3 点伤害。',
  电子屏障: '受击前展开屏障，替换原防具。挡下伤害时让对手湿润。',
  老鼠夹: '挨打时反伤 2 点，让对手易伤。本次攻击仍会命中。',
  烟雾弹: '受攻击时自动闪避这一次攻击。',
  麻醉剂: '让攻击者下一回合跳过摸牌与行动。本次攻击仍会命中。'
}

export function cardHint(c) {
  if (isMech(c)) return comboRules.mech.hint
  if (!isAttack(c)) return c.kind === 'acid' ? '清掉敌人身上的装备和囚笼，接电攻击 +3。' : ''
  return [
    c.family === '生物' && comboRules.beast.hint,
    (c.tags.includes('火') || c.tags.includes('爆')) && comboRules.blast.hint,
    (c.tags.includes('水') || c.tags.includes('电')) && comboRules.shock.hint,
    c.charge && '下回合开始落地，沉睡和拦截可以打断。'
  ].filter(Boolean).join(' ')
}

// 状态列表与悬浮窗共用。只显示己方座位自己的暗牌。
export function statuses(game, p, mine) {
  const list = []
  const add = (key, name, badge, detail, hue = 'buff', art = null) =>
    list.push({ key, name, badge, detail, hue, art })
  if (p.dead) return list
  if (p.seal) add('seal', '禁用' + p.seal + '牌', '', '狱行者的封印使该角色在自己的行动回合不能出' + p.seal + '牌。' + (p.seal === '装备' ? '防具也在封印范围内。' : '') + '回合结束解除。', 'hurt')
  if (p.cage) add('cage', '囚笼', fmtNum(p.cage), '用攻击牌把囚笼耐久打到 0 才能攻击别人。多余伤害不会打到自己。', 'hurt', '囚笼')
  if (p.gear.regen) add('regen', '青霉素', '+1', '每次自己回合开始回 1 血，和持续扣血一起结算。满血不会再加。被拆掉后停止。', 'heal', '青霉素')
  for (const [k,n] of Object.entries(p.effects)) {
    const poison = k !== '流血'
    add(k, k, n + '回', '每次自己回合开始扣 1 血，剩 ' + n + ' 次。' + (poison ? '易伤时每次多扣 1 血。' : '再次被屠夫用冷兵器打伤会刷新到 3 次。') + '青霉素可抵消 1 点。', 'hurt', poison ? k : '菜刀')
  }
  if (p.hidden) add('hidden', '隐身', '', '下次摸牌前无法被选中，暗置免费，攻击额外 +2。')
  if (p.smoke != null || p.smokePending != null) add('smoke', '烟雾', p.smoke != null ? '生效' : '待生效', '从施放者回合结束到下次行动前，躲开攻击、祭品与酸雨。')
  if (p.sleep) add('sleep', '沉睡', '', '跳过下一次摸牌和行动，回血与扣血照常结算。', 'hurt')
  if (p.marks.burn) add('burn','灼热','爆 +3','用爆炸攻击引爆，额外 +3 伤害。标记本身不扣血。','hurt')
  if (p.marks.fuse) add('fuse','引信','火 +3','用火攻击点燃，额外 +3 伤害。标记本身不扣血。','hurt')
  if (p.marks.wet) add('wet','湿润','电 +3',comboRules.shock.hint)
  if (p.marks.shockPenalty) add('shock','感电','−1 墨','下个回合开始少 1 墨力，随后解除。','hurt')
  if (p.marks.vuln) add('vuln','易伤','','受到冷兵器攻击 ×1.4，其他常规攻击 ×1.25。细菌和蝗灾额外扣 1 血。','hurt')
  for (const s of list) if (p.marks[s.key]) s.detail += ' 再过 ' + p.marks[s.key] + ' 个自身回合开始时自动消失。'
  if (p.traps.length) add('traps','暗置',p.traps.length + ' 张',mine ? p.traps.map(t => t.name + ' · ' + trapHelp[t.name]).join(' ') : '牌名保密。受到攻击时，符合条件的暗牌会自动翻开一张。','trap')
  const count = game.mechCount(p)
  if (count) add('mech',count >= 2 ? '超频' : '机械',count >= 2 ? '+1 墨' : '1/2', comboRules.mech.hint)
  if (p.guard > 0) add('guard','护盾',fmtNum(p.guard),'装备防具先挡伤害，接着扣这层护盾，最后才扣血。穿防攻击会越过两层。')
  if (p.charging) add('charge','蓄力',p.charging.card,'下回合攻击' + roleOf(game.players[p.charging.target]).name + '，防御前 ' + p.charging.damage + ' 伤。梦游、麻醉剂和拦截导弹可以打断。','hurt',p.charging.card)
  return list
}

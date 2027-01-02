import type { Callout, Cue, Ear, Taped } from '../../src/audio/contract.ts'
import { GADGET_RELOAD, TOOL_COUNT } from '../../src/audio/gadgets.ts'
import { SURFACES, WEAPON_IDS } from '../../src/audio/mix.ts'
import type { GadgetId, WeaponId } from '../../src/sim/kinds.ts'
import type { Surface, Vec3 } from '../../src/sim/level.ts'

export interface Scene {
  name: string
  group: string
  seconds: number
  tape: Taped[]
  ambience: boolean
}

export const EAR: Ear = { pos: [0, 1.6, 0], yaw: 0, slow: 0, shelter: 0, health: 1 }
const RELOAD: Record<WeaponId, number> = { sniper: 2.6, carbine: 2.1, repeater: 1.9, pistol: 1.5, heavy: 3 }
const ahead = (d: number, x = 0): Vec3 => [x, 1.5, -d]

class Tape {
  readonly list: Taped[] = []
  ear: Ear
  constructor(ear: Partial<Ear> = {}) {
    this.ear = { ...EAR, ...ear }
    this.list.push({ t: 0, ear: this.ear })
  }
  cue(t: number, cue: Cue): this {
    this.list.push({ t, cue })
    return this
  }
  set(t: number, ear: Partial<Ear>): this {
    this.ear = { ...this.ear, ...ear }
    this.list.push({ t, ear: this.ear })
    return this
  }
  ramp(t: number, over: number, key: 'slow' | 'shelter' | 'yaw' | 'health', to: number): this {
    const from = this.ear[key]
    const steps = Math.max(1, Math.round(over * 30))
    for (let i = 1; i <= steps; i++) this.set(t + (over * i) / steps, { [key]: from + ((to - from) * i) / steps })
    return this
  }
  shot(t: number, weapon: WeaponId, at?: Vec3): this {
    return this.cue(t, { type: 'shot', weapon, at: at ?? [0.1, 1.5, -0.5], own: !at })
  }
  burst(t: number, weapon: WeaponId, count: number, at?: Vec3, gap = 0.095): this {
    for (let i = 0; i < count; i++) {
      this.shot(t + i * gap, weapon, at)
      if (!at) this.cue(t + i * gap + 0.55, { type: 'casing', at: [0.6, 0, -0.3] })
    }
    return this
  }
  walk(t: number, count: number, surface: Surface, gap = 0.36, from?: Vec3, to?: Vec3): this {
    for (let i = 0; i < count; i++) {
      const k = count > 1 ? i / (count - 1) : 0
      const at: Vec3 = from && to ? [from[0] + (to[0] - from[0]) * k, 0, from[2] + (to[2] - from[2]) * k] : [0, 0, 0]
      this.cue(t + i * gap, { type: 'step', at, surface, own: !from, loud: 0.77 })
    }
    return this
  }
  hits(t: number, count: number, gap = 0.095): this {
    for (let i = 0; i < count; i++) this.cue(t + i * gap, { type: 'marker', kill: false, head: false })
    return this
  }
  slow(a: number, b: number): this {
    this.cue(a, { type: 'slow', on: true }).ramp(a, 0.2, 'slow', 1)
    return this.cue(b, { type: 'slow', on: false }).ramp(b, 0.33, 'slow', 0)
  }
  halt(t: number, warning: number, seconds: number): this {
    const end = t + warning + seconds
    this.cue(t, { type: 'halt', what: 'called', seconds: warning }).ramp(t + warning - 0.25, 0.25, 'slow', 1)
    return this.cue(end, { type: 'halt', what: 'ended', seconds: 0 }).ramp(end, 0.3, 'slow', 0)
  }
  kill(t: number, chain: number, calls: Callout[] = [], streak = chain + 10): this {
    this.cue(t, { type: 'marker', kill: true, head: calls.includes('head') })
    return this.cue(t, { type: 'kill', chain, streak, calls })
  }
  use(t: number, kind: GadgetId, what: 'fire' | 'draw' | 'reload', variant = 0): this {
    return this.cue(t, { type: 'gadget', kind, what, variant, seconds: what === 'reload' ? GADGET_RELOAD[kind] : 0 })
  }
  clank(t: number, kind: GadgetId, surface: Surface, variant = 0, at = ahead(8), power = 1): this {
    return this.cue(t, { type: 'clank', kind, variant, at, surface, power })
  }
  film(a: number, b: number): this {
    this.cue(a, { type: 'cinema', on: true }).set(a, { slow: 1 })
    return this.cue(b, { type: 'cinema', on: false }).set(b, { slow: 0 })
  }
}

export function scenes(): Scene[] {
  const out: Scene[] = []
  const add = (group: string, name: string, seconds: number, tape: Tape, ambience = false): void => {
    out.push({ name, group, seconds, tape: tape.list, ambience })
  }
  const one = (group: string, name: string, seconds: number, cue: Cue, ear: Partial<Ear> = {}): void =>
    add(group, name, seconds, new Tape(ear).cue(0.1, cue))
  for (const w of WEAPON_IDS)
    add('guns', `shot ${w}`, w === 'sniper' ? 5 : w === 'pistol' ? 3.5 : 2.5, new Tape().shot(0.1, w))
  add('guns', 'burst pistol', 4, new Tape().burst(0.1, 'pistol', 5, undefined, 0.3))
  add('guns', 'burst carbine', 3, new Tape().burst(0.1, 'carbine', 10))
  add('guns', 'burst heavy 15m', 3, new Tape().burst(0.1, 'heavy', 10, ahead(15, 5), 0.11))
  add('guns', 'burst repeater', 3, new Tape().burst(0.1, 'repeater', 12, undefined, 0.075))
  add('guns', 'shot carbine indoor', 2.5, new Tape({ shelter: 1 }).shot(0.1, 'carbine'))
  add('guns', 'shot carbine 10m left', 2.5, new Tape().shot(0.1, 'carbine', [-10, 1.5, 0]))
  add('guns', 'shot carbine 10m right', 2.5, new Tape().shot(0.1, 'carbine', [10, 1.5, 0]))
  add('guns', 'shot carbine 30m', 2.8, new Tape().shot(0.1, 'carbine', ahead(30)))
  add('guns', 'shot carbine 80m', 3, new Tape().shot(0.1, 'carbine', ahead(80)))
  add('guns', 'shot sniper 100m', 5, new Tape().shot(0.1, 'sniper', ahead(100)))
  one('hands', 'bolt', 1.5, { type: 'bolt' })
  for (const w of WEAPON_IDS)
    one('hands', `reload ${w}`, RELOAD[w] + 0.5, { type: 'reload', weapon: w, seconds: RELOAD[w] })
  for (const w of WEAPON_IDS) one('hands', `draw ${w}`, 0.9, { type: 'draw', weapon: w })
  one('hands', 'empty', 0.6, { type: 'empty' })
  one('hands', 'casing', 1, { type: 'casing', at: [0.6, 0, -0.3] })
  for (const s of SURFACES) one('impacts', `impact ${s}`, 0.9, { type: 'impact', at: ahead(5), surface: s })
  for (const s of SURFACES)
    one('steps', `step ${s}`, 0.8, { type: 'step', at: ahead(3), surface: s, own: false, loud: 0.8 })
  one('steps', 'step own', 0.8, { type: 'step', at: [0, 0, 0], surface: 'concrete', own: true, loud: 0.77 })
  one('steps', 'land', 0.9, { type: 'land', loud: 0.6 })
  one('world', 'whiz', 0.9, { type: 'whiz', at: [1, 1.6, 0] })
  one('world', 'shatter', 2.6, { type: 'shatter', at: ahead(6) })
  one('world', 'explode', 5.5, { type: 'explode', at: ahead(12) })
  one('world', 'clash', 1.8, { type: 'clash', at: ahead(8) })
  one('world', 'boss', 7.5, { type: 'boss', at: ahead(40) })
  one('world', 'death other', 1.8, { type: 'death', at: ahead(5), own: false })
  one('feel', 'marker', 0.5, { type: 'marker', kill: false, head: false })
  add('feel', 'hits', 1.2, new Tape().hits(0.1, 8))
  one('feel', 'marker head', 0.7, { type: 'marker', kill: false, head: true })
  one('feel', 'marker kill', 1.6, { type: 'marker', kill: true, head: false })
  one('feel', 'marker head kill', 1.6, { type: 'marker', kill: true, head: true })
  for (let c = 1; c <= 7; c++) add('kills', `kill ${c}`, c > 5 ? 5 : 3.5, new Tape().kill(0.1, c))
  for (const call of ['head', 'saw', 'tools', 'knife', 'behind', 'blast', 'slowed', 'split', 'hands', 'boss'] as const)
    add('feats', `feat ${call}`, call === 'boss' || call === 'slowed' ? 4.5 : 2.5, new Tape().kill(0.1, 1, [call]))
  add('kills', 'kill 3 pierced', 3.5, new Tape().cue(0.1, { type: 'pierce', at: ahead(3) }).kill(0.1, 3))
  add('kills', 'kill 3 then pierce', 3.5, new Tape().kill(0.1, 3).cue(0.1, { type: 'pierce', at: ahead(3) }))
  add('fire', 'fire', 2, new Tape().burst(0.1, 'carbine', 14))
  for (const c of [1, 3, 5, 7]) add('fire', `fire kill ${c}`, 3, new Tape().burst(0.1, 'carbine', 14).kill(0.62, c))
  add('kills', 'kill 3 blast', 3.5, new Tape().kill(0.1, 1, ['blast']).kill(0.1, 2, ['blast']).kill(0.1, 3, ['blast']))
  add('kills', 'hype window', 13.5, new Tape().kill(0.1, 1).kill(0.5, 4))
  add('kills', 'hype cut by death', 6, new Tape().kill(0.1, 4).cue(2, { type: 'death', at: [0, 0, 0], own: true }))
  add('kills', 'voice streak', 5, new Tape().kill(0.1, 2, [], 5))
  one('kills', 'voice clash', 3, { type: 'kill', chain: 0, streak: 5, calls: ['clash'] })
  one('kills', 'voice clash slowed', 3, { type: 'kill', chain: 0, streak: 5, calls: ['clash'] }, { slow: 1 })
  for (const kind of ['saw', 'tools'] as const) {
    add(kind === 'saw' ? 'saw' : 'tools', `${kind} fire`, 2, new Tape().use(0.1, kind, 'fire'))
    add(kind === 'saw' ? 'saw' : 'tools', `${kind} draw`, 1.5, new Tape().use(0.1, kind, 'draw'))
    add(
      kind === 'saw' ? 'saw' : 'tools',
      `${kind} reload`,
      GADGET_RELOAD[kind] + 0.5,
      new Tape().use(0.1, kind, 'reload'),
    )
    for (const s of ['flesh', 'armor', 'concrete', 'metal', 'wood', 'dirt'] as const)
      add(kind === 'saw' ? 'saw' : 'tools', `${kind} on ${s}`, 1.6, new Tape().clank(0.1, kind, s))
  }
  one('knife', 'knife draw', 1, { type: 'knife', what: 'draw', blow: 'slash', own: true })
  for (const blow of ['quick', 'stab'] as const)
    one('knife', `knife swing ${blow}`, 0.9, { type: 'knife', what: 'swing', blow, own: true })
  one('knife', 'knife swing other', 0.9, { type: 'knife', what: 'swing', blow: 'hack', own: false, at: ahead(3) })
  for (const surface of ['flesh', 'armor', 'concrete', 'metal', 'wood', 'glass', 'dirt'] as const)
    one('knife', `knife on ${surface}`, 1.2, { type: 'cut', at: ahead(1.3), surface, blow: 'slash', own: true })
  one('knife', 'knife stab flesh', 1.2, { type: 'cut', at: ahead(1.3), surface: 'flesh', blow: 'stab', own: true })
  one('lobs', 'lob ready', 0.9, { type: 'lob', what: 'ready', kind: 'frag', own: true })
  one('lobs', 'lob throw', 0.9, { type: 'lob', what: 'throw', kind: 'frag', own: true, at: [0, 0, 0] })
  for (const kind of ['frag', 'flash', 'smoke'] as const)
    one('lobs', `lob burst ${kind}`, 3.5, { type: 'lob', what: 'burst', kind, at: ahead(9) })
  for (const surface of ['concrete', 'metal', 'dirt'] as const)
    one('lobs', `lob bounce ${surface}`, 0.9, {
      type: 'lob',
      what: 'bounce',
      kind: 'frag',
      at: ahead(5),
      surface,
      power: 0.8,
    })
  const strikes = new Tape()
  for (let i = 0; i < 4; i++)
    strikes
      .cue(0.1 + i * 0.5, { type: 'knife', what: 'swing', blow: i % 2 ? 'return' : 'slash', own: true })
      .cue(0.25 + i * 0.5, { type: 'cut', at: ahead(1.3), surface: 'flesh', blow: 'slash', own: true })
  add('knife', 'knife four cuts and a kill', 4, strikes.kill(1.75, 1, ['knife']))
  add('saw', 'saw settles', 1.2, new Tape().clank(0.1, 'saw', 'concrete', 0, ahead(8), 0.2))
  const throws = new Tape()
  const clanks = new Tape()
  const bonks = new Tape()
  for (let v = 0; v < TOOL_COUNT; v++) {
    throws.use(0.1 + v * 0.8, 'tools', 'fire', v)
    clanks.clank(0.1 + v * 0.8, 'tools', 'concrete', v)
    bonks.clank(0.1 + v * 0.8, 'tools', 'flesh', v)
  }
  add('tools', 'tools all throws', 4.5, throws)
  add('tools', 'tools all clanks', 5, clanks)
  add('tools', 'tools all bonks', 5, bonks)
  one('feel', 'hurt', 0.9, { type: 'hurt', amount: 0.5 })
  one('feel', 'death own', 3.5, { type: 'death', at: [0, 0, 0], own: true })
  add('feel', 'heartbeat', 3, new Tape({ health: 0.15 }))
  add('time', 'slow on+off', 5, new Tape().slow(0.1, 3.8))
  add('time', 'full stop', 6.5, new Tape().halt(0.1, 0.8, 3))
  add('time', 'shot carbine slowed', 3, new Tape({ slow: 1 }).shot(0.1, 'carbine'))
  add('time', 'cinema', 6.5, new Tape().film(0.1, 5))
  one('time', 'pierce', 3, { type: 'pierce', at: ahead(3) })
  one('time', 'pierce slowed', 3, { type: 'pierce', at: ahead(3) }, { slow: 1 })
  add('time', 'cinema pierce', 5.5, new Tape().film(0.1, 4).cue(2, { type: 'pierce', at: ahead(3) }))
  for (const name of ['click', 'start', 'streak', 'minute', 'flap', 'win', 'lose'] as const)
    one('ui', `ui ${name}`, name === 'click' || name === 'flap' ? 0.6 : name === 'streak' ? 1.8 : 5, {
      type: 'ui',
      name,
    })
  add('air', 'ambience outdoor', 5, new Tape(), true)
  add('air', 'ambience indoor', 5, new Tape({ shelter: 1 }), true)
  add('air', 'ambience thunder', 20, new Tape(), true)
  const stress = new Tape().burst(0.1, 'carbine', 30).burst(0.1, 'heavy', 25, ahead(6, 2), 0.11)
  for (let i = 0; i < 6; i++) stress.burst(0.2 + i * 0.1, 'carbine', 20, ahead(8 + i * 6, i * 4 - 10))
  for (let i = 0; i < 4; i++)
    stress.cue(0.5 + i * 0.5, { type: 'explode', at: ahead(8, i) }).shot(0.6 + i * 0.6, 'sniper')
  for (let i = 0; i < 40; i++)
    stress.cue(0.2 + i * 0.07, { type: 'impact', at: ahead(3, (i % 5) - 2), surface: SURFACES[i % 13] })
  for (let i = 0; i < 8; i++) stress.kill(0.4 + i * 0.4, i + 1, ['head'], i + 3).use(0.3 + i * 0.4, 'saw', 'fire')
  add('stress', 'stress', 6, stress, true)
  return out
}

export function demo(): Scene {
  const t = new Tape()
  t.cue(0.2, { type: 'ui', name: 'start' })
  t.walk(1.5, 8, 'concrete')
  t.burst(2.2, 'carbine', 6, ahead(70, -30)).burst(3.4, 'carbine', 5, ahead(55, 40))
  t.cue(4.2, { type: 'draw', weapon: 'sniper' })
  t.shot(5.2, 'sniper').cue(5.2, { type: 'bolt' }).kill(5.32, 1, ['first', 'head'], 1)
  t.cue(6.35, { type: 'casing', at: [0.6, 0, -0.3] })
  t.burst(7.4, 'carbine', 7, ahead(28, 12))
  for (let i = 0; i < 6; i++)
    t.cue(7.5 + i * 0.1, { type: 'impact', at: ahead(4, 1 + i * 0.3), surface: i % 2 ? 'metal' : 'brick' })
  t.cue(7.7, { type: 'whiz', at: [1.2, 1.7, 0] }).cue(7.95, { type: 'whiz', at: [-0.8, 1.5, 0] })
  t.cue(8.1, { type: 'hurt', amount: 0.6 })
  t.cue(8.6, { type: 'draw', weapon: 'carbine' })
  t.slow(9.4, 13.6)
  t.burst(10.2, 'carbine', 3, ahead(20, 10), 0.6)
  t.cue(11.2, { type: 'clash', at: ahead(6, 2) }).cue(11.2, { type: 'kill', chain: 0, streak: 1, calls: ['clash'] })
  t.burst(11.8, 'carbine', 5, undefined, 0.16)
  for (let i = 0; i < 2; i++) t.cue(12 + i * 0.16, { type: 'marker', kill: false, head: false })
  t.kill(12.32, 2, ['slowed'], 2)
  t.cue(12.35, { type: 'death', at: ahead(20, 10), own: false })
  t.cue(14.2, { type: 'shatter', at: ahead(7, -4) })
  t.burst(14.0, 'carbine', 8)
  t.cue(15.2, { type: 'explode', at: ahead(16, -6) })
  t.cue(17, { type: 'reload', weapon: 'carbine', seconds: 2.1 })
  t.walk(17.2, 6, 'water', 0.4).ramp(19.2, 0.5, 'shelter', 1).walk(19.6, 6, 'wood', 0.4)
  t.walk(20, 6, 'wood', 0.4, [8, 0, -4], [-6, 0, -3])
  t.burst(22.6, 'pistol', 3, undefined, 0.25).kill(23.15, 3, [], 3)
  t.ramp(24.2, 0.5, 'shelter', 0)
  t.cue(24.6, { type: 'boss', at: ahead(45, 10) })
  t.burst(27, 'heavy', 12, ahead(35, 8), 0.11)
  t.cue(28.6, { type: 'draw', weapon: 'sniper' })
  t.shot(29.4, 'sniper').film(29.4, 33.5).cue(29.4, { type: 'bolt' })
  t.cue(31.4, { type: 'marker', kill: true, head: true })
    .cue(31.4, { type: 'pierce', at: ahead(3) })
    .cue(31.4, { type: 'kill', chain: 4, streak: 4, calls: ['boss', 'head'] })
  t.cue(34.6, { type: 'ui', name: 'win' })
  return { name: 'demo', group: 'demo', seconds: 38.5, tape: t.list, ambience: true }
}

export const CHAIN_AT: readonly number[] = [1.2, 4.4, 8.6, 12.2, 17.4, 21.6, 25.8]

export function chainDemo(): Scene {
  const [a, b, c, d, e, f, g] = CHAIN_AT
  const t = new Tape()
  const fell = (at: number, where: Vec3): void => {
    t.cue(at, { type: 'death', at: where, own: false })
  }
  t.walk(0.1, 3, 'concrete')
  t.burst(a - 0.35, 'pistol', 2, undefined, 0.3)
  t.cue(a - 0.3, { type: 'marker', kill: false, head: false })
  fell(a, ahead(12, -3))
  t.kill(a, 1, ['first'], 1)
  t.burst(b - 0.5, 'carbine', 6)
  for (let i = 0; i < 3; i++) t.cue(b - 0.4 + i * 0.12, { type: 'marker', kill: false, head: false })
  fell(b, ahead(15, 4))
  t.kill(b, 2, [], 2)
  t.walk(b + 1.2, 6, 'concrete')
  t.use(c - 1.4, 'saw', 'draw').use(c - 0.3, 'saw', 'fire')
  fell(c, ahead(14, -5))
  t.kill(c, 3, ['saw'], 3).clank(c, 'saw', 'flesh', 0, ahead(14, -5))
  t.use(c + 1, 'saw', 'reload')
  t.use(d - 1.3, 'tools', 'draw', 1).use(d - 0.35, 'tools', 'fire', 1)
  fell(d, ahead(10, 3))
  t.kill(d, 4, ['tools'], 4).clank(d, 'tools', 'flesh', 1, ahead(10, 3))
  t.clank(d + 0.7, 'tools', 'concrete', 1, ahead(10, 3), 0.3)
  t.walk(d + 1, 8, 'concrete')
  t.burst(d + 2, 'carbine', 5, ahead(40, -15))
  t.cue(e - 1.2, { type: 'draw', weapon: 'pistol' })
  t.shot(e - 0.05, 'pistol')
  fell(e, ahead(16))
  t.kill(e, 5, ['head'], 5)
  t.cue(e + 1.5, { type: 'draw', weapon: 'carbine' })
  t.burst(f - 0.7, 'carbine', 8)
  fell(f, ahead(18, -6))
  t.kill(f, 6, [], 6)
  t.burst(g - 1.6, 'heavy', 8, ahead(30, 9), 0.11).burst(g - 0.5, 'carbine', 6)
  fell(g, ahead(22, 5))
  t.kill(g, 7, [], 7)
  return { name: 'chain', group: 'demo', seconds: g + 7, tape: t.list, ambience: true }
}

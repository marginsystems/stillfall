import type { Cue, Ear, Taped } from '../../src/audio/contract.ts'
import { SURFACES, WEAPON_IDS } from '../../src/audio/mix.ts'
import type { WeaponId } from '../../src/sim/kinds.ts'
import type { Surface, Vec3 } from '../../src/sim/level.ts'

export interface Scene {
  name: string
  group: string
  seconds: number
  tape: Taped[]
  ambience: boolean
}

export const EAR: Ear = { pos: [0, 1.6, 0], yaw: 0, slow: 0, shelter: 0, health: 1 }
const RELOAD: Record<WeaponId, number> = { sniper: 2.6, carbine: 2.1, pistol: 1.5, heavy: 3 }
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
  slow(a: number, b: number): this {
    this.cue(a, { type: 'slow', on: true }).ramp(a, 0.2, 'slow', 1)
    return this.cue(b, { type: 'slow', on: false }).ramp(b, 0.33, 'slow', 0)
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
  for (const w of WEAPON_IDS) add('guns', `shot ${w}`, w === 'sniper' ? 5 : 2.5, new Tape().shot(0.1, w))
  add('guns', 'burst carbine', 3, new Tape().burst(0.1, 'carbine', 10))
  add('guns', 'burst heavy 15m', 3, new Tape().burst(0.1, 'heavy', 10, ahead(15, 5), 0.11))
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
  one('feel', 'marker head', 0.7, { type: 'marker', kill: false, head: true })
  one('feel', 'marker kill', 0.9, { type: 'marker', kill: true, head: false })
  one('feel', 'marker head kill', 0.9, { type: 'marker', kill: true, head: true })
  one('feel', 'hurt', 0.9, { type: 'hurt', amount: 0.5 })
  one('feel', 'death own', 3.5, { type: 'death', at: [0, 0, 0], own: true })
  add('feel', 'heartbeat', 3, new Tape({ health: 0.15 }))
  add('time', 'slow on+off', 5, new Tape().slow(0.1, 3.8))
  add('time', 'shot carbine slowed', 3, new Tape({ slow: 1 }).shot(0.1, 'carbine'))
  add('time', 'cinema', 6.5, new Tape().film(0.1, 5))
  one('time', 'pierce', 3, { type: 'pierce', at: ahead(3) })
  one('time', 'pierce slowed', 3, { type: 'pierce', at: ahead(3) }, { slow: 1 })
  add('time', 'cinema pierce', 5.5, new Tape().film(0.1, 4).cue(2, { type: 'pierce', at: ahead(3) }))
  for (const name of ['click', 'start', 'streak', 'win', 'lose'] as const)
    one('ui', `ui ${name}`, name === 'click' ? 0.4 : name === 'streak' ? 1.8 : 5, { type: 'ui', name })
  add('air', 'ambience outdoor', 5, new Tape(), true)
  add('air', 'ambience indoor', 5, new Tape({ shelter: 1 }), true)
  add('air', 'ambience thunder', 20, new Tape(), true)
  const stress = new Tape().burst(0.1, 'carbine', 30).burst(0.1, 'heavy', 25, ahead(6, 2), 0.11)
  for (let i = 0; i < 6; i++) stress.burst(0.2 + i * 0.1, 'carbine', 20, ahead(8 + i * 6, i * 4 - 10))
  for (let i = 0; i < 4; i++)
    stress.cue(0.5 + i * 0.5, { type: 'explode', at: ahead(8, i) }).shot(0.6 + i * 0.6, 'sniper')
  for (let i = 0; i < 40; i++)
    stress.cue(0.2 + i * 0.07, { type: 'impact', at: ahead(3, (i % 5) - 2), surface: SURFACES[i % 13] })
  add('stress', 'stress', 6, stress, true)
  return out
}

export function demo(): Scene {
  const t = new Tape()
  t.cue(0.2, { type: 'ui', name: 'start' })
  t.walk(1.5, 8, 'concrete')
  t.burst(2.2, 'carbine', 6, ahead(70, -30)).burst(3.4, 'carbine', 5, ahead(55, 40))
  t.cue(4.2, { type: 'draw', weapon: 'sniper' })
  t.shot(5.2, 'sniper').cue(5.2, { type: 'bolt' }).cue(5.32, { type: 'marker', kill: true, head: true })
  t.cue(6.35, { type: 'casing', at: [0.6, 0, -0.3] })
  t.burst(7.4, 'carbine', 7, ahead(28, 12))
  for (let i = 0; i < 6; i++)
    t.cue(7.5 + i * 0.1, { type: 'impact', at: ahead(4, 1 + i * 0.3), surface: i % 2 ? 'metal' : 'brick' })
  t.cue(7.7, { type: 'whiz', at: [1.2, 1.7, 0] }).cue(7.95, { type: 'whiz', at: [-0.8, 1.5, 0] })
  t.cue(8.1, { type: 'hurt', amount: 0.6 })
  t.cue(8.6, { type: 'draw', weapon: 'carbine' })
  t.slow(9.4, 13.6)
  t.burst(10.2, 'carbine', 3, ahead(20, 10), 0.6)
  t.cue(11.2, { type: 'clash', at: ahead(6, 2) })
  t.burst(11.8, 'carbine', 5, undefined, 0.16)
  for (let i = 0; i < 3; i++) t.cue(12 + i * 0.16, { type: 'marker', kill: i === 2, head: false })
  t.cue(12.35, { type: 'death', at: ahead(20, 10), own: false })
  t.cue(14.2, { type: 'shatter', at: ahead(7, -4) })
  t.burst(14.0, 'carbine', 8)
  t.cue(15.2, { type: 'explode', at: ahead(16, -6) })
  t.cue(17, { type: 'reload', weapon: 'carbine', seconds: 2.1 })
  t.walk(17.2, 6, 'water', 0.4).ramp(19.2, 0.5, 'shelter', 1).walk(19.6, 6, 'wood', 0.4)
  t.walk(20, 6, 'wood', 0.4, [8, 0, -4], [-6, 0, -3])
  t.burst(22.6, 'pistol', 3, undefined, 0.25).cue(23.15, { type: 'marker', kill: true, head: false })
  t.cue(23.3, { type: 'ui', name: 'streak' })
  t.ramp(24.2, 0.5, 'shelter', 0)
  t.cue(24.6, { type: 'boss', at: ahead(45, 10) })
  t.burst(27, 'heavy', 12, ahead(35, 8), 0.11)
  t.cue(28.6, { type: 'draw', weapon: 'sniper' })
  t.shot(29.4, 'sniper').film(29.4, 33.5).cue(29.4, { type: 'bolt' })
  t.cue(31.4, { type: 'marker', kill: true, head: true }).cue(31.4, { type: 'pierce', at: ahead(3) })
  t.cue(34.6, { type: 'ui', name: 'win' })
  return { name: 'demo', group: 'demo', seconds: 38.5, tape: t.list, ambience: true }
}

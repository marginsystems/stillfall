import type { Outfit } from '../../src/sim/fittings.ts'
import type { CarryId } from '../../src/sim/kinds.ts'
import { playRound } from './rounds.ts'
import { SKILL_IDS } from './shooter.ts'
import type { Gait, SkillId } from './shooter.ts'
import { bout } from './stage.ts'
import type { Arm, Side } from './stage.ts'
import { note } from './sums.ts'
import type { Report } from './sums.ts'

export const AWAY = [5, 15, 30, 60] as const
export const REACH = 2.5
export const GAITS: readonly Gait[] = ['stand', 'walk', 'crouch', 'jump']
export const GUNS: readonly CarryId[] = ['carbine', 'repeater', 'sniper', 'pistol', 'saw', 'tools']
export const LONGEST = 5

const rifleWith = (fit: Outfit['carbine']): Arm => ({ id: 'carbine', outfit: { carbine: fit } })
export const BUILDS: Readonly<Record<string, Arm>> = {
  meridian: rifleWith({ optic: 'meridian' }),
  openheart: rifleWith({ optic: 'openheart' }),
  regulator: rifleWith({ optic: 'regulator' }),
  crowngrip: rifleWith({ grip: 'crowngrip' }),
  brake: rifleWith({ muzzle: 'brake' }),
  hush: rifleWith({ muzzle: 'hush' }),
  mainspring: rifleWith({ magazine: 'mainspring' }),
  everything: rifleWith({ optic: 'openheart', muzzle: 'brake', grip: 'crowngrip', magazine: 'mainspring' }),
}

export type Job =
  | { kind: 'range'; arm: CarryId; away: number; gait: Gait; from: number; to: number }
  | {
      kind: 'duel'
      key: string
      sides: [Omit<Side, 'skill'>, Omit<Side, 'skill'>]
      away: number
      from: number
      to: number
    }
  | { kind: 'round'; from: number; to: number }

const skillAt = (seed: number): SkillId => SKILL_IDS[seed % SKILL_IDS.length]

function range(job: Extract<Job, { kind: 'range' }>, r: Report): void {
  for (let seed = job.from; seed < job.to; seed++) {
    const skill = skillAt(seed)
    const shooter: Side = { arm: { id: job.arm }, gait: job.gait, skill }
    const mark: Side = { arm: { id: 'carbine' }, gait: 'walk', skill }
    const b = bout(seed, job.away, [shooter, mark], false, LONGEST)
    const key = `range/${job.arm}/${job.away}/${job.gait}`
    const spent = Math.max(0, b.seconds - b.first)
    for (const k of [key, `${key}/${skill}`]) {
      if (b.shots[0]) note(r, `${k}/seconds to kill`, spent)
      note(r, `${k}/seconds from sight`, b.seconds)
      note(r, `${k}/killed`, b.winner === 0 ? 1 : 0)
      if (b.shots[0]) note(r, `${k}/hit rate`, b.hits[0] / b.shots[0])
    }
  }
}

function duel(job: Extract<Job, { kind: 'duel' }>, r: Report): void {
  for (let seed = job.from; seed < job.to; seed++) {
    const flip = seed % 2
    const skill = skillAt(seed >> 1)
    const one: Side = { ...job.sides[flip], skill }
    const two: Side = { ...job.sides[1 - flip], skill }
    const { winner } = bout(seed >> 1, job.away, [one, two], true)
    note(r, `duel/${job.key}/${job.away}`, winner < 0 ? 0.5 : winner === flip ? 1 : 0)
  }
}

export function run(job: Job): Report {
  const r: Report = {}
  if (job.kind === 'range') range(job, r)
  else if (job.kind === 'duel') duel(job, r)
  else for (let seed = job.from; seed < job.to; seed++) playRound(seed, r)
  return r
}

export interface Size {
  range: number
  duel: number
  round: number
  seed: number
}

export function plan({ range: shots, duel: duels, round: rounds, seed }: Size): Job[] {
  const jobs: Job[] = []
  const split = (n: number, by: number, add: (from: number, to: number) => void): void => {
    for (let i = 0; i < n; i += by) add(seed + i, seed + Math.min(n, i + by))
  }
  if (shots)
    for (const arm of GUNS)
      for (const away of AWAY)
        for (const gait of GAITS)
          split(shots, 300, (from, to) => jobs.push({ kind: 'range', arm, away, gait, from, to }))
  const pair = (key: string, sides: [Omit<Side, 'skill'>, Omit<Side, 'skill'>], away: number): void =>
    split(duels, 300, (from, to) => jobs.push({ kind: 'duel', key, sides, away, from, to }))
  const walk = (arm: Arm): Omit<Side, 'skill'> => ({ arm, gait: 'walk' })
  for (const away of AWAY) {
    GUNS.forEach((one, i) => {
      for (const two of GUNS.slice(i + 1)) pair(`arms/${one}/${two}`, [walk({ id: one }), walk({ id: two })], away)
    })
    for (const gait of GAITS)
      if (gait !== 'walk') pair(`gait/${gait}/walk`, [{ arm: { id: 'carbine' }, gait }, walk({ id: 'carbine' })], away)
    for (const [name, arm] of Object.entries(BUILDS))
      pair(`part/${name}/plain`, [walk(arm), walk({ id: 'carbine' })], away)
  }
  for (const arm of GUNS)
    for (const away of [REACH, 5]) pair(`knife/knife/${arm}`, [walk({ id: 'knife' }), walk({ id: arm })], away)
  split(rounds, 4, (from, to) => jobs.push({ kind: 'round', from, to }))
  return jobs
}

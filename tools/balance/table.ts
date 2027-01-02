import { fitted } from '../../src/sim/fittings.ts'
import type { CarryId } from '../../src/sim/kinds.ts'
import { PART_SCALE } from '../../src/sim/weapons.ts'
import { AWAY, BUILDS, GAITS, GUNS, REACH } from './plan.ts'
import { SKILL_IDS } from './shooter.ts'
import { spray } from './stage.ts'
import type { Arm } from './stage.ts'
import { mean, shifts, SURE } from './sums.ts'
import type { Report } from './sums.ts'

const grid = (head: readonly string[], rows: readonly (readonly string[])[]): string => {
  const all = [head, ...rows]
  const wide = head.map((_, i) => Math.max(...all.map((row) => row[i].length)))
  const line = (row: readonly string[]): string => `| ${row.map((v, i) => v.padEnd(wide[i])).join(' | ')} |`
  return [line(head), `|${wide.map((n) => '-'.repeat(n + 2)).join('|')}|`, ...rows.map(line)].join('\n')
}

const percent = (v: number): string => (Number.isNaN(v) ? '-' : `${Math.round(v * 100)}%`)
const fixed = (v: number, n = 2): string => (Number.isNaN(v) ? '-' : v.toFixed(n))

function perfect(arm: CarryId, scale: number): string {
  const { damage, interval, cycle } = fitted(arm, undefined)
  const shots = Math.ceil(100 / (damage * scale))
  return `${shots} in ${Math.round((shots - 1) * Math.max(interval, cycle) * 1000)} ms`
}

export function show(r: Report): string {
  const at = (key: string): number => mean(r[key])
  const out: string[] = []
  const title = (text: string): void => void out.push('', `## ${text}`, '')
  const meters = AWAY.map((d) => `${d} m`)
  title(
    'Seconds from the first shot to the kill, walking shooter, moving target, all three skills (without a kill: to the end of the test, 5 s after the first sight)',
  )
  out.push(
    grid(
      ['weapon', 'perfect body', 'perfect head', ...meters],
      GUNS.map((arm) => [
        arm,
        perfect(arm, 1),
        perfect(arm, PART_SCALE.head),
        ...AWAY.map((d) => fixed(at(`range/${arm}/${d}/walk/seconds to kill`))),
      ]),
    ),
  )
  title('Hit rate by movement')
  out.push(
    grid(
      ['weapon', 'moves', ...meters],
      GUNS.flatMap((arm) =>
        GAITS.map((gait) => [arm, gait, ...AWAY.map((d) => percent(at(`range/${arm}/${d}/${gait}/hit rate`)))]),
      ),
    ),
  )
  title('Kills within five seconds by skill, walking')
  out.push(
    grid(
      ['weapon', 'skill', ...meters],
      GUNS.flatMap((arm) =>
        SKILL_IDS.map((skill) => [
          arm,
          skill,
          ...AWAY.map((d) => percent(at(`range/${arm}/${d}/walk/${skill}/killed`))),
        ]),
      ),
    ),
  )
  const duels = (kind: string, across: readonly number[] = AWAY): string[][] => {
    const names = new Set(
      Object.keys(r)
        .filter((k) => k.startsWith(`duel/${kind}/`))
        .map((k) => k.split('/').slice(2, 4).join('/')),
    )
    return [...names].map((name) => [
      name.replace('/', ' against '),
      ...across.map((d) => percent(at(`duel/${kind}/${name}/${d}`))),
    ])
  }
  title('Duels: how often the first one wins')
  out.push(grid(['duel', ...meters], duels('arms')))
  title('The knife, already drawn, against a weapon')
  out.push(grid(['duel', `${REACH} m`, '5 m'], duels('knife', [REACH, 5])))
  title('Tessel against Tessel: how the first one moves, the other walks')
  out.push(grid(['moves', ...meters], duels('gait')))
  title(`Parts on the Tessel against a bare one (${Object.keys(BUILDS).length} builds)`)
  out.push(grid(['part', ...meters], duels('part')))
  title('Ten aimed shots without pulling down, where the tenth goes at 15 m')
  const sprays: [string, Arm][] = [
    ['Tessel, bare', { id: 'carbine' }],
    ['Metronome, bare', { id: 'repeater' }],
    ...Object.entries(BUILDS).map(([name, arm]): [string, Arm] => [`Tessel with ${name}`, arm]),
  ]
  out.push(
    grid(
      ['weapon', 'up', 'to the right'],
      sprays.map(([name, arm]) => {
        const { up, aside } = spray(arm, 10, 15)
        return [name, `${fixed(up, 0)} cm`, `${fixed(aside, 0)} cm`]
      }),
    ),
  )
  title('Rounds of ten')
  out.push(
    grid(
      ['weapon', 'share of kills', 'kills a minute held', 'deaths a minute held', 'usual distance'],
      [...GUNS, 'knife'].map((arm) => [
        arm,
        percent(at(`share/${arm}`)),
        fixed(at(`held/${arm}/kills a minute`)),
        fixed(at(`held/${arm}/deaths a minute`)),
        `${fixed(at(`held/${arm}/distance`), 0)} m`,
      ]),
    ),
    '',
    grid(
      ['what', 'value'],
      Object.keys(r)
        .filter((k) => /^(round|player|main)\//.test(k))
        .sort()
        .map((k) => [k, fixed(at(k))]),
    ),
  )
  return out.join('\n')
}

export function compare(before: Report, after: Report): string {
  const all = shifts(before, after)
  const sure = all.filter((s) => Math.abs(s.sigmas) >= SURE).sort((a, b) => Math.abs(b.sigmas) - Math.abs(a.sigmas))
  const rows = sure.map((s) => [s.key, fixed(s.before), fixed(s.after), fixed(s.sigmas, 1)])
  const rest = `${all.length - sure.length} of ${all.length} numbers moved by less than ${SURE} standard errors. That is noise: do not read anything into them, or run more seeds.`
  return [grid(['number', 'before', 'after', 'standard errors'], rows), '', rest].join('\n')
}

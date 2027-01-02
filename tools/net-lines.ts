import { playOnline } from './net-rig.ts'
import type { LinkShape, PageShape } from './net-rig.ts'

interface Case {
  name: string
  line: LinkShape
  page: PageShape
  seconds: number
}

const GOOD: LinkShape = { rtt: 0.04, jitter: 0.006, loss: 0 }
const SMOOTH: PageShape = { pictures: 60 }
const still = (lasts: number): LinkShape => ({ ...GOOD, still: { from: 15, every: 40, lasts } })
const pictures = (n: number): Case => ({
  name: `${n} pictures a second`,
  line: GOOD,
  page: { pictures: n },
  seconds: 120,
})
const clock = (drift: number): Case => ({
  name: `clock ${Math.abs(drift * 100)} percent too ${drift > 0 ? 'fast' : 'slow'}, 20 min`,
  line: GOOD,
  page: { pictures: 60, drift },
  seconds: 1200,
})

const CASES: Record<string, Case> = {
  near: { name: 'close by', line: { rtt: 0.03, jitter: 0.004, loss: 0 }, page: SMOOTH, seconds: 120 },
  good: { name: '40 ms', line: GOOD, page: SMOOTH, seconds: 120 },
  mid: {
    name: '120 ms, 20 ms jitter, 2 percent loss',
    line: { rtt: 0.12, jitter: 0.02, loss: 0.02 },
    page: SMOOTH,
    seconds: 120,
  },
  far: {
    name: '250 ms, 60 ms jitter, 5 percent loss',
    line: { rtt: 0.25, jitter: 0.06, loss: 0.05 },
    page: SMOOTH,
    seconds: 120,
  },
  still1: { name: 'stands still for 1 s', line: still(1), page: SMOOTH, seconds: 120 },
  still3: { name: 'stands still for 3 s', line: still(3), page: SMOOTH, seconds: 120 },
  still8: { name: 'stands still for 8 s', line: still(8), page: SMOOTH, seconds: 120 },
  swell: {
    name: 'from 40 to 400 ms and back in 60 s',
    line: { ...GOOD, swell: { rtt: 0.4, jitter: 0.08, every: 60 } },
    page: SMOOTH,
    seconds: 120,
  },
  p20: pictures(20),
  p30: pictures(30),
  p60: pictures(60),
  p144: pictures(144),
  sleep: {
    name: 'a tab that sleeps for 5 s',
    line: GOOD,
    page: { pictures: 60, sleep: { from: 15, every: 40, lasts: 5 } },
    seconds: 120,
  },
  fast: clock(0.0005),
  slow: clock(-0.0005),
}

const share = (list: readonly number[], q: number): number =>
  [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] ?? 0
const mean = (list: readonly number[]): number => list.reduce((n, v) => n + v, 0) / Math.max(1, list.length)
const most = (list: readonly number[]): number => list.reduce((n, v) => Math.max(n, v), 0)

function row(c: Case, seed: number): string {
  const { visitors } = playOnline(c.line, 3, c.seconds, { page: c.page, seed })
  const all = (pick: (v: (typeof visitors)[number]) => readonly number[]): number[] => visitors.flatMap(pick)
  const fixes = (visitors.reduce((n, v) => n + v.mirror.mended, 0) / visitors.length / c.seconds) * 60
  const t = visitors.map((v) => v.witness.tally())
  const sum = (k: keyof (typeof t)[number]): number => t.reduce((n, x) => n + x[k], 0)
  const waits = all((v) => v.waits)
  const late = all((v) => v.waits.slice(-600))
  return [
    c.name.padEnd(42),
    fixes.toFixed(1).padStart(6),
    share(
      all((v) => [...v.slips, ...v.drags]),
      0.99,
    )
      .toFixed(2)
      .padStart(6),
    most(all((v) => v.jumps))
      .toFixed(1)
      .padStart(6),
    mean(all((v) => v.behind))
      .toFixed(1)
      .padStart(6),
    share(
      all((v) => v.behind),
      0.95,
    )
      .toFixed(0)
      .padStart(5),
    mean(waits).toFixed(1).padStart(6),
    mean(late).toFixed(1).padStart(6),
    `${sum('refused')}/${sum('seen')}`.padStart(9),
    `${((sum('refused') / Math.max(1, sum('seen'))) * 100).toFixed(0)}%`.padStart(5),
    `missed ${sum('missed')} down ${sum('down')} safe ${sum('safe')} unfired ${sum('unfired')} clash ${sum('clash')}`,
  ].join(' ')
}

const wanted = process.argv[2]?.split(',') ?? Object.keys(CASES)
const seeds = (process.argv[3] ?? '1,2').split(',').map(Number)
console.log(`${'line'.padEnd(42)} fixes  off99   jump  behind p95  waits  last10   refused`)
for (const name of wanted) for (const seed of seeds) console.log(row(CASES[name], seed))

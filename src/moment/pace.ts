import { clamp, ease, mix } from '../sim/vec.ts'
import { RATE } from './reel.ts'
import { PACE, TAPE } from './script.ts'

const FINE = 24

export interface Plan {
  kills: readonly number[]
  from: number
  to: number
  seconds: number
  brake: number
  rate(tick: number): number
  slow(tick: number): number
}

const soft = (u: number): number => ease(clamp(u, 0, 1))

function slowness(last: number): (tick: number) => number {
  const { before, hold, ramp } = PACE
  return (tick) => {
    const t = (tick - last) / RATE
    return Math.min(soft((t + before + ramp) / ramp), soft((hold + ramp - t) / ramp))
  }
}

function rates(kills: readonly number[], fast: number): (tick: number) => number {
  const slow = slowness(kills[kills.length - 1])
  const calm = mix(1, fast, PACE.share)
  return (tick) => {
    const away = Math.min(...kills.map((k) => Math.abs(tick - k) / RATE))
    const pace = mix(calm, fast, soft((away - PACE.near) / PACE.blend))
    return mix(pace, PACE.slow, slow(tick))
  }
}

function secondsOf(from: number, to: number, rate: (tick: number) => number): number {
  let sum = 0
  for (let tick = from; tick < to; tick++) sum += Math.min(1, to - tick) / RATE / rate(tick + 0.5)
  return sum
}

function before(tick: number, from: number, seconds: number, rate: (tick: number) => number): number {
  let at = tick
  for (let sum = 0; at > from && sum < seconds; at--) sum += 1 / RATE / rate(at - 0.5)
  return at
}

function least(low: number, high: number, fits: (v: number) => boolean): number {
  if (fits(low)) return low
  let [no, yes] = [low, high]
  for (let i = 0; i < FINE; i++) {
    const middle = (no + yes) / 2
    if (fits(middle)) yes = middle
    else no = middle
  }
  return yes
}

export function planOf(kills: readonly number[], earliest: number, latest: number, budget: number): Plan {
  const [first] = kills
  const last = kills[kills.length - 1]
  const to = Math.min(latest, last + TAPE.after * RATE)
  const begin = Math.max(earliest, first - TAPE.lead * RATE)
  const short = Math.max(begin, first - TAPE.short * RATE)
  const plain = rates(kills, 1)
  const from = least(begin, short, (v) => secondsOf(v, to, plain) <= budget)
  const fast = least(1, PACE.fastest, (v) => secondsOf(from, to, rates(kills, v)) <= budget)
  const rate = rates(kills, fast)
  const seconds = secondsOf(from, to, rate)
  return { kills, from, to, seconds, brake: before(last, from, PACE.brake, rate), rate, slow: slowness(last) }
}

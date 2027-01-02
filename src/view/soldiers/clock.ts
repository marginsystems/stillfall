import { clamp, hash, smooth } from './ease.ts'

export interface Ticker {
  run: number
  start: number
  minute: number
  hour: number
  second: number
  light: number
  dark: number
  jolt: number
  broken: boolean
}

const BEATS = 5
const TURN = Math.PI * 2
const SECOND = TURN / 30
const MINUTE = SECOND / 60

export function makeTicker(id: number): Ticker {
  const t: Ticker = {
    run: hash(id * 11 + 2) * 30,
    start: 7.7 + (hash(id * 5 + 9) - 0.5) * 0.07,
    minute: 0,
    hour: 0,
    second: 0,
    light: 1,
    dark: 0,
    jolt: 0,
    broken: false,
  }
  tick(t, true, 0)
  return t
}

function filament(since: number): number {
  const flare = since < 0.05 ? 0.35 * Math.sin((since / 0.05) * Math.PI) : 0
  const glow = 0.74 * Math.exp(-since / 0.1) + 0.26 * Math.exp(-since / 0.5)
  return (glow + flare) * smooth(3, 2, since)
}

function lamp(t: Ticker): number {
  const hum = 0.03 * Math.sin(t.run * 7.3) + 0.02 * Math.sin(t.run * 17.1)
  return 1 + hum - t.jolt * (0.45 + 0.35 * Math.sin(t.jolt * 41))
}

export function tick(t: Ticker, alive: boolean, dt: number): void {
  t.jolt = Math.max(0, t.jolt - dt * 2.2)
  if (!alive) {
    t.dark += dt
    t.light = lamp(t) * filament(t.dark)
    return
  }
  t.run += dt * BEATS * (1 - 0.8 * clamp(t.jolt * 2, 0, 1))
  const beat = Math.floor(t.run)
  const swing = clamp((t.run - beat) * 3.2, 0, 1)
  const at = beat + swing * swing * (3 - 2 * swing)
  t.minute = (t.start % 1) * TURN + at * MINUTE
  t.hour = (t.start / 12) * TURN + (at * MINUTE) / 12
  t.second = at * SECOND
  t.light = lamp(t)
}

export function jolt(t: Ticker, strength: number): void {
  t.jolt = clamp(Math.max(t.jolt, strength * 0.7), 0, 1)
}

import { clamp, Spring } from '../arms/spring.ts'

const RATCHET: readonly number[] = [0.15, 0.24, 0.33]
export const PRESS = 0.42
export const HOLD = 1.95
const LEAVE = 0.24
export const SEATS = 6
export const RAYS = 24

const TAU = Math.PI * 2
const hourFor = (chain: number): number => Math.min(chain, SEATS) * 2
const reachFor = (chain: number): number => [0, 0, 0, 0.5, 0.68, 0.86, 1.04][clamp(chain, 0, SEATS)]

const arrive = (t: number, hz: number, ratio: number): number => {
  if (t <= 0) return 0
  const w = TAU * hz
  const d = w * Math.sqrt(1 - ratio * ratio)
  return 1 - Math.exp(-ratio * w * t) * (Math.cos(d * t) + ((ratio * w) / d) * Math.sin(d * t))
}

export class Movement {
  age = Infinity
  chain = 0
  readonly turn = new Spring(4.4, 0.52)
  readonly lean = new Spring(3.2, 0.3)
  readonly size = new Spring(5, 0.5)
  readonly ring = new Spring(13, 0.72)
  readonly hand = new Spring(3.4, 0.5)
  readonly hour = new Spring(2.2, 0.62)
  readonly swap = new Spring(4.6, 0.6)
  private ringGoal = 0
  private clicks = 0
  private from = 0
  private wild = 0

  get live(): boolean {
    return this.age < HOLD + LEAVE
  }

  get turned(): boolean {
    return this.swap.x >= 0.5
  }

  get flip(): number {
    return (this.turned ? this.swap.x - 1 : this.swap.x) * Math.PI
  }

  strike(chain: number, hard: number): void {
    const fresh = this.age > HOLD
    const before = this.chain
    this.chain = Math.max(1, chain)
    if (fresh) {
      this.turn.rest(-1.9)
      this.size.rest(0.62)
      this.size.v = 4
      this.hand.rest(before > 0 && chain > 1 ? (hourFor(before) / 12) * TAU : 0)
      this.hour.rest(this.hand.x - 1.1)
      this.swap.rest(1)
      this.from = reachFor(chain > 1 ? before : 0)
      this.lean.rest(0)
      this.wild = 0
    } else {
      this.from = this.reach(0)
      if (this.turned) this.swap.x -= 1
      this.turn.v += 6.5
      this.size.v += 3.2
    }
    this.lean.v += hard * (this.chain % 2 ? 1 : -1)
    this.clicks = 0
    this.age = 0
  }

  reach(ray: number): number {
    const goal = reachFor(this.chain)
    const delay = 0.16 + (ray / RAYS) * 0.2
    return this.from + (goal - this.from) * arrive(this.age - delay, 4.2, 0.46)
  }

  seat(i: number): number {
    if (i < this.chain - 1) return 1
    if (i > this.chain - 1) return 0
    return clamp((this.age - PRESS + 0.06) / 0.06, 0, 1)
  }

  press(i: number): number {
    return i === Math.min(this.chain, SEATS) - 1 ? 1.5 * (1 - arrive(this.age - PRESS + 0.05, 6, 0.55)) : 0
  }

  glow(i: number): number {
    const lit = this.seat(i)
    const flash = i === Math.min(this.chain, SEATS) - 1 ? 9 * Math.exp(-Math.max(0, this.age - PRESS) * 7) : 0
    return lit * (0.7 + flash)
  }

  get flash(): number {
    return Math.exp(-this.age * 13)
  }

  get fade(): number {
    return clamp((HOLD + LEAVE - this.age) / 0.09, 0, 1)
  }

  step(dt: number): void {
    if (!this.live) {
      this.age = Infinity
      return
    }
    this.age += dt
    while (this.clicks < RATCHET.length && this.age >= RATCHET[this.clicks]) {
      this.ringGoal += TAU / 24
      this.clicks++
    }
    const away = clamp((this.age - HOLD) / LEAVE, 0, 1)
    this.turn.step(dt, away * away * 2.6)
    this.size.step(dt, 1 - away * 0.16)
    this.lean.step(dt)
    this.ring.step(dt, this.ringGoal)
    this.swap.step(dt, 1)
    if (this.chain > SEATS) this.wild += dt * 26 * Math.exp(-this.age * 1.1)
    const goal = (hourFor(this.chain) / 12) * TAU + this.wild
    if (this.age > 0.1) {
      this.hand.step(dt, goal)
      this.hour.step(dt, goal - 1.1 - this.wild * 0.9)
    }
  }

  reset(): void {
    this.age = Infinity
    this.chain = 0
    this.wild = 0
    this.ringGoal = 0
    this.ring.rest(0)
  }
}

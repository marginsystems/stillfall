import { Quaternion, Vector3 } from 'three'
import type { Matrix4 } from 'three'
import type { Dice } from './util.ts'

export interface Feel {
  bounce: number
  grip: number
  drag: number
  rest: number
  flat: 'y' | 'z' | 'disc' | 'none'
}

export interface Hang {
  real: number
  stop: number
}

const QUICK = 0.94
const DRIFT = 0.008
const TURN = 0.05
const OPEN = 5

const UP = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)

export class Bodies {
  readonly count: number
  readonly pos: Float32Array
  readonly vel: Float32Array
  readonly spin: Float32Array
  readonly size: Float32Array
  readonly rot: Float32Array
  readonly floor: Float32Array
  readonly lift: Float32Array
  readonly age: Float32Array
  readonly seen: Float32Array
  readonly life: Float32Array
  readonly wait: Float32Array
  readonly wall: Float32Array
  readonly state: Uint8Array
  next = 0
  used = 0
  awake = 0
  dirty = false
  private readonly feel: Feel
  private readonly q = new Quaternion()
  private readonly dq = new Quaternion()
  private readonly goal = new Quaternion()
  private readonly v = new Vector3()
  private readonly p = new Vector3()
  private readonly s = new Vector3()

  constructor(count: number, feel: Feel) {
    this.count = count
    this.feel = feel
    this.pos = new Float32Array(count * 3)
    this.vel = new Float32Array(count * 3)
    this.spin = new Float32Array(count * 3)
    this.size = new Float32Array(count * 3)
    this.rot = new Float32Array(count * 4)
    this.floor = new Float32Array(count)
    this.lift = new Float32Array(count)
    this.age = new Float32Array(count)
    this.seen = new Float32Array(count)
    this.life = new Float32Array(count)
    this.wait = new Float32Array(count)
    this.wall = new Float32Array(count * 3)
    this.state = new Uint8Array(count)
  }

  add(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    floor: number,
    lift: number,
    life: number,
    whirl: number,
    dice: Dice,
  ): number {
    const i = this.next
    this.next = (i + 1) % this.count
    if (i >= this.used) this.used = i + 1
    const j = i * 3
    this.pos[j] = x
    this.pos[j + 1] = Math.max(y, floor + lift)
    this.pos[j + 2] = z
    this.vel[j] = vx
    this.vel[j + 1] = vy
    this.vel[j + 2] = vz
    this.v
      .set(dice.signed(), dice.signed(), dice.signed() + 0.01)
      .normalize()
      .multiplyScalar(whirl)
    this.v.toArray(this.spin, j)
    this.q
      .set(dice.signed(), dice.signed(), dice.signed(), dice.signed() + 0.01)
      .normalize()
      .toArray(this.rot, i * 4)
    this.size[j] = this.size[j + 1] = this.size[j + 2] = 1
    this.floor[i] = floor
    this.lift[i] = lift
    this.age[i] = this.seen[i] = 0
    this.life[i] = life
    this.wait[i] = 0
    this.wall.fill(0, j, j + 3)
    this.state[i] = 1
    this.dirty = true
    return i
  }

  step(pace: number, hang: Hang = { real: 0, stop: 0 }): void {
    const { real, stop } = hang
    if (pace <= 0 && real * stop <= 0) return
    const { pos, vel, spin, feel } = this
    let awake = 0
    for (let i = 0; i < this.used; i++) {
      const st = this.state[i]
      if (!st) continue
      const open = stop > 0 ? Math.exp(-this.seen[i] * OPEN) : 0
      const dt = pace + (real * (DRIFT + QUICK * open) - pace) * stop
      this.seen[i] += real
      const drag = Math.exp(-feel.drag * dt)
      if (this.wait[i] > 0) {
        this.wait[i] -= dt
        awake++
        continue
      }
      this.age[i] += dt
      const left = this.life[i] - this.age[i]
      if (left <= 0) {
        this.state[i] = 0
        this.dirty = true
        continue
      }
      if (left < 1) this.dirty = true
      if (st === 2) continue
      awake++
      this.dirty = true
      const j = i * 3
      vel[j] *= drag
      vel[j + 1] = vel[j + 1] * drag - 9.81 * dt
      vel[j + 2] *= drag
      pos[j] += vel[j] * dt
      pos[j + 1] += vel[j + 1] * dt
      pos[j + 2] += vel[j + 2] * dt
      const nx = this.wall[j]
      const nz = this.wall[j + 1]
      if (nx || nz) {
        const deep = nx * pos[j] + nz * pos[j + 2] - this.wall[j + 2]
        const into = nx * vel[j] + nz * vel[j + 2]
        if (deep < 0 && into < 0) {
          const k = 1 + feel.bounce
          vel[j] -= nx * into * k
          vel[j + 2] -= nz * into * k
          pos[j] -= nx * deep
          pos[j + 2] -= nz * deep
        }
      }
      const ground = this.floor[i] + this.lift[i]
      this.q.fromArray(this.rot, i * 4)
      if (pos[j + 1] <= ground && vel[j + 1] < 0) {
        pos[j + 1] = ground
        const hit = -vel[j + 1]
        if (hit * feel.bounce >= feel.rest) {
          vel[j + 1] = hit * feel.bounce
          vel[j] *= feel.grip
          vel[j + 2] *= feel.grip
          spin[j] = spin[j] * 0.5 + vel[j + 2] * 8
          spin[j + 1] *= 0.6
          spin[j + 2] = spin[j + 2] * 0.5 - vel[j] * 8
        } else {
          vel[j + 1] = 0
          const slide = Math.exp(-8 * dt)
          vel[j] *= slide
          vel[j + 2] *= slide
          spin[j] *= slide
          spin[j + 1] *= slide
          spin[j + 2] *= slide
          this.settle(i, Math.min(1, dt * 18))
          if (Math.hypot(vel[j], vel[j + 2]) < 0.08) {
            this.settle(i, 1)
            this.state[i] = 2
          }
        }
      }
      if (this.state[i] === 1) {
        this.v.fromArray(spin, j)
        const w = this.v.length()
        const calm = TURN * (0.7 + ((i * 0.618) % 1) * 0.6)
        const angle = w * pace + (real * (calm + w * open * 0.9) - w * pace) * stop
        if (w > 1e-4) this.q.premultiply(this.dq.setFromAxisAngle(this.v.divideScalar(w), angle)).normalize()
      }
      this.q.toArray(this.rot, i * 4)
    }
    this.awake = awake
  }

  private settle(i: number, k: number): void {
    const flat = this.feel.flat
    if (flat === 'none') return
    if (flat === 'y' || flat === 'disc') {
      this.v.copy(flat === 'y' ? UP : Z).applyQuaternion(this.q)
      this.p.set(0, this.v.y < 0 ? -1 : 1, 0)
      this.goal.copy(this.q).premultiply(this.dq.setFromUnitVectors(this.v, this.p))
    } else {
      this.v.copy(Z).applyQuaternion(this.q)
      this.p.set(this.v.x, 0, this.v.z)
      if (this.p.lengthSq() < 1e-4) this.p.set(Math.cos(i), 0, Math.sin(i))
      this.goal.copy(this.q).premultiply(this.dq.setFromUnitVectors(this.v, this.p.normalize()))
    }
    this.q.slerp(this.goal, k)
  }

  matrix(i: number, out: Matrix4): Matrix4 {
    if (!this.state[i]) return out.makeScale(0, 0, 0)
    const k = Math.min(1, this.life[i] - this.age[i])
    this.p.fromArray(this.pos, i * 3)
    this.q.fromArray(this.rot, i * 4)
    this.s.fromArray(this.size, i * 3).multiplyScalar(k)
    return out.compose(this.p, this.q, this.s)
  }

  clear(): void {
    this.state.fill(0)
    this.next = this.used = this.awake = 0
    this.dirty = true
  }
}

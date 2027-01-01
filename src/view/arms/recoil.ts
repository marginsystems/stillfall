import { Spring, clamp, lerp, smooth } from './spring.ts'

interface Push {
  back: number
  lift: number
  up: number
  roll: number
  hz: number
  lag: number
}

interface Flip {
  up: number
  back: number
  lift: number
  rise: number
  fall: number
}

export interface Chain {
  back: number
  up: number
  roll: number
  hz: number
  damp: number

  late: number
  lag: number

  shoulder: Push

  butt: number
  flip?: Flip
}

interface Recoil {
  z: number
  y: number
  rx: number
  ry: number
  rz: number
  take(k: Chain): void
  fire(k: Chain, give: number, rise: number, yaw: number, more?: number): void
  jolt(this: void, z: number, up: number, roll: number): void
  step(dt: number): void
  show(k: Chain, aimed: number): void
}

const FINE = 1 / 240

function arc(t: number, f: Flip): number {
  if (t <= 0) return 0
  if (t < f.rise) return 1 - (1 - t / f.rise) ** 3
  const u = (t - f.rise) / f.fall
  if (u < 1) return 1 - smooth(u) - 0.06 * smooth((u - 0.6) / 0.4)
  return -0.06 * (1 - smooth((u - 1) / 0.6))
}

const VARY = [1, 0.8, 1.12, 0.9, 1.06, 0.78, 0.97, 1.15, 0.85] as const

export function createRecoil(): Recoil {
  const back = new Spring(6, 0.55),
    climb = new Spring(5, 0.5),
    twist = new Spring(4.5, 0.5),
    side = new Spring(5, 0.5),
    push = new Spring(2.4, 1),
    heel = new Spring(2.4, 1)
  const springs = [back, climb, twist, side, push, heel] as const

  const wait = { climb: 0, twist: 0, push: 0, heel: 0 }
  let since = 9,
    swing = 0,
    shove = 0
  let lag = 0.02,
    slow = 0.05,
    gain = 1,
    n = 0

  function pass(a: number, b: number) {
    climb.v += wait.climb * a
    twist.v += wait.twist * a
    push.v += wait.push * b
    heel.v += wait.heel * b
  }
  function fine(dt: number) {
    const a = 1 - Math.exp(-dt / lag),
      b = 1 - Math.exp(-dt / slow)
    pass(a / 2, b / 2)
    for (const s of springs) s.step(dt)
    pass(a / 2, b / 2)
    wait.climb *= 1 - a
    wait.twist *= 1 - a
    wait.push *= 1 - b
    wait.heel *= 1 - b
  }
  function step(dt: number) {
    const parts = Math.max(1, Math.ceil(dt / FINE - 1e-6))
    for (let i = 0; i < parts; i++) fine(dt / parts)
    since += dt
  }
  function rest() {
    for (const s of springs) s.rest()
    wait.climb = wait.twist = wait.push = wait.heel = 0
    since = 9
    swing = shove = 0
  }

  const me: Recoil = {
    z: 0,
    y: 0,
    rx: 0,
    ry: 0,
    rz: 0,

    take(k) {
      back.hz = k.hz
      back.damp = climb.damp = twist.damp = k.damp
      climb.hz = k.hz * 0.85
      twist.hz = side.hz = k.hz * 0.8
      side.damp = 0.7
      push.hz = heel.hz = k.shoulder.hz
      lag = k.lag
      slow = k.shoulder.lag

      rest()
      wait.push = 1
      let most = 0
      for (let t = 0; t < 0.6; t += FINE) {
        fine(FINE)
        most = Math.max(most, push.x)
      }
      gain = 1 / most
      rest()
      this.show(k, 0)
    },

    fire(k, give, rise, yaw, more = give) {
      const v = VARY[n++ % VARY.length],
        up = k.up * 17 * rise,
        roll = k.roll * 24 * (yaw >= 0 ? 1 : -1) * give * v
      if (k.flip) {
        const left = clamp(arc(since, k.flip), 0, 1) * swing
        swing = Math.min(1.3, rise * (0.92 + 0.08 * v) + left * 0.5)
        shove = give
        since = 0.008
      }
      back.x += k.back * 0.5 * give
      back.v += k.back * 20 * give
      climb.x += k.up * 0.35 * rise
      climb.v += up * (1 - k.late)
      wait.climb += up * k.late * 1.35
      twist.v += roll * (1 - k.late)
      wait.twist += roll * k.late * 1.35
      side.v += yaw * 13 * side.hz * give * v

      wait.push += gain * lerp(give, more, 0.45)
      wait.heel += gain * give * (yaw >= 0 ? 1 : -1) * v
    },
    jolt(z, up, roll) {
      back.v += z
      climb.v += up
      twist.v += roll
    },

    step,

    show(k, aimed) {
      const s = k.shoulder,
        p = push.x,
        free = 1 - aimed
      this.z = back.x + s.back * p * (1 - 0.5 * aimed)
      this.rx = climb.x + s.up * p * free
      this.ry = side.x
      this.rz = twist.x + s.roll * heel.x * free
      this.y = (this.rx * k.butt + s.lift * p) * free
      const f = k.flip
      if (!f) return
      const a = arc(since, f)
      this.rx += f.up * a * swing
      this.z += f.back * arc(since * 1.25, f) * shove
      this.y += f.lift * a * swing * free
    },
  }
  return me
}

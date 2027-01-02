const STEP = 1 / 240
const LONGEST = 0.2
const SWEEP = 75
const REWIND = -420
const PULL = 30
const DRAG = 7.5
const MAGNET = (2 * Math.PI * 7) ** 2
const MAGNET_LOSS = 2 * 0.32 * 2 * Math.PI * 7
const FALL = (2 * Math.PI * 2.6) ** 2
const FALL_LOSS = 2.2
const BOUNCE = 0.52
const REACH = 4
const SHIVER = 2 * Math.PI * 15

const scatter = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

interface Tick {
  angle: number
  speed: number
  wait: number
  pull: number
  reach: number
  tries: number
}

interface Drive {
  run: number
  turned: number
  second(i: number): number
  advance(real: number, slow: number): void
}

function attempt(t: Tick, i: number): void {
  t.tries++
  const weak = scatter(i, t.tries) > 0.72
  t.reach = REACH * (weak ? 0.5 : 0.85 + 0.25 * scatter(i + 5, t.tries))
  t.pull = (weak ? 0.07 : 0.16) + 0.12 * scatter(i + 9, t.tries)
  t.wait = t.pull + 0.55 + 0.7 * scatter(i, 7) + 0.5 * scatter(i, t.tries + 40)
}

function struggle(t: Tick, i: number, calm: number, dt: number): void {
  t.wait -= dt
  if (t.wait <= 0) attempt(t, i)
  t.pull -= dt
  if (t.pull > 0) {
    const goal = (t.reach + 0.45 * Math.sin(t.pull * SHIVER)) * calm
    t.speed += ((goal - t.angle) * MAGNET - t.speed * MAGNET_LOSS) * dt
  } else t.speed -= ((t.angle + 1.2) * FALL + t.speed * FALL_LOSS) * dt
  t.angle += t.speed * dt
  if (t.angle >= 0) return
  t.angle = 0
  t.speed = t.speed < -4 ? -t.speed * BOUNCE : 0
}

export function createDrive(count: number): Drive {
  const list = Array.from({ length: count }, (_, i): Tick => ({
    angle: 0,
    speed: 0,
    wait: 0.2 + scatter(i, 3) * 1.4,
    pull: 0,
    reach: 0,
    tries: 0,
  }))
  let speed = 0
  const drive: Drive = {
    run: 0,
    turned: 0,
    second: (i) => list[i].angle,
    advance(real, slow) {
      const span = Math.min(LONGEST, real)
      const steps = Math.ceil(span / STEP)
      const dt = span / Math.max(1, steps)
      const sweep = slow < -0.5 ? REWIND : SWEEP
      const going = Math.abs(slow) > 0.5
      for (let n = 0; n < steps; n++) {
        drive.run += ((going ? 1 : 0) - drive.run) * dt * (going ? 5 : 9)
        speed += (going ? (sweep - speed) * 3.2 : -PULL * drive.turned - DRAG * speed) * dt
        drive.turned += speed * dt
        const busy = going || Math.abs(drive.turned) > 1.5
        list.forEach((t, i) => {
          if (busy) t.wait = Math.max(t.wait, 0.25 + 0.9 * scatter(i, 21))
          struggle(t, i, 1 - drive.run, dt)
        })
      }
    },
  }
  return drive
}

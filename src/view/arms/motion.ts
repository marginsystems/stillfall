import type { HeldId } from '../../sim/kinds.ts'
import type { ArmsState } from '../contract.ts'
import { scopeNear, scopeTaken } from '../scope.ts'
import { clearPose, createPose, perform } from './drill.ts'
import type { Drill, Pose } from './drill.ts'
import { CYCLES, RELOADS } from './drills.ts'
import { FEEL } from './feel.ts'
import type { Blow, Feel } from './feel.ts'
import { createKick } from './kick.ts'
import type { CameraKick } from './kick.ts'
import { createRecoil } from './recoil.ts'
import { Spring, clamp, ease, lerp, smooth } from './spring.ts'
import { still } from './track.ts'
import type { Offset } from './track.ts'

export interface SightLine {
  x: number
  y: number
  z: number
  tip: number
  eye?: number
}

export interface Input {
  state: ArmsState
  dt: number
  yaw: number
  pitch: number
  rise: number
  side?: number
  aspect: number
}

export interface Motion {
  readonly weapon: HeldId
  readonly feel: Feel
  readonly at: Offset
  readonly trim: [number, number]
  readonly pose: Pose
  readonly kick: CameraKick
  readonly aim: number
  readonly busy: number
  readonly pull: number
  readonly loaded: boolean
  readonly scoped: boolean
  readonly fresh: boolean
  sights: Record<HeldId, SightLine>
  fire(weapon: HeldId): void
  step(input: Input): void
  reset(): void
}

const WALK = 4.6
const CADENCE = 1.9 / Math.PI
const SKID: Offset = [-0.03, -0.012, 0.03, 0.035, 0.05, 0.3]
const line = (): SightLine => ({ x: 0, y: 0.05, z: 0, tip: 0 })

export function createMotion(): Motion {
  const recoil = createRecoil(),
    kick = createKick(),
    pose = createPose(),
    at = still(),
    soft = still()
  const trim: [number, number] = [1, 1]
  const swayYaw = new Spring(3, 0.72),
    swayPitch = new Spring(3, 0.72),
    fall = new Spring(2.9, 0.58),
    along = new Spring(2.5, 0.6),
    aside = new Spring(2.7, 0.7),
    run = new Spring(2.9, 0.85),
    crouch = new Spring(2.8, 0.78),
    skid = new Spring(2.3, 0.56),
    settleIn = new Spring(3.2, 0.62),
    pace = new Spring(3, 1),
    aimSpring = new Spring(4, 1)
  let weapon: HeldId = 'carbine',
    feel = FEEL.carbine,
    time = 0,
    stride = 0,
    since = 9,
    air = 0,
    falling = 0,
    lastSpeed = 0,
    ride = 0,
    pushed = 0,
    busy = 0,
    pull = 0,
    aim = 0,
    settle = true,
    fresh = true,
    empty = false,
    stage = 2,
    drill: Drill | null = null,
    scoped = false,
    near = 0,
    easedOut = false,
    loaded = true,
    wasAim = 0,
    wasDraw = 1,
    wasDrill = false
  const sights: Record<HeldId, SightLine> = { sniper: line(), carbine: line(), repeater: line(), pistol: line() }

  const jolt = ([z, up, roll]: Blow, k: number): void => recoil.jolt(z * k, up * k, roll * k)

  function rest(): void {
    recoil.take(feel.kick)
    const pace0 = 1 / Math.sqrt(feel.weight)
    swayYaw.hz = swayPitch.hz = 3.1 * pace0
    run.hz = 3 * pace0
    along.hz = 2.6 * pace0
    settleIn.hz = 3.3 * pace0
    for (const s of [swayYaw, swayPitch, fall, along, aside, run, crouch, skid, pace, aimSpring, settleIn]) s.rest()
    soft.fill(0)
    since = 9
    air = falling = ride = pushed = busy = pull = 0
    stage = 2
    drill = null
    easedOut = false
    settle = true
  }

  function use(next: HeldId): void {
    weapon = next
    feel = FEEL[next]
    rest()
  }
  rest()

  function action(dt: number): void {
    const a = feel.action
    since += dt
    if (a && stage === 0 && since >= a.rear) {
      jolt(a.back, lerp(1, 0.55, aim))
      stage = 1
    }
    if (a && stage === 1 && since >= a.home) {
      if (!(empty && a.staysOpen)) jolt(a.forward, lerp(1, 0.55, aim))
      stage = 2
    }
    recoil.step(dt)
    recoil.show(feel.kick, aim)
    if (since > feel.interval * 1.35) ride = ease(ride, 0, 9, dt)
    pushed = ease(pushed, ride, 30, dt)
  }

  function slam(): number {
    const a = feel.action
    if (!a || since >= a.home) return 0
    if (since < a.rear) return 1 - 0.6 * (1 - since / a.rear) ** 2
    return 1 - ((since - a.rear) / (a.home - a.rear)) ** 1.5
  }

  function carry(i: Input, dt: number, heavy: number): void {
    const s = i.state
    const step = Math.max(dt, 1e-3)
    if (dt > 0) {
      swayYaw.step(dt, clamp((i.yaw / step) * 0.012, -0.06, 0.06))
      swayPitch.step(dt, clamp((i.pitch / step) * 0.012, -0.05, 0.05))
    }
    if (!s.grounded) {
      air += dt
      falling = Math.max(falling * 0.98, -i.rise, 0)
    } else if (air > 0) {
      const hit = Math.max(falling, Math.min(air * 9, 8))
      if (air > 0.12) fall.v -= Math.min(hit * 0.22 + hit * hit * 0.002, 3) * 1.1
      air = falling = 0
    }
    fall.step(dt, s.grounded ? 0 : clamp(-i.rise * 0.004, -0.022, 0.03))
    if (!settle) along.v -= clamp(s.speed - lastSpeed, -6, 6) * 0.12 * heavy
    lastSpeed = s.speed
    along.step(dt)
    aside.step(dt, clamp(-(i.side ?? 0) * 0.002, -0.012, 0.012))
    const wantRun = drill ? 0 : clamp(s.sprint, 0, 1)
    const wantPace = s.grounded ? Math.min(s.speed / WALK, 1.6) * (1 - (s.low ?? 0)) : 0
    if (settle) {
      run.rest(wantRun)
      crouch.rest(s.crouch)
      skid.rest(s.low ?? 0)
      pace.rest(wantPace)
    }
    run.step(dt, wantRun)
    crouch.step(dt, clamp(s.crouch, 0, 1))
    skid.step(dt, clamp(s.low ?? 0, 0, 1))
    pace.step(dt, wantPace)
    stride += dt * Math.min(s.speed, 8) * CADENCE
  }

  function place(i: Input, heavy: number): void {
    const s = sights[weapon],
      a = aim,
      free = 1 - a,
      r = clamp(run.x, -0.1, 1.1) * free,
      c = crouch.x,
      h = feel.hip,
      low = 1 - clamp(i.state.draw, 0, 1)
    const narrow = clamp(i.aspect / (16 / 9), 0.72, 1.12)
    const wide = lerp(1, narrow, 0.6)
    const phase = stride * Math.PI,
      walk = pace.x * lerp(1, 0.04, a),
      thud = 1 + 0.9 * r
    const breath = Math.sin(time * 1.7),
      idle = lerp(1, 0, smooth(a))
    const sunk = low ** 2.2,
      turn = Math.min(1, low * 2.2) * free
    const side = Math.sin(phase),
      bob = Math.sin(phase * 2 - 0.6)

    trim[0] = lerp(1, feel.trim[0], a)
    trim[1] = lerp(1, feel.trim[1], a)
    const relief = feel.scope ? feel.eye * (feel.scope.near / feel.eye) ** near : (s.eye ?? feel.eye)
    const away = 1 - near
    at[0] = lerp(h[0] * wide, -s.x * trim[0], a) + (feel.run[0] - h[0]) * r
    at[1] = lerp(h[1], -s.y * trim[0], a) + (feel.run[1] - h[1]) * r - Math.sin(a * Math.PI) * 0.012
    at[2] = lerp(h[2], -relief - s.z * trim[1], a) + (feel.run[2] - h[2]) * r
    at[3] = lerp(h[3], s.tip, a) + (feel.run[3] - h[3]) * r
    at[4] = lerp(h[4], 0, a) + (feel.run[4] - h[4]) * r
    at[5] = lerp(h[5], 0, a) + (feel.run[5] - h[5]) * r

    const calm = 1 - smooth((a - 0.6) / 0.4)
    at[0] +=
      side * 0.008 * walk * thud +
      swayYaw.x * 0.34 * heavy * calm +
      aside.x * free +
      Math.sin(time * 0.9) * 0.0011 * idle
    at[1] +=
      bob * 0.005 * walk * thud -
      swayPitch.x * 0.3 * heavy * calm +
      breath * 0.0014 * idle +
      fall.x * lerp(1, 0.1, a) -
      Math.abs(along.x) * 0.5 * free -
      c * 0.008 * free
    at[2] += recoil.z * away + feel.ride.back * pushed + Math.cos(phase * 2) * 0.003 * walk - along.x * lerp(1, 0.1, a)
    at[1] += recoil.y * away - sunk * 0.36 - settleIn.x * 0.006 * free
    at[2] += low * 0.05 + c * 0.012 * free
    at[0] -= turn * 0.03 + c * 0.008 * free
    at[3] +=
      recoil.rx * away +
      feel.ride.up * pushed * free +
      swayPitch.x * 0.9 * calm -
      sunk * 0.7 +
      breath * 0.0022 * idle +
      bob * 0.008 * thud * walk +
      (fall.x * 1.2 - along.x * 0.9) * free
    at[4] += recoil.ry * away - swayYaw.x * 1.1 * calm + side * 0.011 * walk * thud + turn * 0.6
    at[3] += settleIn.x * 0.02 * free
    at[5] +=
      settleIn.x * 0.05 * free +
      recoil.rz * away -
      aside.x * 3 * free -
      swayYaw.x * 1.6 * lerp(1, 0.1, a) +
      side * 0.014 * walk * thud +
      c * 0.07 * free +
      turn * 0.3
    const d = skid.x * lerp(1, 0.12, a)
    for (let k = 0; k < 6; k++) at[k] += soft[k] + SKID[k] * d
  }

  return {
    at,
    trim,
    pose,
    kick,
    sights,
    get weapon() {
      return weapon
    },
    get feel() {
      return feel
    },
    get aim() {
      return aim
    },
    get busy() {
      return busy
    },
    get pull() {
      return pull
    },
    get loaded() {
      return loaded
    },
    get scoped() {
      return scoped
    },
    get fresh() {
      return fresh
    },
    reset() {
      rest()
      kick.rest()
      time = stride = 0
    },
    fire(next) {
      if (next !== weapon) use(next)
      const loose = since >= 0.34
      since = 0
      stage = 0
      const hard = loose || feel.kick.flip ? 1 : 0.82
      const yaw = kick.fire(feel.view, lerp(1, 0.8, aim) * lerp(1, 0.85, crouch.x))
      recoil.fire(feel.kick, lerp(1, 0.55, aim) * hard, lerp(1, feel.sights, aim) * hard, yaw || 0.004)
      ride += (1 - ride) * feel.ride.take
    },
    step(i) {
      const { state: s } = i
      const dt = clamp(i.dt, 0, 0.1)
      if (s.weapon !== weapon) use(s.weapon)
      fresh = settle
      time += dt
      const cycle = s.cycle >= 0 ? (CYCLES[weapon] ?? null) : null
      const next = s.reload >= 0 ? RELOADS[weapon] : cycle
      if (s.reload < 0) empty = s.ammo <= 0
      else if (drill !== next) empty = s.ammo <= 0
      drill = next
      const loading = s.reload >= 0
      near = feel.scope ? scopeNear(s.aim) : 0
      const target = loading && !near ? 0 : clamp(s.aim, 0, 1)
      const eased = 1 - (1 - target) ** 2
      if (settle) aimSpring.rest(eased)
      if (loading) easedOut = true
      if (easedOut && !settle) {
        aim = clamp(aimSpring.step(dt, eased), 0, 1)
        if (!loading && Math.abs(aim - eased) < 0.01) easedOut = false
      }
      if (!easedOut || settle) {
        aim = eased
        aimSpring.rest(eased)
      }
      scoped = feel.scope !== null && scopeTaken(s.aim)
      if (!settle && dt > 0) {
        if (wasAim < 0.97 && aim >= 0.97) settleIn.v += 9
        if (wasAim > 0.1 && aim <= 0.1) settleIn.v += 14
        if (wasDraw < 0.95 && s.draw >= 0.95) settleIn.v += 22
        if (wasDrill && !drill) settleIn.v += 12
      }
      wasAim = aim
      wasDraw = s.draw
      wasDrill = !!drill
      settleIn.step(dt)

      clearPose(pose)
      const locked = empty && feel.action?.staysOpen ? 1 : 0
      if (drill) perform(drill, clamp(s.reload >= 0 ? s.reload : s.cycle, 0, 1), feel.hip, pose, locked)
      else pose.slide = Math.max(slam(), locked)
      loaded = !empty || (s.reload >= 0 && pose.fresh)
      const share = (cycle && !loading ? 1 - aim : 1) * (1 - near)
      for (let k = 0; k < 6; k++) soft[k] = settle || drill ? pose.gun[k] * share : ease(soft[k], pose.gun[k], 18, dt)

      const heavy = 0.7 + feel.length * 0.5 * feel.weight
      action(dt)
      kick.step(dt)
      carry(i, dt, heavy)
      place(i, heavy)
      const work = drill ? 1 : 0
      busy = settle ? work : ease(busy, work, 9, dt)
      pull = since < 0.12 && !drill ? 1 : settle ? 0 : ease(pull, 0, 14, dt)
      settle = false
    },
  }
}

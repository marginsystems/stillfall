import { isBlade } from '../../sim/kinds.ts'
import type { GadgetId } from '../../sim/kinds.ts'
import { clearPose, createPose, perform } from '../arms/drill.ts'
import type { Pose } from '../arms/drill.ts'
import { FEEL } from '../arms/feel.ts'
import { createKick } from '../arms/kick.ts'
import type { CameraKick } from '../arms/kick.ts'
import { createMotion } from '../arms/motion.ts'
import { createRecoil } from '../arms/recoil.ts'
import { Spring, clamp, ease, lerp, smooth } from '../arms/spring.ts'
import { still, through } from '../arms/track.ts'
import type { Offset } from '../arms/track.ts'
import type { ArmsState, GadgetState } from '../contract.ts'
import { toolIndex, TOOLS } from './kit.ts'
import {
  FEED_TO,
  loadOf,
  SAW_AIM,
  SAW_HIP,
  SAW_KICK,
  SAW_RELOAD,
  SAW_RUN,
  SAW_VIEW,
  SWAP_AT,
  THROW,
  THROW_TIME,
  TOOL_AIM,
  TOOL_FRESH,
  TOOL_HIP,
  TOOL_RELOAD,
  TOOL_RUN,
  TOOL_VIEW,
} from './moves.ts'

export interface Carry {
  state: GadgetState
  dt: number
  rise: number
  side: number
  aspect: number
}

export interface GadgetMotion {
  readonly kind: GadgetId
  readonly at: Offset
  readonly pose: Pose
  readonly kick: CameraKick
  readonly aim: number
  readonly busy: number
  readonly pull: number
  readonly fresh: boolean
  readonly since: number
  readonly spin: number
  readonly rate: number
  readonly jaws: boolean
  readonly stack: number
  readonly tool: number
  readonly holding: boolean
  fire(kind: GadgetId, variant: number): void
  step(c: Carry): void
  reset(): void
}

export function createGadgetMotion(): GadgetMotion {
  const base = createMotion()
  const recoil = createRecoil()
  const kick = createKick()
  const pose = createPose()
  const at = still()
  const extra = still()
  const run = new Spring(3, 0.85)
  const aimS = new Spring(5, 1)
  const inner: ArmsState = {
    weapon: 'carbine',
    aim: 0,
    speed: 0,
    sprint: 0,
    crouch: 0,
    grounded: true,
    turnX: 0,
    turnY: 0,
    reload: -1,
    cycle: -1,
    draw: 1,
    ammo: 10,
    hidden: false,
  }
  let kind: GadgetId = 'saw'
  let since = 9,
    aim = 0,
    busy = 0,
    pull = 0,
    spin = 0,
    rate = 0,
    time = 0,
    stack = 5,
    before = 0,
    tool = 0,
    thrown = 0
  let fresh = true,
    settle = true,
    jaws = true,
    holding = true,
    loading = false

  function rest(): void {
    base.reset()
    recoil.take(SAW_KICK)
    run.rest()
    aimS.rest()
    since = 9
    busy = pull = rate = 0
    loading = false
    settle = true
  }
  rest()

  function use(next: GadgetId): void {
    kind = next
    inner.weapon = next === 'saw' ? 'carbine' : 'pistol'
    rest()
  }

  return {
    at,
    pose,
    kick,
    get kind() {
      return kind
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
    get fresh() {
      return fresh
    },
    get since() {
      return since
    },
    get spin() {
      return spin
    },
    get rate() {
      return rate
    },
    get jaws() {
      return jaws
    },
    get stack() {
      return stack
    },
    get tool() {
      return tool
    },
    get holding() {
      return holding
    },
    reset() {
      rest()
      kick.rest()
    },
    fire(next, variant) {
      if (next !== kind) use(next)
      since = 0
      if (next === 'saw') {
        const yaw = kick.fire(SAW_VIEW, lerp(1, 0.8, aim))
        recoil.fire(SAW_KICK, lerp(1, 0.6, aim), lerp(1, 0.55, aim), yaw || 0.005)
        rate = 40
      } else {
        thrown = toolIndex(variant)
        kick.fire(TOOL_VIEW, TOOLS[thrown].weight)
      }
    },
    step({ state: s, dt: seconds, rise, side, aspect }) {
      const dt = clamp(seconds, 0, 0.1)
      if (s.weapon && s.weapon !== 'lob' && !isBlade(s.weapon) && s.weapon !== kind) use(s.weapon)
      const saw = kind === 'saw'
      fresh = settle
      const was = since
      since += dt
      time += dt
      const reloading = s.reload >= 0
      const share = clamp(s.reload, 0, 1)
      if (reloading && !loading) before = s.ammo
      loading = reloading

      const want = reloading ? 0 : 1 - (1 - clamp(s.aim, 0, 1)) ** 2
      const wantRun = reloading || since < 0.6 ? 0 : clamp(s.sprint, 0, 1)
      if (settle) {
        aimS.rest(want)
        run.rest(wantRun)
      }
      aim = clamp(aimS.step(dt, want), 0, 1)
      const r = clamp(run.step(dt, wantRun), -0.1, 1.1) * (1 - aim)

      Object.assign(inner, s, { weapon: inner.weapon, aim: 0, reload: -1, cycle: -1, ammo: 10, sprint: 0 })
      base.step({ state: inner, dt, yaw: s.turnX || 0, pitch: s.turnY || 0, rise, side, aspect })
      const feel = FEEL[inner.weapon]
      const hip = saw ? SAW_HIP : TOOL_HIP,
        low = saw ? SAW_RUN : TOOL_RUN,
        high = saw ? SAW_AIM : TOOL_AIM
      const wide = lerp(1, clamp(aspect / (16 / 9), 0.72, 1.12), 0.6)
      const calm = lerp(saw ? 1.15 : 1.5, 0.25, aim)
      for (let i = 0; i < 6; i++) {
        const k = i === 0 ? wide : 1
        const sway = base.at[i] - feel.hip[i] * k
        at[i] = lerp(hip[i] * k, high[i] * k, aim) + (low[i] - hip[i]) * r + sway * (s.draw < 1 ? 1 : calm)
      }

      clearPose(pose)
      extra.fill(0)
      if (saw) {
        if (was < FEED_TO && since >= FEED_TO && s.ammo > 0) recoil.jolt(-0.25, -0.5, 0.4)
        recoil.step(dt)
        recoil.show(SAW_KICK, aim)
        at[1] += recoil.y
        at[2] += recoil.z
        at[3] += recoil.rx
        at[4] += recoil.ry
        at[5] += recoil.rz
        if (reloading) {
          perform(SAW_RELOAD, share, SAW_HIP, pose)
          const old = loadOf(before, 9)
          jaws = pose.fresh ? share > 0.84 : old.jaws
          stack = pose.fresh ? 5 : old.stack
          for (let i = 0; i < 6; i++) extra[i] = pose.gun[i]
        } else {
          const l = loadOf(s.ammo, since)
          jaws = l.jaws
          stack = l.stack
        }
        const target = jaws && s.draw > 0.3 ? 16 + aim * 10 : 0
        rate = settle ? target : ease(rate, target, target > rate ? 5 : 7, dt)
        spin = (spin + rate * dt) % (Math.PI * 200)
        const buzz = (rate / 26) * 0.0007
        at[0] += Math.sin(time * 91) * buzz
        at[1] += Math.sin(time * 77 + 1) * buzz
        pull = since < 0.14 ? 1 : ease(pull, 0, 12, dt)
      } else {
        const flying = since < THROW_TIME && !reloading
        const empty = s.ammo <= 0
        if (flying) through(THROW, empty ? Math.min(since, SWAP_AT) : since, extra)
        holding = flying ? since >= SWAP_AT && !empty : reloading ? share >= TOOL_FRESH || before > 0 : !empty
        tool = flying && since < SWAP_AT ? thrown : toolIndex(s.variant)
        if (empty && !flying) through(THROW, SWAP_AT, extra)
        if (reloading) {
          through(TOOL_RELOAD, share, extra)
          if (before <= 0 && share < 0.16) through(THROW, SWAP_AT, extra)
        }
        const h = TOOLS[tool].hold
        for (let i = 0; i < 3; i++) at[i] += h[i]
      }
      for (let i = 0; i < 6; i++) at[i] += extra[i]
      const work = reloading ? smooth(Math.min(share, 1 - share) * 6) : 0
      busy = settle ? work : ease(busy, work, 10, dt)
      kick.step(dt)
      settle = false
    },
  }
}

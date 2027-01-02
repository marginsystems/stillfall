import type { Mirror } from '../net/mirror.ts'
import { REDEPLOY } from '../sim/arena.ts'
import type { LookId } from '../sim/cast.ts'
import type { Vec3 } from '../sim/level.ts'
import type { Controls, Kill, SimEvent, World } from '../sim/types.ts'
import { ease, heading, mix, up } from '../sim/vec.ts'
import { STEP } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import type { Credit } from '../view/hud/credits.ts'
import { LEAVES } from './deed.ts'
import { prepareKillcam } from './killcam.ts'
import type { Joints, Killcam, Leaving, Moment, Showing } from './killcam.ts'

const BUDGET = 5
const SHUT = 0.3
const ALLOWED = REDEPLOY + 2 * STEP
const AGAIN = 0.25
const TICKS = 60

export interface Film {
  readonly live: World
  readonly world: World
  readonly own: number
  readonly first: boolean
  readonly back: boolean
  readonly events: SimEvent[]
  readonly risen: readonly number[]
  readonly showing: Showing
}

export interface Replay {
  readonly on: boolean
  readonly credit: Credit | null
  hear(events: readonly SimEvent[], mirror: Mirror, look: LookId): boolean
  order(c: Controls, w: World): Controls
  hurried(w: World): boolean
  step(dt: number, joints: Joints): Film | null
  drop(): void
}

function leavingOf({ player: p }: World): Leaving {
  const standing = mix(1.64, 1.08, ease(p.crouch))
  const sunk = (t: number): number => mix(standing, 0.3, ease(t / 0.8))
  const fall = (sunk(LEAVES + STEP) - sunk(LEAVES - STEP)) / (2 * STEP)
  const pos: Vec3 = up(p.pos, sunk(LEAVES))
  return { pos, drift: [0, fall, 0], ahead: heading(p.yaw) }
}

const mineToSee = (w: World, kill: Kill): boolean =>
  kill.victim === w.player.id && kill.by !== w.player.id && !w.over && w.actors.some((a) => a.id === kill.by && a.human)

export function createReplay(ground: Ground, clock: () => number = () => performance.now()): Replay {
  let live: World | null = null
  let kill: Kill | null = null
  let coming: ReturnType<typeof prepareKillcam> | null = null
  let cam: Killcam | null = null
  let gone = -1
  let struck = false
  let wanted = false
  let askedAt = -1

  function start(mirror: Mirror, fell: Kill, look: LookId): void {
    const reel = mirror.tape.cut()
    if (!reel) return
    const w = mirror.world
    const looks = new Map(w.actors.map((a) => [a === w.player ? reel.me : a.side, a === w.player ? look : a.look]))
    live = w
    kill = fell
    coming = prepareKillcam({
      ground,
      reel,
      kill: fell,
      shown: mirror.shown + LEAVES * TICKS,
      leaving: leavingOf(w),
      since: LEAVES,
      look: (id) => looks.get(id) ?? null,
    })
  }

  function make(due: boolean): void {
    const until = clock() + BUDGET
    while (coming && (due || clock() < until)) {
      const next = coming.next()
      if (!next.done) continue
      cam = next.value
      coming = null
      if (!cam) drop()
    }
  }

  function drop(): void {
    live = kill = coming = cam = null
    gone = askedAt = -1
    struck = wanted = false
  }

  return {
    get on() {
      return gone >= 0
    },
    get credit() {
      return kill && live && !live.over
        ? { kill, seen: gone, struck, asked: wanted, wait: REDEPLOY - live.player.deadFor }
        : null
    },
    hear(events, mirror, look) {
      const w = mirror.world
      const ends = events.some((e) => e.type === 'round' || (e.type === 'spawn' && e.id === w.player.id))
      const was = gone >= 0
      if (ends) drop()
      for (const e of events)
        if (e.type === 'kill' && !kill && !ends && mineToSee(w, e.kill)) start(mirror, e.kill, look)
      return ends && was
    },
    order(c, w) {
      if (!kill || w.over) return c
      const { deadFor } = w.player
      wanted ||= c.jump
      const jump = wanted && deadFor > ALLOWED && (askedAt < 0 || deadFor > askedAt + AGAIN)
      if (jump) askedAt = deadFor
      return { ...c, fire: false, jump }
    },
    hurried: (w) => wanted && !w.over && w.player.deadFor > REDEPLOY - SHUT,
    step(dt, joints) {
      if (!live) return null
      const due = live.player.deadFor >= LEAVES
      if (coming) make(due)
      if (!cam || !due) return null
      const first = gone < 0
      const moment: Moment = cam.step(dt, joints)
      gone = first ? dt : gone + dt
      struck = moment.showing.struck
      wanted ||= LEAVES + gone >= cam.moments.end
      const back = cam.world.scale < 0
      return { live, world: cam.world, own: cam.own, first, back, ...moment }
    },
    drop,
  }
}

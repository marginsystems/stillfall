import { Quaternion, Vector3 } from 'three'
import type { LookId } from '../../sim/cast.ts'
import { smooth } from './ease.ts'
import { reachFoot } from './feet.ts'
import { clipOf, copyPose, makePose, mixPose, sample } from './motion.ts'
import type { Clip, Motion, Pose } from './motion.ts'
import { fitHips, makeRig, setWorld, solve } from './rig.ts'
import type { Rig } from './rig.ts'
import { LEGS } from './skeleton.ts'

type Act = 'enter' | 'greet' | 'idle' | 'more'

interface Place {
  at: Vector3
  turn: Quaternion
}

export interface Acting {
  readonly act: Act
  readonly rig: Rig
  readonly pose: Pose
  step(real: number): void
}

const ACTS: readonly Act[] = ['enter', 'greet', 'idle', 'more']
const PATIENCE = 6.5
const OVER = { enter: 0.5, greet: 0.85, idle: 0.85, more: 0.85 } as const
const LIFT = 0.055
const FAR = 0.16
const at = new Vector3()
const turn = new Quaternion()

export function follow(act: Act, t: number, length: number, waits: number, has: (act: Act) => boolean): Act {
  if (act === 'idle') {
    const gesture = waits % 2 || !has('more') ? 'greet' : 'more'
    return t > PATIENCE && has(gesture) ? gesture : act
  }
  if (length - t >= OVER[act]) return act
  return act === 'enter' && has('greet') ? 'greet' : 'idle'
}

export function createActing(motion: Motion, look: LookId, rest: Vector3[]): Acting {
  const clips = new Map<Act, Clip>([['idle', clipOf(motion, 'surveyor.idle')]])
  for (const act of ACTS) {
    const clip = motion.clips.get(`${look}.${act}`)
    if (clip) clips.set(act, clip)
  }
  const clip = (): Clip => clips.get(act) ?? clipOf(motion, 'surveyor.idle')
  const rig = makeRig(rest, motion.rest)
  const ahead = makeRig(rest, motion.rest)
  const [pose, from, mixed, next, aim] = [makePose(), makePose(), makePose(), makePose(), makePose()]
  const stood: Place[] = LEGS.map(() => ({ at: new Vector3(), turn: new Quaternion() }))
  let act: Act = clips.has('enter') ? 'enter' : 'idle'
  let t = 0
  let waits = 0
  let over = 1
  let share = 1

  function change(to: Act): void {
    over = OVER[act]
    if (act === 'idle') waits++
    act = to
    t = share = 0
    copyPose(from, mixed)
    LEGS.forEach(({ end }, k) => {
      stood[k].at.copy(rig.wp[end])
      stood[k].turn.copy(rig.wq[end])
    })
  }

  function tread(): void {
    fitHips(copyPose(aim, next), ahead, motion.rest)
    solve(ahead, aim)
    LEGS.forEach(({ end }, k) => {
      const w = smooth(k / 2, (k + 1) / 2, share)
      const [was, will] = [stood[k], ahead.wp[end]]
      const far = Math.hypot(will.x - was.at.x, will.z - was.at.z)
      at.lerpVectors(was.at, will, w)
      at.y += Math.sin(Math.PI * w) * LIFT * Math.min(1, far / FAR)
      turn.slerpQuaternions(was.turn, ahead.wq[end], w)
      reachFoot(rig, pose, k, at)
      setWorld(rig, pose, end, turn)
      solve(rig, pose, end + 1, end + 2)
    })
  }

  return {
    get act() {
      return act
    },
    rig,
    pose,
    step(real) {
      t += real
      const to = follow(act, t, clip().duration, waits, (a) => clips.has(a))
      if (to !== act) change(to)
      share = Math.min(1, share + real / over)
      sample(motion, clip(), t / clip().duration, next)
      mixPose(copyPose(mixed, from), next, smooth(0, 1, share), false)
      fitHips(copyPose(pose, mixed), rig, motion.rest)
      solve(rig, pose)
      if (share < 1) tread()
    },
  }
}

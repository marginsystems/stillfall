import { calm } from './dom.ts'
import { CRISP, springAt, springTime } from './spring.ts'
import type { Motion, Spring } from './spring.ts'

const CHANNELS = ['fade', 'x', 'y', 'size', 'turn'] as const
type Channel = (typeof CHANNELS)[number]
export type Pose = Record<Channel, number>

interface Push {
  spring?: Spring
  delay?: number
  done?: () => void
}

export interface Mover {
  readonly pose: Pose
  to(goal: Partial<Pose>, push?: Push): void
  set(pose: Partial<Pose>): void
}

const REST: Pose = { fade: 1, x: 0, y: 0, size: 1, turn: 0 }
const NEAR: Pose = { fade: 0.004, x: 0.1, y: 0.1, size: 0.0008, turn: 0.05 }
const QUICK: Spring = { stiffness: 700, damping: 53 }

const frameOf = (p: Pose): Keyframe => ({
  opacity: Math.min(1, Math.max(0, p.fade)),
  transform: `translate3d(${p.x.toFixed(3)}px, ${p.y.toFixed(3)}px, 0) rotate(${p.turn.toFixed(3)}deg) scale(${p.size.toFixed(5)})`,
})

const each = (read: (c: Channel) => number): Pose => ({
  fade: read('fade'),
  x: read('x'),
  y: read('y'),
  size: read('size'),
  turn: read('turn'),
})

export function createMover(el: HTMLElement, start: Partial<Pose> = {}, pseudo?: string): Mover {
  let from: Record<Channel, Motion>
  let goal: Pose = { ...REST, ...start }
  let spring = CRISP
  let began = 0
  let play: Animation | null = null

  const rest = (p: Pose): void => {
    const at = (c: Channel): Motion => ({ at: p[c], speed: 0 })
    from = { fade: at('fade'), x: at('x'), y: at('y'), size: at('size'), turn: at('turn') }
  }
  const motion = (c: Channel): Motion => {
    if (!play) return { at: goal[c], speed: 0 }
    const t = (performance.now() - began) / 1000
    return t <= 0 ? { at: from[c].at, speed: 0 } : springAt(spring, from[c], goal[c], t)
  }
  const write = (p: Pose): void => {
    if (pseudo) return
    const f = frameOf(p)
    el.style.opacity = p.fade === 1 ? '' : String(f.opacity)
    el.style.transform = p.x || p.y || p.turn || p.size !== 1 ? String(f.transform) : ''
  }
  const stop = (): void => {
    const old = play
    play = null
    if (!old) return
    old.onfinish = null
    old.cancel()
  }

  rest(goal)
  write(goal)
  return {
    get pose() {
      return each((c) => motion(c).at)
    },
    set(pose) {
      stop()
      goal = { ...goal, ...pose }
      rest(goal)
      write(goal)
    },
    to(next, { spring: wanted = CRISP, delay = 0, done } = {}) {
      const now = { fade: motion('fade'), x: motion('x'), y: motion('y'), size: motion('size'), turn: motion('turn') }
      const quiet = calm()
      spring = quiet ? QUICK : wanted
      goal = { ...goal, ...next }
      if (quiet) for (const c of CHANNELS) if (c !== 'fade') now[c] = { at: goal[c], speed: 0 }
      const old = play
      from = now
      const length = Math.max(...CHANNELS.map((c) => springTime(spring, from[c], goal[c], NEAR[c])))
      const steps = Math.ceil(length * 60)
      const frames = Array.from({ length: steps + 1 }, (_, i) =>
        frameOf(i === steps ? goal : each((c) => springAt(spring, from[c], goal[c], (length * i) / steps).at)),
      )
      const wait = quiet ? 0 : delay
      began = performance.now() + wait
      const run = el.animate(frames, {
        duration: length * 1000,
        delay: wait,
        fill: 'both',
        ...(pseudo ? { pseudoElement: pseudo } : {}),
      })
      play = run
      if (old) {
        old.onfinish = null
        old.cancel()
      }
      write(goal)
      run.onfinish = () => {
        if (play !== run) return
        stop()
        rest(goal)
        done?.()
      }
    },
  }
}

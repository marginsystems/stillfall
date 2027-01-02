import { calm, find } from './dom.ts'
import { createMover } from './mover.ts'
import { CRISP, SOFT, springAt, springTime } from './spring.ts'
import type { Motion, Spring } from './spring.ts'

const MINUTES = 42
export const MINUTE_SWEEP = MINUTES * 6
const HOUR_SWEEP = MINUTES * 0.5

const TURN: Spring = { stiffness: 40, damping: 12 }
const STOP: Spring = { stiffness: 110, damping: 16 }
const DRIFT = 7
const WATCHED = 14
const SWING = 132
const BEAT = 0.42

interface Run {
  spring: Spring
  from: Motion
  goal: number
  drift: number
  began: number
}

export interface Dial {
  turn(share: number, next: number): void
  stop(): void
  fail(): void
  open(): void
}

function at(r: Run, t: number): Motion {
  const s = springAt(r.spring, r.from, r.goal, Math.max(0, t))
  const e = Math.exp(-Math.max(0, t) / DRIFT)
  return { at: s.at + r.drift * (1 - e), speed: s.speed + (r.drift / DRIFT) * e }
}

export const shareOf = (degrees: number): number => {
  const turned = (((degrees + MINUTE_SWEEP) % 360) + 360) % 360
  return turned > MINUTE_SWEEP + 30 ? 0 : Math.min(1, turned / MINUTE_SWEEP)
}

const angleOf = (e: Element): number => {
  const m = new DOMMatrixReadOnly(getComputedStyle(e).transform)
  return (Math.atan2(m.b, m.a) * 180) / Math.PI
}

export function createDial(): Dial {
  const load = find('load', HTMLElement)
  const clock = find('clock', HTMLElement)
  const wheel = find('balance', HTMLElement)
  const inner = find('inner', HTMLElement)
  const minutes = [...load.querySelectorAll<HTMLElement>('.minute')]
  const hours = [...load.querySelectorAll<HTMLElement>('.hour')]
  const words = createMover(find('status', HTMLElement))
  const glass = createMover(inner)
  const first = shareOf(angleOf(minutes[0]))
  let run: Run = {
    spring: TURN,
    from: { at: first, speed: 0 },
    goal: first,
    drift: 0,
    began: performance.now(),
  }
  let plays: Animation[] = []
  let opened = false
  let failed = false

  const go = (next: Omit<Run, 'from' | 'began'>, seconds: number): void => {
    const now = performance.now()
    const from = at(run, (now - run.began) / 1000)
    run = { ...next, goal: Math.max(next.goal, from.at), from, began: now }
    const busy = Math.min(seconds, 1.6)
    const times = [
      ...Array.from({ length: 33 }, (_, i) => (busy * i) / 32),
      ...(seconds > busy ? Array.from({ length: 12 }, (_, i) => busy + ((seconds - busy) * (i + 1)) / 12) : []),
    ]
    const sweep = (degrees: number): Keyframe[] =>
      times.map((t) => ({
        offset: t / seconds,
        transform: `rotate(${((at(run, t).at - 1) * degrees).toFixed(3)}deg)`,
      }))
    const long = sweep(MINUTE_SWEEP)
    const short = sweep(HOUR_SWEEP)
    const old = plays
    const timing: KeyframeAnimationOptions = { duration: seconds * 1000, fill: 'both' }
    plays = [...minutes.map((e) => e.animate(long, timing)), ...hours.map((e) => e.animate(short, timing))]
    for (const a of old) a.cancel()
  }

  const settle = (): void => {
    const live = wheel.getAnimations()[0]
    const angle = angleOf(wheel)
    const turn = live?.effect?.getComputedTiming().currentIteration ?? 0
    const w = Math.PI / BEAT
    const speed = (turn % 2 ? -1 : 1) * w * Math.sqrt(Math.max(0, SWING * SWING - angle * angle))
    const s: Spring = { stiffness: w * w, damping: w * 0.62 }
    const from = { at: angle, speed }
    const length = springTime(s, from, 0, 0.3)
    wheel.style.animation = 'none'
    wheel.animate(
      Array.from({ length: 61 }, (_, i) => ({
        transform: `rotate(${springAt(s, from, 0, (length * i) / 60).at.toFixed(2)}deg)`,
      })),
      { duration: length * 1000, fill: 'both' },
    )
  }

  return {
    turn(share, next) {
      if (failed) return
      clock.setAttribute('aria-valuenow', String(Math.round(share * 100)))
      if (Math.abs(share - run.goal) < 0.004) return
      go({ spring: TURN, goal: share, drift: (next - share) * 0.6 }, WATCHED)
    },
    stop() {
      clock.setAttribute('aria-valuenow', '100')
      go({ spring: STOP, goal: 1, drift: 0 }, 1.6)
      if (!calm()) settle()
    },
    fail() {
      failed = true
      go({ spring: STOP, goal: run.goal, drift: 0 }, 1.6)
      if (!calm()) settle()
    },
    open() {
      if (opened) return
      opened = true
      load.inert = true
      words.to({ fade: 0, y: 10 }, { spring: CRISP })
      const end = (): void => load.remove()
      if (calm()) {
        createMover(load).to({ fade: 0 }, { done: end })
        return
      }
      glass.to({ fade: 0, size: 1.05 }, { spring: SOFT })
      const box = clock.getBoundingClientRect()
      const x = box.left + box.width / 2
      const y = box.top + box.height / 2
      const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
      const reach = Math.log((far / (box.width * 0.4)) * 1.08)
      const from = { at: 0, speed: 0 }
      const spring: Spring = { stiffness: 30, damping: 9.6 }
      const seconds = 1.15
      load.style.transformOrigin = `${x}px ${y}px`
      const grow = load.animate(
        Array.from({ length: 49 }, (_, i) => ({
          transform: `scale(${Math.exp(springAt(spring, from, reach * 1.12, (seconds * i) / 48).at).toFixed(4)})`,
        })),
        { duration: seconds * 1000, delay: 130, fill: 'both' },
      )
      grow.onfinish = end
    },
  }
}

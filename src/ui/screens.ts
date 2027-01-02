import { find } from './dom.ts'
import { createMover } from './mover.ts'
import type { Mover } from './mover.ts'
import { CRISP, LIVELY, SOFT } from './spring.ts'

type ScreenName = 'title' | 'pause' | 'over' | 'controls' | 'ranking'

interface Sheet {
  root: HTMLElement
  panel: HTMLElement
  shade: Mover
  parts: Mover[]
  on: boolean
}

interface Screens {
  show(name: ScreenName | null, delay?: number): void
  behind<T>(name: ScreenName, work: () => T): T
}

const AWAY = { fade: 0, x: -26 }
const HERE = { fade: 1, x: 0 }
const HANDOVER_MS = 90

export function createScreens(): Screens {
  const names: ScreenName[] = ['title', 'pause', 'over', 'controls', 'ranking']
  const sheets = new Map<ScreenName, Sheet>()
  for (const name of names) {
    const root = find(name, HTMLElement)
    const [shade, panel] = [...root.children]
    if (!(shade instanceof HTMLElement) || !(panel instanceof HTMLElement)) throw Error(`#${name} is incomplete`)
    const parts = [...panel.children].filter((e) => e instanceof HTMLElement)
    sheets.set(name, {
      root,
      panel,
      shade: createMover(shade, { fade: 0 }),
      parts: parts.map((p) => createMover(p, AWAY)),
      on: false,
    })
  }

  const enter = (s: Sheet, delay: number): void => {
    s.on = true
    s.root.hidden = false
    s.root.inert = false
    s.shade.to({ fade: 1 }, { spring: SOFT, delay })
    s.parts.forEach((p, i) => p.to(HERE, { spring: SOFT, delay: delay + 40 + i * 42 }))
    s.panel.focus({ preventScroll: true })
  }
  const leave = (s: Sheet): void => {
    s.on = false
    s.root.inert = true
    s.parts.forEach((p, i) => p.to(AWAY, { spring: CRISP, delay: i * 10 }))
    s.shade.to(
      { fade: 0 },
      {
        spring: SOFT,
        done: () => {
          if (!s.on) s.root.hidden = true
        },
      },
    )
  }
  return {
    show(name, delay = 0) {
      const leaving = [...sheets].filter(([key, s]) => key !== name && s.on)
      for (const [, s] of leaving) leave(s)
      const next = name && sheets.get(name)
      if (next && !next.on) enter(next, Math.max(delay, leaving.length ? HANDOVER_MS : 0))
    },
    behind(name, work) {
      const root = sheets.get(name)?.root
      if (!root?.hidden) return work()
      root.hidden = false
      const out = work()
      root.hidden = true
      return out
    },
  }
}

export function springy(button: HTMLElement, lift = 1.018): void {
  const m = createMover(button)
  let over = false
  const rest = (): void => m.to({ size: over ? lift : 1 }, { spring: LIVELY })
  button.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch') return
    over = true
    rest()
  })
  button.addEventListener('pointerleave', () => {
    over = false
    rest()
  })
  button.addEventListener('pointerdown', () => m.to({ size: 0.975 }, { spring: LIVELY }))
  button.addEventListener('pointerup', rest)
}

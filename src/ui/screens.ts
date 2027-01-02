import { find } from './dom.ts'
import { createMover } from './mover.ts'
import type { Mover } from './mover.ts'
import { CRISP, LIVELY, SOFT } from './spring.ts'

export type ScreenName = 'title' | 'muster' | 'pause' | 'over' | Sheet

interface Twin {
  part: HTMLElement
  mover: Mover
}

export type Sheet = 'settings' | 'notes' | 'ranking'

interface Page {
  root: HTMLElement
  panel: HTMLElement
  shade: Mover
  parts: Mover[]
  twin: Twin | null
  on: boolean
}

interface Screens {
  show(name: ScreenName | null, delay?: number): void
  behind<T>(name: ScreenName, work: () => T): T
}

const AWAY = { fade: 0, x: -26 }
const HERE = { fade: 1, x: 0, y: 0 }
const HANDOVER_MS = 90

export function createScreens(): Screens {
  const names: ScreenName[] = ['title', 'muster', 'pause', 'over', 'settings', 'notes', 'ranking']
  const sheets = new Map<ScreenName, Page>()
  for (const name of names) {
    const root = find(name, HTMLElement)
    const [shade, panel, ...beside] = [...root.children]
    if (!(shade instanceof HTMLElement) || !(panel instanceof HTMLElement)) throw Error(`#${name} is incomplete`)
    const parts = [...panel.children, ...beside].filter((e) => e instanceof HTMLElement)
    const movers = parts.map((p) => createMover(p, AWAY))
    const same = parts.findIndex((p) => 'twin' in p.dataset)
    sheets.set(name, {
      root,
      panel,
      shade: createMover(shade, { fade: 0 }),
      parts: movers,
      twin: same < 0 ? null : { part: parts[same], mover: movers[same] },
      on: false,
    })
  }

  const handOver = (from: Page, to: Page, old: Twin, twin: Twin): void => {
    const was = old.part.getBoundingClientRect()
    const now = twin.part.getBoundingClientRect()
    const { x, y } = twin.mover.pose
    twin.mover.set({ fade: old.mover.pose.fade, x: was.left - now.left + x, y: was.top - now.top + y })
    twin.mover.to(HERE, { spring: SOFT })
    old.mover.set(AWAY)
    to.shade.set({ fade: from.shade.pose.fade })
    to.shade.to({ fade: 1 }, { spring: SOFT })
    from.shade.set({ fade: 0 })
  }
  const enter = (s: Page, delay: number): void => {
    s.on = true
    s.root.hidden = false
    s.root.inert = false
    s.shade.to({ fade: 1 }, { spring: SOFT, delay })
    s.parts.forEach((p, i) => p.to(HERE, { spring: SOFT, delay: delay + 40 + i * 42 }))
    s.panel.focus({ preventScroll: true })
  }
  const leave = (s: Page, handed: boolean): void => {
    const hide = (): void => {
      if (!s.on) s.root.hidden = true
    }
    const last = s.parts.length - 1
    s.on = false
    s.root.inert = true
    s.parts.forEach((p, i) =>
      p.to(AWAY, { spring: CRISP, delay: i * 10, done: handed && i === last ? hide : undefined }),
    )
    if (!handed) s.shade.to({ fade: 0 }, { spring: SOFT, done: hide })
  }
  return {
    show(name, delay = 0) {
      const leaving = [...sheets].filter(([key, s]) => key !== name && s.on).map(([, s]) => s)
      const next = name && sheets.get(name)
      const entering = next && !next.on ? next : null
      const old = leaving.find((s) => s.twin)
      if (entering) enter(entering, Math.max(delay, leaving.length ? HANDOVER_MS : 0))
      const handed = !!(entering?.twin && old?.twin)
      if (entering?.twin && old?.twin) handOver(old, entering, old.twin, entering.twin)
      for (const s of leaving) leave(s, handed && s === old)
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

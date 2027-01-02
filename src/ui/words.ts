import { el } from './dom.ts'
import { createMover } from './mover.ts'
import type { Mover } from './mover.ts'
import { CRISP, SOFT } from './spring.ts'

const UNSEEN = 0.002
const RISE = 9
const AFTER_MS = 130

interface Line {
  show(): void
  leave(): void
}

export function painted(host: HTMLElement, line: HTMLElement, seen = false): Line {
  const hide = (hidden: boolean): void => line.setAttribute('aria-hidden', String(hidden))
  line.classList.add('painted')
  hide(!seen)
  const mover: Mover = createMover(line, seen ? {} : { fade: UNSEEN })
  host.append(line)
  return {
    show() {
      hide(false)
      mover.set({ fade: UNSEEN, y: RISE })
      mover.to({ fade: 1, y: 0 }, { spring: SOFT, delay: AFTER_MS })
    },
    leave() {
      hide(true)
      mover.to({ fade: UNSEEN, y: -RISE }, { spring: CRISP })
    },
  }
}

export function createWords(host: HTMLElement, texts: readonly string[]): (next: string, last?: boolean) => void {
  const first = host.textContent ?? ''
  const lines = new Map<string, Line>()
  const add = (text: string, seen = false): Line => {
    const line = painted(host, el('span', '', text), seen)
    lines.set(text, line)
    return line
  }
  host.replaceChildren()
  let now = first
  let over = false
  add(first, true)
  for (const text of texts) if (!lines.has(text)) add(text)
  return (next, last = false) => {
    if (over) return
    over = last
    if (next === now) return
    lines.get(now)?.leave()
    now = next
    ;(lines.get(next) ?? add(next)).show()
  }
}

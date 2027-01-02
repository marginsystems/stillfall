import { el } from './dom.ts'
import { createMover } from './mover.ts'
import { CRISP } from './spring.ts'

const LIFT = 9

export function createLabel(host: HTMLElement, text = host.textContent ?? ''): (next: string) => void {
  const now = el('span', 'now', text)
  host.replaceChildren(now)
  host.classList.add('swap')
  const coming = createMover(now)
  const leaving = createMover(host, { fade: 0 }, '::after')
  return (next) => {
    if (now.textContent === next) return
    const { fade, y } = coming.pose
    host.dataset.was = now.textContent ?? ''
    now.textContent = next
    leaving.set({ fade, y })
    leaving.to({ fade: 0, y: -LIFT }, { spring: CRISP })
    coming.set({ fade: 0, y: LIFT })
    coming.to({ fade: 1, y: 0 }, { spring: CRISP })
  }
}

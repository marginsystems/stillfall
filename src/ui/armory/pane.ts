import { createMover } from '../mover.ts'
import type { Mover } from '../mover.ts'
import { CRISP, SOFT } from '../spring.ts'

interface Pane {
  show(content: HTMLElement): void
}

const AWAY = 14

export function createPane(host: HTMLElement): Pane {
  host.classList.add('pane')
  let now: { sheet: HTMLElement; mover: Mover } | null = null
  return {
    show(content) {
      const old = now
      const sheet = document.createElement('div')
      sheet.append(content)
      const mover = createMover(sheet, old ? { fade: 0, x: AWAY } : {})
      host.append(sheet)
      now = { sheet, mover }
      if (!old) return
      old.sheet.inert = true
      old.sheet.classList.add('going')
      old.mover.to({ fade: 0, x: -AWAY }, { spring: CRISP, done: () => old.sheet.remove() })
      mover.to({ fade: 1, x: 0 }, { spring: SOFT, delay: 40 })
    },
  }
}

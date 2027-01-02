import { el } from '../dom.ts'
import { createMover } from '../mover.ts'
import { CRISP, LIVELY } from '../spring.ts'

interface Item<T extends string> {
  id: T
  label: string
  aside?: string
  says?: string
  locked?: boolean
}

export interface Picker<T extends string> {
  readonly root: HTMLElement
  mark(id: T | null): void
  aside(id: T, text: string): void
}

interface Plan<T extends string> {
  name: string
  cls: string
  items: readonly Item<T>[]
  value: T | null
  pick(id: T): void
}

const WAYS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
const LOCK = '<svg viewBox="0 0 10 12" aria-hidden="true"><path d="M2.5 5V3.5a2.5 2.5 0 0 1 5 0V5M1 5h8v6H1z"/></svg>'

export function createPicker<T extends string>(plan: Plan<T>): Picker<T> {
  const { items } = plan
  const root = el('div', `picker ${plan.cls}`)
  root.setAttribute('role', 'radiogroup')
  root.setAttribute('aria-label', plan.name)
  const plate = el('span', 'plate')
  const slide = createMover(plate, { fade: 0 })
  let value = plan.value
  let placed = false

  const rows = items.map((item) => {
    const button = el('button', item.locked ? 'option locked' : 'option')
    button.type = 'button'
    button.dataset.id = item.id
    button.setAttribute('role', 'radio')
    button.setAttribute('aria-label', [item.label, item.aside, item.says].filter(Boolean).join(', '))
    const aside = el('span', 'aside')
    if (item.locked) aside.innerHTML = LOCK
    const words = el('span', '', item.aside)
    aside.append(words)
    button.append(el('span', 'name', item.label), aside)
    return { item, button, words }
  })
  root.append(plate, ...rows.map((r) => r.button))

  const place = (jump: boolean): void => {
    const row = rows.find((r) => r.item.id === value)?.button
    if (!row) {
      slide.to({ fade: 0 }, { spring: CRISP })
      return
    }
    plate.style.width = `${row.offsetWidth}px`
    plate.style.height = `${row.offsetHeight}px`
    const at = { x: row.offsetLeft, y: row.offsetTop }
    if (jump || !placed) slide.set(at)
    if (jump) slide.set({ fade: 1 })
    else slide.to({ ...at, fade: 1 }, { spring: LIVELY })
    placed = row.offsetWidth > 0
  }
  const show = (jump = false): void => {
    rows.forEach(({ item, button }, i) => {
      const on = item.id === value
      button.setAttribute('aria-checked', String(on))
      button.tabIndex = on || (value === null && i === 0) ? 0 : -1
    })
    place(jump)
  }
  rows.forEach(({ item, button }, i) => {
    button.addEventListener('click', () => plan.pick(item.id))
    button.addEventListener('keydown', (e) => {
      const way = WAYS[e.key]
      if (!way) return
      e.preventDefault()
      if (rows.length < 2) return
      const next = rows[(i + way + rows.length) % rows.length]
      next.button.focus()
      plan.pick(next.item.id)
    })
  })
  const observer = new ResizeObserver(() => {
    if (root.isConnected) place(true)
    else observer.disconnect()
  })
  observer.observe(root)
  show(true)
  return {
    root,
    mark(id) {
      if (id === value) return
      value = id
      show()
    },
    aside(id, text) {
      const row = rows.find((r) => r.item.id === id)
      if (!row || row.words.textContent === text) return
      row.words.textContent = text
      row.button.setAttribute('aria-label', [row.item.label, text].join(', '))
    },
  }
}

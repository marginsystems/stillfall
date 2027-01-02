import { el } from './dom.ts'
import { createMover } from './mover.ts'
import { CRISP, LIVELY } from './spring.ts'

interface Field<T> {
  value: T
}

interface Range {
  min: number
  max: number
  step: number
  value: number
  text(v: number): string
  change(v: number): void
}

const WAYS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

const clampTo = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

export function createSlider(host: HTMLElement, range: Range): Field<number> {
  const { min, max, step } = range
  const track = el('span', 'track')
  const fill = el('span', 'fill')
  const knob = el('span', 'knob')
  const number = el('output')
  track.append(fill)
  const rail = el('span', 'rail')
  rail.append(track, knob)
  host.replaceChildren(rail, number)
  host.tabIndex = 0
  host.setAttribute('role', 'slider')
  host.setAttribute('aria-valuemin', String(min))
  host.setAttribute('aria-valuemax', String(max))
  const bar = createMover(fill)
  const grip = createMover(knob)
  let value = range.value
  let sent = value
  let held = false

  const snap = (v: number): number => Number(clampTo(Math.round(v / step) * step, min, max).toFixed(3))
  const place = (jump: boolean): void => {
    const room = rail.clientWidth - knob.offsetWidth
    const x = ((value - min) / (max - min)) * room
    const back = x + knob.offsetWidth / 2 - rail.clientWidth
    if (jump || room <= 0) {
      grip.set({ x })
      bar.set({ x: back })
    } else {
      grip.to({ x }, { spring: CRISP })
      bar.to({ x: back }, { spring: CRISP })
    }
  }
  const show = (jump = false): void => {
    number.textContent = range.text(value)
    host.setAttribute('aria-valuenow', String(value))
    host.setAttribute('aria-valuetext', range.text(value))
    place(jump)
  }
  const set = (v: number): void => {
    const next = snap(v)
    if (next === value) return
    value = next
    show()
  }
  const send = (): void => {
    if (sent === value) return
    sent = value
    range.change(value)
  }
  const pull = (e: PointerEvent): void => {
    const box = rail.getBoundingClientRect()
    const half = knob.offsetWidth / 2
    set(min + ((e.clientX - box.left - half) / (box.width - half * 2)) * (max - min))
  }
  rail.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    held = true
    rail.setPointerCapture(e.pointerId)
    grip.to({ size: 1.14 }, { spring: LIVELY })
    pull(e)
  })
  rail.addEventListener('pointermove', (e) => {
    if (held) pull(e)
  })
  const drop = (): void => {
    if (!held) return
    held = false
    grip.to({ size: 1 }, { spring: LIVELY })
    send()
  }
  rail.addEventListener('pointerup', drop)
  rail.addEventListener('pointercancel', drop)
  host.addEventListener('keydown', (e) => {
    const big = (max - min) / 5
    const moves: Readonly<Record<string, number>> = {
      ArrowRight: value + step,
      ArrowUp: value + step,
      ArrowLeft: value - step,
      ArrowDown: value - step,
      PageUp: value + big,
      PageDown: value - big,
      Home: min,
      End: max,
    }
    const next = moves[e.key]
    if (next === undefined) return
    e.preventDefault()
    e.stopPropagation()
    set(next)
    send()
  })
  new ResizeObserver(() => place(true)).observe(rail)
  show(true)
  return {
    get value() {
      return value
    },
    set value(v) {
      value = sent = snap(v)
      show()
    },
  }
}

export function createSwitch(host: HTMLButtonElement, start: boolean, change: (on: boolean) => void): Field<boolean> {
  const lit = el('span', 'lit')
  const knob = el('span', 'knob')
  host.type = 'button'
  host.replaceChildren(lit, knob)
  host.setAttribute('role', 'switch')
  const grip = createMover(knob, { x: start ? 18 : 0 })
  const glow = createMover(lit, { fade: start ? 1 : 0 })
  let on = start
  const show = (): void => {
    host.setAttribute('aria-checked', String(on))
    grip.to({ x: on ? 18 : 0 }, { spring: LIVELY })
    glow.to({ fade: on ? 1 : 0 }, { spring: CRISP })
  }
  host.setAttribute('aria-checked', String(on))
  host.addEventListener('click', () => {
    on = !on
    show()
    change(on)
  })
  return {
    get value() {
      return on
    },
    set value(v) {
      if (v === on) return
      on = v
      show()
    },
  }
}

interface Choice<T extends string> {
  id: T
  label: string
  says: string
}

export function createSegments<T extends string>(
  host: HTMLElement,
  choices: readonly Choice<T>[],
  start: T,
  change: (v: T) => void,
): Field<T> {
  const thumb = el('span', 'thumb')
  const slide = createMover(thumb)
  const buttons = choices.map((c) => {
    const b = el('button', '', c.label)
    b.type = 'button'
    b.setAttribute('role', 'radio')
    b.setAttribute('aria-label', `${c.label}: ${c.says}`)
    return b
  })
  host.setAttribute('role', 'radiogroup')
  host.style.setProperty('--parts', String(choices.length))
  host.replaceChildren(thumb, ...buttons)
  let value = start
  const place = (jump: boolean): void => {
    const i = choices.findIndex((c) => c.id === value)
    const x = buttons[i].offsetLeft - buttons[0].offsetLeft
    if (jump) slide.set({ x })
    else slide.to({ x }, { spring: CRISP })
  }
  const show = (jump = false): void => {
    buttons.forEach((b, i) => {
      const on = choices[i].id === value
      b.setAttribute('aria-checked', String(on))
      b.tabIndex = on ? 0 : -1
    })
    place(jump)
  }
  const pick = (i: number): void => {
    const c = choices[(i + choices.length) % choices.length]
    if (c.id === value) return
    value = c.id
    show()
    change(value)
  }
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => pick(i))
    b.addEventListener('keydown', (e) => {
      const way = WAYS[e.key]
      if (!way) return
      e.preventDefault()
      e.stopPropagation()
      pick(i + way)
      buttons[(i + way + choices.length) % choices.length].focus()
    })
  })
  new ResizeObserver(() => place(true)).observe(host)
  show(true)
  return {
    get value() {
      return value
    },
    set value(v) {
      if (v === value) return
      value = v
      show()
    },
  }
}

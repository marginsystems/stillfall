import { ACTIONS, aimMode, bindable, defaultBinds, keyName, rebind } from '../binds.ts'
import type { Action, AimMode, Binds } from '../binds.ts'
import { keyTable } from '../ui/caps.ts'
import { el, find } from '../ui/dom.ts'
import { createSegments, createSwitch } from '../ui/fields.ts'
import { createLabel } from '../ui/label.ts'

interface Prefs {
  binds: Binds
  aim: AimMode
  wheel: boolean
}

interface KeyMenu {
  readonly open: boolean
  refresh(): void
}

interface Slot {
  a: Action
  slot: number
  label: string
  button: HTMLButtonElement
  write: (text: string) => void
}

const HINT = 'Click a slot, then press a key or a mouse button. Backspace clears it, Esc cancels.'
const AIMING = [
  { id: 'keys', label: 'Mixed', says: 'A key switches aiming on and off, a mouse button aims while held.' },
  { id: 'toggle', label: 'Toggle', says: 'Press once to aim and again to lower the weapon.' },
  { id: 'hold', label: 'Hold', says: 'Aim for as long as the button is held.' },
] as const

export function createKeyMenu(prefs: Prefs, changed: () => void, show: (on: boolean) => void): KeyMenu {
  const grid = find('binds', HTMLElement)
  const list = find('keys', HTMLElement)
  const note = createLabel(find('bindnote', HTMLElement), HINT)
  const says = (id: AimMode): string => AIMING.find((m) => m.id === id)?.says ?? ''
  const aimNote = createLabel(find('aimnote', HTMLElement), says(prefs.aim))
  const slots: Slot[] = []
  let open = false
  let waiting: Slot | null = null

  const draw = (): void => {
    for (const s of slots) {
      const code = prefs.binds[s.a][s.slot] ?? ''
      const on = s === waiting
      s.write(on ? 'Press…' : keyName(code))
      s.button.classList.toggle('wait', on)
      s.button.classList.toggle('empty', !on && !code)
      s.button.setAttribute('aria-label', `${s.label}, slot ${s.slot + 1}: ${code ? keyName(code) : 'empty'}`)
    }
  }
  const wait = (s: Slot | null): void => {
    waiting = s
    draw()
  }

  grid.replaceChildren(
    ...ACTIONS.map(([a, label]) => {
      const row = el('div', 'bind')
      row.append(el('span', '', label))
      prefs.binds[a].forEach((code, slot) => {
        const button = el('button', 'slot')
        button.type = 'button'
        button.dataset.bind = `${a}${slot}`
        const s: Slot = { a, slot, label, button, write: createLabel(button, keyName(code)) }
        button.onclick = () => wait(s)
        slots.push(s)
        row.append(button)
      })
      return row
    }),
  )

  const mode = createSegments(find('aimmode', HTMLElement), AIMING, prefs.aim, (v) => {
    prefs.aim = aimMode(v)
    commit()
  })
  const wheel = createSwitch(find('wheel', HTMLButtonElement), prefs.wheel, (on) => {
    prefs.wheel = on
    commit()
  })

  function commit(): void {
    wait(null)
    mode.value = prefs.aim
    wheel.value = prefs.wheel
    aimNote(says(prefs.aim))
    keyTable(list, prefs.binds)
    changed()
  }

  const cancel = (): void => {
    note(HINT)
    wait(null)
  }

  const assign = (code: string): void => {
    if (!waiting) return
    if (code && !bindable(code)) {
      note(`${keyName(code)} is taken. Esc and P pause, M mutes. Pick another key.`)
      return
    }
    note(HINT)
    prefs.binds = rebind(prefs.binds, waiting.a, waiting.slot, code)
    commit()
  }

  const turn = (on: boolean): void => {
    open = on
    cancel()
    show(on)
  }

  addEventListener(
    'keydown',
    (e) => {
      if (!open) return
      if (waiting) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (e.repeat) return
        if (e.code === 'Escape') cancel()
        else assign(e.code === 'Backspace' || e.code === 'Delete' ? '' : e.code)
      } else if (e.code === 'Escape') {
        e.preventDefault()
        turn(false)
      }
    },
    true,
  )
  addEventListener(
    'keyup',
    (e) => {
      if (open && e.code === 'Space' && e.target instanceof HTMLButtonElement && e.target.matches('.slot'))
        e.preventDefault()
    },
    true,
  )
  addEventListener(
    'mousedown',
    (e) => {
      if (!open || !waiting) return
      if (e.button === 0 && !(e.target instanceof Node && grid.contains(e.target))) {
        cancel()
        return
      }
      e.preventDefault()
      e.stopImmediatePropagation()
      assign(`Mouse${e.button}`)
      const eat = (c: Event): void => {
        c.preventDefault()
        c.stopImmediatePropagation()
      }
      addEventListener('click', eat, { capture: true, once: true })
      addEventListener('mouseup', () => setTimeout(() => removeEventListener('click', eat, true), 0), {
        capture: true,
        once: true,
      })
    },
    true,
  )

  find('bindreset', HTMLButtonElement).onclick = () => {
    prefs.binds = defaultBinds()
    prefs.aim = 'keys'
    prefs.wheel = true
    note(HINT)
    commit()
  }
  find('binddone', HTMLButtonElement).onclick = () => turn(false)
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-controls]')) b.onclick = () => turn(true)
  draw()
  keyTable(list, prefs.binds)
  return {
    get open() {
      return open
    },
    refresh() {
      draw()
      keyTable(list, prefs.binds)
    },
  }
}

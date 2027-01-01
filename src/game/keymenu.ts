import { ACTIONS, aimMode, bindable, defaultBinds, firstKey, keyName, keysFor, rebind } from '../binds.ts'
import type { Action, AimMode, Binds } from '../binds.ts'

interface Prefs {
  binds: Binds
  aim: AimMode
  wheel: boolean
}

interface KeyMenu {
  readonly open: boolean
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function find<T extends Element>(id: string, type: new () => T): T {
  const e = document.getElementById(id)
  if (!(e instanceof type)) throw Error(`The page has no #${id}`)
  return e
}

export function createKeyMenu(prefs: Prefs, changed: () => void): KeyMenu {
  const sheet = find('controls', HTMLElement)
  const grid = find('binds', HTMLElement)
  const list = find('keys', HTMLElement)
  const mode = find('aimmode', HTMLSelectElement)
  const wheel = find('wheel', HTMLInputElement)
  const note = find('bindnote', HTMLElement)
  const HINT = 'Click a slot, then press a key or click again with a mouse button. Backspace clears, Esc cancels.'
  let open = false
  let waiting: { a: Action; slot: number } | null = null

  const summary = (): void => {
    const b = prefs.binds
    const rows: [string, string][] = [
      [(['forward', 'left', 'back', 'right'] as const).map((a) => firstKey(b, a)).join(' '), 'Move'],
      [firstKey(b, 'fire'), 'Fire'],
      [keysFor(b, 'aim'), 'Aim'],
      [firstKey(b, 'slow'), 'Stop time'],
      [firstKey(b, 'sprint'), 'Sprint / hold breath'],
      [(['slot1', 'slot2', 'slot3', 'slot4', 'slot5'] as const).map((a) => firstKey(b, a)).join(' '), 'Switch weapon'],
      [firstKey(b, 'reload'), 'Reload'],
      [firstKey(b, 'crouch'), 'Crouch'],
      [firstKey(b, 'jump'), 'Jump / skip'],
      [firstKey(b, 'board'), 'Scoreboard'],
    ]
    list.replaceChildren(
      ...rows.map(([k, v]) => {
        const d = el('div')
        d.append(el('dt', '', k), el('dd', '', v))
        return d
      }),
    )
  }

  const draw = (): void => {
    grid.replaceChildren(
      ...ACTIONS.map(([a, label]) => {
        const row = el('div', 'bind')
        row.append(el('span', '', label))
        prefs.binds[a].forEach((code, slot) => {
          const on = waiting?.a === a && waiting.slot === slot
          const btn = el('button', on ? 'slot wait' : 'slot', on ? 'Press…' : keyName(code))
          btn.dataset.bind = `${a}${slot}`
          btn.setAttribute('aria-label', `${label}, slot ${slot + 1}: ${code ? keyName(code) : 'empty'}`)
          btn.onclick = () => {
            waiting = { a, slot }
            btn.blur()
            draw()
          }
          row.append(btn)
        })
        return row
      }),
    )
    mode.value = prefs.aim
    wheel.checked = prefs.wheel
    summary()
  }

  const commit = (): void => {
    waiting = null
    draw()
    changed()
  }

  const assign = (code: string): void => {
    if (!waiting) return
    if (code && !bindable(code)) {
      note.textContent = `${keyName(code)} is reserved. Esc and P pause, M mutes. Pick another key.`
      return
    }
    note.textContent = HINT
    prefs.binds = rebind(prefs.binds, waiting.a, waiting.slot, code)
    commit()
  }

  const show = (on: boolean): void => {
    open = on
    waiting = null
    note.textContent = HINT
    sheet.hidden = !on
    document.body.classList.toggle('binding', on)
    if (on) draw()
  }

  addEventListener(
    'keydown',
    (e) => {
      if (!open) return
      if (waiting) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (e.repeat) return
        if (e.code === 'Escape') {
          waiting = null
          note.textContent = HINT
          draw()
        } else assign(e.code === 'Backspace' || e.code === 'Delete' ? '' : e.code)
      } else if (e.code === 'Escape') {
        e.preventDefault()
        show(false)
      }
    },
    true,
  )
  addEventListener(
    'mousedown',
    (e) => {
      if (!open || !waiting) return
      if (e.button === 0 && !(e.target instanceof Node && grid.contains(e.target))) {
        waiting = null
        note.textContent = HINT
        draw()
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

  mode.onchange = () => {
    prefs.aim = aimMode(mode.value)
    commit()
  }
  wheel.onchange = () => {
    prefs.wheel = wheel.checked
    commit()
  }
  find('bindreset', HTMLButtonElement).onclick = () => {
    prefs.binds = defaultBinds()
    prefs.aim = 'keys'
    prefs.wheel = true
    commit()
  }
  find('binddone', HTMLButtonElement).onclick = () => show(false)
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-controls]'))
    b.onclick = () => {
      b.blur()
      show(true)
    }
  summary()
  return {
    get open() {
      return open
    },
  }
}

import { firstKey, keyName, keysFor } from '../binds.ts'
import type { Action, Binds } from '../binds.ts'
import { el } from './dom.ts'

interface Row {
  keys: string[]
  says: string
  what: string
  time?: boolean
}

const SVG = 'http://www.w3.org/2000/svg'
const BUTTONS: Readonly<Record<string, string>> = {
  Mouse0: 'M8 1.2C4.6 1.2 2 3.8 2 7.2v1.3h5.5V1.2z',
  Mouse1: 'M6.6 3.4h2.8v4.4H6.6z',
  Mouse2: 'M8 1.2c3.4 0 6 2.6 6 6v1.3H8.5V1.2z',
}

function mouse(code: string): SVGSVGElement {
  const s = document.createElementNS(SVG, 'svg')
  s.setAttribute('viewBox', '0 0 16 22')
  s.setAttribute('class', 'mouse')
  s.setAttribute('aria-hidden', 'true')
  const body = document.createElementNS(SVG, 'path')
  body.setAttribute('d', 'M8 1a6 6 0 0 1 6 6v8A6 6 0 0 1 2 15V7a6 6 0 0 1 6-6zM2 8.8h12M8 1.2v7.4')
  body.setAttribute('class', 'line')
  const lit = document.createElementNS(SVG, 'path')
  lit.setAttribute('d', BUTTONS[code])
  lit.setAttribute('class', 'lit')
  s.append(lit, body)
  return s
}

export function keyCap(code: string, time: boolean): HTMLElement {
  const k = el('kbd', time ? 'key time' : 'key')
  k.setAttribute('aria-hidden', 'true')
  if (code in BUTTONS) {
    k.classList.add('button')
    k.append(mouse(code))
  } else k.textContent = code ? keyName(code) : 'Unbound'
  return k
}

function rows(b: Binds): Row[] {
  const row = (what: string, ...actions: Action[]): Row => ({
    what,
    keys: actions.map((a) => b[a].find(Boolean) ?? ''),
    says: actions.map((a) => firstKey(b, a)).join(' '),
  })
  const aim = b.aim.filter(Boolean)
  return [
    row('Move', 'forward', 'left', 'back', 'right'),
    { ...row('Time bubble around you', 'slow'), time: true },
    { ...row('Full Stop, 5 kills online', 'stop'), time: true },
    row('Fire', 'fire'),
    { what: 'Aim', keys: aim.length ? aim : [''], says: keysFor(b, 'aim') },
    row('Weapons', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6'),
    row('Knife strike', 'melee'),
    row('Reload', 'reload'),
    row('Sprint, hold breath', 'sprint'),
    row('Jump, skip', 'jump'),
    row('Crouch', 'crouch'),
    row('Scores', 'board'),
  ]
}

export function keyTable(list: HTMLElement, b: Binds): void {
  list.replaceChildren(
    ...rows(b).map((r) => {
      const d = el('div')
      const dt = el('dt')
      dt.append(el('span', 'sr', r.says), ...r.keys.map((k) => keyCap(k, r.time === true)))
      d.append(dt, el('dd', '', r.what))
      return d
    }),
  )
}

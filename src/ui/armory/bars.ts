import { Spring } from '../../view/arms/spring.ts'
import { el } from '../dom.ts'
import { statShare, statText } from './stats.ts'
import type { Stat, StatId } from './stats.ts'

interface Bars {
  readonly root: HTMLElement
  show(stats: readonly Stat[], plain: readonly Stat[], jump: boolean): void
  step(dt: number): void
}

interface Row {
  id: StatId
  row: HTMLElement
  fill: HTMLElement
  number: HTMLElement
  change: HTMLElement
  more: boolean
  value: Spring
  plain: Spring
  goal: number
  usual: number
}

const HZ = 2.1
const FAINT = 3

export function createBars(stats: readonly Stat[]): Bars {
  const root = el('dl', 'bars')
  root.setAttribute('aria-label', 'Numbers')
  const rows: Row[] = stats.map(({ id, label, more }) => {
    const row = el('div', 'bar')
    const number = el('b')
    const change = el('span', 'change')
    const head = el('dd')
    head.append(change, number)
    const track = el('div', 'track')
    const fill = el('span', 'fill')
    track.append(fill)
    row.append(el('dt', '', label), head, track)
    root.append(row)
    const value = new Spring(HZ, 1)
    const plain = new Spring(HZ, 1)
    return { id, row, fill, number, change, more, value, plain, goal: 0, usual: 0 }
  })
  const paint = (r: Row): void => {
    r.fill.style.transform = `translateX(${((statShare(r.id, r.value.x) - 1) * 100).toFixed(2)}%)`
    const text = statText(r.id, r.value.x)
    if (r.number.textContent !== text) r.number.textContent = text
    const share = (r.value.x / r.plain.x - 1) * 100
    const whole = Math.round(share)
    if (whole !== 0) {
      const change = `${whole > 0 ? '+' : '\u2212'}${Math.abs(whole)}%`
      if (r.change.textContent !== change) r.change.textContent = change
      r.change.classList.toggle('worse', whole > 0 !== r.more)
    }
    r.change.style.opacity = Math.min(1, Math.max(0, (Math.abs(share) - 0.5) / FAINT)).toFixed(3)
  }
  return {
    root,
    show(next, plain, jump) {
      next.forEach((s, i) => {
        const r = rows[i]
        r.goal = s.value
        r.usual = plain[i].value
        if (!jump) return
        r.value.rest(r.goal)
        r.plain.rest(r.usual)
        paint(r)
      })
    },
    step(dt) {
      for (const r of rows) {
        if (Math.abs(r.value.x - r.goal) < 1e-5 && Math.abs(r.plain.x - r.usual) < 1e-5) continue
        r.value.step(dt, r.goal)
        r.plain.step(dt, r.usual)
        if (Math.abs(r.value.x - r.goal) < r.goal * 1e-4) r.value.rest(r.goal)
        if (Math.abs(r.plain.x - r.usual) < r.usual * 1e-4) r.plain.rest(r.usual)
        paint(r)
      }
    },
  }
}

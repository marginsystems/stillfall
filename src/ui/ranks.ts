import type { Ranked, Ranking } from '../net/messages.ts'
import { levelOf } from '../sim/ladder.ts'
import { el, find } from './dom.ts'
import { createLabel } from './label.ts'
import { createMover } from './mover.ts'
import { SOFT } from './spring.ts'

const SHOWN = 20
const COLUMN = 10
const PATIENCE_MS = 4000

interface Ranks {
  readonly open: boolean
  show(asked: boolean): void
  fill(ranking: Ranking, guest: boolean): void
  close(): void
}

const number = (n: number): string => Math.floor(n).toLocaleString('en-US')

function rowOf(r: Ranked, own: boolean): HTMLElement {
  const row = el('li', own ? 'rank own' : 'rank')
  row.append(
    el('span', 'place', String(r.place)),
    el('span', 'who', r.name),
    el('span', 'grade', `Level ${levelOf(r.points)}`),
    el('span', 'sum-of', number(r.points)),
  )
  return row
}

export function createRanks(toggle: (on: boolean) => void): Ranks {
  const list = find('ranks', HTMLElement)
  const own = find('ownrank', HTMLElement)
  const say = createLabel(find('ranknote', HTMLElement))
  const done = find('rankdone', HTMLButtonElement)
  const back = createMover(done)
  const settle = (change: () => void): void => {
    const before = done.offsetTop
    change()
    back.set({ y: before - done.offsetTop })
    back.to({ y: 0 }, { spring: SOFT })
  }
  let open = false
  let patience = 0
  const close = (): void => {
    if (!open) return
    open = false
    clearTimeout(patience)
    toggle(false)
  }
  done.onclick = close
  return {
    get open() {
      return open
    },
    show(asked) {
      open = true
      list.replaceChildren()
      own.replaceChildren()
      say(asked ? 'Asking the live match' : 'The ranking comes from the live match, which is out of reach right now.')
      clearTimeout(patience)
      if (asked) patience = window.setTimeout(() => say('No answer yet. Try again in a minute.'), PATIENCE_MS)
      toggle(true)
    },
    fill({ list: ranked, mine, of }, guest) {
      if (!open) return
      clearTimeout(patience)
      const isOwn = (r: Ranked): boolean => mine?.place === r.place
      const rows = ranked.slice(0, SHOWN).map((r) => rowOf(r, isOwn(r)))
      const last = mine && mine.place > SHOWN ? [rowOf(mine, true)] : []
      settle(() => {
        list.style.setProperty('--rows', String(Math.min(COLUMN, Math.max(1, rows.length))))
        list.replaceChildren(...rows)
        own.replaceChildren(...last)
      })
      say(
        ranked.length === 0
          ? 'Nobody has points yet. The first kill in the live match makes you number one.'
          : `Points of all rounds in the live match, ${number(of)} ${of === 1 ? 'player' : 'players'}.${guest ? ' With a free account your own name stands here.' : ''}`,
      )
      ;[...rows, ...last].forEach((row, i) => {
        const mover = createMover(row, { fade: 0, x: -14 })
        mover.to({ fade: 1, x: 0 }, { spring: SOFT, delay: 40 + i * 18 })
      })
    },
    close,
  }
}

import { ago, isNews, NOTES } from '../game/notes.ts'
import type { Note } from '../game/notes.ts'
import { el, find } from './dom.ts'
import { createMover } from './mover.ts'
import { CRISP, SOFT } from './spring.ts'

interface Seen {
  note: string
}

interface NoteBoard {
  tell(): void
  hush(): void
  date(): void
}

const AGAIN_MS = 30_000
const MOST = 3
const AWAY = { fade: 0, y: 14 }

function entryOf(note: Note): { row: HTMLElement; when: HTMLElement } {
  const row = el('li', 'patch')
  const when = el('span', 'ago')
  const lines = el('ul')
  lines.append(...note.lines.map((line) => el('li', '', line)))
  row.append(el('span', 'tag', note.version), el('h3', '', note.title), when, lines)
  return { row, when }
}

export function createNotes(seen: Seen, returning: boolean, save: () => void): NoteBoard {
  const [latest] = NOTES
  const entries = NOTES.map((note) => ({ note, ...entryOf(note) }))
  const stamps = [...document.querySelectorAll<HTMLElement>('[data-ago]')]
  const card = find('whatsnew', HTMLElement)
  const mover = createMover(card, AWAY)
  let shown = false
  const date = (): void => {
    const now = Date.now()
    for (const { note, when } of entries) when.textContent = ago(note.at, now)
    for (const stamp of stamps) stamp.textContent = ago(latest.at, now)
  }
  const hush = (): void => {
    if (!shown) return
    shown = false
    card.inert = true
    mover.to(AWAY, {
      spring: CRISP,
      done: () => {
        card.hidden = !shown
      },
    })
  }
  find('notelist', HTMLElement).replaceChildren(...entries.map((e) => e.row))
  find('newhead', HTMLElement).textContent = `New in ${latest.version}`
  find('newlines', HTMLElement).replaceChildren(...latest.lines.slice(0, MOST).map((line) => el('li', '', line)))
  find('newclose', HTMLButtonElement).onclick = hush
  date()
  setInterval(date, AGAIN_MS)
  return {
    tell() {
      const news = isNews(seen.note, returning)
      if (seen.note !== latest.version) {
        seen.note = latest.version
        save()
      }
      if (!news) return
      shown = true
      card.hidden = card.inert = false
      mover.to({ fade: 1, y: 0 }, { spring: SOFT, delay: 700 })
    },
    hush,
    date,
  }
}

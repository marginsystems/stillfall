import { ranking } from '../../sim/arena.ts'
import { mapName } from '../../sim/maps.ts'
import { personOf } from '../../sim/person.ts'
import type { Actor, World } from '../../sim/types.ts'
import { Board, letters } from './flaps.ts'
import type { Deck, Pen } from './flaps.ts'
import { nextRound, shortName, verdict } from './race.ts'

const CELL = { w: 17, h: 26, size: 19 } as const
const PITCH = 17.8
const LINE = 31
const GAP = 44

interface Entry {
  name: Board
  kills: Board
  deaths: Board
  place: Board
  lit: number
  ping: Board
}

interface Inks {
  friend: string
  foe: string
  mine: string
  plain: string
}

interface Column {
  title: string
  ink: keyof Inks
  list: Actor[]
}

interface Form {
  rows: number
  cells: number
  columns: number
  places: boolean
  read(w: World): Column[]
  head(w: World): [string, string]
  ink(a: Actor, column: Column): keyof Inks
}

export type Write = (
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign,
  spacing: number,
) => void

export const TEAMS: Form = {
  rows: 9,
  cells: 9,
  columns: 2,
  places: false,
  read(w) {
    const team = (t: number): Actor[] => w.actors.filter((a) => a.team === t).sort((a, b) => b.kills - a.kills)
    return [
      { title: 'SURVEY', ink: 'friend', list: team(0) },
      { title: 'CUSTODIANS', ink: 'foe', list: team(1) },
    ]
  },
  head: () => ['', 'ALL CLOCKS STOPPED AT 7:42'],
  ink: (_a, column) => column.ink,
}

export const FREE: Form = {
  rows: 12,
  cells: 15,
  columns: 1,
  places: true,
  read: (w) => [{ title: 'EVERYBODY FOR THEMSELVES', ink: 'plain', list: ranking(w) }],
  head: (w) =>
    w.over
      ? [verdict(w), `${mapName(!w.level.blackbriar).toUpperCase()}  ·  ${nextRound(w)}  ·  L FOR RANKS`]
      : ['', `${mapName(!!w.level.blackbriar).toUpperCase()}  ·  FIRST TO ${w.rules.goal}`],
  ink: (a) => (a.human ? 'friend' : 'plain'),
}

export class Standings {
  private readonly form: Form
  private readonly entries: Entry[][]
  private readonly ink: Inks
  private readonly decks: Record<keyof Inks, Deck>
  private readonly wide: number
  private shown = false
  private alpha = 0
  private now = 0
  private high = 0

  constructor(ink: Inks, form: Form) {
    this.ink = ink
    this.form = form
    const entry = (): Entry => ({
      name: new Board(form.cells),
      kills: new Board(2),
      deaths: new Board(2),
      place: new Board(2),
      ping: new Board(3),
      lit: 1,
    })
    this.entries = Array.from({ length: form.columns }, () => Array.from({ length: form.rows }, entry))
    this.wide =
      (form.places ? PITCH * 2 + 14 : 0) + form.cells * PITCH + 18 + PITCH * 4 + 12 + (form.places ? 16 + PITCH * 3 : 0)
    const deck = (colour: string): Deck => letters(CELL.w, CELL.h, CELL.size, colour)
    this.decks = { friend: deck(ink.friend), foe: deck(ink.foe), mine: deck(ink.mine), plain: deck(ink.plain) }
  }

  fit(scale: number): void {
    for (const d of Object.values(this.decks)) d.fit(scale)
  }

  reset(): void {
    this.shown = false
    this.alpha = 0
  }

  step(w: World, dt: number, open: boolean): void {
    this.now += dt
    this.alpha += ((open ? 1 : 0) - this.alpha) * (1 - Math.exp(-dt * (open ? 24 : 13)))
    const fresh = open && !this.shown
    this.shown = open
    if (this.alpha < 0.01) return
    const columns = this.form.read(w)
    const rows = Math.min(this.form.rows, Math.max(...columns.map((c) => c.list.length)))
    this.high = fresh || !this.high ? rows : this.high + (rows - this.high) * (1 - Math.exp(-dt * 14))
    this.entries.forEach((entries, t) => {
      const list = open ? columns[t].list : []
      entries.forEach((row, i) => {
        const a = list.at(i)
        const wait = fresh ? i * 0.03 + t * 0.05 : 0
        const two = (n: number): string => String(Math.min(99, n)).padStart(2)
        row.place.set(a ? two(i + 1) : '', this.now, 2, wait)
        row.name.set(a ? shortName(a.name).slice(0, this.form.cells) : '', this.now, 3, wait)
        row.kills.set(a ? two(a.kills) : '', this.now, 2, wait + 0.1)
        row.deaths.set(a ? two(a.deaths) : '', this.now, 2, wait + 0.14)
        const ease = 1 - Math.exp(-dt * 10)
        const out = a && a.human && personOf(w, a).away
        row.lit += ((a && !a.alive ? (out ? 0.3 : 0.55) : 1) - row.lit) * ease
        const ping = (a?.human && personOf(w, a).ping) || 0
        row.ping.set(ping ? String(Math.min(999, ping)).padStart(3) : '', this.now, 3, wait + 0.18)
      })
    })
  }

  draw(g: Pen, w: World, cx: number, cy: number, write: Write): void {
    if (this.alpha < 0.01) return
    const { form } = this
    const columns = form.read(w)
    const [title, note] = form.head(w)
    const top0 = title ? 34 : 0
    const wide = this.wide * form.columns + GAP * (form.columns - 1) + 48
    const high = 84 + top0 + this.high * LINE
    const top = cy - high / 2 + (1 - this.alpha) * 10
    g.globalAlpha = this.alpha
    g.fillStyle = 'rgba(9,10,12,0.84)'
    g.fillRect(cx - wide / 2, top, wide, high)
    if (title) write(title, cx, top + 36, 24, this.ink.mine, 'center', 3)
    write(note, cx, top + top0 + 24, 12, this.ink.mine, 'center', 4)
    this.entries.forEach((entries, t) => {
      const column = columns[t]
      const x0 = cx - (wide - 48) / 2 + t * (this.wide + GAP)
      const x = x0 + (form.places ? PITCH * 2 + 14 : 0)
      const kills = x + form.cells * PITCH + 18
      const deaths = kills + PITCH * 2 + 12
      const ping = deaths + PITCH * 2 + 16
      const head = top + top0 + 56
      write(column.title, x0, head, form.places ? 12 : 15, this.ink[column.ink], 'left', form.places ? 2 : 3)
      write('K', kills + PITCH - 1, head, 12, this.ink.plain, 'center', 0)
      write('D', deaths + PITCH - 1, head, 12, this.ink.plain, 'center', 0)
      if (form.places) write('PING', ping + PITCH * 1.5 - 1, head, 12, this.ink.plain, 'center', 0)
      entries.slice(0, Math.ceil(this.high - 0.02)).forEach((row, i) => {
        const y = head + 10 + i * LINE
        const a = column.list.at(i)
        const mine = a === w.player
        g.globalAlpha = this.alpha * row.lit * Math.min(1, this.high - i)
        const deck = this.decks[mine ? 'mine' : a ? form.ink(a, column) : column.ink]
        row.name.draw(g, deck, x, y, this.now, PITCH)
        const ink = mine ? this.decks.mine : this.decks.plain
        row.kills.draw(g, ink, kills, y, this.now, PITCH)
        row.deaths.draw(g, ink, deaths, y, this.now, PITCH)
        if (!form.places) return
        row.place.draw(g, ink, x0, y, this.now, PITCH)
        row.ping.draw(g, ink, ping, y, this.now, PITCH)
      })
    })
    g.globalAlpha = 1
  }
}

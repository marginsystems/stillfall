import type { Actor, World } from '../../sim/types.ts'
import { Board, letters } from './flaps.ts'
import type { Deck, Pen } from './flaps.ts'

const ROWS = 9
const NAME = 9
const CELL = { w: 17, h: 26, size: 19 } as const
const PITCH = 17.8
const LINE = 31
const COLUMN = NAME * PITCH + 18 + PITCH * 4 + 12
const GAP = 44

interface Entry {
  name: Board
  kills: Board
  deaths: Board
  lit: number
}

interface Inks {
  friend: string
  foe: string
  mine: string
  plain: string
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

const entry = (): Entry => ({ name: new Board(NAME), kills: new Board(2), deaths: new Board(2), lit: 1 })

export class Standings {
  private readonly teams = [0, 1].map(() => Array.from({ length: ROWS }, entry))
  private readonly ink: Inks
  private readonly decks: Record<keyof Inks, Deck>
  private shown = false
  private alpha = 0
  private now = 0

  constructor(ink: Inks) {
    this.ink = ink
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

  private ranked(w: World, team: number): Actor[] {
    return w.actors
      .filter((a) => a.team === team)
      .sort((a, b) => b.kills - a.kills)
      .slice(0, ROWS)
  }

  step(w: World, dt: number, open: boolean): void {
    this.now += dt
    this.alpha += ((open ? 1 : 0) - this.alpha) * (1 - Math.exp(-dt * (open ? 24 : 13)))
    const fresh = open && !this.shown
    this.shown = open
    if (this.alpha < 0.01) return
    this.teams.forEach((rows, t) => {
      const list = open ? this.ranked(w, t) : []
      rows.forEach((row, i) => {
        const a = list.at(i)
        const wait = fresh ? i * 0.03 + t * 0.05 : 0
        const two = (n: number): string => String(Math.min(99, n)).padStart(2)
        row.name.set(a ? a.name.replace(/^The /, '').toUpperCase().slice(0, NAME) : '', this.now, 3, wait)
        row.kills.set(a ? two(a.kills) : '', this.now, 2, wait + 0.1)
        row.deaths.set(a ? two(a.deaths) : '', this.now, 2, wait + 0.14)
        row.lit += ((a && !a.alive ? 0.45 : 1) - row.lit) * (1 - Math.exp(-dt * 10))
      })
    })
  }

  draw(g: Pen, w: World, cx: number, cy: number, write: Write): void {
    if (this.alpha < 0.01) return
    const size = Math.max(this.ranked(w, 0).length, this.ranked(w, 1).length)
    const wide = COLUMN * 2 + GAP + 48
    const high = 84 + size * LINE
    const top = cy - high / 2 + (1 - this.alpha) * 10
    g.globalAlpha = this.alpha
    g.fillStyle = 'rgba(9,10,12,0.84)'
    g.fillRect(cx - wide / 2, top, wide, high)
    write('ALL CLOCKS STOPPED AT 7:42', cx, top + 24, 12, this.ink.mine, 'center', 4)
    this.teams.forEach((rows, t) => {
      const x = cx + (t ? GAP / 2 : -GAP / 2 - COLUMN)
      const kills = x + NAME * PITCH + 18
      const deaths = kills + PITCH * 2 + 12
      write(t ? 'CUSTODIANS' : 'SURVEY', x, top + 56, 15, t ? this.ink.foe : this.ink.friend, 'left', 3)
      write('K', kills + PITCH - 1, top + 56, 12, this.ink.plain, 'center', 0)
      write('D', deaths + PITCH - 1, top + 56, 12, this.ink.plain, 'center', 0)
      const list = this.ranked(w, t)
      rows.slice(0, size).forEach((row, i) => {
        const y = top + 66 + i * LINE
        const mine = list.at(i)?.human ?? false
        g.globalAlpha = this.alpha * row.lit
        row.name.draw(g, mine ? this.decks.mine : t ? this.decks.foe : this.decks.friend, x, y, this.now, PITCH)
        const ink = mine ? this.decks.mine : this.decks.plain
        row.kills.draw(g, ink, kills, y, this.now, PITCH)
        row.deaths.draw(g, ink, deaths, y, this.now, PITCH)
      })
    })
    g.globalAlpha = 1
  }
}

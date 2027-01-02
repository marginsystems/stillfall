import type { Cause, Kill } from '../../sim/types.ts'
import { Board, Deck, letters } from './flaps.ts'
import type { Pen } from './flaps.ts'
import { icon, skull } from './icons.ts'
import { shortName } from './race.ts'

const CELL = { w: 12, h: 20, size: 14.5 } as const
const PITCH = 12.6
const MARK = 58
const ROW = 23.5
const LIFE = 6
const MOST = 5

interface Inks {
  friend: string
  foe: string
  mine: string
  plain: string
  time: string
}

interface Row {
  kill: Kill
  mine: boolean
  t: number
  y: number
  by: Board
  victim: Board
  mark: Board
  gone: boolean
}

const codeOf = (k: Kill): string => `${k.cause}|${k.head ? 'h' : ''}${k.slowed ? 's' : ''}`

export class Feed {
  private rows: Row[] = []
  private now = 0
  private readonly names: Record<'friend' | 'foe' | 'mine', Deck>
  private readonly marks: Deck
  private readonly cells: number

  constructor(ink: Inks, cells: number) {
    this.cells = cells
    const deck = (colour: string): Deck => letters(CELL.w, CELL.h, CELL.size, colour)
    this.names = { friend: deck(ink.friend), foe: deck(ink.foe), mine: deck(ink.mine) }
    this.marks = new Deck(MARK, CELL.h, (g, key, w, h) => {
      const [cause, flags] = key.split('|')
      const head = flags.includes('h')
      g.fillStyle = flags.includes('s') ? ink.time : ink.plain
      icon(g, cause as Cause, head ? 4 : (w - 40) / 2, h / 2 - 5, head ? 34 : 40)
      if (!head) return
      g.fillStyle = g.strokeStyle = ink.mine
      skull(g, w - 11, h / 2, 4.6)
    })
  }

  fit(scale: number): void {
    for (const d of [...Object.values(this.names), this.marks]) d.fit(scale)
  }

  push(kill: Kill, mine: boolean): void {
    const { cells } = this
    const row: Row = {
      kill,
      mine,
      t: 0,
      y: Math.min(this.rows.length, MOST) * ROW,
      by: new Board(cells),
      victim: new Board(cells),
      mark: new Board(1),
      gone: false,
    }
    row.by.set(shortName(kill.byName).slice(0, cells).padStart(cells), this.now, 4)
    row.victim.set(shortName(kill.victimName).slice(0, cells), this.now, 4, 0.12)
    this.rows.push(row)
  }

  reset(): void {
    this.rows = []
  }

  step(dt: number): void {
    this.now += dt
    const live = this.rows.filter((r) => !r.gone)
    this.rows.forEach((r) => {
      r.t += dt
      if (!r.gone && (r.t > LIFE || live.indexOf(r) < live.length - MOST)) {
        r.gone = true
        r.t = LIFE
        for (const b of [r.by, r.victim]) b.set('', this.now)
      }
    })
    this.rows = this.rows.filter((r) => r.t < LIFE + 0.45)
    let place = 0
    for (const r of this.rows) {
      r.y += (place * ROW - r.y) * (1 - Math.exp(-dt * 15))
      if (!r.gone || r.t < LIFE + 0.28) place++
    }
  }

  draw(g: Pen, right: number, top: number, me: number): void {
    const half = this.cells * PITCH
    const x = right - half * 2 - MARK - 8
    for (const r of this.rows) {
      const k = r.kill
      const y = top + r.y
      const u = Math.min(1, r.t / 0.16)
      g.globalAlpha = r.gone ? Math.max(0, 1 - (r.t - LIFE - 0.18) / 0.25) : u
      const deckOf = (id: number, team: number): Deck =>
        id === me ? this.names.mine : team === 0 ? this.names.friend : this.names.foe
      r.by.draw(g, deckOf(k.by, k.byTeam), x, y, this.now, PITCH)
      const mid = x + half + 3
      this.marks.turn(g, ' ', codeOf(k), Math.min(1, (r.t - 0.06) / 0.1), mid, y)
      r.victim.draw(g, deckOf(k.victim, k.victimTeam), mid + MARK + 4, y, this.now, PITCH)
      if (!r.mine) continue
      const brass = g.createLinearGradient(0, y, 0, y + CELL.h)
      brass.addColorStop(0, '#ffe2a0')
      brass.addColorStop(0.45, '#c08a3e')
      brass.addColorStop(1, '#7d5320')
      g.fillStyle = brass
      g.fillRect(x - 5, y - 1, 2.5, CELL.h + 2)
      g.fillRect(right + 1, y - 1, 2.5, CELL.h + 2)
    }
    g.globalAlpha = 1
  }
}

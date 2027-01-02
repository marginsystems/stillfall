import { Board, letters } from './flaps.ts'
import type { Deck, Pen } from './flaps.ts'

const SLOTS = 19

export class Plate {
  private readonly decks = new Map<string, Deck>()
  private readonly board = new Board(SLOTS)
  private readonly lit: number[] = Array.from({ length: SLOTS }, () => 0)
  private text = ''
  private ink = '#f4f2ec'
  private shift = 0
  private goal = 0
  private scale = 1
  private now = 0
  readonly h: number
  private readonly w: number
  private readonly size: number

  constructor(w: number, h: number, size: number) {
    this.w = w
    this.h = h
    this.size = size
  }

  fit(scale: number): void {
    this.scale = scale
    for (const d of this.decks.values()) d.fit(scale)
  }

  get wide(): number {
    return this.text.length * (this.w + 1.4)
  }

  show(text: string, ink: string, delay = 0): void {
    const next = text.toUpperCase().slice(0, SLOTS - 1)
    const quiet = this.lit.every((a) => a < 0.02)
    this.text = next
    this.ink = ink
    const start = Math.floor((SLOTS - next.length) / 2)
    this.goal = (SLOTS - next.length) % 2 ? 0.5 : 0
    if (quiet) this.shift = this.goal
    this.board.set(' '.repeat(start) + next, this.now, 4, delay)
  }

  hide(): void {
    if (!this.text) return
    this.text = ''
    this.board.set('', this.now)
  }

  reset(): void {
    this.hide()
    this.lit.fill(0)
  }

  step(dt: number): void {
    this.now += dt
    const k = 1 - Math.exp(-dt * 20)
    this.shift += (this.goal - this.shift) * k
    for (let i = 0; i < SLOTS; i++) this.lit[i] += ((this.board.blank(i) ? 0 : 1) - this.lit[i]) * k
  }

  draw(g: Pen, x: number, y: number): void {
    if (this.lit.every((a) => a < 0.02)) return
    let deck = this.decks.get(this.ink)
    if (!deck) {
      deck = letters(this.w, this.h, this.size, this.ink)
      deck.fit(this.scale)
      this.decks.set(this.ink, deck)
    }
    const pitch = this.w + 1.4
    const before = g.globalAlpha
    const left = x - (SLOTS / 2 - this.shift) * pitch
    this.board.draw(g, deck, left, y, this.now, pitch, (i) => {
      g.globalAlpha = before * this.lit[i]
      return this.lit[i] > 0.02
    })
    g.globalAlpha = before
  }
}

import { WORDS } from '../../moment/script.ts'
import type { World } from '../../sim/types.ts'
import { damp, mix } from '../../sim/vec.ts'
import { DIM, GOLD, INK } from './brush.ts'
import type { Brush } from './brush.ts'
import { Plate } from './plate.ts'
import { nextRound, shortName, verdict } from './race.ts'

const TICK = { apart: 13, wide: 4, low: 7, high: 12 } as const

export interface Billing {
  title: string
  name: string
  words: string
  detail: string
  kills: number
  done: number
  own: boolean
  ends: boolean
}

export class Credits {
  private readonly name = new Plate(28, 40, 31)
  private bill: Billing | null = null
  private shown = 0
  private lit: number[] = []

  fit(scale: number): void {
    this.name.fit(scale)
  }

  step(bill: Billing | null, dt: number): void {
    if (bill && bill !== this.bill) {
      this.name.reset()
      this.name.show(shortName(bill.name), bill.own ? GOLD : INK, 0.35)
      this.lit = Array.from({ length: bill.kills }, () => 0)
    }
    this.bill = bill ?? this.bill
    const on = !!bill && !bill.ends
    this.shown = damp(this.shown, on ? 1 : 0, on ? 9 : 20, dt)
    this.lit = this.lit.map((v, i) => damp(v, i < (this.bill?.done ?? 0) ? 1 : 0, 16, dt))
    this.name.step(dt)
  }

  draw(brush: Brush, w: World, now: World['over'], high: number): void {
    const { g, font, text, least, middle } = brush
    const { bill } = this
    if (!bill || this.shown < 0.01) return
    const x = middle()
    const y = high - 92
    g.globalAlpha = this.shown
    font(least(13, 10), 600)
    if (now) text(`${verdict(w)}  ·  ${nextRound(w)}`, x, 96, GOLD, 'center', 3)
    text(bill.title, x, y, GOLD, 'center', 4)
    g.save()
    g.shadowColor = 'transparent'
    this.name.draw(g, x, y + 11)
    this.lit.forEach((v, i) => {
      const tall = mix(TICK.low, TICK.high, v)
      g.globalAlpha = this.shown * mix(0.35, 1, v)
      g.fillStyle = v > 0.5 ? GOLD : INK
      g.fillRect(x + (i - (bill.kills - 1) / 2) * TICK.apart - TICK.wide / 2, high - 6 - tall, TICK.wide, tall)
    })
    g.restore()
    g.globalAlpha = this.shown
    font(least(16, 11.5), 600)
    text([bill.words, bill.detail].filter(Boolean).join('  ·  '), x, y + 70, INK, 'center', 3)
    font(least(12, 9.5), 500)
    text(WORDS.skip, middle() * 2 - 44, high - 22, DIM, 'right', 2)
    g.globalAlpha = 1
  }
}

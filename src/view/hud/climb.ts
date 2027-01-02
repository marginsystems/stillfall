import { levelOf, needOf, shareOf, SOLO_MOST } from '../../sim/ladder.ts'
import { DIM, GOLD, INK } from './brush.ts'
import type { Brush } from './brush.ts'
import { Caption } from './caption.ts'

const EASE = 5
const BACK = 'rgba(10,12,14,0.45)'
const GRAVE = 300
const APART = 28
const HOLD = 0.5

interface Offer {
  key: string
  words: string
  call: string
}

export function wayOf(points: number, online: boolean): string {
  const next = levelOf(points) + 1
  if (!online && points >= SOLO_MOST) return `Level ${next} waits in the live match`
  const left = Math.ceil(needOf(next) - points)
  return `${left.toLocaleString('en-US')} ${left === 1 ? 'point' : 'points'} to level ${next}`
}

export class Climb {
  points = 0
  offer: Offer | null = null
  private down = -1
  private held = 0
  private seen = 0
  private began = 0
  private last: Offer | null = null
  private shown = 0
  private readonly way = new Caption()

  start(points: number): void {
    this.points = this.seen = this.began = points
    this.offer = this.last = null
    this.shown = this.held = 0
    this.release()
    this.way.reset()
  }

  live(): void {
    this.began = this.points
  }

  press(): void {
    this.down = 0
  }

  release(): void {
    this.down = -1
  }

  hold(passed: number): boolean {
    if (!this.offer) this.release()
    if (this.down >= 0) this.down += passed
    const part = Math.min(1, Math.max(0, this.down / HOLD))
    this.held = Math.max(part, this.held - passed * 6)
    if (part < 1) return false
    this.offer = null
    this.release()
    return true
  }

  step(dt: number): void {
    this.seen += (this.points - this.seen) * (1 - Math.exp(-dt * EASE))
    if (Math.abs(this.points - this.seen) < 0.05) this.seen = this.points
    this.last = this.offer ?? this.last
    this.shown += ((this.offer ? 1 : 0) - this.shown) * (1 - Math.exp(-dt * 9))
  }

  private bar({ g }: Brush, x: number, y: number, wide: number, thick: number): void {
    g.fillStyle = BACK
    g.fillRect(x, y, wide, thick)
    g.fillStyle = GOLD
    g.fillRect(x, y, wide * shareOf(this.seen), thick)
  }

  line(brush: Brush, x: number, y: number): void {
    this.bar(brush, x, y, 104, 3)
    brush.font(brush.least(12, 9.5), 600)
    brush.text(`LEVEL ${levelOf(this.seen)}`, x, y + 20, INK, 'left', 1.5)
  }

  grave(brush: Brush, now: number, x: number, y: number, online: boolean): void {
    const { g, text } = brush
    const grade = `LEVEL ${levelOf(this.seen)}`
    const gain = (to: number): string => `+${Math.round(to - this.began).toLocaleString('en-US')} IN THIS LIFE`
    const size = brush.least(13, 10)
    brush.font(size, 600)
    g.letterSpacing = '1.5px'
    const wide = Math.max(GRAVE, g.measureText(grade).width + g.measureText(gain(this.points)).width + APART)
    g.letterSpacing = '0px'
    this.bar(brush, x - wide / 2, y, wide, 3)
    text(grade, x - wide / 2, y + 22, INK, 'left', 1.5)
    if (this.seen - this.began >= 0.5) text(gain(this.seen), x + wide / 2, y + 22, GOLD, 'right', 1.5)
    this.way.set(wayOf(this.points, online), now)
    this.way.draw(brush, now, x, y + 46, { size, weight: 500, color: DIM, align: 'center', spacing: 0.5 })
  }

  invite(brush: Brush, x: number, y: number): void {
    const o = this.last
    if (!o || this.shown < 0.01) return
    const { g, font, text, least } = brush
    const before = g.globalAlpha
    const size = least(15, 11.5)
    g.globalAlpha = before * this.shown
    const lift = (1 - this.shown) * 8
    font(size, 600)
    text(o.words, x, y + lift, INK, 'center', 0.5)
    g.letterSpacing = '0.5px'
    const wide = g.measureText(o.call).width
    font(size * 0.85, 700)
    const key = g.measureText(o.key).width + 16
    g.letterSpacing = '0px'
    const left = x - (wide + key + 12) / 2
    const row = y + lift + size * 1.9
    g.fillStyle = GOLD
    g.beginPath()
    g.roundRect(left, row - size * 1.05, key, size * 1.45, 3)
    g.fill()
    g.save()
    g.shadowColor = 'transparent'
    g.save()
    g.clip()
    g.fillStyle = INK
    g.fillRect(left, row - size * 1.05, key * this.held, size * 1.45)
    g.restore()
    g.textAlign = 'center'
    g.fillStyle = '#17130d'
    g.fillText(o.key, left + key / 2, row - size * 0.06)
    g.restore()
    font(size, 600)
    text(o.call, left + key + 12, row, GOLD, 'left', 0.5)
    g.globalAlpha = before
  }
}

import { LENGTHS, STREAK } from '../../sim/fullstop.ts'
import type { World } from '../../sim/types.ts'
import { damp, mix } from '../../sim/vec.ts'
import { STEP } from '../../sim/world.ts'
import { DIM, FOE, GOLD, TIME } from './brush.ts'
import type { Brush } from './brush.ts'

const GAP = 11
const WIDE = 220

export const litMarks = (streak: number, full: number): number => (full ? STREAK : streak % STREAK)

export class FullStop {
  lift = 0
  private taught = false
  private readonly marks = Array.from({ length: STREAK }, () => 0)
  private ready = 0
  private beat = 0
  private run = 0
  private left = 0
  private mine = false

  reset(): void {
    this.marks.fill(0)
    this.ready = this.run = this.left = this.lift = 0
  }

  step(w: World, dt: number): void {
    const p = w.player
    const full = p.alive ? (p.full ?? 0) : 0
    const lit = p.alive ? litMarks(p.streak, full) : 0
    this.marks.forEach((v, i) => (this.marks[i] = damp(v, i < lit ? 1 : 0, 9, dt)))
    this.ready = damp(this.ready, full && !w.halt ? 1 : 0, 9, dt)
    this.beat += dt
    const runs = !!w.halt && (w.left ?? 0) > 0
    if (runs) {
      this.left = w.left ?? 0
      this.mine = w.halt?.by === p.side
    }
    this.run = damp(this.run, runs ? 1 : 0, 9, dt)
    this.lift = damp(this.lift, w.halt && p.alive && p.aim > 0.5 ? 1 : 0, 9, dt)
  }

  lesson(w: World, key: string): string | null {
    const p = w.player
    if (this.taught || !p.alive || !p.full || w.halt) return null
    this.taught = true
    return `Five kills in one life. Press ${key} to stop everybody else for ${LENGTHS[p.full] * STEP} seconds.`
  }

  own({ g, font, text, middle }: Brush, y: number, key: string): void {
    const right = middle() + 110
    this.marks.forEach((v, i) => {
      const x = right - (STREAK - 1 - i) * GAP
      const high = mix(7, 11, v)
      g.fillStyle = 'rgba(244,242,236,0.35)'
      g.fillRect(x - 2, y - 7, 2, 7)
      if (v < 0.01) return
      g.globalAlpha = v
      g.fillStyle = GOLD
      g.fillRect(x - 2.5, y - high, 3, high)
      g.globalAlpha = 1
    })
    if (this.ready < 0.01) return
    const rise = (1 - this.ready) * 6
    const line = y - 22 + rise
    g.globalAlpha = this.ready * mix(0.82, 1, 0.5 + 0.5 * Math.cos(this.beat * Math.PI))
    font(15, 600)
    text('FULL STOP READY', middle() - 110, line, GOLD, 'left', 2.5)
    font(13, 600)
    const wide = Math.max(20, g.measureText(key).width + 12)
    g.fillStyle = GOLD
    g.fillRect(right - wide, line - 14, wide, 18)
    g.save()
    g.shadowColor = 'transparent'
    g.fillStyle = '#14171a'
    g.textAlign = 'center'
    g.fillText(key, right - wide / 2, line - 0.5)
    g.restore()
    g.globalAlpha = 1
  }

  clock({ g, middle }: Brush, y: number): void {
    if (this.run < 0.01) return
    const x = middle() - WIDE / 2
    g.globalAlpha = this.run
    g.fillStyle = 'rgba(8,10,12,0.5)'
    g.fillRect(x, y, WIDE, 3)
    g.fillStyle = this.mine ? TIME : FOE
    g.fillRect(x + (WIDE / 2) * (1 - this.left), y, WIDE * this.left, 3)
    g.fillStyle = DIM
    for (let i = 0; i <= STREAK; i++) g.fillRect(x + (WIDE / STREAK) * i - 0.5, y + 6, 1, 4)
    g.globalAlpha = 1
  }
}

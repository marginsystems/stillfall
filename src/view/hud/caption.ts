import { clamp } from '../../sim/vec.ts'
import type { Brush } from './brush.ts'

const TURN = 0.2
const LIFT = 7

interface Style {
  size: number
  weight?: number
  color: string
  align: CanvasTextAlign
  spacing: number
}

export class Caption {
  private text = ''
  private was = ''
  private at = -9

  set(text: string, now: number): void {
    if (text === this.text) return
    this.was = this.text
    this.text = text
    this.at = now
  }

  reset(): void {
    this.text = this.was = ''
    this.at = -9
  }

  draw({ g, font, text }: Brush, now: number, x: number, y: number, style: Style): void {
    const u = clamp((now - this.at) / TURN, 0, 1)
    const k = u * u * (3 - 2 * u)
    const before = g.globalAlpha
    font(style.size, style.weight)
    const part = (words: string, alpha: number, lift: number): void => {
      if (!words || alpha < 0.01) return
      g.globalAlpha = before * alpha
      text(words, x, y + lift, style.color, style.align, style.spacing)
    }
    part(this.was, 1 - k, -LIFT * k)
    part(this.text, k, LIFT * (1 - k))
    g.globalAlpha = before
  }
}

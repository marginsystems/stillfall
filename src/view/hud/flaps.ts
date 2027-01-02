export type Pen = CanvasRenderingContext2D
type Face = (g: Pen, key: string, w: number, h: number) => void

const STEP = 0.05
const STAGGER = 0.016
const BLANK = ' '
const SPIN = 'ERTASIONLDCUMPHGBFYWKVX'

function paper(g: Pen, w: number, h: number): void {
  const upper = g.createLinearGradient(0, 0, 0, h / 2)
  upper.addColorStop(0, '#2b2d31')
  upper.addColorStop(1, '#1b1d20')
  const lower = g.createLinearGradient(0, h / 2, 0, h)
  lower.addColorStop(0, '#212327')
  lower.addColorStop(1, '#121315')
  const r = Math.min(2, w * 0.1)
  g.beginPath()
  g.roundRect(0.4, 0, w - 0.8, h, r)
  g.clip()
  g.fillStyle = upper
  g.fillRect(0, 0, w, h / 2)
  g.fillStyle = lower
  g.fillRect(0, h / 2, w, h / 2)
}

function crease(g: Pen, w: number, h: number): void {
  const line = Math.max(0.7, h * 0.032)
  g.fillStyle = 'rgba(0,0,0,0.85)'
  g.fillRect(0, h / 2 - line / 2, w, line)
  g.fillStyle = 'rgba(255,255,255,0.1)'
  g.fillRect(0, h / 2 + line / 2, w, line * 0.5)
  g.fillRect(0, 0, w, line * 0.6)
}

export class Deck {
  readonly w: number
  readonly h: number
  private readonly face: Face
  private readonly cards = new Map<string, HTMLCanvasElement>()
  private scale = 1

  constructor(w: number, h: number, face: Face) {
    this.w = w
    this.h = h
    this.face = face
  }

  fit(scale: number): void {
    if (Math.abs(scale - this.scale) < 1e-4) return
    this.scale = scale
    this.cards.clear()
  }

  private card(key: string): HTMLCanvasElement {
    const known = this.cards.get(key)
    if (known) return known
    const c = document.createElement('canvas')
    c.width = Math.max(2, Math.round(this.w * this.scale))
    c.height = Math.max(2, Math.round((this.h * this.scale) / 2) * 2)
    const g = c.getContext('2d')
    if (g) {
      g.scale(c.width / this.w, c.height / this.h)
      paper(g, this.w, this.h)
      if (key !== BLANK) this.face(g, key, this.w, this.h)
      crease(g, this.w, this.h)
    }
    this.cards.set(key, c)
    return c
  }

  lay(g: Pen, key: string, x: number, y: number): void {
    g.drawImage(this.card(key), x, y, this.w, this.h)
  }

  turn(g: Pen, from: string, to: string, u: number, x: number, y: number): void {
    if (u <= 0 || u >= 1 || from === to) {
      this.lay(g, u >= 1 ? to : from, x, y)
      return
    }
    const a = this.card(from)
    const b = this.card(to)
    const { w, h } = this
    const half = h / 2
    const sh = a.height / 2
    const k = Math.abs(Math.cos(u * Math.PI))
    g.drawImage(b, 0, 0, b.width, sh, x, y, w, half)
    g.drawImage(a, 0, sh, a.width, sh, x, y + half, w, half)
    g.fillStyle = `rgba(0,0,0,${0.55 * k})`
    if (u < 0.5) {
      g.fillRect(x, y, w, half)
      g.drawImage(a, 0, 0, a.width, sh, x, y + half * (1 - k), w, half * k)
      g.fillStyle = `rgba(255,255,255,${0.16 * (1 - k)})`
      g.fillRect(x, y + half * (1 - k), w, half * k)
    } else {
      g.fillRect(x, y + half, w, half * (1 - k))
      g.drawImage(b, 0, sh, b.width, sh, x, y + half, w, half * k)
      g.fillStyle = `rgba(0,0,0,${0.45 * (1 - k)})`
      g.fillRect(x, y + half, w, half * k)
    }
  }
}

export const letters = (w: number, h: number, size: number, ink: string): Deck =>
  new Deck(w, h, (g, key) => {
    g.font = `600 ${size}px Saira, "Avenir Next Condensed", "Arial Narrow", sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    g.fillStyle = ink
    const m = g.measureText('H')
    const wide = g.measureText(key).width
    g.save()
    g.translate(w / 2, h / 2 + m.actualBoundingBoxAscent / 2)
    if (wide > w * 0.84) g.scale((w * 0.84) / wide, 1)
    g.fillText(key, 0, 0)
    g.restore()
  })

interface Cell {
  from: string
  to: string
  start: number
  flips: number
}

export class Board {
  readonly length: number
  private readonly cells: Cell[]

  constructor(length: number) {
    this.length = length
    this.cells = Array.from({ length }, () => ({ from: BLANK, to: BLANK, start: -9, flips: 1 }))
  }

  set(text: string, now: number, flips = 3, delay = 0): void {
    this.cells.forEach((cell, i) => {
      const next = text[i] ?? BLANK
      if (next === cell.to) return
      cell.from = now > cell.start ? cell.to : cell.from
      cell.to = next
      cell.start = now + delay + i * STAGGER
      cell.flips = next === BLANK ? 1 : flips
    })
  }

  blank(i: number): boolean {
    return this.cells[i].to === BLANK
  }

  draw(g: Pen, deck: Deck, x: number, y: number, now: number, pitch = deck.w + 1, lit?: (i: number) => boolean): void {
    this.cells.forEach((cell, i) => {
      if (lit && !lit(i)) return
      const before = g.globalAlpha
      if (!lit && cell.to === BLANK) g.globalAlpha = before * 0.45
      const t = (now - cell.start) / STEP
      const n = Math.min(cell.flips, Math.max(0, Math.floor(t)))
      const glyph = (k: number): string =>
        k <= 0 ? cell.from : k >= cell.flips ? cell.to : SPIN[(i * 7 + k * 11 + cell.to.charCodeAt(0)) % SPIN.length]
      deck.turn(g, glyph(n), glyph(n + 1), n >= cell.flips ? 1 : t - n, x + i * pitch, y)
      if (!lit) g.globalAlpha = before
    })
  }
}

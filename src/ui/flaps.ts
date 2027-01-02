import { calm, el } from './dom.ts'
import { inAir, land, tilt, turnCell, turnsTo } from './drum.ts'
import type { Cell } from './drum.ts'

type Ink = 'cream' | 'brass'

interface Look {
  cells: number
  least: number
  ratio: number
  stride?: number
  ink?: Ink
}

interface Size {
  w: number
  h: number
  gap: number
  pad: number
}

interface Roll {
  cells: readonly Cell[]
  began: number
}

export interface Board {
  readonly roll: Roll
  show(text: string, delay?: number, more?: number): number
  take(roll: Roll): void
  blank(): void
  fit(): void
  needs(text: string): (() => void)[]
}

const FACE = 'semi-condensed 30px Archivo'
const GRAIN = 96
const MOST_FACES = 220
const INKS: Record<Ink, readonly string[]> = {
  cream: ['#fbf3e0', '#efe5cd', '#e4d9c0', '#f4ead4'],
  brass: ['#f0d295', '#dcb76f', '#c99f57', '#e2bd78'],
}
const stock = new Map<string, HTMLCanvasElement>()
let dusty: HTMLCanvasElement | null = null

const noise = (seed: number): (() => number) => {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

const seedOf = (c: string, w: number): number => c.charCodeAt(0) * 7919 + Math.round(w) * 31 + 17

function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = el('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  const g = c.getContext('2d')
  if (!g) throw Error('No 2D canvas')
  return [c, g]
}

function grain(): HTMLCanvasElement {
  const [c, g] = sheet(GRAIN, GRAIN)
  const r = noise(91)
  const d = g.createImageData(GRAIN, GRAIN)
  for (let i = 0; i < d.data.length; i += 4) {
    const v = r() > 0.5 ? 255 : 0
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v
    d.data[i + 3] = r() * 9
  }
  g.putImageData(d, 0, 0)
  return c
}

const dust = (): HTMLCanvasElement => (dusty ??= grain())

function letter(w: number, h: number, char: string, ink: Ink): HTMLCanvasElement {
  const [c, g] = sheet(w, h)
  if (char === ' ') return c
  const cap = h * 0.63
  const at = (px: number): string => `800 ${FACE.replace('30px', `${px}px`)}`
  g.font = at(100)
  const tall = g.measureText('H').actualBoundingBoxAscent
  const size = (cap / tall) * 100
  g.font = at(size)
  const m = g.measureText(char)
  const wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
  const room = w * 0.8
  const squeeze = Math.min(1, room / wide)
  const paint = g.createLinearGradient(0, h * 0.18, 0, h * 0.82)
  INKS[ink].forEach((color, i) => paint.addColorStop([0, 0.49, 0.51, 1][i], color))
  g.fillStyle = paint
  g.save()
  g.translate(w / 2, h / 2 + cap / 2)
  g.scale(squeeze, 1)
  g.fillText(char, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, 0)
  g.restore()
  const r = noise(seedOf(char, w))
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 16; i++) {
    const s = w * (0.003 + r() * 0.011)
    g.globalAlpha = 0.2 + r() * 0.4
    g.beginPath()
    g.ellipse(r() * w, h * (0.16 + r() * 0.68), s * (1 + r() * 2), s * 0.7, r() * 3, 0, 7)
    g.fill()
  }
  g.lineWidth = Math.max(0.6, w * 0.006)
  for (let i = 0; i < 5; i++) {
    const x = r() * w
    const y = h * (0.2 + r() * 0.6)
    g.globalAlpha = 0.16 + r() * 0.2
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + w * (r() - 0.5) * 0.5, y + h * (r() - 0.5) * 0.06)
    g.stroke()
  }
  return c
}

function face(w: number, h: number, char: string, ink: Ink): HTMLCanvasElement {
  const [c, g] = sheet(w, h)
  const mid = h / 2
  const slit = Math.max(1, h * 0.011)
  const round = w * 0.055
  const notch = { w: w * 0.05, h: h * 0.05 }
  const r = noise(seedOf(char, w) + 5)
  for (const top of [true, false]) {
    const y0 = top ? 0 : mid + slit / 2
    const y1 = top ? mid - slit / 2 : h
    const card = g.createLinearGradient(0, y0, 0, y1)
    if (top) {
      card.addColorStop(0, '#3a3732')
      card.addColorStop(0.55, '#2a2824')
      card.addColorStop(1, '#201e1b')
    } else {
      card.addColorStop(0, '#171614')
      card.addColorStop(0.22, '#211f1c')
      card.addColorStop(1, '#2f2c28')
    }
    g.save()
    g.beginPath()
    g.roundRect(0, y0, w, y1 - y0, top ? [round, round, 0, 0] : [0, 0, round, round])
    g.fillStyle = card
    g.fill()
    g.clip()
    const shine = g.createLinearGradient(0, 0, w, 0)
    shine.addColorStop(0, 'rgba(255,240,214,0.055)')
    shine.addColorStop(0.35, 'rgba(255,240,214,0.02)')
    shine.addColorStop(1, 'rgba(0,0,0,0.12)')
    g.fillStyle = shine
    g.fillRect(0, y0, w, y1 - y0)
    const edge = Math.max(1, h * 0.008)
    g.fillStyle = top ? 'rgba(255,242,220,0.26)' : 'rgba(255,242,220,0.1)'
    g.fillRect(0, y0, w, edge)
    g.fillStyle = 'rgba(0,0,0,0.5)'
    g.fillRect(0, y1 - edge, w, edge)
    for (let i = 0; i < 9; i++) {
      const left = r() > 0.5
      const x = left ? r() * w * 0.08 : w - r() * w * 0.08
      const y = y0 + r() * (y1 - y0)
      g.fillStyle = `rgba(214,198,168,${0.05 + r() * 0.13})`
      g.beginPath()
      g.ellipse(x, y, w * (0.004 + r() * 0.01), h * (0.004 + r() * 0.02), r(), 0, 7)
      g.fill()
    }
    g.restore()
  }
  g.drawImage(letter(w, h, char, ink), 0, 0)
  g.globalCompositeOperation = 'source-atop'
  const tile = g.createPattern(dust(), 'repeat')
  if (tile) {
    g.fillStyle = tile
    g.fillRect(0, 0, w, h)
  }
  g.globalCompositeOperation = 'destination-out'
  g.fillRect(0, mid - slit / 2, w, slit)
  for (const x of [0, w - notch.w]) g.fillRect(x, mid - notch.h / 2, notch.w, notch.h)
  return c
}

export function createBoard(host: HTMLElement, look: Look): Board {
  const canvas = el('canvas', 'flaps')
  canvas.setAttribute('aria-hidden', 'true')
  host.append(canvas)
  const screen = canvas.getContext('2d')
  if (!screen) throw Error('No 2D canvas')
  const g: CanvasRenderingContext2D = screen
  const cells: Cell[] = Array.from({ length: look.cells }, () => ({ shown: ' ', leaves: [] }))
  let size: Size = { w: 0, h: 0, gap: 0, pad: 0 }
  let house: HTMLCanvasElement | null = null
  let began = 0
  let running = false

  const { stride, ink = 'cream' } = look
  const nameOf = (char: string): string => `${char}${size.w.toFixed(1)}x${size.h.toFixed(1)}${ink}`
  const card = (char: string): HTMLCanvasElement => {
    const old = stock.get(nameOf(char))
    if (old) return old
    if (stock.size > MOST_FACES) stock.clear()
    const made = face(size.w, size.h, char, ink)
    stock.set(nameOf(char), made)
    return made
  }
  const full = stride !== undefined
  const least = (i: number): number =>
    look.least + (stride === undefined ? Math.round(i * 0.9) + ((i * 7) % 3) : i * stride)
  const lineOf = (text: string): string => text.toUpperCase().padEnd(look.cells).slice(0, look.cells)
  const left = (i: number): number => size.pad + i * (size.w + size.gap)

  function build(): HTMLCanvasElement {
    const { w, h, pad } = size
    const [c, b] = sheet(canvas.width, canvas.height)
    const round = pad * 0.55
    const body = b.createLinearGradient(0, 0, 0, c.height)
    body.addColorStop(0, '#2b2824')
    body.addColorStop(0.06, '#1b1917')
    body.addColorStop(0.9, '#131210')
    body.addColorStop(1, '#0c0b0a')
    b.fillStyle = body
    b.beginPath()
    b.roundRect(0, 0, c.width, c.height, round)
    b.fill()
    b.save()
    b.clip()
    const tile = b.createPattern(dust(), 'repeat')
    if (tile) {
      b.fillStyle = tile
      b.fillRect(0, 0, c.width, c.height)
    }
    const line = Math.max(1, pad * 0.09)
    b.fillStyle = 'rgba(255,240,214,0.2)'
    b.fillRect(0, 0, c.width, line)
    b.restore()
    for (let i = 0; i < look.cells; i++) {
      const x = left(i)
      const rim = Math.max(1, w * 0.02)
      b.fillStyle = '#050505'
      b.beginPath()
      b.roundRect(x - rim, pad - rim, w + rim * 2, h + rim * 2, w * 0.07)
      b.fill()
      b.fillStyle = 'rgba(255,240,214,0.11)'
      b.fillRect(x, pad + h + rim, w, Math.max(1, rim * 0.5))
      const axle = b.createLinearGradient(0, pad + h / 2 - h * 0.02, 0, pad + h / 2 + h * 0.02)
      axle.addColorStop(0, '#6d5a35')
      axle.addColorStop(0.35, '#d8b878')
      axle.addColorStop(1, '#3a2c14')
      b.fillStyle = axle
      const pin = w * 0.085
      for (const at of [x - rim * 0.5, x + w + rim * 0.5 - pin]) b.fillRect(at, pad + h / 2 - h * 0.018, pin, h * 0.036)
    }
    return c
  }

  function half(img: HTMLCanvasElement, x: number, top: boolean, squash: number): void {
    const { w, h, pad } = size
    const mid = h / 2
    const tall = mid * squash
    if (tall < 0.4) return
    const lean = (1 - squash) * 0.075
    const strips = squash > 0.995 ? 1 : 7
    for (let k = 0; k < strips; k++) {
      const a = k / strips
      const b = (k + 1) / strips
      const grow = 1 + lean * (a + b) * 0.5
      const wide = w * grow
      const sy = top ? mid - b * mid : mid + a * mid
      const dy = top ? pad + mid - b * tall : pad + mid + a * tall
      g.drawImage(img, 0, sy, w, mid / strips, x - (wide - w) / 2, dy, wide, tall / strips + (strips > 1 ? 0.6 : 0))
    }
  }

  function shade(x: number, top: boolean, squash: number, color: string): void {
    const { w, h, pad } = size
    const tall = (h / 2) * squash
    g.fillStyle = color
    g.fillRect(x - w * 0.02, top ? pad + h / 2 - tall : pad + h / 2, w * 1.04, tall)
  }

  function drawCell(i: number, t: number): void {
    const { w, h, pad, gap } = size
    const cell = cells[i]
    const x = left(i)
    const over = gap / 2
    g.save()
    g.beginPath()
    g.rect(x - over, 0, w + gap, canvas.height)
    g.clip()
    if (house) g.drawImage(house, 0, 0)
    land(cell, t)
    const falling = inAir(cell, t)
    if (!falling.length) {
      g.drawImage(card(cell.shown), x, pad)
      g.restore()
      return
    }
    const last = falling[falling.length - 1]
    half(card(last.to), x, true, 1)
    half(card(falling[0].from), x, false, 1)
    const deep = Math.sin(tilt(last, t))
    shade(x, true, 1, `rgba(0,0,0,${(0.34 * deep).toFixed(3)})`)
    shade(x, false, 1, `rgba(0,0,0,${(0.5 * Math.sin(tilt(falling[0], t))).toFixed(3)})`)
    for (const l of falling) {
      const a = tilt(l, t)
      if (a < Math.PI / 2) continue
      const squash = -Math.cos(a)
      half(card(l.to), x, false, squash)
      shade(x, false, squash, `rgba(255,244,222,${(0.24 * Math.sin(a)).toFixed(3)})`)
    }
    for (const l of [...falling].reverse()) {
      const a = tilt(l, t)
      if (a >= Math.PI / 2) continue
      const squash = Math.cos(a)
      half(card(l.from), x, true, squash)
      shade(x, true, squash, `rgba(0,0,0,${(0.62 * (1 - squash)).toFixed(3)})`)
    }
    g.fillStyle = 'rgba(0,0,0,0.9)'
    g.fillRect(x, pad + h / 2 - Math.max(0.5, h * 0.005), w, Math.max(1, h * 0.01))
    g.restore()
  }

  const loop = (now: number): void => {
    const t = now - began
    let busy = false
    cells.forEach((c, i) => {
      if (!c.leaves.length) return
      drawCell(i, t)
      if (c.leaves.length) busy = true
    })
    running = busy
    if (busy) requestAnimationFrame(loop)
  }
  const run = (): void => {
    if (running || calm()) return
    running = true
    requestAnimationFrame(loop)
  }

  const fit = (): void => {
    const box = canvas.getBoundingClientRect()
    const dpr = Math.min(3, devicePixelRatio || 1)
    const wide = Math.round(canvas.offsetWidth * dpr)
    if (!box.width || (size.w > 0 && wide === canvas.width)) return
    const pad = wide * (look.cells > 5 ? 0.013 : 0.045)
    const gap = wide * (look.cells > 5 ? 0.0085 : 0.025)
    const w = (wide - pad * 2 - gap * (look.cells - 1)) / look.cells
    size = { w, h: w * look.ratio, gap, pad }
    canvas.width = wide
    canvas.height = Math.round(size.h + pad * 2)
    house = build()
    g.drawImage(house, 0, 0)
    cells.forEach((_, i) => drawCell(i, running ? performance.now() - began : 0))
  }

  return {
    fit,
    get roll() {
      return { cells, began }
    },
    take(roll) {
      fit()
      began = roll.began
      const t = performance.now() - began
      cells.forEach((c, i) => {
        c.shown = roll.cells[i]?.shown ?? ' '
        c.leaves = [...(roll.cells[i]?.leaves ?? [])]
        if (size.w) drawCell(i, t)
      })
      run()
    },
    needs(text) {
      fit()
      const chars = new Set([...lineOf(text)].flatMap((c, i) => turnsTo(' ', c, least(i), full)))
      return [...chars].filter((c) => size.w > 0 && !stock.has(nameOf(c))).map((c) => () => void card(c))
    },
    blank() {
      for (const c of cells) {
        c.shown = ' '
        c.leaves = []
      }
      fit()
      if (size.w) cells.forEach((_, i) => drawCell(i, 0))
    },
    show(text, delay = 0, more = 0) {
      fit()
      const now = performance.now()
      if (!running) began = now
      const t = now - began
      const line = lineOf(text)
      cells.forEach((c, i) => {
        if (calm()) {
          c.shown = line[i]
          c.leaves = []
          if (size.w) drawCell(i, 0)
          return
        }
        const leaves = line[i] === ' ' ? 1 : least(i) + more
        const turns = turnCell(c, line[i], leaves, t, t + delay + i * 26, full)
        for (const ch of turns) if (size.w) card(ch)
      })
      run()
      return Math.max(0, ...cells.flatMap((c) => c.leaves.map((l) => l.start + l.fall - t)))
    },
  }
}

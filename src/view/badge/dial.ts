import { CanvasTexture, SRGBColorSpace } from 'three'
import { TAU } from './forms.ts'

type Pen = CanvasRenderingContext2D

const NUMERALS = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
const WIDE: Readonly<Record<string, number>> = { I: 0.36, V: 0.78, X: 0.8 }

function stroke(g: Pen, x0: number, y0: number, x1: number, y1: number, w: number): void {
  g.beginPath()
  g.moveTo(x0 - w / 2, y0)
  g.lineTo(x0 + w / 2, y0)
  g.lineTo(x1 + w / 2, y1)
  g.lineTo(x1 - w / 2, y1)
  g.fill()
}

function serif(g: Pen, x: number, y: number, w: number): void {
  g.fillRect(x - w / 2, y - 0.03, w, 0.06)
}

function letter(g: Pen, c: string): void {
  if (c === 'I') {
    stroke(g, 0, -0.5, 0, 0.5, 0.19)
    serif(g, 0, -0.47, 0.36)
    serif(g, 0, 0.47, 0.36)
  } else if (c === 'V') {
    stroke(g, -0.26, -0.5, 0.02, 0.5, 0.2)
    stroke(g, 0.28, -0.5, 0.04, 0.5, 0.075)
    serif(g, -0.26, -0.47, 0.34)
    serif(g, 0.28, -0.47, 0.26)
  } else {
    stroke(g, -0.24, -0.5, 0.24, 0.5, 0.2)
    stroke(g, 0.25, -0.5, -0.25, 0.5, 0.075)
    for (const x of [-0.25, 0.25]) for (const y of [-0.47, 0.47]) serif(g, x, y, 0.3)
  }
}

function roman(g: Pen, text: string, size: number): void {
  const width = [...text].reduce((s, c) => s + WIDE[c], 0)
  g.save()
  g.scale(size, size)
  g.translate(-width / 2, 0)
  for (const c of text) {
    g.translate(WIDE[c] / 2, 0)
    letter(g, c)
    g.translate(WIDE[c] / 2, 0)
  }
  g.restore()
}

function paper(size: number): { canvas: HTMLCanvasElement; g: Pen } {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (!g) throw Error('No 2D canvas')
  return { canvas, g }
}

const texture = (canvas: HTMLCanvasElement, colour: boolean): CanvasTexture => {
  const t = new CanvasTexture(canvas)
  if (colour) t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  t.generateMipmaps = true
  return t
}

interface DialSpec {
  size: number
  inner: number
  numerals: number
  height: number
  ground: string
  ink: string
}

export function dialFace(d: DialSpec): CanvasTexture {
  const { canvas, g } = paper(d.size)
  const r = d.size / 2
  const shade = g.createRadialGradient(r * 0.8, r * 0.7, r * 0.2, r, r, r)
  shade.addColorStop(0, d.ground)
  shade.addColorStop(1, d.ground)
  g.fillStyle = shade
  g.fillRect(0, 0, d.size, d.size)
  const age = g.createRadialGradient(r, r, r * d.inner, r, r, r)
  age.addColorStop(0, 'rgba(92,58,20,0.42)')
  age.addColorStop(0.18, 'rgba(120,84,36,0.08)')
  age.addColorStop(0.8, 'rgba(120,84,36,0.05)')
  age.addColorStop(1, 'rgba(70,44,14,0.5)')
  g.fillStyle = age
  g.fillRect(0, 0, d.size, d.size)
  g.translate(r, r)
  g.fillStyle = d.ink
  for (let i = 0; i < 60; i++) {
    g.save()
    g.rotate((i / 60) * TAU)
    const five = i % 5 === 0
    g.fillRect(-r * (five ? 0.0085 : 0.0036), -r * 0.985, r * (five ? 0.017 : 0.0072), r * (five ? 0.06 : 0.04))
    g.restore()
  }
  g.lineWidth = r * 0.006
  g.strokeStyle = d.ink
  for (const k of [0.945, d.inner + 0.03]) {
    g.beginPath()
    g.arc(0, 0, r * k, 0, TAU)
    g.stroke()
  }
  NUMERALS.forEach((n, i) => {
    g.save()
    g.rotate((i / 12) * TAU)
    g.translate(0, -r * d.numerals)
    roman(g, n, r * d.height)
    g.restore()
  })
  return texture(canvas, true)
}

export function guilloche(size: number): CanvasTexture {
  const { canvas, g } = paper(size)
  const image = g.createImageData(size, size)
  const wave = (x: number, y: number): number => {
    const r = Math.hypot(x, y)
    const a = Math.atan2(y, x)
    return Math.cos(a * 36 + Math.sin(r * 34) * 1.6) * 0.5 * Math.min(1, r * 3)
  }
  const e = 1 / size
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5
      const v = 0.5 - (y + 0.5) / size
      const dx = (wave(u + e, v) - wave(u - e, v)) * 1.3
      const dy = (wave(u, v + e) - wave(u, v - e)) * 1.3
      const l = Math.hypot(dx, dy, 1)
      const i = (y * size + x) * 4
      image.data[i] = (0.5 - (dx / l) * 0.5) * 255
      image.data[i + 1] = (0.5 - (dy / l) * 0.5) * 255
      image.data[i + 2] = (0.5 + (1 / l) * 0.5) * 255
      image.data[i + 3] = 255
    }
  g.putImageData(image, 0, 0)
  return texture(canvas, false)
}

export function halo(size: number, stops: readonly (readonly [number, string])[]): CanvasTexture {
  const { canvas, g } = paper(size)
  const r = size / 2
  const shade = g.createRadialGradient(r, r, 0, r, r, r)
  for (const [at, colour] of stops) shade.addColorStop(at, colour)
  g.fillStyle = shade
  g.fillRect(0, 0, size, size)
  return texture(canvas, true)
}

import { CanvasTexture, SRGBColorSpace } from 'three'

const NUMERALS = ['XII', 'I', 'II', 'III', 'IIII', 'V', '', 'VII', 'VIII', 'IX', 'X', 'XI']
const SIZE = 1024
const INK = '#14110d'

type Pen = CanvasRenderingContext2D

function ring(g: Pen, x: number, y: number, r: number, width: number): void {
  g.lineWidth = width
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.stroke()
}

function ticks(g: Pen, x: number, y: number, r0: number, r1: number, count: number, heavy: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const s = Math.sin(a)
    const c = -Math.cos(a)
    const bold = i % heavy === 0
    g.lineWidth = (r1 - r0) * (bold ? 0.42 : 0.14)
    g.beginPath()
    g.moveTo(x + s * r0, y + c * r0)
    g.lineTo(x + s * r1, y + c * r1)
    g.stroke()
  }
}

function enamel(g: Pen): void {
  const m = SIZE / 2
  const base = g.createRadialGradient(m * 0.9, m * 0.85, 20, m, m, m)
  base.addColorStop(0, '#efe6cf')
  base.addColorStop(0.72, '#e8dcc0')
  base.addColorStop(1, '#cdb98e')
  g.fillStyle = base
  g.fillRect(0, 0, SIZE, SIZE)
  let seed = 7
  const next = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 260; i++) {
    const r = 4 + next() * 46
    const x = next() * SIZE
    const y = next() * SIZE
    const spot = g.createRadialGradient(x, y, 0, x, y, r)
    spot.addColorStop(0, `rgba(120,84,38,${0.02 + next() * 0.055})`)
    spot.addColorStop(1, 'rgba(120,84,38,0)')
    g.fillStyle = spot
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  g.strokeStyle = 'rgba(92,66,38,0.34)'
  for (let i = 0; i < 9; i++) {
    let a = next() * Math.PI * 2
    let x = m + Math.sin(a) * m * 0.97
    let y = m + Math.cos(a) * m * 0.97
    a += Math.PI + (next() - 0.5)
    g.lineWidth = 0.8 + next() * 0.9
    g.beginPath()
    g.moveTo(x, y)
    for (let k = 0; k < 5 + next() * 9; k++) {
      a += (next() - 0.5) * 0.7
      x += Math.sin(a) * 26
      y += Math.cos(a) * 26
      g.lineTo(x, y)
    }
    g.stroke()
  }
}

export function makeDial(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (g) {
    const m = SIZE / 2
    enamel(g)
    g.strokeStyle = g.fillStyle = INK
    ring(g, m, m, m * 0.95, 5)
    ring(g, m, m, m * 0.865, 4)
    ticks(g, m, m, m * 0.868, m * 0.948, 60, 5)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    NUMERALS.forEach((n, i) => {
      if (!n) return
      g.save()
      g.translate(m, m)
      g.rotate((i / 12) * Math.PI * 2)
      g.translate(0, -m * 0.695)
      if (i > 3 && i < 9) g.rotate(Math.PI)
      g.scale(n.length > 3 ? 0.62 : n.length > 2 ? 0.74 : 0.86, 1.18)
      g.font = '700 150px "Times New Roman", Georgia, serif'
      g.fillText(n, 0, 6)
      g.restore()
    })
    const y = m * 1.47
    const sub = g.createRadialGradient(m, y, 10, m, y, m * 0.3)
    sub.addColorStop(0, 'rgba(255,250,236,0.55)')
    sub.addColorStop(0.9, 'rgba(214,194,152,0.5)')
    sub.addColorStop(1, 'rgba(120,92,54,0.5)')
    g.fillStyle = sub
    g.beginPath()
    g.arc(m, y, m * 0.3, 0, Math.PI * 2)
    g.fill()
    ring(g, m, y, m * 0.29, 4)
    ring(g, m, y, m * 0.225, 2)
    ticks(g, m, y, m * 0.226, m * 0.288, 60, 10)
    g.fillStyle = INK
    g.font = '600 44px "Times New Roman", Georgia, serif'
    g.letterSpacing = '7px'
    g.fillText('MERIDIAN', m + 3, m * 0.56)
    g.font = 'italic 400 27px "Times New Roman", Georgia, serif'
    g.letterSpacing = '2px'
    g.fillText('Regulator', m, m * 0.66)
  }
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

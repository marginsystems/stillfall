import { spectrum } from './measure.ts'
import type { Level } from './measure.ts'

export interface Rendered {
  name: string
  group: string
  chans: Float32Array[]
  level: Level
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

const STOPS = [
  [8, 8, 14],
  [50, 18, 90],
  [140, 40, 100],
  [225, 100, 50],
  [250, 190, 70],
  [255, 250, 210],
]

function colour(v: number): number[] {
  const f = Math.max(0, Math.min(0.999, v)) * (STOPS.length - 1)
  const i = Math.floor(f)
  return STOPS[i].map((c, k) => c + (STOPS[i + 1][k] - c) * (f - i))
}

const PALETTE = Array.from({ length: 256 }, (_, i) => colour(i / 255))

export function spectrogram(g: CanvasRenderingContext2D, x: Float32Array, rate: number, b: Box, size = 2048): void {
  const w = Math.max(1, Math.floor(b.w))
  const h = Math.max(1, Math.floor(b.h))
  const img = g.createImageData(w, h)
  const lo = Math.log(30)
  const hi = Math.log(18000)
  for (let c = 0; c < w; c++) {
    const s = spectrum(x, Math.floor((c / w) * x.length) - size / 2, size)
    for (let r = 0; r < h; r++) {
      const f0 = (Math.exp(lo + ((hi - lo) * (h - 1 - r)) / h) * size) / rate
      const f1 = (Math.exp(lo + ((hi - lo) * (h - r)) / h) * size) / rate
      let p = 0
      for (let k = Math.floor(f0); k <= Math.max(Math.floor(f0), Math.floor(f1)); k++) p = Math.max(p, s[k] ?? 0)
      const db = 10 * Math.log10(p + 1e-12)
      const col = PALETTE[Math.max(0, Math.min(255, Math.floor(((db + 90) / 80) * 255)))]
      const o = (r * w + c) * 4
      img.data[o] = col[0]
      img.data[o + 1] = col[1]
      img.data[o + 2] = col[2]
      img.data[o + 3] = 255
    }
  }
  g.putImageData(img, b.x, b.y)
}

function wave(g: CanvasRenderingContext2D, x: Float32Array, b: Box, fill: string): void {
  g.fillStyle = '#15171c'
  g.fillRect(b.x, b.y, b.w, b.h)
  g.fillStyle = fill
  const per = x.length / b.w
  for (let c = 0; c < b.w; c++) {
    let m = 0
    for (let i = Math.floor(c * per); i < Math.floor((c + 1) * per); i++) m = Math.max(m, Math.abs(x[i]))
    const a = Math.max(0.5, m * b.h * 0.5)
    g.fillRect(b.x + c, b.y + b.h / 2 - a, 1, a * 2)
  }
}

function mono(r: Rendered): Float32Array {
  return r.chans[0].map((v, i) => (v + r.chans[1][i]) / 2)
}

function clear(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#0b0c0f'
  g.fillRect(0, 0, g.canvas.width, g.canvas.height)
  g.textBaseline = 'top'
}

const label = (l: Level): string => `pk ${l.peak} rms ${l.rms} L ${l.loud} ${l.centroid}Hz`

export function drawLong(g: CanvasRenderingContext2D, r: Rendered, rate: number, marks: [number, string][]): void {
  clear(g)
  const { width: W, height: H } = g.canvas
  const x0 = 44
  const w = W - x0 - 8
  const top = 40
  const sh = Math.floor(H * 0.62)
  spectrogram(g, mono(r), rate, { x: x0, y: top, w, h: sh })
  const wh = Math.floor((H - top - sh - 30) / 2)
  wave(g, r.chans[0], { x: x0, y: top + sh + 4, w, h: wh }, '#7fc8d8')
  wave(g, r.chans[1], { x: x0, y: top + sh + 6 + wh, w, h: wh }, '#d8a87f')
  g.font = '12px monospace'
  g.fillStyle = '#ddd'
  g.fillText(`${r.name}  ${label(r.level)}`, x0, 4)
  const secs = r.chans[0].length / rate
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
    const y = top + sh * (1 - Math.log(f / 30) / Math.log(600))
    g.fillStyle = '#999'
    g.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, 6, y - 6)
  }
  for (let s = 0; s <= secs; s += secs > 20 ? 5 : 1) g.fillText(`${s}s`, x0 + (s / secs) * w, H - 14)
  marks.forEach(([t, name], i) => {
    const x = x0 + (t / secs) * w
    g.fillStyle = '#ffffff55'
    g.fillRect(x, top, 1, sh)
    g.fillStyle = '#fff'
    g.fillText(name, x + 2, i % 2 ? top + 4 : top - 16)
  })
}

export function drawGrid(g: CanvasRenderingContext2D, list: Rendered[], rate: number): void {
  clear(g)
  const { width: W, height: H } = g.canvas
  const cols = list.length > 9 ? 4 : list.length > 4 ? 3 : 2
  const rows = Math.ceil(list.length / cols)
  const cw = Math.floor(W / cols)
  const ch = Math.floor(H / rows)
  g.font = '11px monospace'
  list.forEach((r, i) => {
    const x = (i % cols) * cw + 4
    const y = Math.floor(i / cols) * ch + 4
    g.fillStyle = '#eee'
    g.fillText(r.name, x, y)
    g.fillStyle = '#9ab'
    g.fillText(label(r.level), x, y + 13)
    const m = mono(r)
    const wh = Math.floor((ch - 36) * 0.3)
    spectrogram(g, m, rate, { x, y: y + 28, w: cw - 8, h: ch - 36 - wh }, 1024)
    wave(g, m, { x, y: y + ch - 8 - wh, w: cw - 8, h: wh }, '#7fc8d8')
  })
}

export function drawTable(g: CanvasRenderingContext2D, list: Rendered[]): void {
  clear(g)
  const { width: W, height: H } = g.canvas
  const cols = 3
  const rows = Math.ceil(list.length / cols)
  const lh = Math.min(16, (H - 24) / rows)
  g.font = `${Math.min(12, Math.floor(lh - 1))}px monospace`
  g.fillStyle = '#fff'
  g.fillText('loudest 200 ms (LUFS, -50..-5) and peak dBFS', 6, 4)
  list.forEach((r, i) => {
    const x = Math.floor(i / rows) * (W / cols) + 6
    const y = 22 + (i % rows) * lh
    const bw = W / cols - 250
    g.fillStyle = '#ccc'
    g.fillText(r.name.slice(0, 22), x, y)
    g.fillStyle = '#d89a50'
    g.fillRect(x + 160, y + 2, Math.max(1, ((r.level.loud + 50) / 45) * bw), lh - 4)
    g.fillStyle = '#9ab'
    g.fillText(`${r.level.loud} ${r.level.peak}`, x + 165 + bw, y)
  })
}

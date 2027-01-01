import type { Cause } from '../../sim/types.ts'

type Pen = CanvasRenderingContext2D

const SHAPES: Record<Cause, number[][]> = {
  sniper: [
    [0, 9, 22, 7, 30, 6, 62, 6, 62, 8, 100, 8, 100, 10, 62, 10, 60, 13, 34, 13, 28, 12, 22, 12, 0, 18],
    [28, 0, 54, 0, 54, 4, 28, 4],
    [34, 4, 37, 4, 37, 6, 34, 6],
    [45, 4, 48, 4, 48, 6, 45, 6],
    [36, 13, 43, 13, 43, 18, 36, 18],
  ],
  carbine: [
    [8, 8, 28, 7, 32, 5, 70, 5, 70, 7, 96, 7, 96, 10, 72, 10, 70, 12, 34, 12, 28, 12, 8, 18],
    [42, 12, 50, 12, 53, 24, 46, 24],
    [32, 12, 37, 12, 35, 21, 30, 21],
    [86, 3, 89, 3, 89, 7, 86, 7],
  ],
  pistol: [
    [26, 2, 78, 2, 78, 11, 50, 12, 46, 25, 32, 25, 35, 13, 26, 12],
    [50, 12, 60, 12, 58, 17, 49, 17],
  ],
  saw: [
    [6, 9, 26, 7, 30, 4, 64, 4, 70, 8, 70, 14, 60, 16, 30, 16, 26, 13, 6, 18],
    [32, 16, 38, 16, 36, 24, 30, 24],
    [72, 2, 77, 4, 82, 0, 84, 5, 91, 4, 90, 9, 96, 12, 90, 15, 91, 20, 84, 19, 82, 24, 77, 20, 72, 22, 74, 12],
  ],
  tools: [
    [
      22, 4, 34, 2, 40, 9, 70, 9, 76, 2, 88, 4, 80, 9, 80, 15, 88, 20, 76, 22, 70, 15, 40, 15, 34, 22, 22, 20, 30, 15,
      30, 9,
    ],
  ],
  heavy: [
    [0, 8, 18, 7, 22, 4, 66, 4, 66, 7, 100, 7, 100, 11, 66, 11, 66, 14, 22, 14, 18, 13, 0, 18],
    [36, 14, 52, 14, 52, 24, 36, 24],
    [80, 11, 83, 11, 90, 24, 87, 24],
  ],
  blast: [
    [
      50, 0, 54, 8, 64, 3, 59, 11, 70, 13, 59, 16, 63, 24, 54, 19, 50, 26, 46, 19, 37, 24, 41, 16, 30, 13, 41, 11, 36,
      3, 46, 8,
    ],
  ],
}

export function icon(g: Pen, kind: Cause, x: number, y: number, w: number): void {
  const s = w / 100
  g.beginPath()
  for (const poly of SHAPES[kind]) {
    g.moveTo(x + poly[0] * s, y + poly[1] * s)
    for (let i = 2; i < poly.length; i += 2) g.lineTo(x + poly[i] * s, y + poly[i + 1] * s)
    g.closePath()
  }
  g.fill()
}

export function skull(g: Pen, x: number, y: number, r: number): void {
  g.save()
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    g.moveTo(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5)
    g.lineTo(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5)
  }
  g.lineWidth = Math.max(1.5, r * 0.3)
  g.stroke()
  g.restore()
}

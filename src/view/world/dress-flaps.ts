import type { Vec3 } from '../../sim/level.ts'
import type { Finish, Forge, Point } from './clock-forge.ts'

interface Entry {
  was: string
  next: string
}

interface Cell {
  x: number
  y: number
  was: string
  next: string
  turn: number
}

const GLYPHS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:-.'
const SHEET = 1024
const GLYPH = { wide: 64, high: 76, top: 400, row: 16 }
const HEAD = { high: 76, top: 640 }
const WIDE = 2.2
const METRE = WIDE / SHEET
const PITCH = 46.33 * METRE
const FIELDS: readonly Point[] = [
  [40 * METRE, 5],
  [303 * METRE, 8],
  [705 * METRE, 6],
]
const HALF = ((GLYPH.high / GLYPH.wide) * PITCH) / 2
const ROW = HALF * 2 + 0.016
const TOP = HEAD.high * METRE + 0.032
const DEEP = { back: 0.04, flap: 0.05, bars: 0.07, front: 0.074 }
const MARGIN = 0.014
const SLIT = 0.0011
const ENTRIES: readonly Entry[] = [
  { was: '07:42CORE    HELD  ', next: '07:43CORE    HELD  ' },
  { was: '07:42WINDING HELD  ', next: '07:43WINDING HELD  ' },
  { was: '07:42REPAIR  OPEN  ', next: '07:43ARCHIVE HELD  ' },
  { was: '07:42CANTEEN OPEN  ', next: '07:43CANTEEN OPEN  ' },
  { was: '07:42GATE    HELD  ', next: '07:43GATE    HELD  ' },
]
const MINUTES = [0.5, 0.82, 1.02, 0.34, 0.68]
const FRONT: Vec3 = [0, 0, 1]
const BOARD = { wide: WIDE, high: TOP + ENTRIES.length * ROW + 0.012 }

function glyph(letter: string, v0: number, v1: number): Point[] {
  const k = Math.max(0, GLYPHS.indexOf(letter))
  const u = (k % GLYPH.row) * GLYPH.wide
  const v = GLYPH.top + Math.floor(k / GLYPH.row) * GLYPH.high
  const at = (x: number, y: number): Point => [
    (u + 1 + x * (GLYPH.wide - 2)) / SHEET,
    (v + 1 + y * (GLYPH.high - 2)) / SHEET,
  ]
  return [at(0, v0), at(1, v0), at(1, v1), at(0, v1)]
}

function leafOf(g: Forge, print: Finish, c: Cell, letter: string, turn: number, back: boolean): void {
  const half = PITCH / 2 - SLIT
  const near: Point = [Math.cos(turn) * SLIT, Math.sin(turn) * SLIT]
  const far: Point = [Math.cos(turn) * HALF, Math.sin(turn) * HALF]
  const side = back ? -1 : 1
  const n: Vec3 = [0, -Math.sin(turn) * side, Math.cos(turn) * side]
  const corner = (x: number, [y, z]: Point): Vec3 => [c.x + x, c.y + y, DEEP.flap + z]
  g.quad(
    print,
    [corner(-half, near), corner(half, near), corner(half, far), corner(-half, far)],
    [n, n, n, n],
    glyph(letter, 0.5, back ? 1 : 0),
  )
}

function cells(): Cell[] {
  return ENTRIES.flatMap(({ was, next }, row) => {
    const y = -(TOP + row * ROW + HALF)
    let k = 0
    return FIELDS.flatMap(([from, count], field) =>
      Array.from({ length: count }, (_, i): Cell => {
        const wave = 2.75 - 2.5 * ((field === 2 ? 5 + i : i) / 9) + 0.22 * Math.sin(i * 2.4)
        const cell = {
          x: from + (i + 0.5) * PITCH - WIDE / 2,
          y,
          was: was[k],
          next: next[k],
          turn: field === 0 ? MINUTES[row] : wave,
        }
        k++
        return cell
      }),
    )
  })
}

export function flapCase(g: Forge, enamel: Finish, brass: Finish): void {
  const w = WIDE / 2
  const end = -BOARD.high
  g.box(enamel, [-w, end, 0], [w, 0, DEEP.back], 0.004)
  g.box(enamel, [-w, -TOP, DEEP.back - 0.002], [w, 0, DEEP.front], 0.006)
  const posts: Point[] = [[-w, FIELDS[0][0] - w - MARGIN]]
  FIELDS.forEach(([from, count], i) => {
    const next = FIELDS[i + 1]?.[0]
    posts.push([from + count * PITCH - w + MARGIN, next ? next - w - MARGIN : w])
  })
  for (const [a, b] of posts) g.box(enamel, [a, end, DEEP.back - 0.002], [b, -TOP + 0.004, DEEP.front], 0.004)
  ENTRIES.forEach((_, i) => {
    const y = -(TOP + i * ROW + HALF * 2)
    const low = i === ENTRIES.length - 1 ? end : y - ROW + HALF * 2
    g.box(enamel, [-w + 0.01, low, DEEP.back - 0.002], [w - 0.01, y, DEEP.bars], 0.003)
  })
  g.box(brass, [-w + 0.004, -TOP - 0.001, DEEP.front - 0.004], [w - 0.004, -TOP + 0.007, DEEP.front + 0.004], 0.002)
}

export function flapPrint(g: Forge, print: Finish): void {
  const w = WIDE / 2 - 0.012
  const y0 = -0.016 - HEAD.high * METRE
  const inset = 0.012 / METRE
  g.quad(
    print,
    [
      [-w, y0, DEEP.front + 0.001],
      [w, y0, DEEP.front + 0.001],
      [w, -0.016, DEEP.front + 0.001],
      [-w, -0.016, DEEP.front + 0.001],
    ],
    [FRONT, FRONT, FRONT, FRONT],
    [
      [inset / SHEET, (HEAD.top + HEAD.high - 1) / SHEET],
      [1 - inset / SHEET, (HEAD.top + HEAD.high - 1) / SHEET],
      [1 - inset / SHEET, (HEAD.top + 1) / SHEET],
      [inset / SHEET, (HEAD.top + 1) / SHEET],
    ],
  )
  const all = cells()
  for (const c of all) {
    leafOf(g, print, c, c.next, 0.03, false)
    leafOf(g, print, c, c.was, Math.PI - 0.05, true)
  }
  for (const c of all)
    if (c.was !== c.next) {
      leafOf(g, print, c, c.was, c.turn, false)
      leafOf(g, print, c, c.next, c.turn, true)
    }
}

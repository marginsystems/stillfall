import { readFileSync } from 'node:fs'

export type Cell = [x: number, y: number, w: number, h: number, kind: string, a: string, b: string, c: string]
interface Sheet {
  size: number
  cells: Record<string, Cell>
}

const sheet = JSON.parse(readFileSync(new URL('./decals.json', import.meta.url), 'utf8')) as Sheet
export const SHEET = sheet.size
export const CELL_NAMES = Object.keys(sheet.cells)
export const CELLS: Cell[] = CELL_NAMES.map((n) => sheet.cells[n])

export function cell(name: string): number {
  const i = CELL_NAMES.indexOf(name)
  if (i < 0) throw Error(`unknown decal ${name}`)
  return i
}

export const aspect = (name: string): number => CELLS[cell(name)][3] / CELLS[cell(name)][2]

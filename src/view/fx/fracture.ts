import type { Dice } from './util.ts'

interface Shard {
  ax: number
  ay: number
  bx: number
  by: number
  cx: number
  cy: number
  x: number
  y: number
  dist: number
  area: number
}

export function fracture(w: number, h: number, ix: number, iy: number, dice: Dice, most = 420): Shard[] {
  const hw = w / 2
  const hh = h / 2
  const ox = Math.min(hw * 0.92, Math.max(-hw * 0.92, ix))
  const oy = Math.min(hh * 0.92, Math.max(-hh * 0.92, iy))
  const reach = Math.max(
    Math.hypot(hw - ox, hh - oy),
    Math.hypot(hw + ox, hh - oy),
    Math.hypot(hw - ox, hh + oy),
    Math.hypot(hw + ox, hh + oy),
  )
  const corners = [
    [hw, hh],
    [-hw, hh],
    [-hw, -hh],
    [hw, -hh],
  ].map(([x, y]) => Math.atan2(y - oy, x - ox))
  corners.sort((a, b) => a - b)
  const angles: number[] = []
  const fixed: boolean[] = []
  for (let c = 0; c < 4; c++) {
    const a0 = corners[c]
    const gap = (c < 3 ? corners[c + 1] : corners[0] + Math.PI * 2) - a0
    const n = Math.max(1, Math.round((gap / (Math.PI * 2)) * 16))
    for (let i = 0; i < n; i++) {
      angles.push(a0 + ((i + (i ? dice.range(-0.3, 0.3) : 0)) / n) * gap)
      fixed.push(i === 0)
    }
  }
  const spokes = angles.length
  const scale = Math.max(0.6, Math.sqrt((w * h) / 2))
  const radii: number[] = [0]
  let r = 0.035 * scale
  const growth = Math.max(1.38, Math.pow(reach / r, 1 / Math.max(4, Math.floor(most / (spokes * 2.2)))))
  while (r < reach * 1.05) {
    radii.push(r)
    r *= growth * dice.range(0.92, 1.1)
  }
  radii.push(reach * 1.6 + 0.5)
  const pts: number[][] = radii.map((rad, k) => {
    const row: number[] = []
    for (let i = 0; i < spokes; i++) {
      const last = k === radii.length - 1
      const gap = Math.min(angles[i] - (angles[i - 1] ?? -9), (angles[i + 1] ?? 99) - angles[i])
      const a = angles[i] + (k && !fixed[i] && !last ? dice.signed() * Math.min(0.07, gap * 0.3) : 0)
      const d = last ? rad : rad * dice.range(0.82, 1.18)
      const dx = Math.cos(a)
      const dy = Math.sin(a)
      const tx = Math.abs(dx) > 1e-9 ? ((dx > 0 ? hw : -hw) - ox) / dx : Infinity
      const ty = Math.abs(dy) > 1e-9 ? ((dy > 0 ? hh : -hh) - oy) / dy : Infinity
      const e = Math.min(d, tx, ty)
      row.push(ox + dx * e, oy + dy * e)
    }
    return row
  })
  const out: Shard[] = []
  const tri = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): void => {
    const area = ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2
    if (Math.abs(area) < 2e-5) return
    if (area < 0) {
      ;[bx, cx] = [cx, bx]
      ;[by, cy] = [cy, by]
    }
    const x = (ax + bx + cx) / 3
    const y = (ay + by + cy) / 3
    out.push({
      ax: ax - x,
      ay: ay - y,
      bx: bx - x,
      by: by - y,
      cx: cx - x,
      cy: cy - y,
      x,
      y,
      dist: Math.hypot(x - ox, y - oy),
      area: Math.abs(area),
    })
  }
  const split = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, depth: number): void => {
    const ab = Math.hypot(bx - ax, by - ay)
    const bc = Math.hypot(cx - bx, cy - by)
    const ca = Math.hypot(ax - cx, ay - cy)
    const long = Math.max(ab, bc, ca)
    if (depth <= 0 || long < 0.32 * scale) return tri(ax, ay, bx, by, cx, cy)
    if (bc === long) [ax, ay, bx, by, cx, cy] = [bx, by, cx, cy, ax, ay]
    else if (ca === long) [ax, ay, bx, by, cx, cy] = [cx, cy, ax, ay, bx, by]
    const t = dice.range(0.35, 0.65)
    const mx = ax + (bx - ax) * t
    const my = ay + (by - ay) * t
    split(ax, ay, mx, my, cx, cy, depth - 1)
    split(mx, my, bx, by, cx, cy, depth - 1)
  }
  for (let k = 0; k < radii.length - 1; k++)
    for (let i = 0; i < spokes; i++) {
      const j = (i + 1) % spokes
      const p = pts[k]
      const q = pts[k + 1]
      const [x0, y0, x1, y1] = [p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]]
      const [x2, y2, x3, y3] = [q[j * 2], q[j * 2 + 1], q[i * 2], q[i * 2 + 1]]
      if (k === 0) {
        tri(x0, y0, x3, y3, x2, y2)
        continue
      }
      const depth = out.length > most ? 0 : 2
      const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number =>
        (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
      const one = turn(x0, y0, x3, y3, x2, y2) >= -1e-9 && turn(x0, y0, x2, y2, x1, y1) >= -1e-9
      const two = turn(x0, y0, x3, y3, x1, y1) >= -1e-9 && turn(x1, y1, x3, y3, x2, y2) >= -1e-9
      if (one && (!two || dice.next() < 0.5)) {
        split(x0, y0, x3, y3, x2, y2, depth)
        split(x0, y0, x2, y2, x1, y1, depth)
      } else {
        split(x0, y0, x3, y3, x1, y1, depth)
        split(x1, y1, x3, y3, x2, y2, depth)
      }
    }
  return out
}

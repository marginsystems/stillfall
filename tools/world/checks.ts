import type { Level, Solid } from '../../src/sim/level.ts'
import type { Box } from '../../src/view/world/format.ts'
import type { World } from './level.ts'
import { BODY, gapTo, sight } from './nav.ts'
import type { Nav } from './nav.ts'

export function solidBox(s: Solid): Box {
  const c = Math.abs(Math.cos(s.yaw))
  const n = Math.abs(Math.sin(s.yaw))
  const ex = s.h[0] * c + s.h[2] * n
  const ez = s.h[0] * n + s.h[2] * c
  return [s.c[0] - ex, s.c[1] - s.h[1], s.c[2] - ez, s.c[0] + ex, s.c[1] + s.h[1], s.c[2] + ez]
}

export const overlap = (a: Box, b: Box, m = 0): boolean =>
  a[0] < b[3] - m && a[3] > b[0] + m && a[1] < b[4] - m && a[4] > b[1] + m && a[2] < b[5] - m && a[5] > b[2] + m

export function levelProblems(level: Level, nav: Nav): string[] {
  const out: string[] = []
  const points = [
    ...level.spawns.map((s) => ({ ...s, kind: 'spawn' })),
    { ...level.opening, kind: 'opening' },
    { ...level.boss, kind: 'boss' },
    ...level.spots,
  ]
  for (const p of points) {
    const [x, y, z] = p.at
    const tag = `${p.kind} at ${p.at.join(',')}`
    if (Math.abs(x) > level.half || Math.abs(z) > level.half) out.push(`${tag} is outside`)
    if (nav.index.floorAt(x, y, z) === null) out.push(`${tag} has no floor`)
    if (!nav.index.free(x, y, z, BODY.r)) out.push(`${tag} is blocked`)
    if (!nav.reached(p.at)) out.push(`${tag} cannot be reached`)
  }
  for (const r of level.rooms) {
    let ok = false
    for (let i = 1; i < 8 && !ok; i++)
      for (let j = 1; j < 8 && !ok; j++)
        ok = nav.reached([
          r.min[0] + ((r.max[0] - r.min[0]) * i) / 8,
          r.min[1],
          r.min[2] + ((r.max[2] - r.min[2]) * j) / 8,
        ])
    if (!ok) out.push(`room ${r.name} cannot be reached`)
  }
  const tall = level.solids.filter((s) => s.only !== 'move' && s.c[1] + s.h[1] > 1.5 && s.c[1] - s.h[1] < 1.7)
  for (const a of level.spawns.filter((s) => s.team === 0))
    for (const b of level.spawns.filter((s) => s.team === 1))
      if (sight(tall, [a.at[0], 1.65, a.at[2]], [b.at[0], 1.65, b.at[2]]))
        out.push(`spawns ${a.at.join(',')} and ${b.at.join(',')} see each other`)
  level.panes.forEach((p, i) => {
    if (level.solids.some((s) => Math.abs(p.c[1] - s.c[1]) < s.h[1] && gapTo(s, p.c[0], p.c[2]) < 0))
      out.push(`pane ${i} is inside a solid`)
  })
  level.hazards.forEach((h, i) => {
    if (
      level.solids.some(
        (s) =>
          s.c[1] - s.h[1] < h.at[1] + h.h - 0.1 &&
          s.c[1] + s.h[1] > h.at[1] + 0.1 &&
          gapTo(s, h.at[0], h.at[2]) < h.r * 0.8,
      )
    )
      out.push(`hazard ${i} at ${h.at.join(',')} overlaps a solid`)
  })
  return out
}

export function sightline(level: Level, x: number): number {
  let best = 0
  let run = 0
  const near = level.solids.filter((s) => s.only !== 'move' && Math.abs(s.c[0] - x) < Math.hypot(s.h[0], s.h[2]) + 0.1)
  for (let z = -level.half; z < level.half; z += 1) {
    if (sight(near, [x, 1.65, z], [x, 1.65, z + 1])) run += 1
    else run = 0
    best = Math.max(best, run)
  }
  return best
}

export function worldProblems(w: World): string[] {
  const { site, level } = w
  const out = levelProblems(level, w.nav)
  const boxes = level.solids.map(solidBox)
  for (const t of site.things) {
    const tag = `${t.label} #${t.id} at ${t.box.slice(0, 3).join(',')}`
    const cx = (t.box[0] + t.box[3]) / 2
    const cz = (t.box[2] + t.box[5]) / 2
    if (t.support === 'ground' && t.box[1] > 0.03) out.push(`${tag} floats above the ground`)
    if (t.support === 'floor') {
      const held =
        Math.abs(t.box[1]) < 0.03 ||
        boxes.some(
          (b, i) =>
            site.owners[i] !== t.id &&
            Math.abs(b[4] - t.box[1]) < 0.05 &&
            cx > b[0] &&
            cx < b[3] &&
            cz > b[2] &&
            cz < b[5],
        )
      if (!held) out.push(`${tag} floats above its floor`)
    }
    if (t.support === 'on') {
      const s = site.things[t.on]
      if (!s) out.push(`${tag} has no support`)
      else if (
        cx < s.box[0] - 0.05 ||
        cx > s.box[3] + 0.05 ||
        cz < s.box[2] - 0.05 ||
        cz > s.box[5] + 0.05 ||
        t.box[1] > s.box[4] + 0.05 ||
        t.box[1] < s.box[1] - 0.01
      )
        out.push(`${tag} is not resting on ${s.label}`)
    }
    if (t.support === 'wall' && !boxes.some((b) => overlap(b, t.box, -0.08)))
      out.push(`${tag} hangs away from any wall`)
    if (t.family !== 'stairs' && t.family !== 'gate')
      for (const d of site.doors)
        if (overlap(d.box, t.box, 0.05))
          out.push(`${tag} blocks ${d.label} at ${d.at.map((v) => v.toFixed(1)).join(',')}`)
    if (t.blocks) {
      const owned = boxes.filter((_, i) => site.owners[i] === t.id)
      for (const b of owned) {
        const mx = (b[0] + b[3]) / 2
        const mz = (b[2] + b[5]) / 2
        const slack = 0.6
        if (
          mx < t.box[0] - slack ||
          mx > t.box[3] + slack ||
          mz < t.box[2] - slack ||
          mz > t.box[5] + slack ||
          b[1] > t.box[4] + slack
        )
          out.push(`${tag} has a collider away from its shape`)
      }
    }
  }
  for (const b of site.buildings) {
    const ways = site.doors.filter((d) => d.building === b.name && d.outer && d.at[1] < 0.1)
    if (ways.length < 2) out.push(`${b.name} has ${ways.length} ways in`)
  }
  for (const d of site.doors) {
    if (d.width < 1.4) out.push(`${d.label} is only ${d.width} wide`)
    if (!w.nav.reached(d.at))
      out.push(`${d.label} at ${d.at.map((v) => v.toFixed(1)).join(',')} cannot be walked through`)
  }
  for (const r of level.rooms)
    if (Math.min(r.max[0] - r.min[0], r.max[2] - r.min[2]) < 1.8) out.push(`${r.name} is too narrow`)
  return out
}

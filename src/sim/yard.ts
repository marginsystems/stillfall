import type { Level, Solid, Spawn, Spot, Surface } from './level.ts'

const box = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  surface: Surface = 'concrete',
  yaw = 0,
): Solid => ({
  c: [x, y + h / 2, z],
  h: [w / 2, h / 2, d / 2],
  yaw,
  surface,
})

export function yard(): Level {
  const solids: Solid[] = []
  const spots: Spot[] = []
  for (let i = 0; i < 6; i++) {
    const z = -40 + i * 16
    for (const s of [-1, 1]) {
      solids.push(box(s * 18, 0, z, 10, 6 + (i % 2) * 3, 10, 'plaster'))
      solids.push(box(s * 5, 0, z + 4 * s, 2.4, 1.1, 0.8, 'concrete', 0.2 * s))
      spots.push({ at: [s * 5, 0, z + 4 * s + 1.2], yaw: 0, kind: 'cover' })
      spots.push({ at: [s * 5, 0, z + 4 * s - 1.2], yaw: Math.PI, kind: 'cover' })
      spots.push({ at: [s * 9, 0, z], yaw: 0, kind: 'roam' })
      spots.push({ at: [s * 28, 0, z], yaw: 0, kind: 'roam' })
    }
  }
  solids.push(box(0, 0, 0, 6, 3, 6))
  for (let i = 0; i < 12; i++) solids.push(box(3 + (12 - i) * 0.3 - 0.15, 0, 0, 0.3, (i + 1) * 0.25, 2))
  spots.push({ at: [0, 3, 0], yaw: 0, kind: 'perch' })
  spots.push({ at: [0, 3, 1], yaw: Math.PI, kind: 'perch' })
  const spawns: Spawn[] = []
  for (let i = 0; i < 8; i++) {
    spawns.push({ at: [-28 + i * 8, 0, 52], yaw: 0, team: 0 })
    spawns.push({ at: [-28 + i * 8, 0, -52], yaw: Math.PI, team: 1 })
  }
  return {
    half: 60,
    sun: [0.6, 0.35, 0.72],
    solids,
    panes: [{ c: [0, 1.5, 30], w: 3, h: 3, yaw: 0 }],
    hazards: [{ at: [-9, 0, 20], kind: 'barrel', r: 0.3, h: 0.9 }],
    rooms: [],
    spawns,
    spots,
    puddles: [{ x: 0, z: 20, rx: 3, rz: 2 }],
    lamps: [],
    opening: { at: [0, 0, 50], yaw: 0, team: 0 },
    boss: { at: [0, 0, -50], yaw: Math.PI, team: 1 },
  }
}

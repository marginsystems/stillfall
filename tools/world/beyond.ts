import { CORE, height } from '../../src/view/world/land.ts'
import { L } from './looks.ts'
import type { Look } from './looks.ts'
import { turn } from './math.ts'
import type { V } from './math.ts'
import { deadTree, shrub } from './nature.ts'
import { cable, lattice } from './parts.ts'
import type { Site } from './site.ts'

const GLASSY: Look = { layer: 'paint', tint: [0.1, 0.11, 0.12], surface: 'glass' }

function shellBlock(site: Site, x: number, z: number, w: number, d: number, h: number, yaw: number, look: Look): void {
  const g = site.g
  const foot = (px: number, pz: number): number => {
    const [dx, , dz] = turn([px, 0, pz], yaw)
    return height(x + dx, z + dz)
  }
  const y =
    Math.min(foot(-w / 2, -d / 2), foot(w / 2, -d / 2), foot(w / 2, d / 2), foot(-w / 2, d / 2), foot(0, 0)) - 0.5
  const dice = site.dice
  const floors = Math.max(1, Math.round(h / 3.4))
  const top = floors * 3.4 + 0.8
  const pitched = floors <= 3 && dice.chance(0.6)
  const ribbon = !pitched && dice.chance(0.5)
  g.with({ shade: dice.range(0.7, 0.95) }, () =>
    g.at([x, y, z], yaw, () => {
      g.box(look, [-w / 2, -3, -d / 2], [w / 2, top, d / 2], ['ny'], L.tar)
      g.box(L.trimDark, [-w / 2 - 0.1, -3, -d / 2 - 0.1], [w / 2 + 0.1, 1.2, d / 2 + 0.1], ['ny'])
      g.box(
        L.trim,
        [-w / 2 - 0.3, top - 0.4, -d / 2 - 0.3],
        [w / 2 + 0.3, top + (pitched ? 0 : 0.7), d / 2 + 0.3],
        [],
        L.tar,
      )
      for (const [len, dist, turn] of [
        [w, d / 2, 0],
        [w, d / 2, Math.PI],
        [d, w / 2, Math.PI / 2],
        [d, w / 2, -Math.PI / 2],
      ])
        g.at([0, 0, 0], turn, () => {
          const n = Math.max(1, Math.floor(len / 3.4))
          const step = len / n
          for (let i = 0; i <= n; i++) {
            const c = -len / 2 + i * step
            if (!ribbon || i % 2 === 0)
              g.box(look, [c - 0.25, 1.2, dist], [c + 0.25, top - 0.4, dist + 0.35], ['nz', 'ny', 'py'])
          }
          for (let f = 0; f < floors; f++) {
            const fy = 1.9 + f * 3.4
            if (f > 0) g.box(L.trim, [-len / 2, fy - 1.2, dist], [len / 2, fy - 0.95, dist + 0.25], ['nz'])
            for (let i = 0; i < n; i++) {
              const c = -len / 2 + (i + 0.5) * step
              const hw = ribbon ? step / 2 - 0.35 : 0.8
              const lit = dice.chance(0.04)
              g.with({ shade: dice.range(0.6, 2.2) }, () =>
                g.face(
                  lit ? { ...L.amber, glow: 0.2 } : GLASSY,
                  [c - hw, fy, dist + 0.03],
                  [hw * 2, 0, 0],
                  [0, 1.6, 0],
                ),
              )
              g.box(L.trim, [c - hw - 0.1, fy - 0.15, dist], [c + hw + 0.1, fy, dist + 0.2], ['nz'])
              g.box(L.trimDark, [c - 0.04, fy, dist], [c + 0.04, fy + 1.6, dist + 0.08], ['nz'])
            }
          }
        })
      if (pitched) {
        const along = w >= d
        const half = (along ? d : w) / 2 + 0.5
        const long = (along ? w : d) / 2 + 0.5
        g.at([0, top, 0], along ? -Math.PI / 2 : 0, () =>
          g.at([0, 0, -long], 0, () =>
            g.prism(
              dice.pick([L.iron, L.ironRust]),
              [
                [-half, 0],
                [half, 0],
                [0, half * 0.45],
              ],
              long * 2,
            ),
          ),
        )
      } else {
        g.box(look, [-w / 4, top, -d / 4], [w / 8, top + 3.2, d / 6], ['ny'])
        g.cyl(L.rust, [w / 4, top + 1.5, d / 6], [w / 4, top + 4.5, d / 6], 1.6, 1.6, 10)
        g.box(L.steel, [w / 4 - 1, top, d / 6 - 1], [w / 4 + 1, top + 1.5, d / 6 + 1], ['ny'])
      }
      if (dice.chance(0.5)) g.cyl(L.steel, [-w / 3, top, 0], [-w / 3, top + 9, 0], 0.12, 0.05, 5)
    }),
  )
}

function tower(site: Site, x: number, z: number): void {
  const g = site.g
  const y = height(x, z) - 0.5
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    g.beam(
      L.concrete,
      [x + Math.cos(a) * 4, y, z + Math.sin(a) * 4],
      [x + Math.cos(a) * 3, y + 16, z + Math.sin(a) * 3],
      0.6,
    )
  }
  g.cyl(L.concrete, [x, y, z], [x, y + 16, z], 1.2, 1.2, 10)
  g.lathe(
    L.concreteWarm,
    [x, y + 15, z],
    [
      [1.2, 0],
      [5.5, 3],
      [5.5, 8],
      [4, 9.5],
      [0.01, 10],
    ],
    20,
  )
}

function stackTower(site: Site, x: number, z: number, h: number, r: number): void {
  const y = height(x, z) - 2
  const prof: [number, number][] = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    prof.push([r * (0.62 + 0.38 * Math.pow((t - 0.72) / 0.72, 2)), t * h])
  }
  site.g.lathe(L.concrete, [x, y, z], prof, 28)
  site.g.lathe(L.concreteDark, [x, y, z], prof.map(([a, b]): [number, number] => [a * 0.95, b]).reverse(), 28)
}

function core(site: Site): void {
  const g = site.g
  const d = site.dice
  const [cx, , cz] = CORE
  const H = 230
  const R = (t: number): number =>
    95 + 75 * Math.pow(Math.max(0, (0.75 - t) / 0.75), 1.8) + 18 * Math.pow(Math.max(0, (t - 0.75) / 0.25), 1.5)
  const facing = Math.atan2(-cz, -cx)
  const breach = (a: number): number => {
    const o = Math.abs(Math.atan2(Math.sin(a - facing - 0.25), Math.cos(a - facing - 0.25)))
    const jag = Math.sin(a * 9) * 0.06 + Math.sin(a * 23 + 1) * 0.04 + Math.sin(a * 41) * 0.025
    return Math.min(1, 0.28 + Math.pow(o / 1.5, 1.3) * 0.75 + jag)
  }
  const N = 72
  const M = 16
  const pt = (i: number, j: number, k: number): V => {
    const a = (i / N) * Math.PI * 2
    const t = (j / M) * breach(a)
    const r = R(t) * k
    return [cx + Math.cos(a) * r, -10 + t * H, cz + Math.sin(a) * r]
  }
  g.grid(L.concreteWarm, N, M, (u, v) => pt(Math.round((1 - u) * N), Math.round(v * M), 1), [900, 400])
  g.grid(L.concreteDark, N, M, (u, v) => pt(Math.round(u * N), Math.round(v * M), 0.93), [900, 400])
  for (let i = 0; i < N; i++) g.poly(L.rubble, [pt(i, M, 1), pt(i, M, 0.93), pt(i + 1, M, 0.93), pt(i + 1, M, 1)])
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2
    const top = breach(a)
    const path: V[] = []
    for (let j = 0; j <= 8; j++) {
      const t = (j / 8) * top
      path.push([cx + Math.cos(a) * (R(t) + 2), -10 + t * H, cz + Math.sin(a) * (R(t) + 2)])
    }
    g.tube(L.concreteDark, path, 3.2, 5)
  }
  for (const t of [0.12, 0.3, 0.5, 0.7]) {
    let path: V[] = []
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2
      if (breach(a) > t + 0.02) path.push([cx + Math.cos(a) * (R(t) + 3), -10 + t * H, cz + Math.sin(a) * (R(t) + 3)])
      else {
        if (path.length > 1) g.tube(L.concrete, path, 4, 6)
        path = []
      }
    }
    if (path.length > 1) g.tube(L.concrete, path, 4, 6)
  }
  const ring = (r: number, y: number, from: number, to: number, tilt: number, thick: number, look: Look): void => {
    const n = Math.ceil((to - from) * 14)
    const path: V[] = []
    for (let i = 0; i <= n; i++) {
      const a = from + ((to - from) * i) / n
      path.push([cx + Math.cos(a) * r, y + Math.sin(a) * r * tilt, cz + Math.sin(a) * r])
    }
    g.tube(look, path, thick, 8)
  }
  for (let k = 0; k < 7; k++) {
    const a0 = k * 0.9 + 0.1
    const lift = k % 3 === 1 ? 30 + k * 6 : 0
    ring(270, 40 + lift, a0, a0 + 0.78, k % 3 === 1 ? 0.06 : 0, 16, L.concrete)
    ring(270, 58 + lift, a0 + 0.03, a0 + 0.75, k % 3 === 1 ? 0.06 : 0, 3, L.cyan)
    for (let s = 0; s < 4; s++) {
      const a = a0 + 0.1 + s * 0.2
      if (!lift)
        g.box(
          L.concreteDark,
          [cx + Math.cos(a) * 270 - 8, -20, cz + Math.sin(a) * 270 - 8],
          [cx + Math.cos(a) * 270 + 8, 40, cz + Math.sin(a) * 270 + 8],
          ['ny'],
        )
    }
  }
  for (let k = 0; k < 5; k++) {
    const a0 = k * 1.26
    ring(150, 300, a0, a0 + 0.95, 0.22, 9, L.steel)
    ring(150, 311, a0 + 0.05, a0 + 0.9, 0.22, 2.2, L.cyan)
  }
  for (let k = 0; k < 4; k++) ring(95, 400, k * 1.57 + 0.4, k * 1.57 + 1.5, -0.3, 6, L.concrete)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const bx = cx + Math.cos(a) * 215
    const bz = cz + Math.sin(a) * 215
    const top = 150 + d.range(0, 90)
    g.beam(L.concreteDark, [bx, -20, bz], [cx + Math.cos(a) * 185, top, cz + Math.sin(a) * 185], 16, 22)
    g.cyl(
      L.beacon,
      [cx + Math.cos(a) * 185, top, cz + Math.sin(a) * 185],
      [cx + Math.cos(a) * 185, top + 8, cz + Math.sin(a) * 185],
      4,
      3,
      6,
    )
  }
  g.cyl(L.concreteDark, [cx, -20, cz], [cx, 20, cz], 330, 320, 48)
  for (let i = 0; i < 14; i++) {
    const a = d.range(0, 6.28)
    const r = d.range(340, 460)
    const s = d.range(20, 50)
    g.at([cx + Math.cos(a) * r, -10, cz + Math.sin(a) * r], a, () =>
      g.box(L.concrete, [-s, 0, -s * 0.6], [s, d.range(20, 60), s * 0.6], ['ny']),
    )
  }
}

export function beyond(site: Site): void {
  const g = site.g
  const d = site.dice
  g.with({ mode: 'far', cast: false, grime: 0.6, room: -1 }, () => {
    const looks = [L.sand, L.concrete, L.ochre, L.greywall, L.worn, L.brick, L.rustwall]
    const spots: [number, number, number, number, number][] = [
      [-95, 40, 14, 30, 10],
      [-100, -10, 16, 24, 14],
      [-92, -55, 20, 14, 7],
      [96, 30, 14, 26, 8],
      [104, -20, 18, 30, 13],
      [95, -62, 16, 16, 9],
      [-50, 98, 30, 14, 11],
      [-20, 110, 16, 16, 16],
      [30, 100, 26, 14, 8],
      [62, 108, 16, 20, 12],
      [-60, -100, 24, 14, 9],
      [-30, -125, 18, 14, 12],
      [48, -104, 20, 12, 7],
      [75, -130, 16, 16, 14],
      [-95, -110, 20, 20, 18],
      [-140, 10, 20, 40, 20],
      [150, 60, 24, 30, 18],
      [140, -80, 20, 20, 22],
      [-130, 100, 30, 20, 12],
      [120, 130, 30, 20, 15],
      [-70, -170, 30, 16, 16],
    ]
    for (const [x, z, w, dd, h] of spots) shellBlock(site, x, z, w, dd, h, d.range(-0.15, 0.15), d.pick(looks))
    tower(site, -120, -70)
    tower(site, 125, 95)
    stackTower(site, -330, -260, 80, 32)
    stackTower(site, -380, -170, 70, 28)
    for (const [x, z] of [
      [180, -200],
      [-200, 160],
      [230, 20],
    ]) {
      g.cyl(L.brick, [x, height(x, z) - 2, z], [x, 70, z], 4, 2.4, 12)
      g.cyl(L.beacon, [x, 70, z], [x, 71.5, z], 1, 1, 6)
    }
    let prev: V | null = null
    for (let i = 0; i < 9; i++) {
      const z = -110 - i * 95
      const px = -110 - i * 4
      const y = height(px, z)
      lattice(site, px, y - 1, z, 32, 7, 1.5, L.steel, 0.35)
      g.beam(L.steel, [px - 8, y + 26, z], [px + 8, y + 26, z], 0.6)
      const now: V = [px, y + 26, z]
      if (prev) for (const o of [-7, 0, 7]) cable(site, [prev[0] + o, prev[1], prev[2]], [px + o, y + 26, z], 5, 0.12)
      prev = now
    }
    for (let i = 0; i < 26; i++) {
      const a = d.range(0, 6.28)
      const r = d.range(85, 170)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      if (Math.abs(x) < 10 || Math.max(Math.abs(x), Math.abs(z)) < 76) continue
      deadTree(site, x, z, d.range(5, 9), height(x, z), 'far')
    }
    g.with({ grime: 0 }, () => core(site))
  })
  const cliffs: [string, number, number, number][] = [
    ['cliff', -88, 70, 1.6],
    ['cliff', 90, 75, 1.5],
    ['cliff2', -84, -30, 1.8],
    ['cliff', 92, -95, 2],
    ['cliff2', 86, 0, 1.6],
    ['cliff', -80, -88, 1.7],
    ['cliff2', 20, 92, 1.5],
    ['cliff', -110, 120, 2.6],
    ['cliff2', -14, -100, 1.2],
    ['cliff', 120, -10, 2.4],
    ['cliff2', -120, 45, 2.5],
    ['cliff', 60, 130, 2.2],
  ]
  for (const [p, x, z, s] of cliffs) {
    const yaw = Math.atan2(-x, -z)
    site.put(p, [x, height(x, z) - 1.2 * s, z], yaw + d.range(-0.3, 0.3), { scale: s, solid: false, support: 'free' })
    site.props[site.props.length - 1].group = -2
  }
  for (let i = 0; i < 40; i++) {
    const a = d.range(0, 6.28)
    const r = d.range(100, 200)
    const x = Math.max(-200, Math.min(200, Math.cos(a) * r * 1.1))
    const z = Math.sin(a) * r * 1.1
    if (Math.max(Math.abs(x), Math.abs(z)) < 78 || Math.abs(x) < 12) continue
    site.put(d.pick(['boulder', 'boulder2']), [x, height(x, z) - 0.8, z], d.range(0, 6), {
      scale: d.range(1.5, 4),
      solid: false,
      support: 'free',
    })
    site.props[site.props.length - 1].group = -2
  }
  for (let i = 0; i < 500; i++) {
    const x = d.range(-130, 130)
    const z = d.range(-130, 130)
    if (Math.max(Math.abs(x), Math.abs(z)) < 71 || Math.abs(x) < 7) continue
    shrub(site, x, z, d.range(0.9, 1.8), height(x, z))
  }
}

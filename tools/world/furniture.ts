import { cell } from './decals.ts'
import { L } from './looks.ts'
import type { Look } from './looks.ts'
import type { V } from './math.ts'
import type { Site, Thing } from './site.ts'

export interface Piece {
  w: number
  h: number
  d: number
  make(site: Site): Thing
}

const O: V = [0, 0, 0]

function piece(
  label: string,
  w: number,
  h: number,
  d: number,
  surface: Look['surface'],
  draw: (s: Site) => void,
  solid = true,
): Piece {
  return {
    w,
    h,
    d,
    make: (s) =>
      s.made(label, 'furniture', O, 0, [w, h, d], () => {
        s.g.with({ mode: 'probe', cast: true, grime: 0.25 }, () => draw(s))
        if (label === 'control console') s.lamp('glow', [0, 1.35, 0.55], 0.3, [0.45, 1, 0.7], [0, 0, 1], 4)
        if (label === 'mainframe') s.lamp('glow', [0, 1.45, 0.7], 0.22, [1, 0.62, 0.3], [0, 0, 1], 4)
        if (solid) s.solid([-w / 2, 0, -d / 2], [w / 2, h, d / 2], surface)
      }),
  }
}

export function lockers(n: number, look: Look = L.teal): Piece {
  const w = n * 0.45
  return piece('lockers', w, 1.9, 0.5, 'metal', ({ g, dice }) => {
    g.box(L.dark, [-w / 2, 0, -0.25], [w / 2, 0.1, 0.22], ['ny'])
    g.soft(look, [-w / 2, 0.1, -0.25], [w / 2, 1.9, 0.23], 0.01)
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + i * 0.45
      g.with({ shade: dice.range(0.85, 1.1) }, () =>
        g.soft(look, [x + 0.015, 0.13, 0.23], [x + 0.435, 1.87, 0.25], 0.006, ['nz']),
      )
      for (let k = 0; k < 4; k++)
        g.box(L.black, [x + 0.12, 1.6 + k * 0.04, 0.25], [x + 0.33, 1.615 + k * 0.04, 0.253], ['nz'])
      g.box(L.steel, [x + 0.36, 0.95, 0.25], [x + 0.38, 1.1, 0.275], ['nz'])
      g.box(L.paper, [x + 0.17, 1.45, 0.25], [x + 0.28, 1.5, 0.253], ['nz'])
    }
  })
}

export function filing(n: number): Piece {
  const w = n * 0.48
  return piece('filing cabinets', w, 1.35, 0.62, 'metal', ({ g, dice }) => {
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + i * 0.48
      g.soft(L.grey, [x + 0.005, 0, -0.31], [x + 0.475, 1.35, 0.29], 0.01, ['ny'])
      for (let k = 0; k < 4; k++) {
        const y = 0.06 + k * 0.32
        const out = dice.chance(0.12) ? 0.2 : 0
        g.soft(L.grey, [x + 0.03, y, 0.29 - (out ? 0.3 : 0)], [x + 0.45, y + 0.3, 0.31 + out], 0.006)
        g.box(L.steel, [x + 0.17, y + 0.13, 0.31 + out], [x + 0.31, y + 0.15, 0.335 + out])
        g.box(L.paper, [x + 0.19, y + 0.2, 0.31 + out], [x + 0.29, y + 0.25, 0.313 + out], ['nz'])
      }
    }
  })
}

export function counter(w: number, top: Look = L.steel, body: Look = L.enamel): Piece {
  return piece('counter', w, 0.92, 0.7, 'metal', ({ g }) => {
    g.box(L.dark, [-w / 2 + 0.03, 0, -0.35], [w / 2 - 0.03, 0.1, 0.28], ['ny'])
    g.box(body, [-w / 2, 0.1, -0.35], [w / 2, 0.88, 0.32], ['py'])
    g.soft(top, [-w / 2 - 0.01, 0.88, -0.35], [w / 2 + 0.01, 0.92, 0.36], 0.01)
    const n = Math.max(1, Math.round(w / 0.6))
    for (let i = 0; i < n; i++) {
      const a = -w / 2 + (w * i) / n
      const b = a + w / n
      g.soft(body, [a + 0.02, 0.14, 0.32], [b - 0.02, 0.68, 0.335], 0.005, ['nz'])
      g.soft(body, [a + 0.02, 0.71, 0.32], [b - 0.02, 0.85, 0.335], 0.005, ['nz'])
      g.box(L.steel, [(a + b) / 2 - 0.08, 0.77, 0.335], [(a + b) / 2 + 0.08, 0.79, 0.355])
      g.box(L.steel, [b - 0.1, 0.5, 0.335], [b - 0.08, 0.62, 0.355])
    }
  })
}

export function workbench(w: number): Piece {
  return piece('workbench', w, 0.92, 0.8, 'wood', (s) => {
    const g = s.g
    g.soft(L.wood, [-w / 2, 0.84, -0.4], [w / 2, 0.92, 0.4], 0.01)
    for (const x of [-w / 2 + 0.08, w / 2 - 0.08])
      for (const z of [-0.32, 0.32]) g.box(L.steel, [x - 0.04, 0, z - 0.04], [x + 0.04, 0.84, z + 0.04], ['ny', 'py'])
    g.box(L.planks, [-w / 2 + 0.05, 0.2, -0.35], [w / 2 - 0.05, 0.24, 0.35])
    g.box(L.olive, [w / 2 - 0.7, 0.5, -0.3], [w / 2 - 0.15, 0.84, 0.36], ['py'])
    g.box(L.planks, [-w / 2, 0.92, -0.4], [w / 2, 1.9, -0.37], ['nz'])
    for (let i = 0; i < 9; i++) {
      const x = -w / 2 + 0.2 + (i * (w - 0.4)) / 8
      const l = s.dice.range(0.15, 0.4)
      g.box(i % 3 ? L.steel : L.red, [x - 0.015, 1.7 - l, -0.37], [x + 0.015, 1.7, -0.35], ['nz'])
      g.box(L.dark, [x - 0.05, 1.68, -0.37], [x + 0.05, 1.74, -0.33], ['nz'])
    }
    g.block(L.teal, [-w / 2 + 0.3, 1.0, 0.3], [0.16, 0.16, 0.22], 0.02)
  })
}

export function console_(w: number): Piece {
  return piece('control console', w, 1.25, 0.85, 'metal', (s) => {
    const g = s.g
    g.box(L.grey, [-w / 2, 0, -0.42], [w / 2, 0.75, 0.3], ['ny'])
    g.soft(L.dark, [-w / 2, 0.75, -0.1], [w / 2, 0.8, 0.42], 0.01)
    g.at([-w / 2, 0, 0], Math.PI / 2, () =>
      g.prism(
        L.grey,
        [
          [0.42, 0.75],
          [-0.1, 0.75],
          [-0.1, 0.82],
          [0.2, 1.25],
          [0.42, 1.25],
        ],
        w,
      ),
    )
    const slope = Math.atan2(0.43, 0.3)
    g.at(
      [0, 1.035, -0.05],
      0,
      () => {
        s.decal(cell('gauges'), [0, 0, 0.006], [1, 0, 0], w - 0.1, 0.46, 1)
        for (let i = 0; i < Math.floor(w * 5); i++) {
          const x = -w / 2 + 0.15 + i * 0.2
          g.box(s.dice.pick([L.amber, L.green, L.beacon, L.dark, L.dark]), [x, -0.24, 0], [x + 0.04, -0.21, 0.015])
        }
      },
      slope - Math.PI / 2,
    )
    for (let i = 0; i < Math.floor(w * 6); i++) {
      const x = -w / 2 + 0.12 + i * 0.16
      g.box(s.dice.pick([L.red, L.enamel, L.black, L.yellow]), [x, 0.8, 0.22], [x + 0.05, 0.83, 0.27], ['ny'])
    }
  })
}

export function mainframe(n: number): Piece {
  const w = n * 0.8
  return piece('mainframe', w, 2.0, 0.7, 'metal', ({ g, dice }) => {
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + i * 0.8
      g.soft(i % 2 ? L.enamel : L.grey, [x + 0.01, 0, -0.35], [x + 0.79, 2.0, 0.33], 0.015, ['ny'])
      g.box(L.dark, [x + 0.06, 1.0, 0.33], [x + 0.74, 1.85, 0.34], ['nz'])
      if (i % 2 === 0)
        for (const o of [0.24, 0.56]) {
          g.cyl(L.steel, [x + o, 1.55, 0.34], [x + o, 1.55, 0.36], 0.14, 0.14, 14)
          g.cyl(L.black, [x + o, 1.55, 0.36], [x + o, 1.55, 0.37], 0.05, 0.05, 8)
        }
      else
        for (let k = 0; k < 24; k++)
          g.box(
            dice.pick([L.amber, L.green, L.grey, L.grey, L.beacon]),
            [x + 0.12 + (k % 8) * 0.075, 1.3 + Math.floor(k / 8) * 0.12, 0.34],
            [x + 0.15 + (k % 8) * 0.075, 1.33 + Math.floor(k / 8) * 0.12, 0.35],
            ['nz'],
          )
      for (let k = 0; k < 6; k++)
        g.box(L.dark, [x + 0.12, 0.2 + k * 0.08, 0.33], [x + 0.68, 0.23 + k * 0.08, 0.335], ['nz'])
      g.box(L.teal, [x + 0.01, 1.88, 0.33], [x + 0.79, 1.96, 0.34], ['nz'])
    }
  })
}

export function radiator(w = 1.2): Piece {
  return piece(
    'radiator',
    w,
    0.75,
    0.2,
    'metal',
    ({ g }) => {
      const n = Math.round(w / 0.08)
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * (w / n)
        g.box(L.enamel, [x - 0.025, 0.15, -0.08], [x + 0.025, 0.75, 0.08])
      }
      for (const y of [0.2, 0.7]) g.cyl(L.enamel, [-w / 2 - 0.05, y, 0], [w / 2 + 0.05, y, 0], 0.025, 0.025, 6)
      g.cyl(L.rust, [w / 2 + 0.05, 0, 0], [w / 2 + 0.05, 0.2, 0], 0.02, 0.02, 6)
      for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) g.box(L.enamel, [x - 0.02, 0, -0.05], [x + 0.02, 0.15, 0.05])
    },
    false,
  )
}

export function mattress(s: Site, bed: Thing, at: V, yaw: number): void {
  const g = s.g
  const cover = s.dice.pick([L.blanket, L.blanketRed, L.canvas])
  s.made(
    'bedding',
    'furniture',
    [at[0], at[1] + 0.42, at[2]],
    yaw,
    [0.82, 0.25, 1.9],
    () =>
      g.with({ mode: 'probe', cast: true, grime: 0.1 }, () => {
        g.soft(L.linen, [-0.4, 0, -0.93], [0.4, 0.14, 0.93], 0.05)
        g.soft(cover, [-0.43, 0.02, -0.35], [0.43, 0.17, 0.95], 0.05)
        g.soft(L.linen, [-0.28, 0.13, -0.85], [0.28, 0.24, -0.5], 0.05)
      }),
    'on',
    bed.id,
  )
}

export function pallet(s: Site, w = 1.2, d = 1.0): void {
  const g = s.g
  for (const x of [-w / 2 + 0.05, 0, w / 2 - 0.05])
    g.box(L.planks, [x - 0.05, 0, -d / 2], [x + 0.05, 0.1, d / 2], ['ny'])
  for (let i = 0; i < 6; i++) {
    const z = -d / 2 + (i * (d - 0.12)) / 5
    g.box(L.planks, [-w / 2, 0.1, z], [w / 2, 0.13, z + 0.12])
  }
}

export function bigCrate(s: Site, w: number, h: number, d: number): void {
  const g = s.g
  g.with({ shade: s.dice.range(0.8, 1.2) }, () => {
    g.box(L.planks, [-w / 2 + 0.02, 0.02, -d / 2 + 0.02], [w / 2 - 0.02, h - 0.02, d / 2 - 0.02], ['ny'])
    const e = 0.08
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) g.block(L.wood, [sx * (w / 2 - e / 2), h / 2, sz * (d / 2 - e / 2)], [e, h, e])
    for (const y of [e / 2, h - e / 2]) {
      for (const sz of [-1, 1]) g.block(L.wood, [0, y, sz * (d / 2 - e / 2)], [w - 2 * e, e, e])
      for (const sx of [-1, 1]) g.block(L.wood, [sx * (w / 2 - e / 2), y, 0], [e, e, d - 2 * e])
    }
    for (const sz of [-1, 1])
      g.beam(L.wood, [-w / 2 + e, e, sz * (d / 2 - 0.02)], [w / 2 - e, h - e, sz * (d / 2 - 0.02)], 0.03, 0.08)
  })
}

export function wallShelf(s: Site, x: number, y: number, z: number, w: number): void {
  const g = s.g
  g.box(L.wood, [x - w / 2, y - 0.03, z - 0.28], [x + w / 2, y, z], ['pz'])
  for (const o of [-w / 2 + 0.15, w / 2 - 0.15]) g.beam(L.dark, [x + o, y - 0.25, z], [x + o, y - 0.03, z - 0.24], 0.02)
  let c = x - w / 2 + 0.05
  while (c < x + w / 2 - 0.15) {
    const r = s.dice.range(0.035, 0.07)
    const h = s.dice.range(0.1, 0.26)
    const lk = s.dice.pick([L.enamel, L.teal, L.rust, L.olive, L.woodDark, L.red, L.grey])
    if (s.dice.chance(0.6)) g.cyl(lk, [c + r, y, z - 0.14], [c + r, y + h, z - 0.14], r, r * s.dice.range(0.6, 1), 8)
    else g.box(lk, [c, y, z - 0.24], [c + r * 2, y + h, z - 0.06], ['ny'])
    c += r * 2 + s.dice.range(0.02, 0.15)
  }
}

export function dishes(s: Site, at: V): void {
  const g = s.g
  const [x, y, z] = at
  g.lathe(
    L.enamel,
    [x, y, z],
    [
      [0.001, 0.002],
      [0.08, 0.002],
      [0.12, 0.02],
      [0.115, 0.022],
      [0.07, 0.008],
      [0.001, 0.008],
    ],
    12,
  )
  const cx = x + 0.18
  g.lathe(
    s.dice.pick([L.enamel, L.teal, L.red]),
    [cx, y, z + 0.05],
    [
      [0.035, 0],
      [0.04, 0.09],
      [0.036, 0.09],
      [0.032, 0.01],
      [0.001, 0.01],
    ],
    10,
  )
}

export function bottles(s: Site, at: V, n: number): void {
  for (let i = 0; i < n; i++) {
    const h = s.dice.range(0.12, 0.28)
    const r = s.dice.range(0.03, 0.05)
    s.g.lathe(
      s.dice.pick([L.woodDark, L.teal, L.enamel, L.olive]),
      [at[0] + i * 0.12, at[1], at[2] + s.dice.range(-0.04, 0.04)],
      [
        [r, 0],
        [r, h * 0.65],
        [r * 0.35, h * 0.85],
        [r * 0.35, h],
        [0.001, h],
      ],
      8,
    )
  }
}

export function stack(s: Site, at: V): void {
  let y = at[1]
  const n = 2 + s.dice.int(4)
  for (let i = 0; i < n; i++) {
    const h = s.dice.range(0.03, 0.06)
    const lk = s.dice.pick([L.red, L.teal, L.olive, L.woodDark, L.dadoOchre, L.grey])
    s.g.at([at[0], y, at[2]], s.dice.range(-0.4, 0.4), () => {
      s.g.box(lk, [-0.11, 0, -0.15], [0.11, h, 0.15], ['ny'])
      s.g.box(L.paper, [-0.1, 0.006, -0.14], [0.113, h - 0.006, 0.14], ['ny', 'py'])
    })
    y += h
  }
}

export function vessel(h = 2.2, r = 0.55): Piece {
  return piece('pressure vessel', r * 2, h, r * 2, 'metal', (s) => {
    const g = s.g
    g.lathe(
      L.steel,
      O,
      [
        [0.001, 0.3],
        [r * 0.7, 0.35],
        [r, 0.6],
        [r, h - 0.4],
        [r * 0.7, h - 0.12],
        [0.1, h],
        [0.001, h],
      ],
      18,
    )
    for (const y of [0.7, h - 0.5]) g.cyl(L.dark, [0, y, 0], [0, y + 0.06, 0], r + 0.02, r + 0.02, 18)
    for (const a of [0.5, 2.6, 4.7])
      g.cyl(
        L.dark,
        [Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8],
        [Math.cos(a) * r * 0.8, 0.5, Math.sin(a) * r * 0.8],
        0.04,
        0.04,
        6,
      )
    g.box(L.cyan, [-0.05, 0.9, r - 0.01], [0.05, h - 0.7, r + 0.015])
    g.cyl(L.rust, [0, h, 0], [0, 3.6, 0], 0.06, 0.06, 8)
    g.cyl(L.enamel, [0.25, 1.4, r - 0.08], [0.27, 1.4, r + 0.02], 0.08, 0.08, 10)
    s.lamp('glow', [0, 1.3, r + 0.5], 0.35, [0.5, 0.9, 1], [0, 0, 1], 4)
  })
}

export function bookRow(s: Site, at: V, w: number): void {
  let x = at[0] - w / 2
  while (x < at[0] + w / 2 - 0.05) {
    const t = s.dice.range(0.025, 0.06)
    const h = s.dice.range(0.17, 0.25)
    const d = s.dice.range(0.13, 0.18)
    const lk = s.dice.pick([L.red, L.teal, L.olive, L.woodDark, L.dadoOchre, L.grey, L.wood, L.dadoRust])
    s.g.with({ shade: s.dice.range(0.6, 1.1) }, () =>
      s.g.box(lk, [x, at[1], at[2] - d / 2], [x + t - 0.003, at[1] + h, at[2] + d / 2], ['ny']),
    )
    x += t
  }
}

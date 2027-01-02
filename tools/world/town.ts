import { along, build, SLAB } from './building.ts'
import type { Built, Face, Rect, RoomSpec, Shell, Style } from './building.ts'
import { aspect, cell } from './decals.ts'
import { dress } from './dress.ts'
import { L } from './looks.ts'
import type { Look } from './looks.ts'
import type { V } from './math.ts'
import { awning, chimney, drainpipe, flightLength, landing, lattice, railing, sconce, stairs, vent } from './parts.ts'
import type { Site } from './site.ts'
import { bay, door, gap, spans, win } from './walls.ts'
import type { Band, Fill, Hole } from './walls.ts'

const one = (look: Look): Band[] => [{ to: 99, look }]
const dado = (low: Look, high: Look = L.cream, at = 1.3): Band[] => [
  { to: at, look: low },
  { to: 99, look: high },
]

const BASE: Style = {
  outer: one(L.sand),
  inner: dado(L.dadoTeal),
  floor: L.terrazzo,
  ceiling: L.ceiling,
  trim: L.trimLight,
  frame: L.frame,
  door: L.frameTeal,
  reveal: L.trim,
  skirt: L.woodDark,
  plinth: 0.5,
  thick: 0.3,
  beams: L.ceiling,
}
const style = (s: Partial<Style>): Style => ({ ...BASE, ...s })

function inner(w: number, d: number, t = 0.3): Rect {
  return [-w / 2 + t, -d / 2 + t, w / 2 - t, d / 2 - t]
}
const room = (name: string, kind: string, rect: Rect, more: Partial<RoomSpec> = {}): RoomSpec => ({
  name,
  kind,
  rect,
  ...more,
})
const row = (at: number[], fills: string, w = 1.5, y0 = 1.0, y1 = 2.5, bars = 1): Hole[] =>
  at.map((a, i) =>
    win(a, ({ g: 'glass', o: 'open', b: 'board' } as Record<string, Fill>)[fills[i % fills.length]], w, y0, y1, bars),
  )

function sign(
  site: Site,
  b: Built,
  face: Face,
  c: number,
  y: number,
  name: string,
  w: number,
  plate = true,
  out = 0,
): void {
  const sh = b.shell
  b.side(face, 0, () => {
    const x = along(face, sh.w, sh.d, c)
    const h = w * aspect(name)
    if (!out)
      site.fixtures.push(
        site.bounds([x - w / 2 - 0.05, y - h / 2 - 0.05, -0.1], [x + w / 2 + 0.05, y + h / 2 + 0.05, 0.3]),
      )
    if (plate)
      site.g.with({ mode: 'probe', cast: false }, () =>
        site.g.soft(
          L.dark,
          [x - w / 2 - 0.04, y - h / 2 - 0.04, out],
          [x + w / 2 + 0.04, y + h / 2 + 0.04, out + 0.05],
          0.01,
          out ? [] : ['nz'],
        ),
      )
    site.decal(cell(name), [x, y, out + (plate ? 0.056 : 0.01)], [1, 0, 0], w, h, plate ? 1 : 0.85)
  })
}

function onFace(site: Site, b: Built, face: Face, c: number, fn: (x: number) => void, y = 0): void {
  b.side(face, y, () => site.g.with({ base: y, room: -1 }, () => fn(along(face, b.shell.w, b.shell.d, c))))
}

function weather(site: Site, b: Built): void {
  const sh = b.shell
  const d = site.dice
  sh.storeys.forEach((s, k) => {
    for (const face of ['n', 's', 'e', 'w'] as Face[])
      b.side(face, b.levels[k], (length) => {
        const holes = (s.holes[face] ?? []).map((h) => ({ ...h, at: along(face, sh.w, sh.d, h.at) }))
        for (const [a, e] of spans(length, holes, 0.3, s.h, 0.3, length - 0.3, 0.15)) {
          const w = e - a
          if (w < 0.9) continue
          const x = (a + e) / 2
          const pick = d.next()
          if (pick < 0.3)
            site.decal(
              cell(d.pick(['crack1', 'crack2'])),
              [x, d.range(1.2, 2.2), 0.008],
              [1, 0, 0],
              Math.min(w, 1.6),
              Math.min(w, 1.6),
              0.8,
            )
          else if (pick < 0.5)
            site.decal(cell('patch'), [x, d.range(1, 2), 0.008], [1, 0, 0], Math.min(w, 1.8), Math.min(w, 1.8), 0.8)
          else if (pick < 0.62 && k === 0) {
            const name = d.pick(['poster1', 'poster2', 'poster3', 'poster4'])
            site.decal(cell(name), [x, 1.6, 0.01], [1, 0, 0], 0.7, 0.7 * aspect(name), 0.95)
          } else if (pick < 0.72 && k === 0) site.decal(cell('vent'), [x, 2.3, 0.01], [1, 0, 0], 0.6, 0.6, 1)
          if (k === 0) site.decal(cell('grime'), [x, sh.style.plinth + 0.4, 0.007], [1, 0, 0], Math.min(w, 4), 0.9, 0.7)
          if (d.chance(0.6)) site.decal(cell('leak3'), [x, s.h - 0.75, 0.009], [1, 0, 0], Math.min(w, 2.4), 1.3, 0.6)
        }
        for (const h of holes)
          if (k === 0 && h.fill === 'door' && s.h - h.y1 > 0.5 && (face === 'e' || face === 'w' || d.chance(0.3)))
            site.g.with({ room: -1 }, () => sconce(site, h.at + h.w / 2 + 0.45, 2.3, 0, 0.5))
      })
  })
  for (const face of ['n', 's'] as Face[])
    b.side(face, 0, (length) => {
      const holes = sh.storeys.flatMap((s) =>
        (s.holes[face] ?? []).map((h) => ({ ...h, at: along(face, sh.w, sh.d, h.at) })),
      )
      for (const x of [0.45, length - 0.45])
        if (!holes.some((h) => Math.abs(h.at - x) < h.w / 2 + 0.3)) drainpipe(site, x, b.top - 0.2)
    })
}

function perchAt(site: Site, b: Built, face: Face, c: number, level = 0): void {
  const sh = b.shell
  const y = b.levels[level]
  const inset = sh.style.thick + 0.9
  const p: Record<Face, [V, V]> = {
    n: [
      [c, y, -sh.d / 2 + inset],
      [c, y, -60],
    ],
    s: [
      [c, y, sh.d / 2 - inset],
      [c, y, 60],
    ],
    e: [
      [sh.w / 2 - inset, y, c],
      [60, y, c],
    ],
    w: [
      [-sh.w / 2 + inset, y, c],
      [-60, y, c],
    ],
  }
  const [at, to] = p[face]
  b.run(() => {
    site.spot('perch', at, to)
    site.reserve([at[0] - 0.7, y, at[2] - 0.7], [at[0] + 0.7, y + 2, at[2] + 0.7])
  })
}

function finish(site: Site, b: Built): Built {
  weather(site, b)
  dress(site, b)
  return b
}

export function guard(site: Site, x = -12.5, z = 41): Built {
  const w = 7
  const d = 6.4
  const b = build(site, {
    name: 'guard post',
    x,
    z,
    w,
    d,
    roof: 'flat',
    parapet: 0.45,
    style: style({
      outer: dado(L.brick, L.pale, 1.0),
      inner: dado(L.dadoOlive),
      floor: L.lino,
      beams: null,
      plinth: 0.3,
    }),
    storeys: [
      {
        h: 3.1,
        holes: {
          e: [win(-1.2, 'glass', 2.0, 1.0, 2.4, 2), door(1.5)],
          n: [win(0.5, 'glass', 2.2, 1.0, 2.4, 2)],
          s: [win(-0.8, 'open', 1.6)],
          w: [door(-0.5)],
        },
        rooms: [room('office', 'guard', inner(w, d))],
      },
    ],
  })
  onFace(site, b, 'e', 0, (x) => awning(site, x, 2.75, 6.8, 1.8, L.trim, false))
  sign(site, b, 'e', 0, 3.55, 'guard', 3.2)
  sign(site, b, 's', 1.8, 1.9, 'halt', 1.6, false)
  b.run(() => {
    vent(site, -1.5, b.top, 1, 0.7)
    site.g.with({ mode: 'probe' }, () => {
      site.g.cyl(L.steel, [2, b.top, -2], [2, b.top + 4, -2], 0.04, 0.02, 6)
      site.g.cyl(L.beacon, [2, b.top + 4, -2], [2, b.top + 4.15, -2], 0.07, 0.05, 8)
    })
  })
  perchAt(site, b, 'n', 0.5)
  return finish(site, b)
}

function dorm(site: Site): Built {
  const w = 12
  const d = 20
  const [x0, z0, x1, z1] = inner(w, d)
  const b = build(site, {
    name: 'dormitory',
    x: -17,
    z: 20,
    w,
    d,
    roof: 'gable',
    pitch: 2.6,
    eave: 1.2,
    roofLook: L.ironRust,
    style: style({
      outer: one(L.ochre),
      inner: dado(L.dadoTeal),
      floor: L.boards,
      beams: L.woodDark,
      frame: L.frame,
      door: L.wood,
    }),
    storeys: [
      {
        h: 3.3,
        holes: {
          e: [...row([-7, -3.5, 3.5, 7], 'gogg'), door(0, 1.8)],
          w: [...row([-7, -3.5, 6.5], 'obg'), door(2.5)],
          n: [win(-2.5, 'glass'), win(2.5, 'open')],
          s: [win(-2.5, 'open'), door(2.2)],
        },
        parts: [{ axis: 'x', at: 4.6, from: x0, to: x1, holes: [door(-1.5, 1.8)] }],
        rooms: [
          room('bunk hall', 'bunks', [x0, z0, x1, 4.5]),
          room('common room', 'lounge', [x0, 4.7, x1, z1], { walls: dado(L.dadoOchre) }),
        ],
      },
    ],
  })
  onFace(site, b, 'e', 0, (x) => awning(site, x, 2.95, 3.2, 1.5, L.canvas))
  sign(site, b, 'e', 1.95, 2.0, 'dorm', 1.3)
  sign(site, b, 's', -0.2, 2.0, 'dorm', 1.8)
  b.run(() => {
    site.g.with({ mode: 'map', density: 0.4 }, () =>
      site.g.box(L.brick, [-3, b.top, -5], [-2, b.top + 3.6, -4], ['ny']),
    )
    site.ledge([-3, b.top, -5], [-2, b.top + 3.75, -4], 'concrete')
    site.g.with({ mode: 'probe' }, () =>
      site.g.soft(L.trimDark, [-3.1, b.top + 3.6, -5.1], [-1.9, b.top + 3.75, -3.9], 0.02),
    )
  })
  return finish(site, b)
}

function admin(site: Site): Built {
  const w = 16
  const d = 22
  const [x0, z0, x1, z1] = inner(w, d)
  const H = 3.3
  const rise = H + SLAB
  const run = flightLength(rise)
  const sx = x0 + 0.9
  const sz = 3.2
  const well: Rect = [x0, sz - run, x0 + 1.9, sz]
  const st = style({
    outer: one(L.sand),
    inner: dado(L.dadoTeal, L.cream, 1.4),
    floor: L.terrazzo,
    trim: L.trimLight,
    frame: L.frameTeal,
    beams: L.ceiling,
    plinth: 0.7,
  })
  const b = build(site, {
    name: 'administration',
    x: -23,
    z: -9,
    w,
    d,
    roof: 'flat',
    parapet: 0.9,
    style: st,
    storeys: [
      {
        h: H,
        holes: {
          e: [...row([-8, -5, 5, 8], 'gogg', 1.6, 1.0, 2.7), door(0, 2.4, 1, 2.7)],
          w: [...row([-8, 7.5], 'go', 1.6, 1.0, 2.7), door(-4.2)],
          n: [...row([-4.5, 4.5], 'gb', 1.6, 1.0, 2.7), door(0.5)],
          s: [...row([-4.5, 4], 'og', 1.6, 1.0, 2.7), door(-0.5)],
        },
        parts: [
          { axis: 'x', at: 5.2, from: x0, to: x1, holes: [door(-3), gap(3, 2.4)] },
          { axis: 'z', at: 1.5, from: z0, to: -3.5, holes: [door(-7)] },
          { axis: 'x', at: -3.4, from: 1.4, to: x1, holes: [door(4.5)] },
        ],
        rooms: [
          room('lobby', 'lobby', [x0, -3.3, x1, 5.1]),
          room('stair hall', 'empty', [x0, z0, 1.4, -3.3]),
          room('records', 'archive', [1.6, z0, x1, -3.5], { floor: L.lino, walls: dado(L.dadoGrey) }),
          room('registry', 'office', [x0, 5.3, x1, z1], { floor: L.boards, walls: dado(L.dadoRust) }),
        ],
      },
      {
        h: H,
        well,
        holes: {
          e: [...row([-8, -5, 5, 8], 'ogog', 1.6, 1.0, 2.7), door(-1.2, 1.6), door(1.6, 1.6)],
          w: row([-8, -5, 1, 7.5], 'gobo', 1.6, 1.0, 2.7),
          n: row([-4.5, 0, 4.5], 'ogo', 1.6, 1.0, 2.7),
          s: row([-4.5, 0, 4.5], 'gog', 1.6, 1.0, 2.7),
        },
        parts: [
          { axis: 'x', at: 5.2, from: x0, to: x1, holes: [door(-4), door(4)] },
          { axis: 'x', at: -4.2, from: x0, to: x1, holes: [door(-5.5), gap(3.5, 2.4)] },
        ],
        rooms: [
          room('upper hall', 'hall', [x0, -4.1, x1, 5.1]),
          room('planning', 'meeting', [x0, z0, x1, -4.3], { floor: L.boards, walls: dado(L.dadoOchre) }),
          room('director', 'office', [x0, 5.3, x1, z1], { floor: L.boards, walls: dado(L.dadoRust) }),
        ],
      },
    ],
  })
  b.run(() => {
    const g = site.g
    const hall = b.spaces[0].zone
    g.with({ room: hall }, () => stairs(site, { at: [sx, 0, sz], yaw: 0, rise, width: 1.7, rails: [false, true] }))
    g.with({ room: b.spaces[4].zone, base: rise }, () => {
      railing(site, [well[2], rise, well[1] + 0.3], [well[2], rise, well[3]])
      railing(site, [well[0], rise, well[3]], [well[2], rise, well[3]])
    })
    const by0 = rise
    landing(site, [w / 2, by0 - 0.25, -4], [w / 2 + 2.4, by0, 4.4], L.trimLight, false)
    g.with({ mode: 'map', density: 0.6, base: by0 }, () => {
      site.wall(L.concreteWarm, [w / 2 + 2.25, by0, -4], [w / 2 + 2.4, by0 + 1.05, 4.4], ['ny'])
      site.wall(L.concreteWarm, [w / 2, by0, -4], [w / 2 + 2.25, by0 + 1.05, -3.85], ['ny'])
      site.wall(L.concreteWarm, [w / 2, by0, 4.25], [w / 2 + 2.25, by0 + 1.05, 4.4], ['ny'])
    })
    g.with({ mode: 'probe', cast: false }, () =>
      g.soft(L.trimLight, [w / 2 + 2.2, by0 + 1.05, -4.05], [w / 2 + 2.45, by0 + 1.12, 4.45], 0.02),
    )
    for (const z of [-3.7, 4.1])
      g.with({ mode: 'map', density: 0.6, grime: 1 }, () =>
        site.wall(L.concreteWarm, [w / 2 + 1.95, 0, z - 0.2], [w / 2 + 2.35, by0 - 0.25, z + 0.2], ['ny', 'py']),
      )
    site.decal(cell('admin'), [w / 2 + 2.41, by0 + 0.52, 0.2], [0, 0, -1], 3.6, 0.9, 1)
    site.spot('perch', [w / 2 + 1.5, by0, -2.5], [40, by0, -30])
    site.spot('perch', [w / 2 + 1.5, by0, 3], [40, by0, 30])
    site.spot('roam', [w / 2 + 1.2, by0, 0.2], [40, by0, 0])
    g.with({ mode: 'map', density: 0.4 }, () => g.box(L.concreteWarm, [-5, b.top, -3], [-1, b.top + 2.8, 3], ['ny']))
    g.with({ mode: 'probe' }, () => {
      g.soft(L.trimLight, [-5.15, b.top + 2.8, -3.15], [-0.85, b.top + 3.0, 3.15], 0.03)
      site.ledge([-5, b.top, -3], [-1, b.top + 3, 3], 'concrete')
      site.ledge([2.45, b.top, -6.55], [3.55, b.top + 4.5, -5.45], 'metal', 'move')
      site.ledge([0.7, b.top + 1.2, 4.7], [3.3, b.top + 3.4, 7.3], 'metal')
      site.ledge([1.3, b.top + 3.4, 5.3], [2.7, b.top + 3.8, 6.7], 'metal')
      lattice(site, 3, b.top, -6, 9, 1.2, 0.3, L.red, 0.05)
      g.cyl(L.beacon, [3, b.top + 9, -6], [3, b.top + 9.3, -6], 0.12, 0.1, 8)
      for (let i = 0; i < 6; i++)
        g.cyl(
          L.steel,
          [2 + Math.cos(i * 1.047) * 1.2, b.top, 6 + Math.sin(i * 1.047) * 1.2],
          [2 + Math.cos(i * 1.047) * 1.2, b.top + 1.2, 6 + Math.sin(i * 1.047) * 1.2],
          0.06,
          0.06,
          6,
        )
      g.lathe(
        L.rust,
        [2, b.top + 1.2, 6],
        [
          [0.001, 0],
          [1.5, 0],
          [1.5, 2.2],
          [0.2, 2.8],
          [0.001, 2.8],
        ],
        16,
      )
    })
    vent(site, 5, b.top, 0)
    vent(site, -4, b.top, 7)
    site.decal(cell('meridian'), [0, b.top + 0.52, d / 2 + 0.012], [1, 0, 0], 3.8, 0.7, 0.9)
  })
  perchAt(site, b, 'e', -8, 1)
  perchAt(site, b, 'e', 8, 1)
  perchAt(site, b, 's', 0, 1)
  perchAt(site, b, 'n', -4.5, 1)
  return finish(site, b)
}

function lab(site: Site): Built {
  const w = 16
  const d = 20
  const [x0, z0, x1, z1] = inner(w, d)
  const H = 3.6
  const top = H + SLAB
  const run = flightLength(top)
  const b = build(site, {
    name: 'laboratory',
    x: 25,
    z: -6,
    w,
    d,
    roof: 'deck',
    parapet: 1.05,
    roofLook: L.slab,
    roofGaps: { s: [[-3.5, 2.0]] },
    style: style({
      outer: dado(L.concrete, L.pale, 1.0),
      inner: dado(L.walltile, L.white, 1.6),
      floor: L.tile,
      frame: L.grey,
      door: L.grey,
      skirt: L.trimDark,
      beams: L.white,
      plinth: 0.4,
    }),
    storeys: [
      {
        h: H,
        holes: {
          w: [...row([-6.5, -3, 4, 7.2], 'gogg', 2.2, 1.1, 2.8, 2), door(0.6, 2.0, 1, 2.6)],
          n: [...row([-4.5, 4.5], 'go', 2.2, 1.1, 2.8, 2), door(0)],
          e: [...row([-6, 0, 6], 'obo', 2.2, 1.1, 2.8, 2), door(3)],
          s: [win(3.5, 'glass', 2.2, 1.1, 2.8, 2), door(6.2)],
        },
        parts: [
          { axis: 'x', at: 2.4, from: x0, to: x1, holes: [door(-4, 1.8), gap(4, 2.4)] },
          { axis: 'z', at: 1.5, from: z0, to: 2.3, holes: [door(-4, 1.8)] },
        ],
        rooms: [
          room('test floor', 'lab', [x0, z0, 1.4, 2.3]),
          room('control', 'control', [1.6, z0, x1, 2.3], { floor: L.lino, walls: dado(L.dadoGrey, L.white) }),
          room('preparation', 'lab', [x0, 2.5, x1, z1]),
        ],
      },
    ],
  })
  b.run(() => {
    const g = site.g
    const z = d / 2 + 0.95
    stairs(site, {
      at: [-2.5 + run, 0, z],
      yaw: Math.PI / 2,
      rise: top,
      width: 1.7,
      open: true,
      look: L.steel,
      rails: [true, false],
    })
    landing(site, [-4.7, top - 0.2, d / 2], [-2.5, top, d / 2 + 1.85], L.steel)
    railing(site, [-4.7, top, d / 2 + 1.8], [-2.5, top, d / 2 + 1.8])
    railing(site, [-4.65, top, d / 2], [-4.65, top, d / 2 + 1.8])
    g.with({ mode: 'map', density: 0.4, base: top }, () =>
      site.wall(L.concrete, [2, top, -7], [6, top + 2.6, -3], ['ny']),
    )
    g.with({ mode: 'probe', base: top }, () => {
      g.soft(L.trim, [1.9, top + 2.6, -7.1], [6.1, top + 2.75, -2.9], 0.03)
      g.box(L.grey, [1.97, top, -5.6], [2.0, top + 2.1, -4.4])
      g.at([4, top + 2.75, -5], 0.6, () => {
        g.cyl(L.steel, [0, 0, 0], [0, 1.2, 0], 0.12, 0.1, 8)
        g.at(
          [0, 1.4, 0],
          0,
          () => {
            g.lathe(
              L.enamel,
              [0, 0, 0],
              [
                [0.001, 0],
                [0.8, 0.12],
                [1.5, 0.45],
                [1.9, 0.8],
              ],
              18,
            )
            g.lathe(
              L.enamel,
              [0, 0.02, 0],
              [
                [1.9, 0.8],
                [1.5, 0.45],
                [0.8, 0.12],
                [0.001, 0],
              ],
              18,
            )
            g.cyl(L.dark, [0, 0, 0], [0, 1.3, 0], 0.03, 0.03, 5)
          },
          -0.9,
        )
      })
      g.cyl(L.steel, [-3, top + 0.5, -6], [2, top + 0.5, -6], 0.3, 0.3, 10)
      g.cyl(L.steel, [-3, top + 0.5, -6], [-3, top, -6], 0.3, 0.3, 10)
    })
    site.solid([-3.3, top, -6.3], [2, top + 0.8, -5.7], 'metal')
    for (const [x, zz] of [
      [4, 4],
      [5.5, 6.5],
      [-1, 1],
    ]) {
      vent(site, x, top, zz, 1.2)
      site.solid([x - 0.6, top, zz - 0.6], [x + 0.6, top + 1.2, zz + 0.6], 'concrete')
    }
    chimney(site, 6.5, top, 0, 4, 0.25)
    site.spot('perch', [-w / 2 + 1.1, top, -5], [-60, top, -8])
    site.spot('perch', [-w / 2 + 1.1, top, 5], [-60, top, 30])
    site.spot('perch', [0, top, -d / 2 + 1.1], [-10, top, -60])
    site.spot('roam', [-2, top, 4], [-20, top, 4])
    site.spot('cover', [4, top, 5.4], [4, top, -20])
  })
  onFace(site, b, 'w', 0.6, (x) => awning(site, x, 2.95, 3.4, 1.6, L.trim, false))
  sign(site, b, 'w', -3, top + 0.55, 'lab', 3.2)
  sign(site, b, 'w', 0.6, top + 0.55, 'contain', 2.4, false)
  onFace(site, b, 'w', 0, () =>
    site.g.with({ mode: 'map', density: 0.3 }, () => {
      for (const c of [-9.8, -4.75, -1.2, 2.4, 5.6, 9.8]) {
        const x = along('w', w, d, c)
        site.g.box(L.concreteWarm, [x - 0.15, 0, -0.02], [x + 0.15, top + 1.1, 0.35], ['nz', 'ny'])
        site.fixtures.push(site.bounds([x - 0.15, 0, -0.1], [x + 0.15, top + 1.1, 0.35]))
      }
    }),
  )
  return finish(site, b)
}

function canteen(site: Site): Built {
  const w = 14
  const d = 15
  const [x0, z0, x1, z1] = inner(w, d)
  const b = build(site, {
    name: 'canteen',
    x: 17,
    z: 28,
    w,
    d,
    roof: 'shed',
    pitch: 1.8,
    eave: 1.3,
    roofLook: L.iron,
    style: style({
      outer: dado(L.brick, L.wornWarm, 1.0),
      inner: dado(L.dadoOchre),
      floor: L.terrazzo,
      frame: L.frame,
      door: L.wood,
      beams: L.wood,
      plinth: 0.3,
    }),
    storeys: [
      {
        h: 3.5,
        holes: {
          w: [...row([-5, -1.8, 5], 'ggo', 2.2, 1.0, 2.7, 2), door(1.6, 2.0)],
          s: [...row([-4, 0], 'og', 2.0, 1.0, 2.7, 2), door(4.5)],
          n: [...row([-4.5, 0.5], 'go', 2.0, 1.0, 2.7, 2), door(4.8)],
          e: [win(-3, 'open', 1.6, 1.3, 2.6), win(3.5, 'board', 1.6, 1.3, 2.6)],
        },
        parts: [
          { axis: 'z', at: 2.6, from: z0, to: z1, holes: [door(-4.5), win(0.5, 'open', 3.0, 1.0, 2.2, 0), door(4.8)] },
        ],
        rooms: [
          room('dining hall', 'dining', [x0, z0, 2.5, z1]),
          room('kitchen', 'kitchen', [2.7, z0, x1, z1], { floor: L.tile, walls: dado(L.walltile, L.white, 1.6) }),
        ],
      },
    ],
  })
  onFace(site, b, 'w', -3.4, (x) => awning(site, x, 3.2, 5.8, 1.6, L.tarp))
  onFace(site, b, 'w', 1.6, (x) => awning(site, x, 3.0, 2.8, 1.4, L.tarp))
  onFace(site, b, 's', -2, (x) => awning(site, x, 3.2, 6.4, 1.4, L.tarp))
  sign(site, b, 'w', 1.6, 4.6, 'canteen', 3.6)
  sign(site, b, 's', 2.2, 1.9, 'canteen', 1.8)
  b.run(() => {
    chimney(site, 5, b.top, -2, 4.5, 0.3)
    chimney(site, 5, b.top, 3, 3.8, 0.22)
  })
  return finish(site, b)
}

export function works(site: Site, x = 18, z = -37): Built {
  const w = 16
  const d = 16
  const [x0, z0, x1, z1] = inner(w, d)
  const b = build(site, {
    name: 'workshop',
    x,
    z,
    w,
    d,
    roof: 'gable',
    pitch: 2.4,
    eave: 1.5,
    roofLook: L.iron,
    style: style({
      outer: dado(L.board, L.brick, 1.2),
      inner: dado(L.dadoGrey, L.concreteWarm, 1.5),
      floor: L.slab,
      ceiling: L.planks,
      trim: L.trim,
      frame: L.dark,
      door: L.olive,
      skirt: null,
      beams: L.steel,
      plinth: 0.3,
    }),
    storeys: [
      {
        h: 4.6,
        holes: {
          w: [bay(-3, 4.4, 3.6), door(4.5), win(1.5, 'glass', 1.6, 2.3, 3.6)],
          s: [bay(2.5, 4.0, 3.4), win(-4, 'open', 2.4, 2.3, 3.6, 2)],
          n: [door(-3), ...row([1, 5], 'gb', 2.0, 2.3, 3.6, 2)],
          e: [door(0), ...row([-5, 5], 'og', 2.0, 2.3, 3.6, 2)],
        },
        rooms: [room('bay', 'works', [x0, z0, x1, z1])],
      },
    ],
  })
  sign(site, b, 'w', -3, 4.15, 'works', 3.4, true, 2.2)
  sign(site, b, 's', 2.5, 4.15, 'works', 3.2, true, 2.2)
  sign(site, b, 's', -4, 1.5, 'b4', 2.4, false)
  b.run(() => {
    const sp = b.spaces[0]
    site.g.with({ room: sp.zone }, () => {
      site.put('car', [-2.5, 0, -3], Math.PI / 2 + 0.1, { solid: 'metal' })
      site.reserve([-5.5, 0, -4.6], [0.5, 2, -1.4])
      site.g.with({ mode: 'probe', cast: true }, () => {
        for (const z of [-6.5, 6.5]) site.g.box(L.yellow, [x0, 3.9, z - 0.1], [x1, 4.15, z + 0.1])
        site.g.box(L.yellow, [3.8, 3.6, -6.6], [4.2, 3.9, 6.6])
        site.g.box(L.dark, [3.7, 3.3, 1], [4.3, 3.6, 1.8])
        site.g.cyl(L.black, [4, 3.3, 1.4], [4, 2.3, 1.4], 0.015, 0.015, 4, false)
        site.g.block(L.yellow, [4, 2.25, 1.4], [0.15, 0.2, 0.1], 0.02)
      })
      site.spot('cover', [-2.5, 0, -1.2], [-2.5, 0, -20])
    })
    chimney(site, 5, b.top, -5, 6, 0.45)
  })
  return finish(site, b)
}

export function radio(site: Site, x = 45, z = 14): Built {
  const w = 9
  const d = 8
  const b = build(site, {
    name: 'radio hut',
    x,
    z,
    w,
    d,
    roof: 'gable',
    pitch: 1.6,
    eave: 1.0,
    roofLook: L.ironRust,
    style: style({
      outer: one(L.siding),
      inner: dado(L.dadoOlive, L.cream),
      floor: L.boards,
      ceiling: L.planks,
      trim: L.woodLight,
      frame: L.frame,
      door: L.wood,
      beams: L.woodDark,
      plinth: 0.4,
    }),
    storeys: [
      {
        h: 3.2,
        holes: {
          w: [door(1.5), win(-1.6, 'glass')],
          n: [win(-1.5, 'open'), door(2)],
          s: row([-2, 2], 'go'),
          e: [win(0, 'board')],
        },
        rooms: [room('radio room', 'radio', inner(w, d))],
      },
    ],
  })
  sign(site, b, 'w', -1.6, 2.85, 'radio', 2.0)
  onFace(site, b, 'w', 1.5, (x) => awning(site, x, 2.55, 2.4, 1.0, L.iron, false))
  b.run(() => {
    const g = site.g
    g.with({ mode: 'probe', cast: true }, () => {
      lattice(site, 8, 0, -1, 22, 2.4, 0.5, L.red, 0.07)
      g.cyl(L.steel, [8, 22, -1], [8, 27, -1], 0.06, 0.02, 6)
      for (const y of [8, 15, 22]) g.cyl(L.beacon, [8, y, -1], [8, y + 0.3, -1], 0.15, 0.15, 8)
      for (const y of [24, 25.5]) g.beam(L.steel, [6.8, y, -1], [9.2, y, -1], 0.04)
      g.box(L.trim, [6.6, 0, -2.4], [9.4, 0.4, 0.4], ['ny'])
      g.tube(
        L.black,
        [
          [4.5, 2.8, -1],
          [6, 2.6, -1],
          [7.2, 3.5, -1],
        ],
        0.03,
        5,
      )
    })
    site.solid([6.8, 0, -2.2], [9.2, 6, 0.2], 'metal', 'move')
    site.solid([6.6, 0, -2.4], [9.4, 0.4, 0.4], 'concrete')
  })
  return finish(site, b)
}

function bunker(site: Site): Built {
  const w = 13
  const d = 11
  const t = 0.6
  const [x0, z0, x1, z1] = inner(w, d, t)
  const H = 3.0
  const top = H + SLAB
  const slit = (at: number): Hole => ({ at, w: 1.8, y0: 1.25, y1: 1.85, fill: 'slit' })
  const run = flightLength(top)
  const sh: Shell = {
    name: 'bunker',
    x: -19,
    z: -40,
    w,
    d,
    roof: 'deck',
    parapet: 1.0,
    roofLook: L.slab,
    roofGaps: { w: [[-3.4, 2.0]] },
    style: style({
      outer: one(L.concrete),
      inner: dado(L.dadoOlive, L.concreteWarm, 1.2),
      floor: L.slab,
      ceiling: L.concrete,
      trim: L.concreteDark,
      reveal: L.concreteDark,
      frame: L.dark,
      door: L.olive,
      skirt: null,
      beams: L.concreteDark,
      plinth: 0.6,
      thick: t,
    }),
    storeys: [
      {
        h: H,
        holes: { s: [slit(-3.5), slit(0.3), slit(4)], e: [slit(2.5), door(-2.5)], n: [door(3.8), door(-3.5)] },
        parts: [{ axis: 'z', at: 1.8, from: z0, to: z1, holes: [gap(-2.5, 1.8, 2.4), gap(2.8, 1.8, 2.4)] }],
        rooms: [room('command', 'bunker', [x0, z0, 1.7, z1]), room('armoury', 'store', [1.9, z0, x1, z1])],
      },
    ],
  }
  const b = build(site, sh)
  b.run(() => {
    const g = site.g
    const x = -w / 2 - 0.9
    stairs(site, { at: [x, 0, -2.4 + run], yaw: 0, rise: top, width: 1.7, look: L.concrete, rails: [true, false] })
    g.with({ mode: 'map', density: 0.5, grime: 1 }, () => {
      site.wall(L.concrete, [x - 0.85, 0, -4.6], [-w / 2, top, -2.4], ['ny'])
      for (const cz of [-1, 1])
        site.wall(
          L.concreteDark,
          [w / 2 - 0.4, 0, (cz * d) / 2 - 0.5],
          [w / 2 + 0.5, top + 0.4, (cz * d) / 2 + 0.5],
          ['ny'],
        )
      g.box(L.concreteDark, [-4.8, 2.1, d / 2], [5.3, 2.4, d / 2 + 0.7], ['nz'])
      site.ledge([-4.8, 2.1, d / 2], [5.3, 2.4, d / 2 + 0.7], 'concrete')
      site.wall(L.concreteDark, [2.5, top, -3.5], [4.5, top + 1.3, -1.5], ['ny'])
    })
    railing(site, [x - 0.8, top, -4.55], [x - 0.8, top, -2.4])
    railing(site, [x - 0.8, top, -4.55], [-w / 2, top, -4.55])
    g.with({ mode: 'probe', base: top }, () => {
      g.cyl(L.steel, [3.5, top + 1.3, -2.5], [3.5, top + 6, -2.5], 0.05, 0.02, 6)
      g.cyl(L.rust, [-1, top, -2], [-1, top + 0.9, -2], 0.35, 0.35, 10)
      g.cyl(L.rust, [-1, top + 0.9, -2], [-1, top + 1.2, -2], 0.6, 0.1, 10)
    })
    site.solid([-1.35, top, -2.35], [-0.65, top + 1.1, -1.65], 'metal')
    site.spot('perch', [0, top, d / 2 - 1.1], [10, top, 60])
    site.spot('perch', [w / 2 - 1.1, top, 2], [40, top, 30])
    site.spot('roam', [-3, top, 1], [0, top, 10])
  })
  sign(site, b, 'e', -0.2, 2.0, 'bunker', 1.8)
  sign(site, b, 's', 0.3, top + 0.5, 'sector', 2.4, false)
  perchAt(site, b, 's', 0.3)
  return finish(site, b)
}

export function town(site: Site): Built[] {
  return [guard(site), dorm(site), admin(site), lab(site), canteen(site), works(site), radio(site), bunker(site)]
}

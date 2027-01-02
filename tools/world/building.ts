import { L } from './looks.ts'
import type { Look } from './looks.ts'
import type { V } from './math.ts'
import type { Site } from './site.ts'
import { buildWall, isWay, spans } from './walls.ts'
import type { Band, Hole, WallSpec } from './walls.ts'

export type Face = 'n' | 's' | 'e' | 'w'
export type Rect = [x0: number, z0: number, x1: number, z1: number]

export interface Edge {
  face: Face
  length: number
  holes: Hole[]
  from: number
  to: number
  room: number
  depth: number
  outer: boolean
  run(build: () => void): void
}

export interface Space {
  name: string
  rect: Rect
  y: number
  h: number
  zone: number
  edges: Edge[]
  floor: Look
  walls: Band[]
  kind: string
}

export interface RoomSpec {
  name: string
  rect: Rect
  kind: string
  floor?: Look
  walls?: Band[]
}

export interface Partition {
  axis: 'x' | 'z'
  at: number
  from: number
  to: number
  holes: Hole[]
}

export interface Storey {
  h: number
  holes: Partial<Record<Face, Hole[]>>
  rooms: RoomSpec[]
  parts?: Partition[]
  well?: Rect
}

export interface Style {
  outer: Band[]
  inner: Band[]
  floor: Look
  ceiling: Look
  trim: Look
  frame: Look
  door: Look
  reveal: Look
  skirt: Look | null
  plinth: number
  thick: number
  beams: Look | null
}

export interface Shell {
  name: string
  x: number
  z: number
  w: number
  d: number
  style: Style
  storeys: Storey[]
  roof: 'flat' | 'gable' | 'shed' | 'deck'
  parapet?: number
  roofGaps?: Partial<Record<Face, [number, number][]>>
  pitch?: number
  roofLook?: Look
  eave?: number
}

export interface Built {
  shell: Shell
  spaces: Space[]
  top: number
  levels: number[]
  group: number
  run(build: () => void): void
  side(face: Face, y: number, build: (length: number) => void): void
}

export const SLAB = 0.3
export const PART = 0.2

export const FACES: Face[] = ['s', 'e', 'n', 'w']

export function faceFrame(face: Face, w: number, d: number): { o: V; yaw: number; length: number } {
  if (face === 's') return { o: [-w / 2, 0, d / 2], yaw: 0, length: w }
  if (face === 'n') return { o: [w / 2, 0, -d / 2], yaw: Math.PI, length: w }
  if (face === 'e') return { o: [w / 2, 0, d / 2], yaw: Math.PI / 2, length: d }
  return { o: [-w / 2, 0, -d / 2], yaw: -Math.PI / 2, length: d }
}

export function along(face: Face, w: number, d: number, c: number): number {
  if (face === 's') return c + w / 2
  if (face === 'n') return w / 2 - c
  if (face === 'e') return d / 2 - c
  return c + d / 2
}

export function minus(r: Rect, cut: Rect | undefined): Rect[] {
  if (!cut) return [r]
  const [x0, z0, x1, z1] = r
  const a = Math.max(x0, cut[0])
  const b = Math.max(z0, cut[1])
  const c = Math.min(x1, cut[2])
  const e = Math.min(z1, cut[3])
  if (a >= c || b >= e) return [r]
  const out: Rect[] = [
    [x0, z0, x1, b],
    [x0, e, x1, z1],
    [x0, b, a, e],
    [c, b, x1, e],
  ]
  return out.filter((q) => q[2] - q[0] > 0.01 && q[3] - q[1] > 0.01)
}

const up = (site: Site, look: Look, r: Rect, y: number): void =>
  site.g.face(look, [r[0], y, r[3]], [r[2] - r[0], 0, 0], [0, 0, r[1] - r[3]])
const down = (site: Site, look: Look, r: Rect, y: number): void =>
  site.g.face(look, [r[0], y, r[1]], [r[2] - r[0], 0, 0], [0, 0, r[3] - r[1]])

function roomAt(rooms: RoomSpec[], x: number, z: number): number {
  const i = rooms.findIndex(
    (r) => x >= r.rect[0] - 0.01 && x <= r.rect[2] + 0.01 && z >= r.rect[1] - 0.01 && z <= r.rect[3] + 0.01,
  )
  return Math.max(0, i)
}

export function build(site: Site, sh: Shell): Built {
  const g = site.g
  const st = sh.style
  const t = st.thick
  const levels: number[] = []
  let y = 0
  for (const s of sh.storeys) {
    levels.push(y)
    y += s.h + SLAB
  }
  const top = y
  const group = site.groups.push([sh.x - sh.w / 2, 0, sh.z - sh.d / 2, sh.x + sh.w / 2, top, sh.z + sh.d / 2]) - 1
  site.buildings.push({
    name: sh.name,
    box: site.groups[group],
    floors: sh.storeys.length,
    upper: sh.storeys.length > 1 || sh.roof === 'deck',
  })
  const spaces: Space[] = []
  const run = (fn: () => void): void => {
    const before = site.group
    site.group = group
    g.at([sh.x, 0, sh.z], 0, fn)
    site.group = before
  }
  const side = (face: Face, at: number, fn: (length: number) => void): void => {
    const f = faceFrame(face, sh.w, sh.d)
    g.at([f.o[0], at, f.o[2]], f.yaw, () => fn(f.length))
  }

  run(() => {
    sh.storeys.forEach((s, k) => {
      const y0 = levels[k]
      const next = sh.storeys[k + 1]
      const first = site.zones.length
      const mine: Space[] = s.rooms.map((r, i) => {
        const [x0, z0, x1, z1] = r.rect
        const lo: V = [sh.x + x0, y0, sh.z + z0]
        const hi: V = [sh.x + x1, y0 + s.h, sh.z + z1]
        site.rooms.push({ name: `${sh.name} ${r.name}`, min: lo, max: hi })
        site.zones.push({ name: `${sh.name} ${r.name}`, box: [...lo, ...hi] })
        return {
          name: r.name,
          rect: r.rect,
          y: y0,
          h: s.h,
          zone: first + i,
          edges: [],
          floor: r.floor ?? st.floor,
          walls: r.walls ?? st.inner,
          kind: r.kind,
        }
      })
      spaces.push(...mine)
      const base: Omit<
        WallSpec,
        'length' | 'holes' | 'front' | 'back' | 'outer' | 'frontRoom' | 'backRoom' | 'inset' | 'thick'
      > = {
        height: s.h,
        reveal: st.reveal,
        frame: st.frame,
        door: st.door,
        building: sh.name,
        trim: st.trim,
        skirt: st.skirt,
        plinth: k === 0 ? st.plinth : 0,
      }
      g.with({ base: y0 }, () => {
        for (const face of FACES) {
          const holes = (s.holes[face] ?? []).map((h) => ({ ...h, at: along(face, sh.w, sh.d, h.at) }))
          side(face, y0, (length) => {
            const touching = mine
              .map((sp, i) => ({ sp, i, r: sp.rect }))
              .filter(({ r }) =>
                face === 's'
                  ? r[3] > sh.d / 2 - t - 0.05
                  : face === 'n'
                    ? r[1] < -sh.d / 2 + t + 0.05
                    : face === 'e'
                      ? r[2] > sh.w / 2 - t - 0.05
                      : r[0] < -sh.w / 2 + t + 0.05,
              )
              .map(({ sp, r }) => {
                const horiz = face === 's' || face === 'n'
                const p = along(face, sh.w, sh.d, horiz ? r[0] : r[1])
                const q = along(face, sh.w, sh.d, horiz ? r[2] : r[3])
                return { sp, a: Math.min(p, q), b: Math.max(p, q) }
              })
              .sort((m, n) => m.a - n.a)
            const frame = g.s.frame
            touching.forEach(({ sp, a, b }, i) => {
              const from = i === 0 ? 0 : (touching[i - 1].b + a) / 2
              const to = i === touching.length - 1 ? length : (b + touching[i + 1].a) / 2
              const own = holes.filter((h) => h.at >= from && h.at < to).map((h) => ({ ...h, at: h.at - from }))
              g.at([from, 0, 0], 0, () =>
                buildWall(site, {
                  ...base,
                  length: to - from,
                  thick: t,
                  holes: own,
                  front: st.outer,
                  back: sp.walls,
                  outer: true,
                  frontRoom: -1,
                  backRoom: sp.zone,
                  inset: 0,
                  cut: [a - from, to - from - (to - b)],
                }),
              )
              sp.edges.push({
                face,
                length,
                holes,
                from: a,
                to: b,
                room: sp.zone,
                depth: t,
                outer: true,
                run: (fn) => g.with({ frame, base: y0 }, fn),
              })
            })
          })
        }
        for (const p of s.parts ?? []) {
          const len = p.to - p.from
          const o: V = p.axis === 'x' ? [p.from, y0, p.at + PART / 2] : [p.at + PART / 2, y0, p.to]
          const yaw = p.axis === 'x' ? 0 : Math.PI / 2
          const mid = (p.from + p.to) / 2
          const fi = p.axis === 'x' ? roomAt(s.rooms, mid, p.at + 0.3) : roomAt(s.rooms, p.at + 0.3, mid)
          const bi = p.axis === 'x' ? roomAt(s.rooms, mid, p.at - 0.3) : roomAt(s.rooms, p.at - 0.3, mid)
          const holes = p.holes.map((h) => ({ ...h, at: p.axis === 'x' ? h.at - p.from : p.to - h.at }))
          g.at(o, yaw, () => {
            buildWall(site, {
              ...base,
              plinth: 0,
              length: len,
              thick: PART,
              holes,
              front: mine[fi].walls,
              back: mine[bi].walls,
              outer: false,
              frontRoom: mine[fi].zone,
              backRoom: mine[bi].zone,
              inset: 0,
              reveal: st.reveal,
            })
            g.with({ mode: 'probe', cast: false, room: mine[fi].zone }, () => {
              g.face(st.reveal, [0, 0, -PART], [0, 0, PART], [0, s.h, 0])
              g.face(st.reveal, [len, 0, 0], [0, 0, -PART], [0, s.h, 0])
            })
            const frame = g.s.frame
            const back = {
              o: g.world([len, 0, -PART]),
              x: [-frame.x[0], 0, -frame.x[2]] as V,
              y: frame.y,
              z: [-frame.z[0], 0, -frame.z[2]] as V,
            }
            const flipped = holes.map((h) => ({ ...h, at: len - h.at }))
            mine[fi].edges.push({
              face: p.axis === 'x' ? 'n' : 'w',
              length: len,
              holes: flipped,
              from: 0,
              to: len,
              room: mine[fi].zone,
              depth: PART,
              outer: false,
              run: (fn) => g.with({ frame: back, base: y0 }, fn),
            })
            mine[bi].edges.push({
              face: p.axis === 'x' ? 's' : 'e',
              length: len,
              holes,
              from: 0,
              to: len,
              room: mine[bi].zone,
              depth: PART,
              outer: false,
              run: (fn) => g.with({ frame, base: y0 }, fn),
            })
          })
        }

        for (const sp of mine) {
          g.with({ mode: 'map', density: 1, room: sp.zone, grime: 0.6 }, () => {
            for (const r of minus(sp.rect, s.well)) up(site, sp.floor, r, y0 + (k === 0 ? 0.004 : 0))
            g.with({ grime: 0.2, density: 0.9 }, () => {
              for (const r of minus(sp.rect, next?.well)) down(site, st.ceiling, r, y0 + s.h)
            })
          })
          if (st.beams) {
            const beams = st.beams
            const [x0, z0, x1, z1] = sp.rect
            const wide = x1 - x0 > z1 - z0
            const span = wide ? x1 - x0 : z1 - z0
            const n = Math.floor(span / 3)
            g.with({ mode: 'probe', cast: true, room: sp.zone, grime: 0.2 }, () => {
              for (let i = 1; i < n + 1 && n > 0; i++) {
                const c = (wide ? x0 : z0) + (span * i) / (n + 1)
                const r: Rect = wide ? [c - 0.12, z0, c + 0.12, z1] : [x0, c - 0.12, x1, c + 0.12]
                if (
                  next?.well &&
                  r[0] < next.well[2] &&
                  r[2] > next.well[0] &&
                  r[1] < next.well[3] &&
                  r[3] > next.well[1]
                )
                  continue
                g.box(beams, [r[0], y0 + s.h - 0.24, r[1]], [r[2], y0 + s.h, r[3]], ['py'])
              }
            })
          }
        }
        for (const p of s.parts ?? [])
          for (const h of p.holes.filter(isWay)) {
            const r: Rect =
              p.axis === 'x'
                ? [h.at - h.w / 2, p.at - PART / 2, h.at + h.w / 2, p.at + PART / 2]
                : [p.at - PART / 2, h.at - h.w / 2, p.at + PART / 2, h.at + h.w / 2]
            g.with({ mode: 'probe', cast: false, room: first }, () => up(site, st.floor, r, y0 + 0.004))
          }
      })
      const outer: Rect = [-sh.w / 2, -sh.d / 2, sh.w / 2, sh.d / 2]
      const ys = y0 + s.h
      for (const r of minus(outer, next?.well)) site.solid([r[0], ys, r[1]], [r[2], ys + SLAB, r[3]], 'concrete')
      if (next?.well) {
        const [x0, z0, x1, z1] = next.well
        g.with({ mode: 'probe', cast: true, room: first, base: y0 }, () => {
          g.face(st.reveal, [x0, ys, z0], [x1 - x0, 0, 0], [0, SLAB, 0])
          g.face(st.reveal, [x1, ys, z1], [x0 - x1, 0, 0], [0, SLAB, 0])
          g.face(st.reveal, [x0, ys, z1], [0, 0, z0 - z1], [0, SLAB, 0])
          g.face(st.reveal, [x1, ys, z0], [0, 0, z1 - z0], [0, SLAB, 0])
        })
      }
      for (const face of FACES)
        side(face, ys, (length) => {
          g.with({ mode: 'map', density: 0.3, base: 0, grime: 0.3 }, () =>
            g.face(st.outer[st.outer.length - 1].look, [0, 0, 0], [length, 0, 0], [0, SLAB, 0]),
          )
        })
    })
    roof(site, sh, top, side)
  })
  return { shell: sh, spaces, top, levels, group, run, side: (face, at, fn) => run(() => side(face, at, fn)) }
}

function roof(
  site: Site,
  sh: Shell,
  top: number,
  side: (face: Face, y: number, fn: (length: number) => void) => void,
): void {
  const g = site.g
  const st = sh.style
  const w = sh.w / 2
  const d = sh.d / 2
  const wallLook = st.outer[st.outer.length - 1].look
  if (sh.roof === 'flat' || sh.roof === 'deck') {
    const ph = sh.parapet ?? (sh.roof === 'deck' ? 1.05 : 0.6)
    g.with({ mode: 'map', density: sh.roof === 'deck' ? 0.4 : 0.15, base: top, grime: 0.5 }, () =>
      up(site, sh.roofLook ?? L.tar, [-w + 0.25, -d + 0.25, w - 0.25, d - 0.25], top),
    )
    for (const face of FACES)
      side(face, top, (length) => {
        const cuts = (sh.roofGaps?.[face] ?? []).map(([c, gw]) => ({
          at: along(face, sh.w, sh.d, c),
          w: gw,
          y0: 0,
          y1: 2,
          fill: 'gap' as const,
        }))
        const trimEnds = face === 'e' || face === 'w' ? 0.25 : 0
        for (const [a, b] of spans(length, cuts, 0, 1, trimEnds, length - trimEnds)) {
          g.with({ mode: 'map', density: 0.35, base: top, grime: 0.5 }, () =>
            g.box(wallLook, [a, 0, -0.25], [b, ph, 0], ['ny', 'py']),
          )
          g.with({ mode: 'probe', cast: true, base: top }, () =>
            g.soft(st.trim, [a - 0.04, ph, -0.32], [b + 0.04, ph + 0.1, 0.1], 0.015),
          )
          site.solid([a, 0, -0.25], [b, ph + 0.08, 0], wallLook.surface)
        }
      })
    return
  }
  const cover = sh.roofLook ?? L.iron
  const ridgeX = sh.w >= sh.d
  const half = ridgeX ? d : w
  const long = ridgeX ? w : d
  const rise = sh.pitch ?? half * 0.4
  const over = sh.eave ?? 1.1
  const verge = over * 0.8
  g.at([0, top, 0], ridgeX ? 0 : Math.PI / 2, () => {
    const shed = sh.roof === 'shed'
    const yAt = (z: number): number => (shed ? (rise * (half - z)) / (2 * half) : rise * (1 - Math.abs(z) / half))
    const L2 = long + verge
    const slopes: [number, number][] = shed
      ? [[half + over, -half - over]]
      : [
          [half + over, 0],
          [0, -half - over],
        ]
    for (const [za, zb] of slopes) {
      site.slope(-L2, L2, [za, yAt(za)], [zb, yAt(zb)], 0.14, cover.surface)
      const A: V = [-L2, yAt(za), za]
      const du: V = [2 * L2, 0, 0]
      const dv: V = [0, yAt(zb) - yAt(za), zb - za]
      g.with({ mode: 'map', density: 0.18, base: top, grime: 0.4 }, () => g.face(cover, A, du, dv))
      g.with({ mode: 'map', density: 0.25, base: top, grime: 0.3 }, () =>
        g.face(L.planks, [A[0] + du[0], A[1] - 0.1, A[2]], [-du[0], 0, 0], dv),
      )
      g.with({ mode: 'probe', cast: true, base: top }, () => {
        for (const x of [-L2, L2]) g.beam(L.woodDark, [x, yAt(za) - 0.1, za], [x, yAt(zb) - 0.1, zb], 0.08, 0.28)
        const n = Math.round((2 * long) / 0.9)
        for (const z of [za, zb]) {
          if (Math.abs(z) < half) continue
          const inner = Math.sign(z) * (half - 0.05)
          for (let i = 0; i <= n; i++) {
            const x = -long + 0.2 + ((2 * long - 0.4) * i) / n
            g.beam(L.woodDark, [x, yAt(inner) - 0.17, inner], [x, yAt(z) - 0.17, z], 0.08, 0.16)
          }
        }
        for (const s of [-1, 1])
          for (const k of [0.3, 0.75]) {
            const z = za + (zb - za) * k
            g.beam(L.woodDark, [s * long, yAt(z) - 0.2, z], [s * L2, yAt(z) - 0.2, z], 0.12, 0.2)
          }
      })
    }
    g.with({ mode: 'probe', cast: true, base: top }, () => {
      for (const z of [half + over, -half - over]) {
        g.box(L.woodDark, [-L2, yAt(z) - 0.26, z - 0.04], [L2, yAt(z) + 0.02, z + 0.04])
        g.cyl(
          L.steel,
          [-L2, yAt(z) - 0.08, z + Math.sign(z) * 0.1],
          [L2, yAt(z) - 0.08, z + Math.sign(z) * 0.1],
          0.07,
          0.07,
          8,
        )
      }
      if (!shed) g.cyl(cover, [-L2, rise + 0.02, 0], [L2, rise + 0.02, 0], 0.12, 0.12, 8)
    })
    g.with({ mode: 'map', density: 0.4, base: 0, grime: 0.5 }, () => {
      const prof: [number, number][] = shed
        ? [
            [-half, 0],
            [half, 0],
            [half, rise],
          ]
        : [
            [-half, 0],
            [half, 0],
            [0, rise],
          ]
      g.at([long - 0.3, 0, 0], Math.PI / 2, () => g.prism(wallLook, prof, 0.3))
      g.at([-long, 0, 0], Math.PI / 2, () => g.prism(wallLook, prof, 0.3))
      if (shed) g.box(wallLook, [-long + 0.3, 0, -half], [long - 0.3, rise, -half + 0.3], ['ny'])
    })
    const steps = 8
    for (let i = 0; i < steps; i++) {
      const f0 = i / steps
      const f1 = (i + 1) / steps
      if (shed) site.solid([-long, rise * f0, -half], [long, rise * f1, half - 2 * half * f1], 'metal', 'shoot')
      else {
        const hz = half * (1 - f1)
        site.solid([-long, rise * f0, -hz], [long, rise * f1, hz], 'metal', 'shoot')
      }
    }
  })
}

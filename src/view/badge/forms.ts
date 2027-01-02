import { ExtrudeGeometry, LatheGeometry, Path, PlaneGeometry, Shape, ShapeUtils, SphereGeometry, Vector2 } from 'three'
import type { BufferGeometry } from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const TAU = Math.PI * 2
export type Point = readonly [x: number, y: number]

interface Solid {
  depth: number
  bevel: number
  rounds?: number
  crease?: number
}

function wound(shape: Shape): Shape {
  const { shape: rim, holes } = shape.extractPoints(18)
  const out = new Shape(ShapeUtils.isClockWise(rim) ? rim.reverse() : rim)
  out.holes = holes.map((h) => new Path(h))
  return out
}

export function stamp(shapes: Shape | Shape[], s: Solid): BufferGeometry {
  const raw = new ExtrudeGeometry([shapes].flat().map(wound), {
    depth: s.depth,
    bevelEnabled: s.bevel > 0,
    bevelThickness: s.bevel,
    bevelSize: s.bevel,
    bevelOffset: -s.bevel,
    bevelSegments: s.rounds ?? 2,
    curveSegments: 18,
  })
  raw.deleteAttribute('uv')
  const out = toCreasedNormals(raw, s.crease ?? 0.6)
  raw.dispose()
  return out
}

export function turned(profile: readonly Point[], segments = 96): BufferGeometry {
  const g = new LatheGeometry(
    profile.map(([r, z]) => new Vector2(r, z)),
    segments,
  )
  g.deleteAttribute('uv')
  g.rotateX(Math.PI / 2)
  const flat = g.toNonIndexed()
  g.dispose()
  const out = toCreasedNormals(flat, 0.5)
  flat.dispose()
  return out
}

export function joined(parts: readonly BufferGeometry[]): BufferGeometry {
  const out = mergeGeometries([...parts])
  for (const p of parts) p.dispose()
  return out
}

export const polar = (r: number, a: number): Point => [Math.sin(a) * r, Math.cos(a) * r]

export function outline(points: readonly Point[]): Shape {
  const s = new Shape()
  points.forEach(([x, y], i) => void (i ? s.lineTo(x, y) : s.moveTo(x, y)))
  s.closePath()
  return s
}

export function hole(shape: Shape, x: number, y: number, r: number): Shape {
  const p = new Path()
  p.absarc(x, y, r, 0, TAU, true)
  shape.holes.push(p)
  return shape
}

export const disc = (r: number, inner = 0, x = 0, y = 0): Shape => {
  const s = new Shape()
  s.absarc(x, y, r, 0, TAU, false)
  return inner > 0 ? hole(s, x, y, inner) : s
}

interface Teeth {
  count: number
  root: number
  tip: number
  inner: number
  hook?: number
}

export function toothed(t: Teeth): Shape {
  const points: Point[] = []
  const step = TAU / t.count
  const lean = t.hook ?? 0
  for (let i = 0; i < t.count; i++) {
    const a = i * step
    if (lean) {
      points.push(polar(t.root, a), polar(t.tip, a + step * 0.72), polar(t.tip * 0.985, a + step * 0.9))
      points.push(polar(t.root * 0.985, a + step * 0.94))
    } else {
      points.push(polar(t.root, a), polar(t.root, a + step * 0.24), polar(t.tip, a + step * 0.38))
      points.push(polar(t.tip, a + step * 0.66), polar(t.root, a + step * 0.8))
    }
  }
  const s = outline(points)
  return t.inner > 0 ? hole(s, 0, 0, t.inner) : s
}

export function spokes(rim: number, hub: number, arms: number): Shape[] {
  const out = [disc(rim, rim * 0.8), disc(hub, hub * 0.35)]
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * TAU
    const side = (r: number, w: number): Point => {
      const [x, y] = polar(r, a)
      return [x + Math.cos(a) * w, y - Math.sin(a) * w]
    }
    out.push(
      outline([side(hub * 0.8, -0.045), side(rim * 0.84, -0.028), side(rim * 0.84, 0.028), side(hub * 0.8, 0.045)]),
    )
  }
  return out
}

export const orb = (r: number): BufferGeometry => {
  const g = new SphereGeometry(r, 20, 14)
  const out = g.toNonIndexed()
  g.dispose()
  out.deleteAttribute('uv')
  return out
}

export const card = (size: number): BufferGeometry => {
  const g = new PlaneGeometry(size, size)
  const out = g.toNonIndexed()
  g.dispose()
  return out
}

export const bullet = (length: number, r: number): BufferGeometry => {
  const profile: Point[] = [[0, -length / 2]]
  profile.push([r * 0.86, -length / 2], [r, -length * 0.42], [r, -length * 0.2], [r * 0.93, -length * 0.185])
  profile.push([r * 0.93, -length * 0.15], [r, -length * 0.135])
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    profile.push([r * Math.sqrt(Math.max(0, 1 - t ** 1.7)), length * (-0.02 + 0.52 * t)])
  }
  return turned(profile, 28).rotateY(Math.PI / 2)
}

interface Hand {
  length: number
  tail: number
  width: number
}

export function hand(h: Hand): BufferGeometry {
  const { length: l, tail, width: w } = h
  const blade = outline([
    [0, l],
    [w, l * 0.62],
    [w * 0.42, l * 0.2],
    [w * 0.42, -tail * 0.5],
    [w * 0.95, -tail * 0.82],
    [0, -tail],
    [-w * 0.95, -tail * 0.82],
    [-w * 0.42, -tail * 0.5],
    [-w * 0.42, l * 0.2],
    [-w, l * 0.62],
  ])
  return stamp(blade, { depth: 0.012, bevel: 0.016, rounds: 1, crease: 0.2 })
}

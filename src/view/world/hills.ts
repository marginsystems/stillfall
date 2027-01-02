import { DynamicDrawUsage, Group, Mesh } from 'three'
import type { BufferAttribute, IUniform, Material, Vector3 } from 'three'
import { buildField } from './hills-field.ts'
import type { Field } from './hills-field.ts'
import { Glows, smoke } from './hills-glow.ts'
import type { Plume } from './hills-glow.ts'
import { add, norm } from '../../sim/vec.ts'
import { Kit } from './hills-kit.ts'
import type { Paint, V } from './hills-kit.ts'
import { CHIMNEYS, COOLERS, HILLS, PADS, dice, onHill, polar } from './hills-land.ts'
import type { Pad, Spot } from './hills-land.ts'
import { poplar, ridge, scatter, tree } from './hills-nature.ts'
import type { Keep } from './hills-nature.ts'
import * as part from './hills-parts.ts'
import { along, cable, road, switchback, viaduct, way } from './hills-ways.ts'
import type { Way } from './hills-ways.ts'
import { height } from './land.ts'

const { P } = part

interface Pose {
  p: V
  yaw: number
}

interface Mover {
  from: number
  to: number
  pose: (t: number) => Pose
  lamps: { i: number; at: V }[]
}

interface Hills {
  field: Field
  group: Group
  update(time: number): void
}

const facing = (p: Spot): number => Math.atan2(-p[0], -p[1])

interface Skins {
  ground(f: Field): Mesh
  built: Material
}

export function createHills(shared: Record<string, IUniform>, skins: Skins, inner: number): Hills {
  const toSun = shared.wToSun.value as Vector3
  const f = buildField(inner, [toSun.x, toSun.y, toSun.z])
  const k = new Kit()
  const moving = new Kit()
  const glow = new Glows()
  const rnd = dice(1977)
  const s: part.Site = { k, glow, rnd }
  const plumes: Plume[] = []
  const keep: Keep[] = []
  const movers: Mover[] = []

  const sit = (pad: Pad, scale = 1.3, turn = 0): void => {
    const [x, z] = pad.at
    k.place(x, pad.y, z, facing(pad.at) + turn, scale, Math.max(0.35, f.sun(x, pad.y + 12, z)), 10)
    keep.push({ a: pad.at, b: pad.at, r: pad.r + 6 })
  }
  const stand = (p: Spot, scale = 1.3, yaw = facing(p)): void => {
    const y = f.at(p[0], p[1])
    k.place(p[0], y, p[1], yaw, scale, Math.max(0.35, f.sun(p[0], y + 12, p[1])), 10)
    keep.push({ a: p, b: p, r: 16 * scale })
  }
  const mover = (build: (m: Kit) => void, pose: (t: number) => Pose, scale = 1.4, vis = 1): Mover => {
    const from = moving.count
    moving.place(0, 0, 0, 0, scale, vis, 6)
    build(moving)
    const m: Mover = { from, to: moving.count, pose, lamps: [] }
    movers.push(m)
    return m
  }
  const lay = (ctrl: Spot[], width = 9, lamps = 0): Way => {
    const w = road(s, f, ctrl, width, lamps)
    for (let i = 0; i + 5 < w.pts.length; i += 5)
      keep.push({ a: [w.pts[i][0], w.pts[i][2]], b: [w.pts[i + 5][0], w.pts[i + 5][2]], r: width })
    return w
  }
  const drive = (w: Way, speed: number, phase: number, body: Paint = P.olive): void => {
    const m = mover(
      (q) => part.truck(q, body),
      (t) => {
        const u = (t * speed + phase * w.total * 2) % (w.total * 2)
        const back = u > w.total
        const { p, d } = along(w, back ? w.total * 2 - u : u)
        return { p, yaw: Math.atan2(d[0], d[2]) + (back ? Math.PI : 0) }
      },
      1,
    )
    m.lamps.push({ i: glow.add([0, 0, 0], [1.5, 1.1, 0.7], 3.5), at: [0, 1.9, 5.2] })
    m.lamps.push({ i: glow.add([0, 0, 0], [0.9, 0.08, 0.04], 2.5), at: [0, 1.7, -5.2] })
  }
  const radar = (x: number, z: number, h: number, w: number, rate: number): void => {
    const top = part.radarTower(s, x, z, h)
    const scale = k.k
    mover(
      (q) => part.radarHead(q, w),
      (t) => ({ p: top, yaw: t * rate + x }),
      scale,
      k.vis,
    )
  }
  const hamlet = (n: number, spread: number, walls: Paint[]): void => {
    for (let i = 0; i < n; i++) {
      const row = i % 2
      const col = Math.floor(i / 2) - (n / 2 - 1) / 2
      const x = col * spread + (rnd() - 0.5) * 4 + row * 5
      const z = (row ? -1 : 1) * 9 + (rnd() - 0.5) * 3
      const wall = walls[Math.floor(rnd() * walls.length)]
      const yaw = (rnd() - 0.5) * 0.4
      if (i % 3 === 1) part.block(s, x, z, 13, 8, 2, wall, yaw, 0.5)
      else part.hut(s, x, z, 10 + rnd() * 4, 7, wall, rnd() < 0.5 ? P.rust : P.roof, yaw)
    }
  }
  const grove = (pad: Pad, n: number, tall = false): void => {
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd() * 0.7) / n - 0.5) * 3.6
      const r = pad.r + 6 + rnd() * 16
      const [x, z] = onHill(pad.hill, Math.sin(a) * r * 1.2, Math.cos(a) * r * 0.8)
      if (tall) poplar(k, f, rnd, x, z, 16 + rnd() * 6)
      else tree(k, f, rnd, x, z, 10 + rnd() * 6)
    }
  }

  const obs = HILLS.observatory
  sit(PADS.observatory, 1.6)
  part.observatory(s, -6, 0, 11)
  part.block(s, 14, 4, 18, 10, 2, P.sand, 0.1, 0.55)
  part.observatory(s, -24, 8, 5.5)
  part.mast(s, 26, -10, 46, 5, 0.1)
  const climb = lay(switchback(obs, -225, -70, 5, 85, [polar(8, 240), polar(11, 300), polar(13, 360)]), 11, 3)
  drive(climb, 9, 0.3)

  sit(PADS.outpost, 1.6)
  part.block(s, 0, 6, 20, 10, 3, P.pale, 0, 0.6)
  part.block(s, -19, 12, 13, 9, 2, P.ochre, 0.25, 0.6)
  part.block(s, 19, 10, 13, 9, 2, P.sand, -0.25, 0.6)
  part.hut(s, -10, 22, 10, 6, P.sand, P.rust, 0.1)
  part.hut(s, 11, 22, 10, 6, P.pale, P.teal, -0.1)
  part.waterTower(s, 14, -10)
  plumes.push({ at: part.stack(s, -16, -10, 28), size: 5, rise: 60, puffs: 22, tone: 0.8 })
  grove(PADS.outpost, 8, true)
  lay([onHill(obs, 62, -133), onHill(HILLS.bench, -70, -70), onHill(HILLS.bench, -45, -35)], 8, 1)

  lay(
    [
      onHill(HILLS.dishes, -170, -200),
      onHill(HILLS.dishes, -60, -150),
      onHill(HILLS.dishes, -150, -100),
      onHill(HILLS.dishes, -60, -45),
      onHill(HILLS.dishes, 60, -32),
    ],
    8,
    3,
  )

  for (let i = 0; i < 5; i++) {
    const p = onHill(HILLS.dishes, (i - 2) * 58, 0)
    stand(p, 1.2)
    const aim = norm([-0.55, 0.6, 0.62])
    part.dish(s, 0, 0, i === 2 ? 17 : 13, aim)
    if (i === 2) part.block(s, 22, 14, 14, 8, 1, P.concrete, 0, 0.6)
  }

  {
    const a = PADS.foot
    const b = PADS.summit
    const d = norm([b.at[0] - a.at[0], 0, b.at[1] - a.at[1]])
    const yaw = Math.atan2(d[0], d[2])
    const side: V = [d[2], 0, -d[0]]
    sit(a, 1.3, yaw - facing(a.at))
    part.station(s, 22)
    sit(b, 1.3, yaw + Math.PI - facing(b.at))
    part.station(s, 22)
    part.block(s, 26, -6, 16, 10, 3, P.pale, 0.3, 0.6)
    part.mast(s, -22, -10, 55, 6, 0.3)
    keep.push({ a: a.at, b: b.at, r: 18 })
    const span = 7
    const stops: V[] = [[a.at[0], a.y + 13, a.at[1]]]
    for (const t of [0.3, 0.62]) {
      const x = a.at[0] + (b.at[0] - a.at[0]) * t
      const z = a.at[1] + (b.at[1] - a.at[1]) * t
      const g = f.at(x, z)
      const line = a.y + (b.y - a.y) * t + 13
      const top = Math.max(g + 40, line + 14)
      k.place(x, g, z, yaw, 1, Math.max(0.4, f.sun(x, top, z)), 20)
      part.pylon(k, top - g, span)
      glow.add([x, top + 3, z], part.BEACON, 5, 3, t)
      stops.push([x, top + 1, z])
    }
    stops.push([b.at[0], b.y + 13, b.at[1]])
    k.place(0, 0, 0)
    for (const o of [-span, span]) {
      const pts: V[] = []
      for (let i = 0; i < stops.length - 1; i++) {
        const seg = cable(k, add(stops[i], side, o), add(stops[i + 1], side, o), 5, 0.6)
        pts.push(...(i ? seg.slice(1) : seg))
      }
      const w = way(pts)
      mover(
        part.cabin,
        (t) => {
          const u = 0.5 - 0.5 * Math.cos(t * 0.05 + (o > 0 ? 0.9 : 0.9 + Math.PI))
          return { p: along(w, (0.06 + u * 0.88) * w.total).p, yaw }
        },
        1.9,
      )
    }
  }

  sit(PADS.southeast, 1.4)
  radar(0, 0, 16, 24, 0.5)
  part.block(s, 14, 6, 12, 8, 1, P.concrete, 0.2, 0.6)
  part.radome(s, -15, 4, 7, 6)

  sit(PADS.hamlet, 1.35)
  hamlet(6, 17, [P.sand, P.pale, P.ochre, P.teal])
  part.tank(s, 30, -8, 5, 7)
  part.tank(s, 30, 5, 5, 7)
  plumes.push({ at: part.stack(s, -30, -12, 30), size: 5, rise: 70, puffs: 22, tone: 0.7 })
  grove(PADS.hamlet, 10, true)

  const south = lay(
    [
      polar(180, 230),
      polar(179, 330),
      polar(176, 450),
      polar(181, 580),
      polar(179.3, 700),
      polar(179.3, 820),
      polar(176, 1100),
    ],
    10,
    6,
  )
  drive(south, 12, 0.15, P.sand)
  drive(south, 10, 0.55)
  for (let t = 140; t < 420; t += 22) {
    const { p, d } = along(south, t)
    for (const o of [-11, 11]) poplar(k, f, rnd, p[0] - d[2] * o, p[2] + d[0] * o, 15 + rnd() * 5)
  }
  lay(
    [polar(177, 400), onHill(HILLS.hamlet, 60, -120), onHill(HILLS.hamlet, -20, -80), onHill(HILLS.hamlet, 30, -45)],
    8,
    3,
  )

  sit(PADS.radar, 1.5)
  radar(-8, 0, 20, 28, -0.4)
  part.radome(s, 14, -4, 9, 8)
  part.block(s, 4, 12, 16, 8, 1, P.concrete, 0, 0.6)
  part.mast(s, -24, -8, 40, 5, 0.8)
  lay(switchback(HILLS.passW, -230, -55, 5, 70, [polar(181, 380)]), 10, 2)

  const bridge = viaduct(s, f, HILLS.abutmentW.at, HILLS.abutmentE.at, 52)
  const [e0, e1] = bridge.pts
  keep.push({ a: [e0[0], e0[2]], b: [e1[0], e1[2]], r: 25 })
  drive(bridge, 7, 0.2, P.red)

  stand(onHill(HILLS.southwest, 20, 0), 1.4)
  part.mast(s, 0, 0, 60, 6, 0.45)
  part.hut(s, 10, 4, 10, 7, P.concrete, P.roof)

  sit(PADS.west, 1.4)
  part.observatory(s, 0, 0, 9)
  part.block(s, -18, 4, 14, 9, 2, P.ochre, -0.2, 0.5)
  part.mast(s, 18, -8, 50, 5, 0.2)
  const westWay = lay(switchback(HILLS.west, -210, -55, 5, 75), 10, 2)
  drive(westWay, 8, 0.4)

  sit(PADS.westFoot, 1.35)
  hamlet(4, 17, [P.sand, P.brick, P.pale])
  part.waterTower(s, -24, -8)
  grove(PADS.westFoot, 7)

  sit(PADS.relay, 1.5)
  part.radome(s, 0, 0, 11, 10)
  part.block(s, 20, 6, 18, 10, 2, P.concrete, -0.15, 0.6)
  part.mast(s, -22, -6, 70, 7, 0)
  part.mast(s, 34, -10, 52, 6, 0.33)
  radar(-6, 16, 12, 20, 0.6)

  stand(onHill(HILLS.northwest, 0, 0), 1.4)
  part.mast(s, 0, 0, 50, 6, 0.9)
  part.radome(s, 16, 0, 7, 5)

  for (const [x, z, h, r] of COOLERS) {
    k.place(x, height(x, z) - 2, z, 0, 1, 1, h)
    part.cooler(k, h, r)
    plumes.push({ at: [x, height(x, z) + h - 6, z], size: 18, rise: 110, puffs: 24, tone: 1.1 })
  }
  const [cx, cz] = CHIMNEYS[2]
  plumes.push({ at: [cx, 72, cz], size: 5, rise: 60, puffs: 22, tone: 0.6 })
  for (const [x, z] of [...CHIMNEYS, ...COOLERS]) keep.push({ a: [x, z], b: [x, z], r: 45 })
  keep.push({ a: [-110, -110], b: [-142, -870], r: 20 })

  scatter(k, f, rnd, keep)
  ridge(k, f, rnd, keep)

  const time = { value: 0 }
  const built = new Mesh(k.geometry(), skins.built)
  built.name = 'hills-built'
  built.frustumCulled = false

  const geo = moving.geometry()
  const pos = geo.getAttribute('position') as BufferAttribute
  const nor = geo.getAttribute('normal') as BufferAttribute
  pos.setUsage(DynamicDrawUsage)
  nor.setUsage(DynamicDrawUsage)
  const basePos = Float32Array.from(moving.pos)
  const baseNor = Float32Array.from(moving.nor)
  const live = new Mesh(geo, skins.built)
  live.name = 'hills-moving'
  live.frustumCulled = false
  live.userData.changes = true

  const group = new Group()
  group.name = 'hills'
  group.add(skins.ground(f), built, live, smoke(plumes, shared, time), glow.mesh(shared, time))

  const P3 = pos.array as Float32Array
  const N3 = nor.array as Float32Array
  const update = (t: number): void => {
    time.value = t
    for (const m of movers) {
      const { p, yaw } = m.pose(t)
      const c = Math.cos(yaw)
      const n = Math.sin(yaw)
      for (let i = m.from * 3; i < m.to * 3; i += 3) {
        P3[i] = p[0] + basePos[i] * c + basePos[i + 2] * n
        P3[i + 1] = p[1] + basePos[i + 1]
        P3[i + 2] = p[2] - basePos[i] * n + basePos[i + 2] * c
        N3[i] = baseNor[i] * c + baseNor[i + 2] * n
        N3[i + 1] = baseNor[i + 1]
        N3[i + 2] = -baseNor[i] * n + baseNor[i + 2] * c
      }
      for (const l of m.lamps)
        glow.move(l.i, [p[0] + l.at[0] * c + l.at[2] * n, p[1] + l.at[1], p[2] - l.at[0] * n + l.at[2] * c])
    }
    pos.needsUpdate = true
    nor.needsUpdate = true
  }
  update(0)
  return { group, update, field: f }
}

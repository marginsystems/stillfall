import assert from 'node:assert/strict'
import test from 'node:test'
import {
  Color,
  DirectionalLight,
  Group,
  InstancedBufferGeometry,
  InstancedMesh,
  Light,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  RGBAFormat,
  RGFormat,
  Scene,
  Texture,
  Vector3,
  WebGLCoordinateSystem,
} from 'three'
import type { BufferGeometry, WebGLRenderer, WebGLRenderTarget } from 'three'
import type { Level } from '../src/sim/level.ts'
import type { Bubble, Frame, Round, WorldView } from '../src/view/contract.ts'
import { Bits } from '../src/view/fx/bits.ts'
import { Bodies } from '../src/view/fx/bodies.ts'
import { balance, bezel, bridge, hand, jewel, mainspring, pinion, screw, wheel } from '../src/view/fx/clockwork.ts'
import { buildCover, coverAt, Ground } from '../src/view/fx/cover.ts'
import { Curls } from '../src/view/fx/curls.ts'
import { Debris } from '../src/view/fx/debris.ts'
import { Flashes } from '../src/view/fx/flash.ts'
import { fracture } from '../src/view/fx/fracture.ts'
import { Glass } from '../src/view/fx/glass.ts'
import { impact } from '../src/view/fx/impacts.ts'
import type { Kit } from '../src/view/fx/kit.ts'
import { Bubbles } from '../src/view/fx/bubbles.ts'
import { Air } from '../src/view/fx/light.ts'
import { Marks } from '../src/view/fx/marks.ts'
import { bulletRings } from '../src/view/fx/metal.ts'
import { Rain } from '../src/view/fx/rain.ts'
import { crackDisc } from '../src/view/fx/regulator.ts'
import { Rehearsal } from '../src/view/fx/rehearsal.ts'
import { Rounds } from '../src/view/fx/rounds.ts'
import { Sheets } from '../src/view/fx/sheets.ts'
import { Smoke, WISP } from '../src/view/fx/smoke.ts'
import { fxPath, loadBooks, noiseTexture } from '../src/view/fx/textures.ts'
import type { BookIO } from '../src/view/fx/textures.ts'
import { Town } from '../src/view/fx/town.ts'
import { Dice } from '../src/view/fx/util.ts'

const level: Level = {
  half: 30,
  sun: [1, 0.5, 0],
  solids: [
    { c: [0, 3, 0], h: [3, 0.2, 3], yaw: 0, surface: 'concrete' },
    { c: [12, 1, 0], h: [4, 1, 0.5], yaw: Math.PI / 2, surface: 'brick' },
    { c: [-15, 5, 0], h: [2, 5, 2], yaw: 0, surface: 'concrete', only: 'move' },
  ],
  panes: [],
  hazards: [],
  rooms: [{ name: 'hut', min: [-4, 0, 10], max: [4, 4, 16] }],
  spawns: [],
  spots: [],
  puddles: [{ x: 0, z: -10, rx: 2, rz: 2 }],
  lamps: [],
  opening: { at: [0, 0, 0], yaw: 0, team: 0 },
  boss: { at: [0, 0, 0], yaw: 0, team: 1 },
}

test('the cover map stops rain on roofs and rooms and ignores invisible walls', () => {
  const c = buildCover(level, [0.894, 0.447, 0], 256)
  assert.ok(Math.abs(coverAt(c, c.top, 0, 0) - 3.2) < 1e-4)
  assert.equal(coverAt(c, c.top, 0, 13), 4)
  assert.equal(coverAt(c, c.top, -15, 0), 0)
  assert.equal(coverAt(c, c.top, 12, 3), 2)
  assert.equal(coverAt(c, c.top, 14, 0), 0)
  assert.ok(coverAt(c, c.wet, 0, -10) > 0.9)
  assert.ok(coverAt(c, c.shade, -5, 0) > 1.5)
  assert.equal(coverAt(c, c.shade, 5, 0), 0)
})

test('floors, sun rays and drips follow the solids', () => {
  const g = new Ground(level)
  assert.equal(g.floor(0, 1.5, 0), 0)
  assert.ok(Math.abs(g.floor(0, 4, 0) - 3.2) < 1e-6)
  assert.equal(g.floor(12, 2.5, 3), 2)
  assert.ok(g.cast(-1, 1, 0, 0.6, 0.8, 0, 50) < 5)
  assert.equal(g.cast(6, 1, 0, 0.6, 0.8, 0, 50), Infinity)
  const drips = g.drips(100)
  assert.ok(drips.length > 10)
  for (const d of drips) assert.ok(Math.max(Math.abs(d.x), Math.abs(d.z)) > 3)
})

test('a pane breaks into shards that fill it, small near the hit', () => {
  const shards = fracture(1.6, 1.4, 0.2, -0.1, new Dice(3))
  const area = shards.reduce((s, q) => s + q.area, 0)
  assert.ok(Math.abs(area - 1.6 * 1.4) < 0.01)
  assert.ok(shards.length > 100 && shards.length < 700)
  const mean = (list: typeof shards): number => list.reduce((s, q) => s + q.area, 0) / list.length
  assert.ok(mean(shards.filter((s) => s.dist < 0.15)) * 5 < mean(shards.filter((s) => s.dist > 0.6)))
  for (const s of shards) assert.ok(Math.abs(s.x + s.ax) <= 0.8001 && Math.abs(s.y + s.ay) <= 0.7001)
  assert.ok(fracture(8, 5, 0, 0, new Dice(4)).length < 1200)
})

test('a casing bounces and comes to rest on its side', () => {
  const b = new Bodies(4, { bounce: 0.38, grip: 0.65, drag: 0.3, rest: 0.35, flat: 'z' })
  const i = b.add(0, 1.4, 0, 1.5, 1, 0, 0.5, 0.006, 20, 25, new Dice(1))
  let bounced = false
  let falling = false
  for (let n = 0; n < 600; n++) {
    b.step(1 / 120)
    if (b.vel[1] < 0) falling = true
    else if (falling && b.vel[1] > 0) bounced = true
  }
  assert.ok(bounced)
  assert.equal(b.state[i], 2)
  assert.ok(Math.abs(b.pos[1] - 0.506) < 1e-4)
  const axis = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(b.rot, 0))
  assert.ok(Math.abs(axis.y) < 1e-3)
})

test('decals only stick to solids and the ground', () => {
  const g = new Ground(level)
  assert.ok(Math.abs(g.room(12.5, 1.5, 1, 1, 0, 0) - 0.5) < 1e-6)
  assert.equal(g.room(20, 1.5, 1, 1, 0, 0), -1)
  assert.equal(g.room(20, 0, 1, 0, 1, 0), Infinity)
  assert.equal(g.room(-13, 1, 0, 1, 0, 0), -1)
})

const world: WorldView = {
  level,
  sun: new DirectionalLight(0xffffff, 3),
  toSun: new Vector3(0.9, 0.4, 0),
  sunColor: new Color(3, 2.4, 1.8),
  skyColor: new Color(0.4, 0.45, 0.5),
  groundColor: new Color(0.1, 0.09, 0.08),
  light: () => undefined,
  ambient: (_at, out) => out.setRGB(0.3, 0.3, 0.3),
  shelter: () => 0,
  setPane: () => undefined,
  setHazard: () => undefined,
  refine: () => Promise.resolve(),
  prepare: () => undefined,
  toggle: () => undefined,
}

interface Range {
  rounds: Rounds
  frame: Frame
  shot: (id: number, far: number, hero?: boolean) => Round
}

const blank = new Texture()
const books = { solid: blank, litA: blank, litB: blank, liquid: blank }

function range(): Range {
  const group = new Group()
  const air = new Air(world, group)
  air.slow = 1
  const rounds = new Rounds(air, new Rain(air, group), books, new Town(level), group)
  const camera = new PerspectiveCamera()
  camera.updateMatrixWorld()
  const frame: Frame = { dt: 0.001, real: 1 / 60, time: 0, slow: 1, camera }
  const shot = (id: number, far: number, hero = false): Round => ({
    id,
    weapon: 'sniper',
    team: 1,
    from: [0, 1, -far - 10],
    pos: [0, 1, -far],
    vel: [0, 0, 400],
    age: 0.02,
    hero,
  })
  return { rounds, frame, shot }
}

test('the followed round is drawn when more rounds fly than there are slots', () => {
  const { rounds, frame, shot } = range()
  const crowd = Array.from({ length: 60 }, (_, i) => shot(i, 2 + i))
  rounds.set(crowd, frame)
  rounds.draw(0.001)
  assert.equal(rounds.heroOn, false)
  const all = [...crowd, shot(99, 1, true)]
  for (let i = 0; i < 3; i++) {
    rounds.set(all, frame)
    rounds.draw(0.001)
    assert.equal(rounds.heroOn, true)
    assert.equal(rounds.heroSlug.mesh.geometry.instanceCount, 1)
  }
  assert.ok(rounds.slugs.mesh.geometry.instanceCount >= 46, 'the near rounds keep their slots')
})

test('the followed round takes the slot of a round that just ended, not of one in the air', () => {
  const { rounds, frame, shot } = range()
  const crowd = Array.from({ length: 48 }, (_, i) => shot(i, 2 + i))
  rounds.set(crowd, frame)
  rounds.draw(0.001)
  assert.equal(rounds.slugs.mesh.geometry.instanceCount, 48)
  rounds.set([...crowd.filter((r) => r.id !== 20), shot(99, 1, true)], frame)
  rounds.draw(0.001)
  assert.equal(rounds.heroSlug.mesh.geometry.instanceCount, 1)
  assert.equal(rounds.slugs.mesh.geometry.instanceCount, 47)
})

test('the followed round claims before the others, so none of them loses its slot to it', () => {
  const { rounds, frame, shot } = range()
  const crowd = Array.from({ length: 48 }, (_, i) => shot(i, 2 + i))
  rounds.set(crowd, frame)
  rounds.draw(0.001)
  const flying = crowd.filter((r) => r.id !== 20)
  rounds.set([...flying, shot(70, 30.5), shot(99, 1, true)], frame)
  rounds.draw(0.001)
  const { mesh, data } = rounds.slugs
  const drawn = Array.from({ length: mesh.geometry.instanceCount }, (_, i) => data[i * 16 + 2])
  assert.deepEqual(
    flying.map((r) => r.pos[2]).filter((z) => !drawn.includes(z)),
    [],
  )
  assert.equal(rounds.heroSlug.mesh.geometry.instanceCount, 1)
})

test('other rounds keep a short trail from the first frame of the bullet camera on', () => {
  const { rounds, frame, shot } = range()
  const lone = shot(1, 12)
  const reach = (list: readonly Round[]): number => {
    rounds.set(list, frame)
    rounds.draw(0.001)
    return rounds.trails.data[7]
  }
  assert.ok(reach([lone]) > 5)
  assert.ok(reach([lone, shot(2, 1, true)]) < 0.7)
  const after = reach([lone])
  assert.ok(after < 1, `the trail grows back slowly, not to ${after} in one frame`)
})

test('red mist is gone after a moment of real time while the clock stands still', () => {
  const group = new Group()
  const smoke = new Smoke(new Air(world, group), books, group, 8, false)
  for (const rush of [0, 1]) {
    const p = smoke.begin(WISP, 0, 1, 0)
    p.life = 0.3
    p.rush = rush
    smoke.emit()
  }
  smoke.flush()
  assert.equal(smoke.live, 2)
  for (let i = 0; i < 20; i++) smoke.flush(1 / 60)
  assert.equal(smoke.live, 1)
})

test('a dome bursts and fades when its holder is gone, and never goes out at once', () => {
  const group = new Group()
  const domes = new Bubbles(new Air(world, group), group)
  const mesh = group.children.find((o) => o.name === 'fx bubbles')
  assert.ok(mesh)
  const dome: Bubble = { id: 3, at: [0, 1, 0], floor: 0, open: 1, reach: 9, holds: true }
  for (let i = 0; i < 30; i++) domes.set([dome], 1 / 60)
  assert.equal(mesh.visible, true)
  let frames = 0
  for (; mesh.visible && frames < 200; frames++) domes.set([], 1 / 60)
  assert.ok(frames > 12 && frames < 60, `${frames} frames`)
})

test('the town is captured without switching off a light', () => {
  const group = new Group()
  const air = new Air(world, group)
  const mesh = new Mesh()
  group.add(mesh)
  const lights = group.children.filter((o) => o instanceof Light)
  assert.equal(lights.length, air.u.uFlashAt.value.length)
  const scene = new Scene()
  const seen: [boolean, number][] = []
  const faces: number[] = []
  let into: WebGLRenderTarget | null = null
  const renderer = {
    coordinateSystem: WebGLCoordinateSystem,
    autoClear: true,
    shadowMap: { autoUpdate: true },
    getRenderTarget: () => null,
    setRenderTarget(target: WebGLRenderTarget | null, face?: number) {
      into = target
      if (face !== undefined) faces.push(face)
    },
    render(drawn: Scene) {
      if (drawn === scene) seen.push([!mesh.visible && lights.every((l) => l.visible), into?.samples ?? 0])
    },
  } as unknown as WebGLRenderer
  const town = new Town(level)
  for (let i = 0; i < 20; i++) town.look(renderer, scene, group)
  assert.deepEqual(
    seen,
    Array.from({ length: 6 }, () => [true, 4]),
  )
  assert.deepEqual(faces, [0, 1, 2, 3, 4, 5])
  assert.ok(mesh.visible)
  assert.equal(town.uniforms.uTown.value, 1)
})

test('every hidden effect is drawn twice while loading and hidden again', () => {
  const group = new Group()
  const geometry = new InstancedBufferGeometry()
  geometry.instanceCount = 0
  const mesh = new Mesh(geometry)
  mesh.visible = false
  group.add(mesh)
  const rehearsal = new Rehearsal(group)
  const state = (): string => `${mesh.visible} ${geometry.instanceCount}`
  const shown = Array.from({ length: 4 }, () => {
    rehearsal.end()
    const rest = state()
    rehearsal.begin()
    return [rest, state()]
  })
  const [off, on] = ['false 0', 'true 1']
  assert.deepEqual(shown, [
    [off, on],
    [off, on],
    [off, off],
    [off, off],
  ])
})

test('the bullet is a smooth ogive without dents', () => {
  const rings = bulletRings(48)
  const nose = rings.filter((r) => r[1] >= -0.03)
  for (let i = 1; i < nose.length; i++) {
    assert.ok(nose[i][0] <= nose[i - 1][0] + 1e-9, `the radius grows again at ${nose[i][1]}`)
    assert.ok(nose[i][1] > nose[i - 1][1], `the outline runs back at ${nose[i][1]}`)
  }
  const slope = (i: number): number => (nose[i][0] - nose[i - 1][0]) / (nose[i][1] - nose[i - 1][1])
  for (let i = 2; i < 48; i++) assert.ok(slope(i) < slope(i - 1) + 1e-9, 'the curve bends one way only')
  assert.ok(nose[nose.length - 1][0] < 1e-6, 'the tip is closed')
})

test('every clock part is a closed lit shape of its own size', () => {
  const parts: [string, BufferGeometry, number][] = [
    ['wheel', wheel({ teeth: 34, depth: 0.09, spokes: 5, rim: 0.12 }), 1],
    ['pinion', pinion(), 1.9],
    ['balance', balance(), 1.08],
    ['screw', screw(), 2.06],
    ['jewel', jewel(), 1.34],
    ['bezel', bezel(), 1],
    ['hand', hand(), 1],
    ['bridge', bridge(), 1.02],
  ]
  for (const [name, g, reach] of parts) {
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    let far = 0
    for (let i = 0; i < p.count; i++) {
      const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i))
      assert.ok(Math.abs(l - 1) < 1e-3, `${name} has a normal of length ${l}`)
      far = Math.max(far, Math.abs(p.getX(i)), Math.abs(p.getY(i)), Math.abs(p.getZ(i)))
    }
    assert.ok(Math.abs(far - reach) < 0.03, `${name} reaches ${far}`)
    assert.ok(p.count / 3 < 4500, `${name} has ${p.count / 3} triangles`)
  }
  assert.equal(mainspring(10).getIndex()?.count, 10 * 4 * 6)
})

test('the dial breaks into pieces that fill it', () => {
  for (let seed = 1; seed < 20; seed++) {
    let area = 0
    for (const [a, b, c] of crackDisc(new Dice(seed), seed % 3))
      area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
    assert.ok(area > Math.PI * 0.97 && area < Math.PI * 1.15, `seed ${seed} covers ${area}`)
  }
})

test('a part that flies at a wall comes back from it', () => {
  const b = new Bodies(1, { bounce: 0.36, grip: 0.6, drag: 0.5, rest: 0.4, flat: 'disc' })
  const i = b.add(0, 1.3, 0, 4, 1, 0, 0, 0.01, 20, 10, new Dice(5))
  b.wall.set([-1, 0, -0.8], i * 3)
  let far = 0
  for (let n = 0; n < 900; n++) {
    b.step(1 / 120)
    far = Math.max(far, b.pos[0])
  }
  assert.ok(far > 0.7 && far < 0.84, `went to ${far}`)
  assert.equal(b.state[i], 2)
  const axis = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(b.rot, 0))
  assert.ok(Math.abs(axis.y) > 0.999, 'a wheel lies flat')
})

test('fxPath keeps the lab-page prefix only under /lab/ with a relative base', () => {
  assert.equal(fxPath('fx/smoke.webp', './', '/lab/fx.html'), '../fx/smoke.webp')
  assert.equal(fxPath('fx/smoke.webp', './', '/games/stillfall/lab/fx.html'), '../fx/smoke.webp')
  assert.equal(fxPath('fx/smoke.webp', './', '/'), 'fx/smoke.webp')
  assert.equal(fxPath('fx/smoke.webp', './', '/index.html'), 'fx/smoke.webp')
  assert.equal(fxPath('fx/smoke.webp', '/', '/lab/fx.html'), 'fx/smoke.webp')
})

test('loadBooks packs books[0] as RGFormat, decodes smoke books sequentially, and closes every bitmap', async () => {
  const events: string[] = []
  const targets: WebGLRenderTarget[] = []
  let active: WebGLRenderTarget | null = null
  let asked = false
  let unbuilt = 2
  class Built {}
  Object.assign(globalThis, { WebGLProgram: Built })
  const renderer = {
    autoClear: false,
    initTexture: () => events.push('init:liquid'),
    getRenderTarget: () => active,
    setRenderTarget(t: WebGLRenderTarget | null) {
      active = t
      if (t && asked) targets.push(t)
    },
    compile: () => (asked = active !== null),
    getContext: () => ({ getExtension: () => ({}), getProgramParameter: () => --unbuilt < 0 }),
    info: { programs: [{ program: new Built() }] },
    render: () => events.push(`render:${targets.length}:${unbuilt < 0 ? 'built' : 'not built'}`),
  } as unknown as WebGLRenderer
  const labels = new Map<ArrayBuffer, string>()
  const closed: string[] = []
  const io: BookIO = {
    bytes(path) {
      events.push(`fetch:${path}`)
      const buf = new ArrayBuffer(4)
      labels.set(buf, path)
      return Promise.resolve(buf)
    },
    decode(data) {
      const name = labels.get(data) ?? 'unknown'
      events.push(`decode:${name}`)
      const bitmap = {
        width: 4,
        height: 4,
        close() {
          closed.push(name)
          events.push(`close:${name}`)
        },
      } as unknown as ImageBitmap
      return Promise.resolve(bitmap)
    },
  }
  const result = await loadBooks(renderer, io)
  assert.equal(result.solid.format, RGFormat)
  assert.equal(result.litA.format, RGBAFormat)
  assert.equal(result.litB.format, RGBAFormat)
  assert.equal(result.liquid.flipY, false)
  assert.equal(targets.length, 3)
  assert.equal(targets[0].width, 4096)
  assert.equal(targets[0].height, 2048)
  assert.equal(targets[0].texture.format, RGFormat)
  assert.equal(targets[1].texture.format, RGBAFormat)
  assert.equal(targets[2].texture.format, RGBAFormat)
  assert.equal(active, null)
  assert.equal(renderer.autoClear, false)
  assert.deepEqual(closed, ['fx/liquid.webp', 'fx/smoke.webp', 'fx/smoke-light.webp'])
  assert.deepEqual(events.slice(0, 3), ['fetch:fx/smoke.webp', 'fetch:fx/smoke-light.webp', 'fetch:fx/liquid.webp'])
  assert.deepEqual(
    events.filter((e) => e.startsWith('render')),
    ['render:1:built', 'render:2:built', 'render:3:built'],
  )
  assert.ok(events.indexOf('close:fx/liquid.webp') > events.indexOf('init:liquid'))
  assert.ok(events.indexOf('close:fx/smoke.webp') < events.indexOf('decode:fx/smoke-light.webp'))
})

test('noiseTexture memoizes by size and ignores premature dispose', () => {
  const a = noiseTexture(64)
  const b = noiseTexture(64)
  const c = noiseTexture(32)
  assert.equal(a, b)
  assert.notEqual(a, c)
  let disposed = 0
  a.addEventListener('dispose', () => disposed++)
  a.dispose()
  assert.equal(disposed, 0)
  assert.equal(noiseTexture(64), a)
})

test('debris heaps stay hidden at zero instances and toggle visibility with live chips and splinters', () => {
  const group = new Group()
  const air = new Air(world, group)
  const debris = new Debris(air, new Town(level), group)
  const chips = group.children.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === 'fx chips')
  const slivers = group.children.find(
    (o): o is InstancedMesh => o instanceof InstancedMesh && o.name === 'fx splinters',
  )
  assert.ok(chips && slivers)
  assert.equal(chips.visible, false)
  assert.equal(slivers.visible, false)
  debris.throw(false, 0, 1, 0, 1, 2, 0, 0.1, [0.5, 0.5, 0.5], 0, 1)
  debris.update(0.016)
  assert.equal(chips.visible, true)
  assert.equal(chips.count, 1)
  assert.equal(slivers.visible, false)
  debris.throw(true, 0, 1, 0, 1, 2, 0, 0.1, [0.5, 0.4, 0.3], 0, 1)
  debris.update(0.016)
  assert.equal(slivers.visible, true)
  assert.equal(slivers.count, 1)
  debris.clear()
  assert.equal(chips.visible, false)
  assert.equal(chips.count, 0)
  assert.equal(slivers.visible, false)
  assert.equal(slivers.count, 0)
})

function dropsOf(away: number): number[] {
  const group = new Group()
  const air = new Air(world, group)
  air.eye.set(0, 1.6, 20)
  const kit: Kit = {
    air,
    dice: new Dice(7),
    smoke: new Smoke(air, books, group, 8, false),
    blast: new Smoke(air, books, group, 8, true),
    bits: new Bits(air, group, 200),
    flashes: new Flashes(air, group),
    sheets: new Sheets(air, blank, group),
    marks: new Marks(air, group),
    debris: new Debris(air, new Town(level), group),
    glass: new Glass(air, group),
    curls: new Curls(air, group),
  }
  impact(kit, [0, 1.3, 20 - away], [0, 0, 1], [0, 0, -1], 'flesh', 1)
  const { data, stride, used } = kit.bits.pool
  return Array.from({ length: used }, (_, i) => data[i * stride + 8])
}

test("a hit at arm's length throws many fine drops, one across the street the few it always had", () => {
  const near = dropsOf(1)
  const far = dropsOf(10)
  assert.ok(near.length >= 36 && near.length <= 50, `${near.length} drops near`)
  assert.ok(far.length >= 14 && far.length <= 20, `${far.length} drops far`)
  assert.ok(near.every((half) => half < 0.0041))
  assert.ok(far.every((half) => half > 0.0018 && half < 0.0081))
  assert.deepEqual(dropsOf(3.2), far)
})

import {
  AdditiveBlending,
  Color,
  CustomBlending,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HalfFloatType,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import type { Blending, BufferGeometry, Material, MeshPhysicalMaterial, WebGLRenderer } from 'three'
import type { AwardId } from '../../sim/awards.ts'
import { makeScreen } from '../render/pass.ts'
import { halo } from './dial.ts'
import { builtSoFar } from '../render/ready.ts'
import { carveEmblems, EMBLEMS, makeEmblem } from './emblems.ts'
import type { Metal } from './emblems.ts'
import { disc, hand, joined, orb, outline, polar, stamp, TAU, toothed, turned } from './forms.ts'
import type { Point } from './forms.ts'
import { FACE, metals, WELL } from './metals.ts'
import { Movement, RAYS, SEATS } from './motion.ts'
import { studioLight } from './studio.ts'

export interface Spot {
  x: number
  y: number
  r: number
  fade: number
}

export interface Badge {
  readonly live: boolean
  award(id: AwardId, chain: number, slowed: boolean): void
  step(real: number, slow: number): void
  draw(at: Spot, width: number, height: number): void
  queue(): void
  warm(): void
  reset(): void
}

const REACH = 1.78
const SHARP = 1.5
const DARK = 5
const STONE = 0.964

const LAY = `
varying vec2 vAt;
uniform vec4 place;
void main() {
  vAt = position.xy * 0.5 + 0.5;
  gl_Position = vec4(place.xy + position.xy * place.zw, 0.0, 1.0);
}`

const SHOW = `
varying vec2 vAt;
uniform sampler2D map;
uniform float fade;
vec3 film(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  if (vAt.x < 0.0 || vAt.y < 0.0 || vAt.x > 1.0 || vAt.y > 1.0) discard;
  vec4 t = texture2D(map, vAt);
  float a = clamp(t.a, 0.0, 1.0);
  vec3 c = film(t.rgb / max(a, 1e-3));
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  gl_FragColor = vec4(c * a, a) * fade;
}`

const seatAt = (i: number): Point => polar(STONE, ((i + 1) / SEATS) * TAU)

const veil = (size: number, blending: Blending, stops: readonly (readonly [number, string])[]): Mesh =>
  new Mesh(
    new PlaneGeometry(size, size),
    new MeshBasicMaterial({ map: halo(256, stops), transparent: true, depthWrite: false, toneMapped: false, blending }),
  )

function spike(): BufferGeometry {
  const thin = outline([
    [0, 1.62],
    [0.034, 1.2],
    [0.02, 0.9],
    [-0.02, 0.9],
    [-0.034, 1.2],
  ])
  return stamp(thin, { depth: 0.004, bevel: 0.019, rounds: 1, crease: 0.1 }).translate(0, -0.9, -0.24)
}

export async function mintBadge(renderer: WebGLRenderer): Promise<Badge> {
  await carveEmblems()
  const badge = createBadge(renderer)
  badge.queue()
  await builtSoFar(renderer)
  badge.warm()
  return badge
}

export const badgeTarget = (): WebGLRenderTarget =>
  new WebGLRenderTarget(4, 4, {
    type: HalfFloatType,
    samples: 4,
    stencilBuffer: false,
    resolveDepthBuffer: false,
  })

export function createBadge(renderer: WebGLRenderer): Badge {
  const scene = new Scene()
  const camera = new PerspectiveCamera(24, 1, 0.5, 40)
  camera.position.z = REACH / Math.tan((12 * Math.PI) / 180)
  const kit = metals()
  scene.environment = studioLight(renderer)
  const key = new DirectionalLight(new Color(1, 0.93, 0.82), 2.2)
  key.position.set(-2.4, 3.4, 4)
  const rim = new DirectionalLight(new Color(0.55, 0.85, 1), 0)
  rim.position.set(3, -1.4, 2.4)
  const back = veil(3.5, NormalBlending, [
    [0, 'rgba(4,5,7,0.62)'],
    [0.56, 'rgba(4,5,7,0.5)'],
    [0.8, 'rgba(4,5,7,0.16)'],
    [1, 'rgba(4,5,7,0)'],
  ])
  const burst = veil(3.5, AdditiveBlending, [
    [0, 'rgba(255,240,214,1)'],
    [0.42, 'rgba(255,206,140,0.5)'],
    [0.62, 'rgba(255,170,84,0.2)'],
    [0.82, 'rgba(255,150,60,0.05)'],
    [1, 'rgba(255,140,50,0)'],
  ])
  back.position.z = -0.6
  back.renderOrder = -2
  burst.position.z = -0.5
  burst.renderOrder = -1
  const root = new Group()
  const medal = new Group()
  const gears = new Group()
  const blade = new Group()
  root.add(medal, gears, blade)
  scene.add(key, rim, back, burst, root)

  const add = (parent: Group, geometry: BufferGeometry, material: Material, z = 0): Mesh => {
    const mesh = new Mesh(geometry, material)
    mesh.position.z = z
    parent.add(mesh)
    return mesh
  }
  const bezel = turned([
    [0.868, 0.02],
    [0.875, 0.075],
    [0.9, 0.1],
    [0.925, 0.1],
    [0.94, 0.074],
    [0.985, 0.066],
    [1.005, 0.084],
    [1.03, 0.07],
    [1.045, 0.03],
    [1.045, -0.05],
    [1.0, -0.08],
    [0.86, -0.08],
  ])
  const coin = stamp(toothed({ count: 120, root: 1.042, tip: 1.066, inner: 0.99 }), { depth: 0.06, bevel: 0.004 })
  add(root, joined([bezel, coin.translate(0, 0, -0.05)]), kit.brass)
  const face = add(root, new RingGeometry(WELL, FACE, 96, 1), kit.cream)
  const lip = turned([
    [0.57, -0.06],
    [0.575, 0.035],
    [0.6, 0.055],
    [0.625, 0.035],
    [0.632, 0],
  ])
  const collars = Array.from({ length: SEATS }, (_, i) => {
    const collar = turned(
      [
        [0.05, 0.03],
        [0.058, 0.11],
        [0.071, 0.12],
        [0.082, 0.1],
        [0.084, 0.05],
      ],
      28,
    )
    return collar.translate(...seatAt(i), 0)
  })
  add(root, joined([lip, ...collars]), kit.gold)
  const pits = Array.from({ length: SEATS }, (_, i) => disc(0.058, 0, ...seatAt(i)))
  add(root, stamp(pits, { depth: 0.01, bevel: 0 }), kit.pit, 0.085)
  add(medal, new CylinderGeometry(WELL, WELL, 0.04, 72).rotateX(Math.PI / 2), kit.black, -0.05)

  const wheel = stamp(toothed({ count: 48, root: 1.1, tip: 1.19, inner: 0.98 }), { depth: 0.05, bevel: 0.012 })
  add(gears, wheel, kit.brass, -0.13)
  const pins = Array.from({ length: 12 }, (_, i) => disc(0.013, 0, ...polar(1.072, (i / 12) * TAU)))
  add(gears, stamp(pins, { depth: 0.03, bevel: 0.006 }), kit.blued, -0.08)
  const saw = stamp(toothed({ count: 22, root: 1.12, tip: 1.3, inner: 0.98, hook: 1 }), { depth: 0.03, bevel: 0.012 })
  add(blade, saw, kit.steel, -0.13)

  const rays = new InstancedMesh(spike(), kit.gold, RAYS / 2)
  const darts = new InstancedMesh(spike(), kit.blued, RAYS / 2)
  for (const m of [rays, darts]) m.frustumCulled = false
  root.add(rays, darts)

  const ruby = kit.ruby as MeshPhysicalMaterial
  const gem = orb(0.066).scale(1, 1, 0.7)
  const stones = Array.from({ length: SEATS }, (_, i) => {
    const material = ruby.clone()
    const mesh = add(root, gem, material, 0.1)
    const [x, y] = seatAt(i)
    mesh.position.set(x, y, 0.1)
    return { mesh, material }
  })
  const long = add(root, hand({ length: 0.855, tail: 0.3, width: 0.05 }), kit.blued, 0.03)
  const short = add(root, hand({ length: 0.66, tail: 0.3, width: 0.066 }), kit.blued, 0.012)

  const emblems = new Map<AwardId, Group>()
  for (const id of EMBLEMS) {
    const group = new Group()
    for (const [metal, geometry] of Object.entries(makeEmblem(id)) as [Metal, BufferGeometry][]) {
      const mesh = add(group, geometry, kit[metal])
      if (metal === 'shine' || metal === 'chill') mesh.renderOrder = 2
    }
    group.scale.set(0.52, 0.52, 0.36)
    group.position.z = 0.06
    group.visible = false
    medal.add(group)
    emblems.set(id, group)
  }

  const target = badgeTarget()
  const place = { value: { x: 0, y: 0, z: 1, w: 1 } }
  const fade = { value: 1 }
  const lay = new ShaderMaterial({
    uniforms: { map: { value: target.texture }, place, fade },
    vertexShader: LAY,
    fragmentShader: SHOW,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    toneMapped: false,
  })
  const screen = makeScreen(renderer)
  const clear = new Color()
  const motion = new Movement()
  const matrix = new Matrix4()
  const spin = new Quaternion()
  const where = new Vector3()
  const grow = new Vector3()
  const forward = new Vector3(0, 0, 1)
  let now: AwardId = 'kill'
  let last: AwardId = 'kill'
  let cool = 0
  let clock = 0

  const only = (id: AwardId): void => {
    const shown = emblems.get(id) ?? emblems.get('kill')
    for (const g of emblems.values()) g.visible = g === shown
  }

  function fan(): void {
    for (let i = 0; i < RAYS; i++) {
      const wide = i % 2 === 0
      const a = ((i + 0.5) / RAYS) * TAU
      const [x, y] = polar(0.9, a)
      const reach = Math.max(1e-3, motion.reach(i) * (wide ? 1 : 0.7))
      spin.setFromAxisAngle(forward, -a)
      matrix.compose(where.set(x, y, 0), spin, grow.set(wide ? 1.25 : 1, reach, 1))
      ;(wide ? rays : darts).setMatrixAt(i >> 1, matrix)
    }
    rays.instanceMatrix.needsUpdate = darts.instanceMatrix.needsUpdate = true
    rays.visible = darts.visible = motion.chain >= 3
  }

  function pose(): void {
    root.scale.setScalar(motion.size.x)
    root.rotation.set(motion.turn.x, Math.sin(clock * 1.7) * 0.13 + motion.lean.x * 0.5, motion.lean.x)
    const shown = motion.turned ? now : last
    only(shown)
    medal.rotation.x = motion.flip
    face.material = motion.chain >= DARK ? kit.night : kit.cream
    gears.rotation.z = -motion.ring.x
    blade.rotation.z = -motion.ring.x * 1.5 - motion.age * 9 * Math.exp(-motion.age * 2.4)
    blade.visible = shown === 'saw'
    gears.visible = !blade.visible && motion.chain >= 2
    long.rotation.z = -motion.hand.x
    short.rotation.z = -motion.hour.x
    fan()
    stones.forEach((s, i) => {
      const lit = motion.seat(i)
      s.mesh.visible = lit > 0
      s.mesh.scale.setScalar(1 + motion.press(i))
      s.material.emissiveIntensity = motion.glow(i)
    })
    scene.environmentRotation.set(0.2 + motion.turn.x * 0.3, clock * 0.55, 0)
    rim.intensity = cool * 5
    key.intensity = 2.2 + motion.flash * 9
    const held = motion.chain >= DARK ? 0.34 : 0
    ;(burst.material as MeshBasicMaterial).opacity = Math.min(1, held + motion.flash)
    burst.scale.setScalar(0.7 + 0.3 * Math.min(1, motion.age * 7))
  }

  function paint(size: number): void {
    const px = Math.max(16, Math.min(1400, Math.ceil(size)))
    if (target.width !== px) target.setSize(px, px)
    const auto = renderer.autoClear
    const old = renderer.getClearColor(clear)
    const alpha = renderer.getClearAlpha()
    renderer.autoClear = true
    renderer.setRenderTarget(target)
    renderer.setClearColor(0x000000, 0)
    renderer.render(scene, camera)
    renderer.setClearColor(old, alpha)
    renderer.autoClear = false
    screen.draw(lay, null)
    renderer.autoClear = auto
  }

  return {
    get live() {
      return motion.live
    },
    award(id, chain, slowed) {
      if (!motion.live) last = id
      else if (motion.turned) last = now
      now = id
      motion.strike(chain, id === 'tools' ? 9 : id === 'kill' ? 1.6 : 3)
      if (slowed) cool = 1
    },
    step(real, slow) {
      clock += real
      cool += (slow - cool) * (1 - Math.exp(-real * 6))
      motion.step(real)
    },
    draw(at, width, height) {
      if (!motion.live) return
      pose()
      const half = at.r * REACH
      place.value = {
        x: (at.x / width) * 2 - 1,
        y: 1 - (at.y / height) * 2,
        z: (half / width) * 2,
        w: (half / height) * 2,
      }
      fade.value = motion.fade * at.fade
      paint(half * 2 * SHARP)
    },
    queue() {
      const old = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      for (const m of [kit.night, kit.cream]) {
        face.material = m
        renderer.compile(scene, camera)
      }
      screen.queue([lay], null)
      renderer.setRenderTarget(old)
    },
    warm() {
      for (const o of [...emblems.values(), gears, blade, rays, darts, ...stones.map((s) => s.mesh)]) o.visible = true
      place.value = { x: 9, y: 9, z: 0.01, w: 0.01 }
      for (const m of [kit.cream, kit.night]) {
        face.material = m
        paint(64)
      }
    },
    reset() {
      motion.reset()
      cool = 0
    },
  }
}

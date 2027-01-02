import {
  AddEquation,
  CustomBlending,
  DataTexture,
  LinearFilter,
  MathUtils,
  Matrix4,
  NearestFilter,
  OneFactor,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  SrcAlphaFactor,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  VSMShadowMap,
  ZeroFactor,
} from 'three'
import type { ShaderMaterial, Texture, WebGLRenderTarget } from 'three'
import type { Room } from '../../sim/level.ts'
import type { WorldView } from '../contract.ts'
import { CLUTTER, GATHER_AIR, LAY_AIR, ROOMS, SETTLE_AIR, SHAFT, SMOOTH_AIR } from './air-glsl.ts'
import { HAZE_LEVEL } from './calibrate.ts'
import { blueNoise, cloudNoise } from './noise.ts'
import { makePass, makeTarget, mapSlot, slot } from './pass.ts'
import type { MapSlot, Screen, Slots, Slot } from './pass.ts'
import { lowDivisor, SCOPE } from './tune.ts'
import type { Rgb } from './tune.ts'

export interface ViewSlots extends Slots {
  depthMap: MapSlot
  lens: Slot<Vector4>
  shift: Slot<Vector2>
  fullSize: Slot<Vector2>
}

interface AirLight {
  toSun: Vector3
  sky: Rgb
  sun: Rgb
  shaft: Rgb
  dust: Rgb
  anchor: number
  table: Texture
  probed: boolean
}

export interface AirSwitches {
  occlusion: boolean
  shafts: boolean
  fog: boolean
}

interface AirFrame {
  eye: Matrix4
  viewProj: Matrix4
  world: WorldView
  toSun: Vector3
  clock: number
  shelter: number
  cut: boolean
}

interface Air {
  lay: ShaderMaterial
  light(l: AirLight): void
  resize(width: number, height: number): void
  rest(f: AirFrame): void
  gather(f: AirFrame): void
  readonly shadowed: boolean
}

const AIR_MIX = {
  fog: 0.38,
  shaft: 0.014,
  dust: 0.06,
  dustTop: 1,
  occlusion: 1,
  probe: 1,
  skyBand: 0.2,
  scopeClear: 0.35,
}

function noiseTexture(size: number, a: Float32Array, b: Float32Array, smooth: boolean): DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.round(a[i] * 255)
    data[i * 4 + 1] = Math.round(b[i] * 255)
    data[i * 4 + 3] = 255
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.minFilter = t.magFilter = smooth ? LinearFilter : NearestFilter
  t.needsUpdate = true
  return t
}

function roomGap(r: Room, x: number, y: number, z: number): number {
  const d = (v: number, i: number): number => Math.max(r.min[i] - v, 0, v - r.max[i])
  return Math.hypot(d(x, 0), d(y, 1), d(z, 2))
}

export function nearestRooms(rooms: readonly Room[], x: number, y: number, z: number, most: number): Room[] {
  return rooms
    .map((r) => ({ r, gap: roomGap(r, x, y, z) }))
    .filter((e) => e.gap < SHAFT.indoorReach)
    .sort((a, b) => a.gap - b.gap)
    .slice(0, most)
    .map((e) => e.r)
}

const v3 = (): Slot<Vector3> => slot(new Vector3())

export function makeAir(screen: Screen, scene: Texture, view: ViewSlots, layView: ViewSlots, on: AirSwitches): Air {
  const raw = makeTarget({ crisp: true })
  const mid = makeTarget({ crisp: true })
  const calm = makeTarget({ crisp: true })
  const history = [makeTarget(), makeTarget()]
  const clutter = makeTarget({ width: 64, height: 64 })
  const none = new DataTexture(new Uint8Array([255]), 1, 1, RedFormat)
  none.needsUpdate = true

  const shared = {
    eyeWorld: slot(new Matrix4()),
    toSun: slot(new Vector3(0, 1, 0)),
    medium: slot(new Vector4()),
  }
  const g = {
    ...view,
    ...shared,
    sceneMap: mapSlot(scene),
    clutterMap: mapSlot(clutter.texture),
    shadowMap: mapSlot(none),
    blueMap: mapSlot(noiseTexture(32, blueNoise(32, 7), blueNoise(32, 91), false)),
    cloudMap: mapSlot(noiseTexture(128, cloudNoise(128, 3), cloudNoise(128, 11), true)),
    shadowMatrix: slot(new Matrix4()),
    shade: slot(new Vector4()),
    anchorUv: slot(new Vector2()),
    contact: slot(new Vector4(1.1, 500, 40, 1)),
    roomLo: slot(Array.from({ length: ROOMS }, () => new Vector3())),
    roomHi: slot(Array.from({ length: ROOMS }, () => new Vector3())),
    rooms: slot(0),
    openDust: slot(0),
    clock: slot(0),
    turn: slot(0),
    divisor: slot(2),
  }
  const gather = makePass(GATHER_AIR, g)
  const gatherVsm = makePass(GATHER_AIR, g, { VARIANCE: 1 })
  const c = { shadowMap: g.shadowMap, unshadow: slot(new Matrix4()), spreadUv: slot(0.1) }
  const crowd = makePass(CLUTTER, c)
  const crowdVsm = makePass(CLUTTER, c, { VARIANCE: 1 })
  const along = slot(new Vector2(1, 0))
  const from = mapSlot()
  const smooth = makePass(SMOOTH_AIR, { source: from, along })
  const s = {
    ...view,
    eyeWorld: shared.eyeWorld,
    source: mapSlot(calm.texture),
    past: mapSlot(),
    pastView: slot(new Matrix4()),
    keep: slot(0),
  }
  const settle = makePass(SETTLE_AIR, s)
  const l = {
    ...layView,
    ...shared,
    airMap: mapSlot(history[0].texture),
    skyMap: mapSlot(none),
    skyTint: v3(),
    sunTint: v3(),
    shaftTint: v3(),
    dustTint: v3(),
    mixAir: slot(new Vector4()),
    limits: slot(new Vector4(2500, 2950, 0, 0)),
    divisor: g.divisor,
  }
  const lay = makePass(LAY_AIR, l)
  lay.blending = CustomBlending
  lay.blendEquation = AddEquation
  lay.blendSrc = OneFactor
  lay.blendDst = SrcAlphaFactor
  lay.blendEquationAlpha = AddEquation
  lay.blendSrcAlpha = OneFactor
  lay.blendDstAlpha = ZeroFactor
  lay.allowOverride = false

  let now = 0
  let count = 0
  let fresh = true
  let shadowed = false
  let probed = false
  let anchor = 0.18
  let chosen: Room[] = []
  const chosenAt = new Vector3(1e9, 0, 0)
  const at = new Vector3()
  let chosenFrom: readonly Room[] | null = null

  const pick = (rooms: readonly Room[]): void => {
    if (rooms !== chosenFrom || chosenAt.distanceToSquared(at) > 4) {
      chosen = nearestRooms(rooms, at.x, at.y, at.z, ROOMS)
      chosenAt.copy(at)
      chosenFrom = rooms
    }
    g.rooms.value = chosen.length
    chosen.forEach((r, i) => {
      g.roomLo.value[i].set(r.min[0], r.min[1] - 0.2, r.min[2])
      g.roomHi.value[i].set(r.max[0], r.max[1], r.max[2])
    })
  }

  const fogOf = (): number => {
    const close = MathUtils.smoothstep(1 / view.lens.value.y, SCOPE.from, SCOPE.full)
    return AIR_MIX.fog * (1 - AIR_MIX.scopeClear * close)
  }

  const blur = (src: WebGLRenderTarget, dst: WebGLRenderTarget, x: number, y: number): void => {
    from.value = src.texture
    along.value.set(x, y)
    screen.draw(smooth, dst)
  }

  return {
    lay,
    get shadowed() {
      return shadowed
    },
    light(a) {
      shared.toSun.value.copy(a.toSun)
      l.skyTint.value.fromArray(a.sky)
      l.sunTint.value.fromArray(a.sun)
      l.shaftTint.value.fromArray(a.shaft)
      l.dustTint.value.fromArray(a.dust)
      l.skyMap.value = a.table
      probed = a.probed
      anchor = a.anchor
      fresh = true
      chosenFrom = null
    },
    resize(w, h) {
      const d = lowDivisor(h)
      g.divisor.value = d
      for (const t of [raw, mid, calm, ...history]) t.setSize(Math.ceil(w / d), Math.ceil(h / d))
      fresh = true
    },
    rest(f) {
      shadowed = false
      fresh = true
      shared.eyeWorld.value.copy(f.eye)
      shared.toSun.value.copy(f.toSun)
      shared.medium.value.set(on.fog ? fogOf() : 0, 0, 0, 0)
      l.mixAir.value.set(0, probed ? AIR_MIX.probe : 0, AIR_MIX.skyBand, HAZE_LEVEL)
      l.airMap.value = none
    },
    gather(f) {
      const { sun } = f.world
      const map = sun.shadow.map
      const sm = screen.renderer.shadowMap
      const strength = sun.shadow.intensity ?? 1
      shadowed = on.shafts && sm.enabled && sun.castShadow && sun.visible && map !== null && strength > 0.01
      g.shadowMap.value = shadowed && map ? map.texture : none
      g.shadowMatrix.value.copy(sun.shadow.matrix)
      const box = sun.shadow.camera
      const span = Math.max(1, (box.right - box.left) / (box.zoom || 1))
      const depthSpan = Math.max(1, box.far - box.near)
      g.shade.value.set(shadowed ? 1 : 0, Math.min(sun.shadow.bias, 0) - 0.05 / depthSpan, strength, span)
      const e = sun.shadow.matrix.elements
      g.anchorUv.value.set(e[12] * span, e[13] * span)
      shared.eyeWorld.value.copy(f.eye)
      shared.toSun.value.copy(f.toSun)
      at.setFromMatrixPosition(f.eye)
      const rooms = f.world.level.rooms
      pick(rooms)
      g.openDust.value = rooms.length ? 0 : f.shelter
      g.clock.value = f.clock % 1000
      count = (count + 1) % 64
      g.turn.value = (count * 0.61803398875) % 1
      const size = view.fullSize.value
      g.contact.value.set(1.1, (size.y * 0.5) / view.lens.value.y, on.occlusion ? 45 : 0, 0.27 / anchor)
      shared.medium.value.set(on.fog ? fogOf() : 0, shadowed ? AIR_MIX.shaft : 0, AIR_MIX.dust, AIR_MIX.dustTop)
      l.mixAir.value.set(on.occlusion ? AIR_MIX.occlusion : 0, probed ? AIR_MIX.probe : 0, AIR_MIX.skyBand, HAZE_LEVEL)
      const vsm = sm.type === VSMShadowMap
      if (shadowed) {
        c.unshadow.value.copy(sun.shadow.matrix).invert()
        c.spreadUv.value = Math.min(0.3, 6 / span)
        screen.draw(vsm ? crowdVsm : crowd, clutter)
      }
      screen.draw(vsm ? gatherVsm : gather, raw)
      blur(raw, mid, 1, 0)
      blur(mid, calm, 0, 1)
      s.past.value = history[now].texture
      s.keep.value = fresh || f.cut ? 0 : 0.85
      now = 1 - now
      screen.draw(settle, history[now])
      l.airMap.value = history[now].texture
      s.pastView.value.copy(f.viewProj)
      fresh = false
    },
  }
}

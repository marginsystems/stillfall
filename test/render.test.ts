import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AdditiveBlending,
  CustomBlending,
  MeshBasicMaterial,
  NoBlending,
  NormalBlending,
  Object3D,
  PerspectiveCamera,
  Scene,
  Texture,
  WebGLRenderTarget,
} from 'three'
import type { Material } from 'three'
import { nearestRooms } from '../src/view/render/air.ts'
import { balance } from '../src/view/render/calibrate.ts'
import { blueNoise } from '../src/view/render/noise.ts'
import { withoutDepthResolve } from '../src/view/render/pass.ts'
import { drawsLate, makeSplitter } from '../src/view/render/split.ts'
import type { Placement, Surface } from '../src/view/render/split.ts'
import { createMirror } from '../src/view/world/mirror.ts'
import {
  adaptRate,
  anchorLuminance,
  circleOfConfusion,
  cleanLook,
  cleanStep,
  exposureStops,
  EYE,
  fogOpacity,
  henyeyGreenstein,
  hue,
  letterbox,
  lowDivisor,
  luminance,
  neutralLook,
  pickSamples,
  shakeOffset,
  targetExtent,
} from '../src/view/render/tune.ts'

test('four samples are chosen when both formats offer them', () => {
  assert.equal(pickSamples([8, 4, 2], [4, 2]), 4)
  assert.equal(pickSamples([16, 8], [8, 16]), 8)
  assert.equal(pickSamples([2], [4, 2]), 2)
  assert.equal(pickSamples([], [4]), 0)
  assert.equal(pickSamples(null, [4]), 0)
})

test('target size follows the pixel ratio and respects limits', () => {
  assert.deepEqual(targetExtent(1280, 720, 1.5, 8192), { width: 1920, height: 1080 })
  assert.deepEqual(targetExtent(0, 0, 1, 8192), { width: 2, height: 2 })
  assert.equal(targetExtent(8000, 4000, 2, 8192).width, 8192)
  assert.equal(lowDivisor(1080), 2)
  assert.equal(lowDivisor(540), 2)
  assert.equal(lowDivisor(2160), 4)
})

test('broken look values fall back to safe ones', () => {
  const look = cleanLook(
    { ...neutralLook(), slow: NaN, hurt: 7, focus: -3, exposure: Infinity, fade: -1 },
    neutralLook(),
  )
  assert.equal(look.slow, 0)
  assert.equal(look.hurt, 1)
  assert.equal(look.focus, 0.1)
  assert.equal(look.exposure, 1)
  assert.equal(look.fade, 0)
  assert.equal(cleanStep(NaN), 0)
  assert.equal(cleanStep(-1), 0)
})

test('exposure adapts most of the way in about a second at any frame rate', () => {
  const run = (rate: number, rising: boolean): number => {
    let v = 0
    for (let i = 0; i < rate; i++) v += (1 - v) * adaptRate(1 / rate, rising)
    return v
  }
  for (const rising of [true, false]) {
    assert.ok(run(60, rising) > 0.8 && run(60, rising) < 0.99)
    assert.ok(Math.abs(run(30, rising) - run(144, rising)) < 1e-6)
  }
  assert.equal(adaptRate(0, true), 0)
})

test('exposure stays in a limited range and only rescues absurd scales', () => {
  assert.equal(exposureStops(-2, -2), 0)
  assert.ok(exposureStops(-3, -2) > 0 && exposureStops(-3, -2) < 1)
  assert.equal(exposureStops(-5.4, -2), EYE.brighter)
  assert.equal(exposureStops(1, -2), EYE.darker)
  assert.ok(exposureStops(-14, -2) > 8)
  assert.equal(exposureStops(NaN, -2), 0)
})

test('the exposure anchor scales with the light of the world', () => {
  const a = anchorLuminance({ sun: 5, ambient: 0.4, sky: 0.6 })
  const b = anchorLuminance({ sun: 500, ambient: 40, sky: 60 })
  assert.ok(Math.abs(b / a - 100) < 1e-6)
  assert.equal(anchorLuminance({ sun: 0, ambient: 0, sky: 0 }), 0.18)
  assert.ok(Math.abs(luminance(hue([2, 1, 0.5])) - 1) < 1e-9)
  const lit = balance({
    sunPower: 5.7,
    sunHue: hue([1, 0.66, 0.38]),
    skyHue: hue([0.4, 0.4, 0.5]),
    skyGiven: 0.4,
    ambient: 0,
    skySeen: 0,
  })
  for (const c of [lit.sky, lit.sun, lit.shaft, lit.dust]) assert.ok(c.every((v) => Number.isFinite(v) && v > 0))
})

test('fog is gentle nearby and strong at the horizon', () => {
  assert.ok(fogOpacity(1.7, 0, 50) < 0.08)
  assert.ok(fogOpacity(1.7, 0, 300) > 0.12)
  assert.ok(fogOpacity(1.7, 0, 1500) > 0.5 && fogOpacity(1.7, 0, 2500) < 0.9)
  assert.ok(fogOpacity(1.7, 0.5, 1000) < fogOpacity(1.7, 0, 1000))
  assert.ok(Number.isFinite(fogOpacity(30, -0.02, 1500)))
})

test('the phase function favours looking toward the sun and keeps its energy', () => {
  assert.ok(henyeyGreenstein(1, 0.6) > 20 * henyeyGreenstein(-1, 0.6))
  let sum = 0
  const n = 20000
  for (let i = 0; i < n; i++) sum += henyeyGreenstein(-1 + (2 * (i + 0.5)) / n, 0.6) * ((4 * Math.PI) / n)
  assert.ok(Math.abs(sum - 1) < 1e-3)
})

test('depth of field is sharp at the focus and signed around it', () => {
  assert.equal(circleOfConfusion(10, 10, 1), 0)
  assert.ok(circleOfConfusion(100, 10, 1) > 0)
  assert.ok(circleOfConfusion(2, 10, 1) < 0)
  assert.equal(circleOfConfusion(100, 10, 0), 0)
})

test('letterbox and shake scale with their controls', () => {
  assert.equal(letterbox(16 / 9, 0), 0)
  assert.ok(Math.abs(letterbox(16 / 9, 1) - 0.128) < 0.01)
  assert.deepEqual(shakeOffset(1, 0, [1, 1]).map(Math.abs), [0, 0])
  assert.ok(shakeOffset(1, 1, [0, 0]).every((v) => Math.abs(v) <= 0.006))
})

const smoke: Surface = { transparent: true, depthWrite: false, depthTest: true, blending: NormalBlending, opacity: 1 }
const near: Placement = { sprite: false, unmirrored: false, reach: 2, gap: 5 }

test('effects draw after the atmosphere and solid surfaces before it', () => {
  assert.ok(drawsLate(smoke, near))
  assert.ok(drawsLate({ ...smoke, blending: CustomBlending }, { ...near, gap: 900 }))
  assert.ok(drawsLate({ ...smoke, transparent: false, blending: AdditiveBlending }, near))
  assert.ok(!drawsLate({ ...smoke, transparent: false, depthWrite: true }, near))
  assert.ok(!drawsLate({ ...smoke, transparent: false }, near))
  assert.ok(!drawsLate({ ...smoke, blending: NoBlending }, near))
  assert.ok(!drawsLate({ ...smoke, blending: CustomBlending, polygonOffset: true }, { ...near, unmirrored: true }))
  assert.ok(!drawsLate(smoke, { ...near, reach: 500 }))
  assert.ok(drawsLate(smoke, { ...near, reach: 500, unmirrored: true }))
})

test('the nearest rooms are picked for dust', () => {
  const room = (x: number) => ({
    name: `${x}`,
    min: [x, 0, 0] as [number, number, number],
    max: [x + 4, 3, 4] as [number, number, number],
  })
  const picked = nearestRooms([room(20), room(500), room(0), room(10)], 1, 1, 1, 2)
  assert.deepEqual(
    picked.map((r) => r.name),
    ['0', '10'],
  )
})

test('blue noise is even and repeatable', () => {
  const a = blueNoise(16, 3)
  assert.deepEqual(a, blueNoise(16, 3))
  const mean = a.reduce((s, v) => s + v, 0) / a.length
  assert.ok(Math.abs(mean - 0.5) < 1e-3)
})

test('ghost objects are hidden from the main camera with and without the split', () => {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const solid = new MeshBasicMaterial()
  const mist = new MeshBasicMaterial({ transparent: true, depthWrite: false })
  const item = (material: Material, ghost: boolean) => {
    const object = new Object3D()
    object.userData.ghost = ghost
    return { object, geometry: null, material, groupOrder: 0 }
  }
  const body = item(solid, true)
  const veil = item(mist, true)
  const wall = item(solid, false)
  const puff = item(mist, false)
  const list = { opaque: [body], transparent: [veil], transmissive: [body].slice(1), finish: () => undefined }
  const seen: Object3D[] = []
  const splitter = makeSplitter(
    {
      renderLists: { get: () => list },
      sortObjects: true,
      render: () => {
        list.opaque = [body, wall]
        list.transparent = [veil, puff]
        list.finish()
        seen.push(...[...list.opaque, ...list.transparent].map((i) => i.object))
      },
    },
    scene,
  )
  splitter.whole(camera)
  assert.deepEqual(seen, [wall.object, puff.object])
  assert.equal(splitter.held, 0)
  seen.length = 0
  splitter.early(camera)
  assert.deepEqual(seen, [wall.object])
  assert.equal(splitter.held, 1)
  splitter.late(camera, null)
  assert.deepEqual(seen, [wall.object, puff.object])
})

test('withoutDepthResolve disables MSAA depth resolves only when separate and restores on exit or error', () => {
  const target = new WebGLRenderTarget(4, 4, { samples: 4, depthBuffer: true })
  assert.equal(target.resolveDepthBuffer, true)
  let insideSeparate = true
  withoutDepthResolve(target, true, () => {
    insideSeparate = target.resolveDepthBuffer
  })
  assert.equal(insideSeparate, false)
  assert.equal(target.resolveDepthBuffer, true)
  let insideShared = false
  withoutDepthResolve(target, false, () => {
    insideShared = target.resolveDepthBuffer
  })
  assert.equal(insideShared, true)
  assert.throws(() =>
    withoutDepthResolve(target, true, () => {
      throw Error('boom')
    }),
  )
  assert.equal(target.resolveDepthBuffer, true)
})

test('mirror target keeps MSAA depth testing without resolving depth or allocating stencil', () => {
  const mirror = createMirror([], [], new Texture(), () => false)
  assert.equal(mirror.target.depthBuffer, true)
  assert.equal(mirror.target.stencilBuffer, false)
  assert.equal(mirror.target.resolveDepthBuffer, false)
  assert.equal(mirror.target.samples, 4)
})

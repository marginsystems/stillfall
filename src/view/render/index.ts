import {
  DataUtils,
  DepthTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  NoToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  RedFormat,
  Scene,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import type { Light, Object3D, ShaderMaterial } from 'three'
import { ARMS_LAYER, UNMIRRORED_LAYER } from '../assets.ts'
import type { Arms, CreateStage, Drawing, Frame, Stage, WorldView } from '../contract.ts'
import { makeAhead } from './ahead.ts'
import { makeAir } from './air.ts'
import type { AirSwitches, ViewSlots } from './air.ts'
import { balance, outdoorSpots, readWorld } from './calibrate.ts'
import { FILM } from './film.ts'
import { makeFocus } from './focus.ts'
import { makeGlow } from './glow.ts'
import { GRADE } from './grade-glsl.ts'
import {
  everyPass,
  makePass,
  makeScreen,
  makeTarget,
  mapSlot,
  screenGeometry,
  slot,
  withoutDepthResolve,
} from './pass.ts'
import { makeTide } from './pulse.ts'
import { makeSkyProbe } from './sky.ts'
import { makeSplitter } from './split.ts'
import { makeSteady } from './steady.ts'
import { makeWarmth } from './warm.ts'
import { countsOf, samplesOf } from './samples.ts'
import { cleanLook, cleanStep, finite, letterbox, neutralLook, shakeOffset, targetExtent, unit } from './tune.ts'

interface Switches extends AirSwitches {
  bloom: boolean
  split: boolean
  steady: boolean
}

interface Controls {
  on: Switches
  snap(): void
  exposure(): { seen: number; gain: number; anchor: number }
  mark: ((stage: string) => void) | null
}

const controls = new WeakMap<Stage, Controls>()
export const inspect = (stage: Stage): Controls | undefined => controls.get(stage)

const COPY_DEPTH = `
uniform highp sampler2D source;
void main() { gl_FragColor = vec4(texelFetch(source, ivec2(gl_FragCoord.xy), 0).r, 0.0, 0.0, 1.0); }`

const COPY_TOWN = `
uniform sampler2D source;
void main() { gl_FragColor = texelFetch(source, ivec2(gl_FragCoord.xy), 0); }`

function rendererName(gl: WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name: unknown = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
  return String(name)
}

interface Corners {
  readonly FIRST_VERTEX_CONVENTION_WEBGL: number
  provokingVertexWEBGL(convention: number): void
}

function takeFirstCorner(gl: WebGL2RenderingContext): void {
  const corners = gl.getExtension('WEBGL_provoking_vertex') as Corners | null
  corners?.provokingVertexWEBGL(corners.FIRST_VERTEX_CONVENTION_WEBGL)
}

const isLight = (o: Object3D): o is Light => (o as Partial<Light>).isLight === true

export const createStage: CreateStage = (canvas) => {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    stencil: false,
    depth: false,
    logarithmicDepthBuffer: false,
    powerPreference: 'high-performance',
  })
  renderer.info.autoReset = false
  renderer.toneMapping = NoToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.setClearColor(0x000000, 1)

  const gl = renderer.getContext() as WebGL2RenderingContext
  const name = rendererName(gl)
  takeFirstCorner(gl)
  const counts = countsOf(renderer)
  let samples = samplesOf(renderer)
  const oversample = samples >= 4 ? 1 : samples >= 2 ? 1.25 : 1.5
  const apart = !renderer.extensions.has('WEBGL_multisampled_render_to_texture')
  let separate = samples > 0 && apart

  const scene = new Scene()
  const camera = new PerspectiveCamera(62, 16 / 9, 0.05, 3000)
  camera.layers.enable(0)
  camera.layers.enable(UNMIRRORED_LAYER)
  const look = neutralLook()
  const now = neutralLook()

  const depth = new DepthTexture(4, 4, UnsignedIntType)
  const target = new WebGLRenderTarget(4, 4, {
    type: HalfFloatType,
    samples,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
    depthBuffer: true,
    stencilBuffer: false,
    depthTexture: depth,
  })
  const makeDepthCopy = (): WebGLRenderTarget => makeTarget({ type: FloatType, format: RedFormat, crisp: true })
  const makeTownCopy = (): WebGLRenderTarget => makeTarget({ type: HalfFloatType })
  let depthCopy = separate ? null : makeDepthCopy()
  const copyDepth = makePass(COPY_DEPTH, { source: mapSlot(depth) })
  let townCopy = separate ? null : makeTownCopy()
  const copyTown = makePass(COPY_TOWN, { source: mapSlot(target.texture) })

  const view: ViewSlots = {
    depthMap: mapSlot(depth),
    lens: slot(new Vector4(1, 1, 1, 0.1)),
    shift: slot(new Vector2()),
    fullSize: slot(new Vector2(4, 4)),
  }
  const layView: ViewSlots = { ...view, depthMap: mapSlot(depthCopy ? depthCopy.texture : depth) }

  const screen = makeScreen(renderer)
  const on: Switches = { occlusion: true, shafts: true, fog: true, bloom: true, split: true, steady: true }
  const air = makeAir(screen, target.texture, view, layView, on)
  const glow = makeGlow(screen, target.texture)
  const steady = makeSteady(screen, target.texture, view, glow.eye, glow.gain)
  const focus = makeFocus(screen, target.texture, view, layView)
  const sky = makeSkyProbe(screen)
  const splitter = makeSplitter(renderer, scene)
  const warmth = makeWarmth(renderer, scene, target)
  const lead = new Mesh(screenGeometry(), air.lay)
  lead.frustumCulled = false
  lead.layers.enableAll()

  const post = {
    ...layView,
    sceneMap: mapSlot(target.texture),
    bloomMap: mapSlot(glow.bloom),
    eyeMap: glow.eye,
    texel: slot(new Vector2()),
    mood: slot(new Vector4()),
    starry: slot(0),
    lensFx: slot(new Vector4()),
    jolt: slot(new Vector4()),
    film: slot(new Vector4(1, FILM.bloom, FILM.sharpen, 0)),
    drift: slot(new Vector2()),
    pulse: slot(new Vector4(9, 0, 0, 0)),
    place: slot(new Vector2()),
    light: slot(1),
  }
  const grade = makePass(GRADE, post)
  const tide = makeTide()

  let world: WorldView | null = null
  let arms: Arms | null = null
  let spots: Vector3[] = []
  let anchor = 0.18
  let clock = 0
  let lastTime = 0
  let frames = 0
  let cut = true
  let sized = false
  let calls = 0
  let triangles = 0
  let shelter = 0
  let rehearsal = false
  let drawing: Drawing | null = null
  const toSun = new Vector3(0, 1, 0)
  const eye = new Vector3()
  const lastEye = new Vector3()
  const ahead = new Vector3()
  const lastAhead = new Vector3(0, 0, -1)
  const viewProj = new Matrix4()
  const sway = new Vector2()
  const offset: [number, number] = [0, 0]
  const ahead2: [number, number] = [0, 0]
  const buffer = new Vector2()

  const ctl: Controls = {
    on,
    mark: null,
    snap() {
      glow.snap()
      cut = true
    },
    exposure() {
      const px = new Uint16Array(4)
      renderer.readRenderTargetPixels(glow.state(), 0, 0, 1, 1, px)
      return { seen: DataUtils.fromHalfFloat(px[0]), gain: DataUtils.fromHalfFloat(px[1]), anchor }
    },
  }
  const mark = (s: string): void => ctl.mark?.(s)

  const shareLights = (): void => {
    scene.traverse((o) => {
      if (isLight(o) && (o.layers.mask & 1) !== 0) o.layers.enable(ARMS_LAYER)
    })
  }

  const calibrate = (w: WorldView): void => {
    const first = readWorld(w, spots, 0)
    const guess = balance(first).anchor
    const at = spots[0] ?? new Vector3(0, 1.6, 0)
    sky.capture(scene, guess * 12, at)
    const b = balance({ ...first, skySeen: sky.level })
    anchor = b.anchor
    glow.anchor.value = Math.log2(anchor)
    glow.snap()
    toSun.copy(w.toSun)
    if (!(toSun.lengthSq() > 1e-6)) toSun.set(0, 1, 0)
    toSun.normalize()
    air.light({ ...b, toSun, table: sky.table, probed: sky.found })
  }

  const resize = (width: number, height: number, ratio: number): void => {
    const limit = Math.min(renderer.capabilities.maxTextureSize, 8192)
    const out = targetExtent(width, height, ratio, limit / oversample)
    renderer.setPixelRatio(out.width / Math.max(1, finite(width, 1)))
    renderer.setSize(Math.max(1, finite(width, 1)), Math.max(1, finite(height, 1)), false)
    renderer.getDrawingBufferSize(buffer)
    const w = Math.max(2, Math.round(buffer.x * oversample))
    const h = Math.max(2, Math.round(buffer.y * oversample))
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (sized && w === target.width && h === target.height) return
    sized = true
    target.setSize(w, h)
    depthCopy?.setSize(w, h)
    townCopy?.setSize(w, h)
    view.fullSize.value.set(w, h)
    post.texel.value.set(1 / w, 1 / h)
    air.resize(w, h)
    glow.resize(w, h)
    focus.resize(w, h)
    steady.resize(w, h)
    cut = true
  }

  const aside = makeAhead(renderer, scene, (small) => {
    screen.draw(steady.lay, small)
    screen.draw(air.lay, small)
    screen.draw(focus.lay, small)
  })

  const showTown = (): void => {
    if (arms?.town) arms.town.value = townCopy ? townCopy.texture : target.texture
  }

  const resample = (next: number): void => {
    if (next === samples) return
    samples = target.samples = next
    target.dispose()
    separate = samples > 0 && apart
    if (separate) {
      depthCopy?.dispose()
      townCopy?.dispose()
      depthCopy = townCopy = null
    } else {
      depthCopy ??= makeDepthCopy()
      townCopy ??= makeTownCopy()
      depthCopy.setSize(target.width, target.height)
      townCopy.setSize(target.width, target.height)
    }
    layView.depthMap.value = depthCopy ? depthCopy.texture : depth
    showTown()
  }

  const adjust = async (next: Drawing): Promise<void> => {
    drawing = next
    world?.fit?.(next.shadow, next.mirror)
    post.light.value = 1 / next.brightness
    const wanted = counts.includes(next.samples) ? next.samples : 0
    const still = (): boolean => drawing === next
    if (world && frames > 0 && wanted !== samples) await aside.ready(wanted, still)
    if (still()) resample(wanted)
  }

  const hold = (): (() => void) => {
    const sm = renderer.shadowMap
    const auto = sm.autoUpdate
    const needs = sm.needsUpdate
    const back = scene.background
    const matrices = scene.matrixWorldAutoUpdate
    sm.autoUpdate = false
    sm.needsUpdate = false
    scene.background = null
    scene.matrixWorldAutoUpdate = false
    return () => {
      sm.autoUpdate = auto
      sm.needsUpdate = needs
      scene.background = back
      scene.matrixWorldAutoUpdate = matrices
    }
  }

  const lay = (m: ShaderMaterial): void => withoutDepthResolve(target, separate, () => screen.draw(m, target))

  const drawArms = (a: Arms): void => {
    const mask = a.camera.layers.mask
    a.camera.layers.set(ARMS_LAYER)
    if (a.camera.parent) a.camera.updateWorldMatrix(true, false)
    withoutDepthResolve(target, separate, () => {
      renderer.setRenderTarget(target)
      renderer.clearDepth()
      try {
        renderer.render(scene, a.camera)
      } finally {
        a.camera.layers.mask = mask
      }
    })
  }

  const queueScreen = (): void => {
    const idle = (m: ShaderMaterial): boolean =>
      m === grade || ((m === copyDepth || m === copyTown) && separate) || 'VARIANCE' in m.defines
    screen.queue(
      everyPass().filter((m) => !idle(m)),
      target,
    )
    screen.queue([grade], null)
  }

  const rehearse = (): void => {
    rehearsal = false
    warmth.queue(arms?.root ?? null)
    queueScreen()
  }

  const draw = (frame: Frame): void => {
    if (rehearsal) {
      rehearse()
      return
    }
    const cam = frame.camera
    const real = cleanStep(frame.real)
    clock = (clock + real) % 3600
    cleanLook(look, now)
    renderer.info.reset()
    renderer.autoClear = true
    renderer.setRenderTarget(null)
    mark('start')

    const camMask = cam.layers.mask
    cam.layers.enable(0)
    cam.layers.enable(UNMIRRORED_LAYER)
    cam.layers.disable(ARMS_LAYER)
    if (world) {
      world.prepare(renderer, frame)
      if (sky.stale(scene)) calibrate(world)
    }
    mark('prepare')
    const cold = world !== null && warmth.before(arms?.root ?? null)
    cam.updateMatrixWorld()
    if (cam.parent) cam.matrixWorldInverse.copy(cam.matrixWorld).invert()

    const e = cam.projectionMatrix.elements
    view.lens.value.set(1 / e[0], 1 / e[5], -e[10], -e[14])
    view.shift.value.set(e[8], e[9])
    viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    eye.setFromMatrixPosition(cam.matrixWorld)
    cam.getWorldDirection(ahead)
    const turned = 1 - ahead.dot(lastAhead)
    if (eye.distanceToSquared(lastEye) > 64 || turned > 0.5) cut = true

    renderer.autoClear = true
    renderer.setRenderTarget(target)
    const moves = scene.matrixWorldAutoUpdate
    scene.matrixWorldAutoUpdate = moves && !world
    world?.toggle('moving', true)
    try {
      if (world && on.split) splitter.early(cam)
      else splitter.whole(cam)
    } finally {
      scene.matrixWorldAutoUpdate = moves
      world?.toggle('moving', false)
    }
    mark('opaque')
    renderer.autoClear = false
    const release = hold()
    try {
      if (world && on.steady && drawing?.steady !== false) {
        steady.gather({ eye: cam.matrixWorld, viewProj, cut })
        lay(steady.lay)
        mark('steady')
      } else steady.rest()
      if (depthCopy) screen.draw(copyDepth, depthCopy)
      if (world) {
        const inside = unit(world.shelter(eye))
        shelter = cut ? inside : shelter + (inside - shelter) * (1 - Math.exp(-real * 4))
        if (world.toSun.lengthSq() > 1e-6) toSun.copy(world.toSun).normalize()
        const seen = { eye: cam.matrixWorld, viewProj, world, toSun, clock: finite(frame.time), shelter, cut }
        if (drawing?.air === false) air.rest(seen)
        else air.gather(seen)
        mark('air')
        if (splitter.held > 0) {
          renderer.setRenderTarget(target)
          splitter.late(cam, lead)
        } else lay(air.lay)
        mark('late')
      }
      if (now.blur > 0.01 && drawing?.focus !== false) {
        focus.gather(now.focus, now.blur, anchor * 400)
        lay(focus.lay)
        mark('focus')
      } else if (cold) {
        focus.gather(10, 0, anchor * 400)
        lay(focus.lay)
      }
      if (arms && arms.root.visible) {
        if (frames % 60 === 0) shareLights()
        if (townCopy && arms.town) screen.draw(copyTown, townCopy)
        drawArms(arms)
        mark('arms')
      }
    } finally {
      release()
      cam.layers.mask = camMask
    }

    glow.gain.value = now.exposure
    glow.measure(real)
    if (on.bloom) glow.spread()
    mark('glow')

    const k = 1 - Math.exp(-real * 6)
    if (now.scope > 0 && !cut) {
      const right = cam.matrixWorld.elements
      const dx =
        (ahead.x - lastAhead.x) * right[0] + (ahead.y - lastAhead.y) * right[1] + (ahead.z - lastAhead.z) * right[2]
      const rate = 0.1 / Math.max(real, 1 / 240)
      sway.x += (Math.max(-0.12, Math.min(0.12, -dx * rate)) - sway.x) * k
      sway.y += (Math.max(-0.12, Math.min(0.12, -(ahead.y - lastAhead.y) * rate)) - sway.y) * k
    } else sway.set(0, 0)
    const loose = (1 - now.scope) * 0.5
    post.drift.value.set(
      0.035 + sway.x + Math.sin(clock * 0.9) * 0.012 + loose * 0.3,
      -0.03 + sway.y + Math.cos(clock * 1.3) * 0.01 - loose,
    )

    shakeOffset(clock, now.shake, offset)
    shakeOffset(clock + 0.012, now.shake, ahead2)
    post.jolt.value.set(offset[0], offset[1], (ahead2[0] - offset[0]) * 3, (ahead2[1] - offset[1]) * 3)
    const passed = frame.dt > 1e-6 ? ((frame.time - lastTime) * real) / frame.dt : real
    lastTime = frame.time
    tide.step(now.slow, Math.max(real, passed))
    const { front, force, inner, outer } = tide.pulse
    post.pulse.value.set(front, force, inner, outer)
    post.mood.value.set(now.slow, now.hurt, now.flash, now.scope)
    post.starry.value = now.starry
    post.lensFx.value.set(now.cinema, now.shake, now.fade, clock)
    post.place.value.set(world ? shelter : 0, world && on.fog ? 1 : 0)
    post.film.value.set(
      now.exposure,
      on.bloom ? FILM.bloom : 0,
      FILM.sharpen,
      letterbox(target.width / target.height, now.cinema),
    )
    screen.draw(grade, null)
    mark('grade')
    warmth.after()

    renderer.autoClear = true
    calls = renderer.info.render.calls
    triangles = renderer.info.render.triangles
    lastEye.copy(eye)
    lastAhead.copy(ahead)
    cut = false
    frames++
  }

  const stage: Stage = {
    renderer,
    scene,
    camera,
    look,
    attach(w, a) {
      world = w
      arms = a
      showTown()
      if (drawing) w.fit?.(drawing.shadow, drawing.mirror)
      w.sun.layers.enable(ARMS_LAYER)
      shareLights()
      spots = outdoorSpots(w)
      calibrate(w)
      warmth.reset()
      cut = true
    },
    prime(lamps) {
      warmth.prime(lamps)
      queueScreen()
    },
    rehearse() {
      rehearsal = true
    },
    settled: (share, later) => warmth.settled(share, later),
    draw,
    counts: () => counts,
    adjust,
    resize,
    report: () => ({
      calls,
      triangles,
      width: target.width,
      height: target.height,
      samples,
      renderer: name,
      deferred: splitter.held,
      shafts: air.shadowed ? 1 : 0,
    }),
  }
  controls.set(stage, ctl)
  resize(canvas.clientWidth || canvas.width || 1280, canvas.clientHeight || canvas.height || 720, 1)
  return stage
}

import {
  BoxGeometry,
  DataTexture,
  EquirectangularReflectionMapping,
  FloatType,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  RGBAFormat,
  Vector3,
} from 'three'
import { CAST, FIRST_LOOK, lookOf } from '../sim/cast.ts'
import type { LookId } from '../sim/cast.ts'
import { DIALS } from '../sim/dials.ts'
import { FINISHES } from '../sim/finishes.ts'
import type { FinishId } from '../sim/finishes.ts'
import type { HeldId } from '../sim/kinds.ts'
import { ARMS_LAYER } from '../view/assets.ts'
import { loadArms } from '../view/arms/index.ts'
import type { Rig } from '../view/arms/rig.ts'
import { FEEL, HELD } from '../view/arms/feel.ts'
import { OUTFIT } from '../view/arms/outfit.ts'
import type { ArmsState } from '../view/contract.ts'
import { runBench } from './bench.ts'
import { stubStage } from './stub.ts'

interface Shot {
  weapon: HeldId
  look?: LookId
  finish?: FinishId
  rank?: number
  from?: number
  set?: Partial<ArmsState>
  fire?: number
  shots?: number
  aspect?: number
  view?: readonly [number, number, number, number]
  shade?: boolean
  turn?: number
  land?: boolean
  bare?: boolean
  stop?: number
  watch?: number
}

function sky(toSun: Vector3): DataTexture {
  const w = 512,
    h = 256,
    data = new Float32Array(w * h * 4)
  const d = new Vector3()
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w,
        v = (j + 0.5) / h
      const phi = (u - 0.5) * Math.PI * 2,
        th = (v - 0.5) * Math.PI
      d.set(Math.cos(th) * Math.cos(phi), Math.sin(th), Math.cos(th) * Math.sin(phi))
      const s = Math.max(0, d.dot(toSun))
      const up = Math.max(0, d.y)
      const cloud =
        0.5 + 0.25 * Math.sin(d.x * 7 + d.z * 3) * Math.sin(d.z * 9 - d.y * 5) + 0.15 * Math.sin(d.x * 23 + d.y * 17)
      let r: number, g: number, b: number
      if (d.y >= 0) {
        const k = Math.pow(up, 0.6)
        const c = 0.75 + 0.5 * cloud
        r = (0.62 - 0.42 * k) * c + s ** 8 * 1.4 + s ** 400 * 40
        g = (0.52 - 0.27 * k) * c + s ** 8 * 0.85 + s ** 400 * 28
        b = (0.46 - 0.12 * k) * c + s ** 8 * 0.4 + s ** 400 * 16
      } else {
        const k = Math.min(1, -d.y * 4)
        r = 0.5 - 0.25 * k
        g = 0.4 - 0.22 * k
        b = 0.32 - 0.2 * k
      }
      data.set([r, g, b, 1], (j * w + i) * 4)
    }
  const t = new DataTexture(data, w, h, RGBAFormat, FloatType)
  t.mapping = EquirectangularReflectionMapping
  t.magFilter = t.minFilter = LinearFilter
  t.needsUpdate = true
  return t
}

const SHOTS = new Map<string, Shot>()
for (const weapon of HELD) {
  const add = (name: string, s: Omit<Shot, 'weapon'>): void => {
    SHOTS.set(`${weapon}-${name}`, { weapon, ...s })
  }
  add('hip', {})
  add('ads', { set: { aim: weapon === 'sniper' ? 0.8 : 1 } })
  add('fire', { fire: 0.04 })
  add('sprint', { set: { sprint: 1, speed: 6.5 } })
  if (weapon === 'sniper') for (const c of [0.2, 0.33, 0.5, 0.72]) add(`cycle-${c * 100}`, { set: { cycle: c } })
  for (const r of [0.12, 0.24, 0.45, 0.56, 0.72, 0.82]) add(`reload-${Math.round(r * 100)}`, { set: { reload: r } })
  add('wide', { aspect: 21 / 9 })
  add('narrow', { aspect: 4 / 3 })
  add('side-l', { view: [-1, 0.1, 0, 0.55] })
  add('side-r', { view: [1, 0.1, 0, 0.55] })
  add('side-b', { view: [-0.3, -1, -0.2, 0.55] })
}
SHOTS.set('pistol-close', { weapon: 'pistol', view: [-1, 0.3, 0.3, 0.4] })
SHOTS.set('sniper-close', { weapon: 'sniper', view: [-1, 0.5, 0.8, 0.3] })
SHOTS.set('carbine-close', { weapon: 'carbine', view: [-1, 0.5, 0.6, 0.4] })
SHOTS.set('sniper-scoped', { weapon: 'sniper', set: { aim: 1 } })
SHOTS.set('pistol-empty', { weapon: 'pistol', set: { ammo: 0 } })
SHOTS.set('pistol-settle', { weapon: 'pistol', fire: 0.12 })
SHOTS.set('pistol-adsfire', { weapon: 'pistol', set: { aim: 1 }, fire: 0.04 })
SHOTS.set('pistol-shade', { weapon: 'pistol', shade: true })
SHOTS.set('pistol-side-open', { weapon: 'pistol', view: [-1, 0.4, 0.3, 0.6], set: { ammo: 0 }, bare: true })
SHOTS.set('pistol-side-rack', { weapon: 'pistol', view: [-1, 0.4, 0.5, 0.6], set: { reload: 0.74 } })
SHOTS.set('pistol-side-mag', { weapon: 'pistol', view: [-1, 0.1, 0.3, 0.7], set: { reload: 0.2 } })
for (const weapon of HELD) {
  const d = weapon === 'pistol' ? 0.6 : weapon === 'sniper' ? 1.15 : 0.85
  SHOTS.set(`${weapon}-bare`, { weapon, view: [-1, 0.25, 0.35, d], bare: true })
  SHOTS.set(`${weapon}-bare-r`, { weapon, view: [1, 0.3, -0.4, d], bare: true })
}
for (const weapon of HELD) {
  SHOTS.set(`${weapon}-watch`, { weapon, watch: 0.13 })
  SHOTS.set(`${weapon}-stopped`, { weapon, stop: 1.2, set: { charge: 0.62 } })
}
SHOTS.set('carbine-watch-stopped', { weapon: 'carbine', watch: 0.13, stop: 1.2, set: { charge: 0.62 } })
SHOTS.set('carbine-watch-side', { weapon: 'carbine', watch: -0.16 })
for (const t of [0.03, 0.08, 0.14, 0.22, 0.34, 0.5, 0.8])
  SHOTS.set(`carbine-brake-${Math.round(t * 100)}`, {
    weapon: 'carbine',
    watch: 0.1,
    stop: t,
    set: { charge: 1 - t * 0.2 },
  })
SHOTS.set('carbine-burst', { weapon: 'carbine', fire: 0.03, shots: 6 })
SHOTS.set('carbine-adsfire', { weapon: 'carbine', set: { aim: 1 }, fire: 0.03 })
SHOTS.set('carbine-walk', { weapon: 'carbine', set: { speed: 4 } })
SHOTS.set('carbine-crouch', { weapon: 'carbine', set: { crouch: 1 } })
SHOTS.set('carbine-turn', { weapon: 'carbine', turn: 3 })
SHOTS.set('carbine-land', { weapon: 'carbine', land: true })
SHOTS.set('carbine-draw', { weapon: 'carbine', set: { draw: 0.5 } })
SHOTS.set('carbine-shade', { weapon: 'carbine', shade: true })
SHOTS.set('sniper-wide-reload', { weapon: 'sniper', aspect: 21 / 9, set: { reload: 0.45 } })
SHOTS.set('sniper-side-bolt', { weapon: 'sniper', view: [1, 0.5, 0.3, 0.5], set: { cycle: 0.5 } })
SHOTS.set('carbine-side-mag', { weapon: 'carbine', view: [-1, 0, 0.2, 0.6], set: { reload: 0.24 } })
SHOTS.set('carbine-side-bolt', { weapon: 'carbine', view: [1, 0.6, 0.3, 0.6], set: { reload: 0.8 } })
SHOTS.set('repeater-close', { weapon: 'repeater', view: [-1, 0.5, 0.6, 0.4] })
SHOTS.set('repeater-burst', { weapon: 'repeater', fire: 0.03, shots: 6 })
SHOTS.set('repeater-adsfire', { weapon: 'repeater', set: { aim: 1 }, fire: 0.03 })
SHOTS.set('repeater-empty', { weapon: 'repeater', set: { ammo: 0 } })
for (const r of [0.2, 0.36, 0.56, 0.66, 0.74, 0.8])
  SHOTS.set(`repeater-side-${Math.round(r * 100)}`, {
    weapon: 'repeater',
    view: [-1, 0.2, 0.3, 0.6],
    set: { reload: r },
  })
SHOTS.set('sniper-side-mag', { weapon: 'sniper', view: [-1, 0, 0.2, 0.55], set: { reload: 0.24 } })
for (const { id: look } of [...CAST].reverse()) {
  for (const weapon of HELD) SHOTS.set(`${look}-${weapon}`, { weapon, look })
  SHOTS.set(`${look}-reload`, { weapon: 'carbine', look, set: { reload: 0.45 } })
  SHOTS.set(`${look}-slide`, { weapon: 'pistol', look, set: { reload: 0.74 } })
  SHOTS.set(`${look}-left`, { weapon: 'carbine', look, view: [-1, 0.5, 0.6, 0.4] })
  SHOTS.set(`${look}-right`, { weapon: 'carbine', look, view: [1, 0.1, 0, 0.55] })
  SHOTS.set(`${look}-below`, { weapon: 'carbine', look, view: [-1, 0.1, 0, 0.55] })
  SHOTS.set(`${look}-wrist`, { weapon: 'carbine', look, watch: 0.2 })
  SHOTS.set(`${look}-stopped`, { weapon: 'sniper', look, stop: 1.2, set: { charge: 0.62 } })
  SHOTS.set(`${look}-shade`, { weapon: 'sniper', look, shade: true })
}
for (const { name, level } of DIALS)
  SHOTS.set(`dial-${name.toLowerCase().replace(' ', '-')}`, { weapon: 'carbine', rank: level })
SHOTS.set('dial-change', { weapon: 'carbine', from: 6, rank: 12 })
for (const finish of [undefined, ...FINISHES.map((f) => f.id)])
  for (const weapon of HELD) {
    const d = weapon === 'pistol' ? 0.5 : weapon === 'sniper' ? 0.62 : 0.5
    const name = `coat-${finish ?? 'own'}-${weapon}`
    SHOTS.set(name, { weapon, finish })
    SHOTS.set(`${name}-near`, { weapon, finish, view: [-1, 0.35, 0.45, d], bare: true })
  }
const LOOK = lookOf(new URLSearchParams(location.search).get('look')) ?? FIRST_LOOK

for (const [weapon, optic] of [
  ['carbine', 'meridian'],
  ['carbine', 'openheart'],
  ['carbine', 'regulator'],
  ['pistol', 'second'],
  ['repeater', 'meridian'],
  ['repeater', 'openheart'],
  ['repeater', 'regulator'],
] as const) {
  const add = (name: string, s: Omit<Shot, 'weapon'>): void => {
    SHOTS.set(`${weapon === 'repeater' ? 'metronome-' : ''}${optic}-${name}`, {
      weapon,
      ...s,
      set: { fit: { optic }, ...s.set },
    })
  }
  add('hip', {})
  add('ads', { set: { aim: 1 } })
  add('half', { set: { aim: 0.5 } })
  add('adsfire', { set: { aim: 1 }, fire: 0.03 })
  add('reload', { set: { reload: 0.24 } })
  add('sprint', { set: { sprint: 1, speed: 6.5 } })
  add('left', { view: [-1, 0.35, 0.5, 0.42], bare: true })
  add('right', { view: [1, 0.35, 0.5, 0.42], bare: true })
  add('back', { view: [0.15, 0.35, 1, 0.42], bare: true })
}

for (const weapon of ['carbine', 'repeater'] as const)
  for (const [name, fit] of [
    ['loud', { muzzle: 'brake', grip: 'crowngrip', magazine: 'mainspring' }],
    ['quiet', { muzzle: 'hush', grip: 'crowngrip', magazine: 'mainspring', optic: 'meridian' }],
  ] as const) {
    const add = (shot: string, s: Omit<Shot, 'weapon'>): void => {
      SHOTS.set(`fit-${weapon}-${name}-${shot}`, { weapon, ...s, set: { fit, ...s.set } })
    }
    add('hip', {})
    add('ads', { set: { aim: 1 } })
    add('fire', { fire: 0.03 })
    add('sprint', { set: { sprint: 1, speed: 6.5 } })
    for (const r of [0.1, 0.24, 0.56, 0.9]) add(`reload-${Math.round(r * 100)}`, { set: { reload: r } })
    add('left', { view: [-1, 0.25, 0.35, 0.75] })
    add('right', { view: [1, 0.25, 0.35, 0.75] })
    add('low', { view: [-0.7, -0.5, -0.4, 0.5] })
    add('bare', { view: [-1, 0.25, 0.35, 0.95], bare: true })
  }

runBench(async (canvas) => {
  const stage = stubStage(canvas)
  const { renderer, scene, world, frame } = stage
  const pmrem = new PMREMGenerator(renderer)
  const env = sky(world.toSun)
  scene.environment = pmrem.fromEquirectangular(env).texture
  scene.environmentIntensity = 0.7
  scene.background = env
  scene.backgroundIntensity = 0.8
  const roof = new Mesh(new BoxGeometry(14, 0.4, 14), new MeshStandardMaterial({ color: 0x777066 }))
  roof.castShadow = true
  scene.add(roof)
  world.ambient = (at, out) => (at.x > 5 ? out.setRGB(0.08, 0.08, 0.09) : out.setRGB(0.3, 0.3, 0.32))
  world.shelter = (at) => (at.x > 5 ? 1 : 0)

  const arms = await loadArms(scene, world)
  await arms.bring('repeater')
  const rig = arms.root.userData.rig as Rig
  const state: ArmsState = {
    weapon: 'carbine',
    aim: 0,
    speed: 0,
    sprint: 0,
    crouch: 0,
    grounded: true,
    turnX: 0,
    turnY: 0,
    reload: -1,
    cycle: -1,
    draw: 1,
    ammo: 10,
    hidden: false,
  }
  const kick = new Vector3(),
    focus = new Vector3(),
    probe = new Vector3()
  let shot: Shot = { weapon: 'carbine' }
  let yaw = 0
  const report: Record<string, unknown> = {}

  let slow = 0
  let ranked = 1
  function tick(dt: number): void {
    stage.step(dt)
    frame.slow = slow
    yaw += (shot.turn ?? 0) * dt
    state.turnX = (shot.turn ?? 0) * dt
    arms.kick(kick)
    frame.camera.rotation.set(kick.x, yaw + kick.y, kick.z, 'YXZ')
    arms.update(state, frame)
  }
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) tick(1 / 60)
  }

  function draw(): void {
    const W = innerWidth,
      H = innerHeight
    const aspect = frame.camera.aspect
    const w = Math.min(W, H * aspect),
      h = w / aspect
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, W, H)
    renderer.setClearColor(0x000000)
    renderer.clear()
    renderer.setViewport((W - w) / 2, (H - h) / 2, w, h)
    renderer.setScissor((W - w) / 2, (H - h) / 2, w, h)
    renderer.setScissorTest(true)
    renderer.autoClear = false
    frame.camera.layers.set(0)
    renderer.shadowMap.autoUpdate = true
    renderer.render(scene, frame.camera)
    if (!arms.root.visible) return
    const back = scene.background
    scene.background = null
    renderer.shadowMap.autoUpdate = false
    renderer.clearDepth()
    const cam = arms.camera
    if (shot.view) {
      const model = rig.models.get(shot.weapon)!
      if (shot.bare) focus.set(0, 0, shot.weapon === 'pistol' ? -0.07 : shot.weapon === 'sniper' ? -0.31 : -0.17)
      else focus.set(0, 0, shot.weapon === 'pistol' ? -0.04 : -0.13)
      model.root.localToWorld(focus)
      const [x, y, z, d] = shot.view
      cam.position
        .set(x, y, z)
        .normalize()
        .multiplyScalar(shot.weapon === 'pistol' ? d * 0.7 : d)
      cam.position.applyQuaternion(model.root.getWorldQuaternion(cam.quaternion.clone())).add(focus)
      cam.lookAt(focus)
      cam.updateMatrixWorld()
      renderer.setClearColor(0x556070)
      renderer.clear()
    }
    if (shot.watch) {
      const face = rig.reach.root.getObjectByName('chrono_face')!
      focus.set(0, 0, 0.006)
      face.localToWorld(focus)
      const far = Math.abs(shot.watch)
      cam.position.set(
        shot.watch < 0 ? -far * 0.3 : far * 0.1,
        -far * (shot.watch < 0 ? 0.95 : 0.35),
        far * (shot.watch < 0 ? 0.45 : 1),
      )
      face.localToWorld(cam.position)
      cam.up.set(0, 1, 0).applyQuaternion(face.getWorldQuaternion(cam.quaternion.clone()))
      cam.lookAt(focus)
      cam.up.set(0, 1, 0)
      cam.updateMatrixWorld()
      renderer.setClearColor(0x556070)
      renderer.clear()
    }
    cam.layers.set(ARMS_LAYER)
    rig.reach.root.visible = !shot.bare
    renderer.render(scene, cam)
    rig.reach.root.visible = true
    scene.background = back
    renderer.shadowMap.autoUpdate = true
  }

  return {
    renderer,
    shots: [...SHOTS.keys()],
    async show(name) {
      shot = SHOTS.get(name) ?? shot
      await OUTFIT.wear(shot.look ?? LOOK)
      arms.polish?.(Object.fromEntries(HELD.map((id) => [id, shot.finish])), () => undefined)
      frame.camera.aspect = shot.aspect ?? innerWidth / innerHeight
      frame.camera.updateProjectionMatrix()
      frame.camera.position.set(shot.shade ? 8 : -8, 1.65, shot.shade ? 6 : 10)
      roof.position.copy(frame.camera.position).addScaledVector(world.toSun, 8)
      roof.visible = !!shot.shade
      yaw = 0.6
      Object.assign(state, {
        weapon: shot.weapon,
        aim: 0,
        speed: 0,
        sprint: 0,
        crouch: 0,
        grounded: true,
        turnX: 0,
        turnY: 0,
        reload: -1,
        cycle: -1,
        draw: 1,
        ammo: 10,
        hidden: false,
        charge: 1,
        fit: undefined,
      })
      Object.assign(state, shot.set)
      rig.reset()
      slow = 0
      const rank = shot.from ?? shot.rank ?? 1
      arms.rank?.(rank)
      if (rank !== ranked) run(1.3)
      ranked = shot.rank ?? 1
      run(0.8)
      if (shot.from) {
        arms.rank?.(ranked)
        run(0.6)
      }
      if (shot.stop !== undefined) {
        slow = 1
        run(shot.stop)
      }
      if (shot.land) {
        state.grounded = false
        run(0.6)
        state.grounded = true
        run(0.08)
      }
      if (shot.fire !== undefined) {
        const n = shot.shots ?? 1
        for (let i = 0; i < n; i++) {
          arms.fire(shot.weapon)
          run(i < n - 1 ? FEEL[shot.weapon].interval : shot.fire)
        }
      }
      const model = rig.models.get(shot.weapon)!
      const ndc = probe
        .copy(model.mark('sight'))
        .applyMatrix4(model.root.matrix)
        .applyMatrix4(arms.camera.projectionMatrix)
      const seen = arms.muzzle(new Vector3()).project(frame.camera)
      const drawn = new Vector3()
        .copy(model.mark('muzzle'))
        .applyMatrix4(model.root.matrix)
        .applyMatrix4(arms.camera.projectionMatrix)
      report[name] = {
        sight: [+ndc.x.toFixed(4), +ndc.y.toFixed(4)],
        muzzle: [+drawn.x.toFixed(3), +drawn.y.toFixed(3)],
        err: +Math.hypot(seen.x - drawn.x, seen.y - drawn.y).toFixed(5),
      }
      draw()
    },
    advance(dt) {
      tick(dt)
      draw()
    },
    info() {
      const fits: Record<string, string> = {}
      for (const id of HELD)
        for (const [k, f] of Object.entries(rig.fitted[id] ?? {}))
          fits[`${id} ${k}`] =
            `${f.touches.map((t) => (t ? 'x' : '.')).join('')} gaps ${f.gaps.map((g) => (g * 1000).toFixed(1)).join(',')} seat ${(f.seat * 1000).toFixed(1)}`
      return { fits, report }
    },
  }
})

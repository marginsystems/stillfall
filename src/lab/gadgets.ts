import { Vector3 } from 'three'
import { isBlade } from '../sim/kinds.ts'
import type { GadgetId, LobId } from '../sim/kinds.ts'
import type { Surface, Vec3 } from '../sim/level.ts'
import type { Carried, Flyer, GadgetState } from '../view/contract.ts'
import { loadGadgets } from '../view/gadgets/index.ts'
import type { GadgetRig } from '../view/gadgets/rig.ts'
import { runBench } from './bench.ts'
import { stubStage } from './stub.ts'
import { touches } from './touches.ts'

interface Shot {
  weapon: Carried | null
  set?: Partial<GadgetState>
  fire?: number
  view?: readonly [number, number, number, number]
  dial?: boolean
  fly?: number
  slow?: number
  side?: boolean
  rest?: number
  hit?: { surface: Surface; power: number; after: number }
}

const SHOTS = new Map<string, Shot>()
const add = (name: string, s: Shot): void => void SHOTS.set(name, s)
add('saw-hip', { weapon: 'saw' })
add('saw-aim', { weapon: 'saw', set: { aim: 1 } })
add('saw-fire', { weapon: 'saw', fire: 0.06 })
add('saw-feed', { weapon: 'saw', fire: 0.25 })
add('saw-sprint', { weapon: 'saw', set: { sprint: 1, speed: 6.5 } })
add('saw-draw', { weapon: 'saw', set: { draw: 0.6 } })
for (const r of [0.14, 0.24, 0.45, 0.54, 0.78])
  add(`saw-reload-${Math.round(r * 100)}`, { weapon: 'saw', set: { reload: r, ammo: 1 } })
add('saw-left', { weapon: 'saw', view: [-1, 0.35, 0.2, 0.9] })
add('saw-right', { weapon: 'saw', view: [1, 0.3, -0.3, 0.9] })
add('saw-grip', { weapon: 'saw', view: [-1, 0.1, 0.3, 0.5] })
add('saw-dial', { weapon: 'saw', view: [-0.62, 0.52, 0.72, 0.17], dial: true })
add('saw-dial-side', { weapon: 'saw', view: [-1, 0.1, 0.25, 0.17], dial: true })
for (let i = 0; i < 5; i++) add(`tool${i}-hip`, { weapon: 'tools', set: { variant: i } })
add('tool0-aim', { weapon: 'tools', set: { aim: 1 } })
add('tool0-sprint', { weapon: 'tools', set: { sprint: 1, speed: 6.5 } })
for (const t of [0.03, 0.06, 0.1, 0.15, 0.32, 0.4])
  add(`tool0-throw-${Math.round(t * 100)}`, { weapon: 'tools', fire: t })
add('tool0-reload', { weapon: 'tools', set: { reload: 0.75 } })
add('tool0-side', { weapon: 'tools', view: [-1, 0.2, 0.3, 0.6] })
add('tool2-side', { weapon: 'tools', set: { variant: 2 }, view: [1, 0.2, 0.3, 0.6] })
add('tool4-side', { weapon: 'tools', set: { variant: 4 }, view: [-1, 0.2, 0.3, 0.7] })
const lob = (kind: LobId, pull: number, swing = -1): Partial<GadgetState> => ({ toss: { kind, pull, swing } })
for (const p of [0.12, 0.27, 0.4, 0.5, 0.6, 0.7, 0.85, 1])
  add(`lob-pull-${Math.round(p * 100)}`, { weapon: 'lob', set: lob('frag', p) })
for (const s of [0.03, 0.06, 0.1, 0.128, 0.15, 0.2, 0.26, 0.32])
  add(`lob-swing-${Math.round(s * 1000)}`, { weapon: 'lob', set: lob('frag', 1, s) })
for (const k of ['frag', 'flash', 'smoke'] as const) {
  add(`lob-hold-${k}`, { weapon: 'lob', set: lob(k, 1) })
  add(`lob-near-${k}`, { weapon: 'lob', set: lob(k, 0.42), view: [0.1, 0.25, 1, 0.3] })
  add(`lob-far-${k}`, { weapon: 'lob', set: lob(k, 0.42), view: [-1, 0.25, 0.3, 0.3] })
  add(`lob-palm-${k}`, { weapon: 'lob', set: lob(k, 0.42), view: [1, 0.1, -0.5, 0.3] })
}
add('air-saw', { weapon: null, fly: 0.05 })
add('air-saw-side', { weapon: null, fly: 0.12, side: true })
add('air-saw-slow', { weapon: null, fly: 0.1, side: true, slow: 1 })
add('air-tools', { weapon: null, set: { variant: 1 }, fly: 0.06 })
add('air-tools-side', { weapon: null, set: { variant: 1 }, fly: 0.1, side: true, slow: 1 })
add('air-rest', { weapon: null, fly: 0.5, rest: 1 })
add('hit-ricochet', { weapon: null, hit: { surface: 'concrete', power: 1, after: 0.08 } })
add('hit-ricochet-late', { weapon: null, hit: { surface: 'metal', power: 1, after: 0.3 } })
add('hit-cut', { weapon: null, hit: { surface: 'flesh', power: 1, after: 0.06 } })
add('hit-bonk', { weapon: null, set: { variant: 1 }, hit: { surface: 'flesh', power: 1, after: 0.1 } })
add('hit-thud', { weapon: null, set: { variant: 1 }, hit: { surface: 'concrete', power: 1, after: 0.15 } })

const idle = (): GadgetState => ({
  weapon: null,
  variant: 0,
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
  ammo: 6,
  hidden: false,
})

runBench(async (canvas) => {
  const stage = stubStage(canvas)
  const { renderer, scene, world, frame } = stage
  const g = await loadGadgets(scene, world, true)
  const rig = g.root.userData.rig as GadgetRig
  let state = idle()
  let shot: Shot = { weapon: null }
  let list: Flyer[] = []

  const tick = (dt: number, slow = 0): void => {
    stage.step(dt, slow)
    for (const f of list) {
      f.age += frame.dt
      for (let i = 0; i < 3; i++) f.pos[i] += f.vel[i] * frame.dt
    }
    g.hold(state, { ...frame, dt })
    g.fly(list, frame)
  }
  const run = (s: number, slow = 0): void => {
    for (let t = 0; t < s - 1e-6; t += 1 / 60) tick(1 / 60, slow)
  }

  function draw(): void {
    renderer.autoClear = false
    renderer.setClearColor(0x000000)
    renderer.clear()
    frame.camera.layers.set(0)
    frame.camera.layers.enable(2)
    renderer.render(scene, frame.camera)
    if (!g.root.visible) return
    const back = scene.background
    scene.background = null
    renderer.shadowMap.autoUpdate = false
    renderer.clearDepth()
    const cam = g.camera
    if (shot.view) {
      const saw = shot.weapon === 'saw'
      const model = saw ? rig.ripper.model.root : shot.weapon === 'lob' ? rig.lobs.model.root : rig.box.model.root
      const hand = shot.dial ? model.getObjectByName('hand') : undefined
      const focus = hand
        ? hand.getWorldPosition(new Vector3())
        : model.localToWorld(new Vector3(0, saw ? 0.03 : shot.weapon === 'lob' ? 0.02 : 0.1, saw ? -0.15 : 0))
      const [x, y, z, d] = shot.view
      cam.position
        .set(x, y, z)
        .normalize()
        .multiplyScalar(d)
        .applyQuaternion(model.getWorldQuaternion(cam.quaternion))
        .add(focus)
      cam.lookAt(focus)
      renderer.setClearColor(0x4f5a68, 1)
      renderer.clear(true, true)
    }
    renderer.render(scene, cam)
    renderer.shadowMap.autoUpdate = true
    scene.background = back
  }

  return {
    renderer,
    shots: [...SHOTS.keys()],
    show(name) {
      shot = SHOTS.get(name) ?? shot
      g.clear()
      list = []
      state = { ...idle(), weapon: shot.weapon, hidden: !shot.weapon, ...shot.set }
      const cam = frame.camera
      cam.position.set(-8, 1.65, 10)
      cam.rotation.set(0, 0.5, 0)
      cam.updateMatrixWorld()
      run(0.8)
      if (shot.fire !== undefined && state.weapon && state.weapon !== 'lob' && !isBlade(state.weapon)) {
        g.fire(state.weapon, state.variant, g.muzzle(new Vector3()).toArray(), [0, 0, -1])
        state.ammo--
        state.variant++
        run(shot.fire)
      }
      const kind: GadgetId = shot.set?.variant ? 'tools' : 'saw'
      if (shot.fly !== undefined) {
        cam.position.set(-10, 1.65, 20)
        cam.rotation.set(0, 0, 0)
        const speed = kind === 'saw' ? 62 : 40
        const make = (id: number, k: GadgetId, variant: number, pos: Vec3, vel: Vec3): Flyer => ({
          id,
          kind: k,
          variant,
          pos,
          vel,
          age: 0,
          live: !shot.rest,
          rest: shot.rest ?? 0,
        })
        if (shot.rest) {
          for (let i = 0; i < 5; i++) list.push(make(i, 'tools', i, [-11.2 + i * 0.6, 0.04, 17.5], [0, 0, -1]))
          list.push(make(9, 'saw', 0, [-10, 0.04, 18.4], [0, 0, -1]))
          cam.rotation.set(-0.55, 0, 0)
        } else if (kind === 'saw') list.push(make(3, 'saw', 0, [-9.8, 1.45, 19.4], [0, 0, -speed]))
        else
          for (let i = 0; i < 5; i++)
            list.push(make(i + 1, 'tools', i, [-11.2 + i * 0.6, 1.5, 19.4 - i * 0.3], [0, 0, -speed]))
        run(shot.fly / (shot.slow ? 0.1 : 1), shot.slow ?? 0)
        if (shot.side) {
          const p = list[kind === 'saw' ? 0 : 2].pos
          cam.position.set(p[0] + (kind === 'saw' ? -1.3 : 3), p[1] + 0.9, p[2] + 1.0)
          cam.lookAt(p[0], p[1], p[2] + 0.6)
          cam.updateMatrixWorld()
          tick(0, shot.slow ?? 0)
        }
      }
      if (shot.hit) {
        const h = shot.hit
        cam.position.set(0, 1.65, -6)
        cam.rotation.set(0, 0, 0)
        const ground = kind === 'tools' && h.surface === 'concrete'
        if (ground) cam.rotation.set(-0.25, 0, 0)
        cam.updateMatrixWorld()
        const at: Vec3 = ground ? [0, 0.04, -9] : h.surface === 'flesh' ? [0, 1.4, -9.5] : [0, 1.5, -11.8]
        g.clank(
          kind,
          4,
          at,
          ground ? [0, 1, 0] : [0, 0, 1],
          ground ? [0.3, -0.6, -0.7] : [0.6, 0, -0.8],
          h.surface,
          h.power,
        )
        run(h.after)
      }
      draw()
    },
    advance(dt) {
      tick(dt)
      draw()
    },
    info: () => touches(rig.fitted),
  }
})

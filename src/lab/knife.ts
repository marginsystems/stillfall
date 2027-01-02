import { Vector3 } from 'three'
import { bothHands } from '../game/carry.ts'
import { createSwap } from '../game/swap.ts'
import type { Blow, GadgetId } from '../sim/kinds.ts'
import { BLOWS } from '../sim/melee.ts'
import { loadArms } from '../view/arms/index.ts'
import type { ArmsState } from '../view/contract.ts'
import { loadGadgets } from '../view/gadgets/index.ts'
import type { GadgetRig } from '../view/gadgets/rig.ts'
import { runBench } from './bench.ts'
import { stubStage } from './stub.ts'
import { touches } from './touches.ts'

interface Shot {
  blow?: Blow
  at?: number
  from?: ArmsState['weapon'] | GadgetId
  draw?: number
  set?: Partial<ArmsState>
  view?: readonly [number, number, number, number]
  then?: Blow
}

const SHOTS = new Map<string, Shot>()
const add = (name: string, s: Shot): void => void SHOTS.set(name, s)
const ms = (t: number): string => String(Math.round(t * 1000)).padStart(3, '0')
add('hold', {})
for (const d of [0.3, 0.6, 0.85]) add(`draw-${Math.round(d * 100)}`, { draw: d })
for (const t of [0.045, 0.08, 0.12, 0.15, 0.185, 0.26, 0.36, 0.48]) add(`slash-${ms(t)}`, { blow: 'slash', at: t })
for (const t of [0.045, 0.08, 0.12, 0.15, 0.185, 0.26, 0.36, 0.48]) add(`return-${ms(t)}`, { blow: 'return', at: t })
for (const t of [0.07, 0.2, 0.28, 0.45, 0.62]) add(`stab-${ms(t)}`, { blow: 'stab', at: t })
for (const t of [0.033, 0.066, 0.1, 0.14, 0.17, 0.21, 0.28, 0.4, 0.5, 0.6])
  add(`quick-${ms(t)}`, { blow: 'quick', at: t, from: 'carbine' })
for (const t of [0.05, 0.1, 0.17, 0.3, 0.42, 0.55]) add(`sawquick-${ms(t)}`, { blow: 'quick', at: t, from: 'saw' })
add('sprint', { set: { sprint: 1, speed: 6.5 } })
add('side-left', { view: [-1, 0.25, 0.35, 0.42] })
add('side-right', { view: [1, 0.25, 0.3, 0.42] })
add('side-front', { view: [-0.35, 0.3, -1, 0.42] })
add('side-under', { view: [-0.4, -0.5, -0.8, 0.42] })
add('side-slash', { blow: 'slash', at: 0.15, view: [-0.4, 0.5, 1, 0.7] })
add('side-stab', { blow: 'stab', at: 0.28, view: [-1, 0.5, 0.2, 0.7] })

const idle = (): ArmsState => ({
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
  ammo: 20,
  hidden: false,
})

runBench(async (canvas) => {
  const stage = stubStage(canvas)
  const { renderer, scene, world, frame } = stage
  const arms = await loadArms(scene, world, true)
  const gadgets = await loadGadgets(scene, world, true)
  const hands = bothHands(arms, gadgets)
  const rig = gadgets.root.userData.rig as GadgetRig
  const swap = createSwap()
  let state = idle()
  let shot: Shot = {}
  let strike = -1

  const tick = (dt: number): void => {
    stage.step(dt)
    const from = shot.from
    const gadget = from === undefined ? 'knife' : from === 'saw' || from === 'tools' ? from : null
    if (from && !gadget) state.weapon = from as ArmsState['weapon']
    const held = swap.step(gadget, state.draw, false, shot.blow === 'quick' ? strike : -1)
    const now = { ...state, ...held.gun }
    arms.root.visible = !now.hidden
    arms.update(now, { ...frame, dt })
    gadgets.hold({ ...state, ...held.gadget, variant: 0 }, { ...frame, dt })
    gadgets.root.visible = !held.gadget.hidden
    if (strike >= 0) strike += dt
  }
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 120) tick(Math.min(1 / 120, seconds - t))
  }

  function draw(): void {
    renderer.autoClear = false
    renderer.setClearColor(0x000000)
    renderer.clear()
    frame.camera.layers.set(0)
    frame.camera.layers.enable(2)
    renderer.render(scene, frame.camera)
    const back = scene.background
    scene.background = null
    renderer.shadowMap.autoUpdate = false
    renderer.clearDepth()
    const cam = hands.camera
    if (shot.view) {
      const model = rig.knife.model.root
      const focus = model.localToWorld(new Vector3(0, 0.06, 0))
      const [x, y, z, d] = shot.view
      cam.position.set(x, y, z).normalize().multiplyScalar(d)
      cam.position.applyQuaternion(frame.camera.quaternion).add(focus)
      cam.lookAt(focus)
      renderer.setClearColor(0x4f5a68, 1)
      renderer.clear(true, true)
    }
    renderer.render(scene, cam)
    renderer.shadowMap.autoUpdate = true
    scene.background = back
  }

  return {
    shots: [...SHOTS.keys()],
    show(name) {
      shot = SHOTS.get(name) ?? shot
      gadgets.clear()
      swap.reset()
      strike = -1
      state = { ...idle(), ...shot.set }
      frame.camera.position.set(-8, 1.65, 10)
      frame.camera.rotation.set(0, 0.5, 0)
      frame.camera.updateMatrixWorld()
      if (shot.draw === undefined) run(0.8)
      else {
        for (let d = 0; d < shot.draw; d += 1 / 42) {
          state.draw = d
          tick(1 / 120)
        }
        state.draw = shot.draw
        tick(1 / 120)
      }
      if (shot.blow) {
        gadgets.strike(shot.blow)
        strike = 0
        run(shot.at ?? BLOWS[shot.blow].lands)
      }
      draw()
    },
    advance(dt) {
      tick(dt)
      draw()
    },
    info: () => touches(rig.fitted, 'knife'),
  }
})

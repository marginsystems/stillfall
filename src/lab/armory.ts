import '../style.css'
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import type { BufferGeometry, Object3D, Vector3 } from 'three'
import { createDoor } from '../game/armory.ts'
import { outfitNow, restore } from '../game/outfit.ts'
import { FITTINGS, fittingsFor, MOUNTS } from '../sim/fittings.ts'
import type { FittingId, Mount } from '../sim/fittings.ts'
import type { CarryId } from '../sim/kinds.ts'
import { LOADOUT, WEAPONS } from '../sim/weapons.ts'
import type { Hanger } from '../view/armory/index.ts'
import { loadArms } from '../view/arms/index.ts'
import { loadGadgets } from '../view/gadgets/index.ts'
import { runBench } from './bench.ts'
import { stubStage } from './stub.ts'

interface Shot {
  arm: CarryId
  mount?: Mount
  id?: FittingId
  level: number
}

const STAND_IN = 'stand-in'
const STAND_INS = ['muzzle', 'grip', 'magazine'] as const
const SHAPES: Readonly<
  Record<(typeof STAND_INS)[number], { part: BufferGeometry; node: string; at: readonly [number, number, number] }>
> = {
  muzzle: {
    part: new CylinderGeometry(0.017, 0.017, 0.14, 32).rotateX(Math.PI / 2),
    node: 'muzzle',
    at: [0, 0, -0.07],
  },
  grip: { part: new BoxGeometry(0.032, 0.09, 0.036), node: 'fore', at: [0, -0.075, -0.03] },
  magazine: { part: new BoxGeometry(0.03, 0.1, 0.07), node: 'mag', at: [0, -0.22, -0.04] },
}
const metal = new MeshStandardMaterial({ color: 0x3a3632, metalness: 0.9, roughness: 0.45 })

const boxes: Hanger = {
  hang(_arm, root, fit) {
    root.getObjectByName(STAND_IN)?.removeFromParent()
    const group = new Group()
    group.name = STAND_IN
    for (const mount of STAND_INS) {
      const shape = SHAPES[mount]
      const node: Object3D | undefined = root.getObjectByName(shape.node)
      if (!fit[mount] || !node) continue
      const part = new Mesh(shape.part, metal)
      const at: Vector3 = part.position
      at.copy(node.position).add({ x: shape.at[0], y: shape.at[1], z: shape.at[2] })
      group.add(part)
    }
    root.add(group)
  },
}

const SHOTS = new Map<string, Shot>()
const ARMS = [...LOADOUT.filter((id) => id !== 'tools'), 'repeater' as const]
for (const arm of ARMS) {
  SHOTS.set(arm, { arm, level: 4 })
  for (const mount of MOUNTS) {
    const ids = fittingsFor(arm, mount)
    if (!ids.length) continue
    SHOTS.set(`${arm}-${mount}`, { arm, mount, level: 4 })
    for (const id of ids) {
      SHOTS.set(`${arm}-${mount}-${id}`, { arm, mount, id, level: 20 })
      SHOTS.set(`${arm}-${mount}-${id}-locked`, { arm, mount, id, level: 1 })
    }
  }
}

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

function press(label: string): void {
  const all = [...document.querySelectorAll<HTMLElement>('.armory [role=radio]')]
  const button = all.filter((b) => !b.closest('.going')).find((b) => b.querySelector('.name')?.textContent === label)
  if (!button) throw Error(`No button says ${label}`)
  button.click()
}

const LABELS: Readonly<Record<Mount, string>> = { optic: 'Scope', muzzle: 'Muzzle', grip: 'Grip', magazine: 'Magazine' }

runBench(async (canvas) => {
  const { renderer, scene, world } = stubStage(canvas)
  const params = new URLSearchParams(location.search)
  let level = Number(params.get('level') ?? 4)
  const [arms, gadgets] = await Promise.all([loadArms(scene, world), loadGadgets(scene, world)])
  const door = createDoor({
    renderer,
    arms,
    gadgets: gadgets.root,
    buttons: [],
    wake: () => undefined,
    free: () => true,
    racks: [{ mounts: STAND_INS, load: () => Promise.resolve(boxes) }],
    progress: () => ({ level, points: level * 1000 + 380, from: level * 1000, to: level * 1000 + 1000 }),
    click: () => (document.body.dataset.clicks = String(Number(document.body.dataset.clicks ?? 0) + 1)),
    over: (work) => work(),
    show: (open) => (document.body.dataset.armory = open ? 'open' : 'closed'),
    back: () => renderer.clear(),
  })
  await door.enter()
  return {
    shots: [...SHOTS.keys()],
    async show(name) {
      const shot = SHOTS.get(name)
      if (!shot) return
      level = shot.level
      restore('')
      door.refresh()
      press(WEAPONS[shot.arm === 'sniper' ? 'saw' : 'sniper'].name)
      press(WEAPONS[shot.arm].name)
      if (shot.mount) press(LABELS[shot.mount])
      if (shot.id) press(FITTINGS[shot.id].name)
      for (let i = 0; i < 28; i++) door.step(0.09, false)
      await wait(900)
      door.step(1 / 60)
    },
    advance: (dt) => door.step(dt),
    info: () => ({ outfit: outfitNow(), clicks: document.body.dataset.clicks ?? '0' }),
  }
})

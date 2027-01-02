import '../style.css'
import { createDoor } from '../game/armory.ts'
import { finishesNow, outfitNow, restore } from '../game/outfit.ts'
import { FINISHES, TAKERS } from '../sim/finishes.ts'
import type { FinishId } from '../sim/finishes.ts'
import { FITTINGS, fittingsFor, MOUNTS } from '../sim/fittings.ts'
import type { FittingId, Mount } from '../sim/fittings.ts'
import type { CarryId } from '../sim/kinds.ts'
import { LOADOUT, WEAPONS } from '../sim/weapons.ts'
import { loadArms } from '../view/arms/index.ts'
import { loadGadgets } from '../view/gadgets/index.ts'
import { runBench } from './bench.ts'
import { stubStage } from './stub.ts'

interface Shot {
  arm: CarryId
  mount?: Mount
  id?: FittingId
  finish?: FinishId | null
  level: number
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

for (const arm of TAKERS) {
  SHOTS.set(`${arm}-finish`, { arm, finish: null, level: 4 })
  for (const { id } of FINISHES) SHOTS.set(`${arm}-finish-${id}`, { arm, finish: id, level: 30 })
  SHOTS.set(`${arm}-finish-locked`, { arm, finish: 'meteorite', level: 5 })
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
  const [arms, gadgets] = await Promise.all([loadArms(scene, world, true), loadGadgets(scene, world, true)])
  const door = createDoor({
    renderer,
    arms,
    gadgets: gadgets.root,
    bring: () => Promise.resolve(),
    buttons: [],
    wake: () => undefined,
    free: () => true,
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
      if (shot.finish !== undefined) press('Finish')
      if (shot.finish) press(FINISHES.find((f) => f.id === shot.finish)?.name ?? '')
      for (let i = 0; i < 28; i++) door.step(0.09, false)
      await wait(900)
      door.step(1 / 60)
    },
    advance: (dt) => door.step(dt),
    info: () => ({ outfit: outfitNow(), finishes: finishesNow(), clicks: document.body.dataset.clicks ?? '0' }),
  }
})

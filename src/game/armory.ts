import type { Object3D, WebGLRenderer } from 'three'
import { finishedAt } from '../sim/finishes.ts'
import type { Finishes } from '../sim/finishes.ts'
import type { Mount, Outfit } from '../sim/fittings.ts'
import type { CarryId, HeldId, RifleId } from '../sim/kinds.ts'
import type { Armory } from '../ui/armory/index.ts'
import type { Progress } from '../ui/armory/rank.ts'
import type { Hanger, Model } from '../view/armory/index.ts'
import { FEEL, HELD } from '../view/arms/feel.ts'
import { createFittings } from '../view/arms/fittings.ts'
import { createOptics } from '../view/arms/optics.ts'
import { rooted } from '../view/arms/outfit.ts'
import type { Rig } from '../view/arms/rig.ts'
import type { GadgetRig } from '../view/gadgets/rig.ts'
import { calm } from '../ui/dom.ts'
import { createLabel } from '../ui/label.ts'
import { loadModel } from '../view/models.ts'
import { finishesNow, onOutfit, outfitNow, rifleNow, SHELF, welcome } from './outfit.ts'

interface Rack {
  mounts: readonly Mount[]
  load(): Promise<Hanger>
}

interface Plan {
  renderer: WebGLRenderer
  arms: { readonly root: Object3D; bring(id: HeldId): Promise<void> }
  gadgets: Object3D
  buttons: Iterable<HTMLButtonElement>
  wear?: (outfit: Outfit, level: number, rifle: RifleId) => void
  polish?: (finishes: Finishes) => void
  rank?: (level: number) => void
  progress?: () => Progress
  wake(): void
  free(): boolean
  click: () => void
  over(work: () => void): void
  show(open: boolean): void
  back(): void
}

interface Door {
  readonly open: boolean
  enter(): Promise<void>
  leave(): void
  step(dt: number, seen?: boolean): void
  refresh(): string
}

const SAW_GRAIN = 8
const FIRST: Progress = { level: 1, points: 0, from: 0, to: 0 }
const RACKS: readonly Rack[] = [
  { mounts: ['optic'], load: async () => createOptics((await loadModel(rooted('arms/optics.glb'))).scene) },
  {
    mounts: ['muzzle', 'grip', 'magazine'],
    load: async () => createFittings((await loadModel(rooted('arms/fittings.glb'))).scene),
  },
]

async function hangerOf(): Promise<Hanger> {
  const all = await Promise.all(RACKS.map((r) => r.load()))
  return { hang: (arm, root, fit) => all.forEach((h) => h.hang(arm, root, fit)) }
}

function modelsOf(arms: Object3D, gadgets: Object3D): Map<CarryId, Model> {
  const rig = arms.userData.rig as Rig
  const { ripper } = gadgets.userData.rig as GadgetRig
  const models = new Map<CarryId, Model>()
  for (const id of HELD) {
    const model = rig.models.get(id)
    if (model)
      models.set(id, {
        root: model.root,
        parts: model.parts,
        grain: FEEL[id].grain,
        gloss: id === 'pistol' ? 0.85 : 1,
      })
  }
  models.set('saw', { root: ripper.model.root, parts: ripper.model.parts, grain: SAW_GRAIN, gloss: 1 })
  return models
}

export function createDoor(plan: Plan): Door {
  const progress = plan.progress ?? (() => FIRST)
  let armory: Promise<Armory> | null = null
  let inside: Armory | null = null
  let busy = false
  let opener: HTMLButtonElement | null = null

  const leave = (): void => {
    if (busy || !inside) return
    busy = true
    const was = inside
    was.leave()
    plan.over(() => {
      inside = null
      busy = false
      plan.back()
      plan.show(false)
      opener?.focus({ preventScroll: true })
    })
  }
  const build = async (): Promise<Armory> => {
    const [{ openWorkshop }, { createArmory }, hanger] = await Promise.all([
      import('../view/armory/index.ts'),
      import('../ui/armory/index.ts'),
      hangerOf(),
      ...SHELF.map((id) => plan.arms.bring(id)),
    ])
    const shop = await openWorkshop({
      renderer: plan.renderer,
      models: modelsOf(plan.arms.root, plan.gadgets),
      hanger,
      still: calm(),
    })
    return createArmory({
      shop,
      mounts: RACKS.flatMap((r) => r.mounts),
      progress,
      click: plan.click,
      close: leave,
    })
  }

  const enter = async (): Promise<void> => {
    if (busy || inside) return
    busy = true
    plan.wake()
    try {
      armory ??= build()
      const room = await armory
      if (!plan.free()) {
        busy = false
        return
      }
      plan.show(true)
      plan.over(() => {
        inside = room
        busy = false
        room.enter()
        room.step(1e-4, true)
      })
    } catch (e) {
      armory = null
      busy = false
      throw e
    }
  }
  for (const button of plan.buttons) {
    const say = createLabel(button.querySelector('span') ?? button)
    button.onclick = () => {
      opener = button
      if (!armory) say('Opening…')
      enter()
        .catch((e: unknown) => console.warn('The armory did not open', e))
        .finally(() => say('Armory'))
    }
  }
  const last = { worn: '', polished: '', rank: '' }
  const differs = (what: keyof typeof last, now: unknown): boolean => {
    const before = last[what]
    last[what] = JSON.stringify(now)
    return last[what] !== before
  }
  const dress = (): void => {
    const { level } = progress()
    const finishes = finishedAt(finishesNow(), level)
    if (differs('worn', [level, outfitNow(), rifleNow()])) plan.wear?.(outfitNow(), level, rifleNow())
    if (differs('polished', finishes)) plan.polish?.(finishes)
    if (differs('rank', level)) plan.rank?.(level)
  }
  onOutfit(dress)
  dress()

  return {
    get open() {
      return inside !== null
    },
    enter,
    leave,
    step: (dt, seen = true) => inside?.step(dt, seen),
    refresh() {
      const names = welcome(progress().level)
      dress()
      inside?.refresh()
      return names.length ? `${names.join(' and ')} fitted. Change it in the armory.` : ''
    },
  }
}

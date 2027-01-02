import type { MeshStandardMaterial, Object3D, Vector3, WebGLRenderer } from 'three'
import type { FinishId } from '../../sim/finishes.ts'
import { fittingsFor, MOUNTS } from '../../sim/fittings.ts'
import type { Fit, Mount } from '../../sim/fittings.ts'
import type { CarryId } from '../../sim/kinds.ts'
import { createFinish } from '../arms/finish.ts'
import type { Finish } from '../arms/finish.ts'
import { rooted } from '../arms/outfit.ts'
import { clamp, Spring } from '../arms/spring.ts'
import { createBench } from './bench.ts'
import { createFramer, frameOf } from './frame.ts'
import type { Room } from './frame.ts'
import { createGun } from './gun.ts'
import type { Gun, Hanger } from './gun.ts'
import { createTurn } from './turn.ts'
import type { Turn, View } from './turn.ts'

export type { Hanger, Room }

export interface Model {
  root: Object3D
  parts: ReadonlyMap<string, { home: Vector3 }>
  grain: number
  gloss: number
}

interface Plan {
  renderer: WebGLRenderer
  models: ReadonlyMap<CarryId, Model>
  hanger: Hanger
  still: boolean
}

export interface Workshop {
  readonly turn: Turn
  take(arm: CarryId, fit: Fit, finish: FinishId | null, jump: boolean): void
  fit(fit: Fit, jump: boolean): void
  polish(finish: FinishId | null): void
  look(mount: Mount | null, jump?: boolean): void
  room(room: Room): void
  step(dt: number): boolean
  draw(): void
}

const PICTURE = 'armory/bench.webp'

export async function openWorkshop({ renderer, models, hanger, still }: Plan): Promise<Workshop> {
  const bench = await createBench(renderer, rooted(PICTURE))
  const guns = new Map<CarryId, Gun>()
  const coats = new Map<Gun, Finish>()
  for (const [arm, model] of models) {
    const homes = new Map([...model.parts].map(([name, part]) => [name, part.home]))
    const coat = createFinish(true)
    const dress = (material: MeshStandardMaterial): void => {
      bench.dress(material, model.grain, model.gloss)
      coat.hold([material])
    }
    const gun = createGun({ arm, root: model.root, homes, dress }, hanger)
    bench.scene.add(gun.root)
    guns.set(arm, gun)
    coats.set(gun, coat)
  }
  let gun = [...guns.values()][0]
  const places = new Map([...guns.values()].map((g) => [g, new Spring(1.9, 1)]))
  let view = gun.view(null)
  const turn = createTurn(view, { still })
  let room: Room = { width: 16, height: 9, left: 0, right: 0, top: 0, bottom: 0 }
  const framer = createFramer()
  const show = (next: View, jump: boolean): void => {
    view = next
    turn.show(view, jump)
    if (jump) framer.rest(frameOf(view, room))
  }
  let mount: Mount | null = null
  const waits: Promise<void>[] = []
  for (const g of guns.values()) {
    for (const m of MOUNTS)
      for (const id of fittingsFor(g.arm, m)) {
        g.fit({ [m]: id }, true)
        waits.push(bench.ready())
      }
    g.fit({}, true)
  }
  waits.push(bench.ready())
  await Promise.all(waits)
  for (const g of guns.values()) g.root.visible = g === gun

  return {
    turn,
    take(arm, fit, finish, jump) {
      const next = guns.get(arm)
      if (!next) return
      next.fit(fit, true)
      coats.get(next)?.wear(finish, true)
      mount = null
      if (next !== gun) {
        if (jump) for (const g of guns.values()) g.root.visible = false
        if (jump || !next.root.visible) places.get(next)?.rest(jump ? 0 : 1)
        gun = next
        gun.root.visible = true
      }
      show(gun.view(null), jump)
    },
    fit(fit, jump) {
      if (!gun.fit(fit, jump) || mount) return
      view = gun.view(null)
      turn.resize(view)
    },
    polish: (finish) => void coats.get(gun)?.wear(finish, false),
    look(next, jump = false) {
      if (next === mount && !jump) return
      mount = next
      show(gun.view(mount), jump)
    },
    room: (next) => (room = next),
    step(dt) {
      const step = clamp(dt, 0, 0.1)
      turn.step(step)
      framer.step(step, frameOf(view, room))
      for (const coat of coats.values()) coat.step(step)
      for (const [g, place] of places) {
        if (!g.root.visible) continue
        place.step(step, g === gun ? 0 : -1)
        if (g === gun) continue
        g.step(step)
        g.root.visible = place.x > -0.998
      }
      return gun.step(step)
    },
    draw() {
      const across = bench.aim(turn, framer.now, room)
      for (const [g, place] of places) if (g.root.visible) g.hold(turn, across * place.x)
      bench.draw()
    },
  }
}

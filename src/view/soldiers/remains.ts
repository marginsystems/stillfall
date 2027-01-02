import type { IUniform, Mesh, Object3D } from 'three'
import type { Animator } from './animator.ts'
import type { Ticker } from './clock.ts'
import { crumble, SPENT } from './crumble.ts'

export const TAKES = 1.7
const DARK = 3
const CALM = 1

export function restsNow(a: Animator, clock: Ticker | null): boolean {
  const d = a.death
  if (!d || !a.dropped?.still || d.t < d.clip.duration + CALM) return false
  return !clock || clock.dark > DARK
}

export const hasLanded = (a: Animator): boolean => !!a.death && a.death.t >= a.death.clip.land

export function freeze(holder: Object3D): void {
  holder.updateMatrixWorld(true)
  holder.updateMatrixWorld = () => undefined
}

export interface Remains {
  t: number
  gone: IUniform<number>
}

export const begin = (meshes: readonly Mesh[]): Remains => ({ t: 0, gone: crumble(meshes) })

export function wither(r: Remains, dt: number): boolean {
  r.t += dt
  r.gone.value = Math.min(1, r.t / TAKES) * SPENT
  return r.t >= TAKES
}

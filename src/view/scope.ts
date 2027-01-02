import type { ArmId } from '../sim/kinds.ts'
import { clamp, mix } from '../sim/vec.ts'

const ZOOMING = 0.8
const CLOSING = 0.65
const CLOSED = 0.95
const RAISED = 1.25
const OPENING = 0.72
const OPENED = 0.9

const share = (aim: number, from: number, to: number): number => clamp((aim - from) / (to - from), 0, 1)

export const scopeTaken = (aim: number): boolean => aim >= CLOSED

export const scopeMask = (aim: number): number => share(aim, CLOSING, CLOSED)

export const scopeNear = (aim: number): number => {
  const k = scopeMask(aim)
  return k * k * (3 - 2 * k)
}

export const scopeOpen = (aim: number): number => share(aim, OPENING, OPENED)

export function createRaised(): (id: ArmId, aim: number) => ArmId {
  let owner: ArmId | null = null
  let last = 0
  return (id, aim) => {
    if (!owner || aim <= 0 || aim > last) owner = id
    last = aim
    return owner
  }
}

export const scopeZoom = (aim: number, full: number): number =>
  aim < ZOOMING ? mix(1, RAISED, aim / ZOOMING) : RAISED * (full / RAISED) ** ((aim - ZOOMING) / (1 - ZOOMING))

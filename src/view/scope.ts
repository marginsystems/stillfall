import { clamp, mix } from '../sim/vec.ts'

const TAKEN = 0.8
const CLOSING = 0.65
const CLOSED = 0.95
const RAISED = 1.25

export const scopeTaken = (aim: number): boolean => aim >= TAKEN

export const scopeMask = (aim: number): number => clamp((aim - CLOSING) / (CLOSED - CLOSING), 0, 1)

export const scopeZoom = (aim: number, full: number): number =>
  aim < TAKEN ? mix(1, RAISED, aim / TAKEN) : RAISED * (full / RAISED) ** ((aim - TAKEN) / (1 - TAKEN))

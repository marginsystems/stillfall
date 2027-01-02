import { aimMode, defaultBinds, readBinds } from '../binds.ts'
import type { AimMode, Binds } from '../binds.ts'
import { FIRST_LOOK, lookOf } from '../sim/cast.ts'
import type { LookId } from '../sim/cast.ts'
import { clamp } from '../sim/vec.ts'
import { defaultGraphics, readGraphics } from './graphics.ts'
import type { Graphics } from './graphics.ts'

export const SENS = { min: 0.05, max: 3, step: 0.01 } as const
export const AIM_SENS = { min: 0.2, max: 2, step: 0.05 } as const

export interface Settings {
  sens: number
  aimSens: number
  scale: number
  graphics: Graphics
  cine: boolean
  sound: boolean
  binds: Binds
  aim: AimMode
  wheel: boolean
  look: LookId
  seen: LookId[]
  note: string
}

const KEY = 'stillfall.settings'

export function readSettings(text: string | null): Settings {
  const s: Settings = {
    sens: 1,
    aimSens: 1,
    scale: 1,
    graphics: defaultGraphics(),
    cine: true,
    sound: true,
    binds: defaultBinds(),
    aim: 'keys',
    wheel: true,
    look: FIRST_LOOK,
    seen: [],
    note: '',
  }
  if (!text) return s
  try {
    const v: unknown = JSON.parse(text)
    if (typeof v !== 'object' || v === null) return s
    if ('sens' in v && typeof v.sens === 'number') s.sens = clamp(v.sens, SENS.min, SENS.max)
    if ('aimSens' in v && typeof v.aimSens === 'number') s.aimSens = clamp(v.aimSens, AIM_SENS.min, AIM_SENS.max)
    if ('scale' in v && typeof v.scale === 'number') s.scale = Math.min(1, Math.max(0.5, v.scale))
    if ('graphics' in v) s.graphics = readGraphics(v.graphics)
    if ('cine' in v && typeof v.cine === 'boolean') s.cine = v.cine
    if ('sound' in v && typeof v.sound === 'boolean') s.sound = v.sound
    if ('binds' in v) s.binds = readBinds(v.binds)
    if ('aim' in v) s.aim = aimMode(v.aim)
    if ('wheel' in v && typeof v.wheel === 'boolean') s.wheel = v.wheel
    if ('look' in v) s.look = lookOf(v.look) ?? FIRST_LOOK
    if ('note' in v && typeof v.note === 'string') s.note = v.note
    if ('seen' in v && Array.isArray(v.seen)) s.seen = v.seen.map(lookOf).filter((id) => id !== null)
  } catch {
    return s
  }
  return s
}

export function recall(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function keep(key: string, text: string): void {
  try {
    localStorage.setItem(key, text)
  } catch {
    return
  }
}

export const beenHere = (): boolean => recall(KEY) !== null

export const loadSettings = (): Settings => readSettings(recall(KEY))

export const saveSettings = (s: Settings): void => keep(KEY, JSON.stringify(s))

import type { Blow, GadgetId, LobId, WeaponId } from '../sim/kinds.ts'
import type { Surface, Vec3 } from '../sim/level.ts'
import type { Blade } from './whine.ts'

export type Callout =
  | 'head'
  | 'long'
  | 'glass'
  | 'slowed'
  | 'blast'
  | 'saw'
  | 'tools'
  | 'knife'
  | 'behind'
  | 'bank'
  | 'boss'
  | 'first'
  | 'clash'
  | 'split'
  | 'hands'

export type Cue =
  | { type: 'shot'; weapon: WeaponId; at: Vec3; own: boolean; quiet?: boolean }
  | { type: 'bolt' }
  | { type: 'reload'; weapon: WeaponId; seconds: number }
  | { type: 'draw'; weapon: WeaponId }
  | { type: 'empty' }
  | { type: 'impact'; at: Vec3; surface: Surface }
  | { type: 'whiz'; at: Vec3 }
  | { type: 'casing'; at: Vec3 }
  | { type: 'shatter'; at: Vec3 }
  | { type: 'explode'; at: Vec3 }
  | { type: 'step'; at: Vec3; surface: Surface; own: boolean; loud: number }
  | { type: 'land'; loud: number }
  | { type: 'skid'; id: number; on: true; at: Vec3; own: boolean; wet: boolean; loud: number }
  | { type: 'skid'; id: number; on: false }
  | { type: 'marker'; kill: boolean; head: boolean }
  | { type: 'hurt'; amount: number }
  | { type: 'death'; at: Vec3; own: boolean }
  | { type: 'slow'; on: boolean }
  | { type: 'cinema'; on: boolean }
  | { type: 'halt'; what: 'called' | 'begun' | 'ended'; seconds: number }
  | { type: 'clash'; at: Vec3 }
  | { type: 'pierce'; at: Vec3 }
  | { type: 'boss'; at: Vec3 }
  | { type: 'kill'; chain: number; streak: number; calls: Callout[] }
  | { type: 'gadget'; kind: GadgetId; what: 'fire' | 'draw' | 'reload'; variant: number; seconds: number }
  | { type: 'clank'; kind: GadgetId; variant: number; at: Vec3; surface: Surface; power: number }
  | { type: 'knife'; what: 'draw' | 'swing'; blow: Blow; own: boolean; at?: Vec3 }
  | { type: 'cut'; at: Vec3; surface: Surface; blow: Blow; own: boolean }
  | { type: 'lob'; what: 'ready'; kind: LobId; own: true }
  | { type: 'lob'; what: 'throw'; kind: LobId; own: boolean; at: Vec3 }
  | { type: 'lob'; what: 'bounce'; kind: LobId; at: Vec3; surface: Surface; power: number }
  | { type: 'lob'; what: 'burst'; kind: LobId; at: Vec3 }
  | { type: 'ui'; name: 'start' | 'click' | 'win' | 'lose' | 'streak' | 'minute' | 'flap' }

export interface Ear {
  pos: Vec3
  yaw: number
  slow: number
  shelter: number
  health: number
  deaf?: number
  blades?: readonly Blade[]
}

export interface Sound {
  play(cue: Cue): void
  listen(ear: Ear, real: number): void
  mute(on: boolean): void
  resume(): void
}

export type LoadSound = () => Promise<Sound>

export interface Taped {
  t: number
  cue?: Cue
  ear?: Ear
}

export type RenderTape = (tape: readonly Taped[], seconds: number) => Promise<AudioBuffer>

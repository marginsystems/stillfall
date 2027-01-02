import type { Dodge, Throw } from './throwers.ts'
import type { AwardId } from './awards.ts'
import type { LookId } from './cast.ts'
import type { Field } from './collide.ts'
import type { Outfit } from './fittings.ts'
import type { ArmId, Blow, CarryId, GadgetId, LobId, Part, RifleId, SoldierKind, WeaponId } from './kinds.ts'
import type { Level, Surface, Team, Vec3 } from './level.ts'
import type { Nav } from './nav.ts'
import type { Seeded } from './random.ts'
import type { Weapon } from './weapons.ts'

export interface Controls {
  forward: number
  right: number
  yaw: number
  pitch: number
  fire: boolean
  aim: boolean
  sprint: boolean
  crouch: boolean
  jump: boolean
  reload: boolean
  melee: boolean
  slow: boolean
  hold: boolean
  stop: boolean
  slot: number
  swap: number
  lob?: LobId | null
}

export interface Pouch {
  frag: number
  second: number
  held: LobId | null
  next: LobId | null
  down: LobId | null
  pull: number
  swing: number
}

export interface Gun {
  id: ArmId
  ammo: number
  reserve: number
}

export type Mode = 'roam' | 'engage' | 'cover' | 'hunt' | 'hold'

export interface Script {
  to: Vec3 | null
  speed: number
  face: Vec3 | null
  aim: number
  sprint: boolean
}

export interface Brain {
  script?: Script
  mode: Mode
  target: number
  seen: number
  last: Vec3
  aware: number
  path: Vec3[]
  goal: Vec3
  think: number
  react: number
  burst: number
  pause: number
  strafe: number
  strafeFor: number
  stay: number
  spot: number
  error: number
  stuck: number
  anchor: Vec3
  repath: number
  skill: number
  wantCrouch: boolean
  rest: number
  idea: number
  lob: Throw | null
  dodge: Dodge | null
}

export interface Stance {
  kind: SoldierKind
  pos: Vec3
  vel: Vec3
  yaw: number
  crouch: number
  low?: number
}

export interface Sliding {
  slide: number
  low: number
  tired: number
  ducked: boolean
}

export interface Actor extends Stance, Sliding {
  low: number
  id: number
  name: string
  team: Team
  side: number
  human: boolean
  look?: LookId | null
  person?: Person
  outfit?: Outfit
  rifle?: RifleId
  gear?: Partial<Record<ArmId, Weapon>>
  prev: Vec3
  pitch: number
  prevYaw: number
  health: number
  maxHealth: number
  alive: boolean
  deadFor: number
  grounded: boolean
  aim: number
  sprint: number
  guns: Gun[]
  slot: number
  cool: number
  reload: number
  cycle: number
  draw: number
  strike: number
  blow: Blow
  queued: Blow | null
  trigger: boolean
  bloom: number
  recoil: number
  stride: number
  hurtAgo: number
  shield: number
  kills: number
  deaths: number
  streak: number
  full?: number
  life: number
  pouch?: Pouch | undefined
  blind?: number
  brain: Brain
}

export interface Bullet {
  id: number
  owner: number
  team: Team
  side: number
  weapon: WeaponId
  pos: Vec3
  prev: Vec3
  vel: Vec3
  from: Vec3
  age: number
  travelled: number
  pierce: number
  passed: number
  glass: boolean
  scoped: boolean
  slowed: boolean
  hero: boolean
  whizzed: boolean
  dead: boolean
  seek?: Stop | null
  felled?: number[]
  late?: number
  born?: number
}

export interface Stop {
  id: number
  part: Part
}

export interface Passed extends Stop {
  at: Vec3
}

export interface Cinema {
  bullet: number
  target: number
  phase: 'fly' | 'after'
  t: number
  total: number
  length: number
  at: Vec3
  dir: Vec3
  from: Vec3
  part: Part
  through?: boolean
  ahead?: Stop[]
  passed?: Passed[]
  range?: number
}

export interface HazardState {
  health: number
  fuse: number
  by: number
  back: number
}

export interface Thrown {
  id: number
  kind: GadgetId
  variant: number
  owner: number
  team: Team
  side: number
  pos: Vec3
  prev: Vec3
  vel: Vec3
  from: Vec3
  age: number
  bounces: number
  pierce: number
  struck: number[]
  live: boolean
  rest: number
  slowed: boolean
  glass: boolean
  late?: number
  born?: number
}

export interface Lob {
  id: number
  kind: LobId
  owner: number
  side: number
  pos: Vec3
  prev: Vec3
  vel: Vec3
  from: Vec3
  age: number
  still: boolean
  free: boolean
  hung: number
}

export interface Puff {
  way: Vec3
  reach: number
  size: number
}

export interface Cloud {
  id: number
  at: Vec3
  age: number
  puffs: Puff[]
}

export type Cause = ArmId | 'blast' | 'frag'

export interface Kill {
  by: number
  victim: number
  byName: string
  victimName: string
  byTeam: Team
  victimTeam: Team
  cause: Cause
  head: boolean
  distance: number
  glass: boolean
  slowed: boolean
  behind?: boolean
}

export type SimEvent =
  | { type: 'shot'; id: number; weapon: WeaponId; at: Vec3; dir: Vec3; bullet: number; quiet?: true }
  | { type: 'impact'; at: Vec3; normal: Vec3; dir: Vec3; surface: Surface; power: number }
  | { type: 'strike'; id: number; blow: Blow }
  | { type: 'cut'; id: number; at: Vec3; normal: Vec3; dir: Vec3; surface: Surface; power: number }
  | {
      type: 'hit'
      id: number
      by: number
      part: Part
      at: Vec3
      dir: Vec3
      damage: number
      killed: boolean
      blade?: boolean
    }
  | {
      type: 'death'
      id: number
      part: Part
      dir: Vec3
      force: number
      cause?: Cause
      filmed: boolean
      through: boolean
      next?: Stop
    }
  | { type: 'kill'; kill: Kill }
  | { type: 'shatter'; pane: number; at: Vec3; dir: Vec3 }
  | { type: 'explode'; at: Vec3; radius: number; hazard: number }
  | { type: 'restore'; what: 'pane' | 'hazard'; index: number }
  | { type: 'clash'; at: Vec3 }
  | { type: 'whiz'; at: Vec3 }
  | { type: 'step'; id: number; at: Vec3; surface: Surface; loud: number }
  | { type: 'land'; id: number; loud: number }
  | { type: 'reload'; id: number; weapon: ArmId; seconds: number }
  | { type: 'cycle'; id: number }
  | { type: 'draw'; id: number; weapon: CarryId }
  | {
      type: 'throw'
      id: number
      kind: GadgetId
      variant: number
      at: Vec3
      dir: Vec3
      thrown: number
      vel?: Vec3
    }
  | {
      type: 'clank'
      thrown?: number
      vel?: Vec3
      live?: boolean
      kind: GadgetId
      variant: number
      at: Vec3
      normal: Vec3
      dir: Vec3
      surface: Surface
      power: number
    }
  | {
      type: 'chain'
      count: number
      streak: number
      kill: Kill
      boss: boolean
      first: boolean
      bank: boolean
      felled: number
    }
  | { type: 'lob'; what: 'ready'; id: number; kind: LobId }
  | { type: 'lob'; what: 'throw'; id: number; kind: LobId; lob: number; at: Vec3; vel: Vec3; free: boolean }
  | {
      type: 'lob'
      what: 'bounce'
      kind: LobId
      lob: number
      at: Vec3
      vel: Vec3
      normal: Vec3
      surface: Surface
      power: number
    }
  | { type: 'lob'; what: 'burst'; kind: LobId; lob: number; at: Vec3; shot: boolean }
  | { type: 'empty'; id: number }
  | { type: 'slow'; id: number; on: boolean }
  | { type: 'cinema'; on: boolean }
  | { type: 'halt'; what: 'called' | 'begun' | 'ended'; by: string; own: boolean; at: Vec3; seconds: number }
  | { type: 'spawn'; id: number }
  | { type: 'boss'; id: number }
  | { type: 'score'; id: number; points: number; label: string; award: AwardId }
  | { type: 'over'; won: boolean }
  | { type: 'round'; number: number }

export interface Rules {
  allies: number
  foes: number
  goal: number
  length: number
  bossAt: number
  cinema: boolean
  cinemaGap: number
  god: boolean
  noClash?: boolean
  steady?: boolean
  free?: boolean
  crowd?: number
  mirror?: boolean
}

export interface Stats {
  shots: number
  hits: number
  heads: number
  longest: number
  clashes: number
  best: number
}

export interface Person extends Seeded {
  slow: number
  slowing: boolean
  charge: number
  breath: number
  tosses: number
  points: number
  stats: Stats
  multi: number
  multiAt: number
  chain: number
  chainAt: number
  late?: number
  ping?: number
  away?: boolean
  idle?: number
  stall?: Stall | undefined
}

export type Stall = readonly [begin: number, end: number]

export interface Halt {
  by: number
  begin: number
  end: number
}

export type Past = Map<number, (Stance | undefined)[]>

export interface WolfPose {
  pos: Vec3
  yaw: number
  speed: number
  stride: number
  time: number
  bite: number
  health: number
}

export interface Wolf extends WolfPose {
  prev: WolfPose
  home: Vec3
  path: Vec3[]
  patrol: number
  refresh: number
  rest: number
  target: number
  past: WolfPose[]
}

export interface World extends Person {
  tick: number
  time: number
  real: number
  level: Level
  field: Field
  nav: Nav
  rules: Rules
  actors: Actor[]
  wolves: Wolf[]
  player: Actor
  bullets: Bullet[]
  thrown: Thrown[]
  lobs: Lob[]
  clouds: Cloud[]
  events: SimEvent[]
  nextId: number
  panes: number[]
  hazards: HazardState[]
  scale: number
  cinema: Cinema | null
  cinemaAt: number
  forceCinema: boolean
  score: [number, number]
  clock: number
  boss: 'waiting' | 'here' | 'down'
  over: boolean
  overFor: number
  feed: Kill[]
  past?: Past
  slip?: Vec3
  caught?: number
  halt?: Halt | undefined
  beat?: number
  hush?: number
  left?: number
}

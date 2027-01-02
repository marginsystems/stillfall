import type { Field } from './collide.ts'
import type { ArmId, CarryId, GadgetId, Part, SoldierKind, WeaponId } from './kinds.ts'
import type { Level, Surface, Team, Vec3 } from './level.ts'
import type { Nav } from './nav.ts'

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
  slow: boolean
  hold: boolean
  slot: number
  swap: number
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
}

export interface Actor {
  id: number
  name: string
  team: Team
  kind: SoldierKind
  human: boolean
  pos: Vec3
  prev: Vec3
  vel: Vec3
  yaw: number
  pitch: number
  prevYaw: number
  health: number
  maxHealth: number
  alive: boolean
  deadFor: number
  grounded: boolean
  crouch: number
  aim: number
  sprint: number
  guns: Gun[]
  slot: number
  cool: number
  reload: number
  cycle: number
  draw: number
  trigger: boolean
  bloom: number
  recoil: number
  stride: number
  hurtAgo: number
  shield: number
  kills: number
  deaths: number
  streak: number
  life: number
  brain: Brain
}

export interface Bullet {
  id: number
  owner: number
  team: Team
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
}

export type Cause = ArmId | 'blast'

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
}

export type SimEvent =
  | { type: 'shot'; id: number; weapon: WeaponId; at: Vec3; dir: Vec3; bullet: number }
  | { type: 'impact'; at: Vec3; normal: Vec3; dir: Vec3; surface: Surface; power: number }
  | { type: 'hit'; id: number; by: number; part: Part; at: Vec3; dir: Vec3; damage: number; killed: boolean }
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
  | { type: 'throw'; id: number; kind: GadgetId; variant: number; at: Vec3; dir: Vec3; thrown: number }
  | {
      type: 'clank'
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
  | { type: 'empty' }
  | { type: 'slow'; on: boolean }
  | { type: 'cinema'; on: boolean }
  | { type: 'spawn'; id: number }
  | { type: 'boss'; id: number }
  | { type: 'score'; points: number; label: string }
  | { type: 'over'; won: boolean }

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
}

export interface Stats {
  shots: number
  hits: number
  heads: number
  longest: number
  clashes: number
  best: number
}

export interface World {
  tick: number
  seed: number
  time: number
  real: number
  level: Level
  field: Field
  nav: Nav
  rules: Rules
  actors: Actor[]
  player: Actor
  bullets: Bullet[]
  thrown: Thrown[]
  tosses: number
  events: SimEvent[]
  nextId: number
  panes: number[]
  hazards: HazardState[]
  scale: number
  slow: number
  slowing: boolean
  charge: number
  breath: number
  cinema: Cinema | null
  cinemaAt: number
  forceCinema: boolean
  score: [number, number]
  points: number
  clock: number
  boss: 'waiting' | 'here' | 'down'
  over: boolean
  overFor: number
  stats: Stats
  multi: number
  multiAt: number
  chain: number
  chainAt: number
  feed: Kill[]
}

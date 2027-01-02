import type {
  Color,
  DirectionalLight,
  Object3D,
  PerspectiveCamera,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { LookId } from '../sim/cast.ts'
import type { Finishes } from '../sim/finishes.ts'
import type { Fit } from '../sim/fittings.ts'
import type { BladeId, Blow, GadgetId, HeldId, LobId, Part, SoldierKind, WeaponId } from '../sim/kinds.ts'
import type { Cloud } from '../sim/types.ts'
import type { Level, Surface, Team, Vec3 } from '../sim/level.ts'
import type { Exchange } from './exchange.ts'

export interface Frame {
  dt: number
  real: number
  time: number
  slow: number
  camera: PerspectiveCamera
}

export interface WorldView {
  level: Level
  sun: DirectionalLight
  toSun: Vector3
  sunColor: Color
  skyColor: Color
  groundColor: Color
  light(object: Object3D): void
  ambient(at: Vector3, out: Color): Color
  shelter(at: Vector3): number
  setPane(index: number, whole: boolean): void
  setHazard(index: number, whole: boolean): void
  refine(ground?: boolean): Promise<void>
  prepare(renderer: WebGLRenderer, frame: Frame): void
  toggle(layer: 'baked' | 'probes' | 'shadows' | 'mirror', on: boolean): void
  fit?(shadow: number, mirror: number): void
}

export interface WorldLoad {
  progress: (share: number) => void
  arrived?: () => void
  exchange?: Exchange
}

export type LoadWorld = (renderer: WebGLRenderer, scene: Scene, how: WorldLoad) => Promise<WorldView>

export type WorldSoon = WorldView | Promise<WorldView>

export interface SoldierPose {
  id: number
  team: Team
  kind: SoldierKind
  weapon: WeaponId
  pos: Vec3
  vel: Vec3
  yaw: number
  pitch: number
  crouch: number
  low?: number
  aim: number
  sprint: boolean
  reload: number
  alive: boolean
  swing?: number
  blade?: boolean
  ghost?: boolean
  hidden?: boolean
  pace?: number
  look?: LookId
}

export interface Parade {
  show(look: LookId, at: Vec3, yaw: number): void
  update(frame: Frame): void
  clear(): void
}

export interface Bore {
  entry: Vec3
  exit: Vec3
  dir: Vec3
}

export interface Arrival {
  roots: readonly Object3D[]
  seen?(): void
}

export interface Soldiers {
  readonly textures: readonly Texture[]
  bring?(kind: SoldierKind): Promise<Arrival>
  readonly parade?: Parade
  bore?(id: number, part: Part, dir: Vec3, toward?: Vec3): Bore | null
  bored?(id: number, at: Vector3, dir: Vector3): boolean
  update(poses: readonly SoldierPose[], frame: Frame): void
  fire(id: number): void
  hit(id: number, part: Part, dir: Vec3, strength: number): void
  die(id: number, part: Part, dir: Vec3, force: number, brisk?: boolean): void
  muzzle(id: number, out: Vector3): boolean
  joint(id: number, part: Part, out: Vector3): boolean
  regulator?(id: number, at: Vector3, facing: Vector3): boolean
  clear(): void
}

export type LoadSoldiers = (scene: Scene, coming: WorldSoon, whole?: boolean) => Promise<Soldiers>

export interface ArmsState {
  weapon: HeldId
  aim: number
  speed: number
  sprint: number
  crouch: number
  low?: number
  grounded: boolean
  turnX: number
  turnY: number
  reload: number
  cycle: number
  draw: number
  leave?: number | undefined
  ammo: number
  charge?: number
  hidden: boolean
  fit?: Fit | undefined
}

export interface Arms {
  root: Object3D
  camera: PerspectiveCamera
  bring(id: HeldId): Promise<Arrival>
  scopes?(): Promise<Arrival>
  town?: { value: Texture | null }
  update(state: ArmsState, frame: Frame): void
  fire(weapon: HeldId): void
  kick(out: Vector3): Vector3
  muzzle(out: Vector3): Vector3
  eject(out: Vector3): Vector3
  wear?(look: LookId): void
  polish?(finishes: Finishes, warm: () => void): void
  rank?(level: number): void
}

export type LoadArms = (scene: Scene, coming: WorldSoon, whole?: boolean) => Promise<Arms>

export interface Toss {
  kind: LobId
  pull: number
  swing: number
}

export type Carried = GadgetId | BladeId | 'lob'

export interface GadgetState extends Omit<ArmsState, 'weapon'> {
  weapon: Carried | null
  toss?: Toss | null
  variant: number
  quick?: boolean
}

export interface Flyer {
  id: number
  kind: GadgetId
  variant: number
  pos: Vec3
  vel: Vec3
  age: number
  live: boolean
  rest: number
}

export interface Gadgets {
  root: Object3D
  readonly camera: PerspectiveCamera
  bring(): Promise<Arrival>
  hold(state: GadgetState, frame: Frame): void
  fire(kind: GadgetId, variant: number, at: Vec3, dir: Vec3): void
  strike(blow: Blow): void
  cut(at: Vec3, normal: Vec3, dir: Vec3, surface: Surface, power: number, own: boolean): void
  kick(out: Vector3): Vector3
  muzzle(out: Vector3): Vector3
  clank(kind: GadgetId, variant: number, at: Vec3, normal: Vec3, dir: Vec3, surface: Surface, power: number): void
  fly(list: readonly Flyer[], frame: Frame): void
  lobs(list: readonly Ball[], frame: Frame): void
  clear(): void
}

export type LoadGadgets = (scene: Scene, coming: WorldSoon, whole?: boolean) => Promise<Gadgets>

export interface Round {
  id: number
  weapon: WeaponId
  team: Team
  pos: Vec3
  vel: Vec3
  from: Vec3
  age: number
  hero: boolean
  calm?: boolean
}

export interface Bubble {
  id: number
  at: Vec3
  floor: number
  open: number
  reach: number
  holds: boolean
}

export interface Hung {
  at: Vec3
  left: number
  held: number
}

export interface Ball {
  id: number
  kind: LobId
  pos: Vec3
  vel: Vec3
  age: number
}

export interface Effects {
  pierce?(entry: Vec3, exit: Vec3, dir: Vec3, held?: boolean, clear?: boolean): void
  shot(weapon: WeaponId, at: Vec3, dir: Vec3, own: boolean): void
  impact(at: Vec3, normal: Vec3, dir: Vec3, surface: Surface, power: number): void
  shatter(pane: number, at: Vec3, dir: Vec3): void
  explode(at: Vec3, radius: number): void
  casing(weapon: WeaponId, at: Vec3, vel: Vec3, floor: number): void
  splash(at: Vec3, power: number): void
  skid?(at: Vec3, way: Vec3, surface: Surface, power: number, near: boolean): void
  clash(at: Vec3): void
  regulator?(at: Vec3, facing: Vec3, dir: Vec3, boss: boolean): void
  rounds(list: readonly Round[], frame: Frame): void
  bubbles?(list: readonly Bubble[], dt: number): void
  wave?(at: Vec3, back: boolean): void
  lob?(kind: LobId, at: Vec3): void
  clouds?(list: readonly Cloud[]): void
  lobs?(arc: readonly Vec3[] | null, level: number, hung: readonly Hung[]): void
  update(frame: Frame): void
  clear(): void
}

export type LoadEffects = (renderer: WebGLRenderer, scene: Scene, coming: WorldSoon) => Promise<Effects>

export interface Look {
  slow: number
  hurt: number
  flash: number
  scope: number
  starry: number
  focus: number
  blur: number
  cinema: number
  shake: number
  fade: number
  exposure: number
}

export interface Drawing {
  samples: number
  shadow: number
  mirror: number
  air: boolean
  focus: boolean
  brightness: number
}

export interface Stage {
  renderer: WebGLRenderer
  scene: Scene
  camera: PerspectiveCamera
  look: Look
  attach(world: WorldView, arms: Arms | null): void
  prime(lamps: number): void
  rehearse(): void
  settled(share: (done: number) => void, later: readonly Texture[]): Promise<void>
  introduce(root: Object3D): Promise<void>
  draw(frame: Frame): void
  counts(): readonly number[]
  adjust(drawing: Drawing): Promise<void>
  resize(width: number, height: number, ratio: number): void
  report(): Record<string, number | string>
}

export type CreateStage = (canvas: HTMLCanvasElement) => Stage

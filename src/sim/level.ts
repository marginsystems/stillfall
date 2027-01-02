export type Vec3 = [x: number, y: number, z: number]

export type Surface =
  | 'concrete'
  | 'plaster'
  | 'stone'
  | 'brick'
  | 'wood'
  | 'metal'
  | 'dirt'
  | 'sand'
  | 'cloth'
  | 'glass'
  | 'water'
  | 'flesh'
  | 'armor'

export type Team = 0 | 1

export interface Solid {
  c: Vec3
  h: Vec3
  yaw: number
  surface: Surface
  only?: 'move' | 'shoot'
}

export interface Pane {
  c: Vec3
  w: number
  h: number
  yaw: number
}

export type HazardKind = 'tank' | 'barrel'

export interface Hazard {
  at: Vec3
  kind: HazardKind
  r: number
  h: number
}

export interface Room {
  name: string
  min: Vec3
  max: Vec3
}

export interface Spawn {
  at: Vec3
  yaw: number
  team: Team
}

export type SpotKind = 'cover' | 'perch' | 'roam'

export interface Spot {
  at: Vec3
  yaw: number
  kind: SpotKind
}

export interface Puddle {
  x: number
  z: number
  rx: number
  rz: number
}

export interface Lamp {
  at: Vec3
  color: Vec3
  power: number
  range: number
}

export interface Level {
  blackbriar?: boolean
  oaks?: Vec3[]
  half: number
  sun: Vec3
  solids: Solid[]
  panes: Pane[]
  hazards: Hazard[]
  rooms: Room[]
  spawns: Spawn[]
  spots: Spot[]
  puddles: Puddle[]
  lamps: Lamp[]
  opening: Spawn
  boss: Spawn
}

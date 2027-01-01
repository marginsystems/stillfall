import type { Vec3 } from '../../sim/level.ts'

export type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number]

export interface SurfaceInfo {
  asset: string
  authors: string[]
  size: number
  metres: number
  mean: Vec3
  metal: number
  ground: boolean
}

export interface SkyInfo {
  asset: string
  range: number
  sun: Vec3
  sunColor: Vec3
  sunEnergy: number
  skyIrradiance: Vec3
  skyRadiance: Vec3
  haze: Vec3
  ground: Vec3
  horizon: Vec3[]
}

interface PropPart {
  tier: 'big' | 'small'
  layer: number
  glass: boolean
  vertices: number
  count: number
  wide: boolean
  pos: number
  nor: number
  uv: number
  idx: number
}

export interface PropInfo {
  asset: string
  authors: string[]
  size: Vec3
  before: number
  tris: number
  ledges: number[]
  rock: boolean
  mean: Vec3
  parts: PropPart[]
}

export interface Tier {
  size: number
  cols: number
  pages: { name: string; count: number }[]
}

export interface PropLibrary {
  tiers: Record<'big' | 'small', Tier>
  props: Record<string, PropInfo>
}

export interface Placed {
  prop: string
  at: Vec3
  yaw: number
  scale: number
  tilt?: [number, number]
  room: number
  group: number
  hazard?: number
  tint?: Vec3
}

export interface MeshInfo {
  kind: 'map' | 'probe' | 'far' | 'glow' | 'decal' | 'leaf'
  group: number
  vertices: number
  count: number
  pos: number
  nor: number
  uv: number
  tint: number
  info: number
  lm: number
  idx: number
}

export interface Zone {
  name: string
  box: Box
}

export interface Shot {
  name: string
  at: Vec3
  look: Vec3
  off?: 'baked' | 'probes' | 'shadows' | 'mirror'
}

export interface SceneInfo {
  stamp: string
  layers: string[]
  atlas: number
  density: number
  meshes: MeshInfo[]
  props: Placed[]
  zones: Zone[]
  groups: Box[]
  ground: { half: number; size: number }
  core: Vec3
  shots: Shot[]
}

export interface RoomLight {
  name: string
  building: string
  origin: Vec3
  spacing: Vec3
  counts: Vec3
  at: Vec3
  probes: number
  rejected: number
  texels: number
  coverage: number
  occlusion: number
  p10: number
  median: number
  p90: number
  gain: number
  lamps: number
  windows: number
}

export interface LightInfo {
  stamp: string
  range: number
  power: number
  origin: Vec3
  spacing: Vec3
  counts: Vec3
  volume: Vec3
  rooms: RoomLight[]
  scale: number
  open: number
  samples: number
  probeSamples: number
  seconds: number
  stats: Record<string, number>
}

export const GROUND_HALF = 80

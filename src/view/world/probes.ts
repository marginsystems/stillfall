import {
  Data3DTexture,
  DataTexture,
  DataUtils,
  FloatType,
  HalfFloatType,
  LinearFilter,
  NearestFilter,
  RGBAFormat,
  Vector3,
  Vector4,
} from 'three'
import type { Color, IUniform } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import type { LightInfo, Zone } from './format.ts'

const MAX_ZONES = 32
const ROW = 6
const SLICES = 8

interface Probes {
  uniforms: Record<string, IUniform>
  zoneAt(x: number, y: number, z: number): number
  average(x: number, y: number, z: number, out: Color): Color
}

interface Cell {
  origin: Vec3
  spacing: Vec3
  counts: Vec3
  at: Vec3
}

export const PROBE_GLSL = `
uniform highp sampler3D wProbes;
uniform highp sampler2D wZones;
uniform vec3 wOrigin, wSpacing, wCounts, wVolume;
uniform vec4 wGain;
uniform int wZoneCount;
vec3 wKey=vec3(0.,1.,0.);
vec3 wKeyLight=vec3(0.);
float wKeyShare=0.;
vec3 wCell(vec3 p, int zone){
  if(zone>=0){
    vec3 o=texelFetch(wZones,ivec2(2,zone),0).xyz, s=texelFetch(wZones,ivec2(3,zone),0).xyz;
    vec3 n=texelFetch(wZones,ivec2(4,zone),0).xyz, a=texelFetch(wZones,ivec2(5,zone),0).xyz;
    return a+clamp((p-o)/s,vec3(0.),n-1.);
  }
  return clamp((p-wOrigin)/wSpacing,vec3(0.),wCounts-1.);
}
int wFind(vec3 p){
  for(int i=0;i<${MAX_ZONES};i++){
    if(i>=wZoneCount)break;
    vec3 lo=texelFetch(wZones,ivec2(0,i),0).xyz, hi=texelFetch(wZones,ivec2(1,i),0).xyz;
    if(all(greaterThan(p,lo))&&all(lessThan(p,hi)))return i;
  }
  return -1;
}
vec4 wFetch(vec3 c,float inside,float k){
  vec3 t=(c+.5)/wVolume;
  t.z=(t.z+k)/${SLICES}.;
  return textureLod(wProbes,t,0.);
}
vec3 wMean(vec3 c,float inside){return wFetch(c,inside,7.).rgb;}
vec3 wIrradiance(vec3 c,float inside,vec3 n){
  vec3 w=n*n;
  vec3 e=w.x*wFetch(c,inside,n.x>0.?0.:1.).rgb+w.y*wFetch(c,inside,n.y>0.?2.:3.).rgb+w.z*wFetch(c,inside,n.z>0.?4.:5.).rgb;
  if(inside>.5){
    vec4 k=wFetch(c,inside,6.);
    float l=length(k.xyz);
    wKey=l>1e-3?k.xyz/l:vec3(0.,1.,0.);
    wKeyShare=clamp(l,0.,1.);
    vec4 m=wFetch(c,inside,7.);
    float f=dot(n,wKey);
    float lambert=clamp(f*.8+.2,0.,1.);
    vec3 keyed=m.rgb*(.45+1.9*lambert*lambert*(1.5-.5*lambert));
    e=mix(e,keyed,.4*wKeyShare);
    wKeyLight=m.rgb*wKeyShare*1.6;
  }
  return e;
}`

const lum = (r: number, g: number, b: number): number => r * 0.2126 + g * 0.7152 + b * 0.0722

export function createProbes(info: LightInfo, raw: ArrayBuffer, zones: Zone[]): Probes {
  const [nx, ny, nz] = info.volume
  const bytes = new Uint8Array(raw)
  const voxels = nx * ny * nz
  if (bytes.length !== voxels * 18) throw Error('probes.bin has the wrong size')
  const lut = new Float32Array(256).map((_, i) => Math.pow(i / 255, info.power) * info.scale)
  const code = Uint16Array.from(lut, (v) => DataUtils.toHalfFloat(v))
  const half = new Uint16Array(voxels * SLICES * 4)
  const mean = new Float32Array(voxels * 3)
  const first = info.counts[2] * nx * ny
  const face = new Float32Array(6)
  const put = (slice: number, i: number, v: number[]): void => {
    for (let k = 0; k < 4; k++) half[(slice * voxels + i) * 4 + k] = DataUtils.toHalfFloat(v[k])
  }
  for (let i = 0; i < voxels; i++) {
    let r = 0
    let g = 0
    let b = 0
    for (let f = 0; f < 6; f++) {
      const s = (f * voxels + i) * 3
      const o = (f * voxels + i) * 4
      half[o] = code[bytes[s]]
      half[o + 1] = code[bytes[s + 1]]
      half[o + 2] = code[bytes[s + 2]]
      const fr = lut[bytes[s]]
      const fg = lut[bytes[s + 1]]
      const fb = lut[bytes[s + 2]]
      r += fr / 6
      g += fg / 6
      b += fb / 6
      face[f] = lum(fr, fg, fb)
    }
    mean[i * 3] = r
    mean[i * 3 + 1] = g
    mean[i * 3 + 2] = b
    if (i < first) continue
    const d = [face[0] - face[1], face[2] - face[3], face[4] - face[5]]
    const l = Math.hypot(d[0], d[1], d[2])
    const share = Math.min(1, l / Math.max(1e-5, lum(r, g, b) * 1.6))
    const k = l > 1e-6 ? share / l : 0
    put(6, i, [d[0] * k, d[1] * k, d[2] * k, share])
    put(7, i, [r, g, b, 1])
  }
  const tex = new Data3DTexture(half, nx, ny, nz * SLICES)
  tex.format = RGBAFormat
  tex.type = HalfFloatType
  tex.minFilter = tex.magFilter = LinearFilter
  tex.needsUpdate = true

  const table = new Float32Array(ROW * 4 * MAX_ZONES)
  const list = zones.slice(0, MAX_ZONES)
  const open: Cell = { origin: info.origin, spacing: info.spacing, counts: info.counts, at: [0, 0, 0] }
  list.forEach((z, i) => {
    const c = info.rooms[i] ?? open
    const rows = [z.box.slice(0, 3), z.box.slice(3), c.origin, c.spacing, c.counts, c.at]
    rows.forEach((v, k) => table.set(v, (i * ROW + k) * 4))
  })
  const zt = new DataTexture(table, ROW, MAX_ZONES, RGBAFormat, FloatType)
  zt.minFilter = zt.magFilter = NearestFilter
  zt.needsUpdate = true

  const zoneAt = (x: number, y: number, z: number): number => {
    for (let i = 0; i < list.length; i++) {
      const b = list[i].box
      if (x > b[0] && x < b[3] && y >= b[1] - 0.05 && y < b[4] && z > b[2] && z < b[5]) return i
    }
    return -1
  }

  return {
    zoneAt,
    uniforms: {
      wProbes: { value: tex },
      wZones: { value: zt },
      wOrigin: { value: new Vector3(...info.origin) },
      wSpacing: { value: new Vector3(...info.spacing) },
      wCounts: { value: new Vector3(...info.counts) },
      wVolume: { value: new Vector3(...info.volume) },
      wZoneCount: { value: list.length },
      wGain: { value: new Vector4(1, 1, info.open, 1) },
    },
    average(x, y, z, out) {
      const zone = zoneAt(x, y, z)
      const cell: Cell = (zone >= 0 ? info.rooms[zone] : undefined) ?? open
      const maxX = cell.counts[0] - 1
      const maxY = cell.counts[1] - 1
      const maxZ = cell.counts[2] - 1
      const cx = Math.min(maxX, Math.max(0, (x - cell.origin[0]) / cell.spacing[0]))
      const cy = Math.min(maxY, Math.max(0, (y - cell.origin[1]) / cell.spacing[1]))
      const cz = Math.min(maxZ, Math.max(0, (z - cell.origin[2]) / cell.spacing[2]))
      const ix = Math.floor(cx)
      const iy = Math.floor(cy)
      const iz = Math.floor(cz)
      const fx = cx - ix
      const fy = cy - iy
      const fz = cz - iz
      const x0 = ix + cell.at[0]
      const x1 = Math.min(maxX, ix + 1) + cell.at[0]
      const y0 = iy + cell.at[1]
      const y1 = Math.min(maxY, iy + 1) + cell.at[1]
      const z0 = iz + cell.at[2]
      const z1 = Math.min(maxZ, iz + 1) + cell.at[2]
      const wx0 = 1 - fx
      const wy0 = 1 - fy
      const wz0 = 1 - fz
      let r = 0
      let g = 0
      let b = 0
      for (let n = 0; n < 8; n++) {
        const ax = n & 1 ? x1 : x0
        const ay = n & 2 ? y1 : y0
        const az = n & 4 ? z1 : z0
        const w = (n & 1 ? fx : wx0) * (n & 2 ? fy : wy0) * (n & 4 ? fz : wz0)
        const at = ((az * ny + ay) * nx + ax) * 3
        r += mean[at] * w
        g += mean[at + 1] * w
        b += mean[at + 2] * w
      }
      return out.setRGB(r, g, b)
    },
  }
}

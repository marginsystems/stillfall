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
import type { LightInfo, Zone } from './format.ts'

const MAX_ZONES = 32

interface Probes {
  uniforms: Record<string, IUniform>
  zoneAt(x: number, y: number, z: number): number
  average(x: number, y: number, z: number, out: Color): Color
}

export const PROBE_GLSL = `
uniform highp sampler3D wProbes;
uniform highp sampler2D wZones;
uniform vec3 wOrigin, wSpacing, wCounts;
uniform vec4 wGain;
uniform int wZoneCount;
vec3 wCell(vec3 p, int zone){
  vec3 c=(p-wOrigin)/wSpacing;
  if(zone>=0){
    vec3 lo=texelFetch(wZones,ivec2(2,zone),0).xyz, hi=texelFetch(wZones,ivec2(3,zone),0).xyz;
    return clamp(c,lo,hi);
  }
  return clamp(c,vec3(0.),wCounts-1.);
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
  vec3 t=(c+.5)/wCounts;
  t.z=(t.z+inside+k*2.)/6.;
  return textureLod(wProbes,t,0.);
}
vec3 wMean(vec3 c,float inside){return wFetch(c,inside,0.).rgb;}
vec3 wIrradiance(vec3 c,float inside,vec3 n){
  vec4 a=wFetch(c,inside,0.),b=wFetch(c,inside,1.),d=wFetch(c,inside,2.);
  vec3 x=vec3(a.w,b.xy),y=vec3(b.zw,d.x),z=d.yzw;
  return max(a.rgb+x*n.x+y*n.y+z*n.z,a.rgb*.15);
}`

export function createProbes(info: LightInfo, raw: ArrayBuffer, zones: Zone[]): Probes {
  const [nx, ny, nz] = info.counts
  const bytes = new Uint8Array(raw)
  const voxels = nx * ny * nz * 2
  if (bytes.length !== voxels * 12) throw Error('probes.bin has the wrong size')
  const lut = new Float32Array(256).map((_, i) => Math.pow(i / 255, info.power) * info.scale)
  const lin = new Float32Array(voxels * 12)
  const half = new Uint16Array(voxels * 12)
  const rel = (v: number): number => (v / 255) * 2 - 1
  for (let i = 0; i < voxels; i++) {
    const o = i * 4
    const p = o + voxels * 4
    const q = o + voxels * 8
    const r = lut[bytes[o]]
    const g = lut[bytes[o + 1]]
    const b = lut[bytes[o + 2]]
    const v = [
      r,
      g,
      b,
      rel(bytes[o + 3]) * r,
      rel(bytes[p]) * g,
      rel(bytes[p + 1]) * b,
      rel(bytes[p + 2]) * r,
      rel(bytes[p + 3]) * g,
      rel(bytes[q]) * b,
      rel(bytes[q + 1]) * r,
      rel(bytes[q + 2]) * g,
      rel(bytes[q + 3]) * b,
    ]
    lin.set(v, i * 12)
    for (let k = 0; k < 4; k++) {
      half[o + k] = DataUtils.toHalfFloat(v[k])
      half[p + k] = DataUtils.toHalfFloat(v[4 + k])
      half[q + k] = DataUtils.toHalfFloat(v[8 + k])
    }
  }
  const tex = new Data3DTexture(half, nx, ny, nz * 6)
  tex.format = RGBAFormat
  tex.type = HalfFloatType
  tex.minFilter = tex.magFilter = LinearFilter
  tex.needsUpdate = true

  const table = new Float32Array(4 * 4 * MAX_ZONES)
  const list = zones.slice(0, MAX_ZONES)
  const ranges = list.map((z, i) => {
    const lo = [0, 1, 2].map((k) => Math.ceil((z.box[k] - info.origin[k]) / info.spacing[k] + 1e-6))
    const hi = [0, 1, 2].map((k) => Math.floor((z.box[k + 3] - info.origin[k]) / info.spacing[k] - 1e-6))
    for (let k = 0; k < 3; k++)
      if (hi[k] < lo[k]) lo[k] = hi[k] = Math.round(((z.box[k] + z.box[k + 3]) / 2 - info.origin[k]) / info.spacing[k])
    table.set([...z.box.slice(0, 3), 0, ...z.box.slice(3), 0, ...lo, 0, ...hi, 0], i * 16)
    return { lo, hi }
  })
  const zt = new DataTexture(table, 4, MAX_ZONES, RGBAFormat, FloatType)
  zt.minFilter = zt.magFilter = NearestFilter
  zt.needsUpdate = true

  const zoneAt = (x: number, y: number, z: number): number =>
    list.findIndex(({ box: b }) => x > b[0] && x < b[3] && y >= b[1] - 0.05 && y < b[4] && z > b[2] && z < b[5])

  return {
    zoneAt,
    uniforms: {
      wProbes: { value: tex },
      wZones: { value: zt },
      wOrigin: { value: new Vector3(...info.origin) },
      wSpacing: { value: new Vector3(...info.spacing) },
      wCounts: { value: new Vector3(...info.counts) },
      wZoneCount: { value: list.length },
      wGain: { value: new Vector4(1, 1, info.open, 1) },
    },
    average(x, y, z, out) {
      const zone = zoneAt(x, y, z)
      const c = [x, y, z].map((v, k) => {
        const f = (v - info.origin[k]) / info.spacing[k]
        const lo = zone >= 0 ? ranges[zone].lo[k] : 0
        const hi = zone >= 0 ? ranges[zone].hi[k] : info.counts[k] - 1
        return Math.min(hi, Math.max(lo, f))
      })
      const i0 = c.map((v, k) => Math.min(info.counts[k] - 1, Math.floor(v)))
      const f = c.map((v, k) => v - i0[k])
      const acc = [0, 0, 0]
      for (let n = 0; n < 8; n++) {
        const d = [n & 1, (n >> 1) & 1, (n >> 2) & 1]
        const w = d.reduce((s, e, k) => s * (e ? f[k] : 1 - f[k]), 1)
        const [a, b, e] = d.map((o, k) => Math.min(info.counts[k] - 1, i0[k] + o))
        const at = ((e + (zone >= 0 ? nz : 0)) * ny + b) * nx + a
        for (let k = 0; k < 3; k++) acc[k] += lin[at * 12 + k] * w
      }
      return out.setRGB(acc[0], acc[1], acc[2])
    },
  }
}

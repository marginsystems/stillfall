import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three'
import type { IUniform, Material } from 'three'
import type { Placed, PropLibrary, Tier } from './format.ts'
import type { Loader } from './load.ts'
import { APPLY, FRAME, NORMAL_W, patch } from './shade.ts'
import { fileOf } from './slabs.ts'
import type { Slab, Slabs } from './slabs.ts'
import { FAR_LIGHT, PROBED, STATIC_FHEAD, STATIC_VERT, STATIC_VHEAD } from './surfaces.ts'

interface Part {
  pos: Float32Array
  nor: Float32Array
  uv: Float32Array
  idx: Uint32Array
  layer: number
}

const MUTED: Partial<Record<string, number>> = { table: 15, table2: 17, table3: 13, bench: 15, pot: 17 }

class Pile {
  nv = 0
  ni = 0
  items: { part: Part; m: Matrix4; p: Placed }[] = []
  add(part: Part, m: Matrix4, p: Placed): void {
    this.items.push({ part, m, p })
    this.nv += part.pos.length / 3
    this.ni += part.idx.length
  }
  build(): BufferGeometry {
    const pos = new Float32Array(this.nv * 3)
    const nor = new Int8Array(this.nv * 4)
    const uv = new Float32Array(this.nv * 2)
    const tint = new Uint8Array(this.nv * 4)
    const info = new Uint8Array(this.nv * 4)
    const idx = new Uint32Array(this.ni)
    let v = 0
    let t = 0
    for (const { part, m, p } of this.items) {
      const e = m.elements
      const k = 127 / p.scale
      const c = p.tint ?? [1, 1, 1]
      const n = part.pos.length / 3
      for (let i = 0; i < n; i++) {
        const x = part.pos[i * 3]
        const y = part.pos[i * 3 + 1]
        const z = part.pos[i * 3 + 2]
        const o = v + i
        pos[o * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]
        pos[o * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
        pos[o * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
        const a = part.nor[i * 3]
        const b = part.nor[i * 3 + 1]
        const d = part.nor[i * 3 + 2]
        nor[o * 4] = (e[0] * a + e[4] * b + e[8] * d) * k
        nor[o * 4 + 1] = (e[1] * a + e[5] * b + e[9] * d) * k
        nor[o * 4 + 2] = (e[2] * a + e[6] * b + e[10] * d) * k
        uv[o * 2] = part.uv[i * 2]
        uv[o * 2 + 1] = part.uv[i * 2 + 1]
        tint[o * 4] = Math.min(255, c[0] * 127.5)
        tint[o * 4 + 1] = Math.min(255, c[1] * 127.5)
        tint[o * 4 + 2] = Math.min(255, c[2] * 127.5)
        tint[o * 4 + 3] = Math.min(255, y * p.scale * 255)
        info[o * 4] = Math.max(0, part.layer)
        info[o * 4 + 1] = p.room + 1
        info[o * 4 + 2] = MUTED[p.prop] ?? 0
      }
      for (let i = 0; i < part.idx.length; i++) idx[t + i] = part.idx[i] + v
      v += n
      t += part.idx.length
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('normal', new BufferAttribute(nor, 4, true))
    g.setAttribute('uv', new BufferAttribute(uv, 2))
    g.setAttribute('aTint', new BufferAttribute(tint, 4, true))
    g.setAttribute('aInfo', new BufferAttribute(info, 4))
    g.setIndex(new BufferAttribute(idx, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

function decode(lib: PropLibrary, buf: ArrayBuffer): Map<string, Part[]> {
  const out = new Map<string, Part[]>()
  for (const [name, info] of Object.entries(lib.props)) {
    const [sx, sy, sz] = info.size
    out.set(
      name,
      info.parts.map((q) => {
        const p = new Uint16Array(buf, q.pos, q.vertices * 3)
        const n = new Int8Array(buf, q.nor, q.vertices * 3)
        const u = new Uint16Array(buf, q.uv, q.vertices * 2)
        const pos = new Float32Array(p.length)
        for (let i = 0; i < p.length; i += 3) {
          pos[i] = (p[i] / 65535 - 0.5) * sx
          pos[i + 1] = (p[i + 1] / 65535) * sy
          pos[i + 2] = (p[i + 2] / 65535 - 0.5) * sz
        }
        return {
          pos,
          nor: Float32Array.from(n, (v) => v / 127),
          uv: Float32Array.from(u, (v) => v / 65535),
          idx: Uint32Array.from(q.wide ? new Uint32Array(buf, q.idx, q.count) : new Uint16Array(buf, q.idx, q.count)),
          layer: q.glass ? -1 : q.layer + (q.tier === 'big' ? 0 : 128),
        }
      }),
    )
  }
  return out
}

export function pageSlab({ size: full, cols, pages }: Tier, kind: string, aniso: number): Slab {
  const size = kind === 'm' ? full / 2 : full
  let layers = 0
  const sheets = pages.map(({ name, count }) => ({
    path: `props/${fileOf(name, kind)}`,
    cuts: Array.from({ length: count }, (_, i) => ({
      x: (i % cols) * size,
      y: Math.floor(i / cols) * size,
      layer: layers++,
    })),
  }))
  return { size, layers, srgb: kind === 'c', aniso, sheets }
}

async function textures(slabs: Slabs, lib: PropLibrary, aniso: number): Promise<Record<string, IUniform>> {
  const all = (['big', 'small'] as const).flatMap((tier) => ['c', 'd', 'm'].map((kind) => ({ tier, kind })))
  const laid = await Promise.all(all.map(({ tier, kind }) => slabs.lay(pageSlab(lib.tiers[tier], kind, aniso))))
  return Object.fromEntries(all.map(({ tier, kind }, i) => [`p${tier}${kind}`, laid[i]]))
}

const HEAD = `${STATIC_FHEAD}${FRAME}
uniform highp sampler2DArray pbigc,pbigd,pbigm,psmallc,psmalld,psmallm;
vec4 pTex(int k,vec2 dx,vec2 dy){
  if(vInfo.x<127.5){vec3 c=vec3(vTex,vInfo.x);return k==0?textureGrad(pbigc,c,dx,dy):k==1?textureGrad(pbigd,c,dx,dy):textureGrad(pbigm,c,dx,dy);}
  vec3 c=vec3(vTex,vInfo.x-128.);return k==0?textureGrad(psmallc,c,dx,dy):k==1?textureGrad(psmalld,c,dx,dy):textureGrad(psmallm,c,dx,dy);
}`

const COLOR = `
vec2 pdx=dFdx(vTex),pdy=dFdy(vTex);
vec3 alb=pTex(0,pdx,pdy).rgb*vTint.rgb;
vec3 dat=pTex(1,pdx,pdy).rgb;
float met=pTex(2,pdx,pdy).r;
float contact=mix(mix(.55,.4,vInfo.y),1.,smoothstep(0.,mix(.35,.5,vInfo.y),vTint.a))*mix(1.,vNear,.7);
alb=mix(alb,vec3(1.16,.97,.8)*wLum(alb),vInfo.z);
diffuseColor.rgb=alb*(1.-.2*(1.-vInfo.y));`

const STAND_IN = 'clock'

interface PropSet {
  group: Group
  hazards: Map<number, Group>
  indoor: Map<number, Group>
}

type Arrange = (placed: Placed[], shared: Record<string, IUniform>) => PropSet

export async function loadProps(load: Loader, slabs: Slabs, lib: PropLibrary, aniso: number): Promise<Arrange> {
  const [buf, tex] = await Promise.all([load.packed('props.bin'), textures(slabs, lib, aniso)])
  const parts = decode(lib, buf)
  return (placed, shared) => arrange(lib, parts, tex, placed, shared)
}

function arrange(
  lib: PropLibrary,
  parts: Map<string, Part[]>,
  tex: Record<string, IUniform>,
  placed: Placed[],
  shared: Record<string, IUniform>,
): PropSet {
  const solid = new MeshStandardMaterial({ roughness: 1, side: DoubleSide })
  patch(solid, shared, {
    key: 'props',
    uniforms: tex,
    vhead: STATIC_VHEAD,
    vert: STATIC_VERT,
    fhead: HEAD,
    swap: [
      ['#include <map_fragment>', COLOR],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(dat.b*mix(.75,1.,vInfo.y),.1,1.);'],
      ['#include <metalnessmap_fragment>', 'float metalnessFactor=met;'],
      [
        '#include <normal_fragment_maps>',
        'vec3 tn=wUnpack(dat.rg);tn.y=-tn.y;normal=normalize(wFrame(-vViewPosition,normal,vTex)*tn);',
      ],
      [
        '#include <lights_fragment_maps>',
        `${NORMAL_W}\nvec3 baked=wIrradiance(vCell.xyz,vCell.w,wN)*contact;\n${APPLY('baked', 'vCell.w', 'wSwitch.y')}`,
      ],
    ],
  })
  const far = new MeshStandardMaterial({ roughness: 1, side: DoubleSide })
  patch(far, shared, {
    key: 'propsfar',
    uniforms: tex,
    vhead: STATIC_VHEAD,
    vert: STATIC_VERT,
    fhead: HEAD + FAR_LIGHT,
    swap: [
      ['#include <map_fragment>', COLOR],
      [
        '#include <opaque_fragment>',
        `${NORMAL_W}\noutgoingLight=wFar(wPos,wN,diffuseColor.rgb);\n#include <opaque_fragment>`,
      ],
    ],
  })
  const glass = new MeshStandardMaterial({
    color: 0x8a9a98,
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  })
  patch(glass, shared, {
    key: 'propglass',
    vhead: STATIC_VHEAD,
    vert: STATIC_VERT,
    fhead: STATIC_FHEAD,
    swap: [PROBED],
  })

  const piles = new Map<string, { pile: Pile; mat: Material; key: string }>()
  const q = new Quaternion()
  const e = new Euler()
  for (const p of placed) {
    if (p.prop === STAND_IN) continue
    const info = lib.props[p.prop]
    const list = parts.get(p.prop)
    if (!list) continue
    const local = p.hazard !== undefined
    e.set(p.tilt?.[0] ?? 0, local ? 0 : p.yaw, p.tilt?.[1] ?? 0, 'YXZ')
    const m = new Matrix4().compose(
      local ? new Vector3() : new Vector3(...p.at),
      q.setFromEuler(e),
      new Vector3().setScalar(p.scale),
    )
    const small = Math.max(...info.size) * p.scale < 0.5
    const where = local
      ? `h${p.hazard}`
      : p.group === -2
        ? `far${Math.floor(((Math.atan2(p.at[2], p.at[0]) + Math.PI) / (Math.PI * 2)) * 8) % 8}`
        : p.group >= 0
          ? `g${p.group}`
          : `o${(p.at[0] > 0 ? 1 : 0) + (p.at[2] > 0 ? 2 : 0)}`
    for (const part of list) {
      const kind = part.layer < 0 ? 'glass' : where.startsWith('far') ? 'far' : small ? 'small' : 'solid'
      const key = `${where}|${kind}`
      let entry = piles.get(key)
      if (!entry) {
        entry = { pile: new Pile(), mat: kind === 'glass' ? glass : kind === 'far' ? far : solid, key }
        piles.set(key, entry)
      }
      entry.pile.add(part, m, p)
    }
  }
  const group = new Group()
  const hazards = new Map<number, Group>()
  const indoor = new Map<number, Group>()
  const holder = (map: Map<number, Group>, i: number): Group => {
    let g = map.get(i)
    if (!g) {
      g = new Group()
      map.set(i, g)
      group.add(g)
    }
    return g
  }
  for (const { pile, mat, key } of piles.values()) {
    const [where, kind] = key.split('|')
    const mesh = new Mesh(pile.build(), mat)
    mesh.castShadow = kind === 'solid'
    mesh.receiveShadow = kind !== 'far'
    mesh.userData.detail = kind === 'small' || kind === 'glass'
    mesh.matrixAutoUpdate = false
    if (where[0] === 'h') holder(hazards, Number(where.slice(1))).add(mesh)
    else if (where[0] === 'g') holder(indoor, Number(where.slice(1))).add(mesh)
    else group.add(mesh)
  }
  for (const p of placed)
    if (p.hazard !== undefined) {
      const h = hazards.get(p.hazard)
      if (h) {
        h.position.set(...p.at)
        h.rotation.y = p.yaw
      }
    }
  return { group, hazards, indoor }
}

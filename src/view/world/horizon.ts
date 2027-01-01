import {
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three'
import type { IUniform } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { CORE, height, rough } from './land.ts'
import { patch } from './shade.ts'
import { FAR_LIGHT } from './surfaces.ts'

function terrainGeometry(inner: number): BufferGeometry {
  const rings = 170
  const sides = 400
  const pos: number[] = []
  const idx: number[] = []
  for (let r = 0; r <= rings; r++) {
    const t = r / rings
    const d = inner * 0.98 + Math.pow(t, 2.2) * 2300
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2
      const c = Math.cos(a)
      const n = Math.sin(a)
      const sq = 1 / Math.max(Math.abs(c), Math.abs(n))
      const k = sq + (1 - sq) * Math.min(1, t * 6)
      const x = c * d * k
      const z = n * d * k
      pos.push(x, r === 0 ? -0.05 : height(x, z), z)
      if (r < rings) {
        const i = r * sides + s
        const j = r * sides + ((s + 1) % sides)
        idx.push(i, j, i + sides, j, j + sides, i + sides)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function terrain(shared: Record<string, IUniform>, maps: Record<string, IUniform>, inner: number): Mesh {
  const m = new MeshStandardMaterial({ roughness: 1 })
  patch(m, shared, {
    key: 'terrain',
    uniforms: maps,
    fhead: `${FAR_LIGHT}\nuniform sampler2D g_rock_c,g_rock_d,g_steppe_c,g_steppe_d,g_dirt_c;`,
    swap: [
      [
        '#include <opaque_fragment>',
        `
      vec3 N=inverseTransformDirection(normalize(vNormal),viewMatrix);
      float dist=length(wPos-cameraPosition);
      vec3 w=pow(abs(N),vec3(4.));w/=dot(w,vec3(1.));
      vec3 p=wPos/38.;
      vec3 rock=texture2D(g_rock_c,p.zy).rgb*w.x+texture2D(g_rock_c,p.xz).rgb*w.y+texture2D(g_rock_c,p.xy).rgb*w.z;
      vec3 p2=wPos/9.;
      rock*=mix(vec3(1.),(texture2D(g_rock_c,p2.zy).rgb*w.x+texture2D(g_rock_c,p2.xz).rgb*w.y+texture2D(g_rock_c,p2.xy).rgb*w.z)*5.,.5*(1.-smoothstep(100.,500.,dist)));
      float strata=wNoise(vec2(wPos.y*.25+wNoise(wPos.xz*.01)*4.,wPos.x*.004));
      rock*=mix(vec3(.72,.66,.64),vec3(1.25,1.15,1.05),strata);
      vec3 soil=mix(texture2D(g_steppe_c,wPos.xz/25.).rgb,texture2D(g_steppe_c,wPos.zx/97.).rgb,.5);
      soil=mix(texture2D(g_dirt_c,wPos.xz/2.6).rgb*.8,soil,smoothstep(20.,120.,dist));
      soil*=mix(.75,1.2,wFbm(wPos.xz*.01));
      float steep=smoothstep(.82,.62,N.y+(wFbm(wPos.xz*.05)-.5)*.3);
      vec3 alb=mix(soil*.75,rock,steep);
      vec2 bump=(texture2D(g_rock_d,p.zy).rg*w.x+texture2D(g_rock_d,p.xy).rg*w.z+texture2D(g_rock_d,p.xz).rg*w.y)*2.-1.;
      vec3 bent=normalize(N+vec3(bump.x*w.z,bump.y*(w.x+w.z),bump.x*w.x)*steep*.9);
      outgoingLight=wFar(wPos,bent,alb);
      #include <opaque_fragment>`,
      ],
    ],
  })
  const mesh = new Mesh(terrainGeometry(inner), m)
  mesh.frustumCulled = false
  mesh.name = 'terrain'
  return mesh
}

function beam(): Mesh {
  const geo = new CylinderGeometry(1, 1, 1, 32, 1, true)
  geo.translate(0, 0.5, 0)
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    side: DoubleSide,
    uniforms: { time: { value: 0 }, tint: { value: new Color(0.4, 0.9, 1.0) } },
    vertexShader: `varying vec3 vP;varying vec3 vN;varying vec3 vW;
      void main(){vP=position;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float time;uniform vec3 tint;varying vec3 vP;varying vec3 vN;varying vec3 vW;
      float h(float x){return fract(sin(x*127.1)*43758.5);}
      float n(float x){float i=floor(x),f=fract(x);return mix(h(i),h(i+1.),f*f*(3.-2.*f));}
      void main(){
        vec3 V=normalize(cameraPosition-vW);
        float f=abs(dot(normalize(vN),V));
        float a=atan(vP.z,vP.x);
        float y=vP.y;
        float streak=n(a*9.+floor(y*3.))*0.5+n(a*23.-time*.05)*.5;
        float flow=.75+.25*n(y*40.-time*.15+a);
        float core=pow(f,5.)*3.2+pow(f,1.5)*1.1;float cover=pow(f,2.)*.8;
        float fade=smoothstep(0.,.04,y)*(1.-smoothstep(.35,1.,y));
        float k=(.75+.4*streak)*flow*fade;gl_FragColor=vec4(tint*core*k,clamp(cover*k,0.,.9));
      }`,
  })
  const mesh = new Mesh(geo, mat)
  mesh.scale.set(34, 1800, 34)
  mesh.position.set(CORE[0], 0, CORE[2])
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return mesh
}

function halo(): Mesh {
  const mesh = beam()
  mesh.scale.set(120, 1400, 120)
  const mat = mesh.material as ShaderMaterial
  mat.fragmentShader = mat.fragmentShader.replace(
    'float core=pow(f,5.)*3.2+pow(f,1.5)*1.1;float cover=pow(f,2.)*.8;',
    'float core=pow(f,3.)*.4;float cover=pow(f,3.)*.25;',
  )
  return mesh
}

function chunk(): BufferGeometry {
  const base = new IcosahedronGeometry(1, 3)
  base.deleteAttribute('normal')
  base.deleteAttribute('uv')
  const g = mergeVertices(base)
  const p = g.attributes.position
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = 0.6 + rough(v.x * 1.6 + 5, v.y * 1.6 + v.z * 1.3, 4) * 0.9
    const box = (c: number, m: number): number => Math.max(-m, Math.min(m, c * 1.25))
    v.set(box(v.x, 0.95) * k, box(v.y, 0.75) * (0.8 + k * 0.25), box(v.z, 0.9) * k)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  const flat = g.toNonIndexed()
  flat.computeVertexNormals()
  return flat
}

interface Drift {
  r: number
  a: number
  y: number
  s: Vector3
  spin: Vector3
  phase: number
}

interface Horizon {
  group: Group
  update(time: number): void
}

export function createHorizon(
  shared: Record<string, IUniform>,
  maps: Record<string, IUniform>,
  inner: number,
): Horizon {
  const group = new Group()
  const core = beam()
  const glow = halo()
  const mat = new MeshStandardMaterial({ roughness: 1 })
  patch(mat, shared, {
    key: 'debris',
    fhead: FAR_LIGHT,
    swap: [
      [
        '#include <opaque_fragment>',
        `vec3 N=inverseTransformDirection(normal,viewMatrix);outgoingLight=wFar(wPos,N,vec3(.24,.22,.21)*(.6+.8*wFbm(wPos.xy*.12+wPos.z*.07)));\n#include <opaque_fragment>`,
      ],
    ],
  })
  const count = 90
  const debris = new InstancedMesh(chunk(), mat, count)
  debris.frustumCulled = false
  let seed = 7
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  const drifts: Drift[] = Array.from({ length: count }, (_, i) => {
    const big = i < 14
    const s = big ? 14 + rnd() * 16 : 3 + rnd() * 8
    const y = 110 + Math.pow(rnd(), 1.3) * 380
    return {
      r: (big ? 120 : 80) + rnd() * (big ? 170 : 260) * (1 - y / 1000),
      a: rnd() * Math.PI * 2,
      y,
      s: new Vector3(s * (1 + rnd() * 0.6), s * (0.35 + rnd() * 0.4), s * (0.7 + rnd() * 0.5)),
      spin: new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.08),
      phase: rnd() * 6.28,
    }
  })
  const m = new Matrix4()
  const q = new Quaternion()
  const e = new Euler()
  const p = new Vector3()
  const update = (t: number): void => {
    drifts.forEach((d, i) => {
      const a = d.a + (t * 1.2) / d.r
      p.set(CORE[0] + Math.cos(a) * d.r, d.y + Math.sin(t * 0.15 + d.phase) * 4, CORE[2] + Math.sin(a) * d.r)
      q.setFromEuler(e.set(d.phase + d.spin.x * t, d.phase * 2 + d.spin.y * t, d.spin.z * t))
      debris.setMatrixAt(i, m.compose(p, q, d.s))
    })
    debris.instanceMatrix.needsUpdate = true
    for (const b of [core, glow]) (b.material as ShaderMaterial).uniforms.time.value = t
  }
  update(0)
  group.add(terrain(shared, maps, inner), debris, glow, core)
  return { group, update }
}

import {
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three'
import type { BufferGeometry, IUniform } from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { UNMIRRORED_LAYER } from '../assets.ts'
import { createHills } from './hills.ts'
import { builtMaterial, terrainMesh } from './hills-shade.ts'
import { CORE, rough } from './land.ts'
import { patch } from './shade.ts'
import { FAR_LIGHT } from './surfaces.ts'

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
        float streak=n(a*7.+time*.03)*.6+n(a*17.-time*.04)*.4;
        float flow=.92+.08*n(y*14.-time*.12);
        float core=pow(f,7.)*2.6+pow(f,2.2)*.85;float cover=pow(f,2.5)*.7;
        float fade=smoothstep(0.,.06,y)*(1.-smoothstep(.3,.95,y));
        float k=(.9+.16*streak)*flow*fade;gl_FragColor=vec4(tint*core*k,clamp(cover*k,0.,.85));
      }`,
  })
  const mesh = new Mesh(geo, mat)
  mesh.scale.set(28, 1800, 28)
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
    'float core=pow(f,7.)*2.6+pow(f,2.2)*.85;float cover=pow(f,2.5)*.7;',
    'float core=pow(f,3.5)*.26;float cover=pow(f,3.5)*.14;',
  )
  return mesh
}

function chunk(): BufferGeometry {
  const base = new IcosahedronGeometry(1, 1)
  base.deleteAttribute('normal')
  base.deleteAttribute('uv')
  const g = mergeVertices(base)
  const p = g.attributes.position
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = 0.85 + rough(v.x * 1.2 + 5, v.y * 1.2 + v.z, 2) * 0.35
    const box = (c: number, m: number): number => Math.max(-m, Math.min(m, c * 1.9))
    v.set(box(v.x, 0.9) * k, box(v.y, 0.6), box(v.z, 0.9) * k)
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
  tilt: number
  phase: number
}

interface Horizon {
  group: Group
  update(time: number): void
}

interface Band {
  r: number
  y: number
  thick: number
  tilt: number
  pieces: number
  size: number
}

const BANDS: Band[] = [
  { r: 160, y: 290, thick: 10, tilt: 0.16, pieces: 16, size: 15 },
  { r: 100, y: 395, thick: 7, tilt: 0.16, pieces: 12, size: 10 },
]

function crown(mat: MeshStandardMaterial): Group {
  const group = new Group()
  const light = new MeshBasicMaterial({ color: new Color(0.3, 0.85, 1).multiplyScalar(1.5) })
  const bodies: BufferGeometry[] = []
  const seams: BufferGeometry[] = []
  const arc = (Math.PI * 2) / 3
  for (const b of BANDS) {
    const place = new Matrix4()
      .makeRotationFromEuler(new Euler(b.tilt, 0.5, 0, 'YXZ'))
      .setPosition(CORE[0], b.y, CORE[2])
    for (let i = 0; i < 3; i++) {
      const body = new TorusGeometry(b.r, b.thick, 8, 32, arc * 0.9).rotateX(Math.PI / 2).scale(1, 0.8, 1)
      bodies.push(body.rotateY(i * arc).applyMatrix4(place))
      const seam = new TorusGeometry(b.r + b.thick * 0.92, b.thick * 0.22, 4, 32, arc * 0.84).rotateX(Math.PI / 2)
      seams.push(seam.rotateY(i * arc - arc * 0.03).applyMatrix4(place))
    }
  }
  group.add(new Mesh(mergeGeometries(bodies), mat), new Mesh(mergeGeometries(seams), light))
  return group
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
        `vec3 N=inverseTransformDirection(normal,viewMatrix);outgoingLight=wFar(wPos,N,vec3(.22,.21,.2)*(.88+.24*wNoise(wPos.xy*.03+wPos.z*.02)));\n#include <opaque_fragment>`,
      ],
    ],
  })
  let seed = 7
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  const drifts: Drift[] = []
  for (const b of BANDS)
    for (let i = 0; i < b.pieces; i++) {
      const cluster = Math.floor(i / 4)
      const lead = i % 4 === 0
      const s = b.size * (lead ? 1.6 : 0.6 + rnd() * 0.5)
      drifts.push({
        r: b.r + 30 + rnd() * 45,
        a: (cluster / (b.pieces / 4)) * Math.PI * 2 + b.y * 0.01 + (i % 4) * 0.2 + rnd() * 0.06,
        y: b.y + (i % 4) * 9 + (rnd() - 0.5) * 24,
        s: new Vector3(s * 0.9, s * 0.5, s * (1.4 + rnd() * 0.5)),
        tilt: (rnd() - 0.5) * 0.8,
        phase: rnd() * 6.28,
      })
    }
  const debris = new InstancedMesh(chunk(), mat, drifts.length)
  const m = new Matrix4()
  const q = new Quaternion()
  const e = new Euler()
  const p = new Vector3()
  const hills = createHills(
    shared,
    { ground: (f) => terrainMesh(shared, maps, f), built: builtMaterial(shared, maps) },
    inner,
  )
  const update = (t: number): void => {
    hills.update(t)
    drifts.forEach((d, i) => {
      const a = d.a + (t * 1.2) / d.r
      p.set(CORE[0] + Math.cos(a) * d.r, d.y + Math.sin(t * 0.15 + d.phase) * 2.5, CORE[2] + Math.sin(a) * d.r)
      q.setFromEuler(e.set(d.tilt + Math.sin(t * 0.05 + d.phase) * 0.08, -a, d.tilt * 0.6, 'YXZ'))
      debris.setMatrixAt(i, m.compose(p, q, d.s))
    })
    debris.instanceMatrix.needsUpdate = true
    for (const b of [core, glow]) (b.material as ShaderMaterial).uniforms.time.value = t
  }
  update(0)
  const aloft = crown(mat)
  aloft.add(debris)
  aloft.traverse((o) => {
    o.layers.set(UNMIRRORED_LAYER)
    o.frustumCulled = false
  })
  aloft.name = 'aloft'
  group.add(hills.group, aloft, glow, core)
  return { group, update }
}

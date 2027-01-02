import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'
import type { Object3D } from 'three'
import type { WorldView } from '../contract.ts'
import type { Animator } from './animator.ts'
import { clamp, hash, smooth } from './ease.ts'
import { B } from './skeleton.ts'
import { NOISE } from './surface.ts'
import { NOZZLE } from './warden.ts'

interface Puff {
  at: Vector3
  speed: Vector3
  age: number
  life: number
  seed: number
  size: number
  thick: number
}

interface Valve {
  puffs: Puff[]
  clock: number
  due: number
  count: number
  dead: number
  tone: Color
}

interface Steam {
  add(a: Animator, dt: number): void
  clear(): void
  end(): void
}

const ROOM = 128
const PER_VALVE = 44
const WAY = new Vector3(0, 0.65, -0.76).normalize()
const at = new Vector3()
const way = new Vector3()

const VERTEX = `
attribute vec4 aSpot,aTone;
attribute vec2 aSeed;
varying vec2 vAt,vSeed;
varying vec4 vTone;
void main(){
  vAt=position.xy*2.;vSeed=aSeed;vTone=aTone;
  vec4 c=viewMatrix*vec4(aSpot.xyz,1.);
  float a=aSeed.x*6.28+aSeed.y*(aSeed.x-.5)*1.6,s=sin(a),k=cos(a);
  c.xy+=mat2(k,s,-s,k)*position.xy*aSpot.w;
  gl_Position=projectionMatrix*c;
}`

const FRAGMENT = `
varying vec2 vAt,vSeed;
varying vec4 vTone;
${NOISE}
void main(){
  float r=length(vAt);
  vec3 q=vec3(vAt*1.5+vSeed.x*31.,vSeed.y*.7);
  float n=sNoise(q)*.55+sNoise(q*2.3)*.3+sNoise(q*5.1)*.15;
  float d=(1.-smoothstep(.1,1.,r+(n-.5)*.95))*(1.-smoothstep(.85,1.,r));
  gl_FragColor=vec4(vTone.rgb*(.75+.5*n),vTone.a*d);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function createSteam(layer: Object3D, world: WorldView): Steam {
  const g = new InstancedBufferGeometry()
  const quad = new PlaneGeometry(1, 1)
  g.setAttribute('position', quad.getAttribute('position'))
  g.setIndex(quad.getIndex())
  const own = (size: number): InstancedBufferAttribute => {
    const b = new InstancedBufferAttribute(new Float32Array(ROOM * size), size)
    b.setUsage(DynamicDrawUsage)
    return b
  }
  const spot = own(4)
  const tone = own(4)
  const seed = own(2)
  g.setAttribute('aSpot', spot)
  g.setAttribute('aTone', tone)
  g.setAttribute('aSeed', seed)
  g.instanceCount = 0
  const mesh = new Mesh(
    g,
    new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false }),
  )
  mesh.name = 'steam'
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.visible = false
  layer.add(mesh)
  const valves = new Map<number, Valve>()
  let used = 0

  function blow(v: Valve, a: Animator): number {
    if (a.death) return v.dead < 1.6 ? 46 * (1 - smooth(0.5, 1.6, v.dead)) : 0
    const beat = (v.clock + hash(a.id) * 3) % 3.1
    const hiss = smooth(0, 0.08, beat) * (1 - smooth(0.55, 0.9, beat))
    return 24 + 20 * hiss
  }

  function emit(v: Valve, a: Animator, rate: number, ahead: number): void {
    const { rig } = a
    at.copy(NOZZLE).sub(rig.rest[B.chest]).applyQuaternion(rig.wq[B.chest]).add(rig.wp[B.chest]).applyMatrix4(a.world)
    way.copy(WAY).applyQuaternion(rig.wq[B.chest]).transformDirection(a.world)
    const k = v.count++
    const [x, y, z] = [1, 2, 3].map((n) => hash(a.id * 31 + k * 7 + n) - 0.5)
    const force = 0.45 + rate * 0.035
    const speed = way.clone().multiplyScalar(force)
    speed.x += x * 0.5
    speed.y += y * 0.35
    speed.z += z * 0.5
    v.puffs.push({
      at: at.clone().addScaledVector(speed, ahead),
      speed,
      age: ahead,
      life: 0.95 + 0.7 * (x + 0.5),
      seed: z + 0.5,
      size: 0.75 + 0.5 * (y + 0.5),
      thick: clamp(0.07 + rate * 0.0036, 0, 0.24),
    })
    if (v.puffs.length > PER_VALVE) v.puffs.shift()
  }

  return {
    add(a, dt) {
      let v = valves.get(a.id)
      if (!v) {
        v = { puffs: [], clock: 0, due: 0, count: 0, dead: 0, tone: new Color() }
        valves.set(a.id, v)
      }
      v.clock += dt
      v.dead = a.death ? v.dead + dt : 0
      const rate = blow(v, a)
      v.due += rate * dt
      while (v.due >= 1) {
        v.due -= 1
        emit(v, a, rate, rate > 0 ? v.due / rate : 0)
      }
      world.ambient(v.puffs[0]?.at ?? a.at, v.tone)
      const drag = Math.exp(-2.6 * dt)
      v.puffs = v.puffs.filter((p) => p.age < p.life)
      for (const p of v.puffs) {
        p.age += dt
        p.at.addScaledVector(p.speed, dt)
        p.speed.multiplyScalar(drag)
        p.speed.y += 0.5 * dt
        p.speed.x += 0.35 * dt
        if (used >= ROOM) break
        const t = clamp(p.age / p.life, 0, 1)
        spot.setXYZW(used, p.at.x, p.at.y, p.at.z, p.size * (0.09 + 0.62 * t ** 0.7))
        const thick = p.thick * smooth(0, 0.06, t) * (1 - t) ** 1.4
        tone.setXYZW(used, 0.05 + v.tone.r * 0.9, 0.05 + v.tone.g * 0.9, 0.055 + v.tone.b * 0.9, thick)
        seed.setXY(used, p.seed, p.age)
        used++
      }
    },
    clear() {
      valves.clear()
      used = 0
      g.instanceCount = 0
      mesh.visible = false
    },
    end() {
      g.instanceCount = used
      mesh.visible = used > 0
      if (used) for (const b of [spot, tone, seed]) b.needsUpdate = true
      used = 0
    },
  }
}

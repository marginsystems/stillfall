import { AdditiveBlending, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import type { IUniform, Matrix4, Object3D } from 'three'
import { Spring, clamp, ease } from './spring.ts'

const TICK = 0.5
const STEP = (Math.PI * 2) / 120
const BEAT = Math.PI * 2 * 1.25
const SWING = 2.5
const OVERRUN = 5.2
const RECOIL = -2.4
const AWAY = 99
const ABOVE = 0.03

interface Movement {
  charge: IUniform<number>
  glow: IUniform<number>
  at: IUniform<Vector3>
  second: number
  balance: number
  step(charge: number, slow: number, dt: number): void
}

export interface Watch {
  place(view: Matrix4, worn: boolean): void
}

function createMovement(): Movement {
  const hand = new Spring(9, 0.34),
    brake = new Spring(2.1, 0.24),
    light = new Spring(2.6, 0.55),
    level = new Spring(3.2, 0.85)
  level.rest(1)
  let seconds = 9,
    phase = 0,
    swing = 1,
    held = false
  hand.rest((seconds / TICK) * STEP)
  const self: Movement = {
    charge: { value: 1 },
    glow: { value: 0 },
    at: { value: new Vector3(0, 0, AWAY) },
    second: hand.x,
    balance: 0,
    step(charge, slow, dt) {
      const stop = held ? slow > 0.25 : slow > 0.5
      if (stop !== held) {
        held = stop
        brake.v += stop ? OVERRUN : RECOIL
      }
      const going = 1 - clamp(slow, 0, 1)
      seconds += dt * going
      phase += dt * BEAT * (0.3 + 0.7 * going)
      swing = ease(swing, going, going > swing ? 2.2 : 4.5, dt)
      self.second = hand.step(dt, Math.floor(seconds / TICK) * STEP) + brake.step(dt)
      self.balance = Math.sin(phase) * SWING * swing
      self.glow.value = Math.max(0, light.step(dt, 1 - going))
      self.charge.value = clamp(level.step(dt, clamp(charge, 0, 1)), 0, 1)
    },
  }
  return self
}

export const MOVEMENT = createMovement()

const MARKS = `
{
	float turn = vUv.x * 2.0 * 48.0 + 0.5;
	float id = mod(floor(turn), 48.0);
	float off = abs(fract(turn) - 0.5);
	float soft = clamp(fwidth(vUv.x) * 48.0, 0.01, 0.3);
	float hour = 1.0 - step(0.5, mod(id, 4.0));
	float wide = mix(0.19, 0.27, hour);
	float fine = fwidth(vUv.y) * 0.7 + 0.01;
	float rows = smoothstep(mix(0.44, 0.27, hour) - fine, mix(0.44, 0.27, hour) + fine, vUv.y) * (1. - smoothstep(0.95 - fine, 0.95 + fine, vUv.y));
	float mark = (1. - smoothstep(wide - soft, wide + soft, off)) * rows;
	float ring = smoothstep(0.02 - fine, 0.02 + fine, vUv.y) * (1. - smoothstep(0.15 - fine, 0.15 + fine, vUv.y));
	float lit = clamp(chronoCharge * 48.0 - id, 0.0, 1.0);
	float cold = min(chronoGlow, 1.0);
	vec3 lume = vec3(0.80, 0.84, 0.70);
	vec3 ice = vec3(0.16, 0.74, 1.0);
	diffuseColor.rgb = mix(diffuseColor.rgb, lume * mix(0.07, 0.95, lit), mark * (1.0 - cold * 0.7));
	diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.30, 0.14), ring * (1.0 - cold));
	totalEmissiveRadiance += mark * lit * (lume * 0.09 * (1.0 - cold) + ice * chronoGlow * 3.4);
	totalEmissiveRadiance += ice * chronoGlow * (mark * (1.0 - lit) * 0.07 + ring * 1.5);
}
`

function lightMarks(m: MeshStandardMaterial): void {
  Object.assign(m, { defines: { STANDARD: '', USE_UV: '' } })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.chronoCharge = MOVEMENT.charge
    shader.uniforms.chronoGlow = MOVEMENT.glow
    shader.fragmentShader = `uniform float chronoCharge;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      MARKS,
    )
  }
  m.customProgramCacheKey = () => 'chrono marks'
}

const surface = (o: Object3D | undefined): MeshStandardMaterial | undefined =>
  o instanceof Mesh && o.material instanceof MeshStandardMaterial ? o.material : undefined

export function wearWatch(arms: Object3D): Watch {
  const find = (part: string): Object3D | undefined => arms.getObjectByName(`chrono${part}`)
  const body = find(''),
    face = find('_face'),
    second = find('_second'),
    balance = find('_balance')
  const marks = surface(find('_marks')),
    glass = surface(find('_glass'))
  if (marks) lightMarks(marks)
  if (glass) {
    glass.transparent = true
    glass.depthWrite = false
    glass.blending = AdditiveBlending
  }
  return {
    place(view, worn) {
      if (!body || !face || !second || !balance) return
      body.visible = worn
      if (!worn) {
        MOVEMENT.at.value.set(0, 0, AWAY)
        return
      }
      second.rotation.z = -MOVEMENT.second
      balance.rotation.z = MOVEMENT.balance
      second.updateMatrixWorld()
      balance.updateMatrixWorld()
      MOVEMENT.at.value.set(0, 0, ABOVE).applyMatrix4(face.matrixWorld).applyMatrix4(view)
    },
  }
}

import {
  CubeCamera,
  HalfFloatType,
  Light,
  LinearFilter,
  LinearMipmapLinearFilter,
  WebGLCubeRenderTarget,
  WebGLRenderTarget,
} from 'three'
import type { Camera, Group, IUniform, Scene, Texture, WebGLRenderer } from 'three'
import type { Level } from '../../sim/level.ts'
import { makePass, makeScreen, mapSlot } from '../render/pass.ts'
import type { Screen } from '../render/pass.ts'
import type { Uniforms } from './pool.ts'

const SIZE = 256
const PATIENCE = 3
const EYES = 2.1

export const TOWN = `
uniform samplerCube tTown;
uniform float uTown;
vec3 town(vec3 R, float rough, vec3 amb) {
  vec3 dx = dFdx(R), dy = dFdy(R);
  float lod = max(.5 * log2(max(dot(dx, dx), dot(dy, dy)) * ${((SIZE / 2) ** 2).toFixed(1)} + 1e-6), rough * 7. - .6);
  vec3 seen = min(textureLod(tTown, R, lod).rgb, vec3(12. * uGain));
  vec3 plain = mix(uEarth * .45, mix(vec3(luma(uSky)) * 1.5, uSky * .7, sat(R.y)), smoothstep(-.04 - rough * .4, .04 + rough * .4, R.y));
  vec3 open = mix(plain, seen, uTown);
  float indoor = sat(luma(amb) / max(luma(uSky), .05) * 1.6);
  float az = atan(R.z, R.x);
  vec3 room = amb * mix(.25, 1.8, smoothstep(-.3, .6, R.y)) * (.4 + 1.2 * smoothstep(.4, .7, textureLod(tNoise, vec2(az * .5, R.y * .5), 1.).b));
  return mix(room, open, .25 + .75 * indoor);
}
vec3 sunSpark(vec3 n, vec3 eye, float ndv, float rough) {
  vec3 H = safeNorm(uToSun + eye);
  float a2 = rough * rough * rough * rough + .0004;
  float nh = max(dot(n, H), 0.);
  float D = a2 / (3.1416 * sq(nh * nh * (a2 - 1.) + 1.));
  return uSun * 3.1416 * min(D * .25 / max(ndv, .2), 70.) * max(dot(n, uToSun), 0.);
}
vec3 lampSpark(vec3 at, vec3 n, vec3 eye, float tight) {
  vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec3 l = uFlashAt[i].xyz - at;
    float d2 = dot(l, l);
    vec3 L = l / sqrt(d2 + 1e-4);
    c += tame(uFlashCol[i] / (d2 + .2), 2., 6.) * (pow(max(dot(n, safeNorm(L + eye)), 0.), tight) * 4. + max(dot(n, L), 0.) * .3);
  }
  return c;
}
`

const COPY = `
uniform sampler2D source;
void main() { gl_FragColor = texelFetch(source, ivec2(gl_FragCoord.xy), 0); }`

export class Town {
  readonly uniforms: { tTown: IUniform<Texture>; uTown: IUniform<number> }
  private readonly target: WebGLCubeRenderTarget
  private readonly shot = new WebGLRenderTarget(SIZE, SIZE, { type: HalfFloatType, samples: 4 })
  private readonly copy = makePass(COPY, { source: mapSlot(this.shot.texture) })
  private screen: Screen | null = null
  private readonly rig: CubeCamera
  private wait = PATIENCE
  private face = 0

  constructor(level: Level) {
    this.target = new WebGLCubeRenderTarget(SIZE, {
      type: HalfFloatType,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
    })
    this.rig = new CubeCamera(0.1, 900, this.target)
    this.uniforms = { tTown: { value: this.target.texture }, uTown: { value: 0 } }
    this.move(level)
  }

  move(level: Level): void {
    const [x, y, z] = level.opening.at
    this.rig.position.set(x, y + EYES, z)
    this.target.texture.generateMipmaps = false
    this.uniforms.uTown.value = 0
    this.wait = PATIENCE
    this.face = 0
  }

  with(u: Uniforms): Uniforms {
    return { ...u, ...this.uniforms }
  }

  look(renderer: WebGLRenderer, scene: Scene, effects: Group): void {
    if (this.face > 5 || this.wait-- > 0) return
    if (this.face === 0) {
      this.rig.coordinateSystem = renderer.coordinateSystem
      this.rig.updateCoordinateSystem()
      this.rig.updateMatrixWorld()
    }
    const before = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.autoUpdate
    const hidden = effects.children.filter((o) => o.visible && !(o instanceof Light))
    for (const o of hidden) o.visible = false
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(this.shot)
    if (!renderer.autoClear) renderer.clear()
    renderer.render(scene, this.rig.children[this.face] as Camera)
    this.target.texture.generateMipmaps = this.face === 5
    this.screen ??= makeScreen(renderer)
    this.screen.draw(this.copy, this.target, this.face)
    renderer.setRenderTarget(before)
    renderer.shadowMap.autoUpdate = shadows
    for (const o of hidden) o.visible = true
    if (this.face++ < 5) return
    this.uniforms.uTown.value = 1
    this.shot.dispose()
  }
}

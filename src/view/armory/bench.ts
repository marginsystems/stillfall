import {
  AmbientLight,
  Color,
  DirectionalLight,
  HalfFloatType,
  LinearMipmapLinearFilter,
  Mesh,
  PerspectiveCamera,
  Scene,
  SpotLight,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three'
import type { MeshStandardMaterial, WebGLRenderer } from 'three'
import { createLook } from '../arms/look.ts'
import { asset } from '../assets.ts'
import { makePass, makeScreen, mapSlot, slot } from '../render/pass.ts'
import { samplesOf } from '../render/samples.ts'
import type { Turn } from './turn.ts'

export interface Margins {
  left: number
  right: number
  top: number
  bottom: number
}

interface Bench {
  readonly scene: Scene
  dress(material: MeshStandardMaterial, grain: number, gloss: number): void
  ready(): Promise<void>
  aim(turn: Turn, room: Margins): number
  draw(): void
}

const FOV = 24

const FINISH = `
uniform sampler2D gunMap, backMap;
uniform vec4 cover;
uniform vec2 back;
uniform vec3 sides;
vec3 film(vec3 x) {
  x *= 0.82;
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec2 at = (vUv - 0.5) * cover.xy * back.x + 0.5 + cover.zw;
  vec3 room = textureLod(backMap, at, back.y).rgb;
  float edge = 1.0 - smoothstep(0.25, 1.25, length((vUv - vec2(0.5, 0.52)) * vec2(1.5, 1.2)));
  room = mix(vec3(luma(room)), room, 0.72) * mix(0.1, 0.62, edge);
  vec4 gun = texture2D(gunMap, vUv);
  float shade = smoothstep(sides.x * 0.5, sides.x * 1.12, vUv.x) * smoothstep(sides.y * 0.5, sides.y * 1.12, 1.0 - vUv.x)
    * smoothstep(sides.z, sides.z * 2.2, vUv.y);
  gun *= mix(0.05, 1.0, shade);
  vec3 lit = gun.a > 0.001 ? film(sane(gun.rgb / gun.a, 400.0)) : vec3(0.0);
  vec3 c = toScreen(lit * min(gun.a, 1.0) + room * (1.0 - min(gun.a, 1.0)));
  c += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`

export async function createBench(renderer: WebGLRenderer, picture: string): Promise<Bench> {
  const backdrop = await new TextureLoader().loadAsync(asset(picture))
  backdrop.colorSpace = SRGBColorSpace
  backdrop.generateMipmaps = true
  backdrop.minFilter = LinearMipmapLinearFilter
  const shape = backdrop.image as HTMLImageElement
  const wide = shape.width / shape.height

  const scene = new Scene()
  const camera = new PerspectiveCamera(FOV, 16 / 9, 0.05, 12)

  const lamp = new SpotLight(0xffc793, 62, 0, 0.5, 0.6)
  lamp.position.set(-1.5, 2, 1.7)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(2048, 2048)
  lamp.shadow.camera.near = 1.6
  lamp.shadow.camera.far = 4.6
  lamp.shadow.bias = -0.0004
  lamp.shadow.normalBias = 0.004
  lamp.shadow.radius = 3
  const pane = new DirectionalLight(0xb4c8e8, 2.6)
  pane.position.set(2.4, 1.1, -1.6)
  const low = new DirectionalLight(0xffb070, 0.45)
  low.position.set(0.4, -1.5, 1.4)
  scene.add(lamp, lamp.target, pane, low, new AmbientLight(0xffe6cc, 0.25))

  const look = createLook(slot(new Float32Array(0)))
  look.ambient.setRGB(0.42, 0.385, 0.34)
  look.shelter.value = 1
  look.wet.value = 0
  look.sky(new Vector3(-0.5, 0.7, 0.5), new Color(1, 0.8, 0.55), new Color(0.3, 0.35, 0.4), new Color(0.2, 0.14, 0.09))

  const holder = new Mesh()
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: samplesOf(renderer) })
  const screen = makeScreen(renderer)
  const uniforms = {
    gunMap: mapSlot(target.texture),
    backMap: mapSlot(backdrop),
    cover: slot(new Vector4(1, 1, 0, 0)),
    back: slot(new Vector2(1, 0)),
    sides: slot(new Vector3(0.1, 0.1, 0.1)),
  }
  const finish = makePass(FINISH, uniforms)
  const size = new Vector2()
  const clear = new Color()

  const borrowed = (work: () => void): void => {
    const { autoClear, shadowMap } = renderer
    const { autoUpdate, needsUpdate } = shadowMap
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(clear)
    renderer.autoClear = true
    shadowMap.autoUpdate = true
    renderer.setClearColor(0x000000, 0)
    try {
      work()
    } finally {
      renderer.setRenderTarget(null)
      renderer.setClearColor(clear, alpha)
      renderer.autoClear = autoClear
      shadowMap.autoUpdate = autoUpdate
      shadowMap.needsUpdate = needsUpdate
    }
  }

  return {
    scene,
    dress(material, grain, gloss) {
      holder.material = material
      look.dress(holder, { scale: grain, detail: 1, gloss, contact: false })
    },
    async ready() {
      const last = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      const waits = renderer.compileAsync(scene, camera)
      renderer.setRenderTarget(last)
      await waits
    },
    aim(turn, room) {
      renderer.getDrawingBufferSize(size)
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y)
      const aspect = size.x / size.y
      const share = Math.max(0.2, 1 - room.left - room.right)
      const tall = Math.max(0.3, 1 - room.top - room.bottom)
      const half = Math.tan((FOV * Math.PI) / 360)
      const near = (turn.wide * turn.close) / share / (2 * half * aspect)
      const reach = Math.max(near, (turn.wide * turn.close * 0.46) / tall / (2 * half))
      camera.aspect = aspect
      camera.position.set(0, 0, reach + 0.12)
      camera.setViewOffset(
        size.x,
        size.y,
        (size.x * (room.right - room.left)) / 2,
        (size.y * (room.bottom - room.top)) / 2,
        size.x,
        size.y,
      )
      const nearby = Math.min(1, Math.max(0, 1.15 - turn.wide * turn.close))
      const cover = aspect > wide ? [1, wide / aspect] : [aspect / wide, 1]
      uniforms.cover.value.set(cover[0], cover[1], Math.sin(turn.yaw) * 0.006, turn.pitch * 0.012)
      uniforms.sides.value.set(Math.max(0.001, room.left), Math.max(0.001, room.right), Math.min(0.15, room.bottom))
      uniforms.back.value.set(0.97 - nearby * 0.07, nearby * 2.2)
      return camera.position.z * half * aspect * 2.3
    },
    draw() {
      borrowed(() => {
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        screen.draw(finish, null)
      })
    },
  }
}

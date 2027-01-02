import { Color, DirectionalLight, EquirectangularReflectionMapping, PMREMGenerator, Vector3 } from 'three'
import type { DataTexture, IUniform, Scene, Texture, WebGLRenderer } from 'three'
import type { SkyInfo } from './format.ts'
import { skyDome } from './storm-sky.ts'
import { stormUniforms } from './storm.ts'
import { sunMap } from './sun-map.ts'

const SHADOW_SPAN = 40
const SHADOW_SIZE = 4096

interface Sky {
  sun: DirectionalLight
  toSun: Vector3
  shaded(): boolean
  follow(eye: Vector3, ahead: Vector3): void
}

export function createSky(
  renderer: WebGLRenderer,
  scene: Scene,
  info: SkyInfo,
  photo: Texture,
  env: DataTexture,
  shared: Record<string, IUniform>,
): Sky {
  Object.assign(shared, stormUniforms())
  scene.background = null
  scene.add(skyDome(photo, shared))
  env.mapping = EquirectangularReflectionMapping
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromEquirectangular(env).texture
  pmrem.dispose()
  env.dispose()

  const toSun = new Vector3(...info.sun).normalize()
  const sun = new DirectionalLight(new Color(...info.sunColor), info.sunEnergy)
  sun.name = 'sun'
  sun.castShadow = true
  sun.layers.enableAll()
  sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE)
  const { map, depth } = sunMap(SHADOW_SIZE)
  sun.shadow.map = map
  shared.wSunMap = { value: depth }
  const cam = sun.shadow.camera
  cam.left = cam.bottom = -SHADOW_SPAN
  cam.right = cam.top = SHADOW_SPAN
  cam.near = 20
  cam.far = 300
  cam.updateProjectionMatrix()
  sun.shadow.bias = -0.00012
  sun.shadow.normalBias = 0.025
  sun.shadow.radius = 1.5
  scene.add(sun, sun.target)

  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), toSun).normalize()
  const up = new Vector3().crossVectors(toSun, right)
  const texel = (2 * SHADOW_SPAN) / SHADOW_SIZE
  const c = new Vector3()
  const follow = (eye: Vector3, ahead: Vector3): void => {
    c.set(ahead.x, 0, ahead.z)
    if (c.lengthSq() > 1e-6) c.normalize().multiplyScalar(SHADOW_SPAN * 0.6)
    c.add(eye)
    const a = Math.round(c.dot(right) / texel) * texel
    const b = Math.round(c.dot(up) / texel) * texel
    const d = Math.round(c.dot(toSun) / 4) * 4
    c.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(toSun, d)
    sun.target.position.copy(c)
    sun.position.copy(c).addScaledVector(toSun, 160)
    sun.target.updateMatrixWorld()
    sun.updateMatrixWorld()
  }
  follow(new Vector3(), new Vector3(0, 0, -1))
  return { sun, toSun, follow, shaded: () => renderer.properties.has(map) }
}

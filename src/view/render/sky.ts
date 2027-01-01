import {
  BackSide,
  CubeCamera,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  RGBAFormat,
  RepeatWrapping,
  Scene,
  UnsignedByteType,
  WebGLCubeRenderTarget,
} from 'three'
import type { BufferGeometry, Material, Object3D, Texture, Vector3 } from 'three'
import { makePass, makeTarget, mapSlot, slot } from './pass.ts'
import type { Screen } from './pass.ts'
import { luminance } from './tune.ts'
import type { Rgb } from './tune.ts'

const WIDE = 32
const TALL = 4
const PROBE_LAYER = 30

const GATHER = `
uniform samplerCube cubeMap;
uniform float ceiling;
vec3 around(float az, float el) {
  float c = cos(el);
  return vec3(cos(az) * c, sin(el), sin(az) * c);
}
void main() {
  float az = (vUv.x - 0.5) * 6.2831853;
  float el = mix(0.03, 0.6, vUv.y);
  vec3 sum = vec3(0.0);
  float all = 0.0;
  for (int i = -3; i <= 3; i++)
    for (int j = -2; j <= 2; j++) {
      vec3 c = sane(textureLod(cubeMap, around(az + float(i) * 0.09, max(0.015, el + float(j) * 0.05)), 0.0).rgb, 60000.0);
      float l = luma(c);
      float w = 1.0 / (1.0 + l / ceiling);
      sum += c * w;
      all += w;
    }
  vec3 c = sum / all;
  gl_FragColor = vec4(c, 1.0);
}`

const ENCODE = `
uniform sampler2D source;
void main() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++)
    for (int j = 0; j < 4; j++) sum += log2(max(textureLod(source, vec2((float(i) + 0.5) / 16.0, (float(j) + 0.5) / 4.0), 0.0).rgb, vec3(1e-5)));
  gl_FragColor = vec4(clamp((sum / 64.0 + 16.0) / 32.0, 0.0, 1.0), 1.0);
}`

interface SkyProbe {
  table: Texture
  mean: Rgb
  level: number
  found: boolean
  capture(scene: Scene, ceiling: number, at: Vector3): void
  stale(scene: Scene): boolean
}

function isDome(o: Object3D): boolean {
  if (!(o instanceof Mesh) || !o.visible) return false
  const mesh = o as Mesh<BufferGeometry, Material | Material[]>
  const m = mesh.material
  if (Array.isArray(m) || m.transparent) return false
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
  const r = (mesh.geometry.boundingSphere?.radius ?? 0) * mesh.matrixWorld.getMaxScaleOnAxis()
  const named = /sky|dome|cloud/i.test(mesh.name) || /sky|dome/i.test(m.name)
  if (m.side !== BackSide && !named) return false
  return r > 400 || (!m.depthWrite && (named || mesh.renderOrder < 0))
}

export function makeSkyProbe(screen: Screen): SkyProbe {
  const { renderer } = screen
  const blank = new DataTexture(new Uint16Array([0, 0, 0, DataUtils.toHalfFloat(1)]), 1, 1, RGBAFormat, HalfFloatType)
  blank.needsUpdate = true
  const table = makeTarget({ width: WIDE, height: TALL })
  table.texture.wrapS = RepeatWrapping
  const code = makeTarget({ width: 1, height: 1, type: UnsignedByteType, crisp: true })
  const cubeMap = mapSlot()
  const ceiling = slot(4)
  const gather = makePass(GATHER, { cubeMap, ceiling })
  const encode = makePass(ENCODE, { source: mapSlot(table.texture) })
  let seen: Scene['background'] = null
  let seenLevel = -1
  let seenTurn = 0

  const probe: SkyProbe = {
    table: blank,
    mean: [0, 0, 0],
    level: 0,
    found: false,
    stale: (scene) =>
      scene.background !== seen || scene.backgroundIntensity !== seenLevel || scene.backgroundRotation.y !== seenTurn,
    capture(scene, top, at) {
      seen = scene.background
      seenLevel = scene.backgroundIntensity
      seenTurn = scene.backgroundRotation.y
      probe.found = false
      probe.table = blank
      probe.level = 0
      const domes: Object3D[] = []
      const textured = scene.background !== null && 'isTexture' in scene.background
      if (!textured) {
        scene.updateMatrixWorld()
        scene.traverseVisible((o) => {
          if (isDome(o)) domes.push(o)
        })
      }
      if (!domes.length && scene.background === null) return
      const cube = new WebGLCubeRenderTarget(32, {
        type: HalfFloatType,
        minFilter: LinearFilter,
        generateMipmaps: false,
      })
      const eye = new CubeCamera(0.5, 20000, cube)
      const before = renderer.getRenderTarget()
      const auto = renderer.autoClear
      const shadows = renderer.shadowMap.autoUpdate
      renderer.autoClear = true
      renderer.shadowMap.autoUpdate = false
      const masks = domes.map((d) => d.layers.mask)
      try {
        if (domes.length) {
          for (const d of domes) d.layers.enable(PROBE_LAYER)
          eye.layers.set(PROBE_LAYER)
          eye.position.copy(at)
          eye.update(renderer, scene)
        } else {
          const alone = new Scene()
          alone.background = scene.background
          alone.backgroundIntensity = scene.backgroundIntensity
          alone.backgroundBlurriness = scene.backgroundBlurriness
          alone.backgroundRotation.copy(scene.backgroundRotation)
          eye.update(renderer, alone)
        }
      } finally {
        domes.forEach((d, i) => (d.layers.mask = masks[i]))
        renderer.shadowMap.autoUpdate = shadows
      }
      renderer.autoClear = false
      cubeMap.value = cube.texture
      ceiling.value = Math.max(top, 1e-3)
      screen.draw(gather, table)
      screen.draw(encode, code)
      const px = new Uint8Array(4)
      renderer.readRenderTargetPixels(code, 0, 0, 1, 1, px)
      renderer.setRenderTarget(before)
      renderer.autoClear = auto
      cubeMap.value = null
      cube.dispose()
      probe.mean = [0, 1, 2].map((i) => Math.pow(2, (px[i] / 255) * 32 - 16)) as Rgb
      probe.level = luminance(probe.mean)
      probe.found = probe.level > 1e-4
      if (probe.found) probe.table = table.texture
      else probe.level = 0
    },
  }
  return probe
}

import {
  Box3,
  Frustum,
  HalfFloatType,
  LinearMipmapLinearFilter,
  Matrix4,
  NearestFilter,
  PerspectiveCamera,
  Plane,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three'
import type { IUniform, Object3D, Scene, Texture, WebGLRenderer } from 'three'
import type { Puddle } from '../../sim/level.ts'
import { makePass, makeScreen, makeTarget, mapSlot } from '../render/pass.ts'
import type { Screen } from '../render/pass.ts'

interface MirrorUniforms {
  wMirror: IUniform<Texture | null>
  wMirrorAt: IUniform<Matrix4>
  wMirrorOn: IUniform<number>
  wInMirror: IUniform<number>
}

interface Mirror {
  uniforms: MirrorUniforms
  target: WebGLRenderTarget
  enabled: boolean
  share: number
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): boolean
}

const BRIGHTEST = 400

const WHOLE = `
uniform highp sampler2D source;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), end = textureSize(source, 0) - 1;
  vec3 c = texelFetch(source, p, 0).rgb;
  for (int i = 1; i < 5 && (broken(c.r) || broken(c.g) || broken(c.b)); i++) {
    ivec2 aside = i < 3 ? ivec2(i * 4 - 6, 0) : ivec2(0, i * 4 - 14);
    c = texelFetch(source, clamp(p + aside, ivec2(0), end), 0).rgb;
  }
  gl_FragColor = vec4(sane(c, ${BRIGHTEST}.), 1.);
}`

const WET = [
  [-5.2, -62, 5.2, 62],
  [-15, -21, 17, 7],
]

export function createMirror(
  puddles: Puddle[],
  hidden: Object3D[],
  blank: Texture,
  shadowReady: () => boolean,
): Mirror {
  const target = new WebGLRenderTarget(4, 4, {
    type: HalfFloatType,
    samples: 4,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    generateMipmaps: false,
    depthBuffer: true,
    stencilBuffer: false,
    resolveDepthBuffer: false,
  })
  const clean = makeTarget({ mips: LinearMipmapLinearFilter })
  const heal = makePass(WHOLE, { source: mapSlot(target.texture) })
  let screen: Screen | null = null
  const eye = new PerspectiveCamera()
  eye.matrixAutoUpdate = false
  eye.matrixWorldAutoUpdate = false
  eye.layers.set(0)
  const flip = new Matrix4().makeScale(1, -1, 1)
  const turn = new Matrix4().makeScale(-1, 1, 1)
  const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
  const plane = new Plane()
  const up = new Vector3(0, 1, 0)
  const q = new Vector4()
  const size = new Vector2()
  const frustum = new Frustum()
  const view = new Matrix4()
  const boxes = puddles.map(
    (p) =>
      new Box3(
        new Vector3(p.x - p.rx * 1.4, -0.05, p.z - p.rz * 1.4),
        new Vector3(p.x + p.rx * 1.4, 0.05, p.z + p.rz * 1.4),
      ),
  )
  for (const [x0, z0, x1, z1] of WET) boxes.push(new Box3(new Vector3(x0, -0.05, z0), new Vector3(x1, 0.05, z1)))
  const at = new Vector3()
  const uniforms = {
    wMirror: { value: blank as Texture | null },
    wMirrorAt: { value: new Matrix4() },
    wMirrorOn: { value: 0 },
    wInMirror: { value: 0 },
  }
  const was: boolean[] = []

  const mirror: Mirror = {
    uniforms,
    target,
    enabled: true,
    share: 1,
    render(renderer, scene, camera) {
      uniforms.wMirrorOn.value = 0
      uniforms.wMirror.value = blank
      if (!mirror.enabled || mirror.share <= 0) return false
      camera.updateMatrixWorld()
      at.setFromMatrixPosition(camera.matrixWorld)
      if (at.y < 0.05) return false
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      if (!boxes.some((b) => b.distanceToPoint(at) < 90 && frustum.intersectsBox(b))) return false

      const before = renderer.getRenderTarget()
      const face = renderer.getActiveCubeFace()
      const level = renderer.getActiveMipmapLevel()
      if (before) size.set(before.width, before.height)
      else renderer.getDrawingBufferSize(size)
      size.multiplyScalar(mirror.share).ceil()
      if (target.width !== size.x || target.height !== size.y) {
        target.setSize(size.x, size.y)
        clean.setSize(size.x, size.y)
      }

      eye.matrixWorld.multiplyMatrices(flip, camera.matrixWorld).multiply(turn)
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert()
      eye.matrixWorld.decompose(eye.position, eye.quaternion, eye.scale)
      const e = eye.projectionMatrix.copy(camera.projectionMatrix).elements
      plane.set(up, 0.01).applyMatrix4(eye.matrixWorldInverse)
      const n = plane.normal
      q.set((Math.sign(n.x) + e[8]) / e[0], (Math.sign(n.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
      const k = 2 / (n.x * q.x + n.y * q.y + n.z * q.z + plane.constant * q.w)
      e[2] = n.x * k
      e[6] = n.y * k
      e[10] = n.z * k + 1
      e[14] = plane.constant * k
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
      uniforms.wMirrorAt.value.multiplyMatrices(bias, eye.projectionMatrix).multiply(eye.matrixWorldInverse)

      hidden.forEach((o, i) => {
        was[i] = o.visible
        o.visible = false
      })
      const auto = renderer.shadowMap.autoUpdate
      if (shadowReady()) renderer.shadowMap.autoUpdate = false
      try {
        renderer.setRenderTarget(target)
        if (!renderer.autoClear) renderer.clear()
        uniforms.wInMirror.value = 1
        renderer.render(scene, eye)
        screen ??= makeScreen(renderer)
        screen.draw(heal, clean)
      } finally {
        uniforms.wInMirror.value = 0
        hidden.forEach((o, i) => (o.visible = was[i]))
        renderer.shadowMap.autoUpdate = auto
        renderer.setRenderTarget(before, face, level)
      }
      uniforms.wMirror.value = clean.texture
      uniforms.wMirrorOn.value = 1 - Math.log2(mirror.share)
      return true
    },
  }
  return mirror
}

import { DepthTexture, NearestFilter, UnsignedIntType, Vector4, WebGLRenderTarget } from 'three'
import type { Camera, Object3D, PerspectiveCamera, WebGLRenderer } from 'three'
import type { Uniforms } from './pool.ts'

interface Buffers {
  __webglFramebuffer?: WebGLFramebuffer | WebGLFramebuffer[]
  __webglMultisampledFramebuffer?: WebGLFramebuffer
}

export class Depth {
  readonly u: Uniforms = { tDepth: { value: null }, uDepth: { value: new Vector4() } }
  camera: Camera | null = null
  private target: WebGLRenderTarget | null = null
  private broken = false
  private checked = false
  private done = -1

  attach(object: Object3D): void {
    object.onBeforeRender = (renderer, _scene, camera, _geometry, material) => {
      const how = this.u.uDepth.value as Vector4
      const known = camera === this.camera && this.take(renderer)
      const { near, far } = camera as PerspectiveCamera
      material.depthTest = !known
      how.set(near, far, known ? 1 / this.target!.width : 0, known ? 1 / this.target!.height : 0)
    }
  }

  private take(renderer: WebGLRenderer): boolean {
    const from = renderer.getRenderTarget()
    if (this.broken || !from) return false
    const frame = renderer.info.render.frame
    if (frame === this.done) return true
    const held = renderer.properties.get(from) as Buffers
    const source = held.__webglMultisampledFramebuffer ?? held.__webglFramebuffer
    if (!source || Array.isArray(source)) return false
    const to = (this.target ??= new WebGLRenderTarget(from.width, from.height, {
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthTexture: new DepthTexture(from.width, from.height, UnsignedIntType),
    }))
    if (to.width !== from.width || to.height !== from.height) to.setSize(from.width, from.height)
    renderer.initRenderTarget(to)
    const dest = (renderer.properties.get(to) as Buffers).__webglFramebuffer
    const gl = renderer.getContext() as WebGL2RenderingContext
    if (!dest || Array.isArray(dest)) {
      this.broken = true
      return false
    }
    const { state } = renderer
    const [w, h] = [from.width, from.height]
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, source)
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dest)
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
    if (!this.checked) {
      this.checked = true
      this.broken = gl.getError() !== gl.NO_ERROR
    }
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, source)
    this.done = frame
    this.u.tDepth.value = to.depthTexture
    return !this.broken
  }
}

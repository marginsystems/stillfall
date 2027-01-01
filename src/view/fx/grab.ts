import { HalfFloatType, LinearFilter, RGBAFormat, UnsignedByteType, WebGLRenderTarget } from 'three'
import type { Camera, Object3D, WebGLRenderer } from 'three'
import type { Shared } from './light.ts'

interface Buffers {
  __webglFramebuffer?: WebGLFramebuffer | WebGLFramebuffer[]
  __webglMultisampledFramebuffer?: WebGLFramebuffer
}

export class Grab {
  wanted = false
  camera: Camera | null = null
  broken = false
  private target: WebGLRenderTarget | null = null
  private done = -1
  private checked = false
  private readonly u: Shared

  constructor(u: Shared) {
    this.u = u
  }

  attach(object: Object3D): void {
    object.onBeforeRender = (renderer, _scene, camera) => {
      this.take(renderer, camera)
    }
  }

  private take(renderer: WebGLRenderer, camera: Camera): void {
    const g = this.u.uGrab.value
    const from = renderer.getRenderTarget()
    if (!this.wanted || this.broken || camera !== this.camera || !from) {
      g.z = 0
      return
    }
    const frame = renderer.info.render.frame
    if (frame === this.done) {
      g.z = 1
      return
    }
    const tex = from.texture
    if (
      from.textures.length !== 1 ||
      tex.format !== RGBAFormat ||
      (tex.type !== HalfFloatType && tex.type !== UnsignedByteType) ||
      from.depth > 1
    ) {
      g.z = 0
      return
    }
    const gl = renderer.getContext() as WebGL2RenderingContext
    const held = renderer.properties.get(from) as Buffers
    const source = held.__webglMultisampledFramebuffer ?? held.__webglFramebuffer
    if (!source || Array.isArray(source)) {
      g.z = 0
      return
    }
    if (!this.target || this.target.texture.type !== tex.type) {
      this.target?.dispose()
      this.target = new WebGLRenderTarget(from.width, from.height, {
        type: tex.type,
        format: RGBAFormat,
        depthBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      })
      this.checked = false
    }
    const to = this.target
    if (to.width !== from.width || to.height !== from.height) to.setSize(from.width, from.height)
    renderer.initRenderTarget(to)
    const dest = (renderer.properties.get(to) as Buffers).__webglFramebuffer
    if (!dest || Array.isArray(dest)) {
      this.broken = true
      g.z = 0
      return
    }
    const state = renderer.state
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, source)
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dest)
    gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, from.width, from.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    if (!this.checked) {
      this.checked = true
      if (gl.getError() !== gl.NO_ERROR) this.broken = true
    }
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, source)
    if (this.broken) {
      g.z = 0
      return
    }
    this.done = frame
    this.u.tScene.value = to.texture
    g.set(1 / from.width, 1 / from.height, 1, 0)
  }
}

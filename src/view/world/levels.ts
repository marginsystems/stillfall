import { DataArrayTexture } from 'three'
import type { Texture, WebGLRenderer } from 'three'

const TEXTURE_2D = 0x0de1
const TEXTURE_2D_ARRAY = 0x8c1a
const TEXTURE_MIN_LOD = 0x813a
const UNLIMITED = -1000
const FADE_SECONDS = 1.2

type Context = WebGLRenderingContext | WebGL2RenderingContext

function held(renderer: WebGLRenderer, texture: Texture, work: (gl: Context, target: number) => void): void {
  const target = texture instanceof DataArrayTexture ? TEXTURE_2D_ARRAY : TEXTURE_2D
  const kept = renderer.properties.get(texture)
  const handle = kept instanceof Object && '__webglTexture' in kept ? kept.__webglTexture : null
  renderer.state.bindTexture(target, handle)
  work(renderer.getContext(), target)
  renderer.state.unbindTexture()
}

export function makeLevels(renderer: WebGLRenderer, texture: Texture): void {
  held(renderer, texture, (gl, target) => gl.generateMipmap(target))
}

export function finestAt(seconds: number): number {
  const t = Math.min(1, Math.max(0, seconds / FADE_SECONDS))
  return t < 1 ? 1 - t * t * (3 - 2 * t) : UNLIMITED
}

export type Fade = (real: number) => boolean

export function fadeIn(renderer: WebGLRenderer, texture: Texture): Fade {
  const limit = (level: number): void =>
    held(renderer, texture, (gl, target) => gl.texParameterf(target, TEXTURE_MIN_LOD, level))
  let passed = 0
  limit(1)
  return (real) => {
    passed += real
    limit(finestAt(passed))
    return passed >= FADE_SECONDS
  }
}

import { DataArrayTexture } from 'three'
import type { Texture, WebGLRenderer } from 'three'

const TEXTURE_2D = 0x0de1
const TEXTURE_2D_ARRAY = 0x8c1a
const TEXTURE_MIN_LOD = 0x813a
const UNLIMITED = -1000
const FADE_SECONDS = 1.2

type Context = WebGLRenderingContext | WebGL2RenderingContext

interface Kept {
  __webglTexture?: WebGLTexture
}

const keptOf = (renderer: WebGLRenderer, texture: Texture): Kept => renderer.properties.get(texture) as Kept

function held(renderer: WebGLRenderer, texture: Texture, work: (gl: Context, target: number) => void): void {
  const target = texture instanceof DataArrayTexture ? TEXTURE_2D_ARRAY : TEXTURE_2D
  renderer.state.bindTexture(target, keptOf(renderer, texture).__webglTexture ?? null)
  work(renderer.getContext(), target)
  renderer.state.unbindTexture()
}

export function handOver(renderer: WebGLRenderer, full: Texture, to: readonly Texture[]): void {
  const spent = new Set<WebGLTexture>()
  for (const texture of to) {
    renderer.initTexture(texture)
    const kept = keptOf(renderer, texture)
    if (kept.__webglTexture) spent.add(kept.__webglTexture)
    kept.__webglTexture = keptOf(renderer, full).__webglTexture
  }
  renderer.state.unbindTexture()
  for (const old of spent) renderer.getContext().deleteTexture(old)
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

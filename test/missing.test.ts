import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from 'three'
import type { WebGLRenderer } from 'three'
import { WebGLCapabilities } from 'three/src/renderers/webgl/WebGLCapabilities.js'
import { WebGLExtensions } from 'three/src/renderers/webgl/WebGLExtensions.js'
import { WebGLProperties } from 'three/src/renderers/webgl/WebGLProperties.js'
import { WebGLTextures } from 'three/src/renderers/webgl/WebGLTextures.js'
import { enlargedFor, samplesOf } from '../src/view/render/samples.ts'

const SLANTED = 'EXT_texture_filter_anisotropic'
const MOST = 'MAX_TEXTURE_MAX_ANISOTROPY_EXT'

type Card = Record<string, unknown>
type Parts = ConstructorParameters<typeof WebGLTextures>

const named = (own: Card, calls: string[] = []): unknown =>
  new Proxy(own, {
    get(known, name: string) {
      if (name in known) return known[name]
      if (name === name.toUpperCase()) return name
      return (...given: unknown[]) => {
        calls.push([name, ...given.filter((v) => typeof v !== 'object')].join(' '))
        return {}
      }
    },
  })

function filters(most: number | null, wished: number): { most: number; calls: string[] } {
  const calls: string[] = []
  const card: Card = {
    getExtension: (name: string) => (name.endsWith(SLANTED) && most === null ? null : named({})),
    getParameter: (what: string) => (what === MOST ? most : 16384),
    getShaderPrecisionFormat: () => ({ precision: 23 }),
  }
  const gl = named(card, calls) as Parts[0]
  const extensions = new WebGLExtensions(gl)
  const capabilities = new WebGLCapabilities(gl, extensions, {})
  const info = { memory: { textures: 0 } } as unknown as Parts[6]
  const utils = { convert: (format: unknown) => format } as unknown as Parts[5]
  const state = named({}) as Parts[2]
  const textures = new WebGLTextures(gl, extensions, state, new WebGLProperties(), capabilities, utils, info)
  const texture = new DataTexture(new Uint8Array(16), 2, 2)
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = Math.min(wished, capabilities.getMaxAnisotropy())
  if (wished > 8) texture.anisotropy = wished
  texture.needsUpdate = true
  textures.setTexture2D(texture, 0)
  assert.ok(calls.some((c) => c.startsWith('texParameteri')))
  return { most: capabilities.getMaxAnisotropy(), calls: calls.filter((c) => c.startsWith('texParameterf ')) }
}

test('without filtering at a slant a picture is set up without asking for it', () => {
  for (const wished of [8, 16]) {
    assert.deepEqual(filters(null, wished), { most: 0, calls: [] })
    const { most, calls } = filters(4, wished)
    assert.equal(most, 4)
    assert.deepEqual(calls, ['texParameterf TEXTURE_2D TEXTURE_MAX_ANISOTROPY_EXT 4'])
  }
})

test('without four samples in bright pictures the view is drawn larger and made smaller', () => {
  const card = (bright: unknown): WebGLRenderer => {
    const gl = {
      RGBA16F: 'bright',
      getInternalformatParameter: (_: unknown, format: unknown) =>
        format === 'bright' ? bright : Int32Array.of(8, 4, 2),
    }
    return { getContext: () => gl } as unknown as WebGLRenderer
  }
  const larger = (bright: unknown): number => enlargedFor(samplesOf(card(bright)))
  assert.equal(larger(Int32Array.of(8, 4, 2)), 1)
  assert.equal(larger(Int32Array.of(2)), 1.25)
  assert.equal(larger(new Int32Array()), 1.5)
  assert.equal(larger(null), 1.5)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ShaderChunk } from 'three'
import { LIGHTS, thrifty } from '../src/view/world/lights.ts'

const ORIGINAL = ShaderChunk.lights_fragment_begin

test('lamps are worked out only while one of them gives light', () => {
  const asks = LIGHTS.indexOf('if ( lampLight > 0.0 ) {')
  assert.ok(asks > LIGHTS.indexOf('lampLight += pointLights[ i ].color.r'))
  assert.ok(asks < LIGHTS.indexOf('getPointLightInfo( pointLight'))
  assert.equal(LIGHTS.split('#pragma unroll_loop_start').length, ORIGINAL.split('#pragma unroll_loop_start').length + 1)
  const count = (text: string, sign: string): number => text.split(sign).length
  for (const text of [LIGHTS, ORIGINAL]) assert.equal(count(text, '{'), count(text, '}'))
})

test('the shadow map is read only where a surface faces the sun, coated ones always', () => {
  assert.match(LIGHTS, /receiveShadow && TO_SUN \) \? getShadow\( directionalShadowMap/)
  assert.match(LIGHTS, /#ifdef USE_CLEARCOAT\s+#define TO_SUN true/)
  assert.equal(LIGHTS.match(/TO_SUN \) \?/g)?.length, 1)
})

test('another three.js with other lights is noticed', () => {
  assert.throws(() => thrifty('void main() {}'), /three.js lights without/)
})

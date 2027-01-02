import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inFour, SHADOWS } from '../src/view/world/sun-map.ts'

const SIZE = 16
const fract = (v: number): number => v - Math.floor(v)
const mix = (a: number, b: number, k: number): number => a + (b - a) * k

function lit(seed: number): (x: number, y: number) => number {
  let s = seed
  const map = Array.from({ length: SIZE * SIZE }, () => (s = (s * 16807) % 2147483647) % 2)
  return (x, y) => map[y * SIZE + x]
}

function sixteen(at: (x: number, y: number) => number, u: number, v: number): number {
  const fx = fract(u * SIZE + 0.5)
  const fy = fract(v * SIZE + 0.5)
  const x = Math.round(u * SIZE - fx - 0.5)
  const y = Math.round(v * SIZE - fy - 0.5)
  const row = (j: number): number => mix(at(x - 1, j), at(x + 2, j), fx) + at(x, j) + at(x + 1, j)
  return (mix(row(y - 1), row(y + 2), fy) + row(y) + row(y + 1)) / 9
}

function four(at: (x: number, y: number) => number, u: number, v: number): number {
  const blended = (x: number, y: number): number => {
    const i = Math.floor(x - 0.5)
    const j = Math.floor(y - 0.5)
    const kx = x - 0.5 - i
    const ky = y - 0.5 - j
    return mix(mix(at(i, j), at(i + 1, j), kx), mix(at(i, j + 1), at(i + 1, j + 1), kx), ky)
  }
  const axis = (t: number): [number, number][] => {
    const f = fract(t * SIZE + 0.5)
    const corner = t * SIZE - f
    return [
      [2 - f, corner - 1 + 1 / (2 - f)],
      [1 + f, corner + 1 + f / (1 + f)],
    ]
  }
  let sum = 0
  for (const [wx, x] of axis(u)) for (const [wy, y] of axis(v)) sum += wx * wy * blended(x, y)
  return sum / 9
}

test('four blended looks at the shadow map give what sixteen single ones gave', () => {
  for (let seed = 1; seed < 12; seed++) {
    const at = lit(seed * 7919)
    for (let i = 0; i < 200; i++) {
      const u = 0.2 + 0.6 * fract(i * 0.754877 + seed * 0.11)
      const v = 0.2 + 0.6 * fract(i * 0.56984 + seed * 0.37)
      assert.ok(Math.abs(four(at, u, v) - sixteen(at, u, v)) < 1e-9)
    }
  }
})

test('the shader holds the same places and weights', () => {
  assert.ok(SHADOWS.startsWith('uniform highp sampler2DShadow wSunMap;'))
  assert.match(SHADOWS, /a = \( corner - 1\.0 \+ 1\.0 \/ near \) \/ shadowMapSize/)
  assert.match(SHADOWS, /b = \( corner \+ 1\.0 \+ f \/ far \) \/ shadowMapSize/)
  assert.equal(SHADOWS.match(/texture\( wSunMap/g)?.length, 4)
  assert.throws(() => inFour('float getShadow() { return 1.0; }'), /soft shadow/)
})

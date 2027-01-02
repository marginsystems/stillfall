import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { test } from 'node:test'
import { decoder, seeThrough, trustIn } from '../src/view/decode.ts'
import type { Picture, Trust } from '../src/view/decode.ts'

const KNOWN = [200, 100, 50, 255, 10, 250, 130, 128, 90, 60, 30, 3, 222, 111, 77, 0]
const turned = (pixels: readonly number[]): number[] => [...pixels.slice(8), ...pixels.slice(0, 8)]
const bytes = (path: string): ArrayBuffer => new Uint8Array(readFileSync(path)).buffer

test('a browser is trusted as far as the known picture came out right', () => {
  const webkit = [200, 100, 50, 255, 9, 249, 129, 128, 85, 0, 0, 3, 0, 0, 0, 0]
  const tinted = [228, 167, 122, 255, ...KNOWN.slice(4)]
  const noisy = KNOWN.map((v, i) => v + (i % 3) - 1)
  assert.equal(trustIn(KNOWN, turned(KNOWN)), 'all')
  assert.equal(trustIn(noisy, turned(noisy)), 'all', 'private windows add a little noise to what is read back')
  assert.equal(trustIn(webkit, turned(webkit)), 'opaque')
  assert.equal(trustIn(tinted, turned(tinted)), 'none')
  assert.equal(trustIn(KNOWN, KNOWN), 'none', 'a picture that was not turned')
})

test('pictures with alpha are told from their first bytes', () => {
  for (const path of ['decals.webp', 'leaves.webp', 'dial_c.webp', 'surfaces/grit_c.webp'])
    assert.ok(seeThrough(bytes(`public/world/${path}`)), path)
  assert.ok(seeThrough(bytes('public/soldiers/marksman1.webp')))
  const solid = readdirSync('public/world/surfaces').filter((f) => f.endsWith('_d.jpg'))
  assert.ok(solid.length > 0)
  for (const path of solid) assert.ok(!seeThrough(bytes(`public/world/surfaces/${path}`)), path)
  assert.ok(!seeThrough(bytes('public/fx/smoke.webp')))
  assert.ok(!seeThrough(new ArrayBuffer(3)))
})

test('the slow exact way is taken only for what the quick one gets wrong', async () => {
  const picture: Picture = { width: 1, height: 1, close: () => undefined }
  const clear = bytes('public/world/leaves.webp')
  const solid = bytes('public/fx/smoke.webp')
  const waysOf = async (trust: Trust): Promise<string> => {
    const log: string[] = []
    const decode = decoder({
      trust: () => (log.push('check'), Promise.resolve(trust)),
      quick: () => (log.push('quick'), Promise.resolve(picture)),
      exact: () => (log.push('exact'), Promise.resolve(picture)),
    })
    await decode(solid)
    await decode(clear, true)
    return log.join(' ')
  }
  assert.equal(await waysOf('all'), 'check quick quick')
  assert.equal(await waysOf('opaque'), 'check quick exact')
  assert.equal(await waysOf('none'), 'check exact exact')
})

const coloured = (data: Buffer): boolean => {
  if (data.toString('latin1', 12, 16) === 'VP8X') return (data[20] & 40) !== 0
  const head = data.toString('latin1', 0, Math.max(0, data.indexOf('IDAT')))
  return ['iCCP', 'gAMA', 'cHRM', 'sRGB'].some((name) => head.includes(name))
}

test('no picture that becomes a texture carries a colour profile or a turn, because browsers do not agree on them', () => {
  const styles = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'))
  const shown = [readFileSync('index.html', 'utf8'), ...styles.map((f) => readFileSync(join('src', f), 'utf8'))].join()
  const pictures = readdirSync('public', { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.(webp|png)$/.test(f) && !shown.includes(basename(f)))
    .filter((f) => coloured(readFileSync(join('public', f))))
  assert.deepEqual(pictures, [])
  assert.ok(coloured(readFileSync('public/armory/finishes.webp')))
})

import assert from 'node:assert/strict'
import test from 'node:test'

interface Line {
  asked: string[]
  missing: RegExp | null
  avif: boolean
}

const line: Line = { asked: [], missing: null, avif: true }

const isAvif = (data: Uint8Array): boolean => String.fromCharCode(...data.subarray(4, 12)) === 'ftypavif'

Object.assign(globalThis, {
  location: { href: 'https://game.test/' },
  createImageBitmap: async (file: Blob): Promise<Partial<ImageBitmap>> => {
    if (isAvif(new Uint8Array(await file.arrayBuffer())) && !line.avif) throw Error('Unknown picture')
    return { width: 8, height: 8, close: () => undefined }
  },
})
const { createLoader } = await import('../src/view/world/load.ts')

const fetched = (path: string): Promise<ArrayBuffer> => {
  line.asked.push(path)
  if (line.missing?.test(path)) return Promise.reject(Error(`${path} answered 404`))
  return Promise.resolve(new TextEncoder().encode(path.endsWith('.avif') ? '....ftypavif' : 'picture').buffer)
}

async function load(missing: RegExp | null, avif = true): Promise<number> {
  Object.assign(line, { asked: [], missing, avif })
  let whole = 0
  const loader = createLoader(
    () => undefined,
    () => whole++,
    fetched,
  )
  const all = [
    loader.bitmap('surfaces/half/dirt_d.jpg'),
    loader.bitmap('surfaces/half/dirt_c.webp'),
    loader.bitmap('surfaces/dirt_d.jpg'),
    loader.small('dial_d.jpg', false),
  ]
  loader.listed()
  await Promise.all(all)
  return whole
}

const PLAIN = ['surfaces/half/dirt_c.webp', 'surfaces/dirt_d.jpg']
const LIGHT = ['half/dial_d.avif', 'surfaces/half/dirt_d.avif']
const HEAVY = ['half/dial_d.jpg', 'surfaces/half/dirt_d.jpg']

test('small data pictures come in the lighter format, everything else as it is named', async () => {
  assert.equal(await load(null), 1)
  assert.deepEqual(line.asked.sort(), [...LIGHT, ...PLAIN].sort())
})

test('a lighter picture that is missing is replaced by the plain one, and the town still counts as whole once', async () => {
  assert.equal(await load(/avif$/), 1)
  assert.deepEqual(line.asked.sort(), [...LIGHT, ...HEAVY, ...PLAIN].sort())
})

test('a browser that cannot read the lighter pictures never asks for them', async () => {
  assert.equal(await load(null, false), 1)
  assert.deepEqual(line.asked.sort(), [...HEAVY, ...PLAIN].sort())
})

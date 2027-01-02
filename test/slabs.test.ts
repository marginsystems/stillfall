import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { Texture } from 'three'
import type { Box2, Vector3, WebGLRenderer } from 'three'
import { finestAt } from '../src/view/world/levels.ts'
import type { PropLibrary } from '../src/view/world/format.ts'
import { pageSlab } from '../src/view/world/props.ts'
import { createSlabs, halved, inTurn, sheet, stack, tilesOf } from '../src/view/world/slabs.ts'
import type { Slab } from '../src/view/world/slabs.ts'

interface Copy {
  from: string
  to: Texture
  size: number
}

interface Desk {
  renderer: WebGLRenderer
  copies: Copy[]
  asked: string[]
  picture: (path: string) => Promise<ImageBitmap>
}

const WORLD = 'public/world'
const FRAME = 1 / 60

const areaOf = (file: string): [number, number] => {
  const b = readFileSync(file)
  if (file.endsWith('.webp')) {
    const at = b.indexOf('VP8 ')
    assert.ok(at > 0, `${file} is not a plain webp picture`)
    return [b.readUInt16LE(at + 14) & 0x3fff, b.readUInt16LE(at + 16) & 0x3fff]
  }
  let at = 2
  while (b[at + 1] < 0xc0 || b[at + 1] > 0xc2) at += 2 + b.readUInt16BE(at + 2)
  return [b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)]
}

function desk(missing = ''): Desk {
  const copies: Copy[] = []
  const asked: string[] = []
  const fake = {
    initTexture: () => undefined,
    copyTextureToTexture: (source: Texture, to: Texture, region: Box2, _at: Vector3) => {
      const { path } = source.image as { path: string }
      copies.push({ from: path, to, size: region.max.x - region.min.x })
    },
    getContext: () => ({ generateMipmap: () => undefined, texParameterf: () => undefined }),
    properties: { get: () => ({}) },
    state: { bindTexture: () => undefined, unbindTexture: () => undefined },
  }
  const picture = async (path: string): Promise<ImageBitmap> => {
    asked.push(path)
    await setImmediate()
    if (path === missing) throw Error(`${path} answered 404`)
    return { path, width: 0, height: 0, close: () => undefined } as ImageBitmap
  }
  return { renderer: fake as unknown as WebGLRenderer, copies, asked, picture }
}

const wall: Slab = stack(['plaster', 'worn'], 'c', 2048, 8)

test('the tiles of a picture cover it once, wherever it stands on its page', () => {
  for (const size of [256, 512, 1024, 2048]) {
    const seen = new Set<string>()
    const tiles = tilesOf({ x: 4096, y: 2048, layer: 7 }, size)
    for (const t of tiles) {
      assert.equal(t.layer, 7)
      assert.deepEqual([t.x - t.toX, t.y - t.toY], [4096, 2048])
      for (let y = 0; y < t.size; y += 64) for (let x = 0; x < t.size; x += 64) seen.add(`${t.toX + x},${t.toY + y}`)
    }
    assert.equal(seen.size, (size / 64) ** 2)
    assert.equal(
      tiles.reduce((sum, t) => sum + t.size ** 2, 0),
      size ** 2,
    )
  }
})

test('no more than two pieces of work run at once, and a failed one makes room', async () => {
  const turn = inTurn(2)
  let [running, most] = [0, 0]
  const ends = await Promise.allSettled(
    Array.from({ length: 9 }, (_, i) =>
      turn(async () => {
        most = Math.max(most, ++running)
        await setImmediate()
        running--
        if (i === 3) throw Error('lost')
        return i
      }),
    ),
  )
  assert.equal(most, 2)
  assert.deepEqual(
    ends.map((e) => e.status === 'fulfilled'),
    [true, true, true, false, true, true, true, true, true],
  )
})

test('the finest level comes in smoothly, without a step back', () => {
  let last = finestAt(0)
  assert.equal(last, 1)
  for (let t = FRAME; last > 0; t += FRAME) {
    const next = finestAt(t)
    assert.ok(next <= last && (next < 0 || last - next < 0.03), `${last} to ${next} at ${t}`)
    last = next
  }
  assert.ok(last < 0)
})

test('a quick start draws the small copies and never waits for the large ones', async () => {
  const d = desk()
  const slabs = createSlabs(d.renderer, true, d.picture, d.picture)
  const slot = await slabs.lay(wall)
  assert.deepEqual(d.asked, ['surfaces/half/plaster_c.webp', 'surfaces/half/worn_c.webp'])
  assert.deepEqual(
    d.copies.map((c) => c.size),
    [1024, 1024],
  )
  const small = slot.value as Texture
  slabs.step(FRAME)
  assert.equal(slot.value, small)

  let sharp = false
  void slabs.refine().then(() => (sharp = true))
  const before = d.copies.length
  let frames = 0
  while (slot.value === small && frames < 200) {
    await setImmediate()
    const sent = d.copies.length
    slabs.step(FRAME)
    assert.ok(d.copies.length - sent <= 2, 'more than two tiles in one frame')
    frames++
  }
  const large: unknown = slot.value
  assert.notEqual(large, small)
  assert.equal(d.copies.length - before, 32)
  assert.ok(d.copies.slice(before).every((c) => c.to === large && c.size === 512))
  assert.deepEqual(d.asked.slice(2), ['surfaces/plaster_c.webp', 'surfaces/worn_c.webp'])
  assert.equal(sharp, false, 'the fade has only begun')
  for (let t = 0; t < 1.3; t += FRAME) slabs.step(FRAME)
  await setImmediate()
  assert.equal(sharp, true)
})

test('a computer that falls behind gets one tile a frame', async () => {
  const d = desk()
  const slabs = createSlabs(d.renderer, true, d.picture, d.picture)
  await slabs.lay(wall)
  void slabs.refine()
  const before = d.copies.length
  for (let i = 0; i < 20; i++) {
    await setImmediate()
    const sent = d.copies.length
    slabs.step(1 / 30)
    assert.ok(d.copies.length - sent <= 1)
  }
  assert.ok(d.copies.length - before > 8)
})

test('a full picture that does not arrive leaves the small one in place', async (t) => {
  const warn = t.mock.method(console, 'warn', () => undefined)
  const d = desk('surfaces/worn_c.webp')
  const slabs = createSlabs(d.renderer, true, d.picture, d.picture)
  const slot = await slabs.lay(wall)
  const small: unknown = slot.value
  const end = slabs.refine()
  for (let i = 0; i < 80; i++) {
    await setImmediate()
    slabs.step(FRAME)
  }
  await end
  assert.equal(slot.value, small)
  assert.equal(warn.mock.callCount(), 1)
})

test('a texture is given up only after the pictures under way for it are through', async (t) => {
  t.mock.method(console, 'warn', () => undefined)
  const gone = t.mock.method(Texture.prototype, 'dispose', () => undefined).mock
  const d = desk('surfaces/plaster_c.webp')
  const slowly = async (path: string): Promise<ImageBitmap> => {
    if (path.includes('worn')) for (let i = 0; i < 9; i++) await setImmediate()
    return d.picture(path)
  }
  const slabs = createSlabs(d.renderer, true, d.picture, slowly)
  await slabs.lay(stack(['plaster', 'worn', 'brick'], 'c', 2048, 8))
  let over = false
  void slabs.refine().then(() => (over = true))
  for (let i = 0; i < 60; i++) {
    await setImmediate()
    const before = d.copies.length
    slabs.step(FRAME)
    for (const { to } of d.copies.slice(before)) assert.ok(gone.calls.every((call) => call.this !== to))
  }
  assert.ok(over)
  assert.equal(gone.callCount(), 1)
  assert.deepEqual(d.asked.slice(3), ['surfaces/plaster_c.webp', 'surfaces/worn_c.webp'])
})

test('a full start asks for nothing twice', async () => {
  const d = desk()
  const slabs = createSlabs(d.renderer, false, d.picture, d.picture)
  await slabs.lay({ ...wall, layers: 0, sheets: [sheet('surfaces/dirt_c.webp')] })
  await slabs.refine()
  slabs.step(FRAME)
  assert.deepEqual(d.asked, ['surfaces/dirt_c.webp'])
  assert.deepEqual(
    d.copies.map((c) => c.size),
    [2048],
  )
})

test('every picture of the town has a copy of half its width and height', () => {
  for (const folder of ['surfaces', 'props']) {
    const files = readdirSync(`${WORLD}/${folder}`).filter((n) => n.includes('.'))
    assert.ok(files.length > 8)
    assert.deepEqual(readdirSync(`${WORLD}/${folder}/half`).sort(), files.sort())
    for (const name of files) {
      const path = `${folder}/${name}`
      const [w, h] = areaOf(`${WORLD}/${path}`)
      assert.deepEqual(areaOf(`${WORLD}/${halved(path)}`), [w / 2, h / 2], `${path}: run tools/world/halves.py`)
    }
  }
})

test('the pages of the props are cut inside their picture', () => {
  const { tiers } = JSON.parse(readFileSync(`${WORLD}/props.json`, 'utf8')) as PropLibrary
  for (const tier of [tiers.big, tiers.small])
    for (const kind of ['c', 'd', 'm']) {
      const slab = pageSlab(tier, kind, 8)
      const layers = slab.sheets.flatMap((s) => s.cuts.map((c) => c.layer))
      assert.deepEqual(
        layers,
        Array.from({ length: slab.layers }, (_, i) => i),
      )
      for (const { path, cuts } of slab.sheets) {
        const [w, h] = areaOf(`${WORLD}/${path}`)
        for (const c of cuts) assert.ok(c.x + slab.size <= w && c.y + slab.size <= h, `${path} ends before ${c.layer}`)
      }
    }
})

test('pictures of models share the line: what is in the hands, then the town, then the others', async () => {
  const { renderer, copies, asked, picture } = desk()
  const wide = (path: string): Promise<ImageBitmap> =>
    picture(path).then((p) => ({ ...p, width: 1024, height: 512 }))
  const slabs = createSlabs(renderer, true, picture, wide)
  await slabs.lay(wall)
  asked.length = copies.length = 0
  const [gun, tool] = [new Texture(), new Texture()]
  let ready = false
  const done = slabs
    .refine(
      [{ path: 'full/arms/gun-0.webp', textures: [gun] }],
      [{ path: 'full/gadgets/pan-0.webp', textures: [tool] }],
    )
    .then(() => (ready = true))
  for (let n = 0; n < 400 && !ready; n++) {
    const before = copies.length
    slabs.step(FRAME)
    assert.ok(copies.slice(before).reduce((sum, c) => sum + c.size ** 2, 0) <= 2 * 512 * 512)
    await setImmediate()
  }
  await done
  assert.ok(ready)
  assert.deepEqual(asked, [
    '../full/arms/gun-0.webp',
    'surfaces/plaster_c.webp',
    'surfaces/worn_c.webp',
    '../full/gadgets/pan-0.webp',
  ])
  assert.equal(copies.filter((c) => c.from === '../full/arms/gun-0.webp').length, 2)
})

import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { DataTexture, RepeatWrapping, SRGBColorSpace, Texture } from 'three'
import type { WebGLRenderer } from 'three'
import { createExchange } from '../src/view/exchange.ts'
import { changesOf, grow } from '../src/view/models.ts'
import type { Small } from '../src/view/models.ts'
import { openGlb } from '../tools/glb.ts'
import { HALF, lighten, modelsIn, nameOf } from '../tools/models.ts'
import { areaOf } from './pictures.ts'

interface View {
  byteOffset?: number
  byteLength: number
}

interface Doc {
  bufferViews: View[]
  images: { bufferView: number; mimeType: string; extras?: { full: string } }[]
}

const PUBLIC = 'public'
const HOW = 'run python3 tools/halves.py'

const half = (name: string): Buffer => readFileSync(join(HALF, name))

const viewOf = (bin: Buffer, { byteOffset = 0, byteLength }: View): Buffer =>
  bin.subarray(byteOffset, byteOffset + byteLength)

const files = modelsIn(PUBLIC)
const pictures = new Map<string, [string, Buffer]>()
for (const file of files) {
  const { doc, bin } = openGlb<Doc>(readFileSync(join(PUBLIC, file)))
  for (const { bufferView, mimeType } of doc.images) {
    const picture = viewOf(bin, doc.bufferViews[bufferView])
    if (mimeType === 'image/webp') pictures.set(nameOf(picture), [file, picture])
  }
}

test('every picture of a model has a copy of half its width and height, and no copy is left over', () => {
  assert.ok(files.length > 10 && pictures.size > 50)
  for (const [name, [file, picture]] of pictures) {
    assert.ok(existsSync(join(HALF, name)), `${file} has a new picture: ${HOW}`)
    const [w, h] = areaOf(picture)
    assert.deepEqual(areaOf(half(name)), [w / 2, h / 2], `${file}: ${HOW}`)
  }
  const left = readdirSync(HALF).filter((name) => !pictures.has(name))
  assert.deepEqual(left, [], 'these copies belong to no model any more')
})

test('a light model differs from its source in nothing but its pictures', () => {
  for (const file of ['arms/pistol.glb', 'soldiers/guns.glb', 'gadgets/pan.glb']) {
    const source = readFileSync(join(PUBLIC, file))
    const { model, full } = lighten(source, half)
    const [was, now] = [openGlb<Doc>(source), openGlb<Doc>(model)]
    const swapped = new Map<number, string>()
    for (const { bufferView, extras } of now.doc.images) if (extras) swapped.set(bufferView, extras.full)
    assert.ok(swapped.size > 0 && model.length < source.length)
    assert.equal(model.readUInt32LE(8), model.length)
    was.doc.bufferViews.forEach((view, i) => {
      const [before, after] = [viewOf(was.bin, view), viewOf(now.bin, now.doc.bufferViews[i])]
      const path = swapped.get(i)
      if (path === undefined) assert.ok(after.equals(before), `${file} changed part ${i}`)
      else {
        const name = nameOf(before)
        assert.equal(path, `full/${name}`)
        assert.ok(after.equals(half(name)))
        assert.ok(full.get(name)?.equals(before), 'the full picture is not the one from the model')
      }
      assert.equal((now.doc.bufferViews[i].byteOffset ?? 0) % 4, 0)
    })
    const rest = ({ bufferViews, images, ...doc }: Doc): unknown => ({
      ...doc,
      buffers: [],
      views: bufferViews.map((view) => ({ ...view, byteOffset: 0, byteLength: 0 })),
      images: images.map(({ bufferView, mimeType }) => ({ bufferView, mimeType })),
    })
    assert.equal(JSON.stringify(rest(now.doc)), JSON.stringify(rest(was.doc)))
  }
})

const small = (full: string, look: Partial<Texture> = {}): Small => ({
  texture: Object.assign(new Texture(), { colorSpace: SRGBColorSpace, wrapS: RepeatWrapping }, look),
  model: 'arms/x.glb',
  full,
})

const picture = (size = 1024): ImageBitmap => ({ width: size, height: size / 2, close: () => undefined })

test('textures that look alike share one full picture, others get their own', () => {
  const same = [small('full/a.webp'), small('full/a.webp')]
  const others = [small('full/a.webp', { anisotropy: 8 }), small('full/b.webp')]
  const settled: Texture[] = []
  const changes = changesOf(
    [...same, ...others],
    () => Promise.resolve(picture()),
    (t) => settled.push(t),
  )
  assert.equal(changes.length, 3)
  const made = changes[0].room(picture())
  assert.ok(made instanceof DataTexture)
  assert.deepEqual([made.colorSpace, made.wrapS, made.mipmaps?.length], [SRGBColorSpace, RepeatWrapping, 11])
  const { source } = made
  assert.equal(changes[0].put(made), same[0].texture)
  assert.ok(same.every(({ texture }) => texture.source === source && !texture.generateMipmaps))
  assert.ok(others.every(({ texture }) => texture.source !== source))
  assert.deepEqual(
    settled,
    same.map(({ texture }) => texture),
  )
})

test('a model keeps its small picture when the full one does not arrive', async (t) => {
  const warn = t.mock.method(console, 'warn', () => undefined)
  const fake = { initTexture: () => undefined, copyTextureToTexture: () => undefined }
  const exchange = createExchange(fake as unknown as WebGLRenderer)
  const one = small('full/a.webp')
  const { source, version } = one.texture
  const lost = (): Promise<ImageBitmap> => Promise.reject(Error('answered 404'))
  const ends = changesOf([one], lost, () => assert.fail('nothing to settle')).map((c) => exchange.replace(c))
  for (let i = 0; i < 6; i++) {
    await setImmediate()
    exchange.step(1 / 60)
  }
  await Promise.all(ends)
  assert.ok(one.texture.source === source && one.texture.version === version)
  assert.equal(warn.mock.callCount(), 1)
})

test('a character gives its big pictures back and can have them again', async () => {
  const one = small('full/a.webp')
  const kept = { ...one, source: one.texture.source }
  const big: ImageBitmap[] = []
  const load = (): Promise<ImageBitmap> => Promise.resolve((big[big.length] = picture()))
  let gone = 0
  one.texture.addEventListener('dispose', () => gone++)
  for (let i = 0; i < 2; i++) {
    const back = await grow([kept], load)
    assert.equal(one.texture.image, big[i])
    back()
    back()
    assert.equal(one.texture.source, kept.source)
  }
  assert.equal(gone, 4)
})

test('a big picture is let go in the page once the graphics card has it', async () => {
  const one = small('full/a.webp')
  let closed = 0
  const image = Object.assign(picture(), { close: () => closed++ })
  await grow([{ ...one, source: one.texture.source }], () => Promise.resolve(image))
  assert.equal(closed, 0)
  one.texture.onUpdate?.(one.texture)
  assert.equal(closed, 1)
})

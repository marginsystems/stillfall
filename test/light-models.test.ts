import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { halfOf, HALVES, lighten, MODELS, readModel, RUN, sidesOf, viewOf } from '../tools/models/light.ts'

const models = MODELS.flatMap((folder) =>
  readdirSync(join('public', folder))
    .filter((f) => f.endsWith('.glb'))
    .map((f) => `${folder}/${f.slice(0, -4)}`),
)
const skins = readdirSync('public/soldiers').filter((f) => f.endsWith('1.webp'))

test('a light model keeps its geometry and the full pictures leave it, both byte for byte', () => {
  for (const name of models) {
    const glb = readFileSync(`public/${name}.glb`)
    const before = readModel(glb)
    const { glb: small, full } = lighten(glb, name, (i) => halfOf(`${name}-${i}`))
    assert.equal(small.length, small.readUInt32LE(8))
    const after = readModel(small)
    const pictures = new Map(before.doc.images?.map((image, i) => [image.bufferView, { i, image }]))
    before.doc.bufferViews.forEach((_, v) => {
      const own = viewOf(before, v)
      const found = pictures.get(v)
      assert.equal((after.doc.bufferViews[v].byteOffset ?? 0) % 4, 0)
      if (found?.image.mimeType !== 'image/webp') {
        assert.ok(own.equals(viewOf(after, v)), `${name}, part ${v}`)
        return
      }
      const path = `full/${name}-${found.i}.webp`
      assert.equal(after.doc.images?.[found.i].extras?.full, path)
      assert.ok(full.get(path)?.equals(own), path)
      assert.ok(viewOf(after, v).equals(halfOf(`${name}-${found.i}`)), path)
    })
  }
})

test('every picture of the models has a copy of exactly half its size, and no copy is left over', () => {
  const wanted = new Set<string>()
  const check = (name: string, full: Buffer): void => {
    wanted.add(`${name}.webp`)
    const [wide, high] = sidesOf(full)
    assert.equal(Math.max(wide, high) % Math.min(512, wide, high), 0, `${name} does not fall into whole tiles`)
    assert.deepEqual(sidesOf(halfOf(name)), [wide / 2, high / 2], `${name}: ${RUN}`)
  }
  for (const name of models) {
    const model = readModel(readFileSync(`public/${name}.glb`))
    model.doc.images?.forEach((image, i) => {
      if (image.mimeType === 'image/webp') check(`${name}-${i}`, viewOf(model, image.bufferView))
    })
  }
  for (const file of skins) check(`soldiers/${file.slice(0, -5)}`, readFileSync(`public/soldiers/${file}`))
  const there = MODELS.flatMap((folder) => readdirSync(join(HALVES, folder)).map((f) => `${folder}/${f}`))
  assert.deepEqual(new Set(there), wanted, RUN)
})

test('a model without its small pictures says what to run', () => {
  assert.throws(() => halfOf('arms/no-such-gun-0'), /halves\/arms\/no-such-gun-0\.webp is missing\. Run python3 tools/)
})

test('a picture of one pixel stays as it is', () => {
  const name = 'arms/pistol'
  const dot = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64')
  assert.deepEqual(sidesOf(dot), [1, 1])
  const model = readModel(readFileSync(`public/${name}.glb`))
  const [image] = model.doc.images ?? []
  const at = model.doc.bufferViews[image.bufferView].byteOffset ?? 0
  const glb = Buffer.from(readFileSync(`public/${name}.glb`))
  const from = glb.length - model.body.length + at
  dot.copy(glb, from)
  const asked: number[] = []
  const { full } = lighten(glb, name, (i) => {
    asked.push(i)
    return halfOf(`${name}-${i}`)
  })
  assert.ok(!asked.includes(0) && asked.includes(1))
  assert.ok(!full.has(`full/${name}-0.webp`))
})

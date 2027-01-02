import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { deflateSync } from 'node:zlib'
import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Texture,
} from 'three'
import type { LookId } from '../src/sim/cast.ts'
import { CAST, FIRST_LOOK } from '../src/sim/cast.ts'
import { createOutfit } from '../src/view/arms/outfit.ts'
import type { Hands, Kit } from '../src/view/arms/outfit.ts'
import { bare } from '../tools/arms/glb.ts'
import { loadRig } from '../tools/arms/rig.ts'

const FOLDER = 'public/arms/cast'
const OTHERS = CAST.map((c) => c.id).filter((id) => id !== FIRST_LOOK)

interface Dummy extends Hands {
  parent: Group
  suit: MeshStandardMaterial
  watch: Mesh
}

function dummy(): Dummy {
  const suit = new MeshStandardMaterial({ map: new Texture(), normalMap: new Texture(), metalness: 0 })
  const parent = new Group()
  const arm = (): SkinnedMesh => {
    const mesh = new SkinnedMesh(new BufferGeometry(), suit)
    mesh.bind(new Skeleton([new Bone()]))
    parent.add(mesh)
    return mesh
  }
  const watch = new Mesh(new BufferGeometry())
  watch.geometry.setAttribute('uv', new Float32BufferAttribute([0, 0.1, 0, 0.6, 0, 0.9], 2))
  watch.geometry.setIndex([0, 0, 0, 1, 1, 1, 2, 2, 2])
  return { left: arm(), right: arm(), watch, parent, suit }
}

const kit = (): Kit => ({
  color: new Texture(),
  normal: new Texture(),
  surface: new Texture(),
  cuffs: { left: new BufferGeometry(), right: new BufferGeometry() },
})

interface Ask {
  look: LookId
  kit: Kit
  freed: boolean
  arrive: () => void
  fail: () => void
}

function slow(): { asks: Ask[]; load: (look: LookId) => Promise<Kit> } {
  const asks: Ask[] = []
  return {
    asks,
    load: (look) =>
      new Promise((resolve, reject) => {
        const made = kit()
        const ask: Ask = {
          look,
          kit: made,
          freed: false,
          arrive: () => resolve(made),
          fail: () => reject(Error('no such file')),
        }
        made.color.addEventListener('dispose', () => (ask.freed = true))
        asks.push(ask)
      }),
  }
}

test('the last look asked for is worn, in whatever order the files arrive', async () => {
  const { asks, load } = slow()
  const outfit = createOutfit(load)
  const hands = dummy()
  outfit.add(hands)
  const own = hands.suit.map
  const first = outfit.wear('diver')
  const last = outfit.wear('surgeon')
  asks[1].arrive()
  await last
  assert.equal(hands.suit.map, asks[1].kit.color)
  asks[0].arrive()
  await first
  assert.equal(hands.suit.map, asks[1].kit.color)
  assert.deepEqual(
    asks.map((a) => a.freed),
    [true, false],
  )
  assert.notEqual(hands.suit.map, own)
})

test('the first look keeps its own pictures, its watch band and no download', async () => {
  const { asks, load } = slow()
  const outfit = createOutfit(load)
  const hands = dummy()
  outfit.add(hands)
  const own = { map: hands.suit.map, metalness: hands.suit.metalness, index: hands.watch.geometry.index }
  await outfit.wear(FIRST_LOOK)
  assert.equal(asks.length, 0)
  const worn = outfit.wear('astronaut')
  asks[0].arrive()
  await worn
  assert.equal(hands.suit.metalness, 1)
  assert.equal(hands.parent.children.length, 4)
  assert.deepEqual([...hands.watch.geometry.index!.array], [0, 0, 0, 2, 2, 2])
  await outfit.wear(FIRST_LOOK)
  assert.equal(hands.suit.map, own.map)
  assert.equal(hands.suit.metalness, own.metalness)
  assert.equal(hands.watch.geometry.index, own.index)
  assert.equal(hands.parent.children.length, 2)
  assert.equal(asks[0].freed, true)
})

test('asking twice loads once, and going back to what is worn drops what was on its way', async () => {
  const { asks, load } = slow()
  const outfit = createOutfit(load)
  const hands = dummy()
  outfit.add(hands)
  const worn = outfit.wear('aviator')
  assert.equal(outfit.wear('aviator'), worn)
  asks[0].arrive()
  await worn
  const other = outfit.wear('engineer')
  await outfit.wear('aviator')
  asks[1].arrive()
  await other
  assert.equal(asks.length, 2)
  assert.equal(hands.suit.map, asks[0].kit.color)
  assert.deepEqual(
    asks.map((a) => a.freed),
    [false, true],
  )
})

test('a look that does not arrive changes nothing and can be asked for again', async (t) => {
  t.mock.method(console, 'warn', () => undefined)
  const { asks, load } = slow()
  const outfit = createOutfit(load)
  const hands = dummy()
  outfit.add(hands)
  const own = hands.suit.map
  const lost = outfit.wear('watchman')
  asks[0].fail()
  await lost
  assert.equal(hands.suit.map, own)
  const again = outfit.wear('watchman')
  asks[1].arrive()
  await again
  assert.equal(hands.suit.map, asks[1].kit.color)
})

test('hands that are made later are dressed like the others', async () => {
  const { asks, load } = slow()
  const outfit = createOutfit(load)
  const worn = outfit.wear('diver')
  asks[0].arrive()
  await worn
  const hands = dummy()
  outfit.add(hands)
  assert.equal(hands.suit.normalMap, asks[0].kit.normal)
  assert.equal(hands.parent.children.length, 4)
})

test('every other character has its files, and they are small', () => {
  const ends = ['-normal.webp', '-orm.webp', '.glb', '.webp']
  assert.deepEqual(readdirSync(FOLDER).sort(), OTHERS.flatMap((id) => ends.map((end) => id + end)).sort())
  for (const id of OTHERS) {
    const sizes = ends.map((end) => {
      const file = readFileSync(`${FOLDER}/${id}${end}`)
      return end === '.glb' ? deflateSync(file, { level: 9 }).length : file.length
    })
    const total = sizes.reduce((a, b) => a + b) / 1000
    assert.ok(total < 700, `${id} adds ${total.toFixed(0)} kB`)
  }
})

test('the cuffs of every character hang on joints of both arms, near their skin', async () => {
  const rig = await loadRig()
  for (const id of OTHERS) {
    const scene = await bare(`${FOLDER}/${id}.glb`)
    for (const side of ['left', 'right'] as const) {
      const mesh = scene.getObjectByName(side)
      assert.ok(mesh instanceof Mesh, `${id} ${side}`)
      const geometry = mesh.geometry as BufferGeometry
      const at = geometry.getAttribute('position'),
        joint = geometry.getAttribute('skinIndex')
      const names = rig.reach[side].mesh.skeleton.bones.map((b) => b.name.slice(0, -2))
      let fixed = 0
      for (let i = 0; i < at.count; i++) {
        const name = names[joint.getX(i)]
        assert.ok(name, `${id} ${side} hangs on joint ${joint.getX(i)}`)
        if (name !== 'forearm') continue
        fixed++
        const far = Math.hypot(at.getX(i), at.getZ(i))
        assert.ok(at.getY(i) < -0.009 && at.getY(i) > -0.125 && far < 0.07, `${id} ${side} ${i}`)
      }
      assert.ok(fixed > 1000, `${id} ${side} has ${fixed} points on the forearm`)
    }
  }
})

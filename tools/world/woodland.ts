import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const from = process.argv[2]
const to = 'public/world/grove'

function forestFloor(source: Buffer): Buffer {
  const layers = source.readUInt32LE(32)
  const levels = source.readUInt32LE(40)
  const table = Number(source.readBigUInt64LE(64))
  const bytes = Number(source.readBigUInt64LE(72))
  if (layers !== 4 || levels !== 12 || source.readUInt32LE(44) !== 1 || table + bytes > source.length)
    throw Error('Expected the Greenery v2 four-layer ETC1S ground atlas')
  const keep = [0, 2]
  const start = table + 20
  const size = bytes - (layers - keep.length) * levels * 20
  const head = Buffer.alloc(table + size)
  source.copy(head, 0, 0, start)
  source.copy(head, start + levels * keep.length * 20, start + levels * layers * 20, table + bytes)
  head.writeUInt32LE(keep.length, 32)
  head.writeBigUInt64LE(BigInt(size), 72)
  const parts: Buffer[] = [head]
  let offset = head.length
  for (let mip = levels - 1; mip >= 0; mip--) {
    const index = 80 + mip * 24
    const base = Number(source.readBigUInt64LE(index))
    head.writeBigUInt64LE(BigInt(offset), index)
    let length = 0
    for (const [i, layer] of keep.entries()) {
      const src = start + (mip * layers + layer) * 20
      const dest = start + (mip * keep.length + i) * 20
      source.copy(head, dest, src, src + 20)
      for (const channel of [4, 12]) {
        const first = base + source.readUInt32LE(src + channel)
        const count = source.readUInt32LE(src + channel + 4)
        if (!count) continue
        head.writeUInt32LE(length, dest + channel)
        parts.push(source.subarray(first, first + count))
        length += count
      }
    }
    head.writeBigUInt64LE(BigInt(length), index + 8)
    offset += length
  }
  return Buffer.concat(parts)
}

interface Species {
  id: string
  tier: string
  leaves: string
  bark?: string
  variants: { file: string }[]
}

interface Catalog {
  version: number
  species: Species[]
  grounds: { id: string }[]
  credits: unknown[]
}

const varieties = new Map([
  ['oak', [1, 2]],
  ['dogwood', [3]],
  ['male-fern', [1, 2]],
  ['meadow-grass', [1, 2, 3]],
  ['buttercup', [1, 2]],
])
const catalog = JSON.parse(readFileSync(join(from, 'catalog.json'), 'utf8')) as Catalog
if (catalog.version !== 2 || catalog.grounds[0].id !== 'meadow' || catalog.grounds[2].id !== 'litter')
  throw Error('Supply the kit folder of Greenery v2')
mkdirSync(to, { recursive: true })
const maps = new Set(['maps/ground'])
for (const [id, numbers] of varieties) {
  const entry = catalog.species.find((s) => s.id === id)
  if (entry?.tier !== 'free') throw Error(id + ' requires the free sampler')
  maps.add(entry.leaves)
  if (entry.bark) maps.add(entry.bark)
  for (const n of numbers) {
    const file = entry.variants[n - 1].file
    copyFileSync(join(from, file), join(to, basename(file, '.glb') + '.bin'))
  }
}
for (const name of maps)
  for (const role of ['color', 'normal', 'orm']) {
    const file = name + '_' + role + '.ktx2'
    const data = readFileSync(join(from, file))
    const out = name === 'maps/ground' ? forestFloor(data) : data
    console.log(file, out.readUInt32LE(20), out.readUInt32LE(24), out.readUInt32LE(40), out.length)
    writeFileSync(join(to, basename(file)), out)
  }

writeFileSync(join(to, 'credits.json'), JSON.stringify(catalog.credits, null, 2) + '\n')

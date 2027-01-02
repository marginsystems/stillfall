import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { openGlb, padded, sealGlb } from './glb.ts'
import { squeeze } from './squeeze.ts'

interface View {
  byteOffset?: number
  byteLength: number
}

interface Picture {
  bufferView: number
  mimeType: string
  extras?: { full: string }
}

interface Doc {
  buffers: { byteLength: number }[]
  bufferViews: View[]
  images: Picture[]
}

interface Light {
  model: Buffer
  full: Map<string, Buffer>
}

export const HALF = 'assets/half'
const FULL = 'full'

export const nameOf = (picture: Buffer): string =>
  `${createHash('sha256').update(picture).digest('hex').slice(0, 16)}.webp`

export function lighten(file: Buffer, half: (name: string) => Buffer): Light {
  const { doc, bin } = openGlb<Doc>(file)
  const parts = doc.bufferViews.map(({ byteOffset = 0, byteLength }) =>
    bin.subarray(byteOffset, byteOffset + byteLength),
  )
  const full = new Map<string, Buffer>()
  for (const image of doc.images) {
    if (image.mimeType !== 'image/webp') continue
    const name = nameOf(parts[image.bufferView])
    full.set(name, parts[image.bufferView])
    parts[image.bufferView] = half(name)
    image.extras = { full: `${FULL}/${name}` }
  }
  let size = 0
  const chunks = parts.map((part, i) => {
    Object.assign(doc.bufferViews[i], { byteOffset: size, byteLength: part.length })
    const chunk = padded(part)
    size += chunk.length
    return chunk
  })
  doc.buffers = [{ byteLength: size }]
  return { model: sealGlb(doc, Buffer.concat(chunks)), full }
}

export const modelsIn = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.glb'))

export async function lightenAll(from: string, to: string): Promise<void> {
  mkdirSync(join(to, FULL), { recursive: true })
  for (const file of modelsIn(from)) {
    const { model, full } = lighten(readFileSync(join(from, file)), (name) => {
      if (!existsSync(join(HALF, name))) throw Error(`${file} has a new picture. Run python3 tools/halves.py first.`)
      return readFileSync(join(HALF, name))
    })
    writeFileSync(join(to, file), deflateSync(await squeeze(model), { level: 9 }))
    for (const [name, picture] of full) writeFileSync(join(to, FULL, name), picture)
  }
}

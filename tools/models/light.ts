import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'

interface View {
  byteOffset?: number
  byteLength: number
}

interface Picture {
  bufferView: number
  mimeType: string
  extras?: { full?: string }
}

interface Doc {
  bufferViews: View[]
  buffers: { byteLength: number }[]
  images?: Picture[]
}

interface Model {
  doc: Doc
  body: Buffer
}

interface Light {
  glb: Buffer
  full: Map<string, Buffer>
}

export const MODELS = ['arms', 'gadgets', 'soldiers']
export const HALVES = 'halves'
const MAGIC = 0x46546c67
const JSON_PART = 0x4e4f534a
const BODY_PART = 0x004e4942
const SKIN = /1\.webp$/
export const RUN = 'Run python3 tools/models/halves.py.'

export function halfOf(name: string): Buffer {
  const file = join(HALVES, `${name}.webp`)
  if (!existsSync(file)) throw Error(`${file} is missing. ${RUN}`)
  return readFileSync(file)
}

export function sidesOf(b: Buffer): [number, number] {
  const kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
  const bits = b.readUInt32LE(21)
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
}

export function readModel(glb: Buffer): Model {
  const size = glb.readUInt32LE(12)
  const from = 28 + size
  return {
    doc: JSON.parse(glb.toString('utf8', 20, 20 + size)) as Doc,
    body: glb.subarray(from, from + glb.readUInt32LE(20 + size)),
  }
}

export const viewOf = ({ doc, body }: Model, i: number): Buffer => {
  const { byteOffset = 0, byteLength } = doc.bufferViews[i]
  return body.subarray(byteOffset, byteOffset + byteLength)
}

const padded = (data: Buffer, fill: number): Buffer => Buffer.concat([data, Buffer.alloc(-data.length & 3, fill)])

function writeModel(doc: Doc, body: Buffer): Buffer {
  const text = padded(Buffer.from(JSON.stringify(doc)), 0x20)
  const head = Buffer.alloc(20)
  const total = 28 + text.length + body.length
  ;[MAGIC, 2, total, text.length, JSON_PART].forEach((v, i) => head.writeUInt32LE(v, i * 4))
  const part = Buffer.alloc(8)
  part.writeUInt32LE(body.length, 0)
  part.writeUInt32LE(BODY_PART, 4)
  return Buffer.concat([head, text, part, body])
}

export function lighten(glb: Buffer, name: string, half: (i: number) => Buffer): Light {
  const model = readModel(glb)
  const doc = structuredClone(model.doc)
  const full = new Map<string, Buffer>()
  const fresh = new Map<number, Buffer>()
  doc.images?.forEach((image, i) => {
    const own = viewOf(model, image.bufferView)
    if (image.mimeType !== 'image/webp' || Math.min(...sidesOf(own)) < 2) return
    const path = `full/${name}-${i}.webp`
    full.set(path, own)
    image.extras = { ...image.extras, full: path }
    fresh.set(image.bufferView, half(i))
  })
  const pieces: Buffer[] = []
  let at = 0
  doc.bufferViews.forEach((view, i) => {
    const data = fresh.get(i) ?? viewOf(model, i)
    view.byteOffset = at
    view.byteLength = data.length
    const piece = padded(data, 0)
    pieces.push(piece)
    at += piece.length
  })
  doc.buffers[0].byteLength = at
  return { glb: writeModel(doc, Buffer.concat(pieces)), full }
}

export function lightModels(): Plugin {
  return {
    name: 'light-models',
    config: (_, { command }) => ({ define: { __LIGHT__: JSON.stringify(command === 'build') } }),
    writeBundle(options) {
      const write = (path: string, data: Buffer): void => {
        const file = join(options.dir ?? 'dist', path)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, data)
      }
      for (const folder of MODELS)
        for (const file of readdirSync(join('public', folder))) {
          if (SKIN.test(file)) write(`first/${folder}/${file}`, halfOf(`${folder}/${file.slice(0, -5)}`))
          if (!file.endsWith('.glb')) continue
          const name = `${folder}/${file.slice(0, -4)}`
          const whole = readFileSync(join('public', folder, file))
          const { glb, full } = lighten(whole, name, (i) => halfOf(`${name}-${i}`))
          write(`first/${name}.glb`, glb)
          for (const [path, data] of full) write(path, data)
        }
    },
  }
}

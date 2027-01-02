const HEAD = 20

interface Glb<T> {
  doc: T
  bin: Buffer
}

export function openGlb<T>(file: Buffer): Glb<T> {
  const size = file.readUInt32LE(12)
  return { doc: JSON.parse(file.subarray(HEAD, HEAD + size).toString()) as T, bin: file.subarray(HEAD + size + 8) }
}

export const padded = (data: Uint8Array, filler = 0): Buffer =>
  Buffer.concat([data, Buffer.alloc(-data.length & 3, filler)])

export function sealGlb(doc: object, bin: Buffer): Buffer {
  const json = padded(Buffer.from(JSON.stringify(doc)), 32)
  const head = Buffer.alloc(HEAD)
  head.write('glTF')
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(HEAD + json.length + 8 + bin.length, 8)
  head.writeUInt32LE(json.length, 12)
  head.write('JSON', 16)
  const mid = Buffer.alloc(8)
  mid.writeUInt32LE(bin.length)
  mid.write('BIN\0', 4)
  return Buffer.concat([head, json, mid, bin])
}

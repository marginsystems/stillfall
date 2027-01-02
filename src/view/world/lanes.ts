export const MARK = 0x454e414c
const HEAD = 2
const ROW = 3

export function straighten(data: ArrayBuffer): ArrayBuffer {
  const [mark, rows] = new Uint32Array(data, 0, HEAD)
  if (mark !== MARK) return data
  const table = new Uint32Array(data, HEAD * 4, rows * ROW)
  const from = new Uint8Array(data, (HEAD + rows * ROW) * 4)
  const to = from.slice()
  for (let row = 0; row < table.length; row += ROW) {
    const [at, stride, count] = table.subarray(row, row + ROW)
    const end = at + stride * count
    let read = at
    for (let lane = at; lane < at + stride; lane++) {
      let last = 0
      for (let i = lane; i < end; i += stride) {
        last = (last + from[read++]) & 255
        to[i] = last
      }
    }
  }
  return to.buffer
}

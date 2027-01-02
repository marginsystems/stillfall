const HEAD = 2
const SIZE = 2

export function onlooker(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const own = bytes[1] === 1 && bytes.length > HEAD + SIZE ? SIZE + bytes[HEAD] * 256 + bytes[HEAD + 1] : 0
  const rest = bytes.subarray(HEAD + own)
  const out = new Uint8Array(HEAD + rest.length)
  out[0] = bytes[0]
  out.set(rest, HEAD)
  return out
}

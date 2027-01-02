import type { Plane } from 'three'

const LEAST = 128
const MOST = 1024
const REACH = { least: 6, share: 0.12 }
const BRIDGE = 96
const BLOCK = 16
export const SWAY = 0.04
const MARGIN = SWAY + 0.01

interface Spans {
  boxes: Float32Array
  blocks: Float32Array
  starts: Uint32Array
  counts: Uint32Array
}

interface Ranges {
  starts: Int32Array
  counts: Int32Array
  size: number
}

type Numbers = ArrayLike<number>

export function spansOf(pos: Numbers, index: Numbers, sink = 0): Spans {
  const boxes: number[] = []
  const starts: number[] = []
  const counts: number[] = []
  const box = [0, 0, 0, 0, 0, 0]
  const grown = [0, 0, 0, 0, 0, 0]
  let from = 0
  const close = (to: number): void => {
    boxes.push(box[0] - MARGIN, box[1] - MARGIN - sink, box[2] - MARGIN)
    boxes.push(box[3] + MARGIN, box[4] + MARGIN, box[5] + MARGIN)
    starts.push(from)
    counts.push(to - from)
    from = to
  }
  const full = (held: number, corner: number): boolean => {
    if (held < LEAST || held % 2) return false
    if (held >= MOST) return true
    const wide = Math.hypot(grown[3] - grown[0], grown[4] - grown[1], grown[5] - grown[2])
    return wide > Math.max(REACH.least, Math.hypot(pos[corner], pos[corner + 2]) * REACH.share)
  }
  for (let t = 0; t < index.length; t += 3) {
    const fresh = t === from
    const i = index[t] * 3
    const j = index[t + 1] * 3
    const k = index[t + 2] * 3
    for (let a = 0; a < 3; a++) {
      grown[a] = Math.min(fresh ? Infinity : box[a], pos[i + a], pos[j + a], pos[k + a])
      grown[a + 3] = Math.max(fresh ? -Infinity : box[a + 3], pos[i + a], pos[j + a], pos[k + a])
    }
    if (full((t - from) / 3, i)) {
      close(t)
      t -= 3
      continue
    }
    for (let a = 0; a < 6; a++) box[a] = grown[a]
  }
  if (from < index.length) close(index.length)
  return {
    boxes: new Float32Array(boxes),
    blocks: around(boxes),
    starts: new Uint32Array(starts),
    counts: new Uint32Array(counts),
  }
}

function around(boxes: readonly number[]): Float32Array {
  const size = BLOCK * 6
  const out = new Float32Array(Math.ceil(boxes.length / size) * 6)
  for (let o = 0; o < out.length; o += 6)
    for (let a = 0; a < 6; a++) {
      let most = a < 3 ? Infinity : -Infinity
      for (let i = o * BLOCK + a; i < Math.min(boxes.length, o * BLOCK + size); i += 6)
        most = a < 3 ? Math.min(most, boxes[i]) : Math.max(most, boxes[i])
      out[o + a] = most
    }
  return out
}

function reaches(boxes: Float32Array, o: number, planes: readonly Plane[]): boolean {
  for (const { normal: p, constant } of planes) {
    const x = boxes[p.x > 0 ? o + 3 : o]
    const y = boxes[p.y > 0 ? o + 4 : o + 1]
    const z = boxes[p.z > 0 ? o + 5 : o + 2]
    if (p.x * x + p.y * y + p.z * z + constant < 0) return false
  }
  return true
}

function within(boxes: Float32Array, o: number, planes: readonly Plane[]): boolean {
  for (const { normal: p, constant } of planes) {
    const x = boxes[p.x > 0 ? o : o + 3]
    const y = boxes[p.y > 0 ? o + 1 : o + 4]
    const z = boxes[p.z > 0 ? o + 2 : o + 5]
    if (p.x * x + p.y * y + p.z * z + constant < 0) return false
  }
  return true
}

export const rangesFor = (s: Spans): Ranges => ({
  starts: new Int32Array(s.starts.length),
  counts: new Int32Array(s.starts.length),
  size: 0,
})

export function inView({ boxes, blocks, starts, counts }: Spans, planes: readonly Plane[], out: Ranges): Ranges {
  let n = 0
  let end = -Infinity
  const take = (i: number): void => {
    if (n > 0 && starts[i] - end <= BRIDGE * 3) out.counts[n - 1] = starts[i] + counts[i] - out.starts[n - 1]
    else {
      out.starts[n] = starts[i]
      out.counts[n] = counts[i]
      n++
    }
    end = starts[i] + counts[i]
  }
  for (let b = 0; b * BLOCK < starts.length; b++) {
    if (!reaches(blocks, b * 6, planes)) continue
    const whole = within(blocks, b * 6, planes)
    const last = Math.min(starts.length, (b + 1) * BLOCK)
    for (let i = b * BLOCK; i < last; i++) if (whole || reaches(boxes, i * 6, planes)) take(i)
  }
  out.size = n
  return out
}

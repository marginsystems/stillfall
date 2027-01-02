import type { Plane } from 'three'

const LEAST = 128
const MOST = 1024
const REACH = { least: 6, share: 0.12 }
const BRIDGE = 96
export const SWAY = 0.04
const MARGIN = SWAY + 0.01

interface Spans {
  boxes: Float32Array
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
  for (let t = 0; t < index.length; t += 3) {
    const fresh = t === from
    for (let a = 0; a < 3; a++) {
      const x = pos[index[t] * 3 + a]
      const y = pos[index[t + 1] * 3 + a]
      const z = pos[index[t + 2] * 3 + a]
      grown[a] = Math.min(fresh ? Infinity : box[a], x, y, z)
      grown[a + 3] = Math.max(fresh ? -Infinity : box[a + 3], x, y, z)
    }
    const held = (t - from) / 3
    const wide = Math.hypot(grown[3] - grown[0], grown[4] - grown[1], grown[5] - grown[2])
    const reach = Math.max(REACH.least, Math.hypot(pos[index[t] * 3], pos[index[t] * 3 + 2]) * REACH.share)
    if (held % 2 === 0 && (held >= MOST || (held >= LEAST && wide > reach))) {
      close(t)
      t -= 3
      continue
    }
    for (let a = 0; a < 6; a++) box[a] = grown[a]
  }
  if (from < index.length) close(index.length)
  return { boxes: new Float32Array(boxes), starts: new Uint32Array(starts), counts: new Uint32Array(counts) }
}

export const rangesFor = (s: Spans): Ranges => ({
  starts: new Int32Array(s.starts.length),
  counts: new Int32Array(s.starts.length),
  size: 0,
})

export function inView({ boxes, starts, counts }: Spans, planes: readonly Plane[], out: Ranges): Ranges {
  let n = 0
  let end = -Infinity
  for (let i = 0; i < starts.length; i++) {
    const o = i * 6
    let seen = true
    for (const { normal: p, constant } of planes) {
      const x = boxes[p.x > 0 ? o + 3 : o]
      const y = boxes[p.y > 0 ? o + 4 : o + 1]
      const z = boxes[p.z > 0 ? o + 5 : o + 2]
      if (p.x * x + p.y * y + p.z * z + constant < 0) {
        seen = false
        break
      }
    }
    if (!seen) continue
    if (n > 0 && starts[i] - end <= BRIDGE * 3) out.counts[n - 1] = starts[i] + counts[i] - out.starts[n - 1]
    else {
      out.starts[n] = starts[i]
      out.counts[n] = counts[i]
      n++
    }
    end = starts[i] + counts[i]
  }
  out.size = n
  return out
}

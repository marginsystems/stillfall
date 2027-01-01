export interface Level {
  peak: number
  rms: number
  loud: number
  centroid: number
  balance: number
  onset: number
  length: number
  bad: number
  clipped: number
}

export const toDb = (v: number): number => (v > 1e-9 ? Math.round(200 * Math.log10(v)) / 10 : -180)

const K1 = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]
const K2 = [1, -2, 1, -1.99004745483398, 0.99007225036621]

function biquad(x: Float32Array, [b0, b1, b2, a1, a2]: number[]): Float32Array {
  const y = new Float32Array(x.length)
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1
    x1 = x[i]
    y2 = y1
    y1 = v
    y[i] = v
  }
  return y
}

export function loudness(chans: readonly Float32Array[], rate: number, win = 0.2): number {
  const n = chans[0].length
  const w = Math.round(win * rate)
  const sum = new Float64Array(n + 1)
  const weighted = chans.map((c) => biquad(biquad(c, K1), K2))
  for (let i = 0; i < n; i++) {
    let p = 0
    for (const c of weighted) p += c[i] * c[i]
    sum[i + 1] = sum[i] + p
  }
  let best = 0
  for (let i = 0; i < n; i += 240) best = Math.max(best, (sum[Math.min(n, i + w)] - sum[i]) / w)
  return best > 1e-12 ? Math.round((-0.691 + 10 * Math.log10(best)) * 10) / 10 : -120
}

export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len
    const wr = Math.cos(a)
    const wi = Math.sin(a)
    for (let i = 0; i < n; i += len) {
      let cr = 1
      let ci = 0
      for (let k = 0; k < len / 2; k++) {
        const p = i + k
        const q = p + len / 2
        const tr = re[q] * cr - im[q] * ci
        const ti = re[q] * ci + im[q] * cr
        re[q] = re[p] - tr
        im[q] = im[p] - ti
        re[p] += tr
        im[p] += ti
        const nr = cr * wr - ci * wi
        ci = cr * wi + ci * wr
        cr = nr
      }
    }
  }
}

export function spectrum(x: Float32Array, at: number, n: number): Float64Array {
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  for (let i = 0; i < n; i++) re[i] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
  fft(re, im)
  const out = new Float64Array(n / 2)
  for (let i = 0; i < n / 2; i++) out[i] = (re[i] * re[i] + im[i] * im[i]) / ((n * n) / 16)
  return out
}

export function measure(chans: readonly Float32Array[], rate: number): Level {
  const [l, r] = chans
  const n = l.length
  let peak = 0
  let el = 0
  let er = 0
  let bad = 0
  let clipped = 0
  const mono = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const a = l[i]
    const b = r[i]
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      bad++
      continue
    }
    const m = Math.max(Math.abs(a), Math.abs(b))
    if (m > peak) peak = m
    if (m >= 0.999) clipped++
    el += a * a
    er += b * b
    mono[i] = (a + b) / 2
  }
  let first = -1
  let last = 0
  for (let i = 0; i < n; i++)
    if (Math.abs(mono[i]) > Math.max(peak * 0.01, 1e-5)) {
      if (first < 0) first = i
      last = i
    }
  let num = 0
  let den = 0
  const size = 2048
  const hop = Math.max(1024, Math.floor((last - first) / 60))
  for (let i = Math.max(0, first - 512); first >= 0 && i < last; i += hop) {
    const s = spectrum(mono, i, size)
    for (let k = 1; k < s.length; k++) {
      num += s[k] * ((k * rate) / size)
      den += s[k]
    }
  }
  const span = Math.max(1, last - Math.max(0, first))
  return {
    peak: toDb(peak),
    rms: toDb(Math.sqrt((el + er) / 2 / span)),
    loud: loudness(chans, rate),
    centroid: den > 0 ? Math.round(num / den) : 0,
    balance: Math.round(100 * Math.log10((er + 1e-12) / (el + 1e-12))) / 10,
    onset: first < 0 ? -1 : Math.round((first / rate) * 1000) / 1000,
    length: Math.round((span / rate) * 100) / 100,
    bad,
    clipped,
  }
}

export function encodeWav(chans: readonly Float32Array[], rate: number): Uint8Array<ArrayBuffer> {
  const frames = chans[0].length
  const width = chans.length * 2
  const bytes = new Uint8Array(44 + frames * width)
  const view = new DataView(bytes.buffer)
  const text = (o: number, s: string): void => [...s].forEach((ch, k) => view.setUint8(o + k, ch.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  const fields: [number, number, number][] = [
    [16, 4, 16],
    [20, 2, 1],
    [22, 2, chans.length],
    [24, 4, rate],
    [28, 4, rate * width],
    [32, 2, width],
    [34, 2, 16],
    [40, 4, frames * width],
  ]
  for (const [o, size, v] of fields) {
    if (size === 4) view.setUint32(o, v, true)
    else view.setUint16(o, v, true)
  }
  text(36, 'data')
  const pcm = new Int16Array(bytes.buffer, 44)
  chans.forEach((c, k) => {
    for (let i = 0; i < frames; i++) pcm[i * chans.length + k] = Math.round(Math.max(-1, Math.min(1, c[i])) * 32767)
  })
  return bytes
}

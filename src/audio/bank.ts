export interface Take {
  buffer: AudioBuffer
  start: number
  length: number
  loud: number
  mark: number
}

export type Bank = ReadonlyMap<string, readonly Take[]>

type Entry = [file: number, start: number, length: number, loud: number, mark: number]

interface Manifest {
  sync: number
  files: string[]
  sounds: Record<string, Entry[]>
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isEntry = (v: unknown): v is Entry =>
  Array.isArray(v) && v.length === 5 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) && v[2] > 0

export function parseManifest(v: unknown): Manifest {
  if (!isRecord(v) || typeof v.sync !== 'number' || !Array.isArray(v.files) || !isRecord(v.sounds))
    throw Error('audio manifest is malformed')
  const files = v.files.map((f: unknown) => {
    if (typeof f !== 'string') throw Error('audio manifest names no file')
    return f
  })
  const sounds: Record<string, Entry[]> = {}
  for (const [name, list] of Object.entries(v.sounds)) {
    if (!Array.isArray(list) || !list.every(isEntry)) throw Error(`audio manifest entry ${name} is malformed`)
    sounds[name] = list
  }
  return { sync: v.sync, files, sounds }
}

export function syncShift(data: Float32Array, rate: number, sync: number): number {
  const end = Math.min(data.length, Math.floor((sync + 0.2) * rate))
  let best = 0
  let at = -1
  for (let i = 0; i < end; i++) {
    const a = Math.abs(data[i])
    if (a > best) {
      best = a
      at = i
    }
  }
  if (at < 0 || best < 0.2) return 0
  let sum = 0
  let weight = 0
  const span = Math.floor(0.012 * rate)
  for (let i = Math.max(0, at - span); i < Math.min(end, at + span); i++) {
    const w = data[i] * data[i]
    sum += w * i
    weight += w
  }
  return sum / weight / rate - (sync + 0.01)
}

export function bankRoot(base: string, page: string): string {
  const here = new URL(page)
  here.search = ''
  here.hash = ''
  here.pathname = here.pathname.replace(/\/lab\/[^/]*$/, '/')
  return new URL(`${base}audio/`, here).href
}

function root(): string {
  const env = import.meta.env as ImportMetaEnv | undefined
  return bankRoot(env?.BASE_URL ?? './', document.baseURI)
}

async function get(url: string): Promise<Response> {
  const r = await fetch(url)
  if (!r.ok) throw Error(`${url} answered ${r.status}`)
  return r
}

function decode(ctx: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(bytes, resolve, reject) as Promise<AudioBuffer> | undefined
    p?.then(resolve, reject)
  })
}

const cache = new Map<number, Promise<Bank>>()

async function load(ctx: BaseAudioContext): Promise<Bank> {
  const base = root()
  const manifest = parseManifest(await (await get(`${base}bank.json`)).json())
  const buffers = await Promise.all(
    manifest.files.map(async (f) => {
      const buffer = await decode(ctx, await (await get(base + f)).arrayBuffer())
      return { buffer, shift: syncShift(buffer.getChannelData(0), buffer.sampleRate, manifest.sync) }
    }),
  )
  const bank = new Map<string, Take[]>()
  for (const [name, list] of Object.entries(manifest.sounds)) {
    const takes: Take[] = []
    for (const [file, start, length, loud, mark] of list) {
      const b = buffers[file]
      if (!b) continue
      const from = Math.max(0, start + b.shift)
      if (from + length > b.buffer.duration + 0.05) continue
      takes.push({ buffer: b.buffer, start: from, length, loud, mark })
    }
    if (takes.length) bank.set(name, takes)
  }
  if (!bank.size) throw Error('audio bank is empty')
  return bank
}

export function loadBank(ctx: BaseAudioContext): Promise<Bank> {
  const known = cache.get(ctx.sampleRate)
  if (known) return known
  const made = load(ctx)
  cache.set(ctx.sampleRate, made)
  made.catch(() => cache.delete(ctx.sampleRate))
  return made
}

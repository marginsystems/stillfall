import { drawGrid, drawLong, drawTable } from '../../tools/audio/draw.ts'
import type { Rendered } from '../../tools/audio/draw.ts'
import { encodeWav, measure } from '../../tools/audio/measure.ts'
import { demo, EAR, scenes } from '../../tools/audio/scenes.ts'
import type { Scene } from '../../tools/audio/scenes.ts'
import { loadSound, renderOffline, renderTape } from '../audio/index.ts'
import { runBench } from './bench.ts'

interface AudioLab {
  wav(name: string): string
  report(): string
  smoke(): Promise<string>
}

declare global {
  interface Window {
    audioLab?: AudioLab
  }
}

const RATE = 48000
const MARKS: [number, string][] = [
  [0.2, 'start'],
  [5.2, 'sniper'],
  [7.4, 'incoming'],
  [9.4, 'slow'],
  [13.6, 'off'],
  [15.2, 'explode'],
  [17, 'reload'],
  [19.4, 'indoor'],
  [24.6, 'boss'],
  [29.4, 'cinema'],
  [31.4, 'pierce'],
  [34.6, 'win'],
]

async function render(s: Scene): Promise<Rendered> {
  const b = s.ambience
    ? await renderTape(s.tape, s.seconds)
    : await renderOffline(s.tape, s.seconds, { ambience: false })
  const chans = [b.getChannelData(0), b.getChannelData(1)]
  return { name: s.name, group: s.group, chans, level: measure(chans, b.sampleRate) }
}

function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

function problems(all: Rendered[]): string[] {
  const out: string[] = []
  const get = (n: string): Rendered['level'] => {
    const r = all.find((x) => x.name === n)
    if (!r) throw Error(n)
    return r.level
  }
  for (const { name, level: l } of all) {
    if (l.bad) out.push(`${name}: ${l.bad} NaN samples`)
    if (l.clipped || l.peak > -0.5) out.push(`${name}: peak ${l.peak} dBFS`)
    if (l.loud < -55) out.push(`${name}: silent (${l.loud})`)
  }
  if (get('shot carbine 10m left').balance > -3) out.push('left shot is not on the left')
  if (get('shot carbine 10m right').balance < 3) out.push('right shot is not on the right')
  const near = get('shot carbine')
  const far = get('shot carbine 80m')
  if (far.onset < 0.25) out.push(`far shot not delayed (${far.onset})`)
  if (far.loud > near.loud - 6) out.push('far shot too loud')
  if (get('shot sniper').loud < near.loud) out.push('sniper quieter than carbine')
  if (get('pierce slowed').loud < get('pierce').loud - 3) out.push('pierce is lost in bullet time')
  return out
}

async function smoke(): Promise<string> {
  const warnings: string[] = []
  const warn = console.warn
  console.warn = (...a: unknown[]) => warnings.push(a.map(String).join(' '))
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  const sound = await loadSound()
  sound.listen(EAR, 0.016)
  sound.play({ type: 'bolt' })
  sound.resume()
  const cues = scenes().flatMap((s) => s.tape.flatMap((e) => (e.cue ? [e.cue] : [])))
  for (let i = 0; i < cues.length; i += 10) {
    for (const c of cues.slice(i, i + 10)) sound.play(c)
    sound.listen({ ...EAR, slow: (i / 10) % 2, shelter: 0.5, health: 0.2, yaw: i }, 0.016)
    await wait(15)
  }
  sound.play({ type: 'shot', weapon: 'carbine', at: [NaN, 0, Infinity], own: false })
  sound.play({ type: 'reload', weapon: 'carbine', seconds: NaN })
  sound.mute(true)
  sound.mute(false)
  await wait(300)
  sound.mute(true)
  console.warn = warn
  return warnings.join('; ')
}

async function audition(list: Scene[]): Promise<void> {
  const panel = document.createElement('div')
  panel.style.cssText = 'position:fixed;left:8px;bottom:8px;right:8px;display:flex;flex-wrap:wrap;gap:4px;z-index:2'
  document.body.append(panel)
  const button = (text: string, run: () => void): void => {
    const b = document.createElement('button')
    b.textContent = text
    b.onclick = run
    panel.append(b)
  }
  let begin: () => void = () => {}
  await new Promise<void>((done) => {
    begin = done
    button('Enable sound', begin)
  })
  panel.replaceChildren()
  const sound = await loadSound()
  sound.resume()
  let ear = EAR
  let last = performance.now()
  setInterval(() => {
    const now = performance.now()
    sound.listen(ear, (now - last) / 1000)
    last = now
  }, 30)
  for (const s of list)
    if (!s.ambience)
      button(s.name, () => {
        for (const e of s.tape)
          setTimeout(() => {
            if (e.ear) ear = e.ear
            if (e.cue) sound.play(e.cue)
          }, e.t * 1000)
        setTimeout(() => (ear = EAR), s.seconds * 1000)
      })
}

runBench(async (canvas) => {
  canvas.width = innerWidth
  canvas.height = innerHeight
  const g = canvas.getContext('2d')
  if (!g) throw Error('no 2d canvas')
  const list = scenes()
  const params = new URLSearchParams(location.search)
  if (!params.has('hold')) void audition(list)
  const began = performance.now()
  const all: Rendered[] = []
  for (let i = 0; i < list.length; i += 6) all.push(...(await Promise.all(list.slice(i, i + 6).map(render))))
  const mid = performance.now()
  const show = await render(demo())
  const took = Math.round(performance.now() - mid)
  const found = problems([...all, show])
  const groups = [...new Set(all.map((r) => r.group))]
  const report = (): string =>
    [...all, show]
      .map(({ name, level: l }) =>
        [
          name.padEnd(24),
          ...[l.peak, l.rms, l.loud, l.centroid, l.balance, l.onset, l.length].map((v) => String(v).padStart(7)),
        ].join(' '),
      )
      .join('\n')
  window.audioLab = {
    smoke,
    report: () =>
      `${'cue'.padEnd(24)} ${['peak', 'rms', 'lufs', 'cent', 'R-L', 'onset', 'len'].map((v) => v.padStart(7)).join(' ')}\n${report()}`,
    wav: (name) => {
      const r = name === 'demo' ? show : all.find((x) => x.name === name)
      return r ? base64(encodeWav(r.chans, RATE)) : ''
    },
  }
  return {
    shots: ['spectrogram', 'levels', ...groups],
    show(name) {
      if (name === 'spectrogram') drawLong(g, show, RATE, MARKS)
      else if (name === 'levels') drawTable(g, [...all, show])
      else
        drawGrid(
          g,
          all.filter((r) => r.group === name),
          RATE,
        )
    },
    advance() {},
    info: () => ({
      cues: all.length,
      problems: found,
      demo: show.level,
      demoRenderMs: took,
      allRenderMs: Math.round(mid - began),
    }),
  }
})

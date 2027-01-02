import { keepAwake } from './awake.ts'
import { loadBank } from './bank.ts'
import type { Cue, Ear, LoadSound, RenderTape, Sound, Taped } from './contract.ts'
import { Engine } from './engine.ts'
import type { EngineOptions } from './engine.ts'

const TAPE_RATE = 48000
const PATIENCE = 20000
const IDLE = 1.5

const nothing = (): void => {}
const silent = (): Sound => ({ play: nothing, listen: nothing, mute: nothing, resume: nothing })

function guard(run: () => void): void {
  try {
    run()
  } catch (e) {
    console.warn('sound:', e)
  }
}

function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('sound took too long to load')), ms)
    p.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

function live(ctx: AudioContext, engine: Engine): Sound {
  const out = engine.mixer.out.gain
  out.value = 0
  let muted = true
  let heardAt = -1
  let resting = false
  const set = (on: boolean): void => {
    muted = on
    const t = ctx.currentTime
    if (!on) {
      engine.start(t)
      if (ctx.state !== 'running') ctx.resume().catch(nothing)
    }
    out.cancelScheduledValues(t)
    out.setTargetAtTime(on ? 0 : 1, t, on ? 0.02 : 0.05)
  }
  setInterval(
    () =>
      guard(() => {
        if (muted || ctx.state !== 'running') return
        const t = ctx.currentTime
        if (heardAt >= 0 && !resting && t - heardAt > IDLE) {
          resting = true
          engine.rest(t)
        }
        engine.advance(t)
      }),
    250,
  )
  return {
    play: (cue: Cue) =>
      guard(() => {
        if (!muted) engine.play(cue, ctx.currentTime)
      }),
    listen: (ear: Ear) =>
      guard(() => {
        heardAt = ctx.currentTime
        resting = false
        engine.listen(ear, heardAt)
      }),
    mute: (on: boolean) => guard(() => set(on)),
    resume: () => guard(() => set(false)),
  }
}

export const loadSound: LoadSound = async () => {
  let ctx: AudioContext | null = null
  try {
    if (typeof AudioContext === 'undefined') return silent()
    ctx = new AudioContext({ latencyHint: 'interactive' })
    keepAwake(ctx)
    const bank = await within(loadBank(ctx), PATIENCE)
    return live(ctx, new Engine(ctx, bank, { seed: Math.floor(Math.random() * 1e9) }))
  } catch (e) {
    console.warn('sound unavailable:', e)
    ctx?.close().catch(nothing)
    return silent()
  }
}

export async function renderOffline(
  tape: readonly Taped[],
  seconds: number,
  options: EngineOptions = {},
): Promise<AudioBuffer> {
  const length = Math.max(1, Math.ceil((Number.isFinite(seconds) ? seconds : 0) * TAPE_RATE))
  const ctx = new OfflineAudioContext(2, length, TAPE_RATE)
  const engine = new Engine(ctx, await loadBank(ctx), options)
  const events = tape.filter((e) => Number.isFinite(e.t) && e.t < seconds).sort((a, b) => a.t - b.t)
  const first = events.find((e) => e.ear)?.ear
  if (first) engine.listen(first, 0)
  engine.start(0)
  let i = 0
  let clock = 0
  const until = (end: number): void => {
    for (;;) {
      const e = events[i] as Taped | undefined
      const t = e ? Math.max(0, e.t) : Infinity
      if (clock + 0.1 < Math.min(t, end, seconds)) {
        clock += 0.1
        guard(() => engine.advance(clock))
        continue
      }
      if (!e || t >= end) return
      i++
      clock = Math.max(clock, t)
      guard(() => {
        if (e.ear) engine.listen(e.ear, t)
        if (e.cue) engine.play(e.cue, t)
      })
    }
  }
  const chunk = 4
  if (typeof ctx.suspend === 'function') {
    until(chunk)
    for (let from = chunk; from < seconds; from += chunk) {
      const end = from + chunk
      ctx
        .suspend(from - 0.05)
        .then(() => {
          until(end)
          return ctx.resume()
        })
        .catch(() => until(Infinity))
    }
  } else until(Infinity)
  return ctx.startRendering()
}

export const renderTape: RenderTape = (tape, seconds) => renderOffline(tape, seconds)

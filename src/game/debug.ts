import { renderTape } from '../audio/index.ts'
import { createHost } from '../net/host.ts'
import type { Host } from '../net/host.ts'
import { createMirror } from '../net/mirror.ts'
import { createPilot, pilot } from '../sim/pilot.ts'
import { STEP } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import type { Drawing } from '../view/contract.ts'
import { inspect } from '../view/render/index.ts'
import { autopilot } from './game.ts'
import type { Game } from './game.ts'
import * as staging from './staging.ts'
import { TAKE_RULES, TAKES } from './takes.ts'
import { wav } from './tape.ts'

interface Shell {
  hold(on: boolean): void
  play(): void
}

interface Hook {
  game: Game
  staging: typeof staging
  takes: string[]
  hold(on: boolean): void
  start(seed: number, auto?: boolean): void
  take(name: string, seed?: number): number
  live(seed: number, auto?: boolean, rivals?: number): Host
  advance(seconds: number): void
  adjust(drawing: Drawing): Promise<void>
  settle(frames?: number): void
  cost(frames?: number): Record<string, number>
  frame(fps?: number, quality?: number): string
  record(): void
  card(alpha: number): void
  audio(): Promise<string>
  report(): Record<string, number | string>
}

declare global {
  interface Window {
    stillfall?: Hook
  }
}

function title(g: CanvasRenderingContext2D, w: number, h: number, a: number): void {
  const k = Math.min(1, a)
  const e = k * k * (3 - 2 * k)
  g.fillStyle = `rgba(6,8,10,${0.62 * e})`
  g.fillRect(0, 0, w, h)
  g.globalAlpha = e
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#f4f1ea'
  g.font = `800 ${Math.round(h * 0.15)}px Saira, sans-serif`
  g.letterSpacing = `${Math.round(h * (0.03 + 0.012 * (1 - e)))}px`
  g.fillText('STILLFALL', w / 2, h * 0.47)
  g.fillStyle = '#8ff3ff'
  g.font = `600 ${Math.round(h * 0.03)}px Saira, sans-serif`
  g.letterSpacing = `${Math.round(h * 0.012)}px`
  g.fillText('STOP TIME. WALK BETWEEN THE BULLETS.', w / 2, h * 0.6)
  g.letterSpacing = '0px'
  g.globalAlpha = 1
}

function rival(host: Host, ground: Ground, seed: number, now: () => number): () => void {
  const flyer = createPilot(seed)
  const seat = host.enter(`Guest ${seed}`, seed, (bytes) => mirror.take(bytes))
  const mirror = createMirror(ground, now, (bytes) => host.obey(seat, bytes))
  return () => void mirror.step(pilot(mirror.world, flyer, STEP))
}

export function expose(game: Game, canvas: HTMLCanvasElement, shell: Shell): void {
  const out = document.createElement('canvas')
  let run: ((t: number) => void) | null = null
  let card = 0
  let t = 0
  const stepFor = (seconds: number, render: boolean): void => {
    const n = Math.max(1, Math.round(seconds / STEP))
    for (let i = 0; i < n; i++) {
      run?.(t)
      t += STEP
      game.advance(STEP, render && i === n - 1)
    }
  }
  const reset = (): void => {
    run = null
    t = 0
    card = 0
    game.driver = null
    game.auto = null
    game.view.free = null
    game.parts.hud.visible = true
    shell.play()
  }
  window.stillfall = {
    game,
    staging,
    takes: Object.keys(TAKES),
    hold: (on) => shell.hold(on),
    start(seed, auto = true) {
      reset()
      if (auto) autopilot(game, seed)
      game.start(seed, { god: true })
    },
    take(name, seed = 5) {
      reset()
      const take = TAKES[name]
      if (!take) throw Error(`No take ${name}`)
      game.start(seed, TAKE_RULES, take.warm ?? 0)
      const events = game.world.events
      run = take.setup(game, game.world)
      game.world.events = events.filter((e) => e.type === 'kill' || e.type === 'boss')
      game.show.reset(game.world)
      game.show.reveal()
      return take.seconds
    },
    live(seed, auto = true, rivals = 0) {
      reset()
      const { level, field, nav } = game.world
      const host = createHost({ level, field, nav }, seed)
      const seat = host.enter('Anna', seed, (bytes) => mirror.take(bytes))
      const mirror = createMirror(
        { level, field, nav },
        () => t,
        (bytes) => host.obey(seat, bytes),
      )
      for (let i = 0; i < 4; i++) host.step()
      const others = Array.from({ length: rivals }, (_, i) => rival(host, { level, field, nav }, seed + i + 1, () => t))
      mirror.who(host.roster())
      if (auto) autopilot(game, seed)
      game.join(mirror)
      run = () => {
        host.step()
        for (const step of others) step()
      }
      return host
    },
    advance: (s) => stepFor(s, true),
    cost(frames = 120) {
      const gl = game.parts.stage.renderer.getContext()
      const px = new Uint8Array(4)
      const all: number[] = []
      for (let i = 0; i < frames; i++) {
        const t0 = performance.now()
        stepFor(STEP, true)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        all.push(performance.now() - t0)
      }
      all.sort((a, b) => a - b)
      const mean = all.reduce((s, v) => s + v, 0) / all.length
      return {
        mean: +mean.toFixed(2),
        median: +all[frames >> 1].toFixed(2),
        p95: +all[Math.floor(frames * 0.95)].toFixed(2),
      }
    },
    adjust: (drawing) => game.parts.stage.adjust(drawing),
    settle(frames = 6) {
      inspect(game.parts.stage)?.snap()
      for (let i = 0; i < frames; i++) game.parts.stage.draw({ ...game.show.frame, dt: 0, real: 0 })
    },
    frame(fps = 60, quality = 0.92) {
      stepFor(1 / fps, true)
      out.width = canvas.width
      out.height = canvas.height
      const g = out.getContext('2d')
      if (!g) return ''
      g.drawImage(canvas, 0, 0)
      if (!game.view.free || game.view.film) g.drawImage(game.parts.hud.canvas, 0, 0, out.width, out.height)
      if (card > 0) title(g, out.width, out.height, card)
      return out.toDataURL('image/jpeg', quality)
    },
    card(alpha) {
      card = alpha
      game.parts.hud.visible = alpha <= 0
    },
    record() {
      game.tape = []
      game.tapeTime = 0
    },
    async audio() {
      const tape = game.tape ?? []
      game.tape = null
      return wav(await renderTape(tape, game.tapeTime))
    },
    report: () => ({
      ...game.parts.stage.report(),
      ...inspect(game.parts.stage)?.exposure(),
      score: game.world.score.join(':'),
      kills: game.world.player.kills,
      bullets: game.world.bullets.length,
    }),
  }
}

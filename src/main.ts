import { loadSound } from './audio/index.ts'
import { firstKey } from './binds.ts'
import { expose } from './game/debug.ts'
import { bothHands } from './game/carry.ts'
import { autopilot, createGame, SILENT } from './game/game.ts'
import type { Game } from './game/game.ts'
import { hostSeed, tell } from './game/host.ts'
import { createKeyMenu } from './game/keymenu.ts'
import { createLock } from './game/lock.ts'
import { loadSettings, saveSettings } from './game/settings.ts'
import type { World } from './sim/types.ts'
import { prepare } from './sim/world.ts'
import { loadArms } from './view/arms/index.ts'
import { loadGadgets } from './view/gadgets/index.ts'
import { loadEffects } from './view/fx/index.ts'
import { createHud } from './view/hud/hud.ts'
import { createStage } from './view/render/index.ts'
import { loadSoldiers } from './view/soldiers/index.ts'
import { loadWorld } from './view/world/index.ts'

interface Arcade {
  score?(value: number, options: { unit: 'pts'; board: string; checkpoint: boolean }): unknown
  ready?(): unknown
}

declare global {
  interface Window {
    OWA?: Arcade
  }
}

function find<T extends Element>(id: string, type: new () => T): T {
  const el = document.getElementById(id)
  if (!(el instanceof type)) throw Error(`The page has no #${id}`)
  return el
}

const params = new URLSearchParams(location.search)
const debug = params.has('debug') || params.has('film')
const muted = debug || params.has('autoplay')
const settings = loadSettings()
if (params.has('mute')) settings.sound = false
const fill = find('fill', HTMLElement)
const status = find('status', HTMLElement)
const canvas = find('game', HTMLCanvasElement)
const screen = (name: string): void => {
  document.body.dataset.screen = name
}
const progress = (share: number, text?: string): void => {
  fill.style.width = `${Math.round(share * 100)}%`
  if (text) status.textContent = text
}

function report(points: number, final: boolean): void {
  if (debug || points < 1) return
  try {
    window.OWA?.score?.(points, { unit: 'pts', board: 'score', checkpoint: !final })
  } catch (e) {
    console.warn('The score was not sent', e)
  }
}

function summary(w: World, won: boolean): void {
  document.body.classList.toggle('lost', !won)
  find('outcome', HTMLElement).textContent = won ? 'Victory' : 'Defeat'
  find('verdict', HTMLElement).textContent = `Survey ${w.score[0]} : ${w.score[1]} Custodians`
  find('points', HTMLElement).textContent = w.points.toLocaleString('en-US')
  const rows: [string, string][] = [
    ['Kills', String(w.player.kills)],
    ['Deaths', String(w.player.deaths)],
    ['Accuracy', `${w.stats.shots ? Math.round((100 * w.stats.hits) / w.stats.shots) : 0}%`],
    ['Headshots', String(w.stats.heads)],
    ['Longest', `${w.stats.longest} m`],
    ['Best streak', String(w.stats.best)],
  ]
  find('stats', HTMLElement).replaceChildren(
    ...rows.map(([k, v]) => {
      const d = document.createElement('div')
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = k
      dd.textContent = v
      d.append(dt, dd)
      return d
    }),
  )
}

async function boot(): Promise<void> {
  const stage = createStage(canvas)
  const font = new FontFace('Saira', `url(${import.meta.env.BASE_URL}ui/saira.woff2)`, {
    weight: '400 900',
    stretch: '75% 100%',
  })
  const fonts = font
    .load()
    .then((f) => document.fonts.add(f))
    .catch(() => undefined)
  progress(0.05)
  const world = await loadWorld(stage.renderer, stage.scene, (s) => progress(0.05 + s * 0.6))
  progress(0.68, 'Arming squads')
  const ground = prepare(world.level)
  const [soldiers, arms, gadgets, fx] = await Promise.all([
    loadSoldiers(stage.scene, world),
    loadArms(stage.scene, world),
    loadGadgets(stage.scene, world),
    loadEffects(stage.renderer, stage.scene, world),
    fonts,
  ])
  progress(0.9, 'Waking the storm')
  stage.attach(world, bothHands(arms, gadgets))
  const hud = createHud(find('hud', HTMLCanvasElement), world.level)
  const game = createGame(ground, { stage, world, soldiers, arms, gadgets, fx, hud, sound: SILENT })

  const resize = (): void => {
    const w = Math.max(1, innerWidth)
    const h = Math.max(1, innerHeight)
    const cap = Math.min(devicePixelRatio, Math.sqrt((2560 * 1440) / (w * h)))
    const ratio = debug ? 1 : Math.max(0.5, cap) * settings.scale
    stage.resize(w, h, ratio)
    hud.resize(w, h, Math.min(devicePixelRatio, 2))
  }
  resize()
  addEventListener('resize', resize)

  const rawSeed = params.get('seed')
  let seed = rawSeed && Number.isFinite(Number(rawSeed)) ? Number(rawSeed) : Math.floor(Math.random() * 1e9)
  let state: 'title' | 'play' | 'pause' | 'over' = 'title'
  let soundAsked = false
  const applySound = (): void => {
    game.parts.sound.mute(muted || !settings.sound || state === 'pause')
  }
  const wake = (): void => {
    if (muted || !settings.sound) return
    if (soundAsked) {
      game.parts.sound.resume()
      return
    }
    soundAsked = true
    loadSound().then(
      (s) => {
        game.parts.sound = s
        s.resume()
        applySound()
        if (state === 'play') s.play({ type: 'ui', name: 'start' })
      },
      (e: unknown) => console.warn('No sound', e),
    )
  }

  const tally = (): { points: number; kills: number; heads: number } => ({
    points: game.world.points,
    kills: game.world.player.kills,
    heads: game.world.stats.heads,
  })
  const go = (next: typeof state): void => {
    state = next
    screen(next)
    tell({ type: 'screen', screen: next })
    game.input.clear()
    applySound()
  }
  const lock = createLock(canvas, () => {
    if (state === 'play' && !game.auto) go('pause')
  })
  let hints = 0
  let taught = false
  let shown = false
  const begin = (): void => {
    wake()
    const use = hostSeed() || seed++
    game.start(use, { cinema: settings.cine })
    tell({ type: 'start', seed: use })
    game.input.sensitivity = settings.sens
    go('play')
    if (!game.auto) lock.take()
    game.parts.sound.play({ type: 'ui', name: 'start' })
    hints = 0
  }

  game.onEvent = (e) => {
    if (game.attract) return
    if (e.type === 'score') tell({ type: 'score', ...tally() })
    if (e.type === 'over') {
      tell({ type: 'end', ...tally(), won: e.won })
      report(game.world.points, true)
      summary(game.world, e.won)
      setTimeout(() => {
        if (game.world.over && state === 'play') {
          lock.drop()
          go('over')
        }
      }, 2500)
    }
    if (e.type === 'kill' && e.kill.by === game.world.player.id) report(game.world.points, false)
    if (e.type === 'slow' && e.on) taught = true
    if (e.type === 'throw') shown = true
    if (e.type === 'cinema' && e.on) game.input.lower()
  }

  find('go', HTMLButtonElement).onclick = begin
  find('again', HTMLButtonElement).onclick = begin
  find('resume', HTMLButtonElement).onclick = () => {
    wake()
    if (game.world.over) {
      go('over')
      return
    }
    go('play')
    lock.take()
  }
  find('quit', HTMLButtonElement).onclick = () => {
    if (!game.world.over) tell({ type: 'end', ...tally(), won: false })
    game.lobby(seed++)
    go('title')
  }
  const bind = (id: 'sens' | 'scale' | 'cine' | 'sound'): void => {
    const el = find(id, HTMLInputElement)
    const v = settings[id]
    if (typeof v === 'boolean') el.checked = v
    else el.value = String(v)
    el.onchange = () => {
      if (id === 'sens' || id === 'scale') settings[id] = Number(el.value)
      else settings[id] = el.checked
      game.input.sensitivity = settings.sens
      game.world.rules.cinema = settings.cine
      saveSettings(settings)
      wake()
      applySound()
      resize()
    }
  }
  for (const id of ['sens', 'scale', 'cine', 'sound'] as const) bind(id)
  const applyKeys = (): void => {
    game.input.bind(settings.binds)
    game.input.aimMode = settings.aim
    game.input.wheelSwap = settings.wheel
    hud.keys.slow = firstKey(settings.binds, 'slow')
    hud.keys.reload = firstKey(settings.binds, 'reload')
  }
  applyKeys()
  const menu = createKeyMenu(settings, () => {
    applyKeys()
    saveSettings(settings)
  })

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey || menu.open) return
    if (state === 'title' && (e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
      e.preventDefault()
      begin()
      return
    }
    if (state !== 'play') return
    if (e.code === 'Escape' || e.code === 'KeyP') {
      lock.drop()
      go('pause')
      return
    }
    if (e.code === 'KeyM' && !e.repeat) {
      settings.sound = !settings.sound
      find('sound', HTMLInputElement).checked = settings.sound
      saveSettings(settings)
      wake()
      applySound()
      return
    }
    if (game.input.press(e.code)) e.preventDefault()
  })
  addEventListener('keyup', (e) => game.input.release(e.code))
  addEventListener('blur', () => game.input.clear())
  canvas.addEventListener('mousedown', (e) => {
    if (state !== 'play') return
    e.preventDefault()
    if (!lock.on && !lock.free && !debug) {
      lock.take()
      return
    }
    game.input.press(`Mouse${e.button}`)
  })
  addEventListener('mouseup', (e) => game.input.release(`Mouse${e.button}`))
  addEventListener('mousemove', (e) => {
    if (state !== 'play' || !(lock.on || lock.free)) return
    if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500 || game.world.cinema) return
    game.input.look(e.movementX, e.movementY, game.show.rig.zoom)
  })
  let wheelAt = 0
  addEventListener(
    'wheel',
    (e) => {
      if (state !== 'play' || Math.abs(e.deltaY) < 4 || e.timeStamp - wheelAt < 250) return
      wheelAt = e.timeStamp
      game.input.wheel(e.deltaY)
    },
    { passive: true },
  )
  addEventListener('contextmenu', (e) => e.preventDefault())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'play' && !game.auto && !debug) {
      lock.drop()
      go('pause')
    }
  })

  const teach = (g: Game): void => {
    const t = g.world.clock
    if (!g.auto && !shown && t > 11) {
      shown = true
      const b = settings.binds
      hud.hint(`New: press ${firstKey(b, 'slot4')} for the saw launcher, ${firstKey(b, 'slot5')} to throw tools.`)
    }
    if (g.auto || taught) return
    if (hints === 0 && t > 4) {
      hints = 1
      hud.hint(`Press ${hud.keys.slow} to stop time. Kills recharge it.`)
    } else if (hints === 1 && t > 30) {
      hints = 2
      hud.hint('In stopped time you can dodge rounds, or shoot them out of the air.')
    }
  }

  if (params.has('autoplay')) {
    autopilot(game, seed)
    game.start(seed, { god: params.has('god') })
    go('play')
  } else {
    game.lobby(seed++)
  }
  game.frame(1 / 60)
  progress(1)
  if (state === 'title') go('title')
  try {
    window.OWA?.ready?.()
  } catch (e) {
    console.warn(e)
  }

  let held = false
  if (debug)
    expose(game, canvas, {
      hold: (on) => (held = on),
      play: () => go('play'),
    })

  let last = performance.now()
  const loop = (now: number): void => {
    requestAnimationFrame(loop)
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    if (held || state === 'pause') return
    game.frame(dt)
    if (state === 'play') {
      teach(game)
      const w = game.world
      const p = w.player
      const d = document.body.dataset
      d.shots = String(w.stats.shots)
      d.slot = String(p.slot)
      d.slow = w.slowing ? '1' : '0'
      d.aim = p.aim > 0.5 ? '1' : '0'
      d.at = `${p.pos[0].toFixed(1)},${p.pos[2].toFixed(1)}`
    }
  }
  requestAnimationFrame(loop)
}

boot().catch((e: unknown) => {
  console.error(e)
  screen('load')
  status.textContent = `Stillfall could not start: ${e instanceof Error ? e.message : String(e)}`
  document.body.dataset.error = '1'
})

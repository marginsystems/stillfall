import { loadSound } from './audio/index.ts'
import { firstKey, isBound } from './binds.ts'
import { account, feedback, ready, report, session, trialSession } from './game/arcade.ts'
import { createDoor } from './game/armory.ts'
import { closestFirst } from './game/closest.ts'
import { expose } from './game/debug.ts'
import { bothHands } from './game/carry.ts'
import { autopilot, createGame, SILENT } from './game/game.ts'
import type { Game } from './game/game.ts'
import { hostSeed, tell } from './game/host.ts'
import { createLate } from './game/late.ts'
import type { Piece } from './game/late.ts'
import { createLock } from './game/lock.ts'
import { CALL, createOffer, wordsOf } from './game/offer.ts'
import { createOnline, dialSocket } from './game/online.ts'
import { rifleNow, outfitNow, SHELF } from './game/outfit.ts'
import { createPace } from './game/pace.ts'
import { piecesOf } from './game/pieces.ts'
import { levelNow, progress as career } from './game/progress.ts'
import { createVisit, sendVisit } from './game/report.ts'
import { applyGraphics, createRate } from './game/graphics.ts'
import { beenHere, loadSettings, saveSettings } from './game/settings.ts'
import { byHand } from './game/swing.ts'
import { createTrim, reined } from './game/trim.ts'
import { createClock } from './loop.ts'
import type { Told } from './net/messages.ts'
import { isCharged } from './sim/bubble.ts'
import { PLAIN } from './sim/fittings.ts'
import type { Kit } from './sim/fittings.ts'
import { needOf, worth } from './sim/ladder.ts'
import { WEAPONS } from './sim/weapons.ts'
import { prepare } from './sim/world.ts'
import type { Ground } from './sim/world.ts'
import { HELD } from './view/arms/feel.ts'
import { gunFile, HANDS_FILE, loadArms, SCOPES_FILE } from './view/arms/index.ts'
import { lineRests } from './view/assets.ts'
import { mintBadge } from './view/badge/index.ts'
import { createBacklog } from './view/render/backlog.ts'
import { drawn, inGroups } from './view/render/ready.ts'
import type { Arms, WorldView } from './view/contract.ts'
import { createExchange } from './view/exchange.ts'
import { loadGadgets } from './view/gadgets/index.ts'
import { loadEffects } from './view/fx/index.ts'
import { LAMPS } from './view/fx/light.ts'
import { createHud } from './view/hud/hud.ts'
import { loadModel, sharpen, sharpenAtOnce } from './view/models.ts'
import { createStage } from './view/render/index.ts'
import { loadSoldiers } from './view/soldiers/index.ts'
import { loadWorld } from './view/world/index.ts'
import { createDial } from './ui/dial.ts'
import { find, nextFrame, spread } from './ui/dom.ts'
import { createEarly } from './ui/early.ts'
import { createBoard } from './ui/flaps.ts'
import { createLiveSign } from './ui/live.ts'
import { createRoster, welcome } from './ui/muster.ts'
import { createNotes } from './ui/notes.ts'
import { createOptions } from './ui/options.ts'
import { createRanks } from './ui/ranks.ts'
import { createResult } from './ui/result.ts'
import { createRise } from './ui/rise.ts'
import { createScreens, springy } from './ui/screens.ts'
import type { Sheet } from './ui/screens.ts'
import { createSheets, offerFeedback } from './ui/sheets.ts'
import { standby, touchOnly } from './ui/standby.ts'
import { createTips } from './ui/tips.ts'
import { createWords } from './ui/words.ts'
import { KEY as UPDATE_KEY, offerUpdate } from './ui/update.ts'
import { createVeil } from './ui/veil.ts'

const SETTLE_MS = 560
const MOST_PIXELS = 2560 * 1440
const LEAST_PIXELS = 960 * 540
const BLINK = 1e-4
const LOST_FOR = 12
const PAINT_MS = 3500
const NEARLY_MS = 2000
const KNOWN_MS = 1500
const FIRST_MS = 8000

const params = new URLSearchParams(location.search)
const debug = params.has('debug') || params.has('film')
const muted = debug || params.has('autoplay')
const whole = muted && !params.has('late')
const returning = beenHere()
const settings = loadSettings()
if (params.has('mute')) settings.sound = false
const unable = !debug && touchOnly((query) => matchMedia(query).matches)
const dial = createDial()
const tips = unable ? null : createTips(find('tip', HTMLElement), settings.binds)
const WORDS = {
  parts: 'Loading soldiers and weapons',
  first: 'Drawing the first frame',
  join: 'Joining the live match',
}
const say = createWords(find('status', HTMLElement), Object.values(WORDS))
const canvas = find('game', HTMLCanvasElement)
const visit = createVisit()
if (!muted) sendVisit(visit, window)
const screen = (name: string): void => {
  document.body.dataset.screen = name
}
const progress = (share: number, next: number, text?: string): void => {
  dial.turn(share, next)
  if (text) say(text)
}

const handlers = {
  change: (): void => undefined,
  heard: (_told: Told): void => undefined,
  lost: (): void => undefined,
  kit: (): Kit => PLAIN,
}
const lock = createLock(canvas, () => handlers.lost())
const waiting = {
  take: (): void => {
    visit.early(true)
    lock.take()
  },
  drop: (): void => {
    visit.early(false)
    lock.drop()
  },
}
const early = unable || debug || params.has('autoplay') ? null : createEarly(find('early', HTMLElement), waiting)
if (early) handlers.lost = early.drop
const online = createOnline({
  session,
  dial: dialSocket,
  after(seconds, run) {
    const timer = setTimeout(run, seconds * 1000)
    return () => clearTimeout(timer)
  },
  now: () => performance.now() / 1000,
  change: () => handlers.change(),
  heard: (told) => handlers.heard(told),
  wishes: () => ({ solo: career.solo, look: settings.look, ...handlers.kit() }),
})
if (!unable) online.start()

const score = (points: number, final: boolean): void => {
  if (!debug) report(points, final)
}

async function wait(): Promise<void> {
  await standby(dial, SETTLE_MS)
  screen('title')
  visit.at('light')
  visit.mark('ready')
  tell({ type: 'screen', screen: 'title' })
  ready()
}

async function boot(): Promise<void> {
  const stage = createStage(canvas)
  stage.renderer.debug.checkShaderErrors = debug
  const minted = mintBadge(stage.renderer)
  canvas.style.visibility = 'hidden'
  const fonts = Promise.all([
    document.fonts.load('600 20px Saira', 'STILLFALL'),
    document.fonts.load('700 semi-condensed 40px Archivo', 'STILLFALL'),
  ]).catch(() => undefined)
  progress(0.04, 0.08)
  let share = 0
  let parts = 0
  const turn = (text?: string): void => {
    const now = 0.05 + share * 0.5 + parts * 0.085
    progress(now, now + 0.04, text)
  }
  let letOthers = (): void => undefined
  const arrived = new Promise<void>((done) => (letOthers = done))
  const exchange = debug && whole ? undefined : createExchange(stage.renderer)
  const town = loadWorld(stage.renderer, stage.scene, {
    exchange,
    arrived: () => {
      turn(WORDS.parts)
      letOthers()
    },
    progress: (s) => {
      share = s
      turn()
    },
  })
  const part = async <T>(load: () => Promise<T>): Promise<T> => {
    await arrived
    const done = await load()
    stage.prime(LAMPS)
    parts++
    turn()
    return done
  }
  const stand = async (): Promise<[WorldView, Ground]> => {
    const view = await town
    stage.prime(LAMPS)
    return [view, prepare(view.level)]
  }
  const scoped = Object.values(outfitNow()).some((fit) => fit?.optic)
  const weapons = async (): Promise<Arms> => {
    const [made] = await Promise.all([loadArms(stage.scene, town, whole), scoped ? loadModel(SCOPES_FILE) : null])
    if (scoped) await made.scopes?.()
    return made
  }
  const people = part(() => loadSoldiers(stage.scene, town, whole))
  const guns = part(weapons)
  const tools = part(() => loadGadgets(stage.scene, town, whole))
  const loading = Promise.all([
    stand(),
    people,
    guns,
    tools,
    part(() => loadEffects(stage.renderer, stage.scene, town)),
    minted,
    fonts,
  ])
  const lateParts = Promise.all([people, guns, tools]).then(([s, a, g]) => ({ soldiers: s, arms: a, gadgets: g }))
  let sharper = (_piece: Piece): void => undefined
  const late = createLate(whole ? [] : piecesOf(lateParts, rifleNow()), (piece) => sharper(piece))
  void arrived.then(lineRests).then(() => {
    performance.mark('late')
    late.begin()
  })
  const [[world, ground], soldiers, arms, gadgets, fx, badge] = await loading
  if (!exchange) await sharpenAtOnce()
  progress(0.9, 0.92, WORDS.first)
  await nextFrame()
  stage.attach(world, bothHands(arms, gadgets))
  const hud = createHud(find('hud', HTMLCanvasElement), world.level)
  const game = createGame(
    ground,
    { stage, world, soldiers, arms, gadgets, fx, hud, badge, sound: SILENT },
    {
      has: (id) => late.has(id),
      want(id) {
        late.want(id)
        hud.hint(`The ${id === 'lob' ? 'grenade' : WEAPONS[id].name} is still on its way.`)
      },
    },
  )
  online.settle(ground)
  handlers.kit = () => game.wish
  game.onWear = (wanted, worn) => {
    online.wear(wanted)
    visit.wear(worn.outfit)
    late.want(worn.rifle)
  }
  const sign = createLiveSign()
  const update = offerUpdate(window.OWA?.update, () => saveSettings(settings))

  const screens = createScreens()
  const veil = createVeil()
  const name = createBoard(find('name', HTMLElement), { cells: 9, least: 5, ratio: 1.5 })
  const held = createBoard(find('held', HTMLElement), { cells: 6, least: 2, ratio: 1.48 })
  const result = createResult()
  const roster = createRoster(settings, {
    level: levelNow,
    save: () => saveSettings(settings),
    wear: (look) => game.become(look),
    show: (look) => game.muster.show(look),
    back: () => go('title'),
    sound: (cue) => game.parts.sound.play({ type: 'ui', name: cue }),
  })
  game.become(roster.worn)
  const notes = createNotes(settings, returning, () => saveSettings(settings))
  for (const id of ['go', 'resume', 'again']) springy(find(id, HTMLButtonElement))

  const offer = createOffer({ account: account(), now: () => performance.now() / 1000 })
  const trim = createTrim()
  const rate = find('rate', HTMLOutputElement)
  const counted = createRate()
  const backlog = createBacklog(stage.renderer.getContext() as WebGL2RenderingContext)
  let leastShare = 1
  const resizeStage = (w: number, h: number): void => {
    const most = Math.min(devicePixelRatio, Math.sqrt(MOST_PIXELS / (w * h)))
    const ratio = debug ? 1 : Math.max(0.5, most) * settings.scale
    leastShare = Math.min(1, Math.sqrt(LEAST_PIXELS / (w * h)) / ratio)
    stage.resize(w, h, ratio * Math.max(trim.share, leastShare))
  }
  const picture = (dt: number): void => {
    game.frame(dt)
    backlog.add()
  }
  const resize = (): void => {
    const w = Math.max(1, innerWidth)
    const h = Math.max(1, innerHeight)
    resizeStage(w, h)
    backlog.hurry()
    hud.resize(w, h, Math.min(devicePixelRatio, 2))
    for (const board of [name, held, result, roster]) board.fit()
    still()
  }
  const still = (): void => {
    if (state === 'pause') picture(BLINK)
  }
  const adorn = (): void => {
    rate.classList.toggle('on', settings.graphics.rate)
    applyGraphics(settings.graphics, trim.ease, stage, game.show.rig).then(still, console.error)
  }

  const rawSeed = params.get('seed')
  let seed = rawSeed && Number.isFinite(Number(rawSeed)) ? Number(rawSeed) : Math.floor(Math.random() * 1e9)
  let state: 'title' | 'muster' | 'play' | 'pause' | 'over' = 'title'
  let named = false
  let leaving = false
  let joining = false
  let live = false
  let alone = false
  let offered = false
  let lost = 0
  let began = 0
  let chain = 0
  resize()
  adorn()
  addEventListener('resize', resize)
  let soundAsked = false
  let visiting = false
  const applySound = (): void => {
    game.parts.sound.mute(muted || !settings.sound || (state === 'pause' && !visiting))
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
  const go = (next: typeof state, delay = 0): void => {
    const was = state
    state = next
    showCareer()
    if (next !== 'play') online.rest()
    find('goeson', HTMLElement).hidden = !live
    screen(next)
    visit.at(next === 'muster' ? 'title' : next)
    update.fight(next === 'play')
    tell({ type: 'screen', screen: next })
    hud.climb.release()
    game.input.clear()
    applySound()
    if (was === 'muster') game.muster.leave()
    if (next === 'title') roster.sign()
    if (next === 'play') notes.hush()
    screens.show(next === 'play' || visiting ? null : next, delay)
    if (next === 'title' && !named) {
      named = true
      name.show('STILLFALL', delay + 120)
      notes.tell()
    }
    if (next === 'title' && was === 'muster') {
      name.take(roster.board.roll)
      name.show('STILLFALL')
    }
    if (next === 'muster') {
      roster.board.take(name.roll)
      roster.play()
      game.muster.enter(roster.worn)
    }
    if (next === 'pause') {
      held.blank()
      held.show('PAUSED', 90)
    }
    if (next === 'over')
      result.play(() => {
        if (state === 'over') game.parts.sound.play({ type: 'ui', name: 'flap' })
      })
  }
  const door = createDoor({
    renderer: stage.renderer,
    arms,
    gadgets: gadgets.root,
    async bring() {
      await Promise.all([gadgets.bring(), ...HELD.map((id) => arms.bring(id))])
      await Promise.all(SHELF.map((id) => sharpenAtOnce(gunFile(id))))
    },
    buttons: document.querySelectorAll<HTMLButtonElement>('[data-armory]'),
    wake,
    free: () => state !== 'play' && !leaving && !joining,
    wear: (outfit, level, rifle) => game.wear(outfit, level, rifle),
    polish: (finishes) => game.polish(finishes),
    rank: (level) => game.rank(level),
    progress: () => {
      const { level, points } = career
      return { level, points, from: needOf(level), to: needOf(level + 1) }
    },
    click: () => game.parts.sound.play({ type: 'ui', name: 'click' }),
    over(work) {
      if (door.open) door.step(BLINK)
      else game.frame(BLINK)
      backlog.add()
      veil.over(canvas, work)
    },
    show(open) {
      visiting = open
      applySound()
      screens.show(open || state === 'play' ? null : state)
    },
    back: () => picture(BLINK),
  })
  let hints = 0
  const taught = new Set<boolean>()
  let reminded = 0
  let shown = false
  const leave = (work: () => void): void => {
    if (leaving) return
    leaving = true
    dial.open()
    screens.show(null)
    picture(BLINK)
    veil.over(canvas, () => {
      leaving = false
      work()
    })
  }
  const applyMouse = (): void => {
    game.input.sensitivity = settings.sens
    game.input.aimSensitivity = settings.aimSens
  }
  const deployed = (use: number): void => {
    hud.climb.start(career.points)
    tell({ type: 'start', seed: use })
    applyMouse()
    go('play')
    game.parts.sound.play({ type: 'ui', name: 'start' })
    began = game.world.real
    visit.mark('play')
    if (live) visit.mark('online')
    hints = 0
    chain = 0
  }
  const solo = (note = ''): void =>
    leave(() => {
      const use = hostSeed() || seed++
      live = offered = false
      game.start(use, { cinema: settings.cine })
      deployed(use)
      handlers.change()
      if (note) hud.hint(note)
    })
  const stay = (): void => {
    online.join()
    go('play')
    handlers.change()
  }
  const enter = (): void => {
    joining = true
    say(WORDS.join)
    screens.show(null)
    online.enter((there) => {
      joining = false
      const { mirror } = online
      if (!there || !mirror) return live ? stay() : solo('The live match did not answer. These are bots.')
      leave(() => {
        live = true
        lost = 0
        game.join(mirror)
        deployed(0)
        handlers.change()
      })
    })
  }
  const deploy = (): void => {
    if (!alone && (online.open || online.standing === 'reaching')) enter()
    else solo(!alone && online.standing === 'lost' ? 'The live match is out of reach. These are bots.' : '')
  }
  let press = 0
  const begin = (): void => {
    if (leaving || joining) return
    wake()
    if (!game.auto) lock.take()
    if (late.done) return deploy()
    joining = true
    screens.show(null)
    const mine = ++press
    void late.settle(NEARLY_MS).then(() => {
      if (!joining || mine !== press) return
      joining = false
      deploy()
    })
  }
  const home = (): void =>
    leave(() => {
      live = false
      lock.drop()
      game.lobby(seed++)
      go('title')
      handlers.change()
    })
  const halt = (): void => {
    lock.drop()
    go('pause')
  }
  const sheet = (on: Sheet | null): void => {
    screens.show(on ?? (state === 'play' ? null : state))
  }
  const ranks = createRanks((on) => sheet(on ? 'ranking' : null))
  offerFeedback(feedback())
  const sheets = createSheets((open) => {
    options.attend(open === 'settings')
    if (open === 'notes') notes.hush()
    notes.date()
    sheet(open)
  })
  const rankings = (): void => {
    ranks.show(online.open)
    online.ask()
  }
  const keep = (): void => {
    lock.drop()
    offer.take(() => hud.hint('The browser blocked the new tab. Try the link on the pause screen.'))
  }
  const rise = createRise(keep)
  let news = ''
  const fitOut = (): void => {
    news = door.refresh() || news
    if (!news || state !== 'play') return
    hud.hint(news)
    news = ''
  }
  const showCareer = (): void => {
    rise.show(career.points, online.open, offer.guest)
    fitOut()
  }
  const dress = (): void => {
    game.become(roster.worn)
    roster.sign()
  }
  career.rose = (level, before) => {
    dress()
    offer.rose()
    hud.climb.points = career.points
    hud.rise(level, live, welcome(before, level))
    fitOut()
    game.parts.sound.play({ type: 'ui', name: 'streak' })
  }
  handlers.heard = (told) => {
    if (told.t === 'rest' && live && state === 'play') halt()
    if (told.t === 'progress' && live) career.take(told.points)
    if (told.t === 'ranking') ranks.fill(told, offer.guest)
    if (told.t !== 'me') return
    career.greet(told.points)
    dress()
    visit.grow(levelNow(), career.points, true)
    offer.learn(told.guest)
    if (state !== 'play') showCareer()
  }
  if (online.me) handlers.heard(online.me)
  const arcade = account()
  if (arcade) {
    arcade.onchange = ({ name: who }) => {
      offer.learn(false)
      visit.offer(true)
      showCareer()
      hud.hint(`Signed in as ${who ?? 'yourself'}. Your level stays with you.`)
      void online.sign()
    }
    arcade.status().then(
      ({ ask }) => {
        if (ask) offer.learn(true)
        if (state !== 'play') showCareer()
      },
      (e: unknown) => console.warn('The account is unknown', e),
    )
  }
  handlers.change = () => {
    const { open, people, code, standing } = online
    sign.show({ open, people, code, inside: live, reaching: standing === 'reaching', lost: standing === 'lost' })
    if (live) hud.notice(open ? '' : 'Connection lost. Trying to reach the match again.')
    if (open && !live && !alone && !offered && state === 'play') {
      offered = true
      hud.hint('The live match is open again. Press J to join it.')
    }
    if (live && standing === 'refused' && state !== 'title') home()
  }
  handlers.change()

  game.onEvent = (e) => {
    if (game.attract) return
    visit.hear(e, game.world.player.id)
    if (e.type === 'over' || (e.type === 'death' && e.id === game.world.player.id)) update.remind()
    if (e.type === 'score') tell({ type: 'score', ...tally() })
    if (e.type === 'over') {
      tell({ type: 'end', ...tally(), won: e.won })
      score(game.world.points, true)
      if (live) return
      result.write(game.world, e.won, chain)
      spread(screens.behind('over', () => result.needs()))
      setTimeout(() => {
        if (game.world.over && state === 'play') {
          lock.drop()
          go('over')
        }
      }, 2500)
    }
    if (e.type === 'kill' && e.kill.by === game.world.player.id) score(game.world.points, false)
    if (!live && !debug) career.gain(worth(e, game.world.player.id))
    if (e.type === 'death' && e.id === game.world.player.id) {
      if (live && !taught.has(live) && reminded < 3 && isCharged(game.world, game.world.player)) {
        reminded++
        hud.hint(`Your time bubble was ready. Press ${hud.keys.slow} when shots come in: near you they crawl.`)
      }
      offer.died()
      if (offer.on) visit.offer(false)
      hud.climb.offer = offer.on ? { ...CALL, words: wordsOf(levelNow(), career.points) } : null
    }
    if (e.type === 'chain') chain = Math.max(chain, e.count)
    if (e.type === 'slow' && e.on && e.id === game.world.player.id) taught.add(live)
    if (e.type === 'throw') shown = true
    if (e.type === 'cinema' && e.on) game.input.lower()
  }

  const choose = (byOneself: boolean): void => {
    alone = byOneself
    if (joining && byOneself) {
      joining = false
      online.rest()
    }
    begin()
  }
  find('go', HTMLButtonElement).onclick = () => choose(false)
  find('solo', HTMLButtonElement).onclick = () => choose(true)
  const each = (mark: string, work: () => void): void => {
    for (const button of document.querySelectorAll<HTMLButtonElement>(`[${mark}]`)) button.onclick = work
  }
  each('data-live', () => choose(false))
  each('data-ranking', rankings)
  find('again', HTMLButtonElement).onclick = begin
  find('cast', HTMLButtonElement).onclick = () => {
    if (leaving || joining) return
    wake()
    roster.prepare()
    go('muster')
  }
  find('resume', HTMLButtonElement).onclick = () => {
    if (leaving || joining) return
    wake()
    if (live) {
      lock.take()
      if (online.open) enter()
      else stay()
      return
    }
    if (game.world.over) {
      go('over')
      return
    }
    go('play')
    lock.take()
  }
  find('quit', HTMLButtonElement).onclick = () => {
    if (!game.world.over) tell({ type: 'end', ...tally(), won: false })
    if (live) score(game.world.points, true)
    home()
  }
  const applySettings = (): void => {
    applyMouse()
    if (!live) game.world.rules.cinema = settings.cine
    saveSettings(settings)
    wake()
    applySound()
  }
  const applyKeys = (): void => {
    game.input.bind(settings.binds)
    game.input.aimMode = settings.aim
    game.input.wheelSwap = settings.wheel
    hud.keys.slow = firstKey(settings.binds, 'slow')
    hud.keys.stop = firstKey(settings.binds, 'stop')
    hud.keys.reload = firstKey(settings.binds, 'reload')
    hud.keys.breath = firstKey(settings.binds, 'sprint').toUpperCase()
    for (const k of ['frag', 'second', 'change'] as const) hud.pouch[k] = firstKey(settings.binds, k)
    hud.pouch.chosen = () => game.input.second
    update.key(!isBound(settings.binds, UPDATE_KEY))
  }
  applyKeys()
  const options = createOptions(settings, stage.counts(), {
    play: applySettings,
    picture() {
      applySettings()
      adorn()
      resize()
    },
    keys() {
      applyKeys()
      saveSettings(settings)
    },
  })

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey) return
    if (state !== 'play' && e.code === UPDATE_KEY && !isBound(settings.binds, UPDATE_KEY)) {
      update.take()
      return
    }
    if (visiting) return
    if (ranks.open || sheets.open) {
      if (e.code !== 'Escape') return
      e.preventDefault()
      ranks.close()
      sheets.close()
      return
    }
    if (state === 'muster') {
      roster.press(e)
      return
    }
    const other = e.target instanceof HTMLButtonElement && e.target.id !== 'go'
    if (state === 'title' && !other && (e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
      e.preventDefault()
      choose(false)
      return
    }
    if (state !== 'play') return
    if (e.code === 'Escape' || e.code === 'KeyP') {
      halt()
      return
    }
    if (e.code === 'Enter' && hud.climb.offer) {
      if (!e.repeat) hud.climb.press()
      return
    }
    if (e.code === 'KeyL' && live && game.world.over) {
      halt()
      rankings()
      return
    }
    if (e.code === 'KeyM' && !e.repeat) {
      settings.sound = !settings.sound
      options.sound(settings.sound)
      saveSettings(settings)
      wake()
      applySound()
      return
    }
    if (game.input.press(e.code)) e.preventDefault()
    else if (e.code === UPDATE_KEY) update.take()
    else if (e.code === 'KeyJ' && !live && online.open) choose(false)
  })
  addEventListener('keyup', (e) => {
    if (e.code === 'Enter') hud.climb.release()
    game.input.release(e.code)
  })
  addEventListener('blur', () => {
    hud.climb.release()
    game.input.clear()
  })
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
  let last = performance.now()
  addEventListener('mousemove', (e) => {
    if (state !== 'play' || !(lock.on || lock.free) || game.world.cinema) return
    if (!byHand(e.movementX, e.movementY, performance.now() - last, lock.raw)) return
    game.input.look(e.movementX, e.movementY, game.show.rig.zoom, game.world.player.aim)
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
    if (document.hidden && state === 'play' && !game.auto && !debug) halt()
  })

  const teach = (g: Game): void => {
    const t = live ? g.world.real - began : g.world.clock
    if (!g.auto && !shown && t > 11) {
      shown = true
      const b = settings.binds
      hud.hint(`New: press ${firstKey(b, 'slot4')} for the saw launcher, ${firstKey(b, 'slot5')} to throw tools.`)
    }
    if (g.auto || taught.has(live)) return
    if (hints === 0 && t > 4) {
      hints = 1
      hud.hint(
        live
          ? `Under fire? Press ${hud.keys.slow} for a time bubble. It slows everyone and every bullet near you.`
          : `Press ${hud.keys.slow} to stop time. Kills recharge it.`,
      )
    } else if (hints === 1 && t > 30) {
      hints = 2
      hud.hint(
        live
          ? `Five kills in one life stop the clock for everybody else. Press ${hud.keys.stop} when it is ready.`
          : 'In stopped time you can dodge rounds, or shoot them out of the air.',
      )
    }
  }

  const visits = params.has('autoplay') && trialSession(location.search, location.hostname) !== null
  if (params.has('autoplay') && !visits) {
    autopilot(game, seed)
    game.start(seed, { god: params.has('god') })
    go('play')
  } else {
    game.lobby(seed++)
  }
  if (returning || career.points > 0) await late.settle(KNOWN_MS)
  await late.close()
  game.show.rehearse(true)
  stage.rehearse()
  game.frame(BLINK)
  await stage.settled((done) => progress(0.9 + done * 0.08, 0.92 + done * 0.07), soldiers.textures)
  await inGroups(stage.renderer, stage.scene, () => game.frame(BLINK))
  game.frame(1 / 20)
  game.show.rehearse(false)
  game.frame(1 / 60)
  await drawn(stage.renderer)
  canvas.style.visibility = ''
  spread(
    screens.behind('title', () => name.needs('STILLFALL')),
    99,
  )
  setTimeout(() => spread(screens.behind('muster', () => roster.needs())), PAINT_MS)
  dial.stop()
  tips?.close()
  handlers.lost = () => {
    if (state === 'play' && !game.auto) go('pause')
  }
  late.open(async ({ roots }) => {
    for (const root of roots) await stage.introduce(root)
  })
  if (early?.close(document.hidden)) begin()
  else {
    if (state === 'title') go('title', SETTLE_MS + 300)
    setTimeout(() => dial.open(), state === 'title' ? SETTLE_MS : 0)
  }
  ready()
  visit.mark('ready')
  if (exchange)
    void late.settle(FIRST_MS).then(() => {
      sharper = ({ folder }) => void sharpen(exchange, folder)
      closestFirst([gunFile(HELD[0]), HANDS_FILE], {
        sharpen: (folder) => void sharpen(exchange, folder),
        refine: (ground) => void world.refine(ground),
      })
    })
  if (visits) {
    autopilot(game, seed)
    begin()
  }

  let frozen = false
  if (debug)
    expose(game, canvas, {
      hold: (on) => (frozen = on),
      play: () => go('play'),
    })

  const resting = createClock()
  const crawls = createPace()
  last = performance.now()
  const loop = (now: number): void => {
    requestAnimationFrame(loop)
    if (!debug && backlog.full(now)) return
    const passed = Math.max(0, (now - last) / 1000)
    const dt = Math.min(0.1, passed)
    last = now
    online.watch()
    if (live && state === 'pause') resting.advance(passed, online.coast)
    lost = live && !online.open ? lost + passed : 0
    if (lost > LOST_FOR) home()
    if (state !== 'play') visit.pass(passed, 'title')
    visit.grow(levelNow(), career.points)
    if (door.open) {
      door.step(dt)
      backlog.add()
      return
    }
    if (frozen || state === 'pause') return
    if (!debug && !reined(window, navigator) && trim.step(passed, leastShare)) {
      resizeStage(Math.max(1, innerWidth), Math.max(1, innerHeight))
      options.eased(trim.ease)
      adorn()
    }
    picture(dt)
    const pictures = counted(passed)
    if (pictures !== null) rate.textContent = `${pictures} FPS`
    hud.climb.points = career.points
    if (state === 'play') {
      teach(game)
      if (!live && !debug && game.world.player.alive && !game.world.over) career.gain(dt)
      if (game.world.player.alive && offer.on) {
        offer.back()
        hud.climb.offer = null
      }
      if (hud.climb.hold(passed)) keep()
      if (!game.auto && trim.spent && settings.scale > 0.5 && game.world.clock > 14 && crawls(dt))
        hud.hint('Running slowly? Press Esc and lower the render scale.')
      const w = game.world
      const p = w.player
      const d = document.body.dataset
      visit.pass(passed, live ? 'online' : 'match', p.alive ? p.guns[p.slot]?.id : undefined)
      visit.drawn(passed, Math.max(trim.share, leastShare))
      d.shots = String(w.stats.shots)
      d.slot = String(p.slot)
      d.slow = w.slowing ? '1' : '0'
      d.live = live ? '1' : '0'
      d.alive = p.alive ? '1' : '0'
      d.level = String(levelNow())
      d.over = w.over ? '1' : '0'
      d.aim = p.aim > 0.5 ? '1' : '0'
      d.at = `${p.pos[0].toFixed(1)},${p.pos[2].toFixed(1)}`
    }
  }
  requestAnimationFrame(loop)
}

canvas.addEventListener('webglcontextrestored', () => location.reload())

const start = unable ? wait() : boot()
start.catch((e: unknown) => {
  console.error(e)
  canvas.style.visibility = ''
  screen('load')
  dial.fail()
  early?.close(true)
  tips?.close()
  say(`Stillfall could not start (${e instanceof Error ? e.message : String(e)}). Reload the page to try again.`)
  document.body.dataset.error = '1'
})

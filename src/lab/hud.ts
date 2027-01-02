import { PerspectiveCamera } from 'three'
import page from '../../index.html?raw'
import '../style.css'
import { CALL, wordsOf } from '../game/offer.ts'
import { readSettings } from '../game/settings.ts'
import { createHost } from '../net/host.ts'
import type { Seat } from '../net/host.ts'
import type { Friends, Ranked, Ranking } from '../net/messages.ts'
import { createMirror } from '../net/mirror.ts'
import type { Mirror } from '../net/mirror.ts'
import { eyeOf } from '../sim/body.ts'
import { levelOf } from '../sim/ladder.ts'
import { parseLevel } from '../sim/parse.ts'
import { createPilot, pilot } from '../sim/pilot.ts'
import { idle } from '../sim/player.ts'
import { prepare, STEP } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import { el, find } from '../ui/dom.ts'
import { createBoard } from '../ui/flaps.ts'
import { createLiveSign } from '../ui/live.ts'
import { createNotes } from '../ui/notes.ts'
import { createOptions } from '../ui/options.ts'
import { createPartyRows, partyText } from '../ui/party.ts'
import { createRanks } from '../ui/ranks.ts'
import { createResult } from '../ui/result.ts'
import { createRise } from '../ui/rise.ts'
import { createScreens } from '../ui/screens.ts'
import type { ScreenName } from '../ui/screens.ts'
import { offerUpdate } from '../ui/update.ts'
import type { Updates } from '../ui/update.ts'
import { createHud } from '../view/hud/hud.ts'
import { runBench } from './bench.ts'
import type { Bench } from './bench.ts'

const SETTLED = 1900
const NAMES = ['Guest-7C1A', 'mari', 'Odd Lantern', 'Kestrel_09', 'Guest-02FE', 'tove', 'Blue Hour', 'nine lives']

const rest = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

const ranked = (place: number, points: number): Ranked => ({
  name: NAMES[place % NAMES.length],
  points,
  kills: Math.round(points / 120),
  deaths: Math.round(points / 200),
  place,
})

const FULL: Ranking = {
  list: Array.from({ length: 20 }, (_, i) => ranked(i + 1, Math.round(48200 / (i + 1.4)))),
  mine: ranked(37, 812),
  of: 214,
}

const LINK = 'https://stillfall.openwebarcade.com/?room=k7m3p9qx'
const OWN: Friends = {
  code: 'k7m3p9qx',
  gone: false,
  of: 'mari',
  own: true,
  here: [],
  coming: ['Kestrel_09'],
  full: false,
  fill: 'bots',
}
const HERS: Friends = { ...OWN, own: false, here: ['mari', 'Odd Lantern', 'tove', 'Blue Hour'], coming: [] }

interface Match {
  mirror: Mirror
  seat: Seat
  run(seconds: number, board?: boolean): void
  until(done: () => boolean, most?: number): void
}

function build(): void {
  const body = new DOMParser().parseFromString(page, 'text/html').body
  for (const e of body.querySelectorAll('script, #load')) e.remove()
  document.body.append(...body.childNodes)
  const still = el('img')
  still.id = 'still'
  still.src = '../ui/still.webp'
  find('game', HTMLCanvasElement).replaceWith(still)
}

const turn = (i: number): void => document.querySelectorAll<HTMLButtonElement>('#tabs button')[i]?.click()

function fields(): void {
  const change = (): void => undefined
  createOptions(readSettings(null), [2, 4], { play: change, picture: change, keys: change })
}

runBench(async (canvas): Promise<Bench> => {
  canvas.remove()
  build()
  fields()
  const level: unknown = await (await fetch('../world/level.json')).json()
  const ground: Ground = prepare(parseLevel(level))
  await Promise.all([
    document.fonts.load('600 20px Saira', 'STILLFALL'),
    document.fonts.load('700 semi-condensed 40px Archivo', 'STILLFALL'),
  ])
  for (const img of document.querySelectorAll('img')) img.src = img.src.replace('/lab/ui/', '/ui/')
  const camera = new PerspectiveCamera(74, innerWidth / innerHeight, 0.05, 900)
  const hud = createHud(find('hud', HTMLCanvasElement), ground.level)
  hud.resize(innerWidth, innerHeight, 1)
  const screens = createScreens()
  const name = createBoard(find('name', HTMLElement), { cells: 9, least: 5, ratio: 1.5 })
  const held = createBoard(find('held', HTMLElement), { cells: 6, least: 2, ratio: 1.48 })
  const result = createResult()
  const ranks = createRanks(() => undefined)
  const rise = createRise(() => undefined)
  const sign = createLiveSign()
  const nothing = (): void => undefined
  let copied = true
  const party = { invite: () => Promise.resolve({ link: LINK, copied }), choose: nothing, leave: nothing }
  const rows = createPartyRows(party)

  const join = (points: number): Match => {
    let now = 0
    const host = createHost(ground, 7)
    const mirror = createMirror(
      ground,
      () => now,
      (bytes) => void host.obey(seat, bytes),
    )
    const seat = host.enter('Guest-7C1A', 5, (bytes) => mirror.take(bytes), { points })
    seat.ping = 48
    host.enter('Guest-19F0', 6, () => undefined).ping = 126
    const mind = createPilot(3)
    hud.reset()
    hud.climb.start(points)
    const tick = (board: boolean): void => {
      now += STEP
      host.step()
      mirror.who(host.roster())
      const w = mirror.world
      const p = w.player
      const events = mirror.step(p.alive ? pilot(w, mind, STEP) : idle(p.yaw, 0))
      const before = levelOf(hud.climb.points)
      hud.climb.points = seat.points
      if (levelOf(seat.points) > before) hud.rise(levelOf(seat.points), true)
      for (const e of events) {
        if (e.type === 'spawn' && e.id === p.id) hud.climb.live()
        hud.handle(e, w)
      }
      camera.position.set(...eyeOf(p))
      camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ')
      camera.updateMatrixWorld()
      hud.draw(w, camera, STEP, board)
    }
    const run = (seconds: number, board = false): void => {
      for (let t = 0; t < seconds; t += STEP) tick(board)
    }
    return {
      mirror,
      seat,
      run,
      until(done, most = 200) {
        for (let t = 0; t < most && !done(); t += STEP) tick(false)
      },
    }
  }

  const fall = (m: Match): void => {
    const { actor } = m.seat
    m.until(() => m.mirror.world.player.alive)
    m.until(() => {
      actor.health = Math.min(actor.health, 8)
      return !m.mirror.world.player.alive
    })
  }

  const play = async (points: number): Promise<Match> => {
    screens.show(null)
    document.body.dataset.screen = 'play'
    await rest(SETTLED)
    const m = join(points)
    m.run(2)
    return m
  }
  const notes = createNotes({ note: '' }, true, () => undefined)
  const news: Updates = { onready: null, apply: () => undefined }
  const update = offerUpdate(news, () => undefined)
  const sheet = async (which: ScreenName, live: boolean, ms = SETTLED): Promise<void> => {
    document.body.dataset.screen = which
    const inside = live && which === 'pause'
    sign.show({ open: live, inside, people: live ? 3 : 0, code: '', reaching: false, lost: false, friends: null })
    find('goeson', HTMLElement).hidden = !live
    screens.show(which)
    if (which === 'title') name.show('STILLFALL', 120)
    if (which === 'pause') held.show('PAUSED', 90)
    await rest(ms)
  }

  const friends = async (news: Friends | null, which: 'title' | 'pause' = 'title', byHand = false): Promise<void> => {
    const shared = byHand ? { link: LINK, copied: false } : null
    const view = { able: true, code: news && news.code, news, ended: false, shared }
    rise.show(410, true, true)
    rows.show(view, which === 'pause')
    await sheet(which, true, 60)
    sign.show({
      open: true,
      inside: which === 'pause',
      people: 3,
      code: '',
      reaching: false,
      lost: false,
      friends: partyText(view),
    })
    copied = !byHand
    if (byHand) document.querySelector<HTMLButtonElement>('#title [data-invite]')?.click()
    await rest(SETTLED)
  }

  const shots: Record<string, () => void | Promise<void>> = {
    'friends-none': () => friends(null),
    'friends-own': () => friends(OWN),
    'friends-through-a-link': () => friends(HERS),
    'friends-full': () => friends({ ...HERS, full: true }),
    'friends-long-names': () => friends({ ...HERS, here: ['A name of twenty-four let', 'Another just as long as i'] }),
    'friends-by-hand': () => friends(OWN, 'title', true),
    'friends-pause': () => friends({ ...OWN, here: ['Kestrel_09'], coming: [], fill: 'nobody' }, 'pause'),
    title: async () => {
      rise.show(0, false, true)
      await sheet('title', false)
    },
    'title-live': async () => {
      rise.show(410, true, true)
      await sheet('title', true)
    },
    'pause-live': async () => {
      rise.show(410, true, true)
      await sheet('pause', true)
    },
    'pause-bots': async () => {
      rise.show(649, false, true)
      await sheet('pause', false)
    },
    'title-news': async () => {
      rise.show(410, true, true)
      await sheet('title', true)
      notes.tell()
      news.onready?.()
      await rest(SETTLED)
    },
    settings: () => sheet('settings', true),
    'settings-controls': async () => {
      turn(1)
      await sheet('settings', true)
    },
    'settings-game': async () => {
      turn(2)
      await sheet('settings', true)
    },
    notes: () => sheet('notes', true),
    result: async () => {
      const m = join(0)
      m.run(40)
      rise.show(649, false, true)
      await sheet('over', true, 300)
      result.fit()
      result.write(m.mirror.world, true, 4)
      result.play(() => undefined)
      await rest(3200)
    },
    ranking: async () => {
      ranks.show(true)
      ranks.fill(FULL, true)
      await sheet('ranking', true)
    },
    'ranking-few': async () => {
      ranks.show(true)
      await sheet('ranking', true, 500)
      ranks.fill({ list: FULL.list.slice(0, 3), mine: FULL.list[1], of: 3 }, true)
      await rest(SETTLED)
    },
    'ranking-empty': async () => {
      ranks.show(true)
      ranks.fill({ list: [], mine: null, of: 0 }, true)
      await sheet('ranking', true)
    },
    'ranking-away': async () => {
      ranks.show(false)
      await sheet('ranking', false)
    },
    fight: async () => (await play(212)).run(9),
    'fight-update': async () => {
      const m = await play(212)
      update.fight(true)
      news.onready?.()
      await rest(SETTLED)
      m.run(9)
    },
    level: async () => {
      const m = await play(40)
      m.until(() => m.seat.points > 50)
      m.run(0.9)
    },
    death: async () => {
      const m = await play(40)
      fall(m)
      m.run(1.2)
    },
    'death-offer': async () => {
      const m = await play(190)
      fall(m)
      hud.climb.offer = { ...CALL, words: wordsOf(levelOf(m.seat.points), m.seat.points) }
      hud.climb.press()
      hud.climb.hold(0.3)
      m.run(1.8)
    },
    board: async () => {
      const m = await play(190)
      m.until(() => m.mirror.world.over, 250)
      m.run(2)
    },
  }
  return {
    shots: Object.keys(shots),
    show: (shot) => shots[shot](),
    advance: () => undefined,
    info: () => ({ screen: document.body.dataset.screen ?? '' }),
  }
})

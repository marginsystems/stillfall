import { createClock } from '../loop.ts'
import { createChase } from '../moment/chase.ts'
import type { Mark } from '../moment/chase.ts'
import { planOf } from '../moment/pace.ts'
import type { Plan } from '../moment/pace.ts'
import type { Projector } from '../moment/projector.ts'
import type { Moment, Source } from '../moment/recorder.ts'
import { RATE } from '../moment/reel.ts'
import { LENS, PACE, TIMES } from '../moment/script.ts'
import { detailFor, wordsFor } from '../moment/words.ts'
import { FIRST_LOOK } from '../sim/cast.ts'
import type { World } from '../sim/types.ts'
import { clamp, ease, up } from '../sim/vec.ts'
import type { Ground } from '../sim/world.ts'
import type { Badge } from '../view/badge/index.ts'
import type { Hud } from '../view/hud/hud.ts'
import type { Billing } from '../view/hud/moment.ts'
import { createPresenter } from './present.ts'
import type { Parts, Presenter, View } from './present.ts'

interface Showing {
  title: string
  moment: Moment
  plan: Plan
  start: number
  until: number
}

interface Running extends Showing {
  film: Projector
  chase: ReturnType<typeof createChase>
  bill: Billing
  born: number
  t: number
  held: boolean
}

export interface Replay {
  source: Source | null
  readonly on: boolean
  readonly busy: boolean
  readonly film: Projector | null
  readonly shade: number
  watch(live: World): void
  draw(live: World, dt: number, board: boolean, render: boolean): boolean
  press(): boolean
  stop(): boolean
  clear(): void
}

const SILENT: ReadonlySet<string> = new Set(['ui', 'kill', 'casing'])
const CHEST = 1.3
const LYING = 0.5
const soft = (u: number): number => ease(clamp(u, 0, 1))

export function createReplay(ground: Ground, parts: Parts, show: Presenter): Replay {
  let source: Source | null = null
  let asked = false
  let next: Showing | null = null
  let run: Running | null = null
  let now: World | null = null
  let shade = 0
  const clock = createClock()
  const glance = { dt: 0, board: false }
  const view: View = {
    yaw: 0,
    pitch: 0,
    turnX: 0,
    turnY: 0,
    steady: false,
    board: false,
    asked: false,
    free: null,
    look: FIRST_LOOK,
    stand: null,
    shade: 0,
    film: 1,
  }
  const hud: Hud = {
    ...parts.hud,
    handle() {},
    reset() {},
    minute() {},
    draw(_w, cam) {
      if (now) parts.hud.draw(now, cam, glance.dt, glance.board)
    },
  }
  const badge: Badge = { ...parts.badge, award() {}, step() {}, draw() {}, reset() {} }
  const screen = createPresenter({
    ...parts,
    hud,
    badge,
    sound: {
      ...parts.sound,
      play(cue) {
        if (!SILENT.has(cue.type)) parts.sound.play(cue)
      },
    },
  })

  function choose(live: World, { title, best, stale, until }: Source): Showing | null {
    const late = live.overFor - TIMES.alone
    if (!best || stale || late > TIMES.leave) return null
    const { chain, from, to } = best
    const budget = Math.min(TIMES.most, until - TIMES.alone) - TIMES.leave
    const plan = planOf(
      chain.deeds.map((d) => d.tick),
      from,
      to,
      budget,
    )
    const wait = until - TIMES.leave - plan.seconds
    return { title, moment: best, plan, until, start: wait < Infinity ? Math.max(TIMES.alone, wait) : TIMES.alone }
  }

  function begin(s: Showing, born: number): Running {
    const { chain, name } = s.moment
    const film = s.moment.film(ground, s.plan.from)
    const { deeds } = chain
    const bill: Billing = {
      title: s.title,
      name,
      words: wordsFor(deeds),
      detail: detailFor(deeds),
      kills: deeds.length,
      done: 0,
      own: now?.player.side === chain.by,
      ends: false,
    }
    clock.reset()
    screen.reset(film.world)
    screen.reveal()
    parts.hud.moment = bill
    parts.sound.play({ type: 'ui', name: 'flap' })
    return { ...s, film, chase: createChase(), bill, born, t: 0, held: false }
  }

  function hold(r: Running | null, on: boolean): void {
    if (!r || r.held === on) return
    r.held = on
    parts.sound.play({ type: 'slow', on })
  }

  function tell(r: Running): void {
    const { film, plan, moment, bill } = r
    const done = moment.chain.deeds.filter((d) => d.tick <= film.at)
    const fresh = done.slice(bill.done)
    if (fresh.length) parts.sound.play({ type: 'marker', kill: true, head: fresh.some((d) => d.kill.head) })
    bill.done = done.length
    hold(r, film.at >= plan.brake && film.at < plan.kills[plan.kills.length - 1] + PACE.hold * RATE)
  }

  function end(natural: boolean): void {
    const shown = run
    hold(run, false)
    run = next = null
    shade = natural ? 1 : 0
    if (!natural) parts.hud.moment = null
    else if (shown) shown.bill.ends = true
    if (shown && now) show.reset(now)
  }

  function markOf({ film, moment }: Running, closing: boolean): Mark | null {
    const { deeds } = moment.chain
    const last = deeds[deeds.length - 1]
    const { kill } = closing ? last : (deeds.find((d) => d.tick >= film.at) ?? last)
    const victim = film.find(kill.victim)
    if (!victim) return null
    const chest = screen.rig.joint(victim.id, 'chest') ?? up(victim.pos, victim.alive ? CHEST : LYING)
    return { chest, feet: victim.pos }
  }

  function play(r: Running, dt: number, render: boolean): void {
    const { film, plan, moment } = r
    const rate = plan.rate(film.at)
    const world = film.world
    r.t += dt
    const alpha = clock.advance(dt * rate, () => {
      if (!film.done) screen.handle(film.step(), world, true)
    })
    tell(r)
    const hero = film.find(moment.chain.by)
    const since = (film.at - 1 + alpha - plan.kills[plan.kills.length - 1]) / RATE
    const close = soft(since / LENS.eager + 1)
    const rush = soft((since - LENS.rush.from) / LENS.rush.takes)
    if (hero) view.free = r.chase({ world, hero, mark: markOf(r, close > 0), alpha, dt: dt * rate, close, rush })
    const left = Math.min(plan.seconds - r.t, r.until - (now?.overFor ?? 0))
    view.shade = Math.max(1 - soft(r.t / TIMES.open), 1 - soft(left / TIMES.close))
    const { slow } = world
    world.slow = Math.max(slow, plan.slow(film.at))
    screen.draw(world, alpha, dt * rate, view, render)
    world.slow = slow
  }

  return {
    get source() {
      return source
    },
    set source(from) {
      source = from
    },
    get on() {
      return run !== null
    },
    get busy() {
      return source !== null && (!asked || next !== null || run !== null)
    },
    get film() {
      return run?.film ?? null
    },
    get shade() {
      return shade
    },
    watch(live) {
      if (live.over || !asked) return
      now = live
      end(false)
      asked = false
    },
    draw(live, dt, board, render) {
      now = live
      Object.assign(glance, { dt, board })
      if (!source) shade = Math.max(0, shade - dt / TIMES.open)
      if (!source || !live.over || live.overFor < TIMES.alone) return false
      if (!asked) next = choose(live, source)
      asked = true
      if (next && !run) {
        shade = clamp((live.overFor - next.start) / TIMES.leave, 0, 1)
        if (shade < 1) return false
        run = begin(next, live.overFor)
      }
      if (!run) return false
      const ended = run.t >= run.plan.seconds || live.overFor >= run.until
      const lag = live.overFor - run.born - run.t
      if (ended || source.stale || lag > TIMES.slip) {
        end(ended)
        return false
      }
      play(run, dt + (lag > TIMES.slack ? Math.min(lag, dt * TIMES.hurry) : 0), render)
      return true
    },
    press() {
      if (!run || run.t < TIMES.guard) return run !== null
      end(false)
      return true
    },
    stop() {
      const shown = run !== null
      if (run || next) end(false)
      if (shown) show.reveal()
      return shown
    },
    clear() {
      hold(run, false)
      run = next = null
      asked = false
      shade = 0
      parts.hud.moment = null
    },
  }
}

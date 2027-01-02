import type { Fit, Outfit } from '../sim/fittings.ts'
import type { SimEvent } from '../sim/types.ts'

type Place = 'title' | 'match' | 'online'
type Screen = 'load' | 'title' | 'play' | 'pause' | 'over' | 'light'
type Step = 'early' | 'ready' | 'play' | 'move' | 'kill' | 'death' | 'round' | 'online'
type Use = [held: number, shots: number, hits: number, kills: number]
type Count =
  | 'deaths'
  | 'rounds'
  | 'bubbles'
  | 'lead'
  | 'stops'
  | 'level0'
  | 'level1'
  | 'points0'
  | 'points1'
  | 'offer'
  | 'signup'
  | 'fps'
  | 'quality'

interface VisitLog {
  v: string
  s: number
  at: Screen
  steps: Partial<Record<Step, number>>
  t: Partial<Record<Place, number>>
  w: Record<string, Use>
  n: Partial<Record<Count, number>>
  p: Record<string, string[]>
}

interface Visit {
  at(screen: Screen): void
  mark(step: Step): void
  early(on: boolean): void
  pass(seconds: number, place: Place, weapon?: string): void
  hear(event: SimEvent, self: number): void
  drawn(seconds: number, quality: number): void
  grow(level: number, points: number, told?: boolean): void
  offer(taken: boolean): void
  wear(outfit: Outfit): void
  beat(seconds: number): void
  read(): VisitLog
}

const VERSION = 'stillfall-1'
const LONGEST_BEAT = 30
const FASTEST = 240
const EACH = 4

const whole = (n: number): number => Math.max(0, Math.round(n))
const partsOf = (fit: Fit): string[] => Object.values(fit).filter((part) => typeof part === 'string')

export function createVisit(): Visit {
  let screen: Screen = 'load'
  let seen = 0
  let used = ''
  let waiting: number | null = null
  let frames = 0
  let span = 0
  const rates = new Map<number, number>()
  const steps: VisitLog['steps'] = {}
  const places: Record<Place, number> = { title: 0, match: 0, online: 0 }
  const weapons = new Map<string, Use>()
  const counts: VisitLog['n'] = {}
  let parts: VisitLog['p'] = {}

  const use = (weapon: string): Use => {
    const known = weapons.get(weapon) ?? [0, 0, 0, 0]
    weapons.set(weapon, known)
    return known
  }
  const add = (what: Count, by = 1): void => {
    counts[what] = (counts[what] ?? 0) + by
  }
  const mark = (step: Step): void => {
    if (step === 'play' && waiting !== null) counts.lead = whole(seen - waiting)
    if (step === 'play') waiting = null
    steps[step] ??= Math.floor(seen)
  }
  const fire = (weapon: string): void => {
    used = weapon
    use(weapon)[1]++
  }
  const middle = (): number => {
    const sorted = [...rates].sort(([a], [b]) => a - b)
    let left = sorted.reduce((all, [, n]) => all + n, 0) / 2
    for (const [rate, n] of sorted) {
      left -= n
      if (left <= 0) return rate
    }
    return 0
  }

  return {
    at(next) {
      screen = next
    },
    mark,
    early(on) {
      waiting = on ? seen : null
      if (on) mark('early')
    },
    pass(seconds, place, weapon) {
      places[place] += seconds
      if (weapon) use(weapon)[0] += seconds
    },
    hear(e, self) {
      if (e.type === 'step' && e.id === self) mark('move')
      else if (e.type === 'shot' && e.id === self) fire(e.weapon)
      else if (e.type === 'throw' && e.id === self) fire(e.kind)
      else if (e.type === 'hit' && e.by === self && e.id !== self && used) use(used)[2]++
      else if (e.type === 'kill' && e.kill.by === self && e.kill.victim !== self) {
        mark('kill')
        use(e.kill.cause)[3]++
      } else if (e.type === 'death' && e.id === self) {
        mark('death')
        add('deaths')
      } else if (e.type === 'slow' && e.id === self && e.on) add('bubbles')
      else if (e.type === 'halt' && e.own && e.what === 'begun') add('stops')
      else if (e.type === 'over') {
        mark('round')
        add('rounds')
      }
    },
    drawn(seconds, quality) {
      counts.quality = whole(quality * 100)
      frames++
      span += seconds
      if (span < 1) return
      const rate = Math.min(FASTEST, Math.round(frames / span))
      rates.set(rate, (rates.get(rate) ?? 0) + 1)
      frames = 0
      span = 0
    },
    grow(level, points, told = false) {
      if (told || counts.level1 === undefined) {
        counts.level0 = whole(level - (counts.level1 ?? 0) + (counts.level0 ?? 0))
        counts.points0 = whole(points - (counts.points1 ?? 0) + (counts.points0 ?? 0))
      }
      counts.level1 = whole(level)
      counts.points1 = whole(points)
    },
    offer(taken) {
      counts.offer = 1
      if (taken) counts.signup = 1
    },
    wear(outfit) {
      parts = Object.fromEntries(Object.entries(outfit).map(([weapon, fit]) => [weapon, partsOf(fit)]))
    },
    beat(seconds) {
      seen += Math.min(LONGEST_BEAT, Math.max(0, seconds))
    },
    read() {
      const fps = middle()
      return {
        v: VERSION,
        s: Math.floor(seen),
        at: screen,
        steps: { ...steps },
        t: Object.fromEntries(Object.entries(places).map(([place, seconds]) => [place, whole(seconds)])),
        w: Object.fromEntries([...weapons].map(([id, [held, ...rest]]) => [id, [whole(held), ...rest]])),
        n: { ...counts, ...(fps ? { fps } : {}) },
        p: { ...parts },
      }
    },
  }
}

export function sendVisit(visit: Visit, page: Window): void {
  if (page.parent === page) return
  let last = 0
  let beats = 0
  let told = ''
  const tell = (): void => {
    const now = page.performance.now() / 1000
    if (!page.document.hidden) visit.beat(now - last)
    last = now
    const log = visit.read()
    const reached = Object.keys(log.steps).join() + log.at
    if (beats++ % EACH && reached === told && log.at !== 'load') return
    told = reached
    page.parent.postMessage({ owa: 'play-log', log }, '*')
  }
  tell()
  page.setInterval(tell, 1000)
}

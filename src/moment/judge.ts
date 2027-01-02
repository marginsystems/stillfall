import type { Fighter, Scene } from '../net/scene.ts'
import type { Kill } from '../sim/types.ts'
import { clamp } from '../sim/vec.ts'
import { RATE } from './reel.ts'
import { CHAIN, WORTH } from './script.ts'

const LATE = 0.1

export interface Deed {
  tick: number
  kill: Kill
  person: boolean
  stop: boolean
  ended: number
}

export interface Chain {
  by: number
  human: boolean
  born: number
  deeds: readonly Deed[]
  points: number
}

interface Life {
  life: number
  born: number
  streak: number
  deeds: Deed[]
}

type Seen = Pick<Fighter, 'id' | 'life' | 'alive' | 'human'>

interface Sight extends Pick<Scene, 'tick' | 'round' | 'over' | 'since' | 'halt' | 'news'> {
  fighters: readonly Seen[]
}

interface Judge {
  see(sight: Sight): Chain | null
  clear(): void
}

export function worthOf(deeds: readonly Deed[]): number {
  const w = WORTH
  return deeds.reduce((sum, { tick, kill: k, person, stop, ended }, i) => {
    const gap = i ? (tick - deeds[i - 1].tick) / RATE / CHAIN.gap : 0
    const close = i ? w.close * (1 - w.apart * clamp(gap, 0, 1)) * (1 + w.grows * (i - 1)) : 0
    const far = clamp((k.distance - w.far.from) * w.far.each, 0, w.far.most)
    const blade = k.cause === 'knife' ? w.knife + (k.behind ? w.behind : 0) : 0
    const held = (k.head ? w.head : 0) + (k.slowed ? w.slowed : 0) + (k.glass ? w.glass : 0) + (stop ? w.stop : 0)
    const whom = (person ? w.person : 0) + (ended >= w.streak.from ? w.streak.points : 0)
    return sum + close + far + blade + held + whom
  }, 0)
}

export const beats = (a: Chain, b: Chain | null): boolean => !b || (a.human === b.human ? a.points > b.points : a.human)

export function createJudge(): Judge {
  const lives = new Map<number, Life>()
  let round = -1
  let best: Chain | null = null

  function clear(): void {
    lives.clear()
    best = null
  }

  function meet(f: Seen, tick: number): Life {
    const known = lives.get(f.id)
    if (known?.life === f.life) return known
    const fresh = { life: f.life, born: tick, streak: 0, deeds: [] }
    lives.set(f.id, fresh)
    return fresh
  }

  function add(s: Sight, tick: number, kill: Kill): Chain | null {
    const by = s.fighters.find((f) => f.id === kill.by)
    const victim = s.fighters.find((f) => f.id === kill.victim)
    if (!by || kill.by === kill.victim) return null
    const life = meet(by, s.tick)
    const fallen = lives.get(kill.victim)
    const stop = !!s.halt && s.halt.by === kill.by && tick >= s.halt.begin && tick <= s.halt.end
    life.streak++
    const before = life.deeds.at(-1)
    if (before && tick - before.tick > CHAIN.gap * RATE) life.deeds = []
    life.deeds.push({ tick, kill, person: !!victim?.human, stop, ended: fallen?.streak ?? 0 })
    life.deeds = life.deeds.filter((d) => tick - d.tick <= CHAIN.span * RATE)
    if (life.deeds.length < CHAIN.fewest) return null
    const deeds = [...life.deeds]
    return { by: kill.by, human: by.human, born: life.born, deeds, points: worthOf(deeds) }
  }

  return {
    clear,
    see(s) {
      if (s.round !== round) clear()
      round = s.round
      for (const f of s.fighters) meet(f, s.tick)
      let found: Chain | null = null
      if (!s.over || s.since < LATE)
        for (const { tick, event } of s.news) {
          const chain = event.type === 'kill' ? add(s, tick, event.kill) : null
          if (chain && beats(chain, best)) found = best = chain
        }
      for (const f of s.fighters) {
        const life = lives.get(f.id)
        if (life && !f.alive) life.streak = 0
      }
      return found
    },
  }
}

import type { Callout } from './contract.ts'

type ChainLine = 'chain2' | 'chain3' | 'chain4' | 'chain5' | 'chain6' | 'chain7'
export type Line = Callout | ChainLine | 'streak5' | 'streak10' | 'start' | 'win' | 'lose' | 'warn' | 'minute'

interface Rule {
  rank: number
  rest: number
  wait: number
  common: boolean
}

export interface Spoken {
  id: number
  line: Line
  take: number
  start: number
  end: number
}

interface Turn {
  cut: Spoken[]
  play: Spoken[]
}

type Lengths = (line: Line) => readonly number[]

const CHAIN_LINES: readonly ChainLine[] = ['chain2', 'chain3', 'chain4', 'chain5', 'chain6', 'chain7']
export const QUIET = 4
const BREATH = 0.12
const KEPT = 3.5
const DEPTH = 3

const big = (rank: number, rest = 0, wait = KEPT): Rule => ({ rank, rest, wait, common: false })
const feat = (rank: number, rest = 0): Rule => ({ rank, rest, wait: 0.8, common: false })
const rare = (rank: number, rest: number): Rule => ({ rank, rest, wait: 1.2, common: false })
const common = (rank: number, rest: number): Rule => ({ rank, rest, wait: 0, common: true })

const RULES: Record<Line, Rule> = {
  win: big(100),
  lose: big(100),
  boss: big(96),
  hands: feat(92),
  split: feat(90),
  chain7: feat(88, 5),
  chain6: feat(86),
  chain5: feat(84),
  chain4: feat(82),
  chain3: feat(80),
  chain2: feat(78),
  streak10: big(72),
  streak5: big(70),
  first: big(60),
  minute: big(58, 10),
  warn: big(55, 10),
  start: big(50, 0, 0),
  behind: rare(46, 6),
  bank: rare(40, 8),
  clash: rare(40, 8),
  knife: common(36, 8),
  blast: common(32, 14),
  glass: common(31, 16),
  saw: common(30, 14),
  tools: common(30, 10),
  long: common(28, 16),
  slowed: common(26, 18),
  head: common(20, 22),
}

export const LINES = Object.keys(RULES) as Line[]
export const rankOf = (line: Line): number => RULES[line].rank
const isMajor = (line: Line): boolean => RULES[line].rank >= 50

const streakLine = (streak: number): Line | null =>
  streak > 0 && streak % 10 === 0 ? 'streak10' : streak === 5 ? 'streak5' : null

export const chainLine = (chain: number): Line | null =>
  chain >= 2 ? CHAIN_LINES[Math.min(Math.floor(chain), CHAIN_LINES.length + 1) - 2] : null

export function linesFor(chain: number, streak: number, calls: readonly Callout[]): Line[] {
  const out: Line[] = []
  if (chain >= 1) {
    const multi = chainLine(chain)
    const spree = streakLine(streak)
    if (multi) out.push(multi)
    if (spree) out.push(spree)
  }
  for (const c of calls) if (Object.hasOwn(RULES, c) && !out.includes(c)) out.push(c)
  return out
}

export class Announcer {
  private lengths: Lengths
  private rand: () => number
  private slots: Spoken[] = []
  private said = new Map<Line, number>()
  private before = new Map<number, number | undefined>()
  private last = new Map<Line, number>()
  private quietFrom = -Infinity
  private count = 0

  constructor(lengths: Lengths, rand: () => number) {
    this.lengths = lengths
    this.rand = rand
  }

  private settle(now: number): void {
    for (const s of this.slots)
      if (s.end <= now) {
        this.quietFrom = Math.max(this.quietFrom, s.end)
        this.before.delete(s.id)
      }
    this.slots = this.slots.filter((s) => s.end > now)
  }

  busy(now: number): Spoken[] {
    this.settle(now)
    return [...this.slots]
  }

  ready(line: Line, now: number): boolean {
    this.settle(now)
    const rule = RULES[line]
    if (!this.lengths(line).length) return false
    if (now - (this.said.get(line) ?? -Infinity) < rule.rest) return false
    if (this.slots.some((s) => s.line === line)) return false
    return !rule.common || (this.slots.length === 0 && now - this.quietFrom >= QUIET)
  }

  private choose(line: Line): number {
    const n = this.lengths(line).length
    const prev = this.last.get(line)
    const i =
      n < 2 ? 0 : prev === undefined ? Math.floor(this.rand() * n) : (prev + 1 + Math.floor(this.rand() * (n - 1))) % n
    this.last.set(line, i)
    return i
  }

  private place(line: Line, take: number, start: number, turn: Turn): Spoken {
    const s: Spoken = { id: ++this.count, line, take, start, end: start + this.lengths(line)[take] }
    this.before.set(s.id, this.said.get(line))
    this.said.set(line, start)
    this.slots.push(s)
    turn.play.push(s)
    return s
  }

  private drop(s: Spoken, now: number, turn: Turn): void {
    this.slots = this.slots.filter((x) => x !== s)
    const fresh = turn.play.indexOf(s)
    if (fresh >= 0) turn.play.splice(fresh, 1)
    else turn.cut.push(s)
    if (s.start > now - 0.25) {
      const prev = this.before.get(s.id)
      if (prev === undefined) this.said.delete(s.line)
      else this.said.set(s.line, prev)
    }
    this.before.delete(s.id)
    if (s.start < now) this.quietFrom = Math.max(this.quietFrom, now)
  }

  private offer(line: Line, now: number, delay: number, turn: Turn): boolean {
    if (!this.ready(line, now)) return false
    const rule = RULES[line]
    const head = this.slots[0] as Spoken | undefined
    if (!head) {
      this.place(line, this.choose(line), now + delay, turn)
      return true
    }
    if (rule.rank >= 100 && RULES[head.line].rank >= 60 && now - head.start < 0.5) {
      for (const s of this.slots.slice(1)) this.drop(s, now, turn)
      this.place(line, this.choose(line), head.end + BREATH, turn)
      return true
    }
    if (rule.rank > RULES[head.line].rank) {
      const old = [...this.slots]
      for (const s of old) this.drop(s, now, turn)
      let tail = this.place(line, this.choose(line), now + delay, turn)
      if (rule.rank >= 100) return true
      for (const s of old) {
        const heard = (now - s.start) / (s.end - s.start)
        if (RULES[s.line].wait < KEPT || heard > 0.6) continue
        tail = this.place(s.line, s.take, tail.end + BREATH, turn)
      }
      return true
    }
    const tail = this.slots[this.slots.length - 1]
    const start = Math.max(now + delay, tail.end + BREATH)
    if (rule.wait <= 0 || start - now - delay > rule.wait || this.slots.length >= DEPTH) return false
    if (RULES[head.line].rank >= 100) return false
    this.place(line, this.choose(line), start, turn)
    return true
  }

  say(lines: readonly Line[], now: number, delay = 0): Turn {
    this.settle(now)
    const turn: Turn = { cut: [], play: [] }
    const major = lines.filter(isMajor).sort((a, b) => rankOf(b) - rankOf(a))
    let spoke = false
    for (const l of major) if (this.offer(l, now, delay, turn)) spoke = true
    if (!spoke) for (const l of lines) if (!major.includes(l) && this.offer(l, now, delay, turn)) break
    return turn
  }

  clear(now: number, keep = Infinity): Spoken[] {
    this.settle(now)
    const turn: Turn = { cut: [], play: [] }
    for (const s of [...this.slots]) if (RULES[s.line].rank < keep) this.drop(s, now, turn)
    return turn.cut
  }

  reset(now: number): Spoken[] {
    const cut = this.clear(now)
    this.said.clear()
    this.quietFrom = -Infinity
    return cut
  }
}

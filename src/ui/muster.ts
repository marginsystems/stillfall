import { CAST, factsOf, wornAt } from '../sim/cast.ts'
import type { LookFacts, LookId } from '../sim/cast.ts'
import { dialAt } from '../sim/dials.ts'
import { levelOf, SOLO_MOST } from '../sim/ladder.ts'
import { opened } from './armory/stock.ts'
import { calm, el, find } from './dom.ts'
import { createBoard } from './flaps.ts'
import type { Board } from './flaps.ts'
import { createLabel } from './label.ts'
import { createMover } from './mover.ts'
import type { Mover } from './mover.ts'
import { springy } from './screens.ts'
import { CRISP, LIVELY, SOFT } from './spring.ts'

interface Choice {
  look: LookId
  seen: LookId[]
}

interface MusterParts {
  level(): number
  save(): void
  wear(look: LookId): void
  show(look: LookId): void
  back(): void
  sound(name: 'flap' | 'click'): void
}

interface Roster {
  readonly board: Board
  readonly worn: LookId
  sign(): void
  prepare(): void
  play(): void
  press(e: KeyboardEvent): void
  fit(): void
  needs(): (() => void)[]
}

interface Portrait {
  button: HTMLButtonElement
  bust: Mover
  pin: Mover
  mark: Mover
}

interface Words {
  lock: string
  button: string
  title: string
}

const LEAPS = { least: 1, most: 5 }
const REPEAT_MS = 220
const WAYS: Readonly<Record<string, number>> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }
const OUT = { fade: 0, size: 0.4 }
const IN = { fade: 1, size: 1 }
const SOLO_TOP = levelOf(SOLO_MOST)

const bustOf = (look: LookId): string => `./ui/cast/${look}.webp`

export const unlockedBetween = (before: number, after: number): LookFacts[] =>
  CAST.filter((c) => c.level > before && c.level <= after)

export const freshAt = (level: number, seen: readonly LookId[]): LookFacts[] =>
  unlockedBetween(1, level).filter((c) => !seen.includes(c.id))

function greeting(names: string[]): string {
  const last = names.pop()
  if (!last) return ''
  return `${names.length ? `The ${names.join(', the ')} and the ${last} are` : `The ${last} is`} yours, on the title.`
}

export function welcome(before: number, after: number): string | null {
  const who = greeting(unlockedBetween(before, after).map((c) => c.name))
  const kit = opened(before, after)
  const what = kit.length > 2 ? `${kit.length} new things` : kit.join(' and ')
  const dial = dialAt(after)
  const said = [
    who,
    what ? `${who ? 'In' : 'New in'} the armory: ${what}.` : '',
    dial === dialAt(before) ? '' : `Your watch has a new dial: ${dial.name}.`,
  ]
  return said.filter(Boolean).join(' ') || null
}

export const leap = (from: number, to: number): number =>
  Math.min(LEAPS.most, Math.max(LEAPS.least, Math.round(Math.log2(1 + Math.abs(to - from) / 10))))

export function wordsFor({ id, name, year, level: needs }: LookFacts, level: number, worn: LookId): Words {
  const title = `${name}, ${year}`
  const more = needs - level
  if (more > 0) {
    const live = level <= SOLO_TOP && needs > SOLO_TOP
    const way = live ? `Level ${needs} waits in the live match` : `${more} more ${more > 1 ? 'levels' : 'level'} to go`
    return {
      lock: `You are level ${level}. ${way}.`,
      button: `Unlocks at level ${needs}`,
      title: `${title}. Unlocks at level ${needs}`,
    }
  }
  const own = id === worn
  return {
    lock: needs > 1 ? `Yours since level ${needs}.` : 'Yours from the start.',
    button: own ? `You are the ${name}` : `Play as the ${name}`,
    title: own ? `${title}. Your character` : title,
  }
}

export function createRoster(choice: Choice, parts: MusterParts): Roster {
  const name = find('who', HTMLElement)
  const year = find('year', HTMLElement)
  const strip = find('strip', HTMLElement)
  const lock = find('lock', HTMLElement)
  const wear = find('wear', HTMLButtonElement)
  const news = find('castnews', HTMLElement)
  const board = createBoard(name, { cells: 9, least: 1, ratio: 1.5 })
  const digits = createBoard(year, { cells: 4, least: 5, ratio: 1.48, stride: 2, ink: 'brass' })
  const line = createLabel(find('motto', HTMLElement))
  const says = createLabel(find('locksays', HTMLElement))
  const offer = createLabel(find('wearsays', HTMLElement))
  const casting = createLabel(find('casting', HTMLElement))
  const castbust = find('castbust', HTMLElement)
  const dusk = createMover(find('dusk', HTMLElement), { fade: 0 })
  const pour = createMover(find('pour', HTMLElement))
  const shackle = createMover(find('padlock', HTMLElement))
  const plate = el('span', 'plate')
  const slide = createMover(plate)
  const glow = el('i', 'glow')
  const gleam = createMover(glow, { fade: 0 })
  const drum = createMover(year)
  const wornNow = (): LookId => wornAt(parts.level(), choice.look)
  let looked = factsOf(wornNow())
  let landing = 0
  let steppedAt = 0

  const portraits = CAST.map((c): Portrait => {
    const button = el('button', 'bust')
    const img = el('img')
    const pin = el('i', 'pin')
    const mark = el('i', 'mark')
    img.alt = ''
    img.draggable = false
    img.src = bustOf(c.id)
    button.type = 'button'
    button.setAttribute('role', 'radio')
    button.append(img, el('span', 'grade', String(c.level)), pin, mark)
    button.onclick = () => look(c)
    return { button, bust: createMover(img), pin: createMover(pin, OUT), mark: createMover(mark, OUT) }
  })
  strip.setAttribute('role', 'radiogroup')
  strip.replaceChildren(plate, ...portraits.map((p) => p.button))
  year.append(glow)
  springy(wear)

  const place = (jump: boolean): void => {
    const { button } = portraits[CAST.indexOf(looked)]
    const climbed = looked.level > 1 ? Math.min(1, (parts.level() - 1) / (looked.level - 1)) : 1
    const at = { x: button.offsetLeft }
    const level = { x: (climbed - 1) * wear.clientWidth }
    if (jump) {
      slide.set(at)
      pour.set(level)
    } else {
      slide.to(at, { spring: CRISP })
      pour.to(level, { spring: SOFT })
    }
  }
  const write = (jump: boolean): void => {
    const level = parts.level()
    const worn = wornNow()
    const fresh = freshAt(level, choice.seen)
    const words = wordsFor(looked, level, worn)
    const open = looked.level <= level
    name.querySelector('.sr')?.replaceChildren(looked.name)
    year.querySelector('.sr')?.replaceChildren(String(looked.year))
    line(looked.line)
    says(words.lock)
    offer(words.button)
    lock.classList.toggle('open', open)
    wear.setAttribute('aria-disabled', String(!open))
    dusk.to({ fade: open ? 0 : 1 }, { spring: CRISP })
    CAST.forEach((c, i) => {
      const { button, bust, pin, mark } = portraits[i]
      const on = c === looked
      const news = fresh.includes(c)
      button.classList.toggle('shut', c.level > level)
      button.setAttribute('aria-checked', String(on))
      button.setAttribute('aria-label', `${wordsFor(c, level, worn).title}${news ? '. New' : ''}`)
      button.tabIndex = on ? 0 : -1
      bust.to({ size: on ? 1.1 : 1 }, { spring: LIVELY })
      pin.to(c.id === worn ? IN : OUT, { spring: LIVELY })
      mark.to(news ? IN : OUT, { spring: LIVELY })
    })
    place(jump)
  }
  const land = (): void => {
    parts.sound('click')
    drum.set({ y: 2.5 })
    drum.to({ y: 0 }, { spring: LIVELY })
    gleam.set({ fade: 1 })
    gleam.to({ fade: 0 }, { spring: SOFT })
  }
  const roll = (more: number): void => {
    clearTimeout(landing)
    const lands = digits.show(String(looked.year), 0, more)
    board.show(looked.name)
    if (calm()) return
    parts.sound('flap')
    landing = window.setTimeout(land, lands)
  }
  const see = (): void => {
    if (!freshAt(parts.level(), choice.seen).includes(looked)) return
    choice.seen = [...choice.seen, looked.id]
    parts.save()
  }
  const look = (c: LookFacts): void => {
    if (c === looked) return
    const more = leap(looked.year, c.year)
    looked = c
    see()
    write(false)
    roll(more)
    parts.show(c.id)
  }
  const step = (way: number): void => {
    const next = (CAST.indexOf(looked) + way + CAST.length) % CAST.length
    const held = strip.contains(document.activeElement)
    look(CAST[next])
    if (held) portraits[next].button.focus()
  }
  const leave = (): void => {
    clearTimeout(landing)
    parts.back()
  }
  const choose = (): void => {
    if (looked.level > parts.level()) {
      parts.sound('click')
      shackle.set({ turn: -14 })
      shackle.to({ turn: 0 }, { spring: LIVELY })
      return
    }
    if (looked.id !== wornNow()) {
      choice.look = looked.id
      parts.save()
      parts.wear(looked.id)
      parts.sound('click')
    }
    leave()
  }
  wear.onclick = choose
  find('unmuster', HTMLButtonElement).onclick = leave
  new ResizeObserver(() => place(true)).observe(strip)

  return {
    board,
    get worn() {
      return wornNow()
    },
    sign() {
      news.hidden = !freshAt(parts.level(), choice.seen).length
      casting(factsOf(wornNow()).name)
      castbust.setAttribute('src', bustOf(wornNow()))
    },
    prepare() {
      looked = factsOf(wornNow())
      see()
      digits.blank()
      write(true)
    },
    play: () => roll(LEAPS.most),
    press(e) {
      const way = WAYS[e.code]
      const other = e.target instanceof HTMLButtonElement && !strip.contains(e.target)
      if (way) {
        if (!e.repeat || e.timeStamp - steppedAt > REPEAT_MS) {
          steppedAt = e.timeStamp
          step(way)
        }
      } else if (e.code === 'Escape') leave()
      else if (e.code === 'Enter' && !other) {
        if (!e.repeat) choose()
      } else return
      e.preventDefault()
    },
    fit() {
      board.fit()
      digits.fit()
    },
    needs: () => CAST.flatMap((c) => [...board.needs(c.name), ...digits.needs(String(c.year))]),
  }
}

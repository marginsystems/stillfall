import assert from 'node:assert/strict'
import test from 'node:test'
import { CAST, FIRST_LOOK, wornAt } from '../src/sim/cast.ts'
import type { LookId } from '../src/sim/cast.ts'
import { createRoster, freshAt, leap, unlockedBetween, welcome, wordsFor } from '../src/ui/muster.ts'

const idsOf = (list: readonly { id: LookId }[]): LookId[] => list.map((c) => c.id)
const factsAt = (i: number): (typeof CAST)[number] => CAST[i] ?? assert.fail()

test('the characters arrive in the order of their levels, each from another year', () => {
  assert.deepEqual(
    CAST.map((c) => c.level),
    [1, 2, 3, 5, 8, 11, 15],
  )
  assert.equal(new Set(CAST.map((c) => c.year)).size, CAST.length)
  for (const c of CAST) {
    assert.ok(/^[A-Z][a-z]{1,8}$/.test(c.name), `${c.name} fits on the board`)
    assert.ok(/^\d{4}$/.test(String(c.year)))
    assert.ok(!/[–—]/.test(c.line))
  }
})

test('a rise in level names the characters it opened', () => {
  assert.deepEqual(unlockedBetween(1, 1), [])
  assert.deepEqual(idsOf(unlockedBetween(1, 2)), ['aviator'])
  assert.deepEqual(idsOf(unlockedBetween(1, 4)), ['aviator', 'diver'])
  assert.deepEqual(unlockedBetween(3, 4), [])
  assert.deepEqual(unlockedBetween(15, 90), [])
})

test('a new level says who came with it and where to find them', () => {
  assert.equal(welcome(1, 2), 'The Aviator is yours, on the title. In the armory: Meridian 1x.')
  assert.equal(welcome(1, 3), 'The Aviator and the Diver are yours, on the title. In the armory: 3 new things.')
  assert.equal(welcome(3, 4), 'New in the armory: C-16 Metronome and Stonewashed finish.')
  assert.equal(welcome(14, 15), 'The Engineer is yours, on the title.')
  assert.equal(welcome(15, 16), null)
})

test('a character above the level falls back to the first one', () => {
  assert.equal(wornAt(2, 'diver'), FIRST_LOOK)
  assert.equal(wornAt(3, 'diver'), 'diver')
  assert.equal(wornAt(1, FIRST_LOOK), FIRST_LOOK)
})

test('an open character is news until somebody has looked', () => {
  assert.deepEqual(freshAt(1, []), [])
  assert.deepEqual(idsOf(freshAt(5, ['aviator'])), ['diver', 'watchman'])
  assert.deepEqual(freshAt(3, ['aviator', 'diver']), [])
})

test('the year rolls longer the further the journey goes', () => {
  const years = CAST.map((c) => c.year)
  const rolls = years.slice(1).map((y, i) => leap(years[i] ?? 0, y))
  assert.deepEqual(rolls, [3, 2, 3, 1, 5, 5])
  assert.equal(leap(1974, 1974), 1)
})

test('the button and the lock say what the player can do', () => {
  const diver = factsAt(2)
  assert.deepEqual(wordsFor(diver, 2, FIRST_LOOK), {
    lock: 'You are level 2. 1 more level to go.',
    button: 'Unlocks at level 3',
    title: 'Diver, 1898. Unlocks at level 3',
  })
  assert.equal(wordsFor(diver, 1, FIRST_LOOK).lock, 'You are level 1. 2 more levels to go.')
  const watchman = factsAt(3)
  assert.equal(wordsFor(watchman, 1, FIRST_LOOK).lock, 'You are level 1. Level 5 waits in the live match.')
  assert.equal(wordsFor(watchman, 3, FIRST_LOOK).lock, 'You are level 3. Level 5 waits in the live match.')
  assert.equal(wordsFor(watchman, 4, FIRST_LOOK).lock, 'You are level 4. 1 more level to go.')
  assert.equal(wordsFor(diver, 3, FIRST_LOOK).button, 'Play as the Diver')
  assert.equal(wordsFor(diver, 3, 'diver').button, 'You are the Diver')
  assert.equal(wordsFor(factsAt(0), 1, FIRST_LOOK).lock, 'Yours from the start.')
})

const pen: unknown = new Proxy(() => undefined, {
  get: (_target, key) => (key === 'data' ? [] : key === Symbol.toPrimitive ? () => 10 : pen),
  set: () => true,
  apply: () => pen,
})

class Part {
  static readonly byId = new Map<string, Part>()
  readonly style = {}
  readonly dataset = {}
  readonly kept = new Map<string, string>()
  readonly parts: Part[] = []
  readonly classList = { add: () => undefined, toggle: () => undefined }
  textContent = ''
  hidden = false
  tabIndex = 0
  offsetLeft = 0
  offsetWidth = 360
  clientWidth = 330
  width = 1
  height = 1
  onclick: (() => void) | null = null

  setAttribute(key: string, value: string): void {
    this.kept.set(key, value)
  }

  append(...parts: Part[]): void {
    this.parts.push(...parts)
  }

  replaceChildren(...parts: Part[]): void {
    this.parts.splice(0, this.parts.length, ...parts)
  }

  contains(part: unknown): boolean {
    return part === this || this.parts.some((p) => p instanceof Part && p.contains(part))
  }

  getContext(): unknown {
    return pen
  }

  getBoundingClientRect(): { width: number } {
    return { width: 360 }
  }

  querySelector(): null {
    return null
  }

  addEventListener(): void {
    return
  }

  focus(): void {
    Object.assign(document, { activeElement: this })
  }

  animate(): { cancel(): void } {
    return { cancel: () => undefined }
  }
}

const partOf = (id: string): Part => {
  const part = Part.byId.get(id) ?? new Part()
  Part.byId.set(id, part)
  return part
}

interface Visit {
  said: string[]
  choice: { look: LookId; seen: LookId[] }
  press(code: string, more?: object): boolean
  radio(i: number): Part
}

function visit(level: number, look: LookId, seen: LookId[] = []): Visit {
  Part.byId.clear()
  Object.assign(globalThis, {
    HTMLElement: Part,
    HTMLButtonElement: Part,
    HTMLCanvasElement: Part,
    ResizeObserver: class {
      observe(): void {
        return
      }
    },
    document: { getElementById: partOf, createElement: () => new Part(), activeElement: null },
    matchMedia: () => ({ matches: true }),
    devicePixelRatio: 1,
  })
  const said: string[] = []
  const choice = { look, seen }
  const roster = createRoster(choice, {
    level: () => level,
    save: () => void said.push('save'),
    wear: (id) => void said.push(`wear ${id}`),
    show: (id) => void said.push(`show ${id}`),
    back: () => void said.push('back'),
    sound: () => undefined,
  })
  roster.prepare()
  return {
    said,
    choice,
    press(code, more = {}) {
      let eaten = false
      const event = { code, repeat: false, timeStamp: 0, target: null, preventDefault: () => (eaten = true), ...more }
      roster.press(event as unknown as KeyboardEvent)
      return eaten
    },
    radio: (i) => partOf('strip').parts[i + 1] ?? assert.fail(),
  }
}

test('arrows and letters walk round the strip, and looking is free', () => {
  const v = visit(1, FIRST_LOOK)
  for (const code of ['ArrowRight', 'KeyD', 'ArrowLeft', 'KeyA', 'KeyA']) assert.equal(v.press(code), true)
  assert.deepEqual(v.said, ['show aviator', 'show diver', 'show aviator', 'show surveyor', 'show engineer'])
  assert.deepEqual(
    CAST.map((_, i) => v.radio(i).kept.get('aria-checked')),
    ['false', 'false', 'false', 'false', 'false', 'false', 'true'],
  )
  assert.equal(v.press('KeyW'), false)
  assert.deepEqual(v.choice, { look: FIRST_LOOK, seen: [] })
})

test('a held arrow does not race through the characters', () => {
  const v = visit(1, FIRST_LOOK)
  v.press('ArrowRight', { timeStamp: 1000 })
  for (let t = 1030; t < 1440; t += 30) v.press('ArrowRight', { timeStamp: t, repeat: true })
  assert.deepEqual(v.said, ['show aviator', 'show diver'])
})

test('Enter takes an open character and goes back, and a locked one stays locked', () => {
  const v = visit(2, FIRST_LOOK, ['aviator'])
  v.press('ArrowRight')
  v.press('ArrowRight')
  v.press('Enter')
  assert.deepEqual(v.said, ['show aviator', 'show diver'])
  v.press('ArrowLeft')
  v.press('Enter', { repeat: true })
  v.press('Enter')
  assert.deepEqual(v.said.slice(2), ['show aviator', 'save', 'wear aviator', 'back'])
  assert.equal(v.choice.look, 'aviator')
})

test('Enter on the own character and Escape only go back', () => {
  const v = visit(3, 'diver', ['aviator', 'diver'])
  v.press('Enter')
  v.press('ArrowRight')
  v.press('Escape')
  assert.deepEqual(v.said, ['back', 'show watchman', 'back'])
  assert.equal(v.choice.look, 'diver')
})

test('Enter on the Back button is left to the browser', () => {
  const v = visit(3, FIRST_LOOK, ['aviator', 'diver'])
  v.press('ArrowRight')
  assert.equal(v.press('Enter', { target: partOf('unmuster') }), false)
  assert.equal(v.press('Enter', { target: v.radio(1) }), true)
  assert.equal(v.choice.look, 'aviator')
})

test('a new character loses its mark when it has been looked at, a locked one keeps its chance', () => {
  const v = visit(2, FIRST_LOOK)
  assert.match(v.radio(1).kept.get('aria-label') ?? '', /New$/)
  v.press('ArrowRight')
  assert.deepEqual(v.choice.seen, ['aviator'])
  assert.doesNotMatch(v.radio(1).kept.get('aria-label') ?? '', /New$/)
  v.press('ArrowRight')
  assert.deepEqual(v.choice.seen, ['aviator'])
  assert.deepEqual(v.said, ['save', 'show aviator', 'show diver'])
})

test('the focus follows the arrows while it is in the strip', () => {
  const v = visit(1, FIRST_LOOK)
  v.press('ArrowRight')
  assert.equal(document.activeElement, null)
  v.radio(1).focus()
  v.press('ArrowRight')
  assert.equal(document.activeElement, v.radio(2))
})

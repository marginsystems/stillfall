import assert from 'node:assert/strict'
import test from 'node:test'
import { createWords } from '../src/ui/words.ts'

class Part {
  readonly style: Record<string, string> = {}
  readonly names = new Map<string, string>()
  readonly classList = { add: (name: string) => this.names.set('class', name) }
  kids: Part[] = []
  textContent = ''
  className = ''
  setAttribute(name: string, value: string): void {
    this.names.set(name, value)
  }
  append(...parts: Part[]): void {
    this.kids.push(...parts)
  }
  replaceChildren(...parts: Part[]): void {
    this.kids = parts
  }
  animate(): object {
    return { cancel: () => undefined, onfinish: null }
  }
}

const spoken = (host: Part): string[] =>
  host.kids.filter((k) => k.names.get('aria-hidden') === 'false').map((k) => k.textContent)

test('loading words are all on the page from the start and only one is read out', () => {
  Object.assign(globalThis, {
    document: { createElement: () => new Part() },
    matchMedia: () => ({ matches: false }),
  })
  const host = new Part()
  host.textContent = 'Loading the town'
  const say = createWords(host as unknown as HTMLElement, ['Loading soldiers', 'Drawing'])
  const lines = [...host.kids]
  assert.deepEqual(
    lines.map((k) => k.textContent),
    ['Loading the town', 'Loading soldiers', 'Drawing'],
  )
  assert.deepEqual(spoken(host), ['Loading the town'])
  for (const k of lines.slice(1)) {
    const opacity = Number(k.style.opacity)
    assert.ok(opacity > 0 && opacity * 255 < 0.6, `${k.textContent} has an opacity of ${opacity}`)
  }
  for (const text of ['Loading soldiers', 'Loading soldiers', 'Drawing', 'Loading the town']) {
    say(text)
    assert.deepEqual(spoken(host), [text])
  }
  assert.deepEqual(host.kids, lines)
  say('Something went wrong')
  assert.deepEqual(spoken(host), ['Something went wrong'])
  assert.equal(host.kids.length, 4)
  say('The start failed', true)
  say('Drawing')
  assert.deepEqual(spoken(host), ['The start failed'])
})

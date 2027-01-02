import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { touchOnly } from '../src/ui/standby.ts'

const device =
  (...answers: string[]) =>
  (query: string): boolean =>
    answers.includes(query)

const COARSE = '(pointer: coarse)'
const ANY_FINE = '(any-pointer: fine)'

test('a phone gets the light start', () => {
  assert.equal(touchOnly(device(COARSE)), true)
})

test('a computer, a touch laptop and a tablet with a trackpad load the game', () => {
  assert.equal(touchOnly(device(ANY_FINE)), false)
  assert.equal(touchOnly(device(COARSE, ANY_FINE)), false)
  assert.equal(touchOnly(device()), false)
})

test('the light start offers no way into the game, which takes three times the memory a phone gives a page', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  const title = page.slice(page.indexOf('<section id="title"'), page.indexOf('<section id="pause"'))
  const buttons = [...title.matchAll(/<button[^>]*>/g)].map(([tag]) => tag)
  assert.deepEqual(buttons, [
    '<button id="go" class="primary">',
    '<button class="second" data-armory>',
    '<button id="cast" class="second">',
    '<button class="plain" data-controls>',
    '<button class="plain" data-ranking>',
    '<button id="solo" class="plain" data-when="live" inert>',
    '<button class="plain" data-update inert>',
  ])
  const style = await readFile(new URL('../src/style.css', import.meta.url), 'utf8')
  assert.match(style, /body\[data-still\] \.act \{\s*display: none;/)
  const act = title.slice(title.indexOf('<div class="act">'), title.indexOf('<div class="rise"'))
  for (const way of ['id="go"', 'data-armory', 'id="cast"']) assert.ok(act.includes(way), `${way} stays on a phone`)
})

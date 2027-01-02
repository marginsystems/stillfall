import assert from 'node:assert/strict'
import test from 'node:test'
import { trialLink } from '../src/game/arcade.ts'
import { createParty } from '../src/game/party.ts'
import type { Party, Shared } from '../src/game/party.ts'
import { isCode, readText } from '../src/net/messages.ts'
import type { Friends, Told } from '../src/net/messages.ts'
import { defaultBinds, isBound, rebind } from '../src/binds.ts'
import { company, KEY, partyText, waitingText } from '../src/ui/party.ts'

const CODE = 'k7m3p9qx'
const LINK = 'https://stillfall.test/?room='

interface Desk {
  party: Party
  said: object[]
  rooms: (string | null)[]
  changes: number
  share: (name: string) => Promise<Shared>
  hear(text: object): boolean
}

function desk(name: string | null = null, arcade = true): Desk {
  let byte = 0
  const d: Desk = {
    said: [],
    rooms: [],
    changes: 0,
    share: (code) => Promise.resolve({ link: LINK + code, copied: true }),
    hear: (text) => d.party.hear(readText(JSON.stringify(text)) ?? assert.fail()),
    party: createParty({
      room: arcade
        ? {
            name,
            set: (code) => void d.rooms.push(code),
            share(code) {
              d.rooms.push(code)
              return d.share(code)
            },
          }
        : null,
      random: (bytes) => bytes.map(() => byte++),
      tell: (wish) => void d.said.push(wish),
      change: () => void d.changes++,
    }),
  }
  return d
}

const welcome: Told = { t: 'welcome', people: 0, friends: true }
const news = (over: Partial<Friends> = {}): object => ({ t: 'friends', code: CODE, of: 'Ana', ...over })
const words = ({ party }: Desk): string => (partyText(party) ?? []).join(' / ')

test('nothing is offered without the arcade or with a server that knows no friends', async () => {
  const alone = desk(CODE, false)
  alone.hear(welcome)
  assert.deepEqual([alone.party.able, alone.party.code], [false, null])
  const old = desk(CODE)
  old.hear({ t: 'welcome', people: 3 })
  assert.deepEqual([old.party.able, old.party.code, words(old)], [false, null, ''])
  assert.deepEqual(await old.party.invite(), { link: null, copied: false })
  assert.deepEqual([old.said, old.rooms], [[], []], 'the address keeps the link for later')
})

test('whoever comes through a link asks whose match it is, after every welcome', () => {
  const d = desk(CODE)
  assert.equal(words(d), "Your friends' match / Looking for it")
  assert.deepEqual(d.said, [])
  d.hear(welcome)
  assert.deepEqual(d.said, [{ code: CODE }])
  assert.equal(d.hear(news({ here: ['Ana'] })), false)
  assert.equal(words(d), "Ana's match / Ana is playing")
  d.hear(welcome)
  assert.deepEqual(d.said, [{ code: CODE }, { code: CODE }])
})

test('one press makes a code, tells the server and copies the link, all in that press', async () => {
  const d = desk()
  d.hear(welcome)
  assert.deepEqual([d.party.able, d.said], [true, []])
  const pressed = d.party.invite()
  const code = d.party.code ?? assert.fail()
  assert.ok(isCode(code))
  assert.deepEqual(d.said, [{ code, make: true, fill: 'bots' }])
  assert.deepEqual(d.rooms, [code], 'browsers copy only while the press counts')
  assert.equal(words(d), 'Your match / Nobody else is here yet')
  assert.deepEqual(await pressed, { link: LINK + code, copied: true })
  assert.deepEqual(d.party.shared, { link: LINK + code, copied: true })
  d.hear(news({ code, own: true, coming: ['Ben'] }))
  assert.equal(words(d), 'Your match / Ben is on the way')
  await d.party.invite()
  assert.deepEqual([d.said.length, d.rooms], [1, [code, code]], 'the next press copies the same link')
})

test('a code the server has not confirmed is made again after a lost line, a known one is not', async () => {
  const d = desk()
  d.hear(welcome)
  await d.party.invite()
  const code = d.party.code ?? assert.fail()
  d.party.choose('nobody')
  d.hear(welcome)
  assert.deepEqual(d.said.at(-1), { code, make: true, fill: 'nobody' })
  d.hear(news({ code, own: true, fill: 'nobody' }))
  d.hear(welcome)
  assert.deepEqual(d.said.at(-1), { code })
})

test('a link that has ended says so, leaves the address and makes room for a new one', async () => {
  const d = desk(CODE)
  d.hear(welcome)
  assert.equal(d.hear({ t: 'friends', code: CODE, gone: true }), true)
  assert.deepEqual([d.party.code, d.rooms], [null, [null]])
  assert.equal(words(d), 'This link has ended / Play online takes you to the live match')
  d.hear(welcome)
  assert.equal(d.said.length, 1)
  d.party.enter()
  assert.equal(words(d), '')
  d.hear({ t: 'friends', code: CODE, gone: true })
  assert.equal(words(d), '', 'an answer to an old question changes nothing')
  await d.party.invite()
  assert.equal(words(d), 'Your match / Nobody else is here yet')
})

test('a full match offers the next one, and Play online then leaves the friends', () => {
  const d = desk(CODE)
  d.hear(welcome)
  assert.equal(d.hear(news({ full: true, here: ['Ana', 'Ben'] })), true)
  assert.equal(words(d), "Ana's match is full / Play online takes you to the next one")
  assert.equal(d.hear(news({ here: ['Ana'] })), false)
  d.party.enter()
  assert.equal(d.party.code, CODE, 'with a free place Play online stays with them')
  d.hear(news({ full: true }))
  assert.equal(words(d), 'No match is free for friends / Play online takes you to the live match')
  d.party.enter()
  assert.deepEqual([d.party.code, d.rooms, d.said.at(-1)], [null, [null], {}])
})

test('only whoever made the link chooses, and sees the choice at once', () => {
  const guest = desk(CODE)
  guest.hear(welcome)
  guest.hear(news())
  guest.party.choose('anyone')
  assert.deepEqual(guest.said, [{ code: CODE }])
  const maker = desk(CODE)
  maker.hear(welcome)
  maker.hear(news({ own: true }))
  maker.party.choose('anyone')
  assert.deepEqual(maker.said.at(-1), { code: CODE, fill: 'anyone' })
  assert.equal(maker.party.news?.fill, 'anyone')
})

test('a link that could not be copied is kept to be shown, unless the player has left meanwhile', async () => {
  const d = desk(CODE)
  d.hear(welcome)
  d.share = () => Promise.resolve({ link: LINK, copied: false })
  await d.party.invite()
  assert.deepEqual(d.party.shared, { link: LINK, copied: false })
  const pressed = d.party.invite()
  d.party.leave()
  assert.deepEqual(await pressed, { link: null, copied: false })
  assert.deepEqual([d.party.code, d.party.shared, d.said.at(-1)], [null, null, {}])
  const before = d.said.length
  d.party.leave()
  assert.equal(d.said.length, before)
})

test('the words say who is there', () => {
  assert.equal(company(['Ana']), 'Ana')
  assert.equal(company(['Ana', 'Ben']), 'Ana and Ben')
  assert.equal(company(['Ana', 'Ben', 'Cleo']), 'Ana and 2 more')
  const d = desk(CODE)
  d.hear(welcome)
  for (const [over, line] of [
    [{}, 'Nobody is here right now'],
    [{ own: true }, 'Nobody else is here yet'],
    [{ here: ['Ana', 'Ben'], coming: ['Cleo'] }, 'Ana and Ben are playing'],
    [{ coming: ['Ben', 'Ana', 'Cleo'] }, 'Ana is waiting for you'],
    [{ coming: ['Ben', 'Cleo'] }, 'Ben and Cleo are on the way'],
    [{ own: true, coming: ['Ben', 'Cleo', 'Dora'] }, 'Ben and 2 more are on the way'],
  ] as const) {
    d.hear(
      news({
        ...over,
        here: [...('here' in over ? over.here : [])],
        coming: [...('coming' in over ? over.coming : [])],
      }),
    )
    assert.equal(words(d).split(' / ')[1], line)
  }
})

test('whoever waits alone hears when somebody is on the way', () => {
  const d = desk(CODE)
  d.hear(welcome)
  const says = (binds = defaultBinds()): string => waitingText(d.party, !isBound(binds, KEY))
  assert.equal(says(), 'Waiting for your friends. Press K to copy the link.')
  const taken = says(rebind(defaultBinds(), 'reload', 1, KEY))
  assert.equal(taken, 'Waiting for your friends. Press Esc for the link.', 'nobody is promised a key they use')
  d.hear(news({ own: true, coming: ['Ben'] }))
  assert.equal(says(), 'Ben is on the way.')
})

test('the link of a local match leads back to the same server and leaves the own name out', () => {
  const own = 'http://localhost:4173/?mute&server=ws%3A%2F%2F127.0.0.1%3A8834%2Fv1%2Fstillfall&as=Ana&room=old'
  const link = new URL(trialLink(own, CODE, true))
  assert.deepEqual([link.searchParams.get('room'), link.searchParams.get('as')], [CODE, null])
  assert.equal(link.searchParams.get('server'), 'ws://127.0.0.1:8834/v1/stillfall')
  const page = new URL(trialLink(own, null, false))
  assert.deepEqual([page.searchParams.get('room'), page.searchParams.get('as')], [null, 'Ana'])
})

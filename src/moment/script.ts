import { BOARD } from '../sim/arena.ts'
import type { Cause } from '../sim/types.ts'

export const TIMES = {
  alone: 1.5,
  over: BOARD - 0.3,
  most: 7,
  leave: 0.2,
  open: 0.3,
  close: 0.35,
  guard: 0.4,
  stale: 1,
  slack: 0.1,
  hurry: 0.5,
  slip: 1.5,
  fall: 0.8,
} as const

export const TAPE = {
  kept: 12,
  lead: 3,
  short: 1.2,
  least: 0.5,
  after: 1.2,
} as const

export const PACE = {
  slow: 1 / 3,
  before: 0.1,
  hold: 0.12,
  ramp: 0.12,
  near: 0.3,
  blend: 0.3,
  share: 0.35,
  fastest: 3,
  brake: 0.66,
} as const

export const CHAIN = { gap: 4, span: 6, fewest: 2 } as const

export const WORTH = {
  close: 120,
  apart: 0.6,
  grows: 0.35,
  head: 30,
  far: { from: 25, each: 0.8, most: 40 },
  knife: 35,
  behind: 15,
  stop: 25,
  slowed: 12,
  glass: 12,
  streak: { from: 5, points: 40 },
  person: 25,
} as const

export const NOTED = { far: 50, streak: 5 } as const

export const LENS = {
  back: 2.3,
  beside: 0.62,
  lift: 0.16,
  stand: 1.58,
  crouch: 1.1,
  slide: 0.9,
  near: 5,
  far: 80,
  deep: 14,
  turn: 9,
  settle: 5,
  duck: 12,
  soon: 0.25,
  lanes: [1, 0.5, 0],
  free: 0.9,
  feelers: [
    { turn: 0.25, trust: 0.8 },
    { turn: -0.25, trust: 0.8 },
    { turn: 0.55, trust: 0.45 },
    { turn: -0.55, trust: 0.45 },
  ],
  tilt: 0.6,
  view: { ahead: 6, aside: 0.36, poor: 0.65, better: 0.2, patience: 0.35 },
  wide: 58,
  aimed: 38,
  tight: 30,
  body: 1.8,
  share: 0.34,
  eager: 0.45,
  rush: { from: -0.06, takes: 0.2, short: 4.2, least: 2, low: 0.35 },
  lifts: [0.2, 0.9, 1.8],
  turns: [0, 0.35, -0.35, 0.8, -0.8, 1.4, -1.4],
} as const

const NUMBERS = [
  'NO',
  'ONE',
  'TWO',
  'THREE',
  'FOUR',
  'FIVE',
  'SIX',
  'SEVEN',
  'EIGHT',
  'NINE',
  'TEN',
  'ELEVEN',
  'TWELVE',
]
const inWords = (n: number): string => NUMBERS[n] ?? String(n)

const THINGS: Partial<Record<Cause, string>> = {
  blast: 'BLAST',
  frag: 'GRENADE',
  saw: 'SAW BLADE',
  tools: 'TOOL',
  knife: 'CUT',
}

export const WORDS = {
  title: { round: 'MOMENT OF THE ROUND', match: 'MOMENT OF THE MATCH' },
  skip: 'ANY KEY TO SKIP',
  atOnce: (n: number, what: string): string => `${inWords(n)} WITH ONE ${what}`,
  within: (n: number, seconds: number): string =>
    `${inWords(n)} IN ${inWords(seconds)} SECOND${seconds === 1 ? '' : 'S'}`,
  one: (cause: Cause): string => THINGS[cause] ?? 'ROUND',
  heads: (n: number, of: number): string => (n === of ? 'ALL HEADSHOTS' : `${inWords(n)} HEADSHOTS`),
  knife: (n: number, of: number): string => (n === of ? 'ALL WITH THE KNIFE' : `${inWords(n)} WITH THE KNIFE`),
  stop: 'DURING A FULL STOP',
  slowed: 'IN STOPPED TIME',
  far: (metres: number): string => `FROM ${metres} METRES`,
  streak: (kills: number): string => `ENDED A STREAK OF ${inWords(kills)}`,
} as const

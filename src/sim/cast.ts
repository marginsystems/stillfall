export type LookId = 'surveyor' | 'aviator' | 'diver' | 'watchman' | 'astronaut' | 'surgeon' | 'engineer'

export interface LookFacts {
  id: LookId
  name: string
  year: number
  line: string
  level: number
}

export const CAST: readonly LookFacts[] = [
  {
    id: 'surveyor',
    name: 'Surveyor',
    year: 1974,
    line: 'Came to measure the storm. Still waiting for the second reading.',
    level: 1,
  },
  { id: 'aviator', name: 'Aviator', year: 1917, line: 'Flew into one cloud too many.', level: 2 },
  {
    id: 'diver',
    name: 'Diver',
    year: 1898,
    line: 'Went down for a lost anchor. Came up in the reactor pool.',
    level: 3,
  },
  {
    id: 'watchman',
    name: 'Watchman',
    year: 1993,
    line: 'Guarded the fence long after everyone had left.',
    level: 5,
  },
  {
    id: 'astronaut',
    name: 'Astronaut',
    year: 1989,
    line: 'Splashed down on time. The sea was not there.',
    level: 8,
  },
  { id: 'surgeon', name: 'Surgeon', year: 1665, line: 'Has one cure for everything.', level: 11 },
  {
    id: 'engineer',
    name: 'Engineer',
    year: 2093,
    line: 'Sent back to repair the clock. Nobody said who broke it.',
    level: 15,
  },
]

export const FIRST_LOOK: LookId = 'surveyor'

export const lookOf = (v: unknown): LookId | null => CAST.find((c) => c.id === v)?.id ?? null

export const factsOf = (id: LookId): LookFacts => CAST.find((c) => c.id === id) ?? CAST[0]

export function wornAt(level: number, look: LookId): LookId {
  const { id, level: opens } = factsOf(look)
  return opens <= level ? id : FIRST_LOOK
}

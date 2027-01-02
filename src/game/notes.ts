export interface Note {
  version: string
  at: string
  title: string
  lines: readonly string[]
}

export const NOTES: readonly Note[] = [
  {
    version: '0.8.2',
    at: '2027-01-02T20:40:00Z',
    title: 'Slide, grenades, and a time bubble that protects you',
    lines: [
      'Slide: press crouch while you run. Jump out of it to keep your speed, or crouch again to be up at once.',
      'Time bubbles everybody can see. Who opens one first owns the place, and one hit breaks it.',
      'Grenades in single player: G throws a frag, E a flashbang or smoke, B changes which. Hold time, and they hang in the air.',
      'After a round everybody keeps walking. Bots say that they are bots, and the scoreboard shows the ping.',
      'Graphics settings, a lower mouse sensitivity and one of its own for aiming. Turning is much quicker when the graphics card is busy.',
      'Moving and jumping cost accuracy, and recoil climbs the same way every time, so you can learn it.',
      'The fallen stay where they fell, and you can stand on canopies, awnings and roofs.',
    ],
  },
  {
    version: '0.8.1',
    at: '2027-01-02T19:50:00Z',
    title: 'New menus, and a notice that stays',
    lines: [
      'Play online and Single player are two buttons now. The bullet camera is for single player.',
      'Settings on three pages, and the leaderboard is one click away.',
      'When a new version is live you see it, in a match too. U loads it.',
      'Patch notes, here.',
    ],
  },
  {
    version: '0.8.0',
    at: '2027-01-02T18:23:00Z',
    title: 'A second rifle, weapon parts and six characters',
    lines: [
      'The C-16 Metronome: a second rifle, from level 4.',
      'Grip, muzzle brake, silencer and long magazine, to fit in the armory.',
      'Six new characters to unlock, from an aviator to an astronaut.',
    ],
  },
]

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const STEPS = [
  [365 * DAY, 'year'],
  [30 * DAY, 'month'],
  [7 * DAY, 'week'],
  [DAY, 'day'],
  [HOUR, 'hour'],
  [MINUTE, 'minute'],
] as const

export function ago(at: string, now: number): string {
  const seconds = (now - Date.parse(at)) / 1000
  for (const [size, word] of STEPS) {
    const n = Math.floor(seconds / size)
    if (n >= 1) return `${n} ${word}${n === 1 ? '' : 's'} ago`
  }
  return 'just now'
}

export const isNews = (seen: string, returning: boolean): boolean => returning && seen !== NOTES[0].version

interface DialFacts {
  name: string
  level: number
}

export const DIALS: readonly [DialFacts, ...DialFacts[]] = [
  { name: 'Enamel', level: 1 },
  { name: 'Silver Sunray', level: 6 },
  { name: 'Salmon', level: 12 },
  { name: 'Black Lacquer', level: 19 },
  { name: 'Guilloche', level: 25 },
]

export const dialAt = (level: number): DialFacts => DIALS.reduce((a, d) => (d.level <= level ? d : a), DIALS[0])

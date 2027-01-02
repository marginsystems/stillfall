import type { Site } from './site.ts'

const BALCONY = 3.6
const HUT = 9
const TOWER = 10.45

export function lookout(site: Site): void {
  site.put('drum', [-14.6, BALCONY, -5.95], 1.1, { solid: 'metal', shrink: 1, support: 'floor' })
  const rack = site.put('shelves', [-14.38, BALCONY, -5.35], 0, {
    solid: 'metal',
    shrink: 1,
    support: 'floor',
  })
  site.put('thermos', [-14.78, BALCONY + site.top('shelves'), -5.3], 0.7, { on: rack })
  site.put('crate2', [-22.05, HUT, -9.3], 1.5, { solid: 'wood', shrink: 1, support: 'floor' })
  const seat = [-24.3, TOWER, -8.6] as const
  const chair = site.put('chair', [...seat], Math.PI, { solid: false, support: 'floor' })
  site.put('thermos', [seat[0] + 0.5, TOWER, seat[2] - 0.1], 2.1, { solid: false, support: 'floor' })
  site.put('suitcase', [seat[0] - 0.95, TOWER, seat[2] + 0.1], 1.4, { solid: false, support: 'floor' })
  site.put('books', [seat[0], TOWER + 0.446, seat[2] - 0.02], 1.77, { on: chair })
}

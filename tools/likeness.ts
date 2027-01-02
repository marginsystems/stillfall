export interface Picture {
  rgba: Uint8Array
  image: Buffer
}

interface Apart {
  most: number
  mean: number
  seen: number
  shift: [number, number, number]
}

const SEEN = 24
const MOST_SEEN = 0.08
const MOST_SHIFT = 3

export function apart(a: Pick<Picture, 'rgba'>, b: Pick<Picture, 'rgba'>): Apart {
  if (a.rgba.length !== b.rgba.length) throw Error('The pictures differ in size')
  const pixels = a.rgba.length / 4
  const shift: [number, number, number] = [0, 0, 0]
  let [most, sum, seen] = [0, 0, 0]
  for (let i = 0; i < a.rgba.length; i += 4) {
    let d = 0
    for (let c = 0; c < 3; c++) {
      const by = b.rgba[i + c] - a.rgba[i + c]
      shift[c] += by / pixels
      d = Math.max(d, Math.abs(by))
    }
    most = Math.max(most, d)
    if (d > SEEN) seen++
    sum += d
  }
  return { most, mean: sum / pixels, seen: seen / pixels, shift }
}

export const far = ({ seen, shift }: Apart): boolean =>
  seen > MOST_SEEN || shift.some((by) => Math.abs(by) > MOST_SHIFT)

export const told = ({ most, mean, seen, shift }: Apart): string =>
  `mean ${mean.toFixed(3)} of 255, at most ${most}, ${(seen * 100).toFixed(2)}% of the pixels by more than ${SEEN}, colour ${shift.map((by) => by.toFixed(2)).join(' ')}`

export function rows(cells: readonly Readonly<Record<string, string>>[]): string {
  const heads = [...new Set(cells.flatMap((row) => Object.keys(row)))]
  const wide = heads.map((head) => Math.max(head.length, ...cells.map((row) => (row[head] ?? '-').length)))
  const line = (texts: string[]): string => `| ${texts.map((text, i) => text.padEnd(wide[i])).join(' | ')} |`
  return [
    line(heads),
    line(wide.map((n) => '-'.repeat(n))),
    ...cells.map((row) => line(heads.map((head) => row[head] ?? '-'))),
  ].join('\n')
}

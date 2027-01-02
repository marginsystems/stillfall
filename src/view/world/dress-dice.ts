export type Roll = () => number

export function roll(seed: number): Roll {
  let s = (Math.abs(Math.round(seed)) % 2147483646) + 1
  const next = (): number => {
    s = (s * 48271) % 2147483647
    return s / 2147483647
  }
  for (let i = 0; i < 4; i++) next()
  return next
}

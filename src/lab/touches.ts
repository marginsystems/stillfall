import type { GadgetRig } from '../view/gadgets/rig.ts'

export const touches = (fitted: GadgetRig['fitted'], whose = ''): Record<string, string> =>
  Object.fromEntries(
    Object.entries(fitted)
      .filter(([k]) => k.startsWith(whose))
      .map(([k, f]) => [
        k,
        `${f.touches.map((t) => (t ? 'x' : '.')).join('')} ${f.gaps.map((x) => (x * 1000).toFixed(1)).join(',')}`,
      ]),
  )

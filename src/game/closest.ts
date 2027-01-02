interface Work {
  sharpen: (folder?: string) => void
  refine: (ground?: boolean) => void
}

const ON_THE_GROUND = ['world/decals', 'world/leaves']

export function closestFirst(inHand: readonly string[], { sharpen, refine }: Work): void {
  for (const folder of [...inHand, ...ON_THE_GROUND]) sharpen(folder)
  refine(true)
  sharpen('arms/')
  refine()
  sharpen('soldiers/')
  sharpen()
}

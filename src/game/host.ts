type HostEvent =
  | { type: 'start'; seed: number }
  | { type: 'score'; points: number; kills: number; heads: number }
  | { type: 'end'; points: number; kills: number; heads: number; won: boolean }
  | { type: 'screen'; screen: string }

interface Host {
  seed?: number
  on?(event: HostEvent): void
}

declare global {
  interface Window {
    stillfallHost?: Host
  }
}

export function tell(event: HostEvent): void {
  try {
    window.stillfallHost?.on?.(event)
  } catch (e) {
    console.warn('The host failed', e)
  }
}

export const hostSeed = (): number => {
  const s = window.stillfallHost?.seed
  return typeof s === 'number' && Number.isFinite(s) && s > 0 ? Math.floor(s) : 0
}

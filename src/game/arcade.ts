import type { Session } from '../net/link.ts'
import type { Updates } from '../ui/update.ts'

interface Signed {
  signedIn: boolean
  name: string | null
}

export interface Account {
  status(): Promise<Signed & { ask: boolean }>
  shown(reason: string): unknown
  signup(): Promise<{ opened: boolean }>
  onchange: ((signed: Signed) => void) | null
}

interface Arcade {
  score?(value: number, options: { unit: 'pts'; board: string; checkpoint: boolean }): unknown
  ready?(): unknown
  update?: Updates
  realtime?: { session?(): Promise<Session | null> }
  feedback?: { open(): unknown }
  account?: Account
}

declare global {
  interface Window {
    OWA?: Arcade
  }
}

const HOME = ['localhost', '127.0.0.1']

export function ready(): void {
  try {
    window.OWA?.ready?.()
  } catch (e) {
    console.warn(e)
  }
}

export function report(points: number, final: boolean): void {
  if (points < 1) return
  try {
    window.OWA?.score?.(points, { unit: 'pts', board: 'score', checkpoint: !final })
  } catch (e) {
    console.warn('The score was not sent', e)
  }
}

export const account = (): Account | null => window.OWA?.account ?? null

export function feedback(): (() => unknown) | undefined {
  const form = window.OWA?.feedback
  return form && (() => form.open())
}

export function trialSession(search: string, host: string): Session | null {
  const params = new URLSearchParams(search)
  const server = params.get('server')
  if (!server || !HOME.includes(host)) return null
  return { server, ticket: `dev:${params.get('as') ?? 'Visitor'}` }
}

export async function session(): Promise<Session | null> {
  return trialSession(location.search, location.hostname) ?? (await window.OWA?.realtime?.session?.()) ?? null
}

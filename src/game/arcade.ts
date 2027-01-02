import type { Session } from '../net/link.ts'
import type { Updates } from '../ui/update.ts'
import type { Room } from './party.ts'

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
  room?: Room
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

export function trialLink(href: string, name: string | null, forOthers: boolean): string {
  const url = new URL(href)
  url.searchParams.delete('room')
  if (name !== null) url.searchParams.set('room', name)
  if (forOthers) url.searchParams.delete('as')
  return url.href
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

function trialRoom(): Room | null {
  if (!trialSession(location.search, location.hostname)) return null
  const put = (name: string | null): void => history.replaceState(null, '', trialLink(location.href, name, false))
  return {
    name: new URLSearchParams(location.search).get('room'),
    set: put,
    async share(name) {
      put(name)
      const link = trialLink(location.href, name, true)
      return { link, copied: await copy(link) }
    },
  }
}

export const room = (): Room | null => window.OWA?.room ?? trialRoom()

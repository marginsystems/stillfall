import type { Dial } from './dial.ts'
import { el, find } from './dom.ts'
import { createBoard } from './flaps.ts'
import { createScreens } from './screens.ts'

export function touchOnly(matches: (query: string) => boolean): boolean {
  return matches('(pointer: coarse)') && !matches('(any-pointer: fine)')
}

export async function standby(dial: Pick<Dial, 'stop' | 'open'>, settle: number): Promise<void> {
  const still = el('img')
  still.id = 'still'
  still.alt = ''
  still.src = `${import.meta.env.BASE_URL}ui/still.webp`
  document.body.dataset.still = '1'
  find('game', HTMLCanvasElement).replaceWith(still)
  const font = document.fonts.load('700 semi-condensed 40px Archivo', 'STILLFALL')
  await Promise.all([still.decode(), font]).catch((e: unknown) => console.warn('No picture', e))

  const screens = createScreens()
  const name = createBoard(find('name', HTMLElement), { cells: 9, least: 5, ratio: 1.5 })
  addEventListener('resize', () => name.fit())
  dial.stop()
  screens.show('title', settle + 300)
  name.show('STILLFALL', settle + 420)
  setTimeout(() => dial.open(), settle)
}

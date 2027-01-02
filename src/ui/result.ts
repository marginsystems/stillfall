import { mapName } from '../sim/maps.ts'
import type { World } from '../sim/types.ts'
import { calm, el, find } from './dom.ts'
import { createBoard } from './flaps.ts'
import type { Board } from './flaps.ts'

interface Tile {
  board: Board
  text: HTMLElement
  cells: number
  read(w: World, chain: number): string
}

interface Result {
  write(w: World, won: boolean, chain: number): void
  play(turn: () => void): void
  fit(): void
  needs(): (() => void)[]
}

const TILES = [
  ['Kills', 3, (w) => String(w.player.kills)],
  ['Headshots', 3, (w) => String(w.stats.heads)],
  ['Longest shot', 4, (w) => `${Math.min(999, Math.round(w.stats.longest))}M`],
  ['Best chain', 2, (_w, chain) => String(Math.min(99, chain))],
] as const satisfies readonly (readonly [string, number, (w: World, chain: number) => string])[]

const lineOf = (t: Tile): string => (t.text.textContent ?? '').padStart(t.cells)
const many = (n: number, one: string): string => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`

export function createResult(): Result {
  const name = find('outcome', HTMLElement)
  const words = name.querySelector('.sr')
  const title = createBoard(name, { cells: 7, least: 4, ratio: 1.48 })
  const tiles: Tile[] = []
  let outcome = ''
  find('stats', HTMLElement).replaceChildren(
    ...TILES.map(([label, cells, read]) => {
      const tile = el('div')
      tile.style.setProperty('--n', String(cells))
      const value = el('dd', 'board')
      const text = el('span', 'sr')
      value.append(text)
      tile.append(el('dt', '', label), value)
      tiles.push({ board: createBoard(value, { cells, least: 5, ratio: 1.48 }), text, cells, read })
      return tile
    }),
  )
  return {
    write(w, won, chain) {
      outcome = won ? 'Victory' : 'Defeat'
      if (words) words.textContent = outcome
      find('verdict', HTMLElement).textContent = `Survey ${w.score[0]} : ${w.score[1]} Custodians`
      find('again', HTMLElement).textContent = `Play ${mapName(!w.level.blackbriar)}`
      find('points', HTMLElement).textContent = w.points.toLocaleString('en-US')
      const hit = w.stats.shots ? Math.round((100 * w.stats.hits) / w.stats.shots) : 0
      find('rest', HTMLElement).textContent =
        `with ${many(w.player.deaths, 'death')}, ${hit}% accuracy and a best streak of ${w.stats.best}`
      for (const t of tiles) t.text.textContent = t.read(w, chain)
    },
    play(turn) {
      const roll = (board: Board, text: string, delay: number): void => {
        board.blank()
        board.show(text, delay)
        if (!calm()) setTimeout(turn, delay)
      }
      roll(title, outcome, 160)
      tiles.forEach((t, i) => roll(t.board, lineOf(t), 420 + i * 130))
    },
    fit() {
      title.fit()
      for (const t of tiles) t.board.fit()
    },
    needs: () => [...title.needs(outcome), ...tiles.flatMap((t) => t.board.needs(lineOf(t)))],
  }
}

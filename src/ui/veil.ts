import { find, soon } from './dom.ts'
import { createMover } from './mover.ts'
import { SOFT } from './spring.ts'

interface Veil {
  over(picture: HTMLCanvasElement, work: () => void): void
}

export function createVeil(): Veil {
  const canvas = find('veil', HTMLCanvasElement)
  const g = canvas.getContext('2d', { alpha: false })
  const sheet = createMover(canvas, { fade: 0 })
  return {
    over(picture, work) {
      canvas.width = picture.width
      canvas.height = picture.height
      g?.drawImage(picture, 0, 0)
      canvas.hidden = false
      sheet.set({ fade: 1, size: 1 })
      sheet.to({ size: 1.04 }, { spring: SOFT })
      const lift = (): void =>
        sheet.to(
          { fade: 0, size: 1.1 },
          {
            spring: SOFT,
            done: () => {
              canvas.hidden = true
              canvas.width = canvas.height = 1
            },
          },
        )
      soon(() =>
        soon(() => {
          work()
          soon(lift, 120)
        }),
      )
    },
  }
}

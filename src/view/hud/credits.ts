import type { Kill } from '../../sim/types.ts'
import { clamp, damp, ease } from '../../sim/vec.ts'
import { WEAPONS } from '../../sim/weapons.ts'
import { DIM, FOE, INK } from './brush.ts'
import type { Brush } from './brush.ts'

export interface Credit {
  kill: Kill
  seen: number
  struck: boolean
  asked: boolean
  wait: number
}

const wordsOf = ({ cause, head, distance }: Kill): [how: string, far: string] => [
  `${cause === 'blast' ? 'Explosion' : cause === 'frag' ? 'Grenade' : WEAPONS[cause].name}${head ? ', headshot' : ''}`.toUpperCase(),
  `${distance} M`,
]

const back = (wait: number): string => (wait > 0 ? `BACK IN ${Math.ceil(wait)}` : 'REDEPLOYING')

export class Credits {
  private named = 0
  private told = 0

  reset(): void {
    this.named = this.told = 0
  }

  draw(brush: Brush, credit: Credit, width: number, height: number, dt: number): void {
    const { g, font, text, least } = brush
    this.named = damp(this.named, credit.seen > 0.25 ? 1 : 0, 7, dt)
    this.told = damp(this.told, credit.struck ? 1 : 0, 9, dt)
    const low = height * 0.955
    const say = (share: number, rise: number, write: () => void): void => {
      const shown = ease(clamp(share, 0, 1))
      if (shown < 0.01) return
      g.save()
      g.globalAlpha = shown
      g.translate(0, (1 - shown) * rise)
      write()
      g.restore()
    }
    const [how, far] = wordsOf(credit.kill)
    say(this.named, 10, () => {
      font(least(20, 13), 600)
      text(credit.kill.byName.toUpperCase(), width / 2, low + 4, FOE, 'center', 6)
      font(least(12, 10), 500)
      text('KILL CAM', 60, height * 0.055, DIM, 'left', 4)
      text(credit.asked ? back(credit.wait) : 'SPACE TO SKIP', width - 60, height * 0.055, DIM, 'right', 2)
    })
    say(this.told, 10, () => {
      font(least(13, 10), 500)
      text(how, 60, low, INK, 'left', 3)
      text(far, width - 60, low, INK, 'right', 3)
    })
  }
}

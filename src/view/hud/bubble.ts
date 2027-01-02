import { canHold, ownerOver } from '../../sim/bubble.ts'
import type { SimEvent, World } from '../../sim/types.ts'
import { damp, mix } from '../../sim/vec.ts'
import { DIM, FOE, GOLD, TIME } from './brush.ts'
import type { Brush } from './brush.ts'

const LESSONS = 3
const UNDER_FIRE = 2.5
const TOLD = 1.8
const CAUGHT = 0.35

interface Word {
  head: string
  more: string
  color: string
  press?: boolean
}

const OFFER: Word = {
  head: 'TIME BUBBLE',
  more: 'Bullets and people near you slow down',
  color: TIME,
  press: true,
}
const LOST: Word = { head: 'BUBBLE BROKEN', more: 'One hit ends it', color: FOE }

const heldBy = (name: string): Word => ({
  head: `SLOWED BY ${name.toUpperCase()}`,
  more: 'Get out, or break the bubble with one hit',
  color: FOE,
})

const brokeOf = (name: string, killed: boolean): Word => ({
  head: 'BUBBLE BROKEN',
  more: killed ? `${name} went down with it` : `${name} moves at your pace again`,
  color: GOLD,
})

export class TimeBubble {
  private opened = 0
  private shot = 99
  private told = 99
  private news: Word = LOST
  private word: Word | null = null
  private fade = 0
  private beat = 0

  reset(): void {
    this.shot = this.told = 99
    this.fade = 0
    this.word = null
  }

  hear(e: SimEvent, w: World): void {
    if (!w.rules.free) return
    const me = w.player.id
    if (e.type === 'slow' && e.id === me) {
      if (e.on) this.opened++
      if (e.broken) this.tell(LOST)
    }
    if (e.type !== 'hit') return
    if (e.id === me && e.by !== me) this.shot = 0
    if (e.by !== me || e.id === me) return
    const struck = w.actors.find((a) => a.id === e.id)
    if (struck?.person && struck.person.slow > 0.5) this.tell(brokeOf(struck.name, e.killed))
  }

  step(w: World, dt: number): void {
    this.shot += dt
    this.told += dt
    this.beat += dt
    const want = this.wanted(w)
    const same = want?.head === this.word?.head && want?.more === this.word?.more
    this.fade = damp(this.fade, want && same ? 1 : 0, 14, dt)
    if (!same && this.fade < 0.03) this.word = want
  }

  draw({ g, font, text, middle, least }: Brush, y: number, key: string): void {
    const word = this.word
    if (!word || this.fade < 0.01) return
    const x = middle()
    const line = y + mix(6, 0, this.fade)
    const size = least(18, 13)
    g.globalAlpha = this.fade
    font(size, 600)
    const cap = word.press ? Math.max(size + 6, g.measureText(key).width + 12) : 0
    g.letterSpacing = '2.5px'
    const wide = g.measureText(word.head).width
    g.letterSpacing = '0px'
    const left = x - (wide + (cap ? cap + 10 : 0)) / 2
    if (cap) {
      g.globalAlpha = this.fade * mix(0.75, 1, 0.5 + 0.5 * Math.cos(this.beat * Math.PI * 2))
      g.fillStyle = word.color
      g.fillRect(left, line - size - 0.5, cap, size + 6)
      g.save()
      g.shadowColor = 'transparent'
      g.fillStyle = '#14171a'
      g.textAlign = 'center'
      g.fillText(key, left + cap / 2, line)
      g.restore()
      g.globalAlpha = this.fade
    }
    text(word.head, left + (cap ? cap + 10 : 0), line, word.color, 'left', 2.5)
    font(least(13, 11), 500)
    text(word.more, x, line + size + 3, DIM, 'center', 0.5)
    g.globalAlpha = 1
  }

  private tell(word: Word): void {
    this.news = word
    this.told = 0
  }

  private wanted(w: World): Word | null {
    const p = w.player
    if (!w.rules.free || !p.alive || w.over) return null
    if (this.told < TOLD) return this.news
    const holder = (w.caught ?? 0) > CAUGHT ? ownerOver(w, p) : undefined
    if (holder) return heldBy(holder.name)
    return this.opened < LESSONS && this.shot < UNDER_FIRE && !w.slowing && canHold(w, p) ? OFFER : null
  }
}

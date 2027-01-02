import type { PerspectiveCamera } from 'three'
import { sees } from '../../sim/bots.ts'
import type { Actor, World } from '../../sim/types.ts'
import { clamp, dist } from '../../sim/vec.ts'
import { DIM, INK } from './brush.ts'
import type { Brush } from './brush.ts'
import { shortName } from './race.ts'

const NEAR = 30
const FAR = 90
const AIMED = 0.07
const LOOKS = 0.12
const HEADER = { half: 270, from: 78, to: 104 }

interface Tag {
  lit: number
  plain: boolean
  next: number
}

export class Names {
  private tags = new Map<number, Tag>()

  reset(): void {
    this.tags.clear()
  }

  private tagOf(a: Actor, now: number): Tag {
    const known = this.tags.get(a.id)
    if (known) return known
    const tag = { lit: 0, plain: false, next: now + (this.tags.size % 6) * 0.02 }
    this.tags.set(a.id, tag)
    return tag
  }

  draw(brush: Brush, w: World, cam: PerspectiveCamera, high: number, now: number, dt: number): void {
    const p = w.player
    const { g, v } = brush
    if (this.tags.size > 48)
      for (const id of this.tags.keys()) if (!w.actors.some((a) => a.id === id)) this.tags.delete(id)
    for (const a of w.actors) {
      if (a === p || !a.alive) continue
      const tag = this.tagOf(a, now)
      const d = dist(a.pos, p.pos)
      const there = d < FAR && brush.project([a.pos[0], a.pos[1] + 2.02 - a.crouch * 0.55, a.pos[2]], cam)
      if (now >= tag.next) {
        tag.next = now + LOOKS
        tag.plain = there && sees(w, p, a)
      }
      const aimed = there && Math.hypot(v.x - brush.middle(), v.y - high / 2) < high * AIMED
      const wanted = p.alive && there && tag.plain && (d < NEAR || aimed) ? 1 : 0
      tag.lit += (wanted - tag.lit) * (1 - Math.exp(-dt * (wanted ? 14 : 9)))
      if (!there || tag.lit < 0.02) continue
      const under = Math.abs(v.x - brush.middle()) > HEADER.half ? 1 : (v.y - HEADER.from) / (HEADER.to - HEADER.from)
      g.globalAlpha = tag.lit * clamp(1.15 - d / FAR, 0.35, a.human ? 1 : 0.75) * clamp(under, 0, 1)
      brush.font(a.human ? brush.least(13, 11) : brush.least(11.5, 9.5), a.human ? 650 : 500)
      brush.text(shortName(a.name), v.x, v.y, a.human ? INK : DIM, 'center', 0.8)
    }
    g.globalAlpha = 1
  }
}

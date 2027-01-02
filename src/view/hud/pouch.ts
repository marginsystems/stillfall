import { HURTS, reaches } from '../../sim/grenades.ts'
import type { LobId } from '../../sim/kinds.ts'
import type { Actor, Pouch, World } from '../../sim/types.ts'
import { clamp, damp, dist, ease, wrap } from '../../sim/vec.ts'
import { DIM, FOE, INK } from './brush.ts'
import type { Brush } from './brush.ts'
import { icon } from './icons.ts'

export interface PouchKeys {
  frag: string
  second: string
  change: string
  chosen: () => LobId
}

const CELL = 62
const RING = 132
const BOX = 16
const FADES = 1.6
const LEAVES = 1

const CLEARS = 2.4

export const whiteOf = (a: Actor): number => (a.alive ? ease(clamp((a.blind ?? 0) / FADES, 0, 1)) : 0)
export const glare = (now: number, a: Actor, dt: number): number => {
  const seen = whiteOf(a)
  return seen > now ? damp(now, seen, 60, dt) : Math.max(seen, now - dt * CLEARS)
}

interface Danger {
  lit: number
  turn: number
  near: number
}

export class PouchMark {
  private dangers = new Map<number, Danger>()
  private used = { frag: 9, second: 9 }
  private was = { frag: 0, second: 0 }
  private turned = 9
  private kind: LobId = 'flash'
  private glare = 0

  reset(): void {
    this.dangers.clear()
    this.glare = 0
  }

  white(g: CanvasRenderingContext2D, width: number, height: number): void {
    const a = this.glare
    if (a < 0.004) return
    g.save()
    g.shadowColor = 'transparent'
    g.fillStyle = `rgba(250,251,252,${(a * 0.97).toFixed(3)})`
    g.fillRect(0, 0, width, height)
    g.restore()
  }

  step(w: World, keys: PouchKeys, dt: number): void {
    this.glare = glare(this.glare, w.player, dt)
    const p = w.player.pouch
    const now = { frag: p?.frag ?? 0, second: p?.second ?? 0 }
    for (const k of ['frag', 'second'] as const) this.used[k] = now[k] === this.was[k] ? this.used[k] + dt : 0
    this.was = now
    const kind = keys.chosen()
    this.turned = kind === this.kind ? this.turned + dt : 0
    this.kind = kind
    const live = new Set<number>()
    for (const t of w.lobs) {
      if (t.kind !== 'frag' || !w.player.alive) continue
      const away = t.owner === w.player.id && t.age < LEAVES
      const harm = away ? 0 : reaches(w, w.player, t.pos)
      const known = this.dangers.get(t.id)
      if (harm <= 0 && !known) continue
      const d = known ?? { lit: 0, turn: 0, near: 0 }
      const to = [t.pos[0] - w.player.pos[0], t.pos[2] - w.player.pos[2]]
      if (Math.hypot(to[0], to[1]) > 0.3) d.turn = wrap(Math.atan2(to[0], -to[1]) + w.player.yaw)
      d.near = 1 - clamp(dist(t.pos, w.player.pos) / HURTS, 0, 1)
      d.lit = damp(d.lit, harm > 0 ? 1 : 0, 14, dt)
      this.dangers.set(t.id, d)
      live.add(t.id)
    }
    for (const [id, d] of this.dangers) {
      if (live.has(id)) continue
      d.lit = damp(d.lit, 0, 14, dt)
      if (d.lit < 0.02) this.dangers.delete(id)
    }
  }

  warn({ g, middle }: Brush, y: number): void {
    for (const { lit, turn, near } of this.dangers.values()) {
      const r = RING + (1 - lit) * 14
      const x = middle() + Math.sin(turn) * r
      const at = y - Math.cos(turn) * r
      g.globalAlpha = lit
      g.fillStyle = 'rgba(8,10,12,0.42)'
      g.beginPath()
      g.arc(x, at, 21, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = FOE
      icon(g, 'frag', x - 34, at - 9.5, 68)
      g.save()
      g.translate(middle(), y)
      g.rotate(turn)
      g.beginPath()
      g.moveTo(-7 - near * 3, -r - 25)
      g.lineTo(0, -r - 34 - near * 5)
      g.lineTo(7 + near * 3, -r - 25)
      g.closePath()
      g.fill()
      g.restore()
    }
    g.globalAlpha = 1
  }

  draw(brush: Brush, p: Pouch, keys: PouchKeys, right: number, y: number): void {
    this.cell(brush, 'frag', p.frag, keys.frag, right - CELL, y, this.used.frag, p.held === 'frag')
    const flip = clamp(this.turned / 0.16, 0, 1)
    const held = p.held !== null && p.held !== 'frag'
    this.cell(brush, this.kind, p.second, keys.second, right, y + (1 - flip) * 6, this.used.second, held, flip)
    if (p.second <= 0) return
    brush.g.globalAlpha = 0.72
    brush.font(10, 500)
    brush.text(`${keys.change}  CHANGE`, right, y + 15, DIM, 'right', 1)
    brush.g.globalAlpha = 1
  }

  private cell(
    b: Brush,
    kind: LobId,
    n: number,
    key: string,
    right: number,
    y: number,
    used: number,
    held: boolean,
    shown = 1,
  ): void {
    const { g } = b
    const full = n > 0
    const tone = held || used < 0.25 ? INK : full ? 'rgba(244,241,234,0.9)' : 'rgba(244,241,234,0.3)'
    g.globalAlpha = shown
    g.fillStyle = tone
    icon(g, kind, right - 53, y - 15, 62)
    if (n > 1) {
      b.font(13, 600)
      b.text(String(n), right + 1, y - 1, INK, 'right')
    }
    g.globalAlpha = full ? 1 : 0.35
    b.font(11, 600)
    const wide = Math.max(BOX, g.measureText(key).width + 8)
    g.strokeStyle = 'rgba(244,242,236,0.55)'
    g.lineWidth = 1
    g.strokeRect(right - 37 - wide, y - 13, wide, BOX)
    b.text(key, right - 37 - wide / 2, y - 1, INK, 'center')
    g.globalAlpha = 1
  }
}

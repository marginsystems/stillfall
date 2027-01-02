import { Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { spreadNow } from '../../sim/accuracy.ts'
import { gunOf, sizeOf } from '../../sim/body.ts'
import { AWARDS, awardsFor } from '../../sim/awards.ts'
import { CHAIN } from '../../sim/combat.ts'
import { isBlade, isGadget } from '../../sim/kinds.ts'
import type { Level, Vec3 } from '../../sim/level.ts'
import type { Actor, Gun, Kill, SimEvent, World } from '../../sim/types.ts'
import { clamp, damp, dist, mix, sub, wrap, yawOf } from '../../sim/vec.ts'
import { specOf, WEAPONS } from '../../sim/weapons.ts'
import { RESPAWN } from '../../sim/world.ts'
import { createRaised } from '../scope.ts'
import { DIM, FOE, FRIEND, GOLD, INK, TIME } from './brush.ts'
import type { Brush } from './brush.ts'
import { Credits } from './credits.ts'
import type { Credit } from './credits.ts'
import type { Spot } from '../badge/index.ts'
import { Caption } from './caption.ts'
import { Climb, wayOf } from './climb.ts'
import { Feed } from './feed.ts'
import { Board, letters } from './flaps.ts'
import type { Deck } from './flaps.ts'
import { FullStop } from './fullstop.ts'
import { icon } from './icons.ts'
import { Names } from './names.ts'
import { PouchMark } from './pouch.ts'
import type { PouchKeys } from './pouch.ts'
import { Plate } from './plate.ts'
import { leadOf, redeploy, secondsLeft, sidesOf } from './race.ts'
import { FREE, Standings, TEAMS } from './standings.ts'
import type { Write } from './standings.ts'

const BADGE = { y: 0.648, film: { x: 0.8, y: 0.69 }, sizes: [54, 54, 62, 68, 73, 77, 80] } as const
const STAY = 2.1
const isLow = (p: Actor, gun: Gun): boolean => gun.ammo <= Math.ceil(specOf(p, gun.id).mag * 0.25)
const NAMED: ReadonlySet<string> = new Set(Object.values(AWARDS).map((a) => a.title))

interface Pop {
  text: string
  points: number
  t: number
}
interface Mark {
  from: Vec3
  t: number
}
interface Banner {
  note: string
  t: number
  life: number
}
interface Honour {
  note: string
  ink: string
  t: number
}

interface Keys {
  slow: string
  stop: string
  reload: string
  breath: string
}

export interface Hud {
  canvas: HTMLCanvasElement
  handle(e: SimEvent, w: World): void
  draw(w: World, camera: PerspectiveCamera, dt: number, board: boolean): void
  resize(width: number, height: number, ratio: number): void
  reset(): void
  minute(w: World): void
  hint(text: string): void
  notice(text: string): void
  rise(level: number, online: boolean, news?: string | null): void
  climb: Climb
  spot(): Spot
  visible: boolean
  credit: Credit | null
  keys: Keys
  pouch: PouchKeys
}

const MAP = 1024
const CROSSING = 0.3

function paintMap(level: Level): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = MAP
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return c
  const k = MAP / (level.half * 2)
  g.fillStyle = 'rgba(16,19,22,0.5)'
  g.fillRect(0, 0, MAP, MAP)
  g.fillStyle = 'rgba(225,228,230,0.13)'
  for (const r of level.rooms)
    g.fillRect(
      (r.min[0] + level.half) * k,
      (r.min[2] + level.half) * k,
      (r.max[0] - r.min[0]) * k,
      (r.max[2] - r.min[2]) * k,
    )
  const order = [...level.solids].filter((s) => s.only !== 'move').sort((a, b) => a.c[1] + a.h[1] - (b.c[1] + b.h[1]))
  for (const s of order) {
    const top = s.c[1] + s.h[1]
    if (top < 0.8 || s.c[1] - s.h[1] > 2.5 || Math.max(s.h[0], s.h[2]) < 0.6) continue
    g.save()
    g.translate((s.c[0] + level.half) * k, (s.c[2] + level.half) * k)
    g.rotate(-s.yaw)
    g.fillStyle = top > 2.4 ? 'rgba(222,226,230,0.62)' : 'rgba(222,226,230,0.3)'
    g.fillRect(-s.h[0] * k, -s.h[2] * k, Math.max(2, s.h[0] * 2 * k), Math.max(2, s.h[2] * 2 * k))
    g.restore()
  }
  return c
}

const two = (n: number): string => String(Math.max(0, n)).padStart(2, '0')
const bossOf = (w: World): Actor | undefined => w.actors.find((a) => a.kind === 'warden' && a.alive)

export function createHud(canvas: HTMLCanvasElement, level: Level): Hud {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('No 2D canvas')
  const g: CanvasRenderingContext2D = ctx
  const map = paintMap(level)
  let W = 1280
  let H = 720
  let S = 1
  let density = 1
  let pops: Pop[] = []
  let marks: Mark[] = []
  let banner: Banner | null = null
  let risen: (() => void) | null = null
  let fight = 0
  let cover = 0
  let met = 0
  let total = 0
  let totalT = 9
  let marker = 9
  let markerKind = 0
  let killer: Kill | null = null
  let tip = ''
  let tipT = 9
  let swapT = 9
  let now = 0
  let honour: Honour | null = null
  const medal = { at: { x: 0.5, y: BADGE.y as number, r: 54 }, size: 54 }
  const medalGoal = (w: World): { x: number; y: number; r: number } =>
    w.cinema ? { ...BADGE.film, r: medal.size * 1.3 } : { x: 0.5, y: BADGE.y, r: medal.size }
  const inks = { friend: FRIEND, foe: FOE, mine: GOLD, plain: INK, time: TIME }
  const teams = { feed: new Feed(inks, 9), standings: new Standings(inks, TEAMS) }
  const free = { feed: new Feed(inks, 12), standings: new Standings(inks, FREE) }
  const names = new Names()
  const fullstop = new FullStop()
  const pouch = new PouchMark()
  const sides = [new Caption(), new Caption()] as const
  const climb = new Climb()
  const ready = new Caption()
  const notice = new Caption()
  let noted = ''
  const title = new Plate(24, 35, 27)
  const news = new Plate(28, 40, 31)
  const tomb = new Plate(28, 40, 31)
  const credits = new Credits()
  let rolling = 0
  let rolled: Credit | null = null
  const dim = (share: number): void => {
    if (share >= 1) return
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.shadowColor = 'transparent'
    g.globalCompositeOperation = 'destination-in'
    g.globalAlpha = clamp(share, 0, 1)
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.restore()
  }
  const plates = [title, news, tomb]
  const digits: Record<string, Deck> = {
    time: letters(15, 23, 18, INK),
    [FRIEND]: letters(18, 28, 22, FRIEND),
    [FOE]: letters(18, 28, 22, FOE),
    [GOLD]: letters(18, 28, 22, GOLD),
  }
  const clock = [new Board(2), new Board(2)] as const
  const tally = [new Board(2), new Board(2)] as const
  const pings = new Map<number, number>()
  const v = new Vector3()
  const raised = createRaised()
  const shown = { load: 0, low: 0 }
  const work = { text: '', share: 0 }

  const font = (size: number, weight = 600): void => {
    g.font = `${weight} ${size}px Saira, "Avenir Next Condensed", "Arial Narrow", sans-serif`
  }
  const text = (s: string, x: number, y: number, color = INK, align: CanvasTextAlign = 'left', spacing = 0): void => {
    g.textAlign = align
    g.letterSpacing = `${spacing}px`
    g.lineJoin = 'round'
    g.lineWidth = 2.8
    g.strokeStyle = 'rgba(8,10,12,0.5)'
    g.strokeText(s, x, y)
    g.fillStyle = color
    g.fillText(s, x, y)
    g.letterSpacing = '0px'
  }
  const write: Write = (s, x, y, size, color, align, spacing) => {
    font(size, 600)
    text(s, x, y, color, align, spacing)
  }
  const project = (p: Vec3, cam: PerspectiveCamera): boolean => {
    v.set(p[0], p[1], p[2]).project(cam)
    if (v.z > 1 || v.z < -1) return false
    v.x = (v.x * 0.5 + 0.5) * W
    v.y = (-v.y * 0.5 + 0.5) * H
    return true
  }
  const least = (size: number, pixels: number): number => Math.max(size, (pixels * density) / S)
  const brush: Brush = { g, v, font, text, project, least, middle: () => W / 2 }
  const veil = (x: number, y: number, rx: number, ry: number, k = 0.4): void => {
    g.save()
    g.shadowColor = 'transparent'
    g.translate(x, y)
    g.scale(rx, ry)
    const v2 = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    v2.addColorStop(0, `rgba(8,10,12,${k})`)
    v2.addColorStop(1, 'rgba(8,10,12,0)')
    g.fillStyle = v2
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }
  const flat = (draw: () => void): void => {
    g.save()
    g.shadowColor = 'transparent'
    draw()
    g.restore()
  }
  const say = (name: string, note: string, color: string, life = 3.5): void => {
    banner = { note, t: 0, life }
    news.show(name, color)
  }

  function bar(x: number, y: number, len: number, thick: number, share: number, color: string, back = false): void {
    g.fillStyle = 'rgba(10,12,14,0.45)'
    g.fillRect(x, y, len, thick)
    const f = len * clamp(share, 0, 1)
    g.fillStyle = color
    g.fillRect(back ? x + len - f : x, y, f, thick)
  }

  function score(w: World): void {
    const cx = W / 2
    const y = 24
    const left = secondsLeft(w)
    clock[0].set(two(Math.floor(left / 60)), now, 1)
    clock[1].set(two(left % 60), now, 1)
    const race = sidesOf(w)
    veil(cx, y + 18, 340, 60, 0.38)
    flat(() => {
      clock[0].draw(g, digits.time, cx - 36, y, now)
      clock[1].draw(g, digits.time, cx + 5, y, now)
      for (const t of [0, 1] as const) {
        tally[t].set(two(race[t].kills), now, 2)
        tally[t].draw(g, digits[race[t].ink], t ? cx + 52 : cx - 89, y - 2, now)
      }
      g.fillStyle = INK
      for (const h of [7, 14]) g.fillRect(cx - 1.2, y + h, 2.4, 2.4)
    })
    for (const t of [0, 1] as const) {
      const { kills, ink, label } = race[t]
      const x0 = cx + (t ? 102 : -102)
      const len = 140
      bar(t === 0 ? x0 - len : x0, y + 6, len, 3, kills / w.rules.goal, ink, t === 0)
      sides[t].set(label, now)
      const style = { size: least(12, 8.5), color: DIM, spacing: 2 }
      sides[t].draw(brush, now, x0, y + 25, { ...style, align: t ? 'left' : 'right' })
    }
    const boss = bossOf(w)
    if (boss && fight > 0.01) {
      const bw = 320
      g.globalAlpha = fight
      font(12, 600)
      text('THE WARDEN', cx, 80, FOE, 'center', 4)
      bar(cx - bw / 2, 88, bw, 4, boss.health / boss.maxHealth, FOE)
      font(12, 500)
      text('Shoot the coolant tanks on its back', cx, 110, DIM, 'center', 1)
      g.globalAlpha = 1
    } else if (!boss && w.clock < 12) {
      g.globalAlpha = clamp((12 - w.clock) / 2, 0, 1)
      font(11, 500)
      text(`FIRST TO ${w.rules.goal}`, cx, 68, DIM, 'center', 2)
      g.globalAlpha = 1
    }
  }

  function minimap(w: World): void {
    const p = w.player
    const r = 80
    const cx = 40 + r
    const cy = H - 40 - r
    const range = 50
    const k = r / range
    g.save()
    g.shadowColor = 'transparent'
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.fillStyle = 'rgba(14,17,20,0.45)'
    g.fill()
    g.clip()
    g.save()
    g.translate(cx, cy)
    g.rotate(p.yaw)
    const half = w.level.half
    g.drawImage(map, (-half - p.pos[0]) * k, (-half - p.pos[2]) * k, half * 2 * k, half * 2 * k)
    g.restore()
    const rim = g.createRadialGradient(cx, cy, r * 0.6, cx, cy, r)
    rim.addColorStop(0, 'rgba(12,15,18,0)')
    rim.addColorStop(1, 'rgba(12,15,18,0.55)')
    g.fillStyle = rim
    g.fillRect(cx - r, cy - r, r * 2, r * 2)
    const cone = g.createRadialGradient(cx, cy, 0, cx, cy, r * 0.8)
    cone.addColorStop(0, 'rgba(255,255,255,0.2)')
    cone.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = cone
    g.beginPath()
    g.moveTo(cx, cy)
    g.arc(cx, cy, r * 0.8, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6)
    g.fill()
    g.translate(cx, cy)
    g.rotate(p.yaw)
    for (const a of w.actors) {
      if (!a.alive || a === p) continue
      const seen = a.team === p.team ? 1 : clamp(1 - (now - (pings.get(a.id) ?? -9) - 1.5), 0, 1)
      if (seen <= 0 && a.kind !== 'warden') continue
      g.globalAlpha = a.kind === 'warden' ? met : seen
      g.fillStyle = a.team === p.team ? FRIEND : FOE
      g.beginPath()
      const size = a.kind === 'warden' ? mix(11, 5.5, met) : 3.2
      g.arc((a.pos[0] - p.pos[0]) * k, (a.pos[2] - p.pos[2]) * k, size, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
    g.fillStyle = INK
    g.beginPath()
    g.moveTo(cx, cy - 6.5)
    g.lineTo(cx + 4.5, cy + 5)
    g.lineTo(cx, cy + 2.5)
    g.lineTo(cx - 4.5, cy + 5)
    g.fill()
    for (const five of [false, true]) {
      g.strokeStyle = five ? 'rgba(242,212,138,0.95)' : 'rgba(244,242,236,0.42)'
      g.lineWidth = five ? 1.8 : 0.9
      g.beginPath()
      for (let i = 0; i < 60; i++) {
        if ((i % 5 === 0) !== five) continue
        const a = (i / 30) * Math.PI + p.yaw
        g.moveTo(cx + Math.sin(a) * (r - (five ? 6 : 3.5)), cy - Math.cos(a) * (r - (five ? 6 : 3.5)))
        g.lineTo(cx + Math.sin(a) * r, cy - Math.cos(a) * r)
      }
      g.stroke()
    }
    font(11, 600)
    text('N', cx + Math.sin(p.yaw) * (r - 14), cy - Math.cos(p.yaw) * (r - 14) + 4, GOLD, 'center')
  }

  function vitals(w: World): void {
    const p = w.player
    const cx = W / 2
    const y = H - 40
    const bw = 220
    const hurt = p.health < 40
    bar(cx - bw / 2, y, bw, 3, p.health / p.maxHealth, hurt ? FOE : INK)
    font(15, 600)
    text(String(Math.ceil(p.health)), cx - bw / 2 - 10, y + 6, hurt ? FOE : INK, 'right')

    const segs = 5
    const sw = bw / segs
    const ready = w.charge > 0.15
    const tone = w.slowing ? '#ffffff' : ready ? TIME : 'rgba(143,243,255,0.45)'
    for (let i = 0; i < segs; i++) bar(cx - bw / 2 + i * sw + 1, y - 8, sw - 2, 3, w.charge * segs - i, tone)
    font(12, 600)
    text(w.slowing ? 'TIME HELD' : 'STILLFALL', cx - bw / 2 + 1, y - 15, ready ? TIME : DIM, 'left', 2.5)
    if (!w.slowing && ready) {
      g.strokeStyle = 'rgba(143,243,255,0.8)'
      g.lineWidth = 1
      font(11, 600)
      const kw = Math.max(16, g.measureText(hud.keys.slow).width + 8)
      g.strokeRect(cx + bw / 2 + 10, y - 12, kw, 16)
      text(hud.keys.slow, cx + bw / 2 + 10 + kw / 2, y, TIME, 'center')
    }
    if (w.rules.free) fullstop.own(brush, y - 14, hud.keys.stop)
  }

  function prompts(p: Actor, dt: number): void {
    const gun = p.alive && p.guns.length ? gunOf(p) : null
    const loading = !!gun && p.reload >= 0
    if (gun && loading) {
      work.text = gun.id === 'tools' ? 'GRABBING TOOLS' : 'RELOADING'
      work.share = p.reload
    }
    shown.load = damp(shown.load, loading ? 1 : 0, 18, dt)
    shown.low = damp(shown.low, gun && !loading && isLow(p, gun) && gun.reserve > 0 ? 1 : 0, 18, dt)
  }

  function ammo(w: World): void {
    const p = w.player
    const gun = gunOf(p)
    const spec = specOf(p, gun.id)
    const x = W - 44
    const y = H - 40
    const low = isLow(p, gun)
    veil(x - 60, y - 24, 150, 70, 0.25)
    const lift = isBlade(gun.id) ? 30 : 0
    if (!lift) {
      font(16, 500)
      text(String(gun.reserve), x, y, DIM, 'right')
      g.fillStyle = 'rgba(244,241,234,0.5)'
      g.fillRect(x - 42, y - 20, 1, 22)
      font(34, 600)
      text(String(gun.ammo), x - 52, y, low ? FOE : INK, 'right')
    }
    font(13, 500)
    text(spec.name.toUpperCase(), x, y - 36 + lift, DIM, 'right', 2)
    g.fillStyle = 'rgba(244,241,234,0.9)'
    icon(g, gun.id, x - 96, y - 74 + lift, 96)
    const a = clamp(3 - swapT, 0, 1)
    if (a > 0) {
      g.globalAlpha = a
      p.guns.forEach((o, i) => {
        const yy = y - 84 - (p.guns.length - i) * 22
        g.fillStyle = i === p.slot ? INK : 'rgba(255,255,255,0.45)'
        icon(g, o.id, x - 76, yy, 54)
        font(12, 500)
        text(String(i + 1), x, yy + 11, i === p.slot ? INK : DIM, 'right')
      })
      g.globalAlpha = 1
    }
    faded(shown.load, () => {
      font(12, 500)
      text(work.text, W / 2, H / 2 - 70, DIM, 'center', 3)
      bar(W / 2 - 32, H / 2 - 62, 64, 2, work.share, INK)
    })
    faded(shown.low * (1 - shown.load), () => {
      font(12, 600)
      text(`${hud.keys.reload}  RELOAD`, W / 2, H / 2 - 70, FOE, 'center', 3)
    })
    faded(raised(gun.id, p.aim) === 'sniper' ? clamp((p.aim - 0.9) * 10, 0, 1) : 0, () => {
      font(11, 500)
      text(`${hud.keys.breath}  HOLD BREATH`, W / 2, H - 88, DIM, 'center', 2)
      bar(W / 2 - 50, H - 80, 100, 2, w.breath, INK)
    })
  }

  function faded(alpha: number, paint: () => void): void {
    if (alpha < 0.01) return
    g.globalAlpha = alpha
    paint()
    g.globalAlpha = 1
  }

  let loose = 0

  function crosshair(w: World, cam: PerspectiveCamera, dt: number): void {
    const p = w.player
    const cx = W / 2
    const cy = H / 2
    const gun = gunOf(p)
    const spec = specOf(p, gun.id)
    loose = damp(loose, spreadNow(w, p, spec), 30, dt)
    const show = Math.max(1 - p.aim, clamp((loose - 0.008) / 0.02, 0, 1)) * (1 - p.sprint)
    if (isBlade(gun.id)) {
      g.globalAlpha = (1 - p.sprint) * 0.9
      g.fillStyle = INK
      g.fillRect(cx - 1.5, cy - 1.5, 3, 3)
      g.globalAlpha = 1
    } else if (isGadget(gun.id)) {
      const r = mix(13, 9, p.aim)
      g.globalAlpha = (1 - p.sprint) * 0.9
      g.strokeStyle = gun.id === 'saw' ? GOLD : INK
      g.lineWidth = 1.8
      g.beginPath()
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + (gun.id === 'saw' ? now * 3 : -Math.PI / 2)
        g.moveTo(cx + Math.cos(a - 0.55) * r, cy + Math.sin(a - 0.55) * r)
        g.arc(cx, cy, r, a - 0.55, a + 0.55)
      }
      g.stroke()
      g.fillStyle = INK
      g.fillRect(cx - 1.2, cy - 1.2, 2.4, 2.4)
      g.globalAlpha = 1
    } else if (show > 0.02) {
      const gap = clamp((Math.tan(loose) / Math.tan((cam.fov * Math.PI) / 360)) * (H / 2), 5, H * 0.2)
      g.globalAlpha = show * 0.85
      g.fillStyle = INK
      g.fillRect(cx - 0.8, cy - gap - 7, 1.6, 7)
      g.fillRect(cx - 0.8, cy + gap, 1.6, 7)
      g.fillRect(cx - gap - 7, cy - 0.8, 7, 1.6)
      g.fillRect(cx + gap, cy - 0.8, 7, 1.6)
      g.fillRect(cx - 1, cy - 1, 2, 2)
      g.globalAlpha = 1
    }
    const life = markerKind === 2 ? 0.6 : 0.22
    if (marker < life) {
      const u = marker / life
      const r0 = markerKind === 2 ? 8 + u * 7 : 5 + u * 2
      const r1 = r0 + (markerKind === 2 ? 13 : 5)
      g.globalAlpha = 1 - u * u
      g.strokeStyle = markerKind === 2 ? FOE : markerKind === 1 ? GOLD : INK
      g.lineWidth = markerKind === 2 ? 3.4 : 1.6
      if (markerKind === 2) {
        const out = 1 - (1 - u) ** 3
        g.lineWidth = 1.7
        g.globalAlpha = (1 - u) * 0.8
        g.beginPath()
        for (let i = 0; i < 12; i++) {
          const a = ((i + out) / 6) * Math.PI
          const r = 17 + out * 20
          g.moveTo(cx + Math.sin(a) * r, cy - Math.cos(a) * r)
          g.lineTo(cx + Math.sin(a) * (r + (i % 3 ? 4 : 7)), cy - Math.cos(a) * (r + (i % 3 ? 4 : 7)))
        }
        g.stroke()
        g.globalAlpha = 1 - u * u
        g.lineWidth = 3
      }
      g.beginPath()
      for (const [sx, sy] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        g.moveTo(cx + sx * r0, cy + sy * r0)
        g.lineTo(cx + sx * r1, cy + sy * r1)
      }
      g.stroke()
      g.globalAlpha = 1
    }
    for (const m of marks) {
      const rel = wrap(yawOf(sub(m.from, p.pos)) - p.yaw)
      const a = -Math.PI / 2 - rel
      const fresh = clamp(1 - m.t / 0.5, 0, 1)
      if (fresh > 0) {
        const ex = cx + Math.cos(a) * W * 0.55
        const ey = cy + Math.sin(a) * H * 0.6
        const glow = g.createRadialGradient(ex, ey, 0, ex, ey, H * 0.6)
        glow.addColorStop(0, `rgba(255,40,20,${0.55 * fresh})`)
        glow.addColorStop(1, 'rgba(255,40,20,0)')
        g.globalAlpha = 1
        g.shadowBlur = 0
        g.fillStyle = glow
        g.fillRect(0, 0, W, H)
        g.shadowBlur = 4 * S
      }
      g.globalAlpha = clamp(1.4 - m.t, 0, 1) * 0.95
      g.strokeStyle = FOE
      g.lineWidth = 5 + fresh * 5
      g.beginPath()
      g.arc(cx, cy, 150 + fresh * 14, a - 0.26, a + 0.26)
      g.stroke()
    }
    g.globalAlpha = 1
  }

  function tags(w: World, cam: PerspectiveCamera): void {
    const p = w.player
    for (const a of w.rules.free ? [] : w.actors) {
      if (!a.alive || a === p) continue
      const boss = a.kind === 'warden'
      const friend = a.team === p.team
      const d = dist(a.pos, p.pos)
      const threat = !friend && w.slow > 0.3 && a.brain.target === p.id && a.brain.seen < 0.5
      if (!friend && !boss && !threat) continue
      if (!project([a.pos[0], a.pos[1] + (2.15 - a.crouch * 0.5) * sizeOf(a), a.pos[2]], cam)) continue
      if (friend) {
        g.globalAlpha = clamp(1.1 - d / 80, 0.3, 0.8)
        g.fillStyle = FRIEND
        g.beginPath()
        g.moveTo(v.x, v.y)
        g.lineTo(v.x - 4.5, v.y - 6)
        g.lineTo(v.x + 4.5, v.y - 6)
        g.fill()
        if (d < 14 && Math.abs(v.x - W / 2) < W * 0.2) {
          font(11, 500)
          text(a.name, v.x, v.y - 11, FRIEND, 'center', 1)
        }
      } else {
        g.globalAlpha = boss ? 0.95 * met : w.slow
        g.strokeStyle = FOE
        g.lineWidth = 1.6
        const r = boss ? mix(26, 8, met) : 5
        g.beginPath()
        g.moveTo(v.x, v.y - r)
        g.lineTo(v.x + r, v.y)
        g.lineTo(v.x, v.y + r)
        g.lineTo(v.x - r, v.y)
        g.closePath()
        g.stroke()
        if (boss) {
          font(12, 700)
          text(`${Math.round(d)} m`, v.x, v.y - 16, FOE, 'center', 1)
        }
      }
    }
    g.globalAlpha = 1
    if (w.slow > 0.3) {
      for (const b of w.bullets) {
        if (b.team === p.team) continue
        const to = sub(p.pos, b.pos)
        const sp = Math.hypot(b.vel[0], b.vel[1], b.vel[2])
        const d = Math.hypot(to[0], to[1], to[2])
        if (d > 40 || (to[0] * b.vel[0] + to[1] * b.vel[1] + to[2] * b.vel[2]) / (sp * d) < 0.97) continue
        if (!project(b.pos, cam)) continue
        g.globalAlpha = w.slow * 0.8
        g.strokeStyle = FOE
        g.lineWidth = 1.2
        g.beginPath()
        g.arc(v.x, v.y, clamp(130 / d, 4, 12), 0, Math.PI * 2)
        g.stroke()
      }
      g.globalAlpha = 1
    }
  }

  const extras = (): Pop[] =>
    pops
      .filter((q) => !NAMED.has(q.text))
      .sort((m, n) => n.points - m.points)
      .slice(0, 2)

  function rewards(): void {
    if (totalT >= 3) return
    const x = W / 2 + 150
    const y = H / 2 - 64
    const a = clamp((3 - totalT) * 3, 0, 1)
    g.globalAlpha = a
    g.fillStyle = 'rgba(244,241,234,0.6)'
    g.fillRect(x - 10, y - 15, 1.5, 49 + extras().length * 18)
    font(22, 600)
    text(`+${total}`, x, y, INK)
    climb.line(brush, x, y + 11)
    extras().forEach((q, i) => {
      g.globalAlpha = a * clamp(Math.min(q.t * 8, (2.6 - q.t) * 3), 0, 1) * (i ? 0.8 : 1)
      font(13, 600)
      text(q.text.toUpperCase(), x + (1 - Math.min(1, q.t * 8)) * 8, y + 49 + i * 17, GOLD, 'left', 1.5)
    })
    g.globalAlpha = 1
  }

  function praise(w: World): void {
    const x = W * medal.at.x
    const top = H * medal.at.y + medal.at.r + 10
    g.save()
    g.globalAlpha = 1 - cover
    flat(() => title.draw(g, x, top))
    if (honour) credit(w, honour, x, top + title.h)
    g.restore()
  }

  function credit(w: World, { ink, t, note }: Honour, x: number, y: number): void {
    const left = 1 - (w.real - w.chainAt) / CHAIN
    const wide = Math.max(110, title.wide)
    if (left > 0 && t < STAY) {
      flat(() => {
        g.fillStyle = 'rgba(8,10,12,0.5)'
        g.fillRect(x - wide / 2, y + 4, wide, 2)
        g.fillStyle = ink
        g.fillRect(x - (wide / 2) * left, y + 4, wide * left, 2)
      })
    }
    if (!note || w.cinema) return
    g.globalAlpha = (1 - cover) * clamp(Math.min((t - 0.2) * 7, (STAY - t) * 6), 0, 1)
    font(13, 600)
    text(note.toUpperCase(), x, y + 23, INK, 'center', 3)
  }

  function headline(): void {
    const top = H * 0.24 - 46
    const size = mix(1, 0.7, fullstop.lift)
    g.save()
    g.translate((W / 2) * (1 - size), top * (1 - size) - fullstop.lift * H * 0.05)
    g.scale(size, size)
    if (banner) {
      const b = banner
      const a = clamp(Math.min(b.t * 4, (b.life - b.t) * 2), 0, 1)
      g.globalAlpha = a * (1 - cover)
      veil(W / 2, H * 0.24, 360, 74, 0.45)
      font(least(15, 11), 500)
      text(b.note, W / 2, H * 0.24 + 40, INK, 'center', 1.5)
    }
    g.globalAlpha = 1 - cover
    flat(() => {
      news.draw(g, W / 2, H * 0.24 - 26)
      fullstop.clock(brush, H * 0.24 + 54)
    })
    g.restore()
  }

  function announce(): void {
    headline()
    if (tipT < 5 && tip) {
      g.globalAlpha = clamp(Math.min(tipT * 3, 5 - tipT), 0, 1)
      font(least(14, 11.5), 500)
      const tw = g.measureText(tip).width + 60
      veil(W / 2, 150, tw * 0.75, 26, 0.5)
      text(tip, W / 2, 155, INK, 'center', 0.5)
      g.globalAlpha = 1
    }
    notice.set(noted, now)
    notice.draw(brush, now, W / 2, 186, {
      size: least(14, 11.5),
      weight: 600,
      color: GOLD,
      align: 'center',
      spacing: 1,
    })
  }

  function cinema(w: World): void {
    const c = w.cinema
    if (!c) return
    const b = w.bullets.find((x) => x.id === c.bullet)
    const target = w.actors.find((a) => a.id === c.target)
    const y = H - H * 0.045
    font(13, 500)
    const down = (c.passed ?? []).map((s) => w.actors.find((a) => a.id === s.id)?.name ?? '')
    if (down.length && c.phase === 'after' && target && !target.alive) {
      font(18, 600)
      text([...down, target.name].join('  +  ').toUpperCase(), W / 2, y + 3, FOE, 'center', 6)
      font(13, 500)
      text(`ONE SHOT, ${down.length === 1 ? 'TWO' : 'THREE'} DOWN`, 60, y, INK, 'left', 3)
      text(`${Math.round(c.range ?? c.length)} M`, W - 60, y, INK, 'right', 3)
    } else if (down.length && c.phase === 'fly' && b) {
      text(`${b.travelled.toFixed(1)} M`, 60, y, INK, 'left', 3)
      font(18, 600)
      text(down.join('  +  ').toUpperCase(), W / 2, y + 3, FOE, 'center', 6)
      font(13, 500)
      text('THROUGH AND THROUGH', W - 60, y, INK, 'right', 3)
    } else if (c.phase === 'fly' && b) {
      text(`${b.travelled.toFixed(1)} M`, 60, y, INK, 'left', 3)
      text(`${Math.round(Math.hypot(b.vel[0], b.vel[1], b.vel[2]))} M/S`, W / 2, y, DIM, 'center', 3)
      text(`T+${(b.age * 1000).toFixed(1)} MS`, W - 60, y, INK, 'right', 3)
    } else if (target) {
      font(18, 600)
      text(target.name.toUpperCase(), W / 2, y + 3, FOE, 'center', 6)
      font(13, 500)
      text(c.part === 'head' ? 'HEADSHOT' : 'CONFIRMED', 60, y, INK, 'left', 3)
      text(`${Math.round(c.length)} M`, W - 60, y, INK, 'right', 3)
    }
  }

  function death(w: World): void {
    const p = w.player
    g.globalAlpha = clamp(p.deadFor * 2, 0, 1)
    font(least(14, 9), 600)
    text('KILLED BY', W / 2, H * 0.4, DIM, 'center', 4)
    flat(() => tomb.draw(g, W / 2, H * 0.4 + 14))
    if (killer) {
      font(least(16, 11), 500)
      const { cause } = killer
      const how = cause === 'blast' ? 'Explosion' : cause === 'frag' ? 'Grenade' : WEAPONS[cause].name
      text(`${how}  ·  ${killer.distance} m`, W / 2, H * 0.4 + 82, INK, 'center', 1)
    }
    const wait = w.rules.free ? redeploy(w) : `REDEPLOYING IN ${Math.max(1, Math.ceil(RESPAWN - p.deadFor))}`
    ready.set(wait, now)
    ready.draw(brush, now, W / 2, H * 0.4 + 128, { size: least(15, 12), color: INK, align: 'center', spacing: 2 })
    climb.grave(brush, now, W / 2, H * 0.4 + 156, !!w.rules.free)
    if (!honour) climb.invite(brush, W / 2, H * 0.4 + 250)
    g.globalAlpha = 1
  }

  const hud: Hud = {
    canvas,
    climb,
    visible: true,
    credit: null,
    keys: { slow: 'Q', stop: 'T', reload: 'R', breath: 'SHIFT' },
    pouch: { frag: 'G', second: 'E', change: 'B', chosen: () => 'flash' },
    resize(width, height, ratio) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      density = ratio
      S = (canvas.height / 1080) * 1.2
      if (canvas.width / S < 1100) S = canvas.width / 1100
      W = canvas.width / S
      H = canvas.height / S
      for (const part of [...Object.values(teams), ...Object.values(free), ...plates, ...Object.values(digits)])
        part.fit(S)
    },
    spot: () => ({ x: W * medal.at.x * S, y: H * medal.at.y * S, r: medal.at.r * S, fade: 1 - cover }),
    minute: (w) => say('ONE MINUTE', leadOf(w), INK),
    reset() {
      for (const p of [...Object.values(teams), ...Object.values(free), ...plates]) p.reset()
      for (const c of [...sides, ready, notice, names, fullstop, pouch]) c.reset()
      noted = ''
      honour = null
      pops = []
      marks = []
      banner = null
      risen = null
      hud.credit = rolled = null
      fight = rolling = cover = total = shown.load = shown.low = 0
      totalT = marker = tipT = swapT = 9
      killer = null
      pings.clear()
    },
    hint(s) {
      tip = s
      tipT = 0
    },
    notice(s) {
      noted = s
    },
    rise(level, online, gift) {
      const note = gift ?? `${wayOf(climb.points, online)}.`
      const show = (): void => say(`LEVEL ${level}`, note, GOLD, gift ? 5 : 3.4)
      if (banner) risen = show
      else show()
    },
    handle(e, w) {
      const me = w.player.id
      switch (e.type) {
        case 'kill':
          ;(w.rules.free ? free : teams).feed.push(e.kill, e.kill.by === me || e.kill.victim === me)
          if (e.kill.victim === me) {
            killer = e.kill
            tomb.reset()
            tomb.show(e.kill.by === me ? 'Yourself' : e.kill.byName, FOE, 0.15)
          }
          break
        case 'chain': {
          const [lead, ...rest] = awardsFor(e).filter((id) => id !== 'kill')
          const ink = e.kill.slowed ? TIME : e.count >= 3 ? GOLD : INK
          const note = rest.slice(0, 2).map((id) => AWARDS[id].title)
          const size = BADGE.sizes[clamp(e.boss ? 6 : e.count, 0, 6)]
          medal.size = size
          if (!honour) medal.at = medalGoal(w)
          title.show(lead ? AWARDS[lead].title : e.kill.victimName, ink, 0.06)
          honour = { note: note.join('   ·   '), ink, t: 0 }
          break
        }
        case 'hit':
          if (e.by === me) {
            const kind = e.killed ? 2 : e.part === 'head' || e.part === 'pack' ? 1 : 0
            if (kind >= markerKind || marker > 0.2) {
              marker = 0
              markerKind = kind
            }
          }
          if (e.id === me) {
            const from = w.actors.find((a) => a.id === e.by)
            if (from) marks.push({ from: [...from.pos], t: 0 })
            if (marks.length > 6) marks.shift()
          }
          break
        case 'shot':
          if (!e.quiet) pings.set(e.id, now)
          break
        case 'score':
          if (totalT > 3) {
            total = 0
            pops = []
          }
          pops = pops.filter((q) => q.text !== e.label && q.t < 1.2)
          total += e.points
          totalT = 0
          pops.unshift({ text: e.label, points: e.points, t: 0 })
          if (pops.length > 5) pops.pop()
          break
        case 'draw':
          swapT = 0
          break
        case 'spawn':
          if (e.id === me) {
            marks = []
            swapT = 0
            climb.live()
            if (w.player.life === 1 && !w.rules.free)
              say('MERIDIAN', `Stop the Custodians. First to ${w.rules.goal}.`, INK, 3.5)
          }
          break
        case 'round':
          say(`ROUND ${e.number}`, `Everybody for themselves. First to ${w.rules.goal}.`, INK, 3)
          break
        case 'halt':
          if (e.what === 'called') {
            tipT = Math.max(tipT, 4.7)
            say(
              'FULL STOP',
              e.own
                ? 'You stop the clock of the whole town.'
                : `${e.by} stops the clock. Press ${hud.keys.slow} to keep moving.`,
              e.own ? TIME : FOE,
              e.seconds + 2.6,
            )
          }
          break
        case 'boss':
          met = 0
          say('THE WARDEN', 'Heavy armour inbound. Hit the tanks on its back.', FOE, 4.5)
          break
        default:
          break
      }
    },
    draw(w, cam, dt, showBoard) {
      now += dt
      for (const q of pops) q.t += dt
      for (const m of marks) m.t += dt
      pops = pops.filter((q) => q.t < 2.6)
      marks = marks.filter((m) => m.t < 1.4)
      const board = showBoard || (!!w.rules.free && w.over)
      if (banner && !board && (banner.t += dt) > banner.life) {
        banner = null
        if (risen) risen()
        else news.hide()
        risen = null
      }
      if (honour && (honour.t += dt) > STAY) {
        honour = null
        title.hide()
      }
      const { feed, standings } = w.rules.free ? free : teams
      const ease = 1 - Math.exp(-dt * 12)
      cover += ((board ? 1 : 0) - cover) * ease
      fight += ((bossOf(w) && !banner ? 1 : 0) - fight) * (1 - Math.exp(-dt * 7))
      met = damp(met, 1, 4, dt)
      const seat = medalGoal(w)
      for (const k of ['x', 'y', 'r'] as const) medal.at[k] += (seat[k] - medal.at[k]) * ease
      for (const q of plates) q.step(dt)
      if (!w.cinema) feed.step(dt)
      totalT += dt
      marker += dt
      tipT += dt
      swapT += dt
      prompts(w.player, dt)
      climb.step(dt)
      fullstop.step(w, dt)
      pouch.step(w, hud.pouch, dt)
      const lesson = fullstop.lesson(w, hud.keys.stop)
      if (lesson) hud.hint(lesson)
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, canvas.width, canvas.height)
      g.setTransform(S, 0, 0, S, 0, 0)
      if (!hud.visible) return pouch.white(g, W, H)
      g.shadowColor = 'rgba(0,0,0,0.5)'
      g.shadowBlur = 4 * S
      g.shadowOffsetY = 1 * S
      g.textBaseline = 'alphabetic'
      if (w.cinema) {
        cinema(w)
        praise(w)
        return pouch.white(g, W, H)
      }
      rolled = hud.credit ?? rolled
      rolling = clamp(rolling + (hud.credit ? dt : -dt) / CROSSING, 0, 1)
      if (rolling > 0.5 && rolled) {
        credits.draw(brush, rolled, W, H, dt)
        dim(rolling * 2 - 1)
        return
      }
      credits.reset()
      const p = w.player
      if (p.alive) tags(w, cam)
      if (w.rules.free) names.draw(brush, w, cam, H, now, dt)
      score(w)
      flat(() => feed.draw(g, W - 40, 26, p.id))
      if (p.alive) {
        crosshair(w, cam, dt)
        minimap(w)
        vitals(w)
        ammo(w)
        if (p.pouch) pouch.draw(brush, p.pouch, hud.pouch, W - 232, H - 40)
        pouch.warn(brush, H / 2)
        rewards()
      } else {
        pouch.white(g, W, H)
        if (p.life > 0 && !w.over) death(w)
      }
      praise(w)
      announce()
      standings.step(w, dt, board)
      flat(() => standings.draw(g, w, W / 2, H / 2, write))
      dim(1 - rolling * 2)
      if (p.alive) pouch.white(g, W, H)
    },
  }
  return hud
}

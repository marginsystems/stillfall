import { Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { gunOf, sizeOf } from '../../sim/body.ts'
import { CHAIN, CHAINS, chainName } from '../../sim/combat.ts'
import { isGadget } from '../../sim/kinds.ts'
import type { Level, Vec3 } from '../../sim/level.ts'
import type { Kill, SimEvent, World } from '../../sim/types.ts'
import { clamp, dist, mix, sub, wrap, yawOf } from '../../sim/vec.ts'
import { WEAPONS } from '../../sim/weapons.ts'
import { RESPAWN } from '../../sim/world.ts'
import { icon, skull } from './icons.ts'

const FRIEND = '#8fd6f5'
const FOE = '#ff7a60'
const TIME = '#9eeef7'
const INK = '#f4f2ec'
const GOLD = '#f2d48a'
const DIM = 'rgba(244,242,236,0.88)'

interface Line {
  kill: Kill
  t: number
}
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
  title: string
  note: string
  color: string
  t: number
  life: number
}

export interface Hud {
  canvas: HTMLCanvasElement
  handle(e: SimEvent, w: World): void
  draw(w: World, camera: PerspectiveCamera, dt: number, board: boolean): void
  resize(width: number, height: number, ratio: number): void
  reset(): void
  hint(text: string): void
  visible: boolean
  keys: { slow: string; reload: string }
}

const MAP = 1024

function paintMap(level: Level): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = MAP
  const g = c.getContext('2d')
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

const clockText = (s: number): string => {
  const n = Math.max(0, Math.ceil(s))
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
}

export function createHud(canvas: HTMLCanvasElement, level: Level): Hud {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('No 2D canvas')
  const g: CanvasRenderingContext2D = ctx
  const map = paintMap(level)
  let W = 1280
  let H = 720
  let S = 1
  let feed: Line[] = []
  let pops: Pop[] = []
  let marks: Mark[] = []
  let banner: Banner | null = null
  let total = 0
  let totalT = 9
  let marker = 9
  let markerKind = 0
  let killer: Kill | null = null
  let tip = ''
  let tipT = 9
  let swapT = 9
  let now = 0
  let chain = 0
  let chainT = 9
  const pings = new Map<number, number>()
  const v = new Vector3()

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
  const project = (p: Vec3, cam: PerspectiveCamera): boolean => {
    v.set(p[0], p[1], p[2]).project(cam)
    if (v.z > 1 || v.z < -1) return false
    v.x = (v.x * 0.5 + 0.5) * W
    v.y = (-v.y * 0.5 + 0.5) * H
    return true
  }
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
  const say = (title: string, note: string, color: string, life = 3.5): void => {
    banner = { title, note, color, t: 0, life }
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
    const y = 36
    veil(cx, y + 4, 320, 56, 0.42)
    font(17, 500)
    text(clockText(w.rules.length - w.clock), cx, y + 6, INK, 'center', 1)
    for (const t of [0, 1] as const) {
      const s = t === 0 ? -1 : 1
      const color = t === 0 ? FRIEND : FOE
      const align = t === 0 ? 'right' : 'left'
      font(22, 600)
      text(String(w.score[t]), cx + s * 50, y + 8, color, align)
      const x0 = cx + s * 90
      const len = 150
      bar(t === 0 ? x0 - len : x0, y - 1, len, 3, w.score[t] / w.rules.goal, color, t === 0)
      font(12, 600)
      text(t === 0 ? 'SURVEY' : 'CUSTODIANS', x0, y + 17, DIM, align, 2)
    }
    const boss = w.actors.find((a) => a.kind === 'warden' && a.alive)
    if (boss) {
      const bw = 320
      font(12, 600)
      text('THE WARDEN', cx, 84, FOE, 'center', 4)
      bar(cx - bw / 2, 92, bw, 4, boss.health / boss.maxHealth, FOE)
      font(12, 500)
      text('Shoot the coolant tanks on its back', cx, 114, DIM, 'center', 1)
    } else if (w.clock < 12) {
      g.globalAlpha = clamp((12 - w.clock) / 2, 0, 1)
      font(11, 500)
      text(`FIRST TO ${w.rules.goal}`, cx, 62, DIM, 'center', 2)
      g.globalAlpha = 1
    }
  }

  function killFeed(w: World): void {
    let y = 38
    for (const l of feed) {
      const k = l.kill
      const a = clamp(Math.min(l.t * 6, (6 - l.t) * 2), 0, 1)
      const mine = k.by === w.player.id || k.victim === w.player.id
      g.globalAlpha = a * (mine ? 1 : 0.85)
      font(15, 500)
      const right = W - 40 + (1 - Math.min(1, l.t * 6)) * 16
      const vw = g.measureText(k.victimName).width
      const bw = g.measureText(k.byName).width
      const far = k.distance >= 40 && k.cause !== 'blast'
      const extra = (k.head ? 18 : 0) + (far ? 36 : 0)
      const width = vw + bw + 56 + extra + 20
      const shade = g.createLinearGradient(right - width - 30, 0, right + 10, 0)
      shade.addColorStop(0, 'rgba(10,12,14,0)')
      shade.addColorStop(0.35, mine ? 'rgba(10,14,18,0.55)' : 'rgba(10,12,14,0.35)')
      shade.addColorStop(1, mine ? 'rgba(10,14,18,0.6)' : 'rgba(10,12,14,0.4)')
      g.save()
      g.shadowColor = 'transparent'
      g.fillStyle = shade
      g.fillRect(right - width - 30, y - 15, width + 40, 22)
      g.restore()
      if (mine) {
        g.fillStyle = k.by === w.player.id ? FRIEND : FOE
        g.fillRect(right + 8, y - 15, 2, 22)
      }
      let x = right
      text(k.victimName, x, y + 1, k.victimTeam === 0 ? FRIEND : FOE, 'right')
      x -= vw + 9
      if (far) {
        font(12, 500)
        text(`${k.distance}m`, x, y, DIM, 'right')
        x -= 36
        font(14, 500)
      }
      if (k.head) {
        g.strokeStyle = INK
        skull(g, x - 6, y - 4, 4)
        x -= 18
      }
      g.fillStyle = k.slowed ? TIME : INK
      icon(g, k.cause, x - 40, y - 9, 40)
      x -= 49
      text(k.byName, x, y + 1, k.byTeam === 0 ? FRIEND : FOE, 'right')
      y += 25
    }
    g.globalAlpha = 1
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
      g.globalAlpha = a.kind === 'warden' ? 1 : seen
      g.fillStyle = a.team === p.team ? FRIEND : FOE
      g.beginPath()
      g.arc((a.pos[0] - p.pos[0]) * k, (a.pos[2] - p.pos[2]) * k, a.kind === 'warden' ? 5.5 : 3.2, 0, Math.PI * 2)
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
    g.strokeStyle = 'rgba(255,255,255,0.28)'
    g.lineWidth = 1
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.stroke()
    font(11, 600)
    text('N', cx + Math.sin(p.yaw) * (r - 10), cy - Math.cos(p.yaw) * (r - 10) + 4, DIM, 'center')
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
  }

  function ammo(w: World): void {
    const p = w.player
    const gun = gunOf(p)
    const spec = WEAPONS[gun.id]
    const x = W - 44
    const y = H - 40
    const low = gun.ammo <= Math.ceil(spec.mag * 0.25)
    veil(x - 60, y - 24, 150, 70, 0.25)
    font(16, 500)
    text(String(gun.reserve), x, y, DIM, 'right')
    g.fillStyle = 'rgba(244,241,234,0.5)'
    g.fillRect(x - 42, y - 20, 1, 22)
    font(34, 600)
    text(String(gun.ammo), x - 52, y, low ? FOE : INK, 'right')
    font(13, 500)
    text(spec.name.toUpperCase(), x, y - 36, DIM, 'right', 2)
    g.fillStyle = 'rgba(244,241,234,0.9)'
    icon(g, gun.id, x - 96, y - 74, 96)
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
    if (p.reload >= 0) {
      font(12, 500)
      text(gun.id === 'tools' ? 'GRABBING TOOLS' : 'RELOADING', W / 2, H / 2 - 70, DIM, 'center', 3)
      bar(W / 2 - 32, H / 2 - 62, 64, 2, p.reload, INK)
    } else if (low && gun.reserve > 0) {
      font(12, 600)
      text(`${hud.keys.reload}  RELOAD`, W / 2, H / 2 - 70, FOE, 'center', 3)
    }
    if (gun.id === 'sniper' && p.aim > 0.9) {
      font(11, 500)
      text('SHIFT  HOLD BREATH', W / 2, H - 88, DIM, 'center', 2)
      bar(W / 2 - 50, H - 80, 100, 2, w.breath, INK)
    }
  }

  function crosshair(w: World, cam: PerspectiveCamera): void {
    const p = w.player
    const cx = W / 2
    const cy = H / 2
    const gun = gunOf(p)
    const spec = WEAPONS[gun.id]
    const show = (1 - p.aim) * (1 - p.sprint)
    if (isGadget(gun.id)) {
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
      const pace = Math.hypot(p.vel[0], p.vel[2])
      const spread = spec.hip * (1 + pace * 0.12) + p.bloom
      const gap = clamp((Math.tan(spread) / Math.tan((cam.fov * Math.PI) / 360)) * (H / 2), 5, 60)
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
        g.lineWidth = 1.6
        g.globalAlpha = (1 - u) * 0.6
        g.beginPath()
        g.arc(cx, cy, 14 + (1 - (1 - u) ** 3) * 26, 0, Math.PI * 2)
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
    for (const a of w.actors) {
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
        g.globalAlpha = boss ? 0.95 : w.slow
        g.strokeStyle = FOE
        g.lineWidth = 1.6
        const r = boss ? 8 : 5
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

  function rewards(): void {
    if (totalT >= 3) return
    const x = W / 2 + 150
    const y = H / 2 - 64
    const a = clamp((3 - totalT) * 3, 0, 1)
    g.globalAlpha = a
    g.fillStyle = 'rgba(244,241,234,0.6)'
    g.fillRect(x - 10, y - 15, 1.5, pops.length > 1 ? 55 : pops.length ? 37 : 18)
    font(22, 600)
    text(`+${total}`, x, y, INK)
    const lead = pops.filter((q) => q.text !== 'Kill' && !CHAINS.includes(q.text)).sort((m, n) => n.points - m.points)
    const shown = (lead.length ? lead : pops.filter((q) => q.text === 'Kill')).slice(0, 2)
    shown.forEach((q, i) => {
      g.globalAlpha = a * clamp(Math.min(q.t * 8, (2.6 - q.t) * 3), 0, 1) * (i ? 0.8 : 1)
      font(13, 600)
      text(
        q.text.toUpperCase(),
        x + (1 - Math.min(1, q.t * 8)) * 8,
        y + 18 + i * 17,
        q.text === 'Kill' ? DIM : GOLD,
        'left',
        1.5,
      )
    })
    g.globalAlpha = 1
  }

  function streak(w: World): void {
    const left = 1 - (w.real - w.chainAt) / CHAIN
    if (w.chain < 1 || left <= 0) return
    const hot = chain >= 4 ? FOE : chain >= 3 ? GOLD : TIME
    const cx = W / 2
    if (w.chain >= 2) {
      bar(cx - 110, H - 30, 220, 2, left, hot)
      font(12, 700)
      text(`CHAIN ×${w.chain}`, cx - 132, H - 55, hot, 'right', 2)
    }
    shout(chain, chainT, 1.8, H * 0.68, hot)
  }

  function shout(n: number, t: number, life: number, y: number, hot: string, note = ''): void {
    if (n < 2 || t > life) return
    const pop = 1 + 0.7 * Math.max(0, 1 - t / 0.16) ** 2
    g.save()
    g.globalAlpha = clamp((life - t) * 3, 0, 1)
    g.translate(W / 2, y)
    g.scale(pop, pop)
    veil(0, -10, 240, 46, 0.4)
    font(30 + Math.min(n, 6) * 4, 700)
    text(chainName(n).toUpperCase(), 0, 0, hot, 'center', 5)
    if (note) {
      font(14, 600)
      text(note, 0, 26, INK, 'center', 4)
    }
    g.restore()
    g.globalAlpha = 1
  }

  function announce(): void {
    if (banner) {
      const b = banner
      const a = clamp(Math.min(b.t * 4, (b.life - b.t) * 2), 0, 1)
      g.globalAlpha = a
      veil(W / 2, H * 0.24, 360, 64, 0.55)
      font(28, 600)
      text(b.title, W / 2, H * 0.24, b.color, 'center', mix(12, 8, Math.min(1, b.t * 2)))
      font(14, 500)
      text(b.note, W / 2, H * 0.24 + 26, INK, 'center', 1.5)
      g.globalAlpha = 1
    }
    if (tipT < 5 && tip) {
      g.globalAlpha = clamp(Math.min(tipT * 3, 5 - tipT), 0, 1)
      font(14, 500)
      const tw = g.measureText(tip).width + 60
      veil(W / 2, 150, tw * 0.75, 26, 0.5)
      text(tip, W / 2, 155, INK, 'center', 0.5)
      g.globalAlpha = 1
    }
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
      const n = down.length + 1
      const count = n === 2 ? 'TWO' : 'THREE'
      shout(n, c.t, 2.8, H * 0.79, n > 2 ? GOLD : TIME, `ONE SHOT, ${count} DOWN`)
      font(18, 600)
      text([...down, target.name].join('  +  ').toUpperCase(), W / 2, y + 3, FOE, 'center', 6)
      font(13, 500)
      text('COLLATERAL', 60, y, INK, 'left', 3)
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
    font(14, 600)
    text('KILLED BY', W / 2, H * 0.4, DIM, 'center', 4)
    font(34, 600)
    text((killer?.byName ?? '').toUpperCase(), W / 2, H * 0.4 + 44, FOE, 'center', 6)
    if (killer) {
      font(16, 500)
      const how = killer.cause === 'blast' ? 'Explosion' : WEAPONS[killer.cause].name
      text(`${how}  ·  ${killer.distance} m`, W / 2, H * 0.4 + 82, INK, 'center', 1)
    }
    font(14, 600)
    text(`REDEPLOYING IN ${Math.max(1, Math.ceil(RESPAWN - p.deadFor))}`, W / 2, H * 0.4 + 130, DIM, 'center', 3)
    g.globalAlpha = 1
  }

  function board(w: World): void {
    const bw = 760
    const x0 = W / 2 - bw / 2
    const y0 = H / 2 - 200
    g.fillStyle = 'rgba(10,12,14,0.78)'
    g.fillRect(x0, y0, bw, 400)
    for (const t of [0, 1] as const) {
      const x = x0 + 24 + t * 380
      font(18, 700)
      text(t === 0 ? 'SURVEY' : 'CUSTODIANS', x, y0 + 40, t === 0 ? FRIEND : FOE, 'left', 3)
      font(12, 600)
      text('K', x + 270, y0 + 40, DIM, 'right')
      text('D', x + 320, y0 + 40, DIM, 'right')
      w.actors
        .filter((a) => a.team === t)
        .sort((a, b) => b.kills - a.kills)
        .forEach((a, i) => {
          const y = y0 + 76 + i * 32
          if (a.human) {
            g.fillStyle = 'rgba(127,216,255,0.18)'
            g.fillRect(x - 8, y - 20, 340, 28)
          }
          font(16, a.human ? 700 : 500)
          const c = a.alive ? INK : DIM
          text(a.name, x, y, c)
          text(String(a.kills), x + 270, y, c, 'right')
          text(String(a.deaths), x + 320, y, c, 'right')
        })
    }
  }

  const hud: Hud = {
    canvas,
    visible: true,
    keys: { slow: 'Q', reload: 'R' },
    resize(width, height, ratio) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      S = (canvas.height / 1080) * 1.2
      if (canvas.width / S < 1100) S = canvas.width / 1100
      W = canvas.width / S
      H = canvas.height / S
    },
    reset() {
      feed = []
      pops = []
      marks = []
      banner = null
      total = 0
      totalT = marker = tipT = swapT = chainT = 9
      chain = 0
      killer = null
      pings.clear()
    },
    hint(s) {
      tip = s
      tipT = 0
    },
    handle(e, w) {
      const me = w.player.id
      switch (e.type) {
        case 'kill':
          feed.push({ kill: e.kill, t: 0 })
          if (feed.length > 4) feed.shift()
          if (e.kill.victim === me) killer = e.kill
          if (e.kill.by === me && w.player.streak > 0 && w.player.streak % 5 === 0)
            say(`${w.player.streak} IN A ROW`, 'Without going down', GOLD, 2.5)
          break
        case 'chain':
          chain = e.count
          chainT = 0
          break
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
          pings.set(e.id, now)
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
            if (w.player.life === 1) say('MERIDIAN', `Stop the Custodians. First to ${w.rules.goal}.`, INK, 3.5)
          }
          break
        case 'boss':
          say('THE WARDEN', 'Heavy armour inbound. Hit the tanks on its back.', FOE, 4.5)
          break
        default:
          break
      }
    },
    draw(w, cam, dt, showBoard) {
      now += dt
      for (const l of feed) l.t += dt
      for (const q of pops) q.t += dt
      for (const m of marks) m.t += dt
      feed = feed.filter((l) => l.t < 6)
      pops = pops.filter((q) => q.t < 2.6)
      marks = marks.filter((m) => m.t < 1.4)
      if (banner && (banner.t += dt) > banner.life) banner = null
      totalT += dt
      marker += dt
      tipT += dt
      swapT += dt
      chainT += dt
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, canvas.width, canvas.height)
      if (!hud.visible) return
      g.setTransform(S, 0, 0, S, 0, 0)
      g.shadowColor = 'rgba(0,0,0,0.5)'
      g.shadowBlur = 4 * S
      g.shadowOffsetY = 1 * S
      g.textBaseline = 'alphabetic'
      if (w.cinema) {
        cinema(w)
        return
      }
      const p = w.player
      if (p.alive) tags(w, cam)
      score(w)
      killFeed(w)
      if (p.alive) {
        crosshair(w, cam)
        minimap(w)
        vitals(w)
        ammo(w)
        rewards()
        streak(w)
      } else if (p.life > 0) death(w)
      announce()
      if (showBoard) board(w)
    },
  }
  return hud
}

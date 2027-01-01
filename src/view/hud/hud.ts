import { Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { gunOf, sizeOf } from '../../sim/body.ts'
import type { Level, Vec3 } from '../../sim/level.ts'
import type { Kill, SimEvent, World } from '../../sim/types.ts'
import { clamp, dist, mix, sub, wrap, yawOf } from '../../sim/vec.ts'
import { WEAPONS } from '../../sim/weapons.ts'
import { RESPAWN } from '../../sim/world.ts'
import { icon, skull } from './icons.ts'

const FRIEND = '#7fd8ff'
const FOE = '#ff6a4d'
const TIME = '#8ff3ff'
const INK = '#f4f1ea'
const DIM = 'rgba(244,241,234,0.8)'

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
}

const MAP = 1024

function paintMap(level: Level): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = MAP
  const g = c.getContext('2d')
  if (!g) return c
  const k = MAP / (level.half * 2)
  g.fillStyle = 'rgba(20,24,28,0.55)'
  g.fillRect(0, 0, MAP, MAP)
  g.fillStyle = 'rgba(120,170,200,0.25)'
  for (const p of level.puddles) {
    g.beginPath()
    g.ellipse((p.x + level.half) * k, (p.z + level.half) * k, p.rx * k, p.rz * k, 0, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = 'rgba(230,225,215,0.16)'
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
    if (top < 0.6 || s.c[1] - s.h[1] > 2.5) continue
    g.save()
    g.translate((s.c[0] + level.half) * k, (s.c[2] + level.half) * k)
    g.rotate(-s.yaw)
    g.fillStyle = `rgba(235,230,220,${clamp(0.25 + top / 12, 0.3, 0.75)})`
    g.fillRect(-s.h[0] * k, -s.h[2] * k, s.h[0] * 2 * k, s.h[2] * 2 * k)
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
  const pings = new Map<number, number>()
  const v = new Vector3()

  const font = (size: number, weight = 600): void => {
    g.font = `${weight} ${size}px Saira, "Avenir Next Condensed", "Arial Narrow", sans-serif`
  }
  const text = (s: string, x: number, y: number, color = INK, align: CanvasTextAlign = 'left', spacing = 0): void => {
    g.textAlign = align
    g.letterSpacing = `${spacing}px`
    g.lineJoin = 'round'
    g.lineWidth = 3
    g.strokeStyle = 'rgba(8,10,12,0.55)'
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

  function score(w: World): void {
    const cx = W / 2
    const y = 44
    veil(cx, y + 8, 380, 70)
    font(22, 600)
    text(clockText(w.rules.length - w.clock), cx, y + 7, INK, 'center', 1)
    for (const t of [0, 1] as const) {
      const s = t === 0 ? -1 : 1
      const color = t === 0 ? FRIEND : FOE
      font(30, 700)
      text(String(w.score[t]), cx + s * 62, y + 10, color, t === 0 ? 'right' : 'left')
      const x0 = cx + s * 112
      const len = 190
      g.fillStyle = 'rgba(255,255,255,0.18)'
      g.fillRect(t === 0 ? x0 - len : x0, y - 2, len, 4)
      const f = (len * Math.min(w.score[t], w.rules.goal)) / w.rules.goal
      g.fillStyle = color
      g.fillRect(t === 0 ? x0 - f : x0, y - 2, f, 4)
      font(12, 600)
      text(t === 0 ? 'SURVEY' : 'CUSTODIANS', x0, y + 18, DIM, t === 0 ? 'right' : 'left', 2)
    }
    const boss = w.actors.find((a) => a.kind === 'warden' && a.alive)
    if (boss) {
      const bw = 420
      font(14, 700)
      text('THE WARDEN', cx, 96, FOE, 'center', 4)
      g.fillStyle = 'rgba(0,0,0,0.45)'
      g.fillRect(cx - bw / 2, 104, bw, 7)
      g.fillStyle = FOE
      g.fillRect(cx - bw / 2, 104, (bw * boss.health) / boss.maxHealth, 7)
      font(12, 500)
      text('Shoot the coolant tanks on its back', cx, 130, DIM, 'center', 1)
    } else {
      font(12, 500)
      text(`FIRST TO ${w.rules.goal}`, cx, 76, DIM, 'center', 2)
    }
  }

  function killFeed(w: World): void {
    let y = 40
    for (const l of feed) {
      const k = l.kill
      const a = clamp(Math.min(l.t * 6, (7 - l.t) * 2), 0, 1)
      const mine = k.by === w.player.id || k.victim === w.player.id
      g.globalAlpha = a
      font(16, 600)
      const right = W - 36 + (1 - Math.min(1, l.t * 6)) * 30
      const vw = g.measureText(k.victimName).width
      const bw = g.measureText(k.byName).width
      const extra = (k.head ? 22 : 0) + (k.distance >= 40 && k.cause !== 'blast' ? 44 : 0)
      const width = vw + bw + 64 + extra + 28
      g.fillStyle = mine ? 'rgba(30,48,60,0.7)' : 'rgba(10,12,14,0.5)'
      g.fillRect(right - width, y - 18, width + 8, 27)
      if (mine) {
        g.fillStyle = k.by === w.player.id ? FRIEND : FOE
        g.fillRect(right + 6, y - 18, 3, 27)
      }
      let x = right - 4
      text(k.victimName, x, y + 1, k.victimTeam === 0 ? FRIEND : FOE, 'right')
      x -= vw + 10
      if (k.distance >= 40 && k.cause !== 'blast') {
        font(13, 500)
        text(`${k.distance}m`, x, y, DIM, 'right')
        x -= 44
        font(16, 600)
      }
      if (k.head) {
        g.strokeStyle = INK
        skull(g, x - 8, y - 5, 5)
        x -= 22
      }
      g.fillStyle = k.slowed ? TIME : INK
      icon(g, k.cause, x - 48, y - 11, 48)
      x -= 58
      text(k.byName, x, y + 1, k.byTeam === 0 ? FRIEND : FOE, 'right')
      y += 31
    }
    g.globalAlpha = 1
  }

  function minimap(w: World): void {
    const p = w.player
    const r = 92
    const cx = 40 + r
    const cy = H - 40 - r
    const range = 55
    const k = r / range
    g.save()
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.fillStyle = 'rgba(12,15,18,0.5)'
    g.fill()
    g.clip()
    g.translate(cx, cy)
    g.rotate(p.yaw)
    const half = w.level.half
    g.drawImage(map, (-half - p.pos[0]) * k, (-half - p.pos[2]) * k, half * 2 * k, half * 2 * k)
    for (const a of w.actors) {
      if (!a.alive || a === p) continue
      const seen = a.team === p.team ? 1 : clamp(1 - (now - (pings.get(a.id) ?? -9) - 1.5), 0, 1)
      if (seen <= 0 && a.kind !== 'warden') continue
      g.globalAlpha = a.kind === 'warden' ? 1 : seen
      g.fillStyle = a.team === p.team ? FRIEND : FOE
      g.beginPath()
      g.arc((a.pos[0] - p.pos[0]) * k, (a.pos[2] - p.pos[2]) * k, a.kind === 'warden' ? 7 : 4, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
    g.restore()
    const cone = g.createRadialGradient(cx, cy, 0, cx, cy, r)
    cone.addColorStop(0, 'rgba(255,255,255,0.28)')
    cone.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = cone
    g.beginPath()
    g.moveTo(cx, cy)
    g.arc(cx, cy, r, -Math.PI / 2 - 0.7, -Math.PI / 2 + 0.7)
    g.fill()
    g.fillStyle = INK
    g.beginPath()
    g.moveTo(cx, cy - 8)
    g.lineTo(cx + 6, cy + 6)
    g.lineTo(cx, cy + 3)
    g.lineTo(cx - 6, cy + 6)
    g.fill()
    g.strokeStyle = 'rgba(255,255,255,0.35)'
    g.lineWidth = 1.5
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.stroke()
    font(13, 700)
    text('N', cx + Math.sin(p.yaw) * (r - 12), cy - Math.cos(p.yaw) * (r - 12) + 5, INK, 'center')
  }

  function vitals(w: World): void {
    const p = w.player
    const cx = W / 2
    const y = H - 46
    const bw = 260
    g.fillStyle = 'rgba(0,0,0,0.4)'
    g.fillRect(cx - bw / 2, y, bw, 5)
    g.fillStyle = p.health < 40 ? FOE : INK
    g.fillRect(cx - bw / 2, y, (bw * p.health) / p.maxHealth, 5)
    font(18, 700)
    text(String(Math.ceil(p.health)), cx - bw / 2 - 12, y + 8, INK, 'right')

    const segs = 10
    const sw = bw / segs
    const ready = w.charge > 0.15
    for (let i = 0; i < segs; i++) {
      const f = clamp(w.charge * segs - i, 0, 1)
      const x = cx - bw / 2 + i * sw
      g.fillStyle = 'rgba(0,0,0,0.4)'
      g.fillRect(x + 1, y - 12, sw - 2, 6)
      g.fillStyle = w.slowing ? '#ffffff' : ready ? TIME : 'rgba(143,243,255,0.4)'
      g.fillRect(x + 1, y - 12, (sw - 2) * f, 6)
    }
    font(12, 700)
    text(w.slowing ? 'TIME HELD' : 'STILLFALL', cx, y - 20, ready ? TIME : DIM, 'center', 3)
    if (!w.slowing && ready) {
      g.strokeStyle = TIME
      g.lineWidth = 1.2
      g.strokeRect(cx + bw / 2 + 10, y - 20, 20, 20)
      font(13, 700)
      text('Q', cx + bw / 2 + 20, y - 5, TIME, 'center')
    }
  }

  function ammo(w: World): void {
    const p = w.player
    const gun = gunOf(p)
    const spec = WEAPONS[gun.id]
    const x = W - 44
    const y = H - 48
    const low = gun.ammo <= Math.ceil(spec.mag * 0.25)
    font(20, 500)
    text(`/ ${gun.reserve}`, x, y, DIM, 'right')
    font(46, 700)
    text(String(gun.ammo), x - 62, y, low ? FOE : INK, 'right')
    g.fillStyle = INK
    icon(g, gun.id, x - 130, y - 92, 130)
    font(14, 600)
    text(spec.name.toUpperCase(), x, y - 48, DIM, 'right', 2)
    const a = clamp(3 - swapT, 0.35, 1)
    g.globalAlpha = a
    p.guns.forEach((o, i) => {
      const yy = y - 190 + i * 26
      g.fillStyle = i === p.slot ? INK : 'rgba(255,255,255,0.4)'
      icon(g, o.id, x - 90, yy, 64)
      font(13, 600)
      text(String(i + 1), x, yy + 12, i === p.slot ? INK : DIM, 'right')
    })
    g.globalAlpha = 1
    if (p.reload >= 0) {
      font(13, 600)
      text('RELOADING', W / 2, H / 2 + 92, DIM, 'center', 3)
      g.fillStyle = INK
      g.fillRect(W / 2 - 40, H / 2 + 100, 80 * p.reload, 2)
    } else if (low && gun.reserve > 0) {
      font(13, 600)
      text('R  RELOAD', W / 2, H / 2 + 92, FOE, 'center', 3)
    }
    if (gun.id === 'sniper' && p.aim > 0.9) {
      font(12, 600)
      text('SHIFT  HOLD BREATH', W / 2, H - 100, DIM, 'center', 2)
      g.fillStyle = 'rgba(255,255,255,0.2)'
      g.fillRect(W / 2 - 60, H - 92, 120, 2)
      g.fillStyle = INK
      g.fillRect(W / 2 - 60, H - 92, 120 * w.breath, 2)
    }
  }

  function crosshair(w: World, cam: PerspectiveCamera): void {
    const p = w.player
    const cx = W / 2
    const cy = H / 2
    const gun = gunOf(p)
    const spec = WEAPONS[gun.id]
    const show = (1 - p.aim) * (1 - p.sprint)
    if (show > 0.02) {
      const pace = Math.hypot(p.vel[0], p.vel[2])
      const spread = spec.hip * (1 + pace * 0.12) + p.bloom
      const gap = clamp((Math.tan(spread) / Math.tan((cam.fov * Math.PI) / 360)) * (H / 2), 5, 60)
      g.globalAlpha = show * 0.9
      g.fillStyle = INK
      g.fillRect(cx - 1, cy - gap - 9, 2, 9)
      g.fillRect(cx - 1, cy + gap, 2, 9)
      g.fillRect(cx - gap - 9, cy - 1, 9, 2)
      g.fillRect(cx + gap, cy - 1, 9, 2)
      g.fillRect(cx - 1, cy - 1, 2, 2)
      g.globalAlpha = 1
    }
    const life = markerKind === 2 ? 0.45 : 0.22
    if (marker < life) {
      const u = marker / life
      const r0 = markerKind === 2 ? 8 + u * 6 : 6 + u * 3
      const r1 = r0 + (markerKind === 2 ? 11 : 7)
      g.globalAlpha = 1 - u * u
      g.strokeStyle = markerKind === 2 ? FOE : markerKind === 1 ? '#ffd36a' : INK
      g.lineWidth = markerKind === 2 ? 3 : 2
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
      g.globalAlpha = clamp(1.4 - m.t, 0, 1) * 0.85
      g.strokeStyle = FOE
      g.lineWidth = 6
      g.beginPath()
      g.arc(cx, cy, 150, a - 0.22, a + 0.22)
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
        g.globalAlpha = clamp(1.2 - d / 80, 0.3, 0.9)
        g.fillStyle = FRIEND
        g.beginPath()
        g.moveTo(v.x, v.y)
        g.lineTo(v.x - 6, v.y - 8)
        g.lineTo(v.x + 6, v.y - 8)
        g.fill()
        if (d < 18) {
          font(12, 600)
          text(a.name, v.x, v.y - 14, FRIEND, 'center', 1)
        }
      } else {
        g.globalAlpha = boss ? 0.95 : w.slow
        g.strokeStyle = FOE
        g.lineWidth = 2
        const r = boss ? 9 : 6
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
        g.lineWidth = 1.5
        g.beginPath()
        g.arc(v.x, v.y, clamp(160 / d, 5, 16), 0, Math.PI * 2)
        g.stroke()
      }
      g.globalAlpha = 1
    }
  }

  function rewards(): void {
    const x = W / 2 + 70
    let y = H / 2 + 40
    if (totalT < 3) {
      g.globalAlpha = clamp((3 - totalT) * 3, 0, 1)
      font(26, 700)
      text(String(total), x, y, INK)
      y += 22
      for (const q of pops) {
        g.globalAlpha = clamp(Math.min(q.t * 8, (2.6 - q.t) * 3), 0, 1)
        font(14, 600)
        text(
          `${q.text.toUpperCase()}  +${q.points}`,
          x + (1 - Math.min(1, q.t * 8)) * 16,
          y,
          q.text === 'Kill' ? INK : '#ffd36a',
          'left',
          1.5,
        )
        y += 19
      }
    }
    g.globalAlpha = 1
  }

  function announce(): void {
    if (banner) {
      const b = banner
      const a = clamp(Math.min(b.t * 4, (b.life - b.t) * 2), 0, 1)
      g.globalAlpha = a
      veil(W / 2, H * 0.27, 420, 80, 0.5)
      font(40, 700)
      text(b.title, W / 2, H * 0.27, b.color, 'center', mix(18, 10, Math.min(1, b.t * 2)))
      font(16, 500)
      text(b.note, W / 2, H * 0.27 + 32, INK, 'center', 2)
      g.globalAlpha = 1
    }
    if (tipT < 5 && tip) {
      g.globalAlpha = clamp(Math.min(tipT * 3, 5 - tipT), 0, 1)
      font(16, 500)
      const tw = g.measureText(tip).width + 60
      g.fillStyle = 'rgba(10,12,14,0.5)'
      g.fillRect(W / 2 - tw / 2, H - 168, tw, 34)
      text(tip, W / 2, H - 145, INK, 'center', 0.5)
      g.globalAlpha = 1
    }
  }

  function cinema(w: World): void {
    const c = w.cinema
    if (!c) return
    const b = w.bullets.find((x) => x.id === c.bullet)
    const target = w.actors.find((a) => a.id === c.target)
    const y = H - H * 0.045
    font(14, 600)
    if (c.phase === 'fly' && b) {
      text(`${b.travelled.toFixed(1)} M`, 60, y, INK, 'left', 3)
      text(`${Math.round(Math.hypot(b.vel[0], b.vel[1], b.vel[2]))} M/S`, W / 2, y, DIM, 'center', 3)
      text(`T+${(b.age * 1000).toFixed(1)} MS`, W - 60, y, INK, 'right', 3)
    } else if (target) {
      font(22, 700)
      text(target.name.toUpperCase(), W / 2, y + 4, FOE, 'center', 6)
      font(14, 600)
      text(c.part === 'head' ? 'HEADSHOT' : 'CONFIRMED', 60, y, INK, 'left', 3)
      text(`${Math.round(c.length)} M`, W - 60, y, INK, 'right', 3)
    }
  }

  function death(w: World): void {
    const p = w.player
    g.globalAlpha = clamp(p.deadFor * 2, 0, 1)
    font(14, 600)
    text('KILLED BY', W / 2, H * 0.4, DIM, 'center', 4)
    font(44, 700)
    text((killer?.byName ?? '').toUpperCase(), W / 2, H * 0.4 + 50, FOE, 'center', 6)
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
    resize(width, height, ratio) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      S = (canvas.height / 1080) * 1.25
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
      totalT = marker = tipT = swapT = 9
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
          if (feed.length > 6) feed.shift()
          if (e.kill.victim === me) killer = e.kill
          if (e.kill.by === me && w.player.streak > 0 && w.player.streak % 5 === 0)
            say(`${w.player.streak} IN A ROW`, 'Without going down', '#ffd36a', 2.5)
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
          if (totalT > 3) total = 0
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
      feed = feed.filter((l) => l.t < 7)
      pops = pops.filter((q) => q.t < 2.6)
      marks = marks.filter((m) => m.t < 1.4)
      if (banner && (banner.t += dt) > banner.life) banner = null
      totalT += dt
      marker += dt
      tipT += dt
      swapT += dt
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, canvas.width, canvas.height)
      if (!hud.visible) return
      g.setTransform(S, 0, 0, S, 0, 0)
      g.shadowColor = 'rgba(0,0,0,0.55)'
      g.shadowBlur = 6 * S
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
      } else if (p.life > 0) death(w)
      announce()
      if (showBoard) board(w)
    },
  }
  return hud
}

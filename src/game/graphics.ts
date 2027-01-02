import type { Rig } from '../view/camera.ts'
import type { Drawing, Stage } from '../view/contract.ts'

const LEVELS = ['high', 'medium', 'low'] as const
type Level = (typeof LEVELS)[number]

const PICKS = {
  quality: ['auto', ...LEVELS],
  edges: ['auto', 'off', '2', '4', '8'],
  shadows: ['auto', ...LEVELS],
  reflections: ['auto', 'high', 'medium', 'off'],
  air: ['auto', 'on', 'off'],
  focus: ['auto', 'on', 'off'],
} as const

type PickId = keyof typeof PICKS
type Picks = { [K in PickId]: (typeof PICKS)[K][number] }

const SLIDES = {
  fov: { min: 60, max: 100, step: 1, usual: 60 },
  brightness: { min: 0.7, max: 1.4, step: 0.05, usual: 1 },
} as const

type SlideId = keyof typeof SLIDES

export interface Graphics extends Picks {
  fov: number
  brightness: number
  rate: boolean
}

interface Choice {
  value: string
  label: string
}

export type GraphicsRow =
  | { kind: 'pick'; id: PickId; label: string; choices: Choice[] }
  | { kind: 'slide'; id: SlideId; label: string; min: number; max: number; step: number; text(value: number): string }
  | { kind: 'switch'; id: 'rate'; label: string }

const WORDS: Record<string, string> = {
  auto: 'Auto',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  on: 'On',
  off: 'Off',
  2: '2x',
  4: '4x',
  8: '8x',
}

const PICK_ROWS: [PickId, string][] = [
  ['quality', 'Quality'],
  ['edges', 'Anti-aliasing'],
  ['shadows', 'Shadows'],
  ['reflections', 'Reflections'],
  ['air', 'Light and haze'],
  ['focus', 'Depth of field'],
]

export const defaultGraphics = (): Graphics => ({
  quality: 'auto',
  edges: 'auto',
  shadows: 'auto',
  reflections: 'auto',
  air: 'auto',
  focus: 'auto',
  fov: SLIDES.fov.usual,
  brightness: SLIDES.brightness.usual,
  rate: false,
})

const pick = <T extends string>(from: readonly T[], value: unknown, usual: T): T =>
  from.find((one) => one === value) ?? usual

const within = (id: SlideId, value: unknown): number => {
  const { min, max, usual } = SLIDES[id]
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : usual
}

export function readGraphics(saved: unknown): Graphics {
  if (typeof saved !== 'object' || saved === null) return defaultGraphics()
  const v: Record<string, unknown> = { ...saved }
  return {
    quality: pick(PICKS.quality, v.quality, 'auto'),
    edges: pick(PICKS.edges, v.edges, 'auto'),
    shadows: pick(PICKS.shadows, v.shadows, 'auto'),
    reflections: pick(PICKS.reflections, v.reflections, 'auto'),
    air: pick(PICKS.air, v.air, 'auto'),
    focus: pick(PICKS.focus, v.focus, 'auto'),
    fov: within('fov', v.fov),
    brightness: within('brightness', v.brightness),
    rate: v.rate === true,
  }
}

export const withGraphics = (g: Graphics, id: GraphicsRow['id'], value: string | number | boolean): Graphics =>
  readGraphics({ ...g, [id]: value })

export function graphicsRows(samples: readonly number[]): GraphicsRow[] {
  const offered = (value: string): boolean => !(Number(value) > 0) || samples.includes(Number(value))
  return [
    ...PICK_ROWS.map(([id, label]): GraphicsRow => {
      const choices = PICKS[id].filter(offered).map((value) => ({ value, label: WORDS[value] }))
      return { kind: 'pick', id, label, choices }
    }),
    { kind: 'slide', id: 'fov', label: 'Field of view', ...SLIDES.fov, text: (v) => `${Math.round(v)}°` },
    {
      kind: 'slide',
      id: 'brightness',
      label: 'Brightness',
      ...SLIDES.brightness,
      text: (v) => `${Math.round(v * 100)}%`,
    },
    { kind: 'switch', id: 'rate', label: 'Show frame rate' },
  ]
}

const nearest = (wanted: number, samples: readonly number[]): number =>
  [...samples].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0] ?? 0

export function shownIn({ id, choices }: Extract<GraphicsRow, { kind: 'pick' }>, g: Graphics): string {
  const wanted = Number(g[id])
  if (!(wanted > 0)) return g[id]
  const offered = choices.map(({ value }) => Number(value)).filter((n) => n > 0)
  return String(nearest(wanted, offered) || 'off')
}

const levelOf = (g: Graphics, ease: number): Level =>
  g.quality === 'auto' ? LEVELS[Math.min(LEVELS.length - 1, Math.max(0, ease))] : g.quality

export const qualityLabel = (g: Graphics, ease: number): string =>
  g.quality === 'auto' ? `Auto (${WORDS[levelOf(g, ease)]})` : WORDS[g.quality]

const ASKS: Record<Level, Omit<Drawing, 'brightness'>> = {
  high: { samples: 4, shadow: 4096, mirror: 1, air: true, focus: true },
  medium: { samples: 4, shadow: 2048, mirror: 0.5, air: true, focus: true },
  low: { samples: 2, shadow: 1024, mirror: 0, air: false, focus: false },
}
const SHADOW: Record<Level, number> = { high: 4096, medium: 2048, low: 1024 }
const MIRROR = { high: 1, medium: 0.5, off: 0 } as const

export function drawingOf(g: Graphics, ease: number, samples: readonly number[]): Drawing {
  const asked = ASKS[levelOf(g, ease)]
  const steady = g.quality === 'auto' ? ASKS.high : asked
  const wanted = g.edges === 'auto' ? steady.samples : g.edges === 'off' ? 0 : Number(g.edges)
  return {
    samples: wanted > 0 ? nearest(wanted, samples) : 0,
    shadow: g.shadows === 'auto' ? asked.shadow : SHADOW[g.shadows],
    mirror: g.reflections === 'auto' ? asked.mirror : MIRROR[g.reflections],
    air: g.air === 'auto' ? asked.air : g.air === 'on',
    focus: g.focus === 'auto' ? asked.focus : g.focus === 'on',
    brightness: g.brightness,
  }
}

export function applyGraphics(
  g: Graphics,
  ease: number,
  stage: Pick<Stage, 'adjust' | 'counts'>,
  rig: Pick<Rig, 'wide'>,
): Promise<void> {
  rig.wide = g.fov
  return stage.adjust(drawingOf(g, ease, stage.counts()))
}

export function createRate(span = 0.5): (seconds: number) => number | null {
  let time = 0
  let frames = 0
  return (seconds) => {
    time += seconds
    frames++
    if (time + 1e-6 < span) return null
    const rate = Math.round(frames / time)
    time = frames = 0
    return rate
  }
}

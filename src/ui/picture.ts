import { graphicsRows, qualityLabel, shownIn, withGraphics } from '../game/graphics.ts'
import type { GraphicsRow } from '../game/graphics.ts'
import type { Settings } from '../game/settings.ts'
import { el } from './dom.ts'
import { createSegments, createSlider, createToggle } from './fields.ts'
import { createWords } from './words.ts'

export interface Picture {
  eased(ease: number): void
}

export function createPicture(
  host: HTMLElement,
  settings: Settings,
  samples: readonly number[],
  changed: () => void,
): Picture {
  let ease = 0
  const now = el('span', 'meant', qualityLabel(settings.graphics, ease))
  const row = (id: string, label: string, kind: 'segments' | 'slider'): HTMLElement => {
    const name = el('span', '', label)
    const field = el('div', kind)
    const line = el('div', 'field')
    name.id = `${id}-name`
    field.setAttribute('aria-labelledby', name.id)
    line.append(name, field)
    if (id === 'quality') name.after(now)
    host.append(line)
    return field
  }
  const turn = (id: GraphicsRow['id'], value: string | number | boolean): void => {
    settings.graphics = withGraphics(settings.graphics, id, value)
    say(qualityLabel(settings.graphics, ease))
    changed()
  }
  const draw = (r: GraphicsRow): void => {
    const { graphics } = settings
    if (r.kind === 'pick') {
      const choices = r.choices.map(({ value, label }) => ({ id: value, label }))
      createSegments<string>(row(r.id, r.label, 'segments'), choices, shownIn(r, graphics), (v) => turn(r.id, v))
    } else if (r.kind === 'slide')
      createSlider(row(r.id, r.label, 'slider'), { ...r, value: graphics[r.id], change: (v) => turn(r.id, v) })
    else createToggle(row(r.id, r.label, 'segments'), graphics[r.id], (on) => turn(r.id, on))
  }
  const [quality, ...others] = graphicsRows(samples)
  host.replaceChildren()
  draw(quality)
  createSlider(row('scale', 'Render scale', 'slider'), {
    min: 0.5,
    max: 1,
    step: 0.05,
    value: settings.scale,
    text: (v) => `${Math.round(v * 100)}%`,
    change(v) {
      settings.scale = v
      changed()
    },
  })
  others.forEach(draw)
  const say = createWords(now, [])
  return {
    eased(level) {
      ease = level
      say(qualityLabel(settings.graphics, ease))
    },
  }
}

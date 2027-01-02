import { createKeyMenu } from '../game/keymenu.ts'
import type { Settings } from '../game/settings.ts'
import { find } from './dom.ts'
import { createSlider, createToggle } from './fields.ts'
import { createPicture } from './picture.ts'
import type { Picture } from './picture.ts'
import { createTabs } from './tabs.ts'

interface Changes {
  play: () => void
  picture: () => void
  keys: () => void
}

interface Options extends Picture {
  attend(on: boolean): void
  sound(on: boolean): void
}

export function createOptions(settings: Settings, samples: readonly number[], changed: Changes): Options {
  const keys = createKeyMenu(settings, changed.keys)
  let open = false
  const tabs = createTabs(() => keys.attend(open && tabs.tab === 'controls'))
  createSlider(find('sens', HTMLElement), {
    min: 0.2,
    max: 3,
    step: 0.05,
    value: settings.sens,
    text: (v) => v.toFixed(2),
    change(v) {
      settings.sens = v
      changed.play()
    },
  })
  const picture = createPicture(find('grades', HTMLElement), settings, samples, changed.picture)
  createToggle(find('cine', HTMLElement), settings.cine, (on) => {
    settings.cine = on
    changed.play()
  })
  const sound = createToggle(find('sound', HTMLElement), settings.sound, (on) => {
    settings.sound = on
    changed.play()
  })
  return {
    ...picture,
    attend(on) {
      open = on
      keys.attend(open && tabs.tab === 'controls')
    },
    sound(on) {
      sound.value = on
    },
  }
}

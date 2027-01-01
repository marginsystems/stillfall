interface Settings {
  sens: number
  scale: number
  cine: boolean
  sound: boolean
}

const KEY = 'stillfall.settings'

export function readSettings(text: string | null): Settings {
  const s: Settings = { sens: 1, scale: 1, cine: true, sound: true }
  if (!text) return s
  try {
    const v: unknown = JSON.parse(text)
    if (typeof v !== 'object' || v === null) return s
    if ('sens' in v && typeof v.sens === 'number') s.sens = Math.min(3, Math.max(0.2, v.sens))
    if ('scale' in v && typeof v.scale === 'number') s.scale = Math.min(1, Math.max(0.5, v.scale))
    if ('cine' in v && typeof v.cine === 'boolean') s.cine = v.cine
    if ('sound' in v && typeof v.sound === 'boolean') s.sound = v.sound
  } catch {
    return s
  }
  return s
}

export function loadSettings(): Settings {
  try {
    return readSettings(localStorage.getItem(KEY))
  } catch {
    return readSettings(null)
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    return
  }
}

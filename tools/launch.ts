import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright-core'
import type { Browser } from 'playwright-core'

export const MAKES = ['chromium', 'firefox', 'webkit'] as const
export type Make = (typeof MAKES)[number]

export const isMake = (name: string): name is Make => (MAKES as readonly string[]).includes(name)

function chosen(): Make {
  const name = process.env.BROWSER ?? 'chromium'
  if (!isMake(name)) throw Error(`BROWSER is ${name}, known are ${MAKES.join(', ')}`)
  return name
}

function launchChromium(extra: string[]): Promise<Browser> {
  const os = process.platform
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  const shell =
    os === 'darwin' && existsSync(cache)
      ? readdirSync(cache)
          .filter((n) => n.startsWith('chromium_headless_shell'))
          .sort()
          .reverse()
          .map((d) => join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'))
          .find((f) => existsSync(f))
      : undefined
  return chromium.launch({
    headless: os !== 'win32',
    channel: os === 'win32' ? 'chrome' : os === 'linux' ? 'chromium' : undefined,
    executablePath: shell,
    args: [
      '--mute-audio',
      ...extra,
      '--disable-dev-shm-usage',
      ...(os === 'linux' ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] : []),
      ...(os === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : []),
    ],
  })
}

function launchFirefox(): Promise<Browser> {
  const software = process.platform === 'linux' ? { MOZ_WEBGL_FORCE_EGL: '1', LIBGL_ALWAYS_SOFTWARE: '1' } : {}
  return firefox.launch({
    env: { ...process.env, ...software },
    firefoxUserPrefs: { 'webgl.force-enabled': true, 'media.volume_scale': '0.0' },
  })
}

export function launch(extra: string[] = [], make: Make = chosen()): Promise<Browser> {
  if (make === 'firefox') return launchFirefox()
  return make === 'webkit' ? webkit.launch() : launchChromium(extra)
}

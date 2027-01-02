import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import type { Browser, Page } from 'playwright-core'
import { build, preview } from 'vite'
import type {} from '../src/lab/bench.ts'

export function launch(extra: string[] = []): Promise<Browser> {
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

export function watch(page: Page): string[] {
  const problems: string[] = []
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return
    if (m.type() === 'warning' && m.text().includes('X4000')) return
    if (m.type() === 'error') problems.push(m.text())
    if (problems.length < 12) console.log(`[${m.type()}] ${m.text().slice(0, 3000)}`)
  })
  page.on('pageerror', (e) => {
    problems.push(e.message)
    console.log(`[pageerror] ${e.stack ?? e.message}`)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url())
  })
  return problems
}

export async function sheet(browser: Browser, shots: [string, Buffer][], file: string, columns = 3): Promise<void> {
  if (!shots.length) return
  const page = await browser.newPage({ viewport: { width: columns * 640, height: 360 } })
  const cells = shots
    .map(
      ([name, image]) =>
        `<figure><img src="data:image/jpeg;base64,${image.toString('base64')}"><figcaption>${name}</figcaption></figure>`,
    )
    .join('')
  await page.setContent(
    `<style>body{margin:0;display:grid;grid-template-columns:repeat(${columns},640px);background:#111}figure{margin:0;position:relative}img{width:640px;height:360px;object-fit:contain;display:block}figcaption{position:absolute;left:4px;top:4px;color:#fff;background:#000a;font:13px monospace}</style>${cells}`,
  )
  writeFileSync(file, await page.screenshot({ type: 'jpeg', quality: 85, fullPage: true }))
  await page.close()
}

interface Lab {
  page: Page
  browser: Browser
  problems: string[]
  close: () => Promise<void>
}

export async function openLab(name: string, size: string, query = ''): Promise<Lab> {
  const [width, height] = size.split('x').map(Number)
  process.env.LABS = '1'
  const outDir = `work/dist-${name}`
  await build({ logLevel: 'error', build: { outDir, rollupOptions: { input: [`lab/${name}.html`] } } })
  const server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 4400, host: '127.0.0.1' } })
  const address = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4400/'
  const opened: Browser[] = []
  const close = async (): Promise<void> => {
    await Promise.all(opened.map((browser) => browser.close()))
    await server.close()
  }
  try {
    const browser = await launch()
    opened.push(browser)
    const page = await browser.newPage({ viewport: { width, height } })
    page.setDefaultTimeout(300000)
    const problems = watch(page)
    await page.goto(`${address}lab/${name}.html?hold&mute${query}`)
    await page.waitForFunction(() => window.bench !== undefined || window.benchError !== undefined)
    const failed = await page.evaluate(() => window.benchError)
    if (failed) throw Error(failed)
    return { page, browser, problems, close }
  } catch (error) {
    await close()
    throw error
  }
}

async function main(): Promise<void> {
  const [name, filter = '', size = '1280x720', query = ''] = process.argv.slice(2)
  const out = `shots/${name}`
  mkdirSync(out, { recursive: true })
  const { page, browser, problems, close } = await openLab(name, size, query)
  try {
    const all = await page.evaluate(() => window.bench?.shots ?? [])
    const wanted = filter ? all.filter((s) => filter.split(',').some((f) => s.includes(f))) : all
    const taken: [string, Buffer][] = []
    for (const shot of wanted) {
      const start = Date.now()
      await page.evaluate((s) => window.bench?.show(s), shot)
      const image = await page.screenshot({ type: 'jpeg', quality: 90 })
      writeFileSync(`${out}/${shot}.jpg`, image)
      taken.push([shot, image])
      console.log(shot, `${Date.now() - start}ms`)
    }
    console.log(JSON.stringify(await page.evaluate(() => window.bench?.info())))
    await sheet(browser, taken, `${out}/sheet.jpg`)
  } finally {
    await close()
  }
  if (problems.length) process.exitCode = 1
}

if (process.argv[1]?.endsWith('bench.ts')) await main()

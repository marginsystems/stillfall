import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { launch, watch } from './bench.ts'
import { comesLater, sentSize } from './check-build.ts'

interface Weight {
  files: number
  bytes: number
}

interface Asked {
  file: string
  at: number
}

interface Visit {
  asked: Asked[]
  rest: number
  button: number
}

export interface Groups {
  before: string[]
  beside: string[]
  after: string[]
  wrong: string[]
}

const QUIET_MS = 6000
const SAME_MOMENT = 50

export function folderOf(file: string): string {
  const at = file.lastIndexOf('/')
  return at < 0 || file.startsWith('assets/') ? 'page' : file.slice(0, at)
}

export function byFolder(sizes: ReadonlyMap<string, number>): Map<string, Weight> {
  const folders = new Map<string, Weight>()
  for (const [file, bytes] of sizes) {
    const key = folderOf(file)
    const before = folders.get(key) ?? { files: 0, bytes: 0 }
    folders.set(key, { files: before.files + 1, bytes: before.bytes + bytes })
  }
  return new Map([...folders].sort((a, b) => b[1].bytes - a[1].bytes))
}

export function groupsOf({ asked, rest, button }: Visit, all: ReadonlySet<string>): Groups {
  const groups: Groups = { before: ['index.html'], beside: [], after: [], wrong: [] }
  const seen = new Set(groups.before)
  for (const { file, at } of [...asked].sort((a, b) => a.at - b.at)) {
    if (seen.has(file)) continue
    seen.add(file)
    if (at > button - SAME_MOMENT) groups.after.push(file)
    else if (!comesLater(file, all)) groups.before.push(file)
    else if (at < rest) groups.wrong.push(file)
    else groups.beside.push(file)
  }
  return groups
}

const mb = (bytes: number): string => (bytes / 1e6).toFixed(2).padStart(6)

async function visitOf(dist: string, query: string): Promise<Visit> {
  const server = await preview({
    logLevel: 'error',
    build: { outDir: dist },
    preview: { port: 4690, host: '127.0.0.1' },
  })
  const browser = await launch()
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 1 })
    watch(page)
    page.setDefaultTimeout(240000)
    let last = Date.now()
    page.on('request', () => (last = Date.now()))
    await page.addInitScript(() => {
      performance.setResourceTimingBufferSize(2000)
      const nothing = (): void => undefined
      Object.assign(WebGL2RenderingContext.prototype, {
        drawArrays: nothing,
        drawArraysInstanced: nothing,
        drawElements: nothing,
        drawElementsInstanced: nothing,
        texSubImage2D: nothing,
        texSubImage3D: nothing,
        generateMipmap: nothing,
        blitFramebuffer: nothing,
        clear: nothing,
      })
      const look = new MutationObserver(() => {
        if (document.body?.dataset.screen !== 'title') return
        look.disconnect()
        performance.mark('button')
      })
      look.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-screen'] })
    })
    await page.goto(`http://127.0.0.1:4690/${query}`, { waitUntil: 'commit' })
    await page.waitForFunction(() => performance.getEntriesByName('button').length > 0, undefined, { polling: 100 })
    last = Date.now()
    while (Date.now() - last < QUIET_MS) await page.waitForTimeout(250)
    return await page.evaluate(() => {
      const when = (name: string): number => performance.getEntriesByName(name).at(0)?.startTime ?? Infinity
      const asked = performance
        .getEntriesByType('resource')
        .filter((e) => e.name.startsWith(location.origin))
        .map((e) => ({ file: decodeURIComponent(new URL(e.name).pathname.slice(1)), at: e.startTime }))
      return { asked, rest: when('late'), button: when('button') }
    })
  } finally {
    await browser.close()
    await server.close()
  }
}

async function main(): Promise<void> {
  const [dist = 'dist', most = '12'] = process.argv.slice(2)
  const all = new Set(readdirSync(dist, { recursive: true, encoding: 'utf8' }))
  const { wrong, ...groups } = groupsOf(await visitOf(dist, '?mute'), all)
  const titles = {
    before: 'The button waits for',
    beside: 'Fetched while the first frame is made, the button does not wait',
    after: 'Fetched after the button works',
  }
  for (const [name, files] of Object.entries(groups)) {
    const sizes = new Map(files.map((file) => [file, sentSize(file, readFileSync(join(dist, file)))]))
    const bytes = [...sizes.values()].reduce((sum, n) => sum + n, 0)
    console.log(`== ${titles[name as keyof typeof titles]}: ${mb(bytes).trim()} MB in ${files.length} files`)
    for (const [folder, share] of byFolder(sizes))
      console.log(`  ${mb(share.bytes)} MB ${String(share.files).padStart(4)}  ${folder}`)
    const largest = [...sizes].sort((a, b) => b[1] - a[1]).slice(0, Number(most))
    if (largest.length) console.log(`  largest: ${largest.map(([file, n]) => `${file} ${mb(n).trim()}`).join(', ')}`)
  }
  if (!wrong.length) return
  console.error(`The start waits for files that tools/check-build.ts counts as later: ${wrong.join(', ')}`)
  process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
  process.exit()
}

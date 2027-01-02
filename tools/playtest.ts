import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import type { Frame } from 'playwright-core'
import { launch } from './launch.ts'

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}
const SANDBOX = 'allow-scripts allow-pointer-lock allow-orientation-lock'
const UNKNOWN_FLAG = "'allow-orientation-lock' is an invalid sandbox flag"
const PORT = 4319
const ORIGIN = `http://127.0.0.1:${PORT}`
const POLICY = `sandbox ${SANDBOX}; default-src 'self' ${ORIGIN} data: blob:; script-src 'self' ${ORIGIN} 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' ${ORIGIN} 'unsafe-inline'; connect-src 'self' ${ORIGIN} data: blob:`
const HOST = `<!doctype html><link rel="icon" href="data:,"><body style="margin:0;overflow:hidden"><iframe sandbox="${SANDBOX}" allow="fullscreen *; gamepad *; autoplay *" src="/b/test/" style="border:0;width:100vw;height:100vh;display:block"></iframe><script>window.scores=[];addEventListener('message',(e)=>scores.push(e.data))</script>`
const SHIM = `<script>window.OWA={score:(v)=>parent.postMessage(v,'*')}</script>`

const target = process.argv[2] ?? 'local'
const out = process.argv[3] ?? 'shots/play'
const [width, height] = (process.argv[4] ?? '1280x720').split('x').map(Number)
const patience = 400000
mkdirSync(out, { recursive: true })

async function serve(): Promise<Server> {
  const server = createServer((request, response) => {
    let path: string
    try {
      path = decodeURIComponent(new URL(request.url ?? '/', ORIGIN).pathname)
    } catch {
      response.statusCode = 400
      response.end()
      return
    }
    if (path === '/') {
      response.setHeader('content-type', 'text/html')
      response.end(HOST)
      return
    }
    const file = path.endsWith('/') ? `${path}index.html` : path
    const root = resolve('dist')
    const asset = resolve(root, file.slice(8))
    if (!file.startsWith('/b/test/') || !asset.startsWith(root + sep)) {
      response.statusCode = 404
      response.end()
      return
    }
    readFile(asset).then(
      (body) => {
        response.writeHead(200, {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          'content-security-policy': POLICY,
          'access-control-allow-origin': '*',
        })
        response.end(file.endsWith('.html') ? body.toString().replace('<head>', `<head>${SHIM}`) : body)
      },
      () => {
        response.statusCode = 404
        response.end()
      },
    )
  })
  await new Promise<void>((done) => server.listen(PORT, '127.0.0.1', done))
  return server
}

const local = target === 'local'
const server = local ? await serve() : null
const browser = await launch()
const problems: string[] = []
const began = Date.now()
const say = (line: string): void => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s ${line}`)

try {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.addInitScript(() => {
    try {
      localStorage.setItem('stillfall.settings', '{"sound":false}')
    } catch {
      return
    }
  })
  page.setDefaultTimeout(patience)
  const ours = (url: string): boolean => url.includes('/b/')
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return
    say(`[${m.type()}] ${m.text().slice(0, 600)}`)
    if (m.type() === 'error' && (local || ours(m.location().url)) && !m.text().includes(UNKNOWN_FLAG))
      problems.push(m.text())
  })
  page.on('pageerror', (e) => {
    say(`[pageerror] ${e.message}`)
    problems.push(e.message)
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && ours(r.url())) problems.push(`${r.status()} ${r.url()}`)
  })
  const shot = (name: string): Promise<Buffer> =>
    page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 85, timeout: patience })
  await page.goto(local ? ORIGIN : target)
  let found: Frame | undefined
  while (!found) {
    found = page.frames().find((f) => ours(f.url()))
    if (!found) await page.waitForTimeout(250)
    assert.ok(Date.now() - began < patience, 'the game frame never appeared')
  }
  const frame = found
  const until = (sel: string): Promise<unknown> => frame.waitForSelector(sel, { state: 'attached', timeout: patience })
  const data = (k: string): Promise<string> => frame.evaluate((key) => document.body.dataset[key] ?? '', k)
  const press = async (sel: string, key: string, name: string, want: string): Promise<void> => {
    await frame.focus(sel)
    await page.keyboard.press(key)
    assert.equal(await frame.getAttribute(sel, name), want, `${sel} after ${key}`)
  }
  await until('body[data-screen="title"], body[data-error]')
  assert.equal(await data('error'), '', (await frame.textContent('#status')) ?? '')
  say('loaded')
  await page.waitForTimeout(2600)
  await shot('1-title')
  const turn = (tab: string): Promise<void> => frame.click(`#tabs >> text="${tab}"`)
  const answer = async (sel: string, key: string, want: string): Promise<void> => {
    await frame.focus(`${sel} [aria-checked="true"]`)
    await page.keyboard.press(key)
    assert.equal(await frame.textContent(`${sel} [aria-checked="true"]`), want, `${sel} after ${key}`)
  }
  await frame.click('#title [data-settings]')
  await turn('Controls')
  await frame.click('[data-bind="aim1"]')
  await page.keyboard.press('KeyV')
  assert.equal(await frame.textContent('[data-bind="aim1"]'), 'V')
  await shot('1-controls')
  await frame.focus('#aimmode [aria-checked="true"]')
  await page.keyboard.press('ArrowRight')
  assert.match((await frame.getAttribute('#aimmode [aria-checked="true"]', 'aria-label')) ?? '', /^Toggle/)
  await page.keyboard.press('ArrowLeft')
  assert.match((await frame.getAttribute('#aimmode [aria-checked="true"]', 'aria-label')) ?? '', /^Mixed/)
  await answer('#wheel', 'ArrowLeft', 'Off')
  await answer('#wheel', 'ArrowRight', 'On')
  say('the control options answer the keyboard')
  await frame.click('#settings [data-done]')
  assert.match((await frame.textContent('#keys')) ?? '', /V/)
  await frame.click('#title .plain[data-notes]')
  assert.match((await frame.textContent('#notelist .ago')) ?? '', /ago$|^just now$/)
  await shot('1-notes')
  await page.keyboard.press('Escape')
  await frame.click('#solo')
  await until('body[data-screen="play"][data-at]')
  say('deployed')
  const start = await data('at')
  await page.keyboard.down('KeyW')
  await frame.waitForFunction((s) => document.body.dataset.at !== s, start)
  await page.waitForTimeout(800)
  await page.keyboard.up('KeyW')
  say(`walked ${start} -> ${await data('at')}`)
  await page.keyboard.press('KeyV')
  await until('body[data-aim="1"]')
  await shot('1-aim')
  await page.keyboard.press('KeyV')
  await until('body[data-aim="0"]')
  say('aimed with a rebound key')
  await page.keyboard.press('Digit2')
  await until('body[data-slot="1"]')
  await page.waitForTimeout(1500)
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.down()
  await frame
    .waitForFunction(() => Number(document.body.dataset.shots) > 2, null, { timeout: 60000 })
    .catch(async () => {
      await page.mouse.up()
      await page.mouse.down()
      await frame.waitForFunction(() => Number(document.body.dataset.shots) > 2, null, { timeout: 60000 })
    })
  await shot('2-fire')
  await page.mouse.up()
  say(`fired ${await data('shots')}`)
  for (const [key, slot, name] of [
    ['Digit4', '3', '2-saw'],
    ['Digit5', '4', '2-tools'],
  ]) {
    await page.keyboard.press(key)
    await until(`body[data-slot="${slot}"]`)
    const before = Number(await data('shots'))
    const since = Date.now()
    while (Number(await data('shots')) <= before) {
      assert.ok(Date.now() - since < 120000, `slot ${slot} never fired`)
      await page.mouse.down()
      await page.waitForTimeout(300)
      await page.mouse.up()
      await page.waitForTimeout(1500)
    }
    await shot(name)
    say(`used slot ${slot}`)
  }
  await page.keyboard.press('KeyQ')
  await until('body[data-slow="1"]')
  await page.waitForTimeout(1000)
  await shot('3-slow')
  say('time stopped')
  const heard = (): Promise<string | null> => frame.textContent('#sound [aria-checked="true"]')
  const sound = await heard()
  await page.keyboard.press('KeyM')
  assert.notEqual(await heard(), sound)
  await page.keyboard.press('KeyM')
  await page.keyboard.press('KeyP')
  await until('body[data-screen="pause"]')
  await page.waitForTimeout(700)
  await shot('4-pause')
  await frame.click('#pause [data-settings]')
  await turn('Graphics')
  await press('#scale', 'Home', 'aria-valuenow', '0.5')
  await press('#scale', 'End', 'aria-valuenow', '1')
  await shot('4-graphics')
  await turn('Game')
  await answer('#cine', 'ArrowLeft', 'Off')
  await answer('#cine', 'ArrowRight', 'On')
  await turn('Controls')
  await press('#sens', 'Home', 'aria-valuenow', '0.2')
  await press('#sens', 'ArrowRight', 'aria-valuenow', '0.25')
  await press('#sens', 'End', 'aria-valuenow', '3')
  const rail = await frame.locator('#sens .rail').boundingBox()
  assert.ok(rail)
  await page.mouse.move(rail.x + rail.width * 0.9, rail.y + rail.height / 2)
  await page.mouse.down()
  await page.mouse.move(rail.x - 30, rail.y + rail.height / 2, { steps: 4 })
  await page.mouse.up()
  assert.equal(await frame.getAttribute('#sens', 'aria-valuenow'), '0.2')
  say('sliders and switches answer the keyboard and the mouse')
  await frame.click('#bindreset')
  assert.equal(await frame.textContent('[data-bind="aim1"]'), 'Z')
  await frame.click('#settings [data-done]')
  await frame.click('#resume')
  await until('body[data-screen="play"]')
  await page.keyboard.press('KeyP')
  await until('body[data-screen="pause"]')
  await frame.click('#quit')
  await until('body[data-screen="title"]')
  say('pause, resume and quit work')
  const fps = await frame.evaluate(
    () =>
      new Promise<number>((done) => {
        let n = 0
        const t0 = performance.now()
        const f = (): void => {
          n++
          if (performance.now() - t0 < 3000) requestAnimationFrame(f)
          else done((n * 1000) / (performance.now() - t0))
        }
        requestAnimationFrame(f)
      }),
  )
  say(`${fps.toFixed(1)} fps`)
  assert.deepEqual(problems, [])
  say('playtest passed')
} finally {
  await browser.close()
  server?.close()
}

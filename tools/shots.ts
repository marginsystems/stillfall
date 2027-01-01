import { harness } from './harness.ts'

const [out = 'shots/game', which = 'open,snipe', times = '0.5,1.5,2.5,3.5,4.5', size = '1280x720'] =
  process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const kit = await harness(out, w, h)
try {
  const names = which === 'all' ? await kit.run<string[]>('return h.takes') : which.split(/,(?=[a-z])/)
  for (const item of names) {
    const bare = process.env.BARE === '1'
    const [name, own = times] = item.split('=')
    await kit.run(`h.take(${JSON.stringify(name)}); g.parts.hud.visible = ${!bare}`)
    let at = 0
    for (const t of own.split(/[,/]/).map(Number)) {
      if (t - at > 0.02) await kit.run(`h.advance(${t - at})`)
      at = t
      await kit.run(`h.settle(${Number(process.env.SETTLE ?? 4)})`)
      await kit.shot(`${name}-${t}`)
    }
    console.log(JSON.stringify(await kit.run('return h.report()')))
    if (process.env.COST) console.log(name, JSON.stringify(await kit.run('return h.cost(90)')))
  }
} finally {
  await kit.close()
}
if (kit.problems.length) process.exitCode = 1

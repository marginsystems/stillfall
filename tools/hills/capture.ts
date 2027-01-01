import { harness } from '../harness.ts'

const [out = 'shots/hills', size = '960x540', takes = 'open,close,lead,runner', views = 'n,e,s,w'] =
  process.argv.slice(2)
const [w, h] = size.split('x').map(Number)

const VIEWS: Record<string, number> = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 }

const kit = await harness(out, w, h)
const list = (s: string): string[] => s.split(',').filter((v) => v !== 'none')
try {
  for (const name of list(takes)) {
    await kit.run(`h.take(${JSON.stringify(name)}); g.parts.hud.visible = false; h.advance(0.5); h.settle(2)`)
    await kit.shot(`${name}-0.5`)
    console.log(
      JSON.stringify(
        await kit.run(
          `const c = g.show.frame.camera; const d = c.getWorldDirection(c.position.clone()); return { ...h.report(), cam: [...c.position.toArray(), ...d.toArray(), c.fov].map((v) => +v.toFixed(2)) }`,
        ),
      ),
    )
  }
  if (list(views).length) await kit.run(`h.take('open'); g.parts.hud.visible = false`)
  for (const item of list(views)) {
    const [name, wait = '0.1'] = item.split('@')
    const [deg, fov = '60', lift = '50'] = (name in VIEWS ? String(VIEWS[name]) : name).split(':')
    const a = (Number(deg) * Math.PI) / 180
    const pos = [0, 14, 0]
    const at = [Math.sin(a) * 500, Number(lift), -Math.cos(a) * 500]
    await kit.run(`g.view.free = ${JSON.stringify({ pos, at, fov: Number(fov) })}; h.advance(${wait}); h.settle(2)`)
    await kit.shot(`view-${item.replace(/[:@]/g, '_')}`)
  }
  console.log(JSON.stringify(await kit.run('return h.report()')))
} finally {
  await kit.close()
}
if (kit.problems.length) process.exitCode = 1

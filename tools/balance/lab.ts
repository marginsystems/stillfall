import { readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'
import { plan } from './plan.ts'
import type { Job } from './plan.ts'
import { merge } from './sums.ts'
import type { Report } from './sums.ts'
import { compare, show } from './table.ts'

const { values } = parseArgs({
  options: {
    range: { type: 'string', default: '600' },
    duel: { type: 'string', default: '900' },
    rounds: { type: 'string', default: '120' },
    seed: { type: 'string', default: '1' },
    workers: { type: 'string', default: String(Math.max(1, availableParallelism() - 1)) },
    out: { type: 'string' },
    against: { type: 'string' },
  },
})

function whole(name: 'range' | 'duel' | 'rounds' | 'seed' | 'workers'): number {
  const n = Number(values[name])
  if (!Number.isInteger(n) || n < 1) throw Error(`--${name} takes a whole number from 1, not ${values[name]}`)
  return n
}

const workers = whole('workers')
const total: Report = {}
const jobs = plan({
  range: whole('range'),
  duel: whole('duel'),
  round: whole('rounds'),
  seed: whole('seed'),
}).reverse()
const began = performance.now()

const serve = (): Promise<void> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url))
    const next = (): void => {
      const job: Job | undefined = jobs.pop()
      if (job) worker.postMessage(job)
      else void worker.terminate().then(() => resolve())
    }
    worker.on('message', (part: Report) => {
      merge(total, part)
      next()
    })
    worker.on('error', reject)
    next()
  })

await Promise.all(Array.from({ length: workers }, serve))
console.log(show(total))
if (values.out) writeFileSync(values.out, JSON.stringify(total))
if (values.against) {
  console.log('\n## Against the other build\n')
  console.log(compare(JSON.parse(readFileSync(values.against, 'utf8')) as Report, total))
}
console.log(`\n${((performance.now() - began) / 1000).toFixed(0)} s`)

import { feedJunk } from './net-junk.ts'

const times = Number(process.argv[2] ?? 100_000)
const seed = Number(process.argv[3] ?? 1)
const { faults, orders, pictures, texts, slowest } = feedJunk(times, seed)

console.log(
  `seed ${seed}: ${times} orders, pictures and texts each. ${orders} orders and ${pictures} pictures were still valid, ` +
    `${texts} texts read, slowest ${slowest.toFixed(1)} ms, ${Math.round(process.memoryUsage().heapUsed / 1e6)} MB in use`,
)
for (const what of faults) console.log(`FAULT ${what.slice(0, 400)}`)
if (faults.length) process.exitCode = 1
else console.log('nothing wrong')

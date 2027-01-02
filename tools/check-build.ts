import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync, gzipSync } from 'node:zlib'

interface Budget {
  megabytes: number
  start: number
}

const MEGABYTE = 1024 * 1024
const SENT_MEGABYTE = 1e6
const ZIPPED = /\.(glb|bin|js|css|html|json|txt|svg)$/
const LATER: readonly RegExp[] = [
  /^(full|audio|cast|armory|arms\/cast)\//,
  /^arms\/(carbine|repeater|pistol|optics)\.glb$/,
  /^gadgets\/(?!knife)[^/]+\.glb$/,
  /^soldiers\/warden/,
  /^ui\/still\./,
  /^assets\/armory-/,
]
const ARCADE_LIMIT = 200

export function packedSize(content: Uint8Array): number {
  return Math.min(content.length, deflateRawSync(content, { level: 6 }).length)
}

export const sentSize = (file: string, content: Uint8Array): number =>
  ZIPPED.test(file) ? gzipSync(content, { level: 6 }).length : content.length

const standIns = (file: string): string[] => [
  file.replace(/[^/]+$/, 'half/$&'),
  file.replace(/(half\/[^/]+)\.jpg$/, '$1.avif'),
]

export const comesLater = (file: string, all: { has(file: string): boolean }): boolean =>
  standIns(file).some((other) => other !== file && all.has(other)) || LATER.some((pattern) => pattern.test(file))

export function startProblems(sizes: ReadonlyMap<string, number>, megabytes: number): string[] {
  const start = [...sizes].filter(([file]) => !comesLater(file, sizes)).sort((a, b) => b[1] - a[1])
  const total = start.reduce((sum, [, size]) => sum + size, 0)
  if (total <= megabytes * SENT_MEGABYTE) return []
  return [
    `A first visitor waits for ${(total / SENT_MEGABYTE).toFixed(2)} MB before the Deploy button works. The limit is ${megabytes} MB.`,
    'Fetch a new file later, or make it smaller without a visible loss. The largest files, as they are sent:',
    ...start.slice(0, 8).map(([file, size]) => `  ${(size / SENT_MEGABYTE).toFixed(2)} MB  ${file}`),
  ]
}

export function buildProblems(sizes: ReadonlyMap<string, number>, megabytes: number): string[] {
  const total = [...sizes.values()].reduce((sum, size) => sum + size, 0)
  if (!sizes.size) return ['There is no build. Run npm run build first.']
  if (total <= megabytes * MEGABYTE) return []
  const largest = [...sizes].sort((a, b) => b[1] - a[1]).slice(0, 5)
  return [
    `The packed build has ${(total / MEGABYTE).toFixed(2)} MB, which must not exceed ${megabytes} MB.`,
    `Open Web Arcade refuses a package over ${ARCADE_LIMIT} MB. The largest files, packed:`,
    ...largest.map(([file, size]) => `  ${(size / MEGABYTE).toFixed(2)} MB  ${file}`),
  ]
}

function isBudget(value: unknown): value is Budget {
  if (typeof value !== 'object' || value === null || !('megabytes' in value && 'start' in value)) return false
  return typeof value.megabytes === 'number' && typeof value.start === 'number'
}

function readBudget(path: string): Budget {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (isBudget(value)) return value
  throw Error(`${path} must say how many megabytes the build may have, and its start`)
}

type Measure = (file: string, content: Uint8Array) => number

function readSizes(folder: string, measure: Measure): Map<string, number> {
  if (!existsSync(folder)) return new Map()
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  return new Map(
    files
      .filter((file) => statSync(join(folder, file)).isFile())
      .map((file) => [file, measure(file, readFileSync(join(folder, file)))] as const),
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, '..')
  const dist = join(root, 'dist')
  const budget = readBudget(join(root, 'tools/build-budget.json'))
  const problems = [
    ...buildProblems(
      readSizes(dist, (_, content) => packedSize(content)),
      budget.megabytes,
    ),
    ...startProblems(readSizes(dist, sentSize), budget.start),
  ]
  for (const problem of problems) console.error(problem)
  if (problems.length) process.exitCode = 1
}

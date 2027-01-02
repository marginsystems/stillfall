import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'

const MEGABYTE = 1024 * 1024
const ARCADE_LIMIT = 150

export function packedSize(content: Uint8Array): number {
  return Math.min(content.length, deflateRawSync(content, { level: 6 }).length)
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

function readBudget(path: string): number {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (typeof value === 'object' && value !== null && 'megabytes' in value && typeof value.megabytes === 'number')
    return value.megabytes
  throw Error(`${path} must say how many megabytes the build may have`)
}

function readSizes(folder: string): Map<string, number> {
  if (!existsSync(folder)) return new Map()
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  return new Map(
    files
      .filter((file) => statSync(join(folder, file)).isFile())
      .map((file) => [file, packedSize(readFileSync(join(folder, file)))] as const),
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, '..')
  const problems = buildProblems(readSizes(join(root, 'dist')), readBudget(join(root, 'tools/build-budget.json')))
  for (const problem of problems) console.error(problem)
  if (problems.length) process.exitCode = 1
}

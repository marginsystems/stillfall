import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

export function ffmpeg(): string {
  if (process.env.FFMPEG) return process.env.FFMPEG
  if (spawnSync('ffmpeg', ['-version']).status === 0) return 'ffmpeg'
  const mod: unknown = createRequire(`${process.cwd()}/`)('@ffmpeg-installer/ffmpeg')
  if (typeof mod === 'object' && mod && 'path' in mod && typeof mod.path === 'string') return mod.path
  throw Error('No ffmpeg')
}

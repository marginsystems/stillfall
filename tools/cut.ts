import { spawnSync } from 'node:child_process'
import { ffmpeg } from './ffmpeg.ts'

const [out = 'shots/stillfall.mp4', list = '', dir = 'shots/film', music = '', level = '0.5'] = process.argv.slice(2)

const parts = list.split(',').map((item) => {
  const [name, from = '0', to = '5'] = item.split(':')
  return { name, from: Number(from), len: Number(to) - Number(from) }
})
const args: string[] = ['-y', '-loglevel', 'error']
const chain: string[] = []
parts.forEach((p, i) => {
  args.push('-ss', String(p.from), '-t', String(p.len), '-i', `${dir}/${p.name}.mp4`)
  args.push('-ss', String(p.from), '-t', String(p.len), '-i', `${dir}/${p.name}.wav`)
  chain.push(`[${i * 2}:v]setpts=PTS-STARTPTS,fps=60,format=yuv420p[v${i}]`)
  chain.push(
    `[${i * 2 + 1}:a]asetpts=PTS-STARTPTS,aresample=48000,apad,atrim=0:${p.len},afade=t=in:d=0.04,afade=t=out:st=${(p.len - 0.06).toFixed(2)}:d=0.06[a${i}]`,
  )
})
const total = parts.reduce((s, p) => s + p.len, 0)
chain.push(`${parts.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${parts.length}:v=1:a=1[v][a]`)
chain.push(`[v]fade=t=out:st=${(total - 0.5).toFixed(2)}:d=0.5[vo]`)
let mixIn = '[a]'
if (music) {
  args.push('-i', music)
  chain.push(`[a]loudnorm=I=-16:TP=-2:LRA=11,aresample=48000,asplit[g][key]`)
  chain.push(`[${parts.length * 2}:a]aresample=48000,loudnorm=I=-16:TP=-2,aresample=48000,volume=${Number(level)}[m]`)
  chain.push(`[m][key]sidechaincompress=threshold=0.12:ratio=4:attack=10:release=300[duck]`)
  chain.push(`[g][duck]amix=inputs=2:duration=first:normalize=0[mixed]`)
  mixIn = '[mixed]'
}
chain.push(`${mixIn}loudnorm=I=-15:TP=-1.5:LRA=11,afade=t=out:st=${(total - 0.8).toFixed(2)}:d=0.8,aresample=48000[ao]`)
args.push('-filter_complex', chain.join(';'), '-map', '[vo]', '-map', '[ao]')
args.push(
  '-c:v',
  'libx264',
  '-preset',
  'medium',
  '-crf',
  '18',
  '-maxrate',
  '16M',
  '-bufsize',
  '32M',
  '-pix_fmt',
  'yuv420p',
)
args.push('-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709')
args.push('-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out)
const r = spawnSync(ffmpeg(), args, { stdio: 'inherit' })
if (r.status !== 0) process.exit(1)
console.log(`wrote ${out}, ${total.toFixed(1)} s`)

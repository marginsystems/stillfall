import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ffmpeg } from './ffmpeg.ts'
import { harness } from './harness.ts'

const [list = 'open', size = '1920x1080', rate = '60', out = 'shots/film'] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const fps = Number(rate)

function trim(wav: Buffer, seconds: number): Buffer {
  const block = wav.readUInt16LE(32)
  const skip = Math.min(wav.length - 44, Math.round(seconds * wav.readUInt32LE(24)) * block)
  const out = Buffer.concat([wav.subarray(0, 44), wav.subarray(44 + skip)])
  out.writeUInt32LE(out.length - 8, 4)
  out.writeUInt32LE(out.length - 44, 40)
  return out
}

const FF = ffmpeg()
mkdirSync(out, { recursive: true })

const kit = await harness(out, w, h)
try {
  for (const item of list.split(',')) {
    const [name, from = '0', to = '', flag = ''] = item.split(':')
    const full = await kit.run<number>(`return h.take(${JSON.stringify(name)})`)
    const start = Math.max(0.02, Number(from))
    const seconds = (to ? Number(to) : full) - start
    await kit.run(`h.record(); h.advance(${start}); h.settle(8)`)
    const video = `${out}/${name}.mp4`
    const enc = spawn(
      FF,
      [
        '-y',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-framerate',
        rate,
        '-c:v',
        'mjpeg',
        '-i',
        '-',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        video,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    )
    const done = once(enc, 'close')
    const frames = Math.round(seconds * fps)
    const t0 = Date.now()
    for (let i = 0; i < frames; i++) {
      if (flag === 'card') await kit.run(`h.card(${Math.max(0, (i / fps - (seconds - 2.4)) / 0.6)})`)
      const img = await kit.grab(fps)
      if (i % Math.round(fps) === Math.round(fps / 2)) writeFileSync(`${out}/${name}-${Math.floor(i / fps)}.jpg`, img)
      if (!enc.stdin.write(img)) await once(enc.stdin, 'drain')
      if (i % 120 === 0) console.log(name, i, '/', frames, `${((Date.now() - t0) / 1000).toFixed(0)}s`)
    }
    enc.stdin.end()
    await done
    const audio = await kit.run<string>('return h.audio()')
    writeFileSync(`${out}/${name}.wav`, trim(Buffer.from(audio, 'base64'), start))
    console.log('wrote', video)
  }
} finally {
  await kit.close()
}

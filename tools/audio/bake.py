import json, os, subprocess
from multiprocessing import Pool
import numpy as np
import dsp
from dsp import *
import air, clock, feel, gadgets, guns, gen, hype, knife, match, skid, still, voice, hits as world
from gen import or_else, count

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.environ.get('AUDIO_OUT', os.path.join(ROOT, 'public/audio'))
ONLY = os.environ.get('AUDIO_ONLY')
SYNC, GAP, WRAP = 0.25, 0.12, 0.25
BANKS = {'guns': (1, '128k'), 'rifle': (1, '128k'), 'world': (1, '112k'), 'wide': (2, '128k'), 'air': (2, '112k'), 'hype': (2, '128k'), 'clock': (2, '112k'), 'kit': (1, '112k'), 'voice': (1, '96k'), 'knife': (1, '112k'), 'skid': (1, '80k')}
JOBS, NAMES = [], set()


def job(bank, name, count, fn, *args, looped=False, crest=20):
    NAMES.add(name)
    if ONLY and bank not in ONLY.split(','):
        return
    JOBS.append((bank, name, count, fn, args, looped, crest))


for w in guns.GUNS:
    own = 'rifle' if w == 'repeater' else 'guns'
    job(own, f'shot.{w}', 5, gen.shot, w, crest=13)
    job(own, f'far.{w}', 3, guns.far, w, crest=15)
    if w == 'repeater':
        job(own, f'tail.{w}', 2, guns.short_tail, w)
    else:
        job('wide', f'tail.{w}', 3 if w != 'sniper' else 2, gen.tail, w)
    job(own, f'draw.{w}', 2, guns.draw, w)
    for p in guns.MECH[w]['parts']:
        if p == 'ready':
            continue
        job(own, f'{p}.{w}', 2, guns.mech, w, p, crest=19)
job('wide', 'tail.room', 3, guns.room_tail)
job('guns', 'cloth', 4, lambda r, i: seal(guns.cloth(r, i), 0.01, 0.1))
job('guns', 'casing', 6, guns.casing, crest=22)
for s in world.SURFACES:
    job('world', f'impact.{s}', 4, world.impact, s, crest=18)
    job('world', f'step.{s}', 4, world.step, s, crest=20)
job('world', 'wet', 3, world.wet)
job('world', 'whiz', count('whiz', 5, 5), or_else('whiz', gen.whiz, world.whiz), crest=16)
job('world', 'shatter', count('glass', 3, 3), or_else('glass', gen.shatter, world.shatter), crest=16)
job('world', 'explode', count('explode', 3, 3), or_else('explode', gen.explode, world.explode), crest=12)
job('world', 'land', 3, world.land)
job('skid', 'skid.dry', 3, skid.dry, crest=15)
job('skid', 'skid.wet', 3, skid.wet, crest=15)
job('world', 'fall', 3, world.fall)
job('world', 'clash', count('clash', 3, 3), or_else('clash', gen.clash, world.clash), crest=16)
job('clock', 'marker', 4, clock.marker, crest=15)
job('clock', 'head', 3, clock.head, crest=18)
job('wide', 'pierce', 3, gen.pierce, crest=13)
job('world', 'hurt', 4, feel.hurt, crest=15)
job('world', 'heart', 1, or_else('heart', gen.heart, feel.heart), crest=16)
job('world', 'down', 1, feel.down, crest=15)
job('clock', 'boss', 1, match.warden, crest=14)
job('world', 'ui.click', 1, gen.ui_job('click'), crest=22)
for u, k in (('start', 1), ('win', 1), ('lose', 1), ('streak', 1), ('flap', 3)):
    job('clock', f'ui.{u}', k, getattr(match, u))
job('wide', 'cinema.on', 1, or_else(('cine_launch', 'fly_b', 'cine_fly'), gen.cinema_on, feel.cinema_on))
job('wide', 'cinema.off', count('cine_off', 2, 1), or_else('cine_off', gen.cinema_off, feel.cinema_off))
job('wide', 'thunder', 3, or_else('thunder', gen.thunder, air.thunder), crest=16)
job('air', 'cinema.hold', 1, or_else('cine_hold', gen.cinema_hold, feel.cinema_hold), looped=True)
job('air', 'rain', 1, or_else('rain', gen.rain, feel.rain), looped=True)
job('air', 'roof', 1, or_else('roof', gen.roof, air.roof), looped=True)
job('air', 'hum', 1, or_else(('hum_b', 'hum'), gen.hum, air.hum), looped=True)
job('air', 'storm', 1, gen.storm, looped=True)
for nm in ('wind', 'room', 'music'):
    job('air', nm, 1, getattr(air, nm), looped=True)
job('clock', 'kill', 4, clock.strike, crest=13)
for nm, k, c in (('works', 4, 18), ('small', 3, 16), ('drum', 2, 13), ('brass', 2, 13), ('tower', 2, 15), ('midnight', 1, 14), ('wild', 2, 15), ('crystal', 3, 16),
                 ('blade', 2, 15), ('iron', 2, 15), ('fuse', 2, 18), ('cracked', 1, 14), ('frozen', 2, 15)):
    job('clock', f'kill.{nm}', k, getattr(clock, nm), crest=c)
job('clock', 'kill.bell', 3, clock.chime, crest=16)
for nm, k, c in (('on', 1, 15), ('off', 1, 15), ('tick', 2, 20)):
    job('clock', f'slow.{nm}', k, getattr(still, nm if nm != 'tick' else 'beat'), crest=c)
job('clock', 'slow.drone', 1, still.hold, looped=True)
for nm in ('pulse', 'groove', 'blaze'):
    job('hype', f'hype.{nm}', 1, getattr(hype, nm), looped=True)
for nm, k, c in (('fire', 3, 14), ('draw', 2, 18), ('reload', 2, 18), ('rip', 3, 14), ('grind', 2, 15), ('ricochet', 3, 15)):
    job('kit', f'saw.{nm}', k, getattr(gadgets, f'saw_{nm}'), crest=c)
for nm, k, c in (('draw', 2, 18), ('reload', 2, 18)):
    job('kit', f'tools.{nm}', k, getattr(gadgets, f'tool_{nm}'), crest=c)
for v in range(len(gadgets.TOOLS)):
    job('kit', f'throw.{v}', 1, gadgets.tool_throw, v, crest=16)
    job('kit', f'clank.{v}', 2, gadgets.tool_clank, v, crest=16)
    job('kit', f'bonk.{v}', 2, gadgets.tool_bonk, v, crest=14)
for nm, k, c in (('draw', 3, 18), ('swing', 4, 16), ('cut', 4, 15), ('stab', 3, 14), ('metal', 3, 17), ('stone', 3, 17), ('wood', 3, 16)):
    job('knife', f'knife.{nm}', k, getattr(knife, nm), crest=c)
for nm, k in voice.lines():
    job('voice', f'vo.{nm}', k, voice.speak, nm, crest=16)


def tame(x, crest):
    for _ in range(4):
        x = norm(x)
        over = -loudest(x) - crest
        if over < 0.5:
            break
        g = db(min(over, 6))
        y = x * g
        a = np.abs(y)
        knee = 0.6
        x = np.where(a < knee, y, np.sign(y) * (knee + 0.4 * np.tanh((a - knee) / 0.4)))
    return x


def run(j):
    bank, name, count, fn, args, looped, crest = JOBS[j]
    dsp.USED.clear()
    out = []
    for i in range(count):
        res = fn(Rng(f'{name}/{i}'), *args, i)
        x, mark = res if isinstance(res, tuple) else (res, 0.0)
        if not np.all(np.isfinite(x)) or peak(x) < 1e-6:
            raise ValueError(f'{name} {i} is broken')
        if (x.ndim == 2) != (BANKS[bank][0] == 2):
            raise ValueError(f'{name} has the wrong channel count')
        x = norm(x if looped else tame(x, crest), 0.8)
        out.append((x.astype(np.float32), average(x) if looped else loudest(x), mark))
    return j, out, sorted(dsp.USED)


def main():
    os.makedirs(OUT, exist_ok=True)
    with Pool(os.cpu_count()) as pool:
        done = sorted(pool.map(run, range(len(JOBS)), chunksize=1))
    files, table, used = [], {}, set()
    listing = os.path.join(OUT if 'AUDIO_OUT' in os.environ else os.path.dirname(__file__), 'used.txt')
    if ONLY and os.path.exists(os.path.join(OUT, 'bank.json')):
        old = json.load(open(os.path.join(OUT, 'bank.json')))
        files = old['files']
        table = {k: v for k, v in old['sounds'].items() if (k in NAMES or k.startswith('vo.')) and files[v[0][0]][:-4] not in ONLY.split(',')}
        used = {u for u in open(listing).read().split() if not (ONLY == 'voice' and u.startswith('gen/vo_'))}
    for bank, (ch, rate) in BANKS.items():
        if not any(JOBS[j][0] == bank for j, _, _ in done):
            continue
        b = files.index(f'{bank}.mp3') if f'{bank}.mp3' in files else len(files)
        shape = lambda m: np.zeros((m, ch) if ch == 2 else m)
        mark = np.sin(2 * np.pi * 1000 * t_(0.02)) * np.hanning(n(0.02)) * 0.9
        head = shape(n(SYNC + 0.25))
        head[n(SYNC):n(SYNC) + len(mark)] = mark[:, None] if ch == 2 else mark
        parts, at = [head], len(head)
        for j, out, u in done:
            if JOBS[j][0] != bank:
                continue
            used.update(u)
            _, name, _, _, _, looped, _ = JOBS[j]
            table[name] = []
            for x, loud, m in out:
                if looped:
                    w = n(WRAP)
                    parts += [x[-w:], x, x[:w]]
                    table[name].append([b, round((at + w) / RATE, 5), round(len(x) / RATE, 5), round(loud, 2), 0])
                    at += len(x) + 2 * w
                else:
                    parts.append(x)
                    table[name].append([b, round(at / RATE, 5), round(len(x) / RATE, 5), round(loud, 2), round(m, 4)])
                    at += len(x)
                parts.append(shape(n(GAP)))
                at += n(GAP)
            print(f'{name:18} {len(out)} x {np.mean([len(o[0]) for o in out]) / RATE:5.2f}s  loud {np.mean([o[1] for o in out]):6.1f}')
        data = np.concatenate(parts).astype(np.float32)
        file = f'{bank}.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', str(ch), '-i', '-',
                        '-c:a', 'libmp3lame', '-b:a', rate, '-write_xing', '1', os.path.join(OUT, file)], input=data.tobytes(), check=True)
        if file not in files:
            files.append(file)
        print(f'{file}: {at / RATE:.1f}s {os.path.getsize(os.path.join(OUT, file)) / 1e6:.2f} MB', flush=True)
    with open(os.path.join(OUT, 'bank.json'), 'w') as f:
        json.dump({'sync': SYNC, 'files': files, 'sounds': table}, f, separators=(',', ':'))
    with open(listing, 'w') as f:
        f.write('\n'.join(sorted(used)) + '\n')


if __name__ == '__main__':
    main()

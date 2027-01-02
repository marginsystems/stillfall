import json, os, sys, time, urllib.error, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../..'))
OUT = os.path.expanduser(os.environ.get('GEN_DIR', os.path.join(ROOT, 'gen')))
BUDGET = 450
SPEECH_BUDGET = 6000
API = 'https://api.elevenlabs.io/v1/'


def keys():
    if os.environ.get('ELEVENLABS_API_KEY'):
        yield os.environ['ELEVENLABS_API_KEY']


def post(route, body, key, timeout=240):
    req = urllib.request.Request(API + route, json.dumps(body).encode(), {'xi-api-key': key, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def fetch(route, body):
    err = 'no key found'
    for key in keys():
        fmt = 'mp3_44100_192'
        for attempt in range(4):
            try:
                return post(f'{route}?output_format={fmt}', body, key), None
            except urllib.error.HTTPError as e:
                msg = e.read().decode('utf8', 'ignore')[:300]
                err = f'{e.code} {msg}'
                if fmt.endswith('192') and ('output_format' in msg or 'tier' in msg) and e.code != 401:
                    fmt = 'mp3_44100_128'
                    continue
                if e.code in (409, 429) or e.code >= 500:
                    time.sleep(3 + attempt * 4)
                    continue
                break
            except Exception as e:
                return None, type(e).__name__
        if not err.startswith('401'):
            break
    return None, err


def save(path, data):
    with open(path + '.part', 'wb') as f:
        f.write(data)
    os.replace(path + '.part', path)


def effect(p):
    body = dict(text=p['text'], duration_seconds=p['seconds'], prompt_influence=p['influence'], model_id='eleven_text_to_sound_v2')
    if p['loop']:
        body['loop'] = True
    return 'sound-generation', body


def lines():
    path = os.environ.get('VOICE_LINES', f'{HERE}/lines.json')
    return json.load(open(path)) if os.path.exists(path) else dict(lines={})


def speeches():
    book = lines()
    out = {}
    styles = list(book.get('styles', {}).values())
    for name, line in book['lines'].items():
        for i, text in enumerate(line['takes'], 1):
            key = f'vo_{name}_{i}'
            style = book['styles'].get(line.get('style', {}).get(str(i)), styles[(i - 1) % 2])
            body = dict(text=style.get('lead', '') + text, model_id=style['model'], voice_settings=style['settings'], seed=zlib.crc32(key.encode()))
            out[key] = (f'text-to-speech/{book["voice"]}', body)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    log_path = f'{OUT}/prompts.json'
    log = json.load(open(log_path)) if os.path.exists(log_path) else {}
    prompts = json.load(open(f'{HERE}/prompts.json'))
    jobs = {k: effect(p) for k, p in prompts.items()}
    jobs.update(speeches())
    spent = sum(v.get('duration_seconds', 0) for v in log.values())
    said = sum(len(v.get('text', '')) for v in log.values() if v.get('route', '').startswith('text-to-speech'))
    todo = [k for k in (sys.argv[1:] or jobs) if not os.path.exists(f'{OUT}/{k}.mp3')]
    want = sum(jobs[k][1].get('duration_seconds', 0) for k in todo)
    words = sum(len(jobs[k][1]['text']) for k in todo if jobs[k][0].startswith('text-to-speech'))
    if want and spent + want > BUDGET:
        sys.exit(f'over budget: {spent} + {want}')
    if words and said + words > SPEECH_BUDGET:
        sys.exit(f'over speech budget: {said} + {words}')

    def one(k):
        route, body = jobs[k]
        data, err = fetch(route, body)
        if not err:
            save(f'{OUT}/{k}.mp3', data)
        return k, (dict(body, route=route) if route.startswith('text-to-speech') else body), err

    with ThreadPoolExecutor(3) as ex:
        for k, body, err in ex.map(one, todo):
            print(k, err or 'ok', flush=True)
            if not err:
                log[k] = body
                if 'duration_seconds' in body:
                    spent += body['duration_seconds']
                else:
                    said += len(body['text'])
                save(log_path, json.dumps(log, indent=1).encode())
    print(f'generated {spent:.1f} s of sound effects and {said} characters of speech in total')


if __name__ == '__main__':
    main()

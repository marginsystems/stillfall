import json, os, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../..'))
OUT = os.path.expanduser(os.environ.get('GEN_OUT') or os.environ.get('GEN_DIR') or os.path.join(ROOT, 'gen'))
BUDGET = 250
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
                if e.code == 429 or e.code >= 500:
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


def main():
    os.makedirs(OUT, exist_ok=True)
    log_path = f'{OUT}/prompts.json'
    log = json.load(open(log_path)) if os.path.exists(log_path) else {}
    prompts = json.load(open(f'{HERE}/prompts.json'))
    spent = sum(v.get('duration_seconds', 0) for v in log.values())
    todo = [k for k in (sys.argv[1:] or prompts) if not os.path.exists(f'{OUT}/{k}.mp3')]
    want = sum(prompts[k]['seconds'] for k in todo)
    if spent + want > BUDGET:
        sys.exit(f'over budget: {spent} + {want}')

    def one(k):
        p = prompts[k]
        body = dict(text=p['text'], duration_seconds=p['seconds'], prompt_influence=p['influence'], model_id='eleven_text_to_sound_v2')
        if p['loop']:
            body['loop'] = True
        data, err = fetch('sound-generation', body)
        if not err:
            save(f'{OUT}/{k}.mp3', data)
        return k, body, err

    with ThreadPoolExecutor(3) as ex:
        for k, body, err in ex.map(one, todo):
            print(k, err or 'ok', flush=True)
            if not err:
                log[k] = body
                spent += body['duration_seconds']
                save(log_path, json.dumps(log, indent=1).encode())
    print(f'generated {spent:.1f} s of sound effects in total')


if __name__ == '__main__':
    main()

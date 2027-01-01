import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(__file__))
from kit import fetch

CACHE = os.environ.get('ARMS_CACHE', '/tmp/arms-cache')
CARBINE = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-065/4e9ee694cce444848572446bbafa0e4a.glb'
PISTOL = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-155/cabde59f5cf24effaf80536e35d04e95.glb'
DROWNED = 'https://raw.githubusercontent.com/marginsystems/drowned-shift/4463f564735ec50eb9d4a357cc4258814a437878/public/weapons/'


def listing(asset):
    return json.load(open(fetch(f'https://api.polyhaven.com/files/{asset}', f'{CACHE}/{asset}.json')))


def polyhaven(asset, size):
    to = f'{CACHE}/{asset}-{size}'
    g = listing(asset)['gltf'][size]['gltf']
    jobs = [(g['url'], f'{to}/scene.gltf')] + [(v['url'], f'{to}/{k}') for k, v in g['include'].items()]
    list(ThreadPoolExecutor(6).map(lambda j: fetch(*j), jobs))
    return f'{to}/scene.gltf'


def channel(asset, name, size):
    url = listing(asset)[name][size]['jpg']['url']
    return fetch(url, f'{CACHE}/{os.path.basename(url)}')


def carbine():
    return fetch(CARBINE, f'{CACHE}/carbine.glb')


def pistol():
    return fetch(PISTOL, f'{CACHE}/pistol.glb')


def drowned(name):
    return fetch(DROWNED + name, f'{CACHE}/drowned-{name}')

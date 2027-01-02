"""Add the Kimodo falls of the third round to a built motion set. Missing takes are skipped.

usage: python falls.py <in.bin> <kimodo folder> <out.bin>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clips import report
from motion import mirrored, pack, unpack
from takes import Takes, fall, judge

# clip, take, cut; a clip that starts with "=" replaces the one of that name
ADD = (
    ('die_blast_back', 'blast-fwd-s3', {}),
    ('die_blast_left', 'blast-side-s2', {}),
    ('die_blast_right', 'blast-side-s2', {'mirror': True}),
    ('die_gut', 'gut-fold-s3', {}),
    ('die_stab', 'stab-slump-s1', {}),
    ('die_leg_left', 'leg-give-s3', {}),
    ('die_leg_right', 'leg-give-s3', {'mirror': True}),
    ('die_crouch_back', 'chest-sit-s1', {'mode': 'crouch'}),
    ('=die_front@3', 'tool-back-s2', {}),
)
DROP = ()


def main(source, folder, out):
    clips, head = unpack(source)
    takes = Takes(folder)
    for name in DROP:
        clips.pop(name, None)

    def add(name, c):
        i = 2
        while f'{name}@{i}' in clips:
            i += 1
        clips[name if name not in clips else f'{name}@{i}'] = c

    for name, take, kw in ADD:
        if not (takes.dir / f'{take}.npz').exists():
            print('missing', take)
            continue
        kw = dict(kw)
        flipped = kw.pop('mirror', False)
        c = fall(takes.get(take, False), **kw)
        if c is None:
            print('unusable', take)
            continue
        if flipped:
            o = mirrored(c)
            o.info.update(fall=-c.info['fall'], src=c.info['src'] + ' mirrored')
            c = o
        print(name, take, c.info['fall'], c.info['land'], judge(c))
        if name.startswith('='):
            clips[name[1:]] = c
        else:
            add(name, c)
    for c in clips.values():
        c.info.pop('cost', None)
    used = takes.credit(clips)
    src = ' '.join(c.info.get('src', '') for c in clips.values())
    meta = {'set': head['set'], 'kimodo': {**{k: v for k, v in head.get('kimodo', {}).items() if k in src}, **used}}
    pack(out, report(clips), meta)


if __name__ == '__main__':
    main(*sys.argv[1:4])

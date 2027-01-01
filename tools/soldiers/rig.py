"""The one skeleton every soldier body and every clip shares.

Character space: metres, y up, the body faces +z, its left is +x.
Every bone rests with identity rotation in a T-pose: arms along x, palms down,
thumbs forward, legs straight down, feet pointing forward.
"""

FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']

BODY = [
    ('Hips', None),
    ('Spine', 'Hips'),
    ('Spine1', 'Spine'),
    ('Spine2', 'Spine1'),
    ('Neck', 'Spine2'),
    ('Head', 'Neck'),
]
for s in ('Left', 'Right'):
    BODY += [
        (s + 'Shoulder', 'Spine2'),
        (s + 'Arm', s + 'Shoulder'),
        (s + 'ForeArm', s + 'Arm'),
        (s + 'Hand', s + 'ForeArm'),
    ]
for s in ('Left', 'Right'):
    BODY += [
        (s + 'UpLeg', 'Hips'),
        (s + 'Leg', s + 'UpLeg'),
        (s + 'Foot', s + 'Leg'),
        (s + 'ToeBase', s + 'Foot'),
    ]

HANDS = []
for s in ('Left', 'Right'):
    for f in FINGERS:
        for k in (1, 2, 3):
            HANDS.append((f'{s}Hand{f}{k}', s + 'Hand' if k == 1 else f'{s}Hand{f}{k - 1}'))

BONES = [b for b, _ in BODY + HANDS]
PARENT = dict(BODY + HANDS)
NBODY = len(BODY)
INDEX = {b: i for i, b in enumerate(BONES)}
PARENTS = [INDEX[PARENT[b]] if PARENT[b] else -1 for b in BONES]


def mirror(name):
    if name.startswith('Left'):
        return 'Right' + name[4:]
    if name.startswith('Right'):
        return 'Left' + name[5:]
    return name


def ue_map():
    m = {'Hips': 'pelvis', 'Spine': 'spine_01', 'Spine1': 'spine_02', 'Spine2': 'spine_03', 'Neck': 'neck_01', 'Head': 'Head'}
    for s, u in (('Left', 'l'), ('Right', 'r')):
        m.update({
            s + 'Shoulder': f'clavicle_{u}', s + 'Arm': f'upperarm_{u}', s + 'ForeArm': f'lowerarm_{u}', s + 'Hand': f'hand_{u}',
            s + 'UpLeg': f'thigh_{u}', s + 'Leg': f'calf_{u}', s + 'Foot': f'foot_{u}', s + 'ToeBase': f'ball_{u}',
        })
        for f in FINGERS:
            for k in (1, 2, 3):
                m[f'{s}Hand{f}{k}'] = f'{f.lower()}_0{k}_{u}'
    return m

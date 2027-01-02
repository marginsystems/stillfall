from dataclasses import dataclass, field as made

import numpy as np

from chrono import TURN, WIDE
from cloths import (Coat, Hide, Patch, Stitch, beads, canvas, dirty, leather, metal, oilcloth, ridge, rubber, sewn, suiting,
                    technical, wool)
from cuffs import FULL, Sweep, arc, dome, nut, pinned, plate, puffed
from shape import mix, rounded_box, smooth

LEFT, RIGHT = (0, 2052, 1020, 304), (1028, 2052, 1020, 304)
RING, RIM = (0, 2364, 1020, 100), (1028, 2364, 1020, 100)
BIT, PLATE = (1788, 1306, 128, 128), (1788, 1440, 260, 196)
WATCH = float(TURN)


def near_joints(p, P, out, part):
    back = smooth(-0.15, 0.35, out[..., 2])
    gaps = [((P - at) @ way) * 1e3 for at, way in part['joints']]
    rubbed = np.zeros(p.shape, np.float32)
    if part['tip'] is not None:
        rubbed = smooth(0.021, 0.006, np.linalg.norm(P - part['tip'], axis=-1)) * smooth(0.55, -0.1, out[..., 2])
    return back, gaps, rubbed


@dataclass
class LeatherGlove:
    hide: Hide
    stitch: Stitch
    points: bool = True
    patch: bool = True
    pad: Hide | None = None
    strap: tuple | None = None
    stud: tuple = (0.74, 0.56, 0.31)
    plates: list = made(default_factory=list)

    def paint(self, p, P, out, part):
        back, gaps, rubbed = near_joints(p, P, out, part)
        mid = p.field(4.2, 30)
        bend, tight = np.zeros(p.shape, np.float32), np.zeros(p.shape, np.float32)
        for d in gaps:
            bend = np.maximum(bend, np.exp(-((d / 4.6) ** 2)) * smooth(0.15, 1.0, np.cos(d * 2.3 + 0.8 * mid)) * (1 - 0.35 * back))
            tight = np.maximum(tight, np.exp(-((d / 7.0) ** 2)) * back)
        coat = leather(p, self.hide, tight * 1.3 + rubbed * 2.1)
        coat.height = coat.height - 0.42 * bend
        coat.dim(0.5 * bend)
        coat.ao = coat.ao * (1 - 0.35 * bend)
        coat.rough = coat.rough + 0.14 * bend
        seams = list(part['seams'])
        if self.pad and part['knuckles'] is not None:
            seams.append(self.padded(p, P, out, coat, part['knuckles']))
        if self.strap and part['name'] == 'wrist':
            seams += self.strapped(p, P, coat)
        for q, t in seams:
            sewn(coat, p, q, t, self.stitch)
        self.shaded(P, coat)
        return coat

    def padded(self, p, P, out, coat, knuckle):
        box, pad = knuckle
        on = smooth(0.35, -0.35, box) * smooth(0.0, 0.25, out[..., 2])
        top = smooth(0.4, 4.5, pad) * smooth(0.0, -5.5, box)
        cover = leather(p, self.pad, 1.6 * smooth(0.55, 1.0, top))
        cover.dim(0.6 * np.exp(-((pad / 0.55) ** 2)))
        cover.height = cover.height + 0.7 + 1.9 * top - 0.6 * np.exp(-((pad / 0.6) ** 2))
        coat.dim(0.5 * np.exp(-((np.maximum(box, 0) / 0.9) ** 2)) * smooth(0.0, 0.25, out[..., 2]) * (1 - on))
        coat.over(cover, on)
        run = P[..., 0] + P[..., 1] * smooth(-0.5, 0.5, np.abs(P[..., 0]) - 0.03)
        return p.line(box, -1.9), run * 1e3

    def strapped(self, p, P, coat):
        y = P[..., 1] * 1e3
        turn = np.arctan2(P[..., 0], P[..., 2])
        d = np.abs(y + 26.5) - 6.0 + 0.15 * p.field(4.2, 31)
        on = smooth(0.3, -0.3, d)
        band = leather(p, Hide(tuple(np.array(self.strap) * 0.75), self.strap, self.hide.worn, 0.5, self.hide.rough - 0.04, 0.5))
        coat.dim(0.5 * np.exp(-((np.maximum(d, 0) / 0.9) ** 2)) * (1 - on))
        band.height = band.height + 1.1
        coat.over(band, on)
        r = np.hypot((np.mod(turn + np.radians(150) + np.pi, FULL) - np.pi) * 36, y + 26.5)
        head, lip = smooth(4.3, 3.9, r), np.exp(-(((r - 2.5) / 0.35) ** 2))
        coat.dim(0.5 * smooth(5.6, 4.2, r) * (1 - head))
        coat.tint(np.array(self.stud) * (1 - 0.35 * lip)[..., None], head)
        coat.height = mix(coat.height, 2.2 + 1.4 * np.sqrt(np.clip(1 - (r / 4.4) ** 2, 0, 1)) - 0.5 * lip, smooth(4.9, 3.8, r))
        coat.rough, coat.metal = mix(coat.rough, 0.30 + 0.1 * lip, head), np.maximum(coat.metal, head)
        return [(np.where(r < 6.5, 99, p.line(d, -1.3)), turn * 38)]

    def shaded(self, P, coat):
        for to, low, high, half, aside, mean in self.plates:
            at = P * 1e3 @ to[:3, :3].T + to[:3, 3] * 1e3
            r = np.hypot(at[..., 0], at[..., 2])
            over = np.arctan2(at[..., 0], at[..., 2]) - aside
            d = np.maximum(np.abs(over) * mean - half, np.abs(at[..., 1] - (low + high) / 2) - (high - low) / 2)
            dark = np.exp(-np.maximum(d, 0) / 1.5) * smooth(mean * 1.7, mean * 1.35, r) * (np.abs(over) < 2)
            coat.dim(0.62 * dark)
            coat.ao = coat.ao * (1 - 0.6 * dark)


class RubberGlove:
    points, patch = False, False

    def paint(self, p, P, out, part):
        back, gaps, rubbed = near_joints(p, P, out, part)
        coat = rubber(p, sum((np.exp(-((d / 7.0) ** 2)) * back * 0.9 for d in gaps), rubbed * 1.7))
        y = P[..., 1] * 1e3
        bellows = [(d, 6.0, 2.9, 0.40, 0.35 + 0.65 * back) for d in gaps if not part['name'].startswith('back')]
        bellows.append((y + 5.5, 9.0, 4.4, 0.62, 1.0))
        for d, reach, pitch, high, share in bellows:
            env = np.exp(-((d / reach) ** 4)) * share
            wave = 0.5 + 0.5 * np.cos(d * FULL / pitch)
            coat.height = coat.height + high * env * wave ** 0.7
            coat.dim(0.55 * env * (1 - wave) ** 1.5)
            coat.ao = coat.ao * (1 - 0.5 * env * (1 - wave) ** 1.5)
            coat.tint((0.17, 0.165, 0.155), 0.28 * env * wave ** 3)
        for q, _ in part['seams']:
            coat.height = coat.height + 0.20 * np.exp(-((q / 0.42) ** 2))
            coat.tint((0.19, 0.185, 0.175), 0.30 * np.exp(-((q / 0.5) ** 2)))
        across, pitch = P[..., 0] * 1e3, 2.7
        dots = sum(np.cos(FULL * (across * a + y * b) / pitch) for a, b in ((1, 0), (0.5, 0.866), (0.5, -0.866)))
        on = smooth(0.0, -1.5, part['grip']) if part['grip'] is not None else smooth(-0.45, -0.75, out[..., 2]) * (part['tip'] is not None)
        dots = smooth(0.5, 1.5, dots) * on
        coat.height = coat.height + 0.26 * dots
        coat.dim(0.25 * on * (1 - dots))
        if part['name'].startswith('back'):
            self.shield(p, across, y, out, coat)
        return coat

    def shield(self, p, x, y, out, coat):
        ends = np.maximum(np.abs(x + 3 + 0.08 * (y - 50)) - 21, np.abs(y - 48) - 25)
        corner = np.hypot(np.maximum(np.abs(x + 3) - 14, 0), np.maximum(np.abs(y - 48) - 18, 0)) - 7
        d = np.maximum(ends, corner)
        on = smooth(0.5, -0.9, d) * smooth(0.1, 0.4, out[..., 2])
        slots = ridge(x + 3, 9.6, 1.5) * smooth(2.0, 5.0, -d)
        coat.height = coat.height + on * (0.75 - 0.5 * slots)
        coat.dim((0.45 * np.exp(-((d / 0.8) ** 2)) + 0.35 * on * slots) * smooth(0.1, 0.4, out[..., 2]))
        coat.tint((0.17, 0.165, 0.155), 0.22 * on * (1 - slots) * smooth(-0.6, 1.2, p.field(6, 33)))


def crinkled(p, coat, mm, deep, way=(0.5, 2.0), k=60, dark=0.35):
    fold = p.creases(mm, k, way, 0.42) * smooth(-0.6, 0.9, p.cloud(mm * 3, k + 1))
    coat.height = coat.height - deep * fold
    coat.dim(dark * fold)
    coat.ao = coat.ao * (1 - 0.3 * fold)
    return fold


def felled(p, coat, stitch, at=0.62):
    x0 = at * p.shape[1] / p.px[1]
    coat.height = coat.height + 0.35 * smooth(2.2, 1.6, np.abs(p.x - x0))
    for side, deep in ((1.5, 1.0), (-1.5, 0.3)):
        sewn(coat, p, p.x - x0 + side, p.s, Stitch(stitch.tone, stitch.pitch, 0.35, stitch.thick, deep))


def dressed(sweep, p, coat, crest, strong=0.35, dark=0.34, rows=(), stitch=None, hem=False):
    arm = sweep.arm
    rise = np.hypot(p.P[..., 0] - arm.mid[0], p.P[..., 2] - arm.mid[2]) - sweep.floor(p.turn, p.along)
    rise = np.clip((rise - p.soft(rise, 6)) / 0.9, -1.6, 1.6)
    hug = np.exp(-np.maximum(arm.strap(p.turn, p.along) - WIDE, 0) / 3.2)
    shade = np.maximum(hug, np.exp(-np.maximum(arm.watch(p.turn, p.along) - 27, 0) / 4.5))
    coat.tint(crest, strong * smooth(0.25, 1.3, rise + 0.25 * p.field(5, 70)))
    front = sweep.s[np.argmax(sweep.points[:, 0])]
    half = len(sweep.points) // 2
    back = sweep.s[half + np.argmin(sweep.points[half:, 0])]
    lip = np.exp(-(((p.s - front - 1.2) / 1.4) ** 2)) + np.exp(-(((p.s - back + 1.2) / 1.4) ** 2))
    coat.tint(crest, np.clip(lip * smooth(-0.7, 0.9, p.field(4, 71)) * (strong + 0.25), 0, 1))
    for q in [front + r for r in rows if r > 0] + [back + r for r in rows if r < 0]:
        sewn(coat, p, p.s - q, p.girth, stitch)
    coat.dim(np.clip(0.55 * shade + dark * smooth(0.0, 1.2, -rise), 0, 0.9))
    coat.ao = coat.ao * (1 - 0.6 * shade) * (1 - 0.3 * smooth(0.0, 1.2, -rise))
    inside = smooth(front - 1.0, front - 5.0, p.s)
    if hem:
        inside = np.maximum(inside, smooth(back + 0.6, back + 3.0, p.s))
    coat.dim(0.35 * smooth(1.6, 0.2, p.lift) * (1 - inside))
    return within(coat, inside)


def within(coat, hidden):
    coat.dim(0.86 * hidden)
    coat.ao = coat.ao * (1 - 0.7 * hidden)
    coat.rough = mix(coat.rough, 0.95, hidden)
    coat.metal = coat.metal * (1 - hidden)
    return coat


def sweep(arm, points, paint, room=None, **more):
    s = Sweep(arm, room or (LEFT if arm.side == 'L' else RIGHT), points, **more)
    s.paint = lambda p: paint(s, p)
    return s


def gathered(arm, girth, front, back):
    return lambda turn, y: mix(girth(turn), arm.tube(turn, y), smooth(front, back, y))


def steps(s, at, wide=0.6):
    return sum(np.exp(-(((s - k) / wide) ** 2)) for k in at)


def corners(s, sink):
    pts = s.points
    turn = np.cross(np.diff(pts, axis=0)[:-1], np.diff(pts, axis=0)[1:])
    return [a for a, t in zip(s.s[1:-1], turn) if (t > 0) == sink and abs(t) > 0.02]


def small(room, mm, seed):
    _, _, w, h = room
    y, x = np.mgrid[0:h, 0:w].astype(float)
    P = np.stack([x * mm / w, y * mm * h / w / h, 0 * x], -1)
    return Patch(P, np.broadcast_to([0, 0, 1.0], P.shape), seed, True)


class Look:
    RIGHT = RIGHT
    folds, small, deep, back, ground = 1.0, 0.0, 1.0, -106, (0.1, 0.1, 0.1)

    def bits(self):
        return []


class Aviator(Look):
    back, folds, ground = -105, 0.9, (0.24, 0.15, 0.10)
    coat_hide = Hide((0.196, 0.120, 0.092), (0.290, 0.185, 0.140), (0.455, 0.335, 0.258), 0.58, 0.43, 0.8, 2.6, (0.5, 1.9))
    sleeve_hide = Hide((0.236, 0.143, 0.109), (0.345, 0.220, 0.166), (0.500, 0.370, 0.285), 0.58, 0.41, 0.7, 2.6, (0.5, 1.9))
    stitch = Stitch((0.42, 0.295, 0.20), 3.4)
    glove = LeatherGlove(Hide((0.108, 0.082, 0.060), (0.190, 0.148, 0.110), (0.390, 0.318, 0.238), 0.60, 0.45, 1.0),
                         Stitch((0.40, 0.31, 0.20), 3.6), strap=(0.15, 0.10, 0.07))

    def sleeve(self, p):
        coat = leather(p, self.sleeve_hide, 0.45 * p.rise)
        crinkled(p, coat, 3.4, 0.55, (0.5, 2.4))
        felled(p, coat, self.stitch)
        return coat

    def cuff(self, s, p):
        coat = leather(p, self.coat_hide, 0.1)
        crinkled(p, coat, 2.6, 0.40, (1.9, 0.6))
        return dressed(s, p, coat, self.coat_hide.worn, 0.34, 0.3, (4.6, -4.6, -6.6), self.stitch, True)

    def build(self, arm):
        points = [(-58, -2.0), (-44, -0.6), *arc(-35.4, 1.5, 1.7, -90, 90), (-46, 3.5), (-96, 4.9), *arc(-103.3, 3.6, 1.8, 90, 270), (-98, 0.9), (-92, -1.2)]
        return [sweep(arm, points, self.cuff, swell=puffed(arm, -33, -106, 0.2, 1.3, 31, (3, 5, 8, 13)))], []


class Diver(Look):
    back, folds, small, ground = -110, 1.1, 0.45, (0.30, 0.24, 0.17)
    stitch = Stitch((0.68, 0.59, 0.43), 4.4, thick=0.42)
    glove = LeatherGlove(Hide((0.088, 0.060, 0.047), (0.165, 0.113, 0.087), (0.345, 0.258, 0.190), 0.50, 0.41, 1.3, 2.5),
                         Stitch((0.47, 0.37, 0.25), 4.6, 1.25, 0.46, 1.7), patch=False)
    crest = (0.60, 0.515, 0.385)

    def sleeve(self, p):
        coat = canvas(p)
        coat.tint(self.crest, 0.28 * smooth(0.1, 1.2, p.rise))
        crinkled(p, coat, 3.6, 0.50, (0.5, 2.2), dark=0.24)
        felled(p, coat, self.stitch)
        return coat

    def cuff(self, s, p):
        coat = canvas(p)
        crinkled(p, coat, 2.6, 0.42, (1.9, 0.5), dark=0.30)
        green = smooth(-47, -33, p.along) * smooth(-0.5, 1.2, p.cloud(4, 80, (2.5, 0.7)))
        coat.tint((0.255, 0.285, 0.205), green * 0.55)
        sewn(coat, p, p.along + 103.5, p.girth, self.stitch)
        sewn(coat, p, p.along + 106.5, p.girth, self.stitch)
        return dressed(s, p, coat, self.crest, 0.30)

    def ring(self, s, p):
        sunk = steps(p.s, corners(s, True), 0.9)
        high = steps(p.s, corners(s, False), 0.55)
        bolts = self.ring_bolts(s.arm)
        r = np.min([np.hypot((np.mod(p.turn - t + np.pi, FULL) - np.pi) * 36, p.along + 22) for t in bolts], 0)
        foot = np.exp(-np.maximum(r - 3.0, 0) / 1.3)
        patina = np.clip(smooth(0.35, 1.5, 1.0 * sunk + 0.9 * foot + 0.45 * p.cloud(2.2, 9) + 0.2), 0, 1) * 0.72
        coat = metal(p, (0.80, 0.585, 0.290), (0.395, 0.262, 0.135), high, (0.20, 0.40), patina)
        coat.dim(np.clip(0.40 * foot + 0.45 * sunk, 0, 0.8))
        coat.ao = coat.ao * np.clip(1 - 0.5 * foot - 0.45 * sunk, 0.2, 1)
        return within(coat, smooth(1.3, 0.3, p.lift))

    def ring_bolts(self, arm):
        return [WATCH * arm.sign * -1 + FULL * (k + 0.5) / 8 for k in range(8)]

    def build(self, arm):
        girth = arm.girth(-31, -13)
        profile = [(-12.4, -2.0), (-12.4, 1.5), (-13.2, 2.3), (-16.0, 2.5), (-16.9, 3.2), (-17.3, 4.4), (-18.2, 5.0), (-25.8, 5.0), (-26.7, 4.4),
                   (-27.1, 3.2), (-28.0, 2.5), (-30.8, 2.3), (-31.6, 1.5), (-31.6, -2.0)]
        ring = sweep(arm, profile, self.ring, RING if arm.side == 'L' else RIM, floor=lambda turn, y: girth(turn))
        points = [(-28.5, 0.2), (-31, 1.8), (-34, 2.9), (-38, 3.3), (-46, 2.9), (-98, 2.6), (-106, 2.1), (-110.5, 1.2), (-113, -0.4), (-116, -2.2)]
        cloth = sweep(arm, points, self.cuff, floor=gathered(arm, girth, -29, -57), swell=puffed(arm, -31, -112, 0.9, 2.3, 7, (7, 11, 16, 23)))
        pins = [pinned(ring, nut(BIT, 2.5, 2.0), t, -22.0, 4.9) for t in self.ring_bolts(arm)]
        return [cloth, ring], [(m, arm.names.index('forearm')) for m in pins]

    def bits(self):
        p = small(BIT, 12, 900)
        coat = metal(p, (0.83, 0.62, 0.32), (0.44, 0.30, 0.155), 0.45 + 0 * p.x, (0.20, 0.36), 0.35 * smooth(0.3, 1.6, p.cloud(1.6, 9)))
        return [(BIT, coat, p.slopes(coat.height))]


class Watchman(Look):
    back, folds, ground = -112, 1.15, (0.06, 0.06, 0.06)
    stitch = Stitch((0.165, 0.162, 0.155), 3.2)
    glove = LeatherGlove(Hide((0.052, 0.051, 0.052), (0.094, 0.091, 0.090), (0.255, 0.238, 0.220), 0.50, 0.37, 1.1),
                         Stitch((0.150, 0.145, 0.138), 3.4), pad=Hide((0.050, 0.049, 0.050), (0.086, 0.083, 0.083), (0.255, 0.238, 0.220), 0.55, 0.33, 0.4),
                         strap=(0.055, 0.053, 0.053), stud=(0.42, 0.42, 0.41))
    crest = (0.155, 0.150, 0.143)

    def sleeve(self, p):
        coat = oilcloth(p)
        coat.tint(self.crest, 0.16 * smooth(0.3, 1.3, p.rise))
        crinkled(p, coat, 4.2, 0.60, (0.5, 2.2), dark=0.25)
        felled(p, coat, self.stitch)
        return coat

    def cuff(self, s, p):
        coat = oilcloth(p)
        crinkled(p, coat, 3.0, 0.45, (1.6, 0.6), dark=0.25)
        return dressed(s, p, coat, self.crest, 0.34, 0.25, (5.5, 7.5), self.stitch)

    def build(self, arm):
        points = [(-64, -2.0), (-50, -0.2), (-40, 1.9), *arc(-32.9, 3.6, 0.8, -90, 90, 5), (-40, 4.0), (-50, 3.3), (-98, 2.6), (-107, 2.0), (-112, 0.4), (-117, -2.2)]
        return [sweep(arm, points, self.cuff, swell=puffed(arm, -32, -114, 1.2, 3.4, 12, (4, 7, 11, 17), 0.035))], []


class Astronaut(Look):
    back, folds, deep, ground = -110, 0.85, 0.6, (0.30, 0.12, 0.05)
    stitch = Stitch((0.56, 0.20, 0.055), 3.0)
    glove = RubberGlove()
    crest = (0.84, 0.47, 0.255)

    def sleeve(self, p):
        coat = suiting(p)
        coat.tint(self.crest, 0.22 * smooth(0.1, 1.2, p.rise))
        crinkled(p, coat, 4.0, 0.45, (0.5, 2.2), dark=0.22)
        felled(p, coat, self.stitch)
        return coat

    def cuff(self, s, p):
        coat = suiting(p)
        crinkled(p, coat, 2.3, 0.45, (2.3, 0.45), dark=0.30)
        sewn(coat, p, p.along + 102.5, p.girth, self.stitch)
        sewn(coat, p, p.along + 105.0, p.girth, self.stitch)
        soot = smooth(-50, -34, p.along) * smooth(-0.6, 1.1, p.cloud(3.5, 80, (2.2, 0.8)))
        coat.tint((0.20, 0.115, 0.07), soot * 0.5)
        return dressed(s, p, coat, self.crest, 0.30)

    def ring(self, s, p):
        sunk, high = steps(p.s, corners(s, True), 0.8), steps(p.s, corners(s, False), 0.45)
        coat = metal(p, (0.865, 0.872, 0.880), (0.66, 0.67, 0.685), high, (0.10, 0.19), None, 0.5)
        wave = np.abs(((p.turn / FULL * 64) % 1) - 0.5) * 2
        grip = smooth(0.25, 0.75, wave) * smooth(-17.9, -18.7, p.along) * smooth(-22.6, -21.8, p.along) * (p.lift > 4)
        coat.height = coat.height - 0.5 * grip
        mark = smooth(0.24, 0.10, np.abs(((p.turn / FULL * 72) % 1) - 0.5) * 72 / FULL) * smooth(-23.4, -23.9, p.along) * smooth(-26.2, -25.7, p.along) * (p.lift > 4)
        coat.tint((0.07, 0.07, 0.08), mark * 0.85)
        smudge = smooth(0.3, 1.8, p.cloud(5, 12))
        coat.rough = coat.rough + 0.14 * smudge + 0.3 * mark
        coat.tint((0.44, 0.40, 0.36), 0.45 * smooth(0.5, 1.4, sunk + 0.35 * p.cloud(2, 14)))
        red = (np.abs(np.mod(p.turn - self.latch(s.arm) + 0.34 + np.pi, FULL) - np.pi) * 36 < 1.6) * (np.abs(p.along + 24.6) < 1.5)
        coat.tint((0.62, 0.07, 0.045), red * 0.95)
        coat.metal = coat.metal * (1 - 0.9 * red)
        coat.dim(np.clip(0.55 * sunk + 0.45 * grip, 0, 0.8))
        coat.ao = coat.ao * np.clip(1 - 0.5 * sunk - 0.45 * grip, 0.2, 1)
        return within(coat, smooth(1.7, 0.6, p.lift))

    def latch(self, arm):
        return WATCH + 0.75 if arm.side == 'L' else 0.5

    def build(self, arm):
        girth = arm.girth(-33, -11)
        profile = [(-10.6, -2.0), (-10.6, 1.9), (-11.3, 2.7), (-14.2, 2.9), (-14.8, 2.0), (-16.0, 2.0), (-16.6, 3.6), (-17.3, 4.5), (-26.9, 4.5), (-27.6, 3.7),
                   (-28.1, 2.2), (-29.3, 2.2), (-29.9, 3.3), (-30.7, 3.9), (-33.4, 3.9), (-34.2, 3.1), (-34.2, -2.0)]
        ring = sweep(arm, profile, self.ring, RING if arm.side == 'L' else RIM, floor=lambda turn, y: girth(turn))
        points = [(-31.5, 0.6), (-34, 2.9), (-37, 4.2), (-41, 4.4), (-48, 3.6), (-98, 3.0), (-106, 2.4), (-111, 1.0), (-116, -2.2)]
        cloth = sweep(arm, points, self.cuff, floor=gathered(arm, girth, -31, -58), swell=puffed(arm, -33, -112, 0.9, 2.1, 9, (9, 14, 21, 30)))
        turn = self.latch(arm)
        lock = rounded_box((4.2, 9.5, 2.6), 0.9, self.flat(), 0, 2)
        knob = rounded_box((6.4, 3.4, 2.2), 0.8, self.flat(), 0, 2)
        pins = [pinned(ring, lock, turn, -22.0, 5.2), pinned(ring, knob, turn, -22.0, 7.0)]
        pins += [pinned(ring, dome(BIT, 1.25, 0.6), turn + 0.55 + k * FULL / 5, -32.0, 3.9) for k in range(4)]
        return [cloth, ring], [(m, arm.names.index('forearm')) for m in pins]

    def flat(self):
        return [x / 2048 for x in (BIT[0] + 6, BIT[1] + 6, BIT[0] + 120, BIT[1] + 120)]

    def bits(self):
        p = small(BIT, 14, 900)
        coat = metal(p, (0.80, 0.805, 0.815), (0.56, 0.565, 0.58), 0.35 + 0 * p.x, (0.13, 0.24))
        return [(BIT, coat, p.slopes(coat.height))]


class Surgeon(Look):
    back, folds, small, ground = -122, 0.85, 0.3, (0.09, 0.10, 0.12)
    stitch = Stitch((0.150, 0.155, 0.165), 3.6, deep=0.7)
    glove = LeatherGlove(Hide((0.058, 0.043, 0.036), (0.118, 0.086, 0.067), (0.285, 0.210, 0.156), 0.50, 0.31, 1.15, 2.3),
                         Stitch((0.165, 0.122, 0.090), 3.8), patch=False)
    crest = (0.300, 0.318, 0.345)

    def sleeve(self, p):
        coat = wool(p)
        coat.tint(self.crest, 0.20 * smooth(0.1, 1.2, p.rise))
        crinkled(p, coat, 4.6, 0.50, (0.5, 2.2), dark=0.24)
        felled(p, coat, self.stitch)
        return coat

    def cuff(self, s, p):
        coat = wool(p)
        crinkled(p, coat, 4.0, 0.35, (1.5, 0.8), dark=0.20)
        for turn in self.buttons(s.arm):
            x = (np.mod(p.turn - turn + np.pi, FULL) - np.pi) * 46
            y = p.along - self.button_at(s.arm)
            hole = np.maximum(np.abs(x) - 0.5, np.abs(y - 9) - 8)
            edge = np.exp(-(((hole - 1.0) / 0.8) ** 2)) * (0.6 + 0.4 * np.cos(y * 5.2))
            coat.tint((0.165, 0.160, 0.155), np.clip(edge, 0, 1) * 0.7)
            coat.height = coat.height + 0.30 * edge
            coat.dim(0.75 * smooth(0.3, -0.3, hole) + 0.5 * np.exp(-np.maximum(np.hypot(x, y) - 5.2, 0) / 1.6))
        wax, _ = beads(p, 81, 0.7, 2.6, 0.016)
        drop = smooth(0.05, 0.35, wax)
        coat.tint((0.62, 0.56, 0.43), drop * 0.72)
        coat.height = coat.height + 0.45 * wax
        coat.rough = mix(coat.rough, 0.42, drop)
        return dressed(s, p, coat, self.crest, 0.34, 0.28, (3.6, -4.2), self.stitch, True)

    def buttons(self, arm):
        mid = WATCH if arm.side == 'L' else 0.35
        return [mid - 0.52, mid, mid + 0.52]

    def button_at(self, arm):
        return -111.0 if arm.side == 'L' else -104.0

    def build(self, arm):
        points = [(-60, -2.0), (-46, -0.4), *arc(-35.6, 1.9, 2.3, -90, 90, 7), (-46, 4.6), (-84, 5.0), (-100, 6.6), (-116, 9.2), *arc(-120.2, 7.9, 1.7, 90, 270), (-115, 4.6), (-106, 1.0), (-100, -1.5)]
        cuff = sweep(arm, points, self.cuff, swell=puffed(arm, -33, -121, 0.1, 1.2, 15, (3, 4, 7, 11)))
        lift = 8.0 if arm.side == 'L' else 6.9
        pins = [pinned(cuff, dome(BIT, 4.6, 2.3, 0.7), t, self.button_at(arm), lift, 0.16) for t in self.buttons(arm)]
        return [cuff], [(m, arm.names.index('forearm')) for m in pins]

    def bits(self):
        p = small(BIT, 20, 900)
        coat = metal(p, (0.60, 0.585, 0.55), (0.285, 0.275, 0.26), 0.25 + 0 * p.x, (0.24, 0.44))
        return [(BIT, coat, p.slopes(coat.height))]


class Engineer(Look):
    back, folds, ground = -112, 1.0, (0.06, 0.06, 0.06)
    stitch = Stitch((0.265, 0.265, 0.262), 3.0)
    orange = (0.86, 0.365, 0.060)
    bone = (0.700, 0.685, 0.635)
    crest = (0.205, 0.207, 0.213)
    PLATES = [('index1', 9.5, 42, 7.3, ()), ('index2', 3.6, 20.5, 6.6, ()), ('middle1', 9.5, 45, 7.5, ()), ('middle2', 4, 24.5, 6.8, ()), ('ring1', 9.5, 43, 7.2, ()), ('ring2', 4, 21.5, 6.6, ()),
              ('little1', 8.5, 33, 6.3, ()), ('little2', 3.4, 16, 5.7, ()), ('thumb1', 12, 41, 9.2, ('hand',)), ('thumb2', 4.5, 32.5, 8.0, ()), ('thumb3', 2.5, 18, 7.0, ()),
              ('index1_half', -11, 7.5, 9.4, ('hand', 'index1')), ('middle1_half', -11, 7.5, 9.4, ('hand', 'middle1')), ('ring1_half', -11, 7.5, 9.0, ('hand', 'cup', 'ring1')), ('little1_half', -10, 7, 8.0, ('hand', 'cup', 'little1'))]

    def __init__(self):
        self.glove = LeatherGlove(Hide((0.047, 0.049, 0.053), (0.086, 0.088, 0.093), (0.215, 0.213, 0.210), 0.42, 0.50, 0.9, 2.0, net=0.7),
                                  Stitch((0.30, 0.30, 0.295), 3.2), strap=(0.055, 0.056, 0.060), stud=(0.50, 0.50, 0.50))

    def sleeve(self, p):
        coat = technical(p)
        coat.tint(self.crest, 0.20 * smooth(0.1, 1.2, p.rise))
        crinkled(p, coat, 3.8, 0.50, (0.5, 2.2), dark=0.24)
        felled(p, coat, self.stitch)
        for k in range(3):
            turn = np.arctan2(p.P[..., 0] - 2.4, p.P[..., 2] - 7.7)
            x = (np.mod(turn - 2.45 + np.pi, FULL) - np.pi) * 46
            slant = p.along + 128 + 9 * k + x * 0.55
            bar = smooth(0.5, -0.5, np.maximum(np.abs(slant) - 2.4, np.abs(x) - 11))
            coat.tint(np.array(self.orange) * (1 + 0.06 * p.noise(0.4, 90)[..., None]), bar * (0.90 - 0.35 * smooth(0.2, 1.5, p.field(5, 91))))
        return coat

    def cuff(self, s, p):
        coat = technical(p)
        crinkled(p, coat, 2.8, 0.42, (1.9, 0.6), dark=0.26)
        d = np.abs(p.along + 101.6) - 1.7
        tape = smooth(0.35, -0.35, d)
        rub = smooth(0.1, 1.5, p.field(5, 91) + 0.3 * p.noise(0.5, 92))
        coat.tint(np.array(self.orange) * (1 + 0.06 * p.noise(0.4, 90)[..., None]), tape * (0.94 - 0.35 * rub))
        coat.height = coat.height + 0.22 * tape
        coat.rough = mix(coat.rough, 0.46, tape)
        coat.dim(0.35 * np.exp(-((np.maximum(d, 0) / 0.6) ** 2)) * (1 - tape))
        return dressed(s, p, coat, self.crest, 0.34, 0.26)

    def band(self, s, p):
        broad, mid = p.field(20, 1), p.field(5, 2)
        rib = np.sin(p.s * FULL / 1.25)
        col = np.array(self.bone) * (1 + 0.035 * rib + 0.03 * p.noise(0.25, 4) + 0.04 * broad)[..., None]
        coat = Coat(np.asarray(col, np.float32), 0.05 * rib + 0.02 * p.noise(0.3, 5), 0.58 + 0.04 * mid)
        sunk = steps(p.s, [s.s[1], s.s[-2]], 2.0)
        dirty(coat, p, (0.33, 0.285, 0.225), 44, -0.25, 5)
        smear = smooth(0.5, 1.7, p.cloud(1.9, 47, (0.5, 3.0)) + 0.4 * mid)
        coat.tint((0.235, 0.215, 0.185), smear * 0.50)
        coat.tint((0.20, 0.18, 0.155), np.clip(sunk * (0.55 + 0.25 * mid), 0, 0.85))
        thin = Stitch((0.60, 0.565, 0.49), 2.8, 0.0, 0.34, 0.0)
        for q in (s.s[2] + 1.9, s.s[-3] - 1.9):
            sewn(coat, p, p.s - q, p.girth, thin)
        coat.ao = coat.ao * np.clip(1 - 0.5 * sunk, 0.3, 1)
        return within(coat, smooth(1.5, 0.3, p.lift))

    def snap(self, arm):
        return WATCH + 0.42 if arm.side == 'L' else 0.45

    def build(self, arm):
        girth = arm.girth(-32, -19)
        front = [(-18.4, -2.0), (-18.4, 1.2), *arc(-20.4, 2.6, 1.7, 20, 90, 4), (-25, 4.7), (-29.6, 4.3), *arc(-29.8, 2.6, 1.7, 90, 160, 4), (-31.6, 1.2), (-31.6, -2.0)]
        rear = [(-105.0, -1.5), (-105.0, 2.2), *arc(-106.4, 3.0, 1.3, 20, 90, 4), (-111, 4.9), (-115.4, 4.3), *arc(-115.6, 3.0, 1.3, 90, 160, 4), (-117, 2.2), (-117, -1.5)]
        ring = sweep(arm, front, self.band, RING, floor=lambda turn, y: girth(turn))
        rim = sweep(arm, rear, self.band, RIM)
        points = [(-29, 0.2), (-31.5, 1.7), (-34.5, 2.8), (-38.5, 3.2), (-46, 2.9), (-98, 2.7), (-108, 2.2), (-113, 0.4), (-116, -2.0)]
        cloth = sweep(arm, points, self.cuff, floor=gathered(arm, girth, -29, -57), swell=puffed(arm, -31, -106, 0.6, 2.0, 21, (6, 9, 14, 20)))
        pins = [(pinned(ring, dome(BIT, 3.2, 1.3, 0.8), self.snap(arm), -25.0, 4.3), arm.names.index('forearm'))]
        made_ = []
        for joint, low, high, half, over in self.PLATES:
            mesh, i = plate(arm, PLATE, joint, low, high, half, 1.35, hump=0.5, over=over)
            pins.append((mesh, i))
            made_.append((arm.bind[i], low, high, half, 0.0, 10.5 if 'thumb' not in joint else 11.5))
        if arm.side == 'R':
            self.glove.plates = made_
        return [cloth, ring, rim], pins

    def bits(self):
        p = small(BIT, 14, 900)
        coat = metal(p, (0.62, 0.62, 0.625), (0.36, 0.36, 0.37), 0.35 + 0 * p.x, (0.20, 0.34))
        q = small(PLATE, 26, 910)
        h, w = q.shape
        y, x = np.mgrid[0:h, 0:w].astype(np.float32)
        x, y = (x - w / 2) / (w / 2 - 4), (y - h / 2) / (h / 2 - 4)
        k = (np.abs(x) ** 7 + np.abs(y) ** 7) ** (1 / 7)
        broad, mid = q.cloud(6, 1), q.cloud(1.7, 2)
        edge = smooth(0.45, 1.05, np.exp(-(((k - 0.965) / 0.03) ** 2)) + np.exp(-(((k - 0.80) / 0.025) ** 2)) * 0.55 + 0.25 * mid)
        col = mix((0.165, 0.180, 0.202), (0.245, 0.262, 0.288), smooth(-1.3, 1.4, broad + 0.5 * mid)) * (1 + 0.05 * q.noise(0.16, 4)[..., None])
        col = mix(col, (0.45, 0.465, 0.49), edge * 0.55)
        hair = q.hairs(40, 7, 5, 0.5, 0.9)
        col = mix(col, (0.48, 0.485, 0.49), hair * 0.45)
        groove = (np.exp(-(((np.abs(y) - 0.46) / 0.035) ** 2)) + np.exp(-(((np.abs(y) - 0.60) / 0.035) ** 2))) * smooth(0.66, 0.60, np.abs(x))
        armour = Coat(col, 0.010 * q.noise(0.16, 6) - 0.03 * hair - 0.26 * groove, 0.50 - 0.10 * edge + 0.05 * mid + 0.06 * hair)
        armour.dim(0.62 * groove + 0.45 * smooth(0.985, 1.02, k))
        armour.tint((0.175, 0.165, 0.145), 0.30 * smooth(0.5, 1.6, broad + 0.4 * mid))
        return [(BIT, coat, p.slopes(coat.height)), (PLATE, armour, q.slopes(armour.height))]


LOOKS = {'aviator': Aviator(), 'diver': Diver(), 'watchman': Watchman(), 'astronaut': Astronaut(), 'surgeon': Surgeon(), 'engineer': Engineer()}

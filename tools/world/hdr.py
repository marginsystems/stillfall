import numpy as np


def read_hdr(path):
    """Radiance RGBE, new run-length format. Returns linear float32 (h, w, 3)."""
    b = open(path, 'rb').read()
    end = b.index(b'\n\n') + 2
    nl = b.index(b'\n', end)
    p = b[end:nl].split()
    assert p[0] == b'-Y' and p[2] == b'+X'
    h, w = int(p[1]), int(p[3])
    a = np.frombuffer(b, np.uint8)
    i = nl + 1
    out = np.empty((h, 4, w), np.uint8)
    for y in range(h):
        assert a[i] == 2 and a[i + 1] == 2
        i += 4
        for c in range(4):
            x = 0
            row = out[y, c]
            while x < w:
                n = int(a[i])
                if n > 128:
                    n -= 128
                    row[x:x + n] = a[i + 1]
                    i += 2
                else:
                    row[x:x + n] = a[i + 1:i + 1 + n]
                    i += 1 + n
                x += n
    out = out.transpose(0, 2, 1)
    e = np.ldexp(1.0, out[..., 3].astype(np.int32) - 136).astype(np.float32)
    return out[..., :3].astype(np.float32) * e[..., None]


def packed(row):
    """One channel of a scan line: runs of four and more, literals between them."""
    out = bytearray()
    n = len(row)
    i = 0
    plain = 0
    while i < n:
        j = i
        while j < n and j - i < 127 and row[j] == row[i]:
            j += 1
        if j - i < 4:
            i = j
            continue
        while plain < i:
            k = min(i - plain, 128)
            out.append(k)
            out += row[plain:plain + k].tobytes()
            plain += k
        out += bytes((128 + j - i, int(row[i])))
        i = plain = j
    while plain < n:
        k = min(n - plain, 128)
        out.append(k)
        out += row[plain:plain + k].tobytes()
        plain += k
    return out


def write_hdr(path, img):
    h, w = img.shape[:2]
    m = img.max(-1)
    mant, ex = np.frexp(m)
    s = np.where(m > 1e-32, mant * 256 / np.maximum(m, 1e-32), 0)
    top = np.where(m > 1e-32, ex + 128, 0)[..., None]
    rgbe = np.concatenate([(img * s[..., None]).astype(np.uint8), top.astype(np.uint8)], -1)
    with open(path, 'wb') as f:
        f.write(f'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n'.encode())
        for line in rgbe:
            f.write(bytes((2, 2, w >> 8, w & 255)))
            for c in range(4):
                f.write(packed(line[:, c]))

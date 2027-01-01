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

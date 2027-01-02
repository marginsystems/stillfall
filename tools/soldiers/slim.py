"""Drop the textures of materials that the game replaces with its own shaders.

python3 tools/soldiers/slim.py public/soldiers/warden.glb tanks coolant lens
"""

import json
import struct
import sys
from pathlib import Path

DOT = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de"
    "0000000c49444154789c63f8ffff3f0005fe02fe0def46b80000000049454e44ae426082"
)


def textures(node: object, found: set[int]) -> None:
    if isinstance(node, dict):
        for key, value in node.items():
            if key.endswith("Texture") and isinstance(value, dict) and "index" in value:
                found.add(value["index"])
            textures(value, found)
    elif isinstance(node, list):
        for value in node:
            textures(value, found)


def images(doc: dict, names: set[str], inside: bool) -> set[int]:
    used: set[int] = set()
    for m in doc["materials"]:
        if (m.get("name") in names) == inside:
            textures(m, used)
    out: set[int] = set()
    for t in used:
        tex = doc["textures"][t]
        out.add(tex.get("extensions", {}).get("EXT_texture_webp", tex).get("source", tex.get("source")))
    return out


def main() -> None:
    path, names = Path(sys.argv[1]), set(sys.argv[2:])
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    doc = json.loads(raw[20 : 20 + size])
    data = raw[28 + size :]
    spare = images(doc, names, True) - images(doc, names, False)
    swap = {doc["images"][i]["bufferView"] for i in spare}
    for i in spare:
        doc["images"][i]["mimeType"] = "image/png"
    for m in doc["materials"]:
        if m.get("name") in names:
            for key in [k for k in m if k.endswith("Texture")]:
                del m[key]
            pbr = m.get("pbrMetallicRoughness", {})
            for key in [k for k in pbr if k.endswith("Texture")]:
                del pbr[key]
    body = bytearray()
    for k, view in enumerate(doc["bufferViews"]):
        start = view.get("byteOffset", 0)
        part = DOT if k in swap else data[start : start + view["byteLength"]]
        body += b"\0" * (-len(body) % 4)
        view["byteOffset"], view["byteLength"] = len(body), len(part)
        body += part
    body += b"\0" * (-len(body) % 4)
    doc["buffers"][0]["byteLength"] = len(body)
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    total = 28 + len(head) + len(body)
    path.write_bytes(
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<I4s", len(head), b"JSON")
        + head
        + struct.pack("<I4s", len(body), b"BIN\0")
        + bytes(body)
    )
    print(f"{path}: {len(raw)} -> {total} bytes, dropped images {sorted(spare)}")


main()

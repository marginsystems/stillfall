"""Read Mixamo FBX takes with Blender into raw world transforms (npz per take).

usage: python read_fbx.py <fbx folder> <out folder> [part] [parts]
"""
import math
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import BONES, FINGERS

EXTRA = ['HeadTop_End', 'LeftToe_End', 'RightToe_End'] + [f'{s}Hand{f}4' for s in ('Left', 'Right') for f in FINGERS]
NAMES = BONES + EXTRA


def read(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path), automatic_bone_orientation=False, ignore_leaf_bones=False)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    act = arm.animation_data.action
    f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
    to_gltf = np.array(Matrix.Rotation(-math.pi / 2, 4, 'X') @ arm.matrix_world, dtype=np.float64)
    have = {b.name.split(':')[-1]: b.name for b in arm.data.bones}
    names = [n for n in NAMES if n in have]
    rest = np.array([to_gltf @ np.array(arm.data.bones[have[n]].matrix_local) for n in names])
    pose = [arm.pose.bones[have[n]] for n in names]
    frames = np.zeros((f1 - f0 + 1, len(names), 4, 4))
    for i, f in enumerate(range(f0, f1 + 1)):
        bpy.context.scene.frame_set(f)
        for j, pb in enumerate(pose):
            frames[i, j] = np.array(pb.matrix)
    frames = to_gltf @ frames
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    return names, rest, frames, fps


def main():
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    part, parts = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (0, 1)
    out.mkdir(parents=True, exist_ok=True)
    files = sorted(src.glob('*.fbx'))[part::parts]
    for p in files:
        dst = out / (p.stem + '.npz')
        if dst.exists():
            continue
        names, rest, frames, fps = read(p)
        np.savez_compressed(dst, names=np.array(names), rest=rest.astype(np.float32), frames=frames.astype(np.float32), fps=fps)
        print('read', p.name, len(frames), len(names), fps, flush=True)


main()

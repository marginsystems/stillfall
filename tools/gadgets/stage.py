"""Read visible meshes and OmniPBR inputs from a verified SimReady stage into an npz."""
import json
import os
from pathlib import Path
import sys
from types import SimpleNamespace

import numpy as np
from pxr import Usd, UsdGeom, UsdShade

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arms'))
from kit import Mesh, unit  # noqa: E402
import simready  # noqa: E402


def prepare(key, cache):
    flags = SimpleNamespace(package=key, action='fetch', offline=False)
    provenance = simready.prepare(cache.resolve() / simready.REV, flags)
    package = Path(provenance['package_dir'])
    return package / provenance['root_usds'][0], provenance


def value(shader, name, default=None):
    i = shader.GetInput(name)
    if not i:
        return default
    v = i.Get()
    return default if v is None else v


def asset(shader, name, folder):
    v = value(shader, name)
    if v is None or not v.path:
        return None
    return str((folder / Path(v.path).name))


def read_material(mat, folder):
    out = {'name': mat.GetPrim().GetName(), 'alb': None, 'nor': None, 'orm': None, 'color': (0.5, 0.5, 0.5),
           'tint': (1, 1, 1), 'scale': (1, 1), 'flip': False, 'glass': False, 'rough': 0.5, 'metal': 0.0, 'bump': 1.0}
    for prim in Usd.PrimRange(mat.GetPrim(), Usd.TraverseInstanceProxies()):
        if not prim.IsA(UsdShade.Shader):
            continue
        s = UsdShade.Shader(prim)
        sub = s.GetSourceAssetSubIdentifier('mdl') or ''
        ident = str(s.GetIdAttr().Get() or '')
        if 'OmniGlass' in sub or 'OmniGlass' in ident:
            out['glass'] = True
        elif 'OmniPBR' in sub or 'OmniPBR' in ident:
            out['alb'] = asset(s, 'diffuse_texture', folder)
            out['nor'] = asset(s, 'normalmap_texture', folder)
            out['orm'] = asset(s, 'ORM_texture', folder)
            out['color'] = tuple(float(x) for x in value(s, 'diffuse_color_constant', (0.5, 0.5, 0.5)))
            out['tint'] = tuple(float(x) for x in value(s, 'diffuse_tint', (1, 1, 1)))
            out['scale'] = tuple(float(x) for x in value(s, 'texture_scale', (1, 1)))
            out['flip'] = bool(value(s, 'flip_tangent_v', False))
            out['rough'] = float(value(s, 'reflection_roughness_constant', 0.5))
            out['metal'] = float(value(s, 'metallic_constant', 0.0))
            out['bump'] = float(value(s, 'bump_factor', 1.0))
    if 'trans__glass' in out['name']:
        out['glass'] = True
    return out


def bound(prim):
    mat, _ = UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()
    return mat if mat else None


def spread(data, interp, counts, idx, starts):
    data = np.asarray(data, float)
    total = int(counts.sum())
    if interp == 'faceVarying':
        return data
    if interp in ('vertex', 'varying'):
        return data[idx]
    if interp == 'uniform':
        return np.repeat(data, counts, axis=0)
    return np.repeat(data[:1], total, axis=0)


def read_stage(usd):
    stage = Usd.Stage.Open(str(usd))
    metres = UsdGeom.GetStageMetersPerUnit(stage)
    up = UsdGeom.GetStageUpAxis(stage)
    cache = UsdGeom.XformCache()
    folder = usd.parent / 'Textures'
    mats, parts = {}, []
    for prim in Usd.PrimRange(stage.GetPseudoRoot(), Usd.TraverseInstanceProxies(Usd.PrimDefaultPredicate)):
        if not prim.IsA(UsdGeom.Mesh):
            continue
        mesh = UsdGeom.Mesh(prim)
        img = UsdGeom.Imageable(prim)
        if img.ComputePurpose() not in ('default', 'render') or img.ComputeVisibility() == 'invisible':
            continue
        if any(w in str(prim.GetPath()).lower() for w in ('collision', 'collider', '/grasp')):
            continue
        pts = mesh.GetPointsAttr().Get()
        if not pts:
            continue
        pts = np.asarray(pts, float)
        counts = np.asarray(mesh.GetFaceVertexCountsAttr().Get(), int)
        idx = np.asarray(mesh.GetFaceVertexIndicesAttr().Get(), int)
        m = np.array(cache.GetLocalToWorldTransform(prim)).T
        pts = (pts @ m[:3, :3].T + m[:3, 3]) * metres
        starts = np.concatenate([[0], np.cumsum(counts)[:-1]])
        api = UsdGeom.PrimvarsAPI(prim)
        pv = api.GetPrimvar('st')
        if not pv or not pv.HasValue():
            pv = next((p for p in api.GetPrimvars() if 'texCoord2f' in str(p.GetTypeName()) or 'float2' in str(p.GetTypeName())), None)
        uv = spread(pv.ComputeFlattened(), pv.GetInterpolation(), counts, idx, starts) if pv else np.zeros((len(idx), 2))
        npv = api.GetPrimvar('normals')
        if npv and npv.HasValue():
            nor = spread(npv.ComputeFlattened(), npv.GetInterpolation(), counts, idx, starts)
        else:
            n = mesh.GetNormalsAttr().Get()
            nor = spread(n, mesh.GetNormalsInterpolation(), counts, idx, starts) if n else None
        if nor is not None:
            nor = unit(nor @ np.linalg.inv(m[:3, :3]))
        face_mat = np.full(len(counts), -1)
        names = []

        def slot(mat):
            key = str(mat.GetPrim().GetPath()) if mat else 'none'
            if key not in mats:
                mats[key] = read_material(mat, folder) if mat else {
                    'name': 'none', 'alb': None, 'nor': None, 'orm': None, 'color': (0.5, 0.5, 0.5), 'tint': (1, 1, 1),
                    'scale': (1, 1), 'flip': False, 'glass': False, 'rough': 0.5, 'metal': 0.0, 'bump': 1.0}
            names.append(key)
            return len(names) - 1

        face_mat[:] = slot(bound(prim))
        for sub in UsdShade.MaterialBindingAPI(prim).GetMaterialBindSubsets():
            face_mat[np.asarray(sub.GetIndicesAttr().Get(), int)] = slot(bound(sub.GetPrim()))
        reps = np.maximum(counts - 2, 0)
        tri_face = np.repeat(np.arange(len(counts)), reps)
        first = np.concatenate([[0], np.cumsum(reps)[:-1]])
        k = np.arange(len(tri_face)) - first[tri_face]
        s0 = starts[tri_face]
        corners = np.stack([s0, s0 + k + 1, s0 + k + 2], 1)
        left = mesh.GetOrientationAttr().Get() == 'leftHanded'
        if left != (np.linalg.det(m[:3, :3]) < 0):
            corners = corners[:, [0, 2, 1]]
        P = pts[idx[corners]]
        if nor is None:
            g = unit(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]))
            N = np.repeat(g[:, None], 3, 1)
        else:
            N = nor[corners]
        T = uv[corners]
        for i, key in enumerate(names):
            sel = face_mat[tri_face] == i
            if sel.any() and not mats[key]['glass']:
                parts.append((key, Mesh(P[sel], N[sel], T[sel], None, 0, str(prim.GetPath()))))
    if up == 'Y':
        r = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.0]])
        parts = [(k, m.moved(r)) for k, m in parts]
    return mats, parts


def main():
    key, cache, out = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    usd, prov = prepare(key, cache)
    mats, parts = read_stage(usd)
    (out.parent / 'LICENSE-NVIDIA.txt').write_bytes((Path(prov['package_dir']) / simready.LICENSE).read_bytes())
    meta = {f: prov[f] for f in ('asset', 'source', 'revision', 'license', 'creator', 'license_url', 'package_id')}
    np.savez(out, pos=np.concatenate([m.pos for _, m in parts]), nor=np.concatenate([m.nor for _, m in parts]),
             uv=np.concatenate([m.uv for _, m in parts]),
             info=json.dumps({'mats': mats, 'parts': [[k, len(m)] for k, m in parts], 'prov': meta}))


if __name__ == '__main__':
    main()

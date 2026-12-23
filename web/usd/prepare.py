"""Build browser GLBs from the published OpenUSD layers. Execute in web/usd/."""

from pxr import Usd, UsdGeom, UsdShade, Sdf, Gf
from pathlib import Path
import trimesh, numpy as np, fast_simplification as fs
from collections import defaultdict

dest = Path("../public/models")
dest.mkdir(parents=True, exist_ok=True)
sources = {"arm": "UR5e.usdc", "grip": "2F85.usdc", "vision": "D455.usdc"}


def export(out, parts):
    scene = trimesh.Scene()
    for name, ms in parts.items():
        m = trimesh.util.concatenate(ms)
        scene.add_geometry(m, node_name=name, geom_name=name)
    data = trimesh.exchange.gltf.export_glb(scene, include_normals=True)
    (dest / (out + ".glb")).write_bytes(data)
    print(
        out, len(parts), len(data), sum(len(m.faces) for m in scene.geometry.values())
    )


def refine(verts, faces, ratio):
    m = trimesh.Trimesh(verts, faces, process=False)
    m.remove_unreferenced_vertices()
    m.merge_vertices(digits_vertex=6)
    m.update_faces(m.nondegenerate_faces())
    if len(m.faces) > 650 and ratio < 1:
        vs, fc = fs.simplify(
            m.vertices.astype("float64"),
            m.faces.astype("int32"),
            target_reduction=1 - ratio,
            agg=4,
        )
        m = trimesh.Trimesh(vs, fc, process=False)
    m = trimesh.graph.smooth_shade(m, angle=0.56, facet_minarea=None)
    return m


for kind, file in sources.items():
    stage = Usd.Stage.Open(file)
    parts = defaultdict(list)
    for p in stage.Traverse():
        if p.IsA(UsdGeom.Mesh):
            m = UsdGeom.Mesh(p)
            vertices = np.array(m.GetPointsAttr().Get())
            indices = np.array(m.GetFaceVertexIndicesAttr().Get()).reshape(-1, 3)
            ratio = {"arm": 0.46, "grip": 0.42, "vision": 0.28}[kind]
            parts[p.GetName()].append(refine(vertices, indices, ratio))
    export(kind, parts)
# Rebuild the CC0 mesh by disconnected components, separate sliding parts and store an editable Y-up USD.
stage = Usd.Stage.CreateNew(str(Path("IMM250.usdc").resolve()))
root = UsdGeom.Xform.Define(stage, "/IMM250")
stage.SetDefaultPrim(root.GetPrim())
UsdGeom.SetStageMetersPerUnit(stage, 1.0)
UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
src = trimesh.load("imm.glb")
assert len(src.geometry) == 8 and abs(src.extents[0] - 8.7) < 0.02
for i, g in enumerate(src.geometry.values()):
    g.merge_vertices(merge_tex=True, merge_norm=True, digits_vertex=4)
    for j, part in enumerate(g.split(only_watertight=False)):
        if len(part.faces) < 3:
            continue
        role = {
            (4, 1): "MovingPlaten",
            (7, 0): "Guard",
            (2, 0): "Mould",
            (4, 5): "HMI",
            (1, 0): "HMI",
        }.get((i, j), "Static")
        path = f"/IMM250/{role}"
        UsdGeom.Xform.Define(stage, path)
        mesh = UsdGeom.Mesh.Define(stage, path + f"/Part{i}_{j}")
        mesh.CreatePointsAttr(part.vertices.astype("float32"))
        mesh.CreateFaceVertexCountsAttr([3] * len(part.faces))
        mesh.CreateFaceVertexIndicesAttr(part.faces.flatten().astype("int32"))
        mesh.CreateSubdivisionSchemeAttr("none")
        c = (
            np.array(
                [
                    (162, 171, 183),
                    (10, 16, 24),
                    (56, 62, 70),
                    (33, 46, 68),
                    (222, 222, 215),
                    (31, 34, 42),
                    (235, 157, 22),
                    (58, 74, 86),
                ][i]
            )
            / 255.0
        )
        mesh.CreateDisplayColorAttr([Gf.Vec3f(*c)])
stage.GetRootLayer().Save()
parts = defaultdict(list)
stage = Usd.Stage.Open("IMM250.usdc")
for p in stage.Traverse():
    if p.IsA(UsdGeom.Mesh):
        m = UsdGeom.Mesh(p)
        parts[p.GetName()].append(
            refine(
                np.array(m.GetPointsAttr().Get()),
                np.array(m.GetFaceVertexIndicesAttr().Get()).reshape(-1, 3),
                1,
            )
        )
export("imm", parts)

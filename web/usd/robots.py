"""Build published robot layers from the upstream ROS packages in inputs.json.
All coordinates in the USD layers are rest-space metres, with Z up.
"""

from collections import defaultdict
from pathlib import Path
from hashlib import sha256
import json
from urllib.request import urlopen

import collada
import numpy as np
import trimesh
from pxr import Usd, UsdGeom
from scipy.spatial.transform import Rotation

HERE = Path(__file__).resolve().parent


def inputs():
    path = HERE / ".source"
    for item in json.loads((HERE / "inputs.json").read_text()):
        dest = path / item["file"]
        if not dest.exists():
            with urlopen(item["url"], timeout=90) as response:
                source = response.read()
            if sha256(source).hexdigest() != item["sha256"]:
                raise ValueError(f"Check source revision for {dest.name}")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(source)
        if sha256(dest.read_bytes()).hexdigest() != item["sha256"]:
            raise ValueError(f"Local source changed: {dest}")
    return path


def rotation(x=0, y=0, z=0):
    return Rotation.from_euler("xyz", [x, y, z], degrees=True).as_matrix().round(12)


def meshes(file):
    for node in collada.Collada(str(file)).scene.objects("geometry"):
        for primitive in node.primitives():
            if hasattr(primitive, "triangleset"):
                primitive = primitive.triangleset()
            indices = primitive.vertex_index
            if indices.ndim == 2 and indices.shape[1] == 3:
                yield (
                    getattr(primitive.material, "name", None),
                    primitive.vertex.astype(float),
                    indices,
                )


def arm(src):
    # Compose the zero joint angles from default_kinematics.yaml with the
    # mesh offsets in visual_parameters.yaml for the UR5e.
    R0 = rotation(z=180)
    R1 = R0 @ rotation(90)
    R2 = R1 @ rotation(90)
    R3 = R2 @ rotation(90, 180, 180)
    links = [
        ("base", "base_link", [0, 0, 0], R0, (0, 0, 0), R0),
        ("shoulder", "shoulder_link", [0, 0, 0.1625], R0, (0, 0, 0), R0),
        (
            "upperarm",
            "upper_arm_link",
            [0, 0, 0.1625],
            R1,
            (0, 0, 0.138),
            rotation(90, 0, -90),
        ),
        (
            "forearm",
            "forearm_link",
            [0.425, 0, 0.1625],
            R1,
            (0, 0, 0.007),
            rotation(90, 0, -90),
        ),
        (
            "wrist1",
            "wrist_1_link",
            [0.8172, 0.1333, 0.1625],
            R1,
            (0, 0, -0.127),
            rotation(90),
        ),
        (
            "wrist2",
            "wrist_2_link",
            [0.8172, 0.1333, 0.0628],
            R2,
            (0, 0, -0.0997),
            rotation(),
        ),
        (
            "wrist3",
            "wrist_3_link",
            [0.8172, 0.2329, 0.0628],
            R3,
            (0, -0.0005, -0.0989),
            rotation(90),
        ),
    ]
    for file, link, origin, basis, offset, frame in links:
        for mat, v, f in meshes(src / "arm" / (file + ".dae")):
            yield link + "__" + mat, v @ (basis @ frame).T + basis @ offset + origin, f


def gripper(src):
    def elements(name):
        return meshes(src / "grip" / ("robotiq_arg2f_85_" + name + ".dae"))

    for _, v, f in elements("base_link"):
        yield "base_link__charcoal", v * 0.001, f
    # Absolute offsets in the right finger frame from robotiq_arg2f_85_model_macro.xacro.
    for prefix, rot in [("right", rotation()), ("left", rotation(z=180))]:
        for name, y, z in [
            ("outer_knuckle", 30.6011, 54.904),
            ("inner_knuckle", 12.7, 61.42),
            ("outer_finger", 62.1011, 50.804),
            ("inner_finger", 68.2011, 97.904),
            ("pad", 68.2011, 97.904),
        ]:
            part = "inner_finger" if name == "pad" else name
            mat = "alloy" if name.endswith("knuckle") else "charcoal"
            for _, v, f in elements(name):
                yield (
                    prefix + "_" + part + "__" + mat,
                    (v + [0, y, z]) @ rot.T * 0.001,
                    f,
                )


def camera(src):
    mesh = trimesh.load(src / "cam" / "d455.stl")
    yield "Case_back", mesh.vertices @ rotation(90, 0, 90).T * 0.001, mesh.faces
    face = trimesh.creation.box(extents=(0.00065, 0.113, 0.022))
    yield "Face", face.vertices + [0.00034, 0, 0], face.faces


def write_usd(file, parts):
    grouped = defaultdict(list)
    for name, verts, faces in parts:
        grouped[name].append(trimesh.Trimesh(verts, faces, process=False))
    stage = Usd.Stage.CreateNew(str(HERE / file))
    stage.SetDefaultPrim(UsdGeom.Xform.Define(stage, "/Equipment").GetPrim())
    UsdGeom.SetStageMetersPerUnit(stage, 1.0)
    UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.z)
    for name, pieces in grouped.items():
        m = trimesh.util.concatenate(pieces)
        prim = UsdGeom.Mesh.Define(stage, "/Equipment/" + name)
        prim.CreatePointsAttr(m.vertices.astype("float32"))
        prim.CreateFaceVertexCountsAttr([3] * len(m.faces))
        prim.CreateFaceVertexIndicesAttr(m.faces.flatten().astype("int32"))
        prim.CreateSubdivisionSchemeAttr(UsdGeom.Tokens.none)
    stage.GetRootLayer().Save()


if __name__ == "__main__":
    src = inputs()
    for name, build in [
        ("UR5e.usdc", arm),
        ("2F85.usdc", gripper),
        ("D455.usdc", camera),
    ]:
        write_usd(name, build(src))
        print(name)

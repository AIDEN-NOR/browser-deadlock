"""
Run headless from repo root:
  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/civilians.py

Sculpts 6 stylized 1949 Noir GLB models for Cursed Apple Living City:
  - assets/civilians/noir_man.glb      (tailored trenchcoat, lapels, belt, fedora hat, sculpted limbs)
  - assets/civilians/noir_police.glb   (1949 NYPD uniform, peaked cap, brass badge, belt & nightstick)
  - assets/civilians/noir_musician.glb (burgundy jazz blazer, porkpie hat, curved brass saxophone)
  - assets/civilians/noir_vendor.glb   (tweed vest, newsboy cap, newspaper satchel)
  - assets/civilians/noir_car_1949.glb (curved 1940s sedan, fenders, grille, whitewalls, glowing lamps)
  - assets/civilians/noir_cat.glb      (alley cat with arched back, pointed ears & upright tail)
"""

import math
from pathlib import Path
import bpy
from mathutils import Vector

OUT_DIR = Path("assets/civilians")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, hex_col, roughness=0.65, metallic=0.0, emissive=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    r = int(hex_col[0:2], 16) / 255.0
    g = int(hex_col[2:4], 16) / 255.0
    b = int(hex_col[4:6], 16) / 255.0
    # Convert sRGB to linear for Principled BSDF
    lin = lambda c: ((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92
    bsdf.inputs["Base Color"].default_value = (lin(r), lin(g), lin(b), 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emissive and "Emission Color" in bsdf.inputs:
        er = int(emissive[0:2], 16) / 255.0
        eg = int(emissive[2:4], 16) / 255.0
        eb = int(emissive[4:6], 16) / 255.0
        bsdf.inputs["Emission Color"].default_value = (lin(er), lin(eg), lin(eb), 1.0)
        bsdf.inputs["Emission Strength"].default_value = 2.8
    return mat


def add_lathe(name, mat, x, y, z, rings, depth=1.0, segs=16, axis=(0, 1, 0)):
    """Smooth revolved profile in game Y-up space converted to Blender Z-up."""
    q = Vector((0, 1, 0)).rotation_difference(Vector(axis))
    verts, faces = [], []
    for h, rad in rings:
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            p = q @ Vector((rad * math.cos(a), h, -depth * rad * math.sin(a)))
            verts.append((x + p.x, -z - p.z, y + p.y))
    for k in range(len(rings) - 1):
        for i in range(segs):
            a = k * segs + i
            b = k * segs + (i + 1) % segs
            faces.append((a, b, b + segs, a + segs))
    faces.append(tuple(reversed(range(0, segs))))
    faces.append(tuple(range((len(rings) - 1) * segs, len(rings) * segs)))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def add_tube(name, mat, pA, pB, rA, rB=None, segs=10):
    v = Vector(pB) - Vector(pA)
    if v.length < 1e-4:
        return None
    rB = rA if rB is None else rB
    return add_lathe(name, mat, pA[0], pA[1], pA[2], [(0.0, rA), (v.length, rB)], 1.0, segs, v)


def build_humanoid(role):
    clear_scene()

    # Role palettes (1949 Noir NYC)
    if role == "noir_police":
        m_coat = make_mat("Coat", "1e2b4a", 0.72)
        m_pants = make_mat("Pants", "161f36", 0.78)
        m_hat = make_mat("Hat", "182442", 0.68)
        m_accent = make_mat("Accent", "e0b84c", 0.25, 0.85)  # brass buttons & badge
        m_shirt = make_mat("Shirt", "c4d2e6", 0.80)
    elif role == "noir_musician":
        m_coat = make_mat("Coat", "541c28", 0.68)
        m_pants = make_mat("Pants", "1b1820", 0.75)
        m_hat = make_mat("Hat", "221c26", 0.65)
        m_accent = make_mat("Accent", "f0be48", 0.22, 0.90)  # brass saxophone
        m_shirt = make_mat("Shirt", "ece6d8", 0.82)
    elif role == "noir_vendor":
        m_coat = make_mat("Coat", "634229", 0.82)
        m_pants = make_mat("Pants", "2f2620", 0.82)
        m_hat = make_mat("Hat", "4c3b2c", 0.80)
        m_accent = make_mat("Accent", "d9cfb8", 0.85)  # newspapers
        m_shirt = make_mat("Shirt", "d8ccb4", 0.84)
    else:  # noir_man (classic detective/citizen trenchcoat)
        m_coat = make_mat("Coat", "3d3632", 0.78)
        m_pants = make_mat("Pants", "201e24", 0.80)
        m_hat = make_mat("Hat", "262120", 0.72)
        m_accent = make_mat("Accent", "c89c46", 0.30, 0.75)  # belt buckle & hat band
        m_shirt = make_mat("Shirt", "dfd8c8", 0.82)

    m_skin = make_mat("Skin", "d8a888", 0.72)
    m_leather = make_mat("Leather", "1a1412", 0.48)

    # 1. Legs & Polished 1940s Shoes
    for s in (-1, 1):
        lx = s * 0.115
        # Shoes
        add_lathe(f"Shoe_{s}", m_leather, lx, 0.0, 0.04, [(0.0, 0.068), (0.04, 0.072), (0.09, 0.056)], depth=1.55, segs=12)
        # Trousers (shin + thigh)
        add_lathe(f"Leg_{s}", m_pants, lx, 0.08, 0.0, [(0.0, 0.058), (0.36, 0.068), (0.72, 0.082)], depth=1.02, segs=12)

    # 2. Tailored 1949 Trenchcoat / Jacket with flared skirt & shoulders
    coat_bottom = 0.44 if role == "noir_man" else 0.66
    add_lathe(
        "CoatBody", m_coat, 0, 0, 0,
        [
            (coat_bottom, 0.255 if role == "noir_man" else 0.215),
            (0.76, 0.215),
            (0.96, 0.185),  # waist
            (1.22, 0.225),  # chest
            (1.38, 0.235),  # broad shoulders
            (1.45, 0.145),  # collar base
        ],
        depth=0.68, segs=18,
    )
    # Shirt V-neck + Collar
    add_lathe("ShirtCollar", m_shirt, 0, 1.32, 0.06, [(0.0, 0.08), (0.14, 0.09)], depth=0.7, segs=12)
    # Coat upturned collar
    add_lathe("Collar", m_coat, 0, 1.41, -0.01, [(0.0, 0.125), (0.08, 0.142)], depth=0.82, segs=16)
    # Belt & Brass Buckle
    add_lathe("Belt", m_leather, 0, 0.94, 0, [(0.0, 0.194), (0.055, 0.194)], depth=0.72, segs=18)
    add_lathe("Buckle", m_accent, 0, 0.945, 0.138, [(0.0, 0.032), (0.045, 0.032)], depth=0.4, segs=8)

    # 3. Sculpted Arms & Hands
    for s in (-1, 1):
        sh = (s * 0.225, 1.34, 0.0)
        if role == "noir_musician":
            el = (s * 0.24, 1.08, 0.10)
            ha = (s * 0.09, 1.12, 0.24)
        else:
            el = (s * 0.245, 1.07, -0.02)
            ha = (s * 0.22, 0.80, 0.04)
        add_tube(f"UpperArm_{s}", m_coat, sh, el, 0.068, 0.058, 12)
        add_tube(f"ForeArm_{s}", m_coat, el, ha, 0.056, 0.046, 12)
        add_lathe(f"Hand_{s}", m_skin, ha[0], ha[1] - 0.04, ha[2], [(0.0, 0.032), (0.04, 0.042), (0.08, 0.034)], depth=0.85, segs=10)

    # 4. Neck & Sculpted Head (jaw, cheeks, nose bridge)
    add_lathe("Neck", m_skin, 0, 1.43, 0.0, [(0.0, 0.064), (0.10, 0.058)], depth=0.95, segs=12)
    add_lathe(
        "Head", m_skin, 0, 1.50, 0.01,
        [(0.0, 0.048), (0.04, 0.085), (0.11, 0.105), (0.18, 0.102), (0.23, 0.068), (0.25, 0.02)],
        depth=1.08, segs=16,
    )
    add_lathe("Nose", m_skin, 0, 1.58, 0.112, [(0.0, 0.015), (0.035, 0.018), (0.05, 0.008)], depth=0.8, segs=8)

    # 5. Period 1949 Hat + Role Props
    if role == "noir_police":
        # Peaked NYPD cap + visor + brass chest badge
        add_lathe("CapCrown", m_hat, 0, 1.69, 0.0, [(0.0, 0.112), (0.05, 0.135), (0.10, 0.128), (0.12, 0.05)], depth=1.08, segs=18)
        add_lathe("CapVisor", m_leather, 0, 1.685, 0.085, [(0.0, 0.105), (0.018, 0.095)], depth=0.65, segs=14)
        add_lathe("Badge", m_accent, -0.09, 1.24, 0.145, [(0.0, 0.028), (0.035, 0.028)], depth=0.35, segs=10)
        add_tube("Nightstick", m_leather, (0.22, 0.92, 0.02), (0.25, 0.56, -0.04), 0.022, 0.020, 8)
    elif role == "noir_musician":
        # Porkpie jazz hat + curved brass saxophone
        add_lathe("HatBrim", m_hat, 0, 1.69, 0.0, [(0.0, 0.175), (0.02, 0.168)], depth=1.1, segs=20)
        add_lathe("HatCrown", m_hat, 0, 1.70, 0.0, [(0.0, 0.112), (0.08, 0.106), (0.09, 0.06)], depth=1.08, segs=18)
        add_lathe("HatBand", m_accent, 0, 1.71, 0.0, [(0.0, 0.115), (0.022, 0.115)], depth=1.09, segs=18)
        # Saxophone neck -> body -> upturned bell
        add_tube("SaxNeck", m_accent, (0.0, 1.54, 0.12), (0.04, 1.38, 0.24), 0.015, 0.022, 10)
        add_tube("SaxBody", m_accent, (0.04, 1.38, 0.24), (0.06, 0.96, 0.26), 0.026, 0.038, 12)
        add_tube("SaxBell", m_accent, (0.06, 0.96, 0.26), (0.10, 1.12, 0.34), 0.036, 0.088, 14)
    elif role == "noir_vendor":
        # Newsboy cap + stack of newspapers under arm
        add_lathe("NewsCap", m_hat, 0, 1.69, 0.01, [(0.0, 0.122), (0.055, 0.132), (0.09, 0.07)], depth=1.18, segs=16)
        add_lathe("PaperStack", m_accent, -0.22, 0.96, 0.06, [(0.0, 0.095), (0.16, 0.095)], depth=1.35, segs=8)
    else:
        # Classic 1949 Fedora with wide brim & ribbon
        add_lathe("FedoraBrim", m_hat, 0, 1.69, 0.01, [(0.0, 0.205), (0.022, 0.195)], depth=1.12, segs=22)
        add_lathe("FedoraCrown", m_hat, 0, 1.70, 0.0, [(0.0, 0.115), (0.09, 0.102), (0.13, 0.068)], depth=1.12, segs=18)
        add_lathe("FedoraBand", m_accent, 0, 1.71, 0.0, [(0.0, 0.118), (0.025, 0.116)], depth=1.12, segs=18)

    out_path = OUT_DIR / f"{role}.glb"
    bpy.ops.export_scene.gltf(filepath=str(out_path), export_format="GLB", export_apply=True)
    print(f"Exported {out_path}")


def build_car_1949():
    clear_scene()
    m_body = make_mat("CarBody", "202836", 0.28, 0.45)
    m_glass = make_mat("CarGlass", "1b2838", 0.12, 0.20)
    m_chrome = make_mat("Chrome", "cfd6de", 0.18, 0.92)
    m_tire = make_mat("Tire", "121214", 0.85)
    m_whitewall = make_mat("Whitewall", "dedad0", 0.65)
    m_head = make_mat("Headlight", "fff2cc", 0.1, 0.0, emissive="ffe6a3")
    m_tail = make_mat("Taillight", "ff2820", 0.2, 0.0, emissive="ff2018")

    # Lower rounded chassis & hood
    add_lathe("CarLower", m_body, 0, 0.56, -2.0, [(0.0, 0.62), (0.35, 0.82), (3.6, 0.84), (4.0, 0.60)], depth=0.44, segs=18, axis=(0, 0, 1))
    # Streamlined 1940s curved cabin roof
    add_lathe("CarCabin", m_glass, 0, 1.02, -1.15, [(0.0, 0.46), (0.35, 0.70), (1.75, 0.70), (2.15, 0.42)], depth=0.52, segs=18, axis=(0, 0, 1))
    # Chrome bumpers front & rear
    add_tube("FrontBumper", m_chrome, (-0.82, 0.36, 2.08), (0.82, 0.36, 2.08), 0.075, 0.075, 10)
    add_tube("RearBumper", m_chrome, (-0.82, 0.36, -2.08), (0.82, 0.36, -2.08), 0.075, 0.075, 10)
    # Radiator grille
    for gx in (-0.36, -0.18, 0.0, 0.18, 0.36):
        add_tube(f"Grille_{gx}", m_chrome, (gx, 0.42, 2.02), (gx, 0.82, 1.98), 0.025, 0.025, 8)
    # 4 Wheels with 1949 whitewall rings & chrome hubcaps
    for sx in (-0.84, 0.84):
        for sz in (-1.28, 1.28):
            add_lathe(f"Tire_{sx}_{sz}", m_tire, sx, 0.34, sz, [(-0.14, 0.34), (0.14, 0.34)], depth=1.0, segs=16, axis=(1, 0, 0))
            add_lathe(f"WW_{sx}_{sz}", m_whitewall, sx + (0.04 if sx > 0 else -0.04), 0.34, sz, [(-0.11, 0.24), (0.11, 0.24)], depth=1.0, segs=16, axis=(1, 0, 0))
            add_lathe(f"Hub_{sx}_{sz}", m_chrome, sx + (0.06 if sx > 0 else -0.06), 0.34, sz, [(-0.10, 0.13), (0.10, 0.13)], depth=1.0, segs=12, axis=(1, 0, 0))
    # Headlights & Taillights
    for sx in (-0.58, 0.58):
        add_lathe(f"Head_{sx}", m_head, sx, 0.68, 1.96, [(0.0, 0.12), (0.10, 0.10)], depth=1.0, segs=12, axis=(0, 0, 1))
        add_lathe(f"Tail_{sx}", m_tail, sx, 0.62, -1.98, [(0.0, 0.09), (0.08, 0.07)], depth=1.0, segs=10, axis=(0, 0, -1))

    out_path = OUT_DIR / "noir_car_1949.glb"
    bpy.ops.export_scene.gltf(filepath=str(out_path), export_format="GLB", export_apply=True)
    print(f"Exported {out_path}")


def build_cat():
    clear_scene()
    m_fur = make_mat("CatFur", "18161c", 0.85)
    m_eye = make_mat("CatEye", "e8d448", 0.1, 0.0, emissive="ffe84a")
    add_lathe("CatBody", m_fur, 0, 0.22, -0.22, [(0.0, 0.06), (0.12, 0.10), (0.36, 0.095), (0.44, 0.06)], depth=0.95, segs=12, axis=(0, 0, 1))
    add_lathe("CatHead", m_fur, 0, 0.30, 0.24, [(0.0, 0.06), (0.07, 0.082), (0.14, 0.04)], depth=1.0, segs=12)
    for sx in (-0.055, 0.055):
        add_tube(f"Ear_{sx}", m_fur, (sx, 0.38, 0.24), (sx * 1.15, 0.47, 0.24), 0.028, 0.005, 6)
        add_lathe(f"Eye_{sx}", m_eye, sx * 0.65, 0.35, 0.315, [(0.0, 0.012), (0.015, 0.008)], depth=1.0, segs=8)
        for sz in (-0.14, 0.14):
            add_tube(f"Leg_{sx}_{sz}", m_fur, (sx, 0.20, sz), (sx, 0.0, sz), 0.026, 0.022, 8)
    add_tube("Tail1", m_fur, (0, 0.24, -0.20), (0, 0.44, -0.28), 0.024, 0.018, 8)
    add_tube("Tail2", m_fur, (0, 0.44, -0.28), (0, 0.56, -0.22), 0.018, 0.012, 8)

    out_path = OUT_DIR / "noir_cat.glb"
    bpy.ops.export_scene.gltf(filepath=str(out_path), export_format="GLB", export_apply=True)
    print(f"Exported {out_path}")


if __name__ == "__main__":
    for r in ("noir_man", "noir_police", "noir_musician", "noir_vendor"):
        build_humanoid(r)
    build_car_1949()
    build_cat()
    print("ALL 6 NOIR CIVILIAN GLB MODELS GENERATED!")

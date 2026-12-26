"""
零第三方依赖的 .glb 骨骼/包围盒/面数/表情变形检查工具 (V2 升级版)
用法: python scripts/inspect_glb.py public/models/office-girl-rigged.glb
"""

from __future__ import annotations

import json
import re
import struct
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ROLE_PATTERNS: Dict[str, List[str]] = {
    "hips": [r"hips?$", r"pelvis$"],
    "spine": [r"spine\d*$", r"torso$"],
    "chest": [r"upperchest$", r"chest$", r"spine2$"],
    "neck": [r"neck\d*$"],
    "head": [r"head$"],
    "leftUpLeg": [r"leftupleg$", r"thigh[._-]?l$", r"l[._-]?thigh$", r"leftthigh$"],
    "rightUpLeg": [r"rightupleg$", r"thigh[._-]?r$", r"r[._-]?thigh$", r"rightthigh$"],
    "leftLeg": [r"leftleg$", r"calf[._-]?l$", r"shin[._-]?l$", r"leftshin$", r"l[._-]?calf$"],
    "rightLeg": [r"rightleg$", r"calf[._-]?r$", r"shin[._-]?r$", r"rightshin$", r"r[._-]?calf$"],
    "leftFoot": [r"leftfoot$", r"foot[._-]?l$", r"l[._-]?foot$", r"ankle[._-]?l$", r"leftankle$"],
    "rightFoot": [r"rightfoot$", r"foot[._-]?r$", r"r[._-]?foot$", r"ankle[._-]?r$", r"rightankle$"],
    "leftToeBase": [r"lefttoebase$", r"lefttoe$", r"toe[._-]?l$", r"l[._-]?toe$"],
    "rightToeBase": [r"righttoebase$", r"righttoe$", r"toe[._-]?r$", r"r[._-]?toe$"],
    "leftUpperArm": [r"leftupperarm$", r"leftarm$", r"upperarm[._-]?l$", r"arm[._-]?l$"],
    "rightUpperArm": [r"rightupperarm$", r"rightarm$", r"upperarm[._-]?r$", r"arm[._-]?r$"],
    "leftForeArm": [r"leftforearm$", r"forearm[._-]?l$", r"lowerarm[._-]?l$"],
    "rightForeArm": [r"rightforearm$", r"forearm[._-]?r$", r"lowerarm[._-]?r$"],
}


def normalize_bone(name: str) -> str:
    s = name.lower()
    s = re.sub(r"^mixamorig\d*[:_.-]?", "", s)
    s = re.sub(r"^armature[:_.-]?", "", s)
    s = re.sub(r"^bip\d*[:_.-]?", "", s)
    s = s.replace(" ", "")
    return s


def match_roles(bone_names: List[str]) -> Dict[str, Optional[str]]:
    result: Dict[str, Optional[str]] = {k: None for k in ROLE_PATTERNS}
    for role, patterns in ROLE_PATTERNS.items():
        for raw in bone_names:
            norm = normalize_bone(raw)
            if any(re.search(pat, norm) for pat in patterns):
                result[role] = raw
                break
    return result


def read_glb_json(path: Path) -> Tuple[int, dict]:
    raw = path.read_bytes()
    if len(raw) < 20:
        raise ValueError("File is too small to be a valid GLB.")
    magic, version, length = struct.unpack_from("<III", raw, 0)
    if magic != 0x46546C67:
        raise ValueError(f"Invalid GLB magic: 0x{magic:08X}")
    if version != 2:
        raise ValueError(f"Unsupported glTF version: {version}")
    chunk_len, chunk_type = struct.unpack_from("<II", raw, 12)
    if chunk_type != 0x4E4F534A:
        raise ValueError("First GLB chunk is not JSON.")
    json_str = raw[20 : 20 + chunk_len].decode("utf-8")
    return length, json.loads(json_str)


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/inspect_glb.py <path-to-model.glb>")
        sys.exit(1)

    path = Path(sys.argv[1])
    if not path.exists():
        print(f"[ERR] File not found: {path}")
        sys.exit(1)

    total_len, gltf = read_glb_json(path)
    size_mb = total_len / (1024 * 1024)
    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    skins = gltf.get("skins", [])
    materials = gltf.get("materials", [])
    accessors = gltf.get("accessors", [])

    skinned_count = sum(1 for n in nodes if "mesh" in n and "skin" in n)
    joint_indices = []
    for s in skins:
        joint_indices.extend(s.get("joints", []))
    seen = set()
    bone_names: List[str] = []
    for ji in joint_indices:
        if ji not in seen and 0 <= ji < len(nodes):
            seen.add(ji)
            bone_names.append(nodes[ji].get("name", f"Joint_{ji}"))

    morph_names: List[str] = []
    total_verts = 0
    total_tris = 0
    for m in meshes:
        extras = m.get("extras", {})
        for tn in extras.get("targetNames", []):
            if tn not in morph_names:
                morph_names.append(tn)
        for prim in m.get("primitives", []):
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is not None and pos_idx < len(accessors):
                total_verts += int(accessors[pos_idx].get("count", 0))
            ind_idx = prim.get("indices")
            if ind_idx is not None and ind_idx < len(accessors):
                total_tris += int(accessors[ind_idx].get("count", 0)) // 3

    bmin = [float("inf"), float("inf"), float("inf")]
    bmax = [float("-inf"), float("-inf"), float("-inf")]
    for m in meshes:
        for prim in m.get("primitives", []):
            pos_acc_idx = prim.get("attributes", {}).get("POSITION")
            if pos_acc_idx is None or pos_acc_idx >= len(accessors):
                continue
            acc = accessors[pos_acc_idx]
            mn, mx = acc.get("min"), acc.get("max")
            if mn and mx and len(mn) == 3 and len(mx) == 3:
                for i in range(3):
                    bmin[i] = min(bmin[i], float(mn[i]))
                    bmax[i] = max(bmax[i], float(mx[i]))

    print(f"=== GLB Inspector V2: {path} ===")
    print(f"Size       : {total_len / 1024:.1f} KB ({size_mb:.2f} MB)")
    print(f"Generator  : {gltf.get('asset', {}).get('generator', 'unknown')}")
    print(f"Meshes     : {len(meshes)} (SkinnedMesh nodes: {skinned_count})")
    print(f"Geometry   : {total_verts:,} vertices / {total_tris:,} triangles")
    print(f"Materials  : {len(materials)}")
    print(f"Joints     : {len(bone_names)}")
    if bone_names:
        print("  Names    :", ", ".join(bone_names))

    roles = match_roles(bone_names)
    print("\n--- Auto-Matched Rig Roles ---")
    for role, bname in roles.items():
        mark = "[OK]" if bname else "[--]"
        print(f"  {mark} {role:<14}: {bname or '(not found)'}")

    print("\n--- Morph Targets (BlendShapes) ---")
    print(" ", ", ".join(morph_names) if morph_names else "(none)")

    # Health warnings
    warnings: List[str] = []
    if len(bone_names) == 0:
        warnings.append("Static unrigged mesh (Joints == 0): cannot animate ankle, neck, spine, or arms. Rig via Mixamo/Tripo3D/Meshy/Blender first.")
    elif not roles.get("neck") and not roles.get("head"):
        warnings.append("Missing Neck/Head bone: neck exercise animation will not move the head.")
    if total_tris > 100_000:
        warnings.append(f"High poly count ({total_tris:,} tris > 100,000): decimate to <=50,000 tris for smooth headless Chromium WebGL rendering.")
    if size_mb > 15.0:
        warnings.append(f"Large GLB size ({size_mb:.2f} MB > 15 MB): compress textures/geometry before placing in public/models/.")

    if warnings:
        print("\n--- Health Warnings ---")
        for w in warnings:
            print(f"  [WARN] {w}")
    else:
        print("\n--- Health Check ---")
        print("  [OK] Ready for Remotion @remotion/three deterministic rendering!")

    if bmin[0] < float("inf"):
        w = bmax[0] - bmin[0]
        h = bmax[1] - bmin[1]
        d = bmax[2] - bmin[2]
        suggested_scale = round(1.88 / max(h, 1e-4), 3)
        suggested_offset_y = round(-bmin[1] * suggested_scale, 3)
        print("\n--- Bounding Box ---")
        print(f"  min (x,y,z): {[round(x, 3) for x in bmin]}")
        print(f"  max (x,y,z): {[round(x, 3) for x in bmax]}")
        print(f"  size (WxHxD): {w:.3f} x {h:.3f} x {d:.3f}")
        print(f"  Suggested glbScale  : {suggested_scale}  (target seated height ~1.88)")
        print(f"  Suggested glbOffsetY: {suggested_offset_y}  (aligns min.y to y=0.0)")


if __name__ == "__main__":
    main()

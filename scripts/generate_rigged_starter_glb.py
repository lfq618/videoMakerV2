"""
生成程序化 Q 版「打工人女孩」骨骼蒙皮 .glb 模型 (glTF 2.0)
输出: public/models/office-girl.glb

设计规范（与 Mixamo / Tripo3D / Meshy / Blender 完全一致）:
- 朝向: +Z 为正前方，+Y 为向上，+X 为角色解剖学左侧，-X 为右侧
- 脚底: 两只小白鞋鞋底稳稳贴在 y = 0.0
- 骨骼: Hips -> Spine -> Chest -> Neck -> Head (+ Left/Right UpperArm -> ForeArm)
              -> LeftUpLeg -> LeftLeg -> LeftFoot -> LeftToeBase
              -> RightUpLeg -> RightLeg -> RightFoot -> RightToeBase
- 蒙皮重点: 喇叭裤脚与脚踝、鞋口采用余弦平滑权重过渡，确保勾脚时鞋与裤管自然连贯、绝不断裂
- 表情变形 (Morph Targets): FaceExpr 网格含 mouthSmile / browFocus，方便驱动 LV.02/LV.03/结算表情
"""

from __future__ import annotations

import io
import json
import math
import struct
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = REPO_ROOT / "public" / "models" / "office-girl-rigged.glb"


# ---------------------------------------------------------------------------
# 骨骼定义（世界坐标，全部使用单位旋转 [0,0,0,1] 与单位缩放 [1,1,1]）
# ---------------------------------------------------------------------------
@dataclass
class JointDef:
    name: str
    parent: Optional[str]
    world_pos: Tuple[float, float, float]


JOINTS: List[JointDef] = [
    JointDef("Hips", None, (0.0, 0.78, -0.08)),
    JointDef("Spine", "Hips", (0.0, 0.94, -0.09)),
    JointDef("Chest", "Spine", (0.0, 1.12, -0.09)),
    JointDef("Neck", "Chest", (0.0, 1.29, -0.07)),
    JointDef("Head", "Neck", (0.0, 1.44, -0.05)),
    JointDef("LeftUpperArm", "Chest", (0.21, 1.21, -0.08)),
    JointDef("LeftForeArm", "LeftUpperArm", (0.28, 1.02, 0.08)),
    JointDef("RightUpperArm", "Chest", (-0.21, 1.21, -0.08)),
    JointDef("RightForeArm", "RightUpperArm", (-0.28, 1.02, 0.08)),
    # 坐姿自然前后微微错开，确保 3/4 视角下左右双脚完全分离不遮挡
    JointDef("LeftUpLeg", "Hips", (0.145, 0.76, -0.02)),
    JointDef("LeftLeg", "LeftUpLeg", (0.155, 0.56, 0.36)),
    JointDef("LeftFoot", "LeftLeg", (0.16, 0.075, 0.52)),
    JointDef("LeftToeBase", "LeftFoot", (0.16, 0.045, 0.74)),
    JointDef("RightUpLeg", "Hips", (-0.145, 0.76, -0.02)),
    JointDef("RightLeg", "RightUpLeg", (-0.165, 0.56, 0.42)),
    JointDef("RightFoot", "RightLeg", (-0.17, 0.075, 0.64)),
    JointDef("RightToeBase", "RightFoot", (-0.17, 0.045, 0.86)),
]

JOINT_INDEX: Dict[str, int] = {j.name: i for i, j in enumerate(JOINTS)}
JOINT_POS: Dict[str, np.ndarray] = {
    j.name: np.array(j.world_pos, dtype=np.float32) for j in JOINTS
}


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 == edge0:
        return 0.0 if x < edge0 else 1.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def cos_blend(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 0.5 - 0.5 * math.cos(math.pi * t)


def normalize_weights(pairs: List[Tuple[int, float]]) -> Tuple[List[int], List[float]]:
    filtered = [(int(j), float(w)) for j, w in pairs if w > 1e-5]
    if not filtered:
        return [0, 0, 0, 0], [1.0, 0.0, 0.0, 0.0]
    filtered.sort(key=lambda x: x[1], reverse=True)
    filtered = filtered[:4]
    total = sum(w for _, w in filtered)
    if total <= 1e-8:
        return [filtered[0][0], 0, 0, 0], [1.0, 0.0, 0.0, 0.0]
    js = [j for j, _ in filtered]
    ws = [w / total for _, w in filtered]
    while len(js) < 4:
        js.append(0)
        ws.append(0.0)
    return js, ws


def rigid_weight(joint_name: str):
    idx = JOINT_INDEX[joint_name]
    return lambda p: ([idx, 0, 0, 0], [1.0, 0.0, 0.0, 0.0])


# ---------------------------------------------------------------------------
# 几何构建器
# ---------------------------------------------------------------------------
@dataclass
class PrimitiveData:
    positions: List[np.ndarray] = field(default_factory=list)
    normals: List[np.ndarray] = field(default_factory=list)
    uvs: List[np.ndarray] = field(default_factory=list)
    joints: List[List[int]] = field(default_factory=list)
    weights: List[List[float]] = field(default_factory=list)
    indices: List[int] = field(default_factory=list)
    material: str = ""
    morph_deltas: Dict[str, List[np.ndarray]] = field(default_factory=dict)

    def add_vertex(
        self,
        pos: Sequence[float],
        nrm: Sequence[float],
        uv: Sequence[float],
        j4: List[int],
        w4: List[float],
        deltas: Optional[Dict[str, Sequence[float]]] = None,
    ) -> int:
        idx = len(self.positions)
        p = np.array(pos, dtype=np.float32)
        n = np.array(nrm, dtype=np.float32)
        ln = float(np.linalg.norm(n))
        if ln > 1e-8:
            n = n / ln
        else:
            n = np.array([0.0, 1.0, 0.0], dtype=np.float32)
        self.positions.append(p)
        self.normals.append(n)
        self.uvs.append(np.array(uv, dtype=np.float32))
        self.joints.append(j4)
        self.weights.append(w4)
        if self.morph_deltas:
            for name, arr in self.morph_deltas.items():
                if deltas and name in deltas:
                    arr.append(np.array(deltas[name], dtype=np.float32))
                else:
                    arr.append(np.zeros(3, dtype=np.float32))
        return idx

    def ensure_morph_target(self, name: str) -> None:
        if name not in self.morph_deltas:
            self.morph_deltas[name] = [
                np.zeros(3, dtype=np.float32) for _ in range(len(self.positions))
            ]

    def add_tri(self, a: int, b: int, c: int, flip_check_outward: bool = False) -> None:
        if flip_check_outward:
            pa, pb, pc = self.positions[a], self.positions[b], self.positions[c]
            fn = np.cross(pb - pa, pc - pa)
            avg_n = self.normals[a] + self.normals[b] + self.normals[c]
            if float(np.dot(fn, avg_n)) < 0.0:
                b, c = c, b
        self.indices.extend([a, b, c])


def add_ellipsoid(
    prim: PrimitiveData,
    center: Sequence[float],
    radii: Sequence[float],
    weight_fn,
    u_segs: int = 24,
    v_segs: int = 16,
    rot_euler: Optional[Sequence[float]] = None,
    uv_front_planar: bool = False,
    hemi_v_min: float = 0.0,
    hemi_v_max: float = 1.0,
    cap_poles: bool = False,
) -> None:
    cx, cy, cz = center
    rx, ry, rz = radii
    rot = euler_xyz_matrix(rot_euler) if rot_euler is not None else np.eye(3, dtype=np.float32)
    base = len(prim.positions)
    ctr = np.array([cx, cy, cz], dtype=np.float32)

    for iv in range(v_segs + 1):
        vf = hemi_v_min + (hemi_v_max - hemi_v_min) * (iv / v_segs)
        theta = vf * math.pi  # 0=top (+Y), pi=bottom (-Y)
        st = math.sin(theta)
        ct = math.cos(theta)
        for iu in range(u_segs + 1):
            uf = iu / u_segs
            # phi=0 faces +Z, sweeps toward +X then -Z then -X
            phi = (uf - 0.5) * 2.0 * math.pi
            sp = math.sin(phi)
            cp = math.cos(phi)
            local = np.array([rx * st * sp, ry * ct, rz * st * cp], dtype=np.float32)
            local_n = np.array(
                [st * sp / max(rx, 1e-4), ct / max(ry, 1e-4), st * cp / max(rz, 1e-4)],
                dtype=np.float32,
            )
            world = ctr + rot @ local
            wn = rot @ local_n
            if uv_front_planar:
                # 前半球 (+Z) 映射到 [0..1, 0..1]，便于绘制清晰五官
                u_tex = 0.5 + 0.5 * (local[0] / max(rx, 1e-4))
                v_tex = 0.5 - 0.5 * (local[1] / max(ry, 1e-4))
                uv = (max(0.0, min(1.0, u_tex)), max(0.0, min(1.0, v_tex)))
            else:
                uv = (uf, vf)
            j4, w4 = weight_fn(world)
            prim.add_vertex(world, wn, uv, j4, w4)

    stride = u_segs + 1
    for iv in range(v_segs):
        for iu in range(u_segs):
            a = base + iv * stride + iu
            b = base + iv * stride + iu + 1
            c = base + (iv + 1) * stride + iu
            d = base + (iv + 1) * stride + iu + 1
            if iv > 0 or hemi_v_min > 0.0:
                prim.add_tri(a, c, b, flip_check_outward=True)
            if iv < v_segs - 1 or hemi_v_max < 1.0:
                prim.add_tri(b, c, d, flip_check_outward=True)

    if cap_poles and hemi_v_max < 1.0:
        ring_y = ct * ry
        ring_ctr = ctr + rot @ np.array([0.0, ring_y, 0.0], dtype=np.float32)
        wn = rot @ np.array([0.0, -1.0, 0.0], dtype=np.float32)
        j4, w4 = weight_fn(ring_ctr)
        c_idx = prim.add_vertex(ring_ctr, wn, (0.5, 0.5), j4, w4)
        row = base + v_segs * stride
        for iu in range(u_segs):
            prim.add_tri(c_idx, row + iu + 1, row + iu, flip_check_outward=True)


def add_rounded_box(
    prim: PrimitiveData,
    center: Sequence[float],
    half_extents: Sequence[float],
    weight_fn,
    rot_euler: Optional[Sequence[float]] = None,
    bevel: float = 0.02,
    segs: int = 3,
) -> None:
    """用细分平滑长方体（超椭球倒角近似）构建干净的圆润道具与鞋底"""
    hx, hy, hz = half_extents
    rot = euler_xyz_matrix(rot_euler) if rot_euler is not None else np.eye(3, dtype=np.float32)
    ctr = np.array(center, dtype=np.float32)

    u_segs = max(12, segs * 6)
    v_segs = max(8, segs * 4)
    p_exp = max(0.18, min(0.65, bevel / max(min(hx, hy, hz), 1e-4) * 1.4))

    def spow(val: float, e: float) -> float:
        return math.copysign(abs(val) ** e, val)

    base = len(prim.positions)
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        theta = vf * math.pi
        st, ct = math.sin(theta), math.cos(theta)
        for iu in range(u_segs + 1):
            uf = iu / u_segs
            phi = (uf - 0.5) * 2.0 * math.pi
            sp, cp = math.sin(phi), math.cos(phi)
            local = np.array(
                [
                    hx * spow(st * sp, p_exp),
                    hy * spow(ct, p_exp),
                    hz * spow(st * cp, p_exp),
                ],
                dtype=np.float32,
            )
            world = ctr + rot @ local
            ln = np.array(
                [st * sp / max(hx, 1e-4), ct / max(hy, 1e-4), st * cp / max(hz, 1e-4)],
                dtype=np.float32,
            )
            wn = rot @ ln
            j4, w4 = weight_fn(world)
            prim.add_vertex(world, wn, (uf, vf), j4, w4)

    stride = u_segs + 1
    for iv in range(v_segs):
        for iu in range(u_segs):
            a = base + iv * stride + iu
            b = base + iv * stride + iu + 1
            c = base + (iv + 1) * stride + iu
            d = base + (iv + 1) * stride + iu + 1
            prim.add_tri(a, c, b, flip_check_outward=True)
            prim.add_tri(b, c, d, flip_check_outward=True)


def add_lofted_tube(
    prim: PrimitiveData,
    rings: List[Tuple[np.ndarray, float, float, Optional[np.ndarray]]],
    weight_fn,
    radial_segs: int = 24,
    cap_start: bool = False,
    cap_end: bool = False,
    uv_v_range: Tuple[float, float] = (0.0, 1.0),
) -> None:
    """
    沿中心线环列表放样平滑管体。
    每个 ring 为 (center, rx, rz, optional_forward_hint)
    """
    n_rings = len(rings)
    centers = [np.array(r[0], dtype=np.float32) for r in rings]
    rxs = [float(r[1]) for r in rings]
    rzs = [float(r[2]) for r in rings]

    # 计算平滑切向与平行传输标架
    tangents: List[np.ndarray] = []
    for i in range(n_rings):
        if i == 0:
            t = centers[1] - centers[0]
        elif i == n_rings - 1:
            t = centers[-1] - centers[-2]
        else:
            t = centers[i + 1] - centers[i - 1]
        lt = float(np.linalg.norm(t))
        tangents.append(t / lt if lt > 1e-6 else np.array([0.0, -1.0, 0.0], dtype=np.float32))

    # 初始 right 轴尽量靠近 +X
    right = np.array([1.0, 0.0, 0.0], dtype=np.float32)
    base = len(prim.positions)

    for i in range(n_rings):
        t = tangents[i]
        # 投影保持 right 与 t 正交
        r = right - np.dot(right, t) * t
        lr = float(np.linalg.norm(r))
        if lr < 1e-4:
            r = np.cross(np.array([0.0, 0.0, 1.0], dtype=np.float32), t)
            lr = float(np.linalg.norm(r))
        r = r / max(lr, 1e-6)
        right = r
        fwd = np.cross(t, r)
        fwd = fwd / max(float(np.linalg.norm(fwd)), 1e-6)
        # 保持 fwd 尽量朝向 +Z 方便椭圆长短轴一致
        if float(fwd[2]) < 0.0:
            fwd = -fwd

        vf = uv_v_range[0] + (uv_v_range[1] - uv_v_range[0]) * (i / max(1, n_rings - 1))
        for j in range(radial_segs + 1):
            uf = j / radial_segs
            ang = uf * 2.0 * math.pi
            ca, sa = math.cos(ang), math.sin(ang)
            offset = r * (rxs[i] * ca) + fwd * (rzs[i] * sa)
            pos = centers[i] + offset
            # 外法线
            n_dir = r * (ca / max(rxs[i], 1e-4)) + fwd * (sa / max(rzs[i], 1e-4))
            j4, w4 = weight_fn(pos)
            prim.add_vertex(pos, n_dir, (uf, vf), j4, w4)

    stride = radial_segs + 1
    for i in range(n_rings - 1):
        for j in range(radial_segs):
            a = base + i * stride + j
            b = base + i * stride + j + 1
            c = base + (i + 1) * stride + j
            d = base + (i + 1) * stride + j + 1
            prim.add_tri(a, c, b, flip_check_outward=True)
            prim.add_tri(b, c, d, flip_check_outward=True)

    if cap_start:
        j4, w4 = weight_fn(centers[0])
        c_idx = prim.add_vertex(centers[0], -tangents[0], (0.5, 0.5), j4, w4)
        for j in range(radial_segs):
            prim.add_tri(c_idx, base + j, base + j + 1, flip_check_outward=True)

    if cap_end:
        j4, w4 = weight_fn(centers[-1])
        row = base + (n_rings - 1) * stride
        c_idx = prim.add_vertex(centers[-1], tangents[-1], (0.5, 0.5), j4, w4)
        for j in range(radial_segs):
            prim.add_tri(c_idx, row + j + 1, row + j, flip_check_outward=True)


def add_capsule_between(
    prim: PrimitiveData,
    p0: Sequence[float],
    p1: Sequence[float],
    r0: float,
    r1: float,
    weight_fn,
    radial_segs: int = 18,
    rings: int = 8,
) -> None:
    a = np.array(p0, dtype=np.float32)
    b = np.array(p1, dtype=np.float32)
    axis = b - a
    length = float(np.linalg.norm(axis))
    if length < 1e-5:
        add_ellipsoid(prim, a, (r0, r0, r0), weight_fn, u_segs=radial_segs, v_segs=10)
        return
    t = axis / length
    # 沿线段放样 + 两端圆头
    tube_rings = []
    for i in range(rings + 1):
        s = i / rings
        pos = a + axis * s
        rad = r0 + (r1 - r0) * s
        tube_rings.append((pos, rad, rad, None))
    add_lofted_tube(prim, tube_rings, weight_fn, radial_segs=radial_segs)
    add_ellipsoid(prim, a, (r0, r0, r0), weight_fn, u_segs=radial_segs, v_segs=8)
    add_ellipsoid(prim, b, (r1, r1, r1), weight_fn, u_segs=radial_segs, v_segs=8)


def add_flat_arc_tube(
    prim: PrimitiveData,
    points: List[Tuple[float, float, float]],
    radius: float,
    weight_fn,
    radial_segs: int = 12,
    cap: bool = True,
) -> None:
    rings = [(np.array(pt, dtype=np.float32), radius, radius, None) for pt in points]
    add_lofted_tube(prim, rings, weight_fn, radial_segs=radial_segs, cap_start=cap, cap_end=cap)


def euler_xyz_matrix(euler: Sequence[float]) -> np.ndarray:
    rx, ry, rz = euler
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    mx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], dtype=np.float32)
    my = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], dtype=np.float32)
    mz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], dtype=np.float32)
    return mz @ my @ mx


# ---------------------------------------------------------------------------
# 程序化 PIL PBR 贴图生成
# ---------------------------------------------------------------------------
def load_cn_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\msyhbd.ttc",
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
    ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def png_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def make_face_texture() -> bytes:
    """512x512 盲盒风可爱少女正脸贴图（含柔雾腮红、水灵大眼、高光、小鼻尖）"""
    size = 512
    img = Image.new("RGBA", (size, size), (249, 213, 194, 255))
    draw = ImageDraw.Draw(img, "RGBA")

    # 柔和面部立体红润底妆
    for r in range(140, 10, -6):
        alpha = int(12 * (1 - r / 140))
        draw.ellipse((115 - r // 2, 300 - r // 3, 115 + r // 2, 300 + r // 3), fill=(244, 128, 148, alpha))
        draw.ellipse((397 - r // 2, 300 - r // 3, 397 + r // 2, 300 + r // 3), fill=(244, 128, 148, alpha))

    # 眼下轻微呆萌倦意卧蚕阴影（很淡，保留可爱盲盒感）
    draw.arc((112, 240, 210, 290), start=15, end=165, fill=(214, 152, 138, 110), width=4)
    draw.arc((302, 240, 400, 290), start=15, end=165, fill=(214, 152, 138, 110), width=4)

    # 温柔棕色眉毛
    draw.arc((106, 178, 212, 224), start=200, end=340, fill=(68, 44, 38, 230), width=9)
    draw.arc((300, 178, 406, 224), start=200, end=340, fill=(68, 44, 38, 230), width=9)

    # 大眼睛（眼白 -> 暖棕渐变虹膜 -> 瞳孔 -> 双高光 -> 粗上睫毛）
    for cx in (160, 352):
        cy = 246
        # 眼白
        draw.ellipse((cx - 46, cy - 34, cx + 46, cy + 34), fill=(252, 248, 246, 255))
        # 深棕外圈虹膜
        draw.ellipse((cx - 32, cy - 30, cx + 32, cy + 31), fill=(72, 38, 34, 255))
        # 暖琥珀内虹膜
        draw.ellipse((cx - 24, cy - 16, cx + 24, cy + 25), fill=(138, 76, 58, 255))
        # 深瞳孔
        draw.ellipse((cx - 15, cy - 15, cx + 15, cy + 16), fill=(32, 18, 20, 255))
        # 亮高光
        draw.ellipse((cx - 18, cy - 22, cx - 2, cy - 6), fill=(255, 255, 255, 245))
        draw.ellipse((cx + 8, cy + 6, cx + 18, cy + 16), fill=(255, 244, 240, 210))
        # 粗上眼线与微微下垂眼尾睫毛
        draw.arc((cx - 50, cy - 38, cx + 50, cy + 32), start=188, end=354, fill=(38, 22, 22, 255), width=13)
        draw.arc((cx - 48, cy - 33, cx + 48, cy + 36), start=22, end=158, fill=(130, 82, 74, 150), width=4)

    # 精致粉红腮红高光
    draw.ellipse((96, 290, 174, 324), fill=(248, 146, 162, 108))
    draw.ellipse((338, 290, 416, 324), fill=(248, 146, 162, 108))

    # 小巧鼻尖点影
    draw.ellipse((248, 298, 264, 307), fill=(224, 168, 152, 185))

    return png_bytes(img)


def make_sleepmask_texture() -> bytes:
    """512x256 粉色猫耳眼罩贴图，正面印清晰粗体「打工人」"""
    w, h = 512, 256
    img = Image.new("RGBA", (w, h), (244, 143, 177, 255))
    draw = ImageDraw.Draw(img, "RGBA")

    # 柔光棉麻质感渐变
    for y in range(h):
        shade = int(14 * math.sin(y / h * math.pi))
        draw.line([(0, y), (w, y)], fill=(min(255, 240 + shade), min(255, 138 + shade), min(255, 172 + shade), 255))

    # 眼罩边缘精致车线虚线
    for x in range(18, w - 18, 20):
        draw.line([(x, 22), (x + 10, 22)], fill=(255, 224, 234, 185), width=3)
        draw.line([(x, h - 22), (x + 10, h - 22)], fill=(255, 224, 234, 185), width=3)

    # 两侧可爱猫咪胡须装饰
    for dy, tilt in ((-16, -6), (0, 0), (16, 6)):
        draw.line([(56, 128 + dy + tilt), (92, 128 + dy)], fill=(92, 34, 52, 220), width=5)
        draw.line([(w - 92, 128 + dy), (w - 56, 128 + dy + tilt)], fill=(92, 34, 52, 220), width=5)

    # 正中醒目「打工人」文字
    font = load_cn_font(84)
    text = "打工人"
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (w - tw) / 2 - bbox[0]
    ty = (h - th) / 2 - bbox[1] - 2
    draw.text((tx + 2, ty + 3), text, font=font, fill=(255, 228, 238, 170))
    draw.text((tx, ty), text, font=font, fill=(72, 26, 44, 255))

    return png_bytes(img)


# ---------------------------------------------------------------------------
# 构建完整蒙皮角色几何
# ---------------------------------------------------------------------------
def build_character_primitives() -> List[PrimitiveData]:
    prims: Dict[str, PrimitiveData] = {
        "skin": PrimitiveData(material="skin"),
        "face": PrimitiveData(material="face"),
        "faceExpr": PrimitiveData(material="exprDark"),
        "hair": PrimitiveData(material="hair"),
        "sleepmask": PrimitiveData(material="sleepmask"),
        "maskPink": PrimitiveData(material="maskPink"),
        "bowRed": PrimitiveData(material="bowRed"),
        "shirt": PrimitiveData(material="shirt"),
        "shirtTrim": PrimitiveData(material="shirtTrim"),
        "trousers": PrimitiveData(material="trousers"),
        "sock": PrimitiveData(material="sock"),
        "shoeUpper": PrimitiveData(material="shoeUpper"),
        "shoeSole": PrimitiveData(material="shoeSole"),
        "shoeAccentL": PrimitiveData(material="shoeAccentL"),
        "shoeAccentR": PrimitiveData(material="shoeAccentR"),
    }

    # --- 1. 平滑蒙皮双腿（大腿 -> 膝 -> 喇叭裤管 -> 裤脚平滑过渡 -> 袜口 -> 小白鞋） ---
    def build_leg(side: str) -> None:
        up_name = f"{side}UpLeg"
        leg_name = f"{side}Leg"
        foot_name = f"{side}Foot"
        toe_name = f"{side}ToeBase"

        hip_p = JOINT_POS[up_name]
        knee_p = JOINT_POS[leg_name]
        ankle_p = JOINT_POS[foot_name]
        toe_p = JOINT_POS[toe_name]

        i_up = JOINT_INDEX[up_name]
        i_leg = JOINT_INDEX[leg_name]
        i_foot = JOINT_INDEX[foot_name]
        i_toe = JOINT_INDEX[toe_name]

    # 关键：裤脚到脚踝平滑余弦权重带 (y = 0.088..0.235)，确保勾脚时裤管柔顺跟随弯曲、绝不断开！
        def leg_skin_weight(pos: np.ndarray) -> Tuple[List[int], List[float]]:
            y = float(pos[1])
            z = float(pos[2])
            if y < 0.090:
                toe_w = cos_blend((z - (ankle_p[2] + 0.145)) / 0.11) * 0.40
                return normalize_weights([(i_foot, 1.0 - toe_w), (i_toe, toe_w)])
            if y < 0.235:
                foot_w = 1.0 - cos_blend((y - 0.090) / (0.235 - 0.090))
                return normalize_weights([(i_leg, 1.0 - foot_w), (i_foot, foot_w)])
            knee_dist = float(pos[2] - knee_p[2])
            if y < 0.51:
                return normalize_weights([(i_leg, 1.0)])
            leg_w = cos_blend((knee_dist + 0.15) / 0.26)
            return normalize_weights([(i_up, 1.0 - leg_w), (i_leg, leg_w)])

        # 大腿（平滑连至膝部）
        thigh_rings = []
        for s in np.linspace(0.0, 1.0, 10):
            p = hip_p * (1.0 - s) + knee_p * s
            r = 0.098 - 0.020 * s
            thigh_rings.append((p, r, r * 1.02, None))
        add_lofted_tube(prims["trousers"], thigh_rings, leg_skin_weight, radial_segs=26, cap_start=True)

        # 膝盖平滑收圆（与上下裤管严丝合缝，无鼓包）
        add_ellipsoid(prims["trousers"], knee_p, (0.078, 0.078, 0.080), leg_skin_weight, u_segs=22, v_segs=14)

        # 小腿喇叭裤（微张裤脚优雅垂落至 y = 0.125，内收包住脚踝，形成自然垂坠褶皱感）
        calf_top = knee_p + np.array([0.0, -0.01, 0.0], dtype=np.float32)
        cuff_bottom = np.array([ankle_p[0], 0.122, ankle_p[2] + 0.006], dtype=np.float32)
        calf_rings = []
        for s in np.linspace(0.0, 1.0, 14):
            p = calf_top * (1.0 - s) + cuff_bottom * s
            # 喇叭裤轮廓：膝下微收 -> 裤脚优雅外扩成微喇裤口
            flare = 0.072 - 0.009 * math.sin(s * math.pi * 0.85) + 0.036 * (s ** 2.15)
            calf_rings.append((p, flare * 0.96, flare * 1.06, None))
        add_lofted_tube(prims["trousers"], calf_rings, leg_skin_weight, radial_segs=26)

        # 连续内收袜口/脚踝套筒（直接穿过裤口 y=0.14 深入鞋领 y=0.055，彻底杜绝任何空隙穿帮！）
        sock_rings = [
            (np.array([ankle_p[0], 0.155, ankle_p[2]], dtype=np.float32), 0.054, 0.058, None),
            (np.array([ankle_p[0], 0.118, ankle_p[2] + 0.005], dtype=np.float32), 0.052, 0.056, None),
            (np.array([ankle_p[0], 0.088, ankle_p[2] + 0.012], dtype=np.float32), 0.054, 0.062, None),
            (np.array([ankle_p[0], 0.055, ankle_p[2] + 0.016], dtype=np.float32), 0.052, 0.060, None),
        ]
        add_lofted_tube(prims["sock"], sock_rings, leg_skin_weight, radial_segs=20)

        # 鞋子蒙皮函数（鞋体绕脚踝关节整体抬起，前掌柔和混入 ToeBase）
        def shoe_skin_weight(pos: np.ndarray) -> Tuple[List[int], List[float]]:
            z = float(pos[2])
            toe_w = cos_blend((z - (ankle_p[2] + 0.155)) / 0.10) * 0.38
            return normalize_weights([(i_foot, 1.0 - toe_w), (i_toe, toe_w)])

        sx = float(ankle_p[0])
        sz = float(ankle_p[2])

        # 厚底圆润小白鞋鞋底（底面严格贴合 y = 0.0）
        sole_center = (sx, 0.024, sz + 0.092)
        add_rounded_box(
            prims["shoeSole"],
            sole_center,
            (0.082, 0.024, 0.172),
            shoe_skin_weight,
            bevel=0.014,
            segs=3,
        )

        # 小白鞋鞋身（从脚后跟饱满延伸到圆润翘头鞋头）
        add_ellipsoid(
            prims["shoeUpper"],
            (sx, 0.068, sz + 0.082),
            (0.078, 0.054, 0.158),
            shoe_skin_weight,
            u_segs=26,
            v_segs=18,
        )
        # 鞋头圆润包边
        add_ellipsoid(
            prims["shoeUpper"],
            (sx, 0.056, sz + 0.195),
            (0.069, 0.041, 0.072),
            shoe_skin_weight,
            u_segs=22,
            v_segs=14,
        )
        # 后跟包覆领口（包裹袜口）
        add_ellipsoid(
            prims["shoeUpper"],
            (sx, 0.090, sz + 0.008),
            (0.068, 0.044, 0.068),
            shoe_skin_weight,
            u_segs=22,
            v_segs=14,
        )
        # 鞋舌
        add_rounded_box(
            prims["shoeUpper"],
            (sx, 0.105, sz + 0.085),
            (0.042, 0.026, 0.048),
            shoe_skin_weight,
            rot_euler=(0.45, 0.0, 0.0),
            bevel=0.012,
            segs=2,
        )

        # 极细致的青/橙色鞋带与后跟色条点缀（保留纯白主体，同时增强左右辨识度！）
        accent_key = "shoeAccentL" if side == "Left" else "shoeAccentR"
        for lz, ly in ((sz + 0.095, 0.114), (sz + 0.128, 0.104), (sz + 0.160, 0.091)):
            add_rounded_box(
                prims[accent_key],
                (sx, ly, lz),
                (0.046, 0.007, 0.008),
                shoe_skin_weight,
                bevel=0.003,
                segs=1,
            )
        # 鞋底侧边轻盈色带
        add_rounded_box(
            prims[accent_key],
            (sx, 0.032, sz + 0.092),
            (0.084, 0.0055, 0.156),
            shoe_skin_weight,
            bevel=0.003,
            segs=2,
        )

    build_leg("Left")
    build_leg("Right")

    # --- 2. 骨盆 / 裤腰座部（无缝衔接左右大腿） ---
    def hip_weight(pos: np.ndarray) -> Tuple[List[int], List[float]]:
        sp_w = smoothstep(0.84, 0.96, float(pos[1]))
        return normalize_weights([(JOINT_INDEX["Hips"], 1.0 - sp_w), (JOINT_INDEX["Spine"], sp_w)])

    add_ellipsoid(prims["trousers"], (0.0, 0.78, -0.05), (0.215, 0.132, 0.182), hip_weight, u_segs=26, v_segs=18)

    # --- 3. 暖黄短袖 T 恤躯干 + 粉色领口/袖口包边 ---
    def torso_weight(pos: np.ndarray) -> Tuple[List[int], List[float]]:
        y = float(pos[1])
        if y < 0.98:
            t = smoothstep(0.84, 0.98, y)
            return normalize_weights([(JOINT_INDEX["Hips"], 1.0 - t), (JOINT_INDEX["Spine"], t)])
        t = smoothstep(0.98, 1.15, y)
        return normalize_weights([(JOINT_INDEX["Spine"], 1.0 - t), (JOINT_INDEX["Chest"], t)])

    shirt_rings = [
        (np.array([0.0, 0.85, -0.075], dtype=np.float32), 0.196, 0.155, None),
        (np.array([0.0, 0.95, -0.085], dtype=np.float32), 0.182, 0.145, None),
        (np.array([0.0, 1.08, -0.090], dtype=np.float32), 0.176, 0.138, None),
        (np.array([0.0, 1.21, -0.088], dtype=np.float32), 0.168, 0.128, None),
        (np.array([0.0, 1.275, -0.075], dtype=np.float32), 0.118, 0.104, None),
    ]
    add_lofted_tube(prims["shirt"], shirt_rings, torso_weight, radial_segs=26, cap_start=True, cap_end=True)

    # 粉色圆领包边
    collar_pts = []
    for k in range(25):
        ang = k / 24 * 2.0 * math.pi
        collar_pts.append((math.cos(ang) * 0.098, 1.275, -0.072 + math.sin(ang) * 0.088))
    add_flat_arc_tube(prims["shirtTrim"], collar_pts, 0.017, rigid_weight("Chest"), radial_segs=10, cap=False)

    # --- 4. 手臂与小圆手（自然向前搭在桌面笔记本键盘旁，结算可举手庆祝） ---
    def build_arm(side: str) -> None:
        sign = 1.0 if side == "Left" else -1.0
        ua_name = f"{side}UpperArm"
        fa_name = f"{side}ForeArm"
        shoulder = JOINT_POS[ua_name]
        elbow = JOINT_POS[fa_name]
        wrist = elbow + np.array([sign * -0.095, -0.025, 0.255], dtype=np.float32)

        # 短袖黄袖管 + 粉色袖边
        sleeve_end = shoulder * 0.56 + elbow * 0.44
        add_capsule_between(prims["shirt"], shoulder, sleeve_end, 0.070, 0.064, rigid_weight(ua_name), radial_segs=18, rings=5)
        # 粉袖边环
        s_dir = sleeve_end - shoulder
        s_dir = s_dir / max(float(np.linalg.norm(s_dir)), 1e-5)
        ref = np.cross(s_dir, np.array([0.0, 0.0, 1.0], dtype=np.float32))
        ref = ref / max(float(np.linalg.norm(ref)), 1e-5)
        ref2 = np.cross(s_dir, ref)
        trim_pts = [
            tuple(sleeve_end + (ref * math.cos(k / 20 * 2 * math.pi) + ref2 * math.sin(k / 20 * 2 * math.pi)) * 0.063)
            for k in range(21)
        ]
        add_flat_arc_tube(prims["shirtTrim"], trim_pts, 0.012, rigid_weight(ua_name), radial_segs=8, cap=False)

        # 大臂裸露皮肤 -> 肘 -> 小臂 -> 小肉手
        add_capsule_between(prims["skin"], sleeve_end, elbow, 0.050, 0.044, rigid_weight(ua_name), radial_segs=16, rings=5)
        add_capsule_between(prims["skin"], elbow, wrist, 0.043, 0.036, rigid_weight(fa_name), radial_segs=16, rings=6)
        add_ellipsoid(prims["skin"], wrist + np.array([0.0, -0.004, 0.035], dtype=np.float32), (0.044, 0.030, 0.052), rigid_weight(fa_name), u_segs=16, v_segs=12)

    build_arm("Left")
    build_arm("Right")

    # --- 5. 脖子 + 可爱盲盒风 Q 版头部 + 清晰正脸贴图 ---
    head_c = np.array([0.0, 1.56, -0.035], dtype=np.float32)
    add_capsule_between(prims["skin"], (0.0, 1.27, -0.07), (0.0, 1.40, -0.05), 0.064, 0.058, rigid_weight("Neck"), radial_segs=16, rings=3)

    # 后半/基础肤色圆头
    add_ellipsoid(prims["skin"], head_c, (0.295, 0.270, 0.268), rigid_weight("Head"), u_segs=32, v_segs=22)

    # 前半球 UV 映射正脸（略微浮出 0.002 防 z-fighting，渲染超清晰五官）
    base_v = len(prims["face"].positions)
    rx, ry, rz = 0.2965, 0.2715, 0.2695
    u_segs, v_segs = 28, 22
    for iv in range(v_segs + 1):
        vf = iv / v_segs
        theta = (0.14 + vf * 0.76) * math.pi
        st, ct = math.sin(theta), math.cos(theta)
        for iu in range(u_segs + 1):
            uf = iu / u_segs
            phi = (uf - 0.5) * math.pi * 0.94
            sp, cp = math.sin(phi), math.cos(phi)
            local = np.array([rx * st * sp, ry * ct, rz * st * cp], dtype=np.float32)
            world = head_c + local
            u_tex = 0.5 + 0.5 * (local[0] / rx)
            v_tex = 0.5 - 0.5 * (local[1] / ry)
            j4, w4 = rigid_weight("Head")(world)
            prims["face"].add_vertex(world, local / np.array([rx * rx, ry * ry, rz * rz]), (u_tex, v_tex), j4, w4)
    stride = u_segs + 1
    for iv in range(v_segs):
        for iu in range(u_segs):
            a = base_v + iv * stride + iu
            b = base_v + iv * stride + iu + 1
            c = base_v + (iv + 1) * stride + iu
            d = base_v + (iv + 1) * stride + iu + 1
            prims["face"].add_tri(a, c, b, flip_check_outward=True)
            prims["face"].add_tri(b, c, d, flip_check_outward=True)

    # 左右可爱小圆耳
    add_ellipsoid(prims["skin"], (0.298, 1.50, -0.055), (0.042, 0.058, 0.048), rigid_weight("Head"), u_segs=14, v_segs=10)
    add_ellipsoid(prims["skin"], (-0.298, 1.50, -0.055), (0.042, 0.058, 0.048), rigid_weight("Head"), u_segs=14, v_segs=10)

    # --- 6. 带真实 Morph Targets 的动态表情网格 (mouthSmile + browFocus) ---
    expr = prims["faceExpr"]
    expr.ensure_morph_target("mouthSmile")
    expr.ensure_morph_target("browFocus")

    # 嘴角弧线（平时平淡微抿；mouthSmile 激活时上扬变成开心笑容！）
    mouth_pts = []
    for k in range(13):
        t = (k / 12) * 2.0 - 1.0  # -1..1
        mx = t * 0.048
        my = 1.438 - (1.0 - t * t) * 0.004
        mz = 0.214 + (1.0 - t * t) * 0.015
        mouth_pts.append((mx, my, mz))
    mouth_start = len(expr.positions)
    add_flat_arc_tube(expr, mouth_pts, 0.0068, rigid_weight("Head"), radial_segs=8, cap=True)
    mouth_end = len(expr.positions)
    for vi in range(mouth_start, mouth_end):
        px = float(expr.positions[vi][0])
        t = max(-1.0, min(1.0, px / 0.048))
        # 微笑：嘴角显著上翘，嘴中略微张开下弯
        expr.morph_deltas["mouthSmile"][vi] = np.array(
            [px * 0.18, (t * t) * 0.028 - (1.0 - t * t) * 0.012, 0.004],
            dtype=np.float32,
        )

    # 双侧专注眉毛强调条（browFocus 激活时眉心下压微皱，呈现 LV.02 认真专注神情！）
    for sign in (-1.0, 1.0):
        b_start = len(expr.positions)
        brow_pts = [
            (sign * (0.048 + s * 0.092), 1.652 + math.sin(s * math.pi) * 0.009, 0.216 - s * 0.018)
            for s in np.linspace(0.0, 1.0, 7)
        ]
        add_flat_arc_tube(expr, brow_pts, 0.0072, rigid_weight("Head"), radial_segs=6, cap=True)
        b_end = len(expr.positions)
        for vi in range(b_start, b_end):
            px = abs(float(expr.positions[vi][0]))
            inner = 1.0 - max(0.0, min(1.0, (px - 0.048) / 0.092))
            expr.morph_deltas["browFocus"][vi] = np.array(
                [0.0, -0.022 * inner + 0.006 * (1.0 - inner), 0.005],
                dtype=np.float32,
            )

    # --- 7. 柔顺深棕黑长发（发顶 + 侧刘海 + 垂肩长发 + 粉色小发夹） ---
    # 顶层饱满发冠
    add_ellipsoid(
        prims["hair"],
        (0.0, 1.62, -0.088),
        (0.328, 0.285, 0.305),
        rigid_weight("Head"),
        u_segs=30,
        v_segs=18,
        hemi_v_min=0.0,
        hemi_v_max=0.66,
    )
    # 后脑勺与垂肩柔顺长发帘
    hair_back_rings = [
        (np.array([0.0, 1.62, -0.175], dtype=np.float32), 0.312, 0.205, None),
        (np.array([0.0, 1.44, -0.225], dtype=np.float32), 0.325, 0.195, None),
        (np.array([0.0, 1.24, -0.245], dtype=np.float32), 0.315, 0.165, None),
        (np.array([0.0, 1.07, -0.248], dtype=np.float32), 0.275, 0.125, None),
    ]
    add_lofted_tube(prims["hair"], hair_back_rings, rigid_weight("Head"), radial_segs=26, cap_end=True)

    # 两侧修饰脸型发束
    for sign in (-1.0, 1.0):
        strand_rings = [
            (np.array([sign * 0.255, 1.62, -0.015], dtype=np.float32), 0.095, 0.115, None),
            (np.array([sign * 0.278, 1.44, 0.015], dtype=np.float32), 0.088, 0.102, None),
            (np.array([sign * 0.268, 1.26, 0.008], dtype=np.float32), 0.072, 0.082, None),
            (np.array([sign * 0.238, 1.13, -0.020], dtype=np.float32), 0.052, 0.058, None),
        ]
        add_lofted_tube(prims["hair"], strand_rings, rigid_weight("Head"), radial_segs=18, cap_end=True)

    # 额前微八字空气刘海
    for bx, bz, rot_z in ((-0.12, 0.195, 0.24), (-0.03, 0.222, 0.08), (0.06, 0.218, -0.10), (0.14, 0.190, -0.24)):
        add_ellipsoid(
            prims["hair"],
            (bx, 1.715, bz),
            (0.085, 0.102, 0.056),
            rigid_weight("Head"),
            u_segs=14,
            v_segs=10,
            rot_euler=(0.38, 0.0, rot_z),
        )

    # 右侧可爱粉色一字发夹
    add_rounded_box(
        prims["maskPink"],
        (0.245, 1.59, 0.145),
        (0.036, 0.010, 0.010),
        rigid_weight("Head"),
        rot_euler=(0.0, -0.58, 0.42),
        bevel=0.004,
        segs=1,
    )

    # --- 8. 标志性粉色猫耳眼罩（「打工人」文字 + 红色蝴蝶结） ---
    # 眼罩正面文字弧面（完全外凸于粉色垫层前方，杜绝「打」字被遮挡！）
    mask_u, mask_v = 28, 12
    base_m = len(prims["sleepmask"].positions)
    for iv in range(mask_v + 1):
        vf = iv / mask_v
        y_off = (0.5 - vf) * 0.172
        for iu in range(mask_u + 1):
            uf = iu / mask_u
            ang = (uf - 0.5) * 1.44
            rad_x = 0.278
            rad_z = 0.285
            px = math.sin(ang) * rad_x
            pz = math.cos(ang) * rad_z + 0.036
            py = 1.772 + y_off + math.cos(ang) * 0.014
            tilt_z = pz - (0.5 - vf) * 0.042
            pos = np.array([px, py, tilt_z], dtype=np.float32)
            nrm = np.array([math.sin(ang), 0.22, math.cos(ang)], dtype=np.float32)
            j4, w4 = rigid_weight("Head")(pos)
            prims["sleepmask"].add_vertex(pos, nrm, (uf, vf), j4, w4)
    for iv in range(mask_v):
        for iu in range(mask_u):
            a = base_m + iv * (mask_u + 1) + iu
            b = base_m + iv * (mask_u + 1) + iu + 1
            c = base_m + (iv + 1) * (mask_u + 1) + iu
            d = base_m + (iv + 1) * (mask_u + 1) + iu + 1
            prims["sleepmask"].add_tri(a, c, b, flip_check_outward=True)
            prims["sleepmask"].add_tri(b, c, d, flip_check_outward=True)

    # 眼罩背面粉色厚度垫层（退到文字弧面后方 0.045m，仅提供饱满侧边厚度）
    add_ellipsoid(
        prims["maskPink"],
        (0.0, 1.772, 0.232),
        (0.205, 0.082, 0.046),
        rigid_weight("Head"),
        u_segs=20,
        v_segs=12,
        rot_euler=(-0.18, 0.0, 0.0),
    )
    # 贴合头发轮廓的粉色弹力绑带（不悬空外扩）
    band_pts = []
    for k in range(29):
        ang = k / 28 * 2.0 * math.pi
        band_pts.append((math.sin(ang) * 0.302, 1.768 - math.cos(ang) * 0.022, -0.085 + math.cos(ang) * 0.278))
    add_flat_arc_tube(prims["maskPink"], band_pts, 0.013, rigid_weight("Head"), radial_segs=8, cap=False)

    # 双猫耳
    for sign in (-1.0, 1.0):
        add_ellipsoid(
            prims["maskPink"],
            (sign * 0.135, 1.878, 0.195),
            (0.060, 0.072, 0.028),
            rigid_weight("Head"),
            u_segs=16,
            v_segs=12,
            rot_euler=(-0.22, sign * -0.18, sign * -0.32),
        )

    # 眼罩右上红色蝴蝶结（置于前额右侧清晰可见处）
    bow_c = np.array([-0.095, 1.862, 0.278], dtype=np.float32)
    add_ellipsoid(prims["bowRed"], bow_c + np.array([-0.036, 0.008, 0.0]), (0.040, 0.026, 0.020), rigid_weight("Head"), u_segs=12, v_segs=10, rot_euler=(-0.18, 0.0, 0.28))
    add_ellipsoid(prims["bowRed"], bow_c + np.array([0.036, -0.002, 0.0]), (0.040, 0.026, 0.020), rigid_weight("Head"), u_segs=12, v_segs=10, rot_euler=(-0.18, 0.0, -0.28))
    add_ellipsoid(prims["bowRed"], bow_c, (0.020, 0.020, 0.022), rigid_weight("Head"), u_segs=10, v_segs=8)

    return [p for p in prims.values() if len(p.indices) > 0]


# ---------------------------------------------------------------------------
# glTF 2.0 (.glb) 打包器
# ---------------------------------------------------------------------------
def pack_glb(primitives: List[PrimitiveData], out_path: Path) -> None:
    bin_buf = bytearray()
    buffer_views: List[dict] = []
    accessors: List[dict] = []
    images: List[dict] = []
    textures: List[dict] = []

    def append_bytes(data: bytes, target: Optional[int] = None) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        offset = len(bin_buf)
        bin_buf.extend(data)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    def add_accessor(
        bv_idx: int,
        component_type: int,
        count: int,
        acc_type: str,
        min_v: Optional[List[float]] = None,
        max_v: Optional[List[float]] = None,
    ) -> int:
        acc: dict = {
            "bufferView": bv_idx,
            "componentType": component_type,
            "count": count,
            "type": acc_type,
        }
        if min_v is not None:
            acc["min"] = [float(x) for x in min_v]
        if max_v is not None:
            acc["max"] = [float(x) for x in max_v]
        accessors.append(acc)
        return len(accessors) - 1

    # 嵌入 PNG 贴图
    face_bv = append_bytes(make_face_texture())
    images.append({"bufferView": face_bv, "mimeType": "image/png", "name": "face_albedo"})
    textures.append({"source": 0, "sampler": 0})

    mask_bv = append_bytes(make_sleepmask_texture())
    images.append({"bufferView": mask_bv, "mimeType": "image/png", "name": "sleepmask_albedo"})
    textures.append({"source": 1, "sampler": 0})

    materials_def = [
        ("skin", {"baseColorFactor": [0.976, 0.835, 0.761, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.56}),
        ("face", {"baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": 0.54}),
        ("exprDark", {"baseColorFactor": [0.24, 0.12, 0.12, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.45}),
        ("hair", {"baseColorFactor": [0.14, 0.10, 0.12, 1.0], "metallicFactor": 0.08, "roughnessFactor": 0.34}),
        ("sleepmask", {"baseColorTexture": {"index": 1}, "metallicFactor": 0.0, "roughnessFactor": 0.68}),
        ("maskPink", {"baseColorFactor": [0.96, 0.56, 0.69, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.64}),
        ("bowRed", {"baseColorFactor": [0.89, 0.16, 0.28, 1.0], "metallicFactor": 0.04, "roughnessFactor": 0.42}),
        ("shirt", {"baseColorFactor": [0.98, 0.83, 0.38, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.65}),
        ("shirtTrim", {"baseColorFactor": [0.96, 0.66, 0.73, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.62}),
        ("trousers", {"baseColorFactor": [0.095, 0.105, 0.145, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.84}),
        ("sock", {"baseColorFactor": [0.16, 0.18, 0.24, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.82}),
        ("shoeUpper", {"baseColorFactor": [0.97, 0.98, 0.99, 1.0], "metallicFactor": 0.02, "roughnessFactor": 0.36}),
        ("shoeSole", {"baseColorFactor": [0.87, 0.89, 0.93, 1.0], "metallicFactor": 0.02, "roughnessFactor": 0.58}),
        ("shoeAccentL", {"baseColorFactor": [0.0, 0.90, 0.76, 1.0], "metallicFactor": 0.12, "roughnessFactor": 0.35}),
        ("shoeAccentR", {"baseColorFactor": [1.0, 0.48, 0.18, 1.0], "metallicFactor": 0.12, "roughnessFactor": 0.35}),
    ]
    mat_idx_map = {name: i for i, (name, _) in enumerate(materials_def)}
    materials = [
        {
            "name": name,
            "pbrMetallicRoughness": pbr,
            "doubleSided": name == "sleepmask",
        }
        for name, pbr in materials_def
    ]

    # Inverse Bind Matrices (glTF column-major 4x4 float32)
    ibm_list = []
    for j in JOINTS:
        tx, ty, tz = j.world_pos
        ibm_list.extend(
            [
                1.0, 0.0, 0.0, 0.0,
                0.0, 1.0, 0.0, 0.0,
                0.0, 0.0, 1.0, 0.0,
                -tx, -ty, -tz, 1.0,
            ]
        )
    ibm_arr = np.array(ibm_list, dtype=np.float32)
    ibm_bv = append_bytes(ibm_arr.tobytes())
    ibm_acc = add_accessor(ibm_bv, 5126, len(JOINTS), "MAT4")

    # 打包所有 Meshes
    gltf_meshes: List[dict] = []
    mesh_node_indices: List[int] = []

    # 节点索引: 0..len(JOINTS)-1 为骨骼节点，随后是网格节点
    nodes: List[dict] = []
    children_map: Dict[str, List[int]] = {j.name: [] for j in JOINTS}
    for i, j in enumerate(JOINTS):
        if j.parent is not None:
            children_map[j.parent].append(i)

    for i, j in enumerate(JOINTS):
        if j.parent is None:
            rel = j.world_pos
        else:
            pw = JOINT_POS[j.parent]
            rel = (
                j.world_pos[0] - float(pw[0]),
                j.world_pos[1] - float(pw[1]),
                j.world_pos[2] - float(pw[2]),
            )
        node: dict = {
            "name": j.name,
            "translation": [round(float(rel[0]), 6), round(float(rel[1]), 6), round(float(rel[2]), 6)],
            "rotation": [0.0, 0.0, 0.0, 1.0],
            "scale": [1.0, 1.0, 1.0],
        }
        if children_map[j.name]:
            node["children"] = children_map[j.name]
        nodes.append(node)

    for p in primitives:
        pos_arr = np.vstack(p.positions).astype(np.float32)
        nrm_arr = np.vstack(p.normals).astype(np.float32)
        uv_arr = np.vstack(p.uvs).astype(np.float32)
        j_arr = np.array(p.joints, dtype=np.uint16)
        w_arr = np.array(p.weights, dtype=np.float32)
        idx_arr = np.array(p.indices, dtype=np.uint32)

        bv_pos = append_bytes(pos_arr.tobytes(), target=34962)
        bv_nrm = append_bytes(nrm_arr.tobytes(), target=34962)
        bv_uv = append_bytes(uv_arr.tobytes(), target=34962)
        bv_j = append_bytes(j_arr.tobytes(), target=34962)
        bv_w = append_bytes(w_arr.tobytes(), target=34962)
        bv_idx = append_bytes(idx_arr.tobytes(), target=34963)

        acc_pos = add_accessor(bv_pos, 5126, len(pos_arr), "VEC3", pos_arr.min(axis=0).tolist(), pos_arr.max(axis=0).tolist())
        acc_nrm = add_accessor(bv_nrm, 5126, len(nrm_arr), "VEC3")
        acc_uv = add_accessor(bv_uv, 5126, len(uv_arr), "VEC2")
        acc_j = add_accessor(bv_j, 5123, len(j_arr), "VEC4")
        acc_w = add_accessor(bv_w, 5126, len(w_arr), "VEC4")
        acc_idx = add_accessor(bv_idx, 5125, len(idx_arr), "SCALAR", [int(idx_arr.min())], [int(idx_arr.max())])

        gltf_prim: dict = {
            "attributes": {
                "POSITION": acc_pos,
                "NORMAL": acc_nrm,
                "TEXCOORD_0": acc_uv,
                "JOINTS_0": acc_j,
                "WEIGHTS_0": acc_w,
            },
            "indices": acc_idx,
            "material": mat_idx_map[p.material],
        }

        mesh_obj: dict = {"name": f"Mesh_{p.material}", "primitives": [gltf_prim]}

        if p.morph_deltas:
            target_names = list(p.morph_deltas.keys())
            targets = []
            for tname in target_names:
                d_arr = np.vstack(p.morph_deltas[tname]).astype(np.float32)
                bv_d = append_bytes(d_arr.tobytes(), target=34962)
                acc_d = add_accessor(
                    bv_d,
                    5126,
                    len(d_arr),
                    "VEC3",
                    d_arr.min(axis=0).tolist(),
                    d_arr.max(axis=0).tolist(),
                )
                targets.append({"POSITION": acc_d})
            gltf_prim["targets"] = targets
            mesh_obj["weights"] = [0.0] * len(target_names)
            mesh_obj["extras"] = {"targetNames": target_names}

        mesh_idx = len(gltf_meshes)
        gltf_meshes.append(mesh_obj)
        node_idx = len(nodes)
        nodes.append({"name": f"Node_{p.material}", "mesh": mesh_idx, "skin": 0})
        mesh_node_indices.append(node_idx)

    # 顶层 glTF JSON
    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "videoMakerV2/scripts/generate_rigged_starter_glb.py",
        },
        "scene": 0,
        "scenes": [{"name": "OfficeGirlScene", "nodes": [0] + mesh_node_indices}],
        "nodes": nodes,
        "skins": [
            {
                "name": "OfficeGirlSkin",
                "joints": list(range(len(JOINTS))),
                "skeleton": 0,
                "inverseBindMatrices": ibm_acc,
            }
        ],
        "meshes": gltf_meshes,
        "materials": materials,
        "samplers": [
            {
                "magFilter": 9729,
                "minFilter": 9987,
                "wrapS": 33071,
                "wrapT": 33071,
            }
        ],
        "images": images,
        "textures": textures,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    json_chunk = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    bin_chunk = struct.pack("<II", len(bin_buf), 0x004E4942) + bytes(bin_buf)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + json_chunk + bin_chunk)
    print(f"[OK] Generated {out_path} ({total_len / 1024:.1f} KB, {len(gltf_meshes)} meshes, {len(JOINTS)} joints)")


def main() -> None:
    primitives = build_character_primitives()
    pack_glb(primitives, OUT_PATH)


if __name__ == "__main__":
    main()


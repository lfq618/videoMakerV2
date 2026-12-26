#!/usr/bin/env python3
"""
为混元 3D 单网格角色（office-girl-hunyuan-rigged.fbx）生成 6 套盲盒表情 UV 贴图。

原理（解决 xatlas 分片 UV 无法直接 2D 修图的问题）：
  1. 调用 Node + Three.js FBXLoader 提取内嵌 4096x4096 base_color_texture 与正脸三角面
  2. 将正脸三角面（y ∈ [106, 144], |x| ≤ 20, z > 0, normal.z > 0.15）正交投影至 512x512 端正画布
  3. 采样原脸肤色/腮红/睫毛/唇色，4× 超采样抗锯齿精绘 6 套表情：
     tired / blink / focused / effort / happy / relieved
  4. 通过三角面重心坐标逆向烘焙回 2048x2048 原始 UV 图集（保留暗色发丝 + 4px 边缘扩边防接缝）
  5. 输出至 public/models/expressions/expr-*.jpg 与质检拼图 out/face-expressions-preview.png

用法：
  python scripts/bake_face_expressions.py
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO = Path(__file__).resolve().parent.parent
FBX_PATH = REPO / "public" / "models" / "office-girl-hunyuan-rigged.fbx"
CACHE_DIR = REPO / "out" / "_face_bake_cache"
OUT_DIR = REPO / "public" / "models" / "expressions"
PREVIEW_PATH = REPO / "out" / "face-expressions-preview.png"

# 与正脸网格实测完全对齐的正交投影边界
ORTHO_SIZE = 512
X_MIN, X_MAX = -20.0, 20.0
Y_MAX, Y_MIN = 144.0, 106.0
ATLAS_SIZE = 2048

# 4x 超采样绘制尺寸，保证弧形睫毛与笑眼圆润细腻
SS = 4

# 实测五官中心（基于 512x512 正交画布）
L_EYE_CX, L_EYE_CY = 166, 296
R_EYE_CX, R_EYE_CY = 402, 302
L_BROW_CX, L_BROW_CY = 172, 205
R_BROW_CX, R_BROW_CY = 398, 209
L_CHEEK_CX, L_CHEEK_CY = 132, 384
R_CHEEK_CX, R_CHEEK_CY = 428, 390
MOUTH_CX, MOUTH_CY = 281, 420

LASH_COLOR = (62, 26, 22, 255)
LASH_SOFT = (118, 48, 44, 185)
BROW_COLOR = (108, 76, 66, 235)
BLUSH_WARM = (242, 118, 126)
BLUSH_PEACH = (248, 134, 132)
LIP_OUTLINE = (98, 38, 34, 240)
MOUTH_INNER = (196, 76, 88, 255)
TONGUE_COLOR = (244, 147, 155, 255)
TOOTH_WHITE = (255, 250, 248, 255)


NODE_EXTRACT_SCRIPT = r"""
import fs from 'fs';
import path from 'path';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as THREE from 'three';

const fbxPath = process.argv[1];
const cacheDir = process.argv[2];
fs.mkdirSync(cacheDir, { recursive: true });

globalThis.window = globalThis;
globalThis.self = globalThis;
const blobs = [];
globalThis.document = {
  createElementNS: () => ({ style: {}, addEventListener: () => {}, removeEventListener: () => {} }),
  createElement: () => ({ style: {}, getContext: () => null, addEventListener: () => {}, removeEventListener: () => {} }),
};
globalThis.URL.createObjectURL = (blob) => {
  blobs.push(blob);
  return 'blob:mock-' + blobs.length;
};
globalThis.URL.revokeObjectURL = () => {};

const buf = fs.readFileSync(fbxPath);
const obj = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
obj.updateMatrixWorld(true);

let bestIdx = 0;
let bestSize = -1;
for (let i = 0; i < blobs.length; i++) {
  if ((blobs[i]?.size || 0) > bestSize) {
    bestSize = blobs[i].size;
    bestIdx = i;
  }
}
const texBuf = Buffer.from(await blobs[bestIdx].arrayBuffer());
fs.writeFileSync(path.join(cacheDir, 'base_color_raw.jpg'), texBuf);

let mesh = null;
obj.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; });
const pos = mesh.geometry.attributes.position;
const uv = mesh.geometry.attributes.uv;
const index = mesh.geometry.index;
const mw = mesh.matrixWorld;
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();

const triCount = index ? index.count / 3 : pos.count / 3;
const faceTris = [];
for (let t = 0; t < triCount; t++) {
  const i0 = index ? index.getX(t * 3) : t * 3;
  const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
  const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
  v0.fromBufferAttribute(pos, i0).applyMatrix4(mw);
  v1.fromBufferAttribute(pos, i1).applyMatrix4(mw);
  v2.fromBufferAttribute(pos, i2).applyMatrix4(mw);
  const cy = (v0.y + v1.y + v2.y) / 3;
  const cx = (v0.x + v1.x + v2.x) / 3;
  const cz = (v0.z + v1.z + v2.z) / 3;
  if (cy < 105 || cy > 145 || Math.abs(cx) > 20.5 || cz < -1) continue;
  e1.subVectors(v1, v0);
  e2.subVectors(v2, v0);
  n.crossVectors(e1, e2).normalize();
  if (n.z < 0.12) continue;
  faceTris.push([
    v0.x, v0.y, v0.z, uv.getX(i0), 1 - uv.getY(i0),
    v1.x, v1.y, v1.z, uv.getX(i1), 1 - uv.getY(i1),
    v2.x, v2.y, v2.z, uv.getX(i2), 1 - uv.getY(i2),
  ]);
}
fs.writeFileSync(path.join(cacheDir, 'face_tris.json'), JSON.stringify(faceTris));
console.log(JSON.stringify({ texBytes: texBuf.length, faceTris: faceTris.length }));
"""


def extract_fbx_data() -> Tuple[Path, Path]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    tex_path = CACHE_DIR / "base_color_raw.jpg"
    tris_path = CACHE_DIR / "face_tris.json"
    if tex_path.exists() and tris_path.exists():
        print(f"[Cache] Reusing {tex_path.name} & {tris_path.name}")
        return tex_path, tris_path

    print("[1/4] Extracting base_color_texture & front-face triangles from FBX via Three.js FBXLoader...")
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", NODE_EXTRACT_SCRIPT, str(FBX_PATH), str(CACHE_DIR)],
        cwd=str(REPO),
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        print(proc.stderr, file=sys.stderr)
        raise RuntimeError(f"Node FBX extraction failed (code {proc.returncode})")
    print("  " + proc.stdout.strip().splitlines()[-1])
    return tex_path, tris_path


def to_ortho_px(x: np.ndarray, y: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    px = (x - X_MIN) / (X_MAX - X_MIN) * (ORTHO_SIZE - 1)
    py = (Y_MAX - y) / (Y_MAX - Y_MIN) * (ORTHO_SIZE - 1)
    return px, py


def project_ortho_face(tex_rgb: np.ndarray, tris: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    th, tw, _ = tex_rgb.shape
    img = np.zeros((ORTHO_SIZE, ORTHO_SIZE, 3), dtype=np.uint8)
    zbuf = np.full((ORTHO_SIZE, ORTHO_SIZE), -1e9, dtype=np.float32)

    for row in tris:
        x0, y0, z0, u0, v0, x1, y1, z1, u1, v1, x2, y2, z2, u2, v2 = row
        px0, py0 = to_ortho_px(x0, y0)
        px1, py1 = to_ortho_px(x1, y1)
        px2, py2 = to_ortho_px(x2, y2)
        minx = max(0, int(np.floor(min(px0, px1, px2))))
        maxx = min(ORTHO_SIZE - 1, int(np.ceil(max(px0, px1, px2))))
        miny = max(0, int(np.floor(min(py0, py1, py2))))
        maxy = min(ORTHO_SIZE - 1, int(np.ceil(max(py0, py1, py2))))
        if maxx < minx or maxy < miny:
            continue
        denom = (py1 - py2) * (px0 - px2) + (px2 - px1) * (py0 - py2)
        if abs(denom) < 1e-6:
            continue
        yy, xx = np.mgrid[miny : maxy + 1, minx : maxx + 1]
        w0 = ((py1 - py2) * (xx - px2) + (px2 - px1) * (yy - py2)) / denom
        w1 = ((py2 - py0) * (xx - px2) + (px0 - px2) * (yy - py2)) / denom
        w2 = 1.0 - w0 - w1
        m = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not m.any():
            continue
        zz = w0[m] * z0 + w1[m] * z1 + w2[m] * z2
        ys = yy[m]
        xs = xx[m]
        better = zz > zbuf[ys, xs]
        if not better.any():
            continue
        ys, xs, zz = ys[better], xs[better], zz[better]
        ww0, ww1, ww2 = w0[m][better], w1[m][better], w2[m][better]
        uu = np.clip((ww0 * u0 + ww1 * u1 + ww2 * u2) * (tw - 1), 0, tw - 1).astype(np.int32)
        vv = np.clip((ww0 * v0 + ww1 * v1 + ww2 * v2) * (th - 1), 0, th - 1).astype(np.int32)
        zbuf[ys, xs] = zz
        img[ys, xs] = tex_rgb[vv, uu]

    return img, zbuf > -1e8


def sample_median_skin(rgb: np.ndarray, x1: int, y1: int, x2: int, y2: int) -> np.ndarray:
    patch = rgb[max(0, y1) : min(ORTHO_SIZE, y2), max(0, x1) : min(ORTHO_SIZE, x2)]
    lum = 0.299 * patch[:, :, 0] + 0.587 * patch[:, :, 1] + 0.114 * patch[:, :, 2]
    skin = patch[(lum > 145) & (patch[:, :, 0] > patch[:, :, 2] + 10)]
    if len(skin) == 0:
        return np.array([232, 198, 186], dtype=np.float32)
    return np.median(skin, axis=0).astype(np.float32)


def make_smooth_skin_patch(
    base_rgb: np.ndarray,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    top_col: np.ndarray,
    bot_col: np.ndarray,
    hair_protect: bool = True,
) -> Tuple[np.ndarray, np.ndarray]:
    """用垂直肤色渐变 + 柔和羽化椭圆形遮盖五官，同时保护暗色发丝不被抹糊。"""
    yy, xx = np.mgrid[0:ORTHO_SIZE, 0:ORTHO_SIZE].astype(np.float32)
    dist = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    alpha = np.clip((1.0 - dist) / 0.24, 0.0, 1.0)
    alpha = alpha * alpha * (3.0 - 2.0 * alpha)

    if hair_protect:
        lum = 0.299 * base_rgb[:, :, 0] + 0.587 * base_rgb[:, :, 1] + 0.114 * base_rgb[:, :, 2]
        # 仅保护边缘处明显是深棕发丝的像素（避免眼瞳内部深色被误判成头发）
        in_edge = dist > 0.72
        is_hair = (lum < 78) & in_edge
        alpha = np.where(is_hair, 0.0, alpha)

    # 垂直柔和肤色过渡（上方略带眼皮蜜桃阴影，下方更暖红润）
    t = np.clip((yy - (cy - ry)) / max(1.0, 2.0 * ry), 0.0, 1.0)[:, :, None]
    fill = top_col[None, None, :] * (1.0 - t) + bot_col[None, None, :] * t
    return fill.astype(np.float32), alpha.astype(np.float32)


def paint_region_replace(
    canvas: np.ndarray,
    edit_mask: np.ndarray,
    base_rgb: np.ndarray,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    top_col: np.ndarray,
    bot_col: np.ndarray,
    hair_protect: bool = True,
) -> None:
    fill, alpha = make_smooth_skin_patch(base_rgb, cx, cy, rx, ry, top_col, bot_col, hair_protect=hair_protect)
    # 轻微加入原肌肤质感，不显死板
    canvas[:] = canvas * (1.0 - alpha[:, :, None]) + fill * alpha[:, :, None]
    edit_mask[:] = np.maximum(edit_mask, alpha)


def add_blush(canvas: np.ndarray, edit_mask: np.ndarray, cx: float, cy: float, rx: float, ry: float, color_rgb: tuple, strength: float) -> None:
    yy, xx = np.mgrid[0:ORTHO_SIZE, 0:ORTHO_SIZE].astype(np.float32)
    r2 = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
    w = np.exp(-r2 * 1.45) * strength
    w = np.where(w < 0.015, 0.0, w).astype(np.float32)
    col = np.array(color_rgb, dtype=np.float32)[None, None, :]
    canvas[:] = canvas * (1.0 - w[:, :, None]) + col * w[:, :, None]
    edit_mask[:] = np.maximum(edit_mask, np.clip(w * 1.4, 0.0, 1.0))


def composite_ss_overlay(canvas: np.ndarray, edit_mask: np.ndarray, overlay_ss: Image.Image) -> None:
    """将 4x 超采样 RGBA 矢量图层降采样并叠加到正脸画布与编辑蒙版。"""
    ov = np.array(overlay_ss.resize((ORTHO_SIZE, ORTHO_SIZE), Image.Resampling.LANCZOS), dtype=np.float32)
    a = ov[:, :, 3] / 255.0
    rgb = ov[:, :, :3]
    canvas[:] = canvas * (1.0 - a[:, :, None]) + rgb * a[:, :, None]
    edit_mask[:] = np.maximum(edit_mask, np.clip(a * 1.15, 0.0, 1.0))


def new_ss() -> Tuple[Image.Image, ImageDraw.ImageDraw]:
    im = Image.new("RGBA", (ORTHO_SIZE * SS, ORTHO_SIZE * SS), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def draw_smooth_polyline(draw: ImageDraw.ImageDraw, pts: list[Tuple[float, float]], color: tuple, width: float) -> None:
    spts = [(x * SS, y * SS) for x, y in pts]
    w = max(2, int(round(width * SS)))
    draw.line(spts, fill=color, width=w, joint="curve")
    r = w / 2.0
    for sx, sy in (spts[0], spts[-1]):
        draw.ellipse((sx - r, sy - r, sx + r, sy + r), fill=color)


def quad_curve(p0: Tuple[float, float], p1: Tuple[float, float], p2: Tuple[float, float], n: int = 28) -> list[Tuple[float, float]]:
    pts = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        pts.append((mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0], mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]))
    return pts


def draw_tapered_lash_arc(
    draw: ImageDraw.ImageDraw,
    p0: Tuple[float, float],
    p1: Tuple[float, float],
    p2: Tuple[float, float],
    color: tuple,
    max_w: float,
    min_w: float = 2.5,
) -> None:
    pts = quad_curve(p0, p1, p2, 32)
    for i in range(len(pts) - 1):
        t = i / (len(pts) - 1)
        w = min_w + (max_w - min_w) * np.sin(t * np.pi)
        r = (w * SS) / 2.0
        x, y = pts[i][0] * SS, pts[i][1] * SS
        x2, y2 = pts[i + 1][0] * SS, pts[i + 1][1] * SS
        draw.line([(x, y), (x2, y2)], fill=color, width=max(2, int(round(w * SS))))
        draw.ellipse((x - r, y - r, x + r, y + r), fill=color)


def synthesize_expressions(base_rgb: np.ndarray) -> dict[str, Tuple[np.ndarray, np.ndarray]]:
    """生成 6 套盲盒正脸表情：(rgb_float32, edit_mask_float32)。"""
    # 自动采样原脸两侧上下眼周肤色（准确匹配光照与红润度）
    l_top = sample_median_skin(base_rgb, 130, 224, 210, 248)
    l_bot = sample_median_skin(base_rgb, 120, 352, 200, 376)
    r_top = sample_median_skin(base_rgb, 360, 228, 440, 252)
    r_bot = sample_median_skin(base_rgb, 370, 358, 448, 384)
    m_top = sample_median_skin(base_rgb, 240, 374, 322, 396)
    m_bot = sample_median_skin(base_rgb, 242, 444, 320, 466)
    lb_col = sample_median_skin(base_rgb, 128, 174, 212, 192)
    rb_col = sample_median_skin(base_rgb, 352, 176, 440, 194)

    def clear_eyes(canvas: np.ndarray, mask: np.ndarray, soft_lid_tint: float = 0.22) -> None:
        paint_region_replace(canvas, mask, base_rgb, L_EYE_CX - 6, L_EYE_CY + 2, 92, 60, l_top, l_bot, hair_protect=True)
        paint_region_replace(canvas, mask, base_rgb, R_EYE_CX + 6, R_EYE_CY + 2, 92, 60, r_top, r_bot, hair_protect=True)
        # 柔化外眼角小睫毛残留
        paint_region_replace(canvas, mask, base_rgb, 88, 286, 26, 26, l_top, l_bot, hair_protect=True)
        paint_region_replace(canvas, mask, base_rgb, 482, 292, 26, 26, r_top, r_bot, hair_protect=True)
        if soft_lid_tint > 0:
            add_blush(canvas, mask, L_EYE_CX, L_EYE_CY - 12, 54, 18, (242, 162, 160), soft_lid_tint)
            add_blush(canvas, mask, R_EYE_CX, R_EYE_CY - 12, 54, 18, (242, 162, 160), soft_lid_tint)

    def clear_mouth(canvas: np.ndarray, mask: np.ndarray) -> None:
        paint_region_replace(canvas, mask, base_rgb, MOUTH_CX, MOUTH_CY, 56, 30, m_top, m_bot, hair_protect=False)

    def clear_brows(canvas: np.ndarray, mask: np.ndarray) -> None:
        paint_region_replace(canvas, mask, base_rgb, L_BROW_CX, L_BROW_CY, 58, 24, lb_col, l_top, hair_protect=True)
        paint_region_replace(canvas, mask, base_rgb, R_BROW_CX, R_BROW_CY, 58, 24, rb_col, r_top, hair_protect=True)

    results: dict[str, Tuple[np.ndarray, np.ndarray]] = {}

    # 1. tired: 原生疲惫呆萌表情（零改动）
    results["tired"] = (base_rgb.astype(np.float32), np.zeros((ORTHO_SIZE, ORTHO_SIZE), dtype=np.float32))

    # 2. blink: 优雅闭眼 ◡ ◡
    c = base_rgb.astype(np.float32).copy()
    m = np.zeros((ORTHO_SIZE, ORTHO_SIZE), dtype=np.float32)
    clear_eyes(c, m, soft_lid_tint=0.20)
    ov, d = new_ss()
    # 左眼向下优雅弯弧 + 外眼角小睫毛
    draw_tapered_lash_arc(d, (106, 294), (168, 326), (222, 302), LASH_COLOR, max_w=11.0, min_w=3.5)
    draw_smooth_polyline(d, quad_curve((112, 296), (96, 290), (86, 278)), LASH_COLOR, 5.0)
    draw_smooth_polyline(d, quad_curve((104, 302), (90, 300), (82, 292)), LASH_COLOR, 3.8)
    # 柔和双眼皮细纹
    draw_smooth_polyline(d, quad_curve((122, 278), (168, 294), (210, 282)), LASH_SOFT, 2.2)
    # 右眼
    draw_tapered_lash_arc(d, (346, 306), (402, 330), (464, 300), LASH_COLOR, max_w=11.0, min_w=3.5)
    draw_smooth_polyline(d, quad_curve((458, 302), (474, 296), (484, 284)), LASH_COLOR, 5.0)
    draw_smooth_polyline(d, quad_curve((466, 308), (480, 306), (488, 298)), LASH_COLOR, 3.8)
    draw_smooth_polyline(d, quad_curve((358, 284), (402, 298), (446, 284)), LASH_SOFT, 2.2)
    composite_ss_overlay(c, m, ov)
    results["blink"] = (c, m)

    # 3. focused: 保留晶莹原眼 + 増亮星星高光 + 略微内压斗志眉 + 抿嘴鼓劲
    c = base_rgb.astype(np.float32).copy()
    m = np.zeros((ORTHO_SIZE, ORTHO_SIZE), dtype=np.float32)
    clear_brows(c, m)
    clear_mouth(c, m)
    add_blush(c, m, L_CHEEK_CX, L_CHEEK_CY, 56, 34, BLUSH_WARM, 0.16)
    add_blush(c, m, R_CHEEK_CX, R_CHEEK_CY, 56, 34, BLUSH_WARM, 0.16)
    ov, d = new_ss()
    # 微压眉心专注眉
    draw_tapered_lash_arc(d, (124, 198), (174, 200), (220, 214), BROW_COLOR, max_w=10.5, min_w=4.5)
    draw_tapered_lash_arc(d, (348, 218), (398, 204), (448, 202), BROW_COLOR, max_w=10.5, min_w=4.5)
    # 瞳孔内提亮高光点
    for hx, hy, hr in [(148, 278, 8.5), (182, 314, 4.2), (382, 285, 8.5), (416, 318, 4.2)]:
        d.ellipse(((hx - hr) * SS, (hy - hr) * SS, (hx + hr) * SS, (hy + hr) * SS), fill=(255, 255, 255, 245))
    # 专注抿嘴小横弧
    draw_smooth_polyline(d, quad_curve((250, 422), (281, 412), (312, 422)), LIP_OUTLINE, 5.5)
    draw_smooth_polyline(d, quad_curve((260, 429), (281, 434), (302, 429)), (236, 134, 128, 135), 4.5)
    composite_ss_overlay(c, m, ov)
    results["focused"] = (c, m)

    # 4. effort: 萌系 > < 发力紧闭眼 + 暖桃深腮红 + 咬劲小 ω/o 嘴
    c = base_rgb.astype(np.float32).copy()
    m = np.zeros((ORTHO_SIZE, ORTHO_SIZE), dtype=np.float32)
    clear_eyes(c, m, soft_lid_tint=0.28)
    clear_brows(c, m)
    clear_mouth(c, m)
    add_blush(c, m, L_CHEEK_CX + 6, L_CHEEK_CY - 4, 66, 40, BLUSH_WARM, 0.34)
    add_blush(c, m, R_CHEEK_CX - 6, R_CHEEK_CY - 4, 66, 40, BLUSH_WARM, 0.34)
    ov, d = new_ss()
    # 微拧眉
    draw_tapered_lash_arc(d, (124, 198), (176, 206), (222, 222), BROW_COLOR, max_w=10.5, min_w=4.5)
    draw_tapered_lash_arc(d, (346, 224), (394, 210), (446, 202), BROW_COLOR, max_w=10.5, min_w=4.5)
    # 左眼 ">" 萌系发力弯眼
    draw_smooth_polyline(d, quad_curve((112, 270), (166, 286), (218, 304)), LASH_COLOR, 11.5)
    draw_smooth_polyline(d, quad_curve((116, 330), (166, 318), (218, 304)), LASH_COLOR, 10.5)
    # 右眼 "<"
    draw_smooth_polyline(d, quad_curve((456, 276), (402, 290), (350, 308)), LASH_COLOR, 11.5)
    draw_smooth_polyline(d, quad_curve((452, 334), (402, 322), (350, 308)), LASH_COLOR, 10.5)
    # 发力鼓劲小嘴（微微嘟起可爱 "o"）
    d.ellipse((262 * SS, 408 * SS, 300 * SS, 434 * SS), fill=(214, 96, 104, 240), outline=LIP_OUTLINE, width=int(4.5 * SS))
    d.ellipse((270 * SS, 418 * SS, 292 * SS, 431 * SS), fill=(244, 148, 152, 220))
    composite_ss_overlay(c, m, ov)
    results["effort"] = (c, m)

    # 5. happy: 弯月笑眼 ^ ^ + 暖桃腮红 + 甜美上扬微笑
    c = base_rgb.astype(np.float32).copy()
    m = np.zeros((ORTHO_SIZE, ORTHO_SIZE), dtype=np.float32)
    clear_eyes(c, m, soft_lid_tint=0.22)
    clear_mouth(c, m)
    add_blush(c, m, L_CHEEK_CX + 6, L_CHEEK_CY - 4, 68, 42, BLUSH_PEACH, 0.30)
    add_blush(c, m, R_CHEEK_CX - 6, R_CHEEK_CY - 4, 68, 42, BLUSH_PEACH, 0.30)
    ov, d = new_ss()
    # 左眼弯月笑眼 "^" + 俏皮外睫毛
    draw_tapered_lash_arc(d, (106, 316), (166, 250), (222, 312), LASH_COLOR, max_w=13.5, min_w=4.0)
    draw_smooth_polyline(d, quad_curve((108, 304), (92, 292), (84, 276)), LASH_COLOR, 5.2)
    draw_smooth_polyline(d, quad_curve((120, 330), (166, 322), (210, 328)), (238, 152, 156, 120), 6.5)
    # 右眼弯月笑眼 "^"
    draw_tapered_lash_arc(d, (346, 316), (402, 254), (464, 320), LASH_COLOR, max_w=13.5, min_w=4.0)
    draw_smooth_polyline(d, quad_curve((462, 308), (478, 296), (486, 280)), LASH_COLOR, 5.2)
    draw_smooth_polyline(d, quad_curve((358, 334), (402, 326), (448, 332)), (238, 152, 156, 120), 6.5)
    # 甜美上扬微笑嘴
    draw_smooth_polyline(d, quad_curve((242, 412), (281, 444), (320, 412)), LIP_OUTLINE, 6.2)
    draw_smooth_polyline(d, quad_curve((258, 434), (281, 443), (304, 434)), (242, 146, 142, 130), 4.8)
    composite_ss_overlay(c, m, ov)
    results["happy"] = (c, m)

    # 6. relieved: 眉眼弯弯大笑 + 开心张口笑 "D" + 饱满暖腮红
    c = base_rgb.astype(np.float32).copy()
    m = np.zeros((ORTHO_SIZE, ORTHO_SIZE), dtype=np.float32)
    clear_eyes(c, m, soft_lid_tint=0.26)
    clear_brows(c, m)
    clear_mouth(c, m)
    add_blush(c, m, L_CHEEK_CX + 6, L_CHEEK_CY - 6, 72, 44, BLUSH_PEACH, 0.36)
    add_blush(c, m, R_CHEEK_CX - 6, R_CHEEK_CY - 6, 72, 44, BLUSH_PEACH, 0.36)
    ov, d = new_ss()
    # 喜悦舒展上扬眉
    draw_tapered_lash_arc(d, (124, 200), (172, 184), (218, 198), BROW_COLOR, max_w=9.5, min_w=4.0)
    draw_tapered_lash_arc(d, (350, 202), (398, 188), (446, 204), BROW_COLOR, max_w=9.5, min_w=4.0)
    # 开心大笑弯月眼 "^ ^"
    draw_tapered_lash_arc(d, (104, 314), (166, 240), (224, 308), LASH_COLOR, max_w=14.0, min_w=4.2)
    draw_smooth_polyline(d, quad_curve((106, 302), (90, 288), (82, 272)), LASH_COLOR, 5.2)
    draw_tapered_lash_arc(d, (344, 312), (402, 246), (466, 318), LASH_COLOR, max_w=14.0, min_w=4.2)
    draw_smooth_polyline(d, quad_curve((464, 306), (480, 292), (488, 276)), LASH_COLOR, 5.2)
    # 开心张口笑 "D"
    top_edge = quad_curve((238, 404), (281, 412), (324, 404), 20)
    bot_edge = quad_curve((324, 404), (281, 468), (238, 404), 24)
    poly_ss = [(x * SS, y * SS) for x, y in (top_edge + bot_edge[1:])]
    d.polygon(poly_ss, fill=MOUTH_INNER)
    # 小白牙高光
    tooth_top = quad_curve((248, 406), (281, 412), (314, 406), 14)
    tooth_bot = quad_curve((314, 415), (281, 421), (248, 415), 14)
    d.polygon([(x * SS, y * SS) for x, y in (tooth_top + tooth_bot)], fill=TOOTH_WHITE)
    # 粉红小舌头
    d.ellipse((258 * SS, 426 * SS, 304 * SS, 456 * SS), fill=TONGUE_COLOR)
    # 重新描清晰深棕唇边
    d.line(poly_ss + [poly_ss[0]], fill=LIP_OUTLINE, width=int(5.2 * SS), joint="curve")
    composite_ss_overlay(c, m, ov)
    results["relieved"] = (c, m)

    return results


def save_preview_sheet(exprs: dict[str, Tuple[np.ndarray, np.ndarray]]) -> None:
    order = ["tired", "blink", "focused", "effort", "happy", "relieved"]
    labels = {
        "tired": "tired (LV.01)",
        "blink": "blink (auto)",
        "focused": "focused (LV.02)",
        "effort": "effort (hold/squeeze)",
        "happy": "happy (LV.03)",
        "relieved": "relieved (outro)",
    }
    tile = 340
    pad = 16
    top_label = 34
    cols, rows = 3, 2
    sheet = Image.new("RGB", (cols * tile + (cols + 1) * pad, rows * (tile + top_label) + (rows + 1) * pad), (18, 22, 42))
    draw = ImageDraw.Draw(sheet)

    for idx, key in enumerate(order):
        r, c = divmod(idx, cols)
        x0 = pad + c * (tile + pad)
        y0 = pad + r * (tile + top_label + pad)
        im_rgb = np.clip(exprs[key][0], 0, 255).astype(np.uint8)
        thumb = Image.fromarray(im_rgb).resize((tile, tile), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (x0, y0 + top_label))
        draw.text((x0 + 8, y0 + 8), labels[key], fill=(0, 229, 195))

    PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(PREVIEW_PATH)
    print(f"  Saved preview sheet: {PREVIEW_PATH}")


def bake_inverse_uv(
    base_atlas: np.ndarray,
    tris: np.ndarray,
    expr_rgb: np.ndarray,
    edit_mask: np.ndarray,
) -> np.ndarray:
    """将 512x512 正脸表情通过三角面重心坐标逆向烘焙回 2048x2048 xatlas UV 图集。"""
    ah, aw, _ = base_atlas.shape
    out = base_atlas.astype(np.float32).copy()
    painted_flag = np.zeros((ah, aw), dtype=np.uint8)
    delta_rgb = np.zeros((ah, aw, 3), dtype=np.float32)
    delta_a = np.zeros((ah, aw), dtype=np.float32)

    base_lum = 0.299 * base_atlas[:, :, 0] + 0.587 * base_atlas[:, :, 1] + 0.114 * base_atlas[:, :, 2]

    for row in tris:
        x0, y0, _z0, u0, v0, x1, y1, _z1, u1, v1, x2, y2, _z2, u2, v2 = row
        # 跳过非正面UV越界三角
        tu0, tv0 = u0 * (aw - 1), v0 * (ah - 1)
        tu1, tv1 = u1 * (aw - 1), v1 * (ah - 1)
        tu2, tv2 = u2 * (aw - 1), v2 * (ah - 1)
        minx = max(0, int(np.floor(min(tu0, tu1, tu2))))
        maxx = min(aw - 1, int(np.ceil(max(tu0, tu1, tu2))))
        miny = max(0, int(np.floor(min(tv0, tv1, tv2))))
        maxy = min(ah - 1, int(np.ceil(max(tv0, tv1, tv2))))
        if maxx < minx or maxy < miny:
            continue
        # 跳过大跨度 wrap 三角面
        if (maxx - minx) > aw * 0.25 or (maxy - miny) > ah * 0.25:
            continue

        denom = (tv1 - tv2) * (tu0 - tu2) + (tu2 - tu1) * (tv0 - tv2)
        if abs(denom) < 1e-5:
            continue

        yy, xx = np.mgrid[miny : maxy + 1, minx : maxx + 1]
        w0 = ((tv1 - tv2) * (xx - tu2) + (tu2 - tu1) * (yy - tv2)) / denom
        w1 = ((tv2 - tv0) * (xx - tu2) + (tu0 - tu2) * (yy - tv2)) / denom
        w2 = 1.0 - w0 - w1
        m = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        if not m.any():
            continue

        ww0, ww1, ww2 = w0[m], w1[m], w2[m]
        wx = ww0 * x0 + ww1 * x1 + ww2 * x2
        wy = ww0 * y0 + ww1 * y1 + ww2 * y2
        opx, opy = to_ortho_px(wx, wy)
        in_ortho = (opx >= 0) & (opx < ORTHO_SIZE - 1) & (opy >= 0) & (opy < ORTHO_SIZE - 1)
        if not in_ortho.any():
            continue

        ys = yy[m][in_ortho]
        xs = xx[m][in_ortho]
        fx = opx[in_ortho].astype(np.float32)
        fy = opy[in_ortho].astype(np.float32)

        # 双线性采样正脸修改蒙版
        ix = np.floor(fx).astype(np.int32)
        iy = np.floor(fy).astype(np.int32)
        dx = fx - ix
        dy = fy - iy
        a00 = edit_mask[iy, ix]
        a10 = edit_mask[iy, ix + 1]
        a01 = edit_mask[iy + 1, ix]
        a11 = edit_mask[iy + 1, ix + 1]
        ma = (a00 * (1 - dx) + a10 * dx) * (1 - dy) + (a01 * (1 - dx) + a11 * dx) * dy

        hit = ma > 0.015
        if not hit.any():
            continue

        ys, xs, ma = ys[hit], xs[hit], ma[hit]
        ix, iy = ix[hit], iy[hit]
        dx, dy = dx[hit][:, None], dy[hit][:, None]

        # 采样表情颜色
        c00 = expr_rgb[iy, ix]
        c10 = expr_rgb[iy, ix + 1]
        c01 = expr_rgb[iy + 1, ix]
        c11 = expr_rgb[iy + 1, ix + 1]
        col = (c00 * (1 - dx) + c10 * dx) * (1 - dy) + (c01 * (1 - dx) + c11 * dx) * dy

        # 仅在明显属于发丝区域（y > 125 即眼上刘海）保护深棕发丝
        wy_hit = wy[in_ortho][hit]
        is_bang_hair = (wy_hit > 125.0) & (base_lum[ys, xs] < 72.0)
        ma = np.where(is_bang_hair, 0.0, ma)
        active = ma > 0.015
        if not active.any():
            continue

        ys, xs, ma, col = ys[active], xs[active], ma[active], col[active]
        out[ys, xs] = out[ys, xs] * (1.0 - ma[:, None]) + col * ma[:, None]
        delta_rgb[ys, xs] = out[ys, xs]
        delta_a[ys, xs] = np.maximum(delta_a[ys, xs], ma)
        painted_flag[ys, xs] = 1

    # 4px 边缘扩边（防止 xatlas UV 岛边界产生 mipmap 接缝）
    cur_mask = painted_flag.copy()
    cur_rgb = delta_rgb.copy()
    kernel = np.ones((3, 3), dtype=np.uint8)
    for _ in range(4):
        dil_mask = cv2.dilate(cur_mask, kernel, iterations=1)
        ring = (dil_mask == 1) & (cur_mask == 0)
        if not ring.any():
            break
        # 仅向邻近肤色像素/空接缝扩边（用盒式模糊取邻域均值）
        wsum = cv2.blur(cur_mask.astype(np.float32), (3, 3))
        rsum = cv2.blur(cur_rgb * cur_mask[:, :, None], (3, 3))
        valid = ring & (wsum > 1e-4)
        ry, rx = np.where(valid)
        fill_col = rsum[ry, rx] / wsum[ry, rx, None]
        out[ry, rx] = fill_col
        cur_rgb[ry, rx] = fill_col
        cur_mask[ry, rx] = 1

    return np.clip(out, 0, 255).astype(np.uint8)


def main() -> None:
    if not FBX_PATH.exists():
        raise FileNotFoundError(f"FBX not found: {FBX_PATH}")

    tex_path, tris_path = extract_fbx_data()
    raw_tex = Image.open(tex_path).convert("RGB")
    tex_np = np.array(raw_tex)
    tris = np.array(json.loads(tris_path.read_text(encoding="utf-8")), dtype=np.float32)

    print(f"[2/4] Projecting {len(tris)} front-face triangles to {ORTHO_SIZE}x{ORTHO_SIZE} canvas...")
    base_ortho, _valid = project_ortho_face(tex_np, tris)
    Image.fromarray(base_ortho).save(CACHE_DIR / "face_base_ortho.png")

    print("[3/4] Synthesizing 6 blind-box facial expressions...")
    exprs = synthesize_expressions(base_ortho)
    save_preview_sheet(exprs)

    print(f"[4/4] Inverse barycentric UV baking -> {OUT_DIR} ({ATLAS_SIZE}x{ATLAS_SIZE})...")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    base_atlas = np.array(raw_tex.resize((ATLAS_SIZE, ATLAS_SIZE), Image.Resampling.LANCZOS))

    for name in ("tired", "blink", "focused", "effort", "happy", "relieved"):
        dest = OUT_DIR / f"expr-{name}.jpg"
        if name == "tired":
            Image.fromarray(base_atlas).save(dest, format="JPEG", quality=92, optimize=True)
        else:
            rgb, mask = exprs[name]
            baked = bake_inverse_uv(base_atlas, tris, rgb, mask)
            Image.fromarray(baked).save(dest, format="JPEG", quality=92, optimize=True)
        mb = dest.stat().st_size / (1024 * 1024)
        print(f"  -> {dest.name} ({mb:.2f} MB)")

    print("DONE!")


if __name__ == "__main__":
    main()


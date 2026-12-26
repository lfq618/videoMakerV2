#!/usr/bin/env python3
r"""
videoMakerV2 资产预处理流水线
读取 d:\scysWorks\videoMakerV2\assets\ 下的原始透明 webp（只读不改），输出分层透明 PNG 至:
  public/assets/office-girl-v2/
同时生成深靛背景调试拼图（含锚点可视化）:
  out/assets-v2-debug-sheet.png

产出文件：
  - body-full.png        (690x815 完整坐姿小女孩，用于提肛核心律动)
  - body-ankle.png       (690x815 抠除双鞋后的坐姿身体，保护深色裤脚)
  - shoe-left.png        (690x815 同坐标系左鞋，脚后跟支点旋转)
  - shoe-right.png       (690x815 同坐标系右鞋，脚后跟支点旋转)
  - neck-head.png        (690x815 颈部以上头部/眼罩/上发丝，平滑羽化切口)
  - neck-torso.png       (690x815 颈部以下躯干/椅/腿/鞋 + 补绘肤色颈柱防旋转露缝)
  - desk.png             (优先复用 videoMaker 的透明办公桌素材)
  - expr-happy.png / expr-tired.png / expr-focused.png / expr-shocked.png / expr-frustrated.png / expr-relieved.png
  - anchors.json         (像素锁定尺寸、脚后跟支点、自然抬角、颈部支点、核心中心)
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO = Path(__file__).resolve().parent.parent
ASSETS_DIR = REPO / "assets"
OUT_DIR = REPO / "public" / "assets" / "office-girl-v2"
DEBUG_OUT = REPO / "out" / "assets-v2-debug-sheet.png"

REF_V1_ASSETS = Path(r"D:\scysWorks\videoMaker\public\assets\office-girl")
SRC_SEATED = ASSETS_DIR / "打工人-小女孩-1.webp"
SRC_SHEET = ASSETS_DIR / "打工人-小女孩-3.webp"

# 统一锁定裁剪窗口 (864x1152 -> 690x815)
CROP_BOX = (70, 230, 760, 1045)


def clean_existing_rgba(rgba: np.ndarray, min_area: int = 80) -> np.ndarray:
    """清除 RGBA 四周散落的孤立半透明杂边噪点"""
    out = rgba.copy()
    a = out[:, :, 3]
    mask = (a > 70).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    if n > 1:
        keep = np.zeros_like(mask)
        for i in range(1, n):
            if stats[i, cv2.CC_STAT_AREA] >= min_area:
                keep[labels == i] = 1
        keep_dil = cv2.dilate(keep, np.ones((5, 5), np.uint8), iterations=1)
        out[:, :, 3] = np.where(keep_dil == 1, a, 0)
    return out


def crop_to_alpha(rgba: np.ndarray, pad: int = 10) -> np.ndarray:
    ys, xs = np.where(rgba[:, :, 3] > 20)
    if len(xs) == 0 or len(ys) == 0:
        return rgba
    x1 = max(0, int(xs.min()) - pad)
    y1 = max(0, int(ys.min()) - pad)
    x2 = min(rgba.shape[1], int(xs.max()) + pad + 1)
    y2 = min(rgba.shape[0], int(ys.max()) + pad + 1)
    return rgba[y1:y2, x1:x2]


def find_heel_pivot(mask: np.ndarray) -> Tuple[int, int]:
    ys, xs = np.where(mask > 0)
    if len(xs) == 0:
        return (0, 0)
    x_cut = np.percentile(xs, 84)
    sel = xs >= x_cut
    hx = int(np.median(xs[sel]))
    hy = int(np.percentile(ys[sel], 88))
    return hx, hy


def shoe_bottom_angle(mask: np.ndarray) -> float:
    ys, xs = np.where(mask > 0)
    if len(xs) < 10:
        return 0.0
    x_min, x_max = xs.min(), xs.max()
    pts_x, pts_y = [], []
    for x in range(int(x_min + 0.14 * (x_max - x_min)), int(x_max - 0.10 * (x_max - x_min)), 3):
        col_y = ys[xs == x]
        if len(col_y) > 0:
            pts_x.append(x)
            pts_y.append(col_y.max())
    if len(pts_x) < 4:
        return 0.0
    slope, _ = np.polyfit(pts_x, pts_y, 1)
    return float(np.degrees(np.arctan(slope)))


def segment_shoes(base_rgba: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray, dict]:
    """从 864x1152 坐姿图中精准分离左/右小白鞋"""
    h, w, _ = base_rgba.shape
    rgb = base_rgba[:, :, :3].astype(np.int32)
    a = base_rgba[:, :, 3]
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]

    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    is_light = (a > 60) & (lum > 118) & (sat < 50)

    def extract_largest_in_roi(y1: int, y2: int, x1: int, x2: int) -> np.ndarray:
        cand = np.zeros((h, w), dtype=np.uint8)
        cand[y1:y2, x1:x2] = is_light[y1:y2, x1:x2].astype(np.uint8)
        nl, ll, sl, _ = cv2.connectedComponentsWithStats(cand)
        mask = np.zeros((h, w), dtype=np.uint8)
        if nl > 1:
            best = max(range(1, nl), key=lambda i: sl[i, cv2.CC_STAT_AREA])
            mask = (ll == best).astype(np.uint8)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
        mask = cv2.dilate(mask, np.ones((3, 3), np.uint8), iterations=1)
        dark_pants = (a > 120) & (lum < 85)
        eroded = cv2.erode(mask, np.ones((5, 5), np.uint8))
        mask = np.where((dark_pants == 1) & (eroded == 0), 0, mask).astype(np.uint8)
        return mask

    # 根据检测到的鞋区域范围提取
    mask_l = extract_largest_in_roi(840, 1020, 80, 265)
    mask_r = extract_largest_in_roi(930, 1045, 250, 445)

    def mask_to_rgba(mask: np.ndarray) -> np.ndarray:
        out = np.zeros_like(base_rgba)
        edge_a = cv2.GaussianBlur((mask * 255).astype(np.uint8), (3, 3), 0.7)
        out[:, :, :3] = base_rgba[:, :, :3]
        out[:, :, 3] = np.minimum(a, edge_a)
        return out

    shoe_l = mask_to_rgba(mask_l)
    shoe_r = mask_to_rgba(mask_r)

    lx, ly = find_heel_pivot(mask_l)
    rx, ry = find_heel_pivot(mask_r)
    ang_l = shoe_bottom_angle(mask_l)
    ang_r = shoe_bottom_angle(mask_r)

    keep_dark = (a > 120) & (lum < 74)
    remove_raw = (cv2.dilate(mask_l, np.ones((3, 3), np.uint8)) | cv2.dilate(mask_r, np.ones((3, 3), np.uint8))) & (~keep_dark)
    remove_mask = np.clip(remove_raw.astype(np.float32), 0, 1)

    meta = {
        "leftHeel": [lx, ly],
        "rightHeel": [rx, ry],
        "leftNaturalLiftDeg": round(ang_l, 2),
        "rightNaturalLiftDeg": round(ang_r, 2),
    }
    return shoe_l, shoe_r, remove_mask, meta


def segment_neck_layers(cropped_rgba: np.ndarray) -> Tuple[np.ndarray, np.ndarray, Tuple[int, int]]:
    """
    在 690x815 裁剪坐标系下分离头部与躯干（供颈部运动左右倾 / 仰头 / 低头）
    - 自动定位黄 T 恤领口上缘
    - 构造平滑弧形颈部切口（避开椅子靠背右侧区域，只切女孩头部与上发丝）
    - 在躯干层领口后方补绘柔和肤色颈柱，防止头部倾斜时露出透明缝隙
    """
    h, w, _ = cropped_rgba.shape
    rgb = cropped_rgba[:, :, :3].astype(np.int32)
    a = cropped_rgba[:, :, 3]
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]

    # 定位黄 T 恤领口（仅在颈部上方 22px 的窄条内，并排除右侧椅背干扰，再左偏回真实颈椎轴心）
    yellow = (a > 120) & (r > 190) & (g > 150) & (b < 140) & (r > b + 70)
    yy, yx = np.where(yellow)
    if len(yy) > 0:
        shirt_top_y = int(np.percentile(yy, 2))
        shirt_x_min = int(np.percentile(yx, 8))
        shirt_x_max = int(np.percentile(yx, 92))
        # 角色呈 3/4 朝左坐姿，真实颈椎/下巴中心略偏黄色衣身左-中段 (~38% 宽度处)
        neck_x = int(shirt_x_min + (shirt_x_max - shirt_x_min) * 0.44)
        neck_y = int(shirt_top_y + 22)
    else:
        neck_x, neck_y = 450, 224

    xs_grid, ys_grid = np.meshgrid(np.arange(w), np.arange(h))

    # 严格排除右侧灰色办公椅靠背（低饱和、中灰偏冷蓝、位于头部右侧外缘）
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    chair_like = (
        (a > 80)
        & (xs_grid > neck_x + 78)
        & (ys_grid > neck_y - 110)
        & (lum > 46)
        & (lum < 148)
        & (sat < 36)
        & (b >= r - 4)
    )
    # 同时排除最右侧明显处于椅背边缘的孤立灰柱
    right_chair_cut = (xs_grid > neck_x + 112) & (lum > 52) & (sat < 30) & (b >= r - 2)
    chair_like = chair_like | right_chair_cut

    # 构建平滑弧形切线：围绕 neck_x 形成柔和下凸弧（刚好覆盖下巴与上颈）
    dx = (xs_grid - neck_x).astype(np.float32)
    cut_y = neck_y - 6.0 + np.clip((dx / 92.0) ** 2, 0.0, 2.2) * 14.0
    in_head_band = (xs_grid >= neck_x - 165) & (xs_grid <= neck_x + 145) & (ys_grid <= cut_y + 6)
    head_mask = in_head_band & (~chair_like)
    # 排除黄色 T 恤领口像素（哪怕稍微偏上也不跟头转）
    shirt_exclude = (yellow & (ys_grid > neck_y - 24)) | (
        (a > 80) & (r > 180) & (g > 138) & (b < 155) & (r > b + 52) & (ys_grid > neck_y - 18)
    )
    head_mask = head_mask & (~shirt_exclude)

    head_bin = (head_mask & (a > 20)).astype(np.uint8)
    nh, lh, sh, _ = cv2.connectedComponentsWithStats(head_bin)
    if nh > 1:
        best_h = max(range(1, nh), key=lambda i: sh[i, cv2.CC_STAT_AREA])
        head_bin = (lh == best_h).astype(np.uint8)
    head_bin = cv2.morphologyEx(head_bin, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))

    head_alpha_f = head_bin.astype(np.float32)
    dist_below = np.clip((ys_grid - (cut_y - 12.0)) / 18.0, 0.0, 1.0)
    feather_factor = np.where(ys_grid > cut_y - 12.0, 1.0 - dist_below, 1.0)
    head_alpha = cv2.GaussianBlur((head_alpha_f * feather_factor * 255.0).astype(np.uint8), (5, 5), 1.0)

    head_rgba = cropped_rgba.copy()
    head_rgba[:, :, 3] = np.minimum(a, head_alpha)

    torso_keep = np.clip(
        1.0 - (head_bin.astype(np.float32) * (1.0 - np.clip((ys_grid - (cut_y - 38.0)) / 38.0, 0.0, 1.0))),
        0.0,
        1.0,
    )
    torso_rgba = cropped_rgba.copy()
    torso_a = (a.astype(np.float32) * torso_keep).astype(np.uint8)
    torso_rgba[:, :, 3] = cv2.GaussianBlur(torso_a, (3, 3), 0.5)

    # 领口后方补绘暖肤色颈柱 + 深棕发影，避免偏头时出现透明缝隙
    stub = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stub)
    sd.ellipse((neck_x - 68, neck_y - 72, neck_x + 70, neck_y + 26), fill=(36, 26, 26, 225))
    sd.rounded_rectangle((neck_x - 22, neck_y - 48, neck_x + 22, neck_y + 24), radius=19, fill=(238, 198, 182, 255))
    sd.ellipse((neck_x - 19, neck_y - 34, neck_x + 19, neck_y - 4), fill=(212, 162, 146, 175))
    stub_np = np.array(stub.filter(ImageFilter.GaussianBlur(radius=1.2)))

    torso_out = np.array(Image.alpha_composite(Image.fromarray(stub_np), Image.fromarray(torso_rgba)))

    # 视觉颈椎旋转枢轴（位于领口正上方下巴底部）
    pivot_y = max(120, neck_y - 18)
    return head_rgba, torso_out, (neck_x, pivot_y)


def extract_expression_sprites(sheet_rgba: np.ndarray) -> dict[str, np.ndarray]:
    """从 864x1152 2x3 表情表中自动提取 6 张高清透明表情精灵"""
    # 固定按 2 行 x 3 列次序映射：
    # 上行: happy(活力), tired(疲惫), focused(专注)
    # 下行: shocked(震惊), frustrated(抓狂), relieved(放松)
    names_grid = [
        ["happy", "tired", "focused"],
        ["shocked", "frustrated", "relieved"],
    ]
    h, w, _ = sheet_rgba.shape
    a_bin = (sheet_rgba[:, :, 3] > 60).astype(np.uint8)
    dil = cv2.dilate(a_bin, np.ones((11, 11), np.uint8))
    n, labels, stats, centroids = cv2.connectedComponentsWithStats(dil)

    comps = []
    for i in range(1, n):
        area = stats[i, cv2.CC_STAT_AREA]
        if area > 10000:
            x1 = max(0, int(stats[i, cv2.CC_STAT_LEFT]) - 4)
            y1 = max(0, int(stats[i, cv2.CC_STAT_TOP]) - 4)
            x2 = min(w, int(stats[i, cv2.CC_STAT_LEFT] + stats[i, cv2.CC_STAT_WIDTH]) + 4)
            y2 = min(h, int(stats[i, cv2.CC_STAT_TOP] + stats[i, cv2.CC_STAT_HEIGHT]) + 4)
            cx, cy = float(centroids[i, 0]), float(centroids[i, 1])
            comps.append((cy, cx, x1, y1, x2, y2))

    # 分为上下两行，每行按 x 排序
    top_row = sorted([c for c in comps if c[0] < h * 0.55], key=lambda t: t[1])
    bot_row = sorted([c for c in comps if c[0] >= h * 0.55], key=lambda t: t[1])

    sprites: dict[str, np.ndarray] = {}
    for row_idx, row_comps in enumerate([top_row, bot_row]):
        for col_idx, comp in enumerate(row_comps[:3]):
            name = names_grid[row_idx][col_idx]
            _, _, x1, y1, x2, y2 = comp
            raw_crop = sheet_rgba[y1:y2, x1:x2]
            cleaned = clean_existing_rgba(raw_crop, min_area=120)
            trimmed = crop_to_alpha(cleaned, pad=8)
            # 等比放大至统一高度 760px 并轻度锐化，保证结算页/切换时锐利清晰
            target_h = 760
            scale = target_h / max(1, trimmed.shape[0])
            im = Image.fromarray(trimmed).resize(
                (max(1, int(round(trimmed.shape[1] * scale))), target_h),
                Image.Resampling.LANCZOS,
            )
            im = im.filter(ImageFilter.UnsharpMask(radius=0.8, percent=70, threshold=2))
            sprites[name] = np.array(im)

    return sprites


def main() -> None:
    if not SRC_SEATED.exists() or not SRC_SHEET.exists():
        raise FileNotFoundError(f"缺少原始素材文件: {SRC_SEATED} / {SRC_SHEET}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    DEBUG_OUT.parent.mkdir(parents=True, exist_ok=True)

    print("[1/5] 准备办公桌素材 desk.png ...")
    desk_src = REF_V1_ASSETS / "desk.png"
    desk_dest = OUT_DIR / "desk.png"
    if desk_src.exists():
        shutil.copy2(desk_src, desk_dest)
        desk_im = Image.open(desk_dest)
        desk_w, desk_h = desk_im.size
        print(f"  复用 V1 透明办公桌: {desk_w}x{desk_h}")
    else:
        # 兜底生成一张极简白桌面透明图
        desk_w, desk_h = 790, 520
        fallback = Image.new("RGBA", (desk_w, desk_h), (0, 0, 0, 0))
        d = ImageDraw.Draw(fallback)
        d.rounded_rectangle((30, 120, 760, 162), radius=14, fill=(236, 238, 243, 255))
        d.rectangle((66, 162, 92, 500), fill=(212, 220, 232, 255))
        d.rectangle((698, 162, 724, 500), fill=(212, 220, 232, 255))
        fallback.save(desk_dest)
        print(f"  生成兜底办公桌: {desk_w}x{desk_h}")

    print("[2/5] 清洗坐姿原图并分离左右小白鞋（脚尖模式） ...")
    seated_raw = np.array(Image.open(SRC_SEATED).convert("RGBA"))
    seated = clean_existing_rgba(seated_raw, min_area=100)
    shoe_l_full, shoe_r_full, remove_mask, shoe_meta = segment_shoes(seated)
    print(f"  shoe_meta: {shoe_meta}")

    cx1, cy1, cx2, cy2 = CROP_BOX
    body_w, body_h = cx2 - cx1, cy2 - cy1

    body_full = seated[cy1:cy2, cx1:cx2]
    Image.fromarray(body_full).save(OUT_DIR / "body-full.png")

    body_ankle = seated.copy()
    keep_a = (1.0 - remove_mask) * body_ankle[:, :, 3].astype(np.float32)
    body_ankle[:, :, 3] = np.clip(keep_a, 0, 255).astype(np.uint8)
    Image.fromarray(body_ankle[cy1:cy2, cx1:cx2]).save(OUT_DIR / "body-ankle.png")

    Image.fromarray(shoe_l_full[cy1:cy2, cx1:cx2]).save(OUT_DIR / "shoe-left.png")
    Image.fromarray(shoe_r_full[cy1:cy2, cx1:cx2]).save(OUT_DIR / "shoe-right.png")

    # 也把 V1 已对齐的表情图（若存在）同步复制过来供无缝切换，没有也没关系
    for optional_name in ["body-focused-zh.png", "body-happy-zh.png", "body-tired-en.png", "body-focused-en.png", "body-happy-en.png"]:
        src_opt = REF_V1_ASSETS / optional_name
        if src_opt.exists():
            shutil.copy2(src_opt, OUT_DIR / optional_name)

    print("[3/5] 分离颈部旋转层 neck-head.png / neck-torso.png（颈部模式） ...")
    head_rgba, torso_rgba, (neck_x, neck_y) = segment_neck_layers(body_full)
    Image.fromarray(head_rgba).save(OUT_DIR / "neck-head.png")
    Image.fromarray(torso_rgba).save(OUT_DIR / "neck-torso.png")
    print(f"  neckPivot (crop coords): [{neck_x}, {neck_y}]")

    print("[4/5] 提取 6 套高清表情精灵（来自 打工人-小女孩-3.webp） ...")
    sheet_rgba = np.array(Image.open(SRC_SHEET).convert("RGBA"))
    sprites = extract_expression_sprites(sheet_rgba)
    for name, arr in sprites.items():
        out_p = OUT_DIR / f"expr-{name}.png"
        Image.fromarray(arr).save(out_p)
        print(f"  expr-{name}.png: {arr.shape[1]}x{arr.shape[0]}")

    # 计算提肛模式核心盆底视觉中心（坐姿骨盆与下腹区域）
    core_center = [int(neck_x - 24), int(neck_y + 298)]

    anchors = {
        "bodyWidth": body_w,
        "bodyHeight": body_h,
        "deskWidth": int(desk_w),
        "deskHeight": int(desk_h),
        "leftHeelPivot": [int(shoe_meta["leftHeel"][0] - cx1), int(shoe_meta["leftHeel"][1] - cy1)],
        "rightHeelPivot": [int(shoe_meta["rightHeel"][0] - cx1), int(shoe_meta["rightHeel"][1] - cy1)],
        "leftNaturalLiftDeg": shoe_meta["leftNaturalLiftDeg"],
        "rightNaturalLiftDeg": shoe_meta["rightNaturalLiftDeg"],
        "neckPivot": [int(neck_x), int(neck_y)],
        "coreCenter": core_center,
    }
    (OUT_DIR / "anchors.json").write_text(json.dumps(anchors, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"  anchors.json: {json.dumps(anchors, ensure_ascii=False)}")

    print(f"[5/5] 生成调试预览拼图 -> {DEBUG_OUT} ...")
    canvas = Image.new("RGBA", (1680, 1140), (14, 19, 44, 255))
    draw = ImageDraw.Draw(canvas)

    def paste_panel(img: Image.Image, label: str, px: int, py: int, maxw: int, maxh: int, accent=(0, 229, 195, 255)):
        copy_im = img.convert("RGBA").copy()
        copy_im.thumbnail((maxw, maxh), Image.Resampling.LANCZOS)
        canvas.alpha_composite(copy_im, (px, py + 22))
        draw.rectangle((px - 2, py + 20, px + maxw + 2, py + maxh + 24), outline=(56, 189, 248, 80), width=1)
        draw.text((px, py + 2), label, fill=accent)

    # 第一排：脚尖合成 + 鞋锚点 / 颈部层测试（偏头 -18° 与 +18°）/ 躯干层
    ankle_comp = Image.open(OUT_DIR / "body-ankle.png").convert("RGBA")
    ankle_comp.alpha_composite(Image.open(OUT_DIR / "shoe-left.png").convert("RGBA"))
    ankle_comp.alpha_composite(Image.open(OUT_DIR / "shoe-right.png").convert("RGBA"))
    ad = ImageDraw.Draw(ankle_comp)
    lx, ly = anchors["leftHeelPivot"]
    rx, ry = anchors["rightHeelPivot"]
    ad.ellipse((lx - 10, ly - 10, lx + 10, ly + 10), fill=(0, 229, 195, 255))
    ad.ellipse((rx - 10, ry - 10, rx + 10, ry + 10), fill=(255, 122, 47, 255))
    paste_panel(ankle_comp, "ANKLE COMPOSITE + HEEL PIVOTS", 24, 16, 300, 350)

    # 颈部左倾 +20° 测试
    torso_im = Image.open(OUT_DIR / "neck-torso.png").convert("RGBA")
    head_im = Image.open(OUT_DIR / "neck-head.png").convert("RGBA")
    head_rot_l = head_im.rotate(20, resample=Image.Resampling.BICUBIC, center=(neck_x, neck_y))
    neck_test_l = Image.alpha_composite(torso_im, head_rot_l)
    nd = ImageDraw.Draw(neck_test_l)
    nd.ellipse((neck_x - 9, neck_y - 9, neck_x + 9, neck_y + 9), fill=(56, 189, 248, 255))
    paste_panel(neck_test_l, "NECK TILT LEFT (+20 deg)", 344, 16, 300, 350, (56, 189, 248, 255))

    # 颈部右倾 -20° 测试
    head_rot_r = head_im.rotate(-20, resample=Image.Resampling.BICUBIC, center=(neck_x, neck_y))
    neck_test_r = Image.alpha_composite(torso_im, head_rot_r)
    paste_panel(neck_test_r, "NECK TILT RIGHT (-20 deg)", 664, 16, 300, 350, (255, 122, 47, 255))

    # 独立 head / torso 切片
    paste_panel(head_im, "neck-head.png", 984, 16, 300, 350, (167, 139, 250, 255))
    paste_panel(torso_im, "neck-torso.png (+neck stub)", 1304, 16, 300, 350, (52, 211, 153, 255))

    # 第二排：6 表情精灵
    for idx, ename in enumerate(["happy", "tired", "focused", "shocked", "frustrated", "relieved"]):
        p = OUT_DIR / f"expr-{ename}.png"
        if p.exists():
            paste_panel(Image.open(p), f"expr-{ename}.png", 24 + idx * 270, 410, 250, 330, (253, 224, 71, 255))

    # 第三排：独立双鞋 + 核心中心 + 办公桌
    sl_crop = Image.open(OUT_DIR / "shoe-left.png").convert("RGBA").crop((0, 560, 280, 815))
    sr_crop = Image.open(OUT_DIR / "shoe-right.png").convert("RGBA").crop((140, 620, 430, 815))
    paste_panel(sl_crop, "shoe-left.png", 24, 775, 260, 260, (0, 229, 195, 255))
    paste_panel(sr_crop, "shoe-right.png", 310, 775, 260, 260, (255, 122, 47, 255))

    core_preview = Image.open(OUT_DIR / "body-full.png").convert("RGBA")
    cd = ImageDraw.Draw(core_preview)
    ccx, ccy = core_center
    cd.ellipse((ccx - 52, ccy - 30, ccx + 52, ccy + 30), outline=(244, 114, 182, 255), width=6)
    cd.ellipse((ccx - 8, ccy - 8, ccx + 8, ccy + 8), fill=(244, 114, 182, 255))
    paste_panel(core_preview, "KEGEL CORE CENTER", 600, 775, 280, 330, (244, 114, 182, 255))

    paste_panel(Image.open(desk_dest), "desk.png", 920, 775, 520, 330, (203, 213, 225, 255))

    canvas.convert("RGB").save(DEBUG_OUT)
    print("DONE!")


if __name__ == "__main__":
    main()

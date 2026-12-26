#!/usr/bin/env python3
"""
腾讯混元 3D（TokenHub API）全自动角色建模 + 自动绑骨蒙皮流水线

流程：
  1. 读取 A-Pose 角色概念图（默认 assets/打工人-A-pose.jpg），标准化尺寸后 Base64 编码
  2. 调用 hy-3d-3.6 提交图生 3D 任务（含 PBR 材质）并轮询至完成，下载静态网格备份
  3. 调用 hy-3d-rigging 对生成模型自动绑骨蒙皮，轮询至完成，下载/解压至 public/models/
  4. 自动执行骨骼/包围盒/面数检查（.glb 调用 inspect_glb.py；.fbx 提示后续 Three.js 检查）
  5. 任务状态缓存至 out/hunyuan3d-jobs.json，支持断点续传避免重复扣费

用法：
  python scripts/generate_hunyuan3d_rigged.py
  python scripts/generate_hunyuan3d_rigged.py --input assets/打工人-A-pose.jpg --face-count 50000
  python scripts/generate_hunyuan3d_rigged.py --force-rig     # 复用网格仅重跑绑骨
  python scripts/generate_hunyuan3d_rigged.py --force-mesh    # 重新生成网格并绑骨
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import subprocess
import sys
import time
import zipfile
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

import requests
from dotenv import load_dotenv
from PIL import Image

REPO = Path(__file__).resolve().parent.parent
DEFAULT_INPUT = REPO / "assets" / "打工人-A-pose.jpg"
MODELS_DIR = REPO / "public" / "models"
STATE_FILE = REPO / "out" / "hunyuan3d-jobs.json"

BASE_URL_CN = "https://tokenhub.tencentmaas.com/v1/api/3d"
BASE_URL_INTL = "https://tokenhub-intl.tencentmaas.com/v1/api/3d"


def redact(text: str, secret: str) -> str:
    if not secret:
        return text
    return text.replace(secret, "***REDACTED***")


def load_state() -> dict[str, Any]:
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_state(state: dict[str, Any]) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")


def encode_image_base64(image_path: Path, max_dim: int = 2048) -> tuple[str, tuple[int, int]]:
    im = Image.open(image_path)
    # 若带透明通道，合成到纯白背景（混元 3D A-Pose 最佳实践）
    if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
        rgba = im.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        im = Image.alpha_composite(bg, rgba).convert("RGB")
    else:
        im = im.convert("RGB")

    w, h = im.size
    if max(w, h) > max_dim:
        scale = max_dim / max(w, h)
        im = im.resize((int(round(w * scale)), int(round(h * scale))), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=95)
    raw_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return raw_b64, im.size


def collect_urls(obj: Any, found: Optional[list[tuple[str, str]]] = None, key_hint: str = "") -> list[tuple[str, str]]:
    """递归提取响应 JSON 中的所有 http(s) URL（保留字段名线索）。"""
    if found is None:
        found = []
    if isinstance(obj, str):
        if obj.startswith("http://") or obj.startswith("https://"):
            found.append((key_hint, obj))
    elif isinstance(obj, dict):
        for k, v in obj.items():
            collect_urls(v, found, f"{key_hint}.{k}" if key_hint else str(k))
    elif isinstance(obj, list):
        for i, item in enumerate(obj):
            collect_urls(item, found, f"{key_hint}[{i}]")
    return found


def url_ext(url: str) -> str:
    path = urlparse(url).path.lower()
    for ext in (".glb", ".gltf", ".fbx", ".zip", ".obj", ".usdz", ".png", ".jpg"):
        if path.endswith(ext):
            return ext
    return ""


def pick_model_url(resp: dict[str, Any], prefer: tuple[str, ...] = (".glb", ".fbx", ".zip", ".gltf")) -> Optional[tuple[str, str]]:
    urls = collect_urls(resp)
    # 过滤掉纯图片预览链接，按偏好扩展名排序
    for ext in prefer:
        for hint, u in urls:
            if url_ext(u) == ext:
                return hint, u
    # 兜底：检查 URL 字符串是否包含模型关键字
    for hint, u in urls:
        low = (hint + " " + u).lower()
        if any(k in low for k in ("glb", "fbx", "model", "file_3d", "result_file")):
            if url_ext(u) not in (".png", ".jpg"):
                return hint, u
    return None


def pick_preview_url(resp: dict[str, Any]) -> Optional[str]:
    for hint, u in collect_urls(resp):
        if url_ext(u) in (".png", ".jpg") or "preview" in hint.lower():
            return u
    return None


def api_post(session: requests.Session, url: str, payload: dict[str, Any], api_key: str, timeout: int = 90) -> tuple[int, dict[str, Any]]:
    resp = session.post(url, json=payload, timeout=timeout)
    try:
        body = resp.json()
    except Exception:
        body = {"raw_text": redact(resp.text[:1000], api_key)}
    return resp.status_code, body


def poll_job(
    session: requests.Session,
    base_url: str,
    model: str,
    job_id: str,
    api_key: str,
    interval_sec: float = 4.0,
    timeout_sec: float = 600.0,
) -> dict[str, Any]:
    query_url = f"{base_url}/query"
    t0 = time.monotonic()
    last_status = None
    attempt = 0

    while True:
        attempt += 1
        elapsed = time.monotonic() - t0
        if elapsed > timeout_sec:
            raise TimeoutError(f"[{model}] Job {job_id} timed out after {timeout_sec:.0f}s")

        code, body = api_post(session, query_url, {"model": model, "id": job_id}, api_key)
        if code >= 500 or code == 429:
            print(f"  [{model}] HTTP {code} (transient, retry #{attempt})...", flush=True)
            time.sleep(max(interval_sec, 6.0))
            continue
        if code >= 400:
            raise RuntimeError(f"[{model}] Query failed HTTP {code}: {redact(json.dumps(body, ensure_ascii=False), api_key)}")

        status = str(body.get("status") or body.get("data", {}).get("status") or "").lower()
        if status != last_status or attempt % 5 == 0:
            print(f"  [{model}] job={job_id} status={status or 'unknown'} elapsed={elapsed:.1f}s", flush=True)
            last_status = status

        if status in ("completed", "succeeded", "success", "done"):
            return body
        if status in ("failed", "error", "canceled", "cancelled"):
            raise RuntimeError(f"[{model}] Job {job_id} failed: {redact(json.dumps(body, ensure_ascii=False), api_key)}")

        time.sleep(interval_sec)


def download_file(url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with requests.get(url, stream=True, timeout=180) as r:
        r.raise_for_status()
        with dest.open("wb") as f:
            for chunk in r.iter_content(chunk_size=65536):
                if chunk:
                    f.write(chunk)
    size_mb = dest.stat().st_size / (1024 * 1024)
    print(f"  Downloaded: {dest} ({size_mb:.2f} MB)", flush=True)
    return dest


def unpack_if_zip(downloaded: Path, target_stem: str) -> Path:
    if downloaded.suffix.lower() != ".zip":
        return downloaded
    extract_dir = downloaded.parent / f"{target_stem}_unpacked"
    extract_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(downloaded, "r") as zf:
        zf.extractall(extract_dir)
    # 优先挑选 .glb，其次 .fbx
    for pat in ("*.glb", "*.fbx", "*.gltf"):
        hits = sorted(extract_dir.rglob(pat))
        if hits:
            picked = hits[0]
            print(f"  Unpacked zip -> {picked}", flush=True)
            return picked
    return downloaded


def submit_mesh_job(
    session: requests.Session,
    base_url: str,
    image_b64: str,
    face_count: int,
    result_format: str,
    api_key: str,
) -> tuple[str, dict[str, Any]]:
    submit_url = f"{base_url}/submit"
    payload: dict[str, Any] = {
        "model": "hy-3d-3.6",
        "image_base64": image_b64,
        "generate_type": "Normal",
        "enable_pbr": True,
        "face_count": face_count,
        "result_format": result_format.upper(),
    }
    print(f"[Stage 1] Submitting hy-3d-3.6 (format={payload['result_format']}, face_count={face_count}, pbr=True)...", flush=True)
    code, body = api_post(session, submit_url, payload, api_key)

    # 若服务端提示 face_count 不合法，自动移除 face_count 重试一次
    if (code == 400 or str(body.get("status", "")).lower() == "failed") and "face_count" in json.dumps(body, ensure_ascii=False).lower():
        print(f"  face_count rejected ({body}), retrying without face_count...", flush=True)
        payload.pop("face_count", None)
        code, body = api_post(session, submit_url, payload, api_key)

    if code >= 400 or str(body.get("status", "")).lower() == "failed":
        raise RuntimeError(f"[hy-3d-3.6] Submit failed HTTP {code}: {redact(json.dumps(body, ensure_ascii=False), api_key)}")

    job_id = str(body.get("id") or body.get("data", {}).get("id") or "")
    if not job_id:
        raise RuntimeError(f"[hy-3d-3.6] Missing job id in response: {redact(json.dumps(body, ensure_ascii=False), api_key)}")
    print(f"  Submitted job_id={job_id}", flush=True)
    return job_id, body


def submit_rig_job(
    session: requests.Session,
    base_url: str,
    mesh_url: str,
    motion_type: Optional[int],
    api_key: str,
) -> tuple[str, dict[str, Any]]:
    submit_url = f"{base_url}/submit"
    payload: dict[str, Any] = {
        "model": "hy-3d-rigging",
        "file_3d": {"url": mesh_url},
    }
    if motion_type is not None:
        payload["motion_type"] = motion_type

    print(f"[Stage 2] Submitting hy-3d-rigging (motion_type={motion_type})...", flush=True)
    code, body = api_post(session, submit_url, payload, api_key)

    # 若接口要求必填 motion_type，自动回退到 26（待机站姿）
    if (code == 400 or str(body.get("status", "")).lower() == "failed") and motion_type is None and "motion" in json.dumps(body, ensure_ascii=False).lower():
        print(f"  motion_type required ({body}), retrying with motion_type=26 (idle)...", flush=True)
        payload["motion_type"] = 26
        code, body = api_post(session, submit_url, payload, api_key)

    if code >= 400 or str(body.get("status", "")).lower() == "failed":
        raise RuntimeError(f"[hy-3d-rigging] Submit failed HTTP {code}: {redact(json.dumps(body, ensure_ascii=False), api_key)}")

    job_id = str(body.get("id") or body.get("data", {}).get("id") or "")
    if not job_id:
        raise RuntimeError(f"[hy-3d-rigging] Missing job id in response: {redact(json.dumps(body, ensure_ascii=False), api_key)}")
    print(f"  Submitted rig job_id={job_id}", flush=True)
    return job_id, body


def main() -> None:
    parser = argparse.ArgumentParser(description="Tencent Hunyuan3D hy-3d-3.6 + hy-3d-rigging pipeline")
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT, help="A-pose character image path")
    parser.add_argument("--api-key", type=str, default="", help="Override HUNYUAN3D_API_KEY")
    parser.add_argument("--region", choices=["cn", "intl"], default="cn", help="TokenHub endpoint region")
    parser.add_argument("--face-count", type=int, default=50000, help="Target mesh face count (default 50000)")
    parser.add_argument("--format", choices=["glb", "fbx"], default="glb", help="Initial mesh result_format")
    parser.add_argument("--motion-type", type=int, default=None, help="Optional hy-3d-rigging motion_type (1..48)")
    parser.add_argument("--force-mesh", action="store_true", help="Ignore cached hy-3d-3.6 job and re-generate")
    parser.add_argument("--force-rig", action="store_true", help="Ignore cached hy-3d-rigging job and re-rig")
    parser.add_argument("--timeout", type=float, default=600.0, help="Polling timeout per stage in seconds")
    args = parser.parse_args()

    load_dotenv(REPO / ".env")
    api_key = (args.api_key or os.environ.get("HUNYUAN3D_API_KEY") or "").strip()
    if not api_key:
        print("[ERR] HUNYUAN3D_API_KEY not found in .env or environment.", file=sys.stderr)
        sys.exit(1)

    if not args.input.exists():
        print(f"[ERR] Input image not found: {args.input}", file=sys.stderr)
        sys.exit(1)

    base_url = BASE_URL_CN if args.region == "cn" else BASE_URL_INTL
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    state = load_state()

    session = requests.Session()
    session.headers.update({
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    })

    # ── Stage 1: hy-3d-3.6 ─────────────────────────────────────────────
    mesh_state = state.get("mesh", {})
    if args.force_mesh or not mesh_state.get("remote_url"):
        raw_b64, img_size = encode_image_base64(args.input)
        print(f"Encoded input image {args.input.name}: {img_size[0]}x{img_size[1]}, b64={len(raw_b64):,} chars", flush=True)

        if args.force_mesh or not mesh_state.get("job_id"):
            job_id, submit_body = submit_mesh_job(session, base_url, raw_b64, args.face_count, args.format, api_key)
            mesh_state = {
                "job_id": job_id,
                "submit_response": submit_body,
                "input_image": str(args.input),
                "submitted_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            }
            state["mesh"] = mesh_state
            save_state(state)
        else:
            job_id = mesh_state["job_id"]
            print(f"[Stage 1] Resuming cached hy-3d-3.6 job_id={job_id}", flush=True)

        result_body = poll_job(session, base_url, "hy-3d-3.6", job_id, api_key, timeout_sec=args.timeout)
        mesh_state["query_response"] = result_body
        state["mesh"] = mesh_state
        save_state(state)

        picked = pick_model_url(result_body, prefer=(".glb", ".fbx", ".zip", ".gltf"))
        if not picked:
            raise RuntimeError(f"No model URL found in hy-3d-3.6 response: {json.dumps(result_body, ensure_ascii=False)[:1500]}")
        hint, remote_url = picked
        ext = url_ext(remote_url) or f".{args.format}"
        local_mesh = MODELS_DIR / f"hunyuan-office-girl-mesh{ext}"
        download_file(remote_url, local_mesh)
        local_mesh = unpack_if_zip(local_mesh, "hunyuan-office-girl-mesh")

        preview_url = pick_preview_url(result_body)
        if preview_url:
            pext = url_ext(preview_url) or ".png"
            download_file(preview_url, REPO / "out" / f"hunyuan-mesh-preview{pext}")

        mesh_state.update({
            "url_hint": hint,
            "remote_url": remote_url,
            "local_path": str(local_mesh),
            "preview_url": preview_url,
            "all_urls": collect_urls(result_body),
        })
        state["mesh"] = mesh_state
        save_state(state)
    else:
        print(f"[Stage 1] Using cached mesh job_id={mesh_state.get('job_id')} -> {mesh_state.get('local_path')}", flush=True)

    mesh_remote_url = mesh_state["remote_url"]

    # ── Stage 2: hy-3d-rigging ─────────────────────────────────────────
    rig_state = state.get("rig", {})
    if args.force_rig or args.force_mesh or not rig_state.get("local_path") or not Path(rig_state.get("local_path", "")).exists():
        if args.force_rig or args.force_mesh or not rig_state.get("job_id"):
            rig_job_id, rig_submit = submit_rig_job(session, base_url, mesh_remote_url, args.motion_type, api_key)
            rig_state = {
                "job_id": rig_job_id,
                "source_mesh_url": mesh_remote_url,
                "submit_response": rig_submit,
                "submitted_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            }
            state["rig"] = rig_state
            save_state(state)
        else:
            rig_job_id = rig_state["job_id"]
            print(f"[Stage 2] Resuming cached hy-3d-rigging job_id={rig_job_id}", flush=True)

        rig_result = poll_job(session, base_url, "hy-3d-rigging", rig_job_id, api_key, timeout_sec=args.timeout)
        rig_state["query_response"] = rig_result
        rig_state["all_urls"] = collect_urls(rig_result)
        state["rig"] = rig_state
        save_state(state)

        picked_rig = pick_model_url(rig_result, prefer=(".glb", ".fbx", ".zip", ".gltf"))
        if not picked_rig:
            raise RuntimeError(f"No rigged model URL found in hy-3d-rigging response: {json.dumps(rig_result, ensure_ascii=False)[:1500]}")
        hint, rig_url = picked_rig
        ext = url_ext(rig_url) or ".glb"
        local_rig = MODELS_DIR / f"office-girl-hunyuan-rigged{ext}"
        download_file(rig_url, local_rig)
        local_rig = unpack_if_zip(local_rig, "office-girl-hunyuan-rigged")

        # 若返回了多个模型文件（例如同时有 .glb 和 .fbx），也记录全部链接方便切换
        for idx, (uhint, uurl) in enumerate(rig_state["all_urls"]):
            uext = url_ext(uurl)
            if uext in (".glb", ".fbx") and uurl != rig_url:
                extra_path = MODELS_DIR / f"office-girl-hunyuan-rigged-alt{idx}{uext}"
                if not extra_path.exists():
                    download_file(uurl, extra_path)

        rig_state.update({
            "url_hint": hint,
            "remote_url": rig_url,
            "local_path": str(local_rig),
        })
        state["rig"] = rig_state
        save_state(state)
    else:
        print(f"[Stage 2] Using cached rigged model -> {rig_state.get('local_path')}", flush=True)

    final_path = Path(rig_state["local_path"])
    print("\n=== DONE ===", flush=True)
    print(f"Final rigged model: {final_path} ({final_path.stat().st_size / (1024*1024):.2f} MB)", flush=True)

    # ── Stage 3: Auto-Inspect ──────────────────────────────────────────
    if final_path.suffix.lower() == ".glb":
        inspect_py = REPO / "scripts" / "inspect_glb.py"
        if inspect_py.exists():
            print("\n[Stage 3] Running inspect_glb.py ...", flush=True)
            subprocess.run([sys.executable, str(inspect_py), str(final_path)], check=False)
    else:
        print(f"\n[Stage 3] Output format is {final_path.suffix}. Inspect skeleton via Three.js FBXLoader in Node.", flush=True)


if __name__ == "__main__":
    main()

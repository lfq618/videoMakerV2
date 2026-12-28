#!/usr/bin/env python3
"""
videoMakerV2 多运动离线自动扒拍 + 人体工学自动编谱 + 专属立体声 SFX 合成脚本

支持运动模式 (--exercise):
  - ankle : 脚尖勾脚 (left / right / both; min_gap >= 0.28s, hold_recovery >= 0.45s)
  - neck  : 颈部拉伸 (left / right / up / down; 安全慢节奏 min_gap >= 0.85s, hold_recovery >= 0.70s)
  - kegel : 提肛律动 (squeeze; 快提 tap >= 0.55s + 慢提 hold 1.8~3.5s + 显式 relax 恢复区 >= 1.5s)

用法示例：
  python scripts/auto_beatmap.py public/bgm.mp3 --exercise ankle --slug demo-canon
  python scripts/auto_beatmap.py public/bgm.mp3 --exercise neck  --slug demo-canon
  python scripts/auto_beatmap.py public/bgm.mp3 --exercise kegel --slug demo-canon
"""

from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import sys
import wave
from pathlib import Path
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np

FIRST_BEAT_LEAD_SEC = 0.08


def slugify(name: str) -> str:
    stem = Path(name).stem.lower()
    cleaned = re.sub(r"[^a-z0-9]+", "-", stem).strip("-")
    return cleaned if cleaned else "daily-song"


def normalize_bpm(raw_bpm: float) -> float:
    bpm = float(raw_bpm)
    if bpm <= 0 or math.isnan(bpm):
        return 120.0
    while bpm < 92.0:
        bpm *= 2.0
    while bpm > 168.0:
        bpm /= 2.0
    return round(bpm, 1)


def select_golden_window(
    y: np.ndarray,
    sr: int,
    onset_env: np.ndarray,
    hop_length: int,
    target_duration: float,
) -> float:
    total_sec = len(y) / sr
    if total_sec <= target_duration + 0.5:
        return 0.0
    fps_env = sr / hop_length
    rms = librosa.feature.rms(y=y, hop_length=hop_length)[0]
    min_len = min(len(rms), len(onset_env))
    rms = rms[:min_len]
    onset = onset_env[:min_len]
    rms_n = rms / (np.max(rms) + 1e-8)
    onset_n = onset / (np.max(onset) + 1e-8)
    energy = 0.55 * rms_n + 0.45 * onset_n
    win_frames = max(1, int(round(target_duration * fps_env)))
    if win_frames >= len(energy):
        return 0.0
    cumsum = np.concatenate(([0.0], np.cumsum(energy)))
    window_sums = cumsum[win_frames:] - cumsum[:-win_frames]
    margin_frames = min(int(round(1.5 * fps_env)), len(window_sums) // 4)
    if margin_frames > 0 and len(window_sums) > margin_frames * 2:
        search = window_sums[margin_frames:-margin_frames]
        best_idx = int(np.argmax(search)) + margin_frames
    else:
        best_idx = int(np.argmax(window_sums))
    return float(best_idx / fps_env)


def compute_beat_strengths(
    beat_times: np.ndarray,
    onset_env: np.ndarray,
    sr: int,
    hop_length: int,
) -> np.ndarray:
    fps_env = sr / hop_length
    rad = max(1, int(round(0.045 * fps_env)))
    strengths = np.zeros(len(beat_times), dtype=np.float32)
    for i, t in enumerate(beat_times):
        center = int(round(t * fps_env))
        lo = max(0, center - rad)
        hi = min(len(onset_env), center + rad + 1)
        if lo < hi:
            strengths[i] = float(np.max(onset_env[lo:hi]))
    max_s = float(np.max(strengths)) if len(strengths) > 0 else 1.0
    if max_s > 1e-8:
        strengths /= max_s
    return strengths


def _finalize_notes(raw_events: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], int]:
    notes: List[Dict[str, Any]] = []
    cumulative = 0
    for idx, ev in enumerate(raw_events, start=1):
        reps = 2 if ev["track"] == "both" else 1
        cumulative += reps
        notes.append(
            {
                "id": idx,
                "beat": round(float(ev["beat"]), 2),
                "timeSec": round(float(ev["timeSec"]), 4),
                "track": ev["track"],
                "type": ev["type"],
                "durationSec": round(float(ev["durationSec"]), 4),
                "level": int(ev["level"]),
                "feedbackText": ev["feedbackText"],
                "reps": reps,
                "cumulativeReps": cumulative,
            }
        )
    return notes, cumulative


def build_ankle_chart(
    rel_beats: np.ndarray,
    strengths: np.ndarray,
    bpm: float,
    gameplay_sec: float,
) -> Tuple[List[Dict[str, Any]], Tuple[float, float], int]:
    MIN_GAP_SEC = 0.28
    HOLD_RECOVERY_SEC = 0.45
    sec_per_beat = 60.0 / bpm
    n_beats = len(rel_beats)
    lv2_start = round(gameplay_sec * 0.22, 3)
    lv3_start = round(gameplay_sec * 0.55, 3)

    raw_events: List[Dict[str, Any]] = []
    used_until = -1.0
    last_single = "right"
    consecutive_same = 0
    lv1_hold_placed = False
    lv2_hold_placed = False

    def pick_single() -> str:
        nonlocal last_single, consecutive_same
        cand = "left" if last_single == "right" else "right"
        if cand == last_single and consecutive_same >= 2:
            cand = "left" if cand == "right" else "right"
        if cand == last_single:
            consecutive_same += 1
        else:
            last_single = cand
            consecutive_same = 1
        return cand

    def can_place(t: float) -> bool:
        if t < 0.02 or t > gameplay_sec - 0.55:
            return False
        if raw_events:
            prev = raw_events[-1]
            prev_end = prev["timeSec"] + prev["durationSec"]
            min_needed = HOLD_RECOVERY_SEC if prev["type"] == "hold" else MIN_GAP_SEC
            if t - prev_end < min_needed:
                return False
        return t >= used_until

    def push(t: float, beat_idx: float, track: str, ntype: str, dur: float, level: int, fb: str) -> None:
        raw_events.append(
            {"beat": beat_idx, "timeSec": t, "track": track, "type": ntype, "durationSec": dur, "level": level, "feedbackText": fb}
        )

    for i in range(n_beats):
        t = float(rel_beats[i])
        if t > gameplay_sec - 0.9:
            break
        if not can_place(t):
            continue
        strength = float(strengths[i]) if i < len(strengths) else 0.5
        level = 1 if t < lv2_start else (2 if t < lv3_start else 3)

        if level == 1:
            if i == 0:
                last_single, consecutive_same = "left", 1
                push(t, i, "left", "tap", 0.0, 1, "PERFECT!")
            elif i == 1:
                last_single, consecutive_same = "right", 1
                push(t, i, "right", "tap", 0.0, 1, "PERFECT!")
            elif i == 2:
                last_single, consecutive_same = "left", 1
                push(t, i, "left", "tap", 0.0, 1, "GREAT!")
            elif i == 3:
                push(t, i, "both", "tap", 0.0, 1, "PERFECT!")
            elif not lv1_hold_placed and t >= lv2_start * 0.52 and i + 4 < n_beats and rel_beats[i + 4] <= lv2_start - 0.35:
                dur = max(1.1, min(2.1, float(rel_beats[i + 3] - t)))
                push(t, i, "both", "hold", dur, 1, "PERFECT!")
                used_until = t + dur + HOLD_RECOVERY_SEC
                lv1_hold_placed = True
            elif i % 2 == 0 or strength > 0.78:
                if strength > 0.85 and i % 4 == 0:
                    push(t, i, "both", "tap", 0.0, 1, "PERFECT!")
                else:
                    push(t, i, pick_single(), "tap", 0.0, 1, "GREAT!" if strength < 0.7 else "PERFECT!")
        elif level == 2:
            if not lv2_hold_placed and t >= lv3_start - 4.2 * sec_per_beat and t <= lv3_start - 2.0 * sec_per_beat and i + 3 < n_beats:
                dur = float(min(rel_beats[i + 3] - t, lv3_start - t - 0.45))
                if dur >= 0.95:
                    push(t, i, "both", "hold", dur, 2, "PERFECT!")
                    used_until = t + dur + HOLD_RECOVERY_SEC
                    lv2_hold_placed = True
                    continue
            if i % 4 == 0 and strength >= 0.45:
                push(t, i, "both", "tap", 0.0, 2, "PERFECT!")
            else:
                fb = "PERFECT!" if strength > 0.76 else ("GREAT!" if strength > 0.48 else "NICE!")
                push(t, i, pick_single(), "tap", 0.0, 2, fb)
        else:
            if i % 4 == 0 or (strength > 0.88 and i % 2 == 0):
                push(t, i, "both", "tap", 0.0, 3, "PERFECT!")
            else:
                fb = "GREAT!" if strength > 0.52 else "NICE!"
                push(t, i, pick_single(), "tap", 0.0, 3, fb)
            if i + 1 < n_beats and strength > 0.74 and i % 2 == 1:
                next_t = float(rel_beats[i + 1])
                mid_t = (t + next_t) * 0.5
                if (mid_t - t) >= MIN_GAP_SEC and (next_t - mid_t) >= MIN_GAP_SEC and can_place(mid_t):
                    push(mid_t, i + 0.5, pick_single(), "tap", 0.0, 3, "NICE!")

    if raw_events:
        last_ev = raw_events[-1]
        if last_ev["type"] == "tap":
            last_ev["track"] = "both"
            last_ev["feedbackText"] = "PERFECT!"
        elif gameplay_sec - (last_ev["timeSec"] + last_ev["durationSec"]) >= 0.8:
            push(gameplay_sec - 0.55, n_beats, "both", "tap", 0.0, 3, "PERFECT!")

    notes, total_reps = _finalize_notes(raw_events)
    return notes, (lv2_start, lv3_start), total_reps


def build_neck_chart(
    rel_beats: np.ndarray,
    strengths: np.ndarray,
    bpm: float,
    gameplay_sec: float,
) -> Tuple[List[Dict[str, Any]], Tuple[float, float], int]:
    """
    安全慢节奏颈部拉伸编谱（严格防甩头）：
      - 相邻动作起始间距 >= 0.85s（实际多为 2~4 拍乐句）
      - 保持时长 1.1s ~ 2.4s
      - 每次回正缓冲 >= 0.70s
      - 左右严格成对出现
    """
    MIN_GAP_SEC = 0.85
    HOLD_RECOVERY_SEC = 0.75
    n_beats = len(rel_beats)
    lv2_start = round(gameplay_sec * 0.30, 3)
    lv3_start = round(gameplay_sec * 0.64, 3)

    lv1_seq = ["left", "right"]
    lv2_seq = ["up", "down", "left", "right"]
    lv3_seq = ["left", "up", "right", "down"]

    raw_events: List[Dict[str, Any]] = []
    used_until = 0.0
    seq_idx = {1: 0, 2: 0, 3: 0}

    for i in range(n_beats):
        t = float(rel_beats[i])
        if t < 0.04 or t > gameplay_sec - 1.9:
            continue
        if t < used_until:
            continue
        if raw_events:
            prev_end = raw_events[-1]["timeSec"] + raw_events[-1]["durationSec"]
            if t - prev_end < max(MIN_GAP_SEC, HOLD_RECOVERY_SEC):
                continue

        # 吸附到 2 拍或 4 拍乐句，让拉伸呼吸舒缓自然
        if i > 0 and i % 2 != 0:
            continue

        level = 1 if t < lv2_start else (2 if t < lv3_start else 3)
        pattern = lv1_seq if level == 1 else (lv2_seq if level == 2 else lv3_seq)
        track = pattern[seq_idx[level] % len(pattern)]
        seq_idx[level] += 1

        # 依关卡决定保持时长：LV.01 舒缓 2.0s，LV.02 约 1.65s，LV.03 流畅 1.35s
        if level == 1:
            target_dur = 2.0
            recovery = 0.95
        elif level == 2:
            target_dur = 1.65
            recovery = 0.85
        else:
            target_dur = 1.35
            recovery = 0.80

        # 微调贴合后面第 2/3/4 拍（限制在 1.1s ~ 2.4s）
        for step in (4, 3, 2):
            if i + step < n_beats:
                cand_d = float(rel_beats[i + step] - t)
                if 1.1 <= cand_d <= 2.4 and abs(cand_d - target_dur) < 0.45:
                    target_dur = cand_d
                    break

        if t + target_dur > gameplay_sec - 0.65:
            break

        strength = float(strengths[i]) if i < len(strengths) else 0.5
        fb = "PERFECT!" if (seq_idx[level] % 2 == 0 or strength > 0.7) else "GREAT!"
        raw_events.append(
            {
                "beat": i,
                "timeSec": t,
                "track": track,
                "type": "hold",
                "durationSec": target_dur,
                "level": level,
                "feedbackText": fb,
            }
        )
        used_until = t + target_dur + recovery

    notes, total_reps = _finalize_notes(raw_events)
    return notes, (lv2_start, lv3_start), total_reps


def build_kegel_chart(
    rel_beats: np.ndarray,
    strengths: np.ndarray,
    bpm: float,
    gameplay_sec: float,
) -> Tuple[List[Dict[str, Any]], Tuple[float, float], int]:
    """
    科学盆底肌 / 提肛节律编谱：
      - LV.01：慢提等长收缩保持 (1.8~2.6s) + 充分放松 (1.6~2.0s)
      - LV.02：快提脉冲 4 连 (间隔 >= 0.55s) + 慢提保持 (2.4~3.0s) + 放松
      - LV.03：快慢交替耐力冲刺 + 终局 3.5s 强力收尾保持
    """
    FAST_MIN_GAP = 0.55
    RELAX_GAP_LV1 = 1.65
    RELAX_GAP_LV2 = 1.50
    n_beats = len(rel_beats)
    lv2_start = round(gameplay_sec * 0.28, 3)
    lv3_start = round(gameplay_sec * 0.62, 3)

    raw_events: List[Dict[str, Any]] = []
    used_until = 0.0
    fast_burst_count = 0

    for i in range(n_beats):
        t = float(rel_beats[i])
        if t < 0.04 or t > gameplay_sec - 1.2:
            continue
        if t < used_until:
            continue
        if raw_events:
            prev = raw_events[-1]
            prev_end = prev["timeSec"] + prev["durationSec"]
            if prev["type"] == "tap" and (t - prev_end) < FAST_MIN_GAP:
                continue

        level = 1 if t < lv2_start else (2 if t < lv3_start else 3)
        strength = float(strengths[i]) if i < len(strengths) else 0.5

        if level == 1:
            # 慢提保持 -> 充分放松
            dur = min(2.4, max(1.8, (60.0 / bpm) * 5.0))
            if t + dur > gameplay_sec - 0.8:
                break
            raw_events.append(
                {"beat": i, "timeSec": t, "track": "squeeze", "type": "hold", "durationSec": dur, "level": 1, "feedbackText": "PERFECT!"}
            )
            used_until = t + dur + RELAX_GAP_LV1
        elif level == 2:
            if fast_burst_count < 4:
                # 快提 4 连脉冲（保证 >= 0.55s）
                raw_events.append(
                    {"beat": i, "timeSec": t, "track": "squeeze", "type": "tap", "durationSec": 0.0, "level": 2, "feedbackText": "GREAT!" if fast_burst_count < 3 else "PERFECT!"}
                )
                fast_burst_count += 1
                used_until = t + FAST_MIN_GAP
            else:
                # 1 次慢提保持 + 显式放松期
                dur = min(3.0, max(2.2, (60.0 / bpm) * 6.0))
                if t + dur > gameplay_sec - 0.8:
                    break
                raw_events.append(
                    {"beat": i, "timeSec": t, "track": "squeeze", "type": "hold", "durationSec": dur, "level": 2, "feedbackText": "PERFECT!"}
                )
                fast_burst_count = 0
                used_until = t + dur + RELAX_GAP_LV2
        else:
            # LV.03 终局冲刺：最后 5.5 秒安排 3.5s 超级慢提保持收尾
            if t >= gameplay_sec - 5.6 and t <= gameplay_sec - 3.9:
                dur = min(3.5, gameplay_sec - t - 0.8)
                raw_events.append(
                    {"beat": i, "timeSec": t, "track": "squeeze", "type": "hold", "durationSec": dur, "level": 3, "feedbackText": "PERFECT!"}
                )
                used_until = gameplay_sec + 1.0
                break
            if fast_burst_count < 4:
                fb = "PERFECT!" if strength > 0.72 else "GREAT!"
                raw_events.append(
                    {"beat": i, "timeSec": t, "track": "squeeze", "type": "tap", "durationSec": 0.0, "level": 3, "feedbackText": fb}
                )
                fast_burst_count += 1
                used_until = t + FAST_MIN_GAP
            else:
                dur = min(2.8, max(2.0, (60.0 / bpm) * 5.0))
                raw_events.append(
                    {"beat": i, "timeSec": t, "track": "squeeze", "type": "hold", "durationSec": dur, "level": 3, "feedbackText": "PERFECT!"}
                )
                fast_burst_count = 0
                used_until = t + dur + 1.35

    notes, total_reps = _finalize_notes(raw_events)
    return notes, (lv2_start, lv3_start), total_reps


# ---------------------------------------------------------------------------
# 运动专属无版权立体声 SFX 合成
# ---------------------------------------------------------------------------
def _make_woodblock_hit(sr: int, base_freq: float, duration_s: float = 0.075, add_chime: bool = False, add_snap: bool = False) -> np.ndarray:
    n = int(round(sr * duration_s))
    t = np.arange(n, dtype=np.float32) / sr
    pitch_env = 1.0 + 0.14 * np.exp(-t * 110.0)
    sig = (
        0.65 * np.sin(2.0 * np.pi * base_freq * pitch_env * t) * np.exp(-t * 48.0)
        + 0.28 * np.sin(2.0 * np.pi * (base_freq * 2.02) * t) * np.exp(-t * 72.0)
        + 0.12 * np.sin(2.0 * np.pi * (base_freq * 3.15) * t) * np.exp(-t * 110.0)
    )
    rng = np.random.default_rng(42)
    click_len = min(n, int(sr * 0.004))
    sig[:click_len] += 0.25 * rng.standard_normal(click_len).astype(np.float32) * np.linspace(1.0, 0.0, click_len)
    if add_snap:
        snap = rng.standard_normal(n).astype(np.float32)
        sig += np.diff(snap, prepend=0.0) * 0.35 * np.exp(-t * 65.0)
    if add_chime:
        sig += 0.34 * np.sin(2.0 * np.pi * (base_freq * 1.5) * t) * np.exp(-t * 24.0)
        sig += 0.18 * np.sin(2.0 * np.pi * (base_freq * 3.0) * t) * np.exp(-t * 32.0)
    return sig.astype(np.float32)


def _make_marimba_bowl(sr: int, base_freq: float, duration_s: float = 0.55) -> np.ndarray:
    """温润马林巴木琴 + 轻柔颂钵余韵（颈部舒缓拉伸专属）"""
    n = int(round(sr * duration_s))
    t = np.arange(n, dtype=np.float32) / sr
    attack = np.minimum(1.0, t / 0.018)
    env = attack * np.exp(-t * 5.2)
    sig = (
        0.72 * np.sin(2.0 * np.pi * base_freq * t)
        + 0.22 * np.sin(2.0 * np.pi * (base_freq * 2.0) * t) * np.exp(-t * 9.0)
        + 0.09 * np.sin(2.0 * np.pi * (base_freq * 3.0) * t) * np.exp(-t * 14.0)
    ) * env
    return sig.astype(np.float32)


def _make_glide_chime(sr: int, f_start: float, f_end: float, duration_s: float, airy: bool = False) -> np.ndarray:
    """柔和滑音合成铃音（提肛收紧上扬 / 放松呼气下行专属）"""
    n = int(round(sr * duration_s))
    t = np.arange(n, dtype=np.float32) / sr
    frac = t / max(duration_s, 1e-4)
    freq = f_start + (f_end - f_start) * (1.0 - np.exp(-frac * 4.0))
    phase = 2.0 * np.pi * np.cumsum(freq) / sr
    attack = np.minimum(1.0, t / 0.025)
    env = attack * np.exp(-t * (4.5 if not airy else 6.0))
    sig = (0.72 * np.sin(phase) + 0.20 * np.sin(phase * 2.0) * np.exp(-t * 10.0)) * env
    if airy:
        rng = np.random.default_rng(7)
        noise = rng.standard_normal(n).astype(np.float32)
        # 简易平滑低通形成轻柔呼气感
        kernel = np.ones(12, dtype=np.float32) / 12.0
        breath = np.convolve(noise, kernel, mode="same")
        sig += breath * 0.14 * np.sin(np.pi * np.clip(frac, 0.0, 1.0))
    return sig.astype(np.float32)


def get_boss_alert_window(
    exercise: str,
    gameplay_sec: float,
) -> Tuple[float, float, float] | None:
    if gameplay_sec < 12.0:
        return None
    if exercise == "kegel":
        base = (24.0, 28.0, 30.0)
        ratio = 0.46
    elif exercise == "neck":
        base = (27.5, 31.5, 33.5)
        ratio = 0.53
    else:
        base = (28.0, 32.0, 34.0)
        ratio = 0.54

    if gameplay_sec < base[2] + 2.0:
        start_sec = round(gameplay_sec * ratio, 2)
        end_sec = round(start_sec + 4.0, 2)
        clear_end_sec = round(end_sec + 2.0, 2)
        return (start_sec, end_sec, clear_end_sec)
    return base


def _make_sparkle_chime(
    sr: int,
    freqs: List[float],
    duration_s: float = 0.48,
) -> np.ndarray:
    """明亮升级/危机解除闪亮和弦（与 generate_comedy_sfx.py 对齐）。"""
    n = max(1, int(round(duration_s * sr)))
    t = np.linspace(0.0, duration_s, n, endpoint=False, dtype=np.float64)
    out = np.zeros(n, dtype=np.float64)
    for i, f in enumerate(freqs):
        delay = i * 0.035
        td = np.maximum(0.0, t - delay)
        active = (t >= delay).astype(np.float64)
        env = np.exp(-td * 7.5) * np.minimum(1.0, td / 0.008) * active
        out += (np.sin(2.0 * np.pi * f * td) + 0.25 * np.sin(4.0 * np.pi * f * td)) * env
    return (out / max(1, len(freqs)) * 0.68).astype(np.float32)


def _make_boss_alarm(sr: int, duration_s: float = 0.72) -> np.ndarray:
    """喜剧风老板路过双音警报（bee-boo bee-boo + 结尾上滑提醒音）。"""
    n = max(1, int(round(duration_s * sr)))
    t = np.linspace(0.0, duration_s, n, endpoint=False, dtype=np.float64)
    out = np.zeros(n, dtype=np.float64)
    segs = [
        (0.00, 0.14, 920.0),
        (0.14, 0.28, 690.0),
        (0.31, 0.45, 960.0),
        (0.45, 0.62, 660.0),
    ]
    for s0, s1, freq in segs:
        mask = (t >= s0) & (t < s1)
        tl = t[mask] - s0
        seg_dur = s1 - s0
        env = np.minimum(1.0, tl / 0.01) * np.minimum(1.0, (seg_dur - tl) / 0.015)
        sig = np.sin(2.0 * np.pi * freq * tl) + 0.35 * np.sin(6.0 * np.pi * freq * tl)
        out[mask] += sig * env * 0.36
    whoosh_len = min(n, int(round(0.12 * sr)))
    whoosh_t = np.linspace(0.0, 0.12, whoosh_len, endpoint=False, dtype=np.float64)
    wf = 380.0 + 980.0 * (whoosh_t / 0.12) ** 1.4
    wp = 2.0 * np.pi * np.cumsum(wf) / sr
    whoosh = np.sin(wp) * np.sin(np.pi * whoosh_t / 0.12) * 0.22
    out[n - whoosh_len :] += whoosh
    return out.astype(np.float32)


def _make_exhale_puff(sr: int, duration_s: float = 0.48) -> np.ndarray:
    """确定性轻柔呼气声效（用于长按结束放松瞬间）。"""
    n = max(1, int(round(duration_s * sr)))
    t = np.linspace(0.0, duration_s, n, endpoint=False, dtype=np.float64)
    rng = np.random.default_rng(42)
    noise = rng.standard_normal(n)
    smooth = np.convolve(noise, np.ones(19) / 19.0, mode="same")
    low = np.convolve(noise, np.ones(95) / 95.0, mode="same")
    band = smooth - low * 0.65
    env = np.sin(np.pi * (t / max(duration_s, 1e-4))) ** 1.3
    out = band / (np.max(np.abs(band)) + 1e-6) * env * 0.26
    return out.astype(np.float32)


def _mix(ch_l: np.ndarray, ch_r: np.ndarray, sig: np.ndarray, start_idx: int, pan_l: float, pan_r: float, gain: float) -> None:
    if start_idx < 0 or start_idx >= len(ch_l):
        return
    end_idx = min(len(ch_l), start_idx + len(sig))
    seg = sig[: end_idx - start_idx]
    ch_l[start_idx:end_idx] += seg * (pan_l * gain)
    ch_r[start_idx:end_idx] += seg * (pan_r * gain)


def synthesize_sfx_track(
    exercise: str,
    notes: List[Dict[str, Any]],
    bpm: float,
    total_duration_sec: float,
    output_wav: Path,
    level_boundaries: Tuple[float, float],
    boss_window: Tuple[float, float, float] | None = None,
    sr: int = 44100,
) -> float:
    total_samples = int(round((total_duration_sec + 1.2) * sr))
    left_ch = np.zeros(total_samples, dtype=np.float32)
    right_ch = np.zeros(total_samples, dtype=np.float32)

    if exercise == "ankle":
        hit_left = _make_woodblock_hit(sr, 780.0, 0.075)
        hit_right = _make_woodblock_hit(sr, 940.0, 0.075)
        hit_both = _make_woodblock_hit(sr, 860.0, 0.11, add_chime=True, add_snap=True)
        hit_hold = _make_woodblock_hit(sr, 660.0, 0.16, add_chime=True)
        ankle_exhale = _make_exhale_puff(sr, 0.45)
        for note in notes:
            idx = int(round(note["timeSec"] * sr))
            if note["type"] == "hold":
                _mix(left_ch, right_ch, hit_hold, idx, 0.85, 0.85, 0.95)
                exhale_idx = int(round((note["timeSec"] + note["durationSec"]) * sr))
                _mix(left_ch, right_ch, ankle_exhale, exhale_idx, 0.72, 0.72, 0.48)
            elif note["track"] == "left":
                _mix(left_ch, right_ch, hit_left, idx, 0.88, 0.52, 0.85)
            elif note["track"] == "right":
                _mix(left_ch, right_ch, hit_right, idx, 0.52, 0.88, 0.85)
            else:
                _mix(left_ch, right_ch, hit_both, idx, 0.85, 0.85, 1.0)
    elif exercise == "neck":
        tones = {
            "left": (_make_marimba_bowl(sr, 440.0, 0.65), 0.90, 0.48),
            "right": (_make_marimba_bowl(sr, 523.25, 0.65), 0.48, 0.90),
            "up": (_make_marimba_bowl(sr, 659.25, 0.65), 0.78, 0.78),
            "down": (_make_marimba_bowl(sr, 392.0, 0.65), 0.78, 0.78),
        }
        release_bowl = _make_marimba_bowl(sr, 329.63, 0.35)
        for note in notes:
            sig, pl, pr = tones.get(note["track"], tones["up"])
            _mix(left_ch, right_ch, sig, int(round(note["timeSec"] * sr)), pl, pr, 0.92)
            # 结束时轻柔低音提示回正
            rel_idx = int(round((note["timeSec"] + note["durationSec"]) * sr))
            _mix(left_ch, right_ch, release_bowl, rel_idx, 0.65, 0.65, 0.36)
    else:
        # kegel
        up_tap = _make_glide_chime(sr, 520.0, 680.0, 0.16)
        up_hold = _make_glide_chime(sr, 480.0, 640.0, 0.30)
        hold_tick = _make_woodblock_hit(sr, 540.0, 0.045)
        exhale = _make_glide_chime(sr, 480.0, 340.0, 0.42, airy=True)
        sec_per_beat = 60.0 / max(bpm, 60.0)
        for note in notes:
            start_s = note["timeSec"]
            if note["type"] == "hold":
                _mix(left_ch, right_ch, up_hold, int(round(start_s * sr)), 0.82, 0.82, 0.90)
                # 保持期间轻柔滴答辅助节律
                t_tick = start_s + sec_per_beat
                while t_tick < start_s + note["durationSec"] - 0.15:
                    _mix(left_ch, right_ch, hold_tick, int(round(t_tick * sr)), 0.55, 0.55, 0.25)
                    t_tick += sec_per_beat
                # 放松呼气提示音
                _mix(left_ch, right_ch, exhale, int(round((start_s + note["durationSec"]) * sr)), 0.78, 0.78, 0.65)
            else:
                _mix(left_ch, right_ch, up_tap, int(round(start_s * sr)), 0.80, 0.80, 0.85)

    # 关卡升级闪亮提示音（LV.02 / LV.03）
    lv_freqs = [523.25, 783.99, 1046.5] if exercise == "kegel" else [587.33, 880.0, 1174.66]
    lv_chime = _make_sparkle_chime(sr, lv_freqs, 0.55)
    for lv_t in level_boundaries:
        _mix(left_ch, right_ch, lv_chime, int(round(lv_t * sr)), 0.78, 0.78, 0.68)

    # 老板路过彩蛋警报与解除叮声
    if boss_window is not None:
        boss_alarm = _make_boss_alarm(sr, 0.72)
        clear_chime = _make_sparkle_chime(sr, [659.25, 987.77, 1318.5], 0.48)
        _mix(left_ch, right_ch, boss_alarm, int(round(boss_window[0] * sr)), 0.85, 0.85, 0.95)
        _mix(left_ch, right_ch, clear_chime, int(round(boss_window[1] * sr)), 0.82, 0.82, 0.76)

    left_ch = np.tanh(left_ch * 1.1)
    right_ch = np.tanh(right_ch * 1.1)
    peak = max(float(np.max(np.abs(left_ch))), float(np.max(np.abs(right_ch))), 1e-6)
    scale = 0.72 / peak
    left_ch *= scale
    right_ch *= scale
    final_peak = max(float(np.max(np.abs(left_ch))), float(np.max(np.abs(right_ch))))

    stereo = np.stack([left_ch, right_ch], axis=1)
    pcm16 = np.clip(stereo * 32767.0, -32768.0, 32767.0).astype("<i2")

    output_wav.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(output_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm16.tobytes())
    return final_peak


def to_posix_rel(path: Path, base: Path) -> str:
    return path.resolve().relative_to(base.resolve()).as_posix()


EXERCISE_META = {
    "ankle": {
        "title_zh": "桌下踩电音《{stem}》",
        "title_en": "Desk Rave · {title}",
        "hook_zh": "带薪摸鱼练小腿🔥 {sec}秒老板看不出",
        "hook_en": "PAID TO WORK OUT 🔥 {sec}s BOSS CAN'T TELL",
        "cta_zh": "评论区扣「老板没发现」打卡",
        "sub_zh": "@你的工位搭子 一起带薪瘦小腿  #工位摸鱼 #瘦小腿",
        "cta_en": 'Comment "BOSS DIDN\'T SEE" 🔥',
        "sub_en": "Tag your desk buddy  #DeskWorkout #Shorts",
    },
    "neck": {
        "title_zh": "带薪拯救僵硬脖子《{stem}》",
        "title_en": "Save Your Stiff Neck · {title}",
        "hook_zh": "摸鱼护颈{sec}秒🔥 专治PPT颈椎病",
        "hook_en": "SHRIMP POSTURE? 🔥 {sec}s NECK RESCUE",
        "cta_zh": "评论区扣「脖子咔吧响」",
        "sub_zh": "@低头族搭子 拯救富贵包  #颈椎拉伸 #打工人自救",
        "cta_en": 'Comment "HEARD A CRACK 😂"',
        "sub_en": "Tag a shrimp-posture friend  #NeckStretch #Shorts",
    },
    "kegel": {
        "title_zh": "工位隐蔽提肛《{stem}》",
        "title_en": "Stealth Kegel · {title}",
        "hook_zh": "工位带薪提肛🔥 {sec}秒表面搬砖暗中发力",
        "hook_en": "SECRET DESK KEGEL 🔥 {sec}s ZERO COWORKERS KNOW",
        "cta_zh": "评论区扣「同事没发现」",
        "sub_zh": "@工位搭子 表面敲代码暗中提肛  #提肛运动 #工位健身",
        "cta_en": 'Comment "NO ONE KNEW 💪"',
        "sub_en": "Tag your work bestie  #KegelRhythm #Shorts",
    },
}


def main() -> int:
    parser = argparse.ArgumentParser(description="videoMakerV2 多运动音频扒拍编谱与 SFX 合成")
    parser.add_argument("audio_path", help="输入音频路径 (.mp3 / .wav / .m4a)")
    parser.add_argument("--exercise", choices=["ankle", "neck", "kegel"], default="ankle", help="运动模式")
    parser.add_argument("--slug", default="", help="输出目录标识")
    parser.add_argument("--title-zh", default="", help="中文主标题")
    parser.add_argument("--title-en", default="", help="英文主标题")
    parser.add_argument("--duration", type=float, default=50.0, help="目标正片时长（秒）")
    parser.add_argument("--start", type=float, default=-1.0, help="手动起点秒数（<0 自动能量选段）")
    parser.add_argument("--offset", type=float, default=0.0, help="初始 beatOffsetMs 毫秒偏移")
    parser.add_argument(
        "--character-mode",
        choices=["3d-rigged", "2.5d-puppet"],
        default="3d-rigged",
        help="角色渲染模式（默认 3d-rigged 混元3D骨骼模型）",
    )
    args = parser.parse_args()

    audio_path = Path(args.audio_path).resolve()
    if not audio_path.exists():
        print(f"[ERROR] 找不到音频文件: {audio_path}", file=sys.stderr)
        return 1

    repo_root = Path(__file__).resolve().parent.parent
    public_root = repo_root / "public"
    slug = slugify(args.slug or audio_path.stem)
    exercise = args.exercise

    out_public_dir = public_root / "charts" / slug / exercise
    out_props_dir = repo_root / "out" / "charts" / slug / exercise
    out_public_dir.mkdir(parents=True, exist_ok=True)
    out_props_dir.mkdir(parents=True, exist_ok=True)

    print(f"[1/4] 分析音频: {audio_path.name} (exercise={exercise}) ...")
    y, sr = librosa.load(str(audio_path), sr=22050, mono=True)
    hop_length = 512
    total_audio_sec = len(y) / sr
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_length)
    tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr, hop_length=hop_length, trim=False)
    raw_bpm = float(np.atleast_1d(tempo)[0])
    bpm = normalize_bpm(raw_bpm)
    beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop_length)
    if len(beat_times) < 8:
        print("[ERROR] 检测到的节拍过少", file=sys.stderr)
        return 1

    gameplay_sec = round(min(args.duration, max(15.0, total_audio_sec - 0.5)), 2)
    win_start = min(args.start, max(0.0, total_audio_sec - gameplay_sec)) if args.start >= 0.0 else select_golden_window(y, sr, onset_env, hop_length, gameplay_sec)

    win_beats = beat_times[(beat_times >= win_start) & (beat_times <= win_start + gameplay_sec)]
    if len(win_beats) < 8:
        win_start = float(beat_times[0])
        win_beats = beat_times[(beat_times >= win_start) & (beat_times <= win_start + gameplay_sec)]

    audio_start_sec = round(max(0.0, float(win_beats[0]) - FIRST_BEAT_LEAD_SEC), 4)
    rel_beats = win_beats - audio_start_sec
    strengths = compute_beat_strengths(win_beats, onset_env, sr, hop_length)

    print(f"[2/4] 自动编谱 ({exercise}, BPM={bpm}, start={audio_start_sec:.2f}s, dur={gameplay_sec:.1f}s) ...")
    if exercise == "ankle":
        notes, boundaries, total_reps = build_ankle_chart(rel_beats, strengths, bpm, gameplay_sec)
    elif exercise == "neck":
        notes, boundaries, total_reps = build_neck_chart(rel_beats, strengths, bpm, gameplay_sec)
    else:
        notes, boundaries, total_reps = build_kegel_chart(rel_beats, strengths, bpm, gameplay_sec)

    if not notes:
        print("[ERROR] 未生成有效音符", file=sys.stderr)
        return 1

    gaps = [round(notes[i]["timeSec"] - (notes[i - 1]["timeSec"] + notes[i - 1]["durationSec"]), 4) for i in range(1, len(notes))]
    min_gap = min(gaps) if gaps else 999.0

    try:
        bgm_rel = to_posix_rel(audio_path, public_root)
    except ValueError:
        dest_bgm = out_public_dir / f"bgm{audio_path.suffix.lower()}"
        shutil.copy2(audio_path, dest_bgm)
        bgm_rel = to_posix_rel(dest_bgm, public_root)

    sfx_path = out_public_dir / "sfx.wav"
    boss_window = get_boss_alert_window(exercise, gameplay_sec)
    print(f"[3/4] 合成 {exercise} 专属立体声 SFX (含升级提示与老板警报) ...")
    sfx_peak = synthesize_sfx_track(
        exercise,
        notes,
        bpm,
        gameplay_sec,
        sfx_path,
        level_boundaries=boundaries,
        boss_window=boss_window,
    )
    sfx_rel = to_posix_rel(sfx_path, public_root)

    chart_path = out_public_dir / "chart.json"
    chart_data = {
        "version": 2,
        "exercise": exercise,
        "slug": slug,
        "bpm": bpm,
        "audioStartSec": audio_start_sec,
        "gameplaySec": gameplay_sec,
        "totalReps": total_reps,
        "levelBoundaries": [boundaries[0], boundaries[1]],
        "bgmSrc": bgm_rel,
        "sfxSrc": sfx_rel,
        "notes": notes,
    }
    chart_path.write_text(json.dumps(chart_data, ensure_ascii=False, indent=2), encoding="utf-8")
    chart_rel = to_posix_rel(chart_path, public_root)

    meta = EXERCISE_META[exercise]
    sec_int = int(round(gameplay_sec))
    nice_title = slug.replace("-", " ").title()
    common_props = {
        "exercise": exercise,
        "chartPath": chart_rel,
        "bgmSrc": bgm_rel,
        "sfxSrc": sfx_rel,
        "bgmVolume": 0.76,
        "sfxVolume": 0.58,
        "beatOffsetMs": float(args.offset),
        "bpm": bpm,
        "gameplaySec": gameplay_sec,
        "audioStartSec": audio_start_sec,
        "levelBoundaries": [boundaries[0], boundaries[1]],
        "characterMode": args.character_mode,
        "show3DDesk": exercise != "kegel",
        "showSafeArea": False,
    }
    dy_props = {
        **common_props,
        "platform": "douyin",
        "hookBadge": meta["hook_zh"].format(sec=sec_int),
        "songTitle": args.title_zh.strip() or meta["title_zh"].format(stem=audio_path.stem),
        "outroCta": meta["cta_zh"],
        "outroSubCta": meta["sub_zh"],
    }
    sh_props = {
        **common_props,
        "platform": "shorts",
        "hookBadge": meta["hook_en"].format(sec=sec_int),
        "songTitle": args.title_en.strip() or meta["title_en"].format(title=nice_title),
        "outroCta": meta["cta_en"],
        "outroSubCta": meta["sub_en"],
    }
    (out_props_dir / "props-douyin.json").write_text(json.dumps(dy_props, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_props_dir / "props-shorts.json").write_text(json.dumps(sh_props, ensure_ascii=False, indent=2), encoding="utf-8")

    print("[4/4] 完成！")
    print(f"  exercise={exercise} | slug={slug} | BPM={bpm} (raw {raw_bpm:.1f})")
    boss_info = (
        f"{boss_window[0]:.2f}s..{boss_window[1]:.2f}s (clear {boss_window[2]:.2f}s)"
        if boss_window is not None
        else "disabled"
    )
    print(f"  notes={len(notes)} | totalReps={total_reps} | min_gap={min_gap:.3f}s | sfx_peak={sfx_peak:.3f}")
    print(f"  characterMode={args.character_mode} | boss_alert={boss_info}")
    print(f"  chart : public/{chart_rel}")
    print(f"  sfx   : public/{sfx_rel}")
    print(f"  props : out/charts/{slug}/{exercise}/props-douyin.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

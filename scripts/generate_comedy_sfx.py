#!/usr/bin/env python3
"""Generate deterministic comedy SFX WAV tracks synced to the workout beatmaps."""

from __future__ import annotations

import math
import os
import wave
from pathlib import Path

import numpy as np

SR = 44100
BPM = 134.0
SEC_PER_BEAT = 60.0 / BPM
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "sfx"

# Mirror exact beat tuples from src/exercises/{ankle,kegel,neck}.ts
ANKLE_FIRST_BEAT = 0.084
ANKLE_LEVELS = (10.5, 25.8)
ANKLE_BOSS = (28.0, 32.0)
ANKLE_RAW = [
    (0, "left", 0), (1, "right", 0), (2, "left", 0), (3, "both", 0),
    (5, "right", 0), (6, "left", 0), (7, "right", 0), (8, "both", 0),
    (12, "both", 4), (18, "left", 0), (19, "right", 0), (20, "both", 0),
    (24, "left", 0), (25.5, "right", 0), (27, "left", 0), (28.5, "both", 0),
    (31, "right", 0), (32.5, "left", 0), (34, "both", 0), (36.5, "right", 0),
    (38, "left", 0), (39.5, "right", 0), (41, "both", 0), (44, "left", 0),
    (45, "right", 0), (46, "left", 0), (47, "right", 0), (49, "both", 0),
    (52, "both", 4),
    (58, "left", 0), (59.5, "right", 0), (61, "left", 0), (62.5, "both", 0),
    (64.5, "right", 0), (66, "left", 0), (67.5, "right", 0), (69, "both", 0),
    (71, "left", 0), (72, "right", 0), (73, "left", 0), (74, "right", 0),
    (75.5, "both", 0), (77.5, "left", 0), (78.5, "right", 0), (79.5, "left", 0),
    (80.5, "right", 0), (82, "both", 0), (84, "left", 0), (85.5, "right", 0),
    (87, "left", 0), (88.5, "both", 0), (90.5, "right", 0), (92, "left", 0),
    (93.5, "right", 0), (95, "both", 0), (97, "left", 0), (98, "right", 0),
    (99, "left", 0), (100, "right", 0), (101.5, "both", 0), (103.5, "left", 0),
    (105, "right", 0), (106.5, "left", 0), (108, "right", 0), (112, "both", 0),
]

KEGEL_FIRST_BEAT = 0.20
KEGEL_LEVELS = (15.5, 33.5)
KEGEL_BOSS = (24.0, 28.0)
KEGEL_RAW = [
    (0, "hold", 4.5), (9, "hold", 4.5), (18, "hold", 5.0), (28, "hold", 5.0),
    (38, "tap", 0), (40, "tap", 0), (42, "tap", 0), (44, "tap", 0), (47, "hold", 5.5),
    (57, "tap", 0), (59, "tap", 0), (61, "tap", 0), (63, "tap", 0), (66, "hold", 5.5),
    (76, "tap", 0), (78, "tap", 0), (80, "tap", 0), (82, "tap", 0), (85, "hold", 5.0),
    (94, "tap", 0), (96, "tap", 0), (98, "tap", 0), (100, "hold", 7.5),
]

NECK_FIRST_BEAT = 0.25
NECK_LEVELS = (17.5, 35.5)
NECK_BOSS = (27.5, 31.5)
NECK_RAW = [
    (0, "left", 4.5), (7, "right", 4.5), (14, "left", 4.5),
    (21, "right", 4.5), (28, "left", 4.0), (35, "right", 4.0),
    (42, "up", 4.0), (49, "down", 4.0), (56, "left", 4.0),
    (63, "right", 4.0), (70, "up", 3.5), (76, "down", 3.5),
    (82, "left", 3.5), (88, "up", 3.5), (94, "right", 3.5),
    (100, "down", 3.5), (106, "up", 4.0),
]


def mix_at(buf: np.ndarray, sig: np.ndarray, start_sec: float, gain: float = 1.0) -> None:
    start = int(round(start_sec * SR))
    if start >= len(buf) or start + len(sig) <= 0:
        return
    src_start = max(0, -start)
    dst_start = max(0, start)
    count = min(len(sig) - src_start, len(buf) - dst_start)
    if count > 0:
        buf[dst_start : dst_start + count] += sig[src_start : src_start + count] * gain


def synth_pop(freq: float = 520.0, dur: float = 0.11, pitch_drop: float = 0.55) -> np.ndarray:
    """Crisp cartoonish woodblock / marimba pop."""
    n = max(1, int(dur * SR))
    t = np.linspace(0.0, dur, n, endpoint=False)
    f = freq * (1.0 - pitch_drop * np.clip(t / dur, 0.0, 1.0) ** 0.7)
    phase = 2.0 * np.pi * np.cumsum(f) / SR
    env = np.exp(-t * 32.0) * np.minimum(1.0, t / 0.004)
    return (np.sin(phase) + 0.28 * np.sin(2.0 * phase)) * env * 0.58


def synth_boing(f0: float = 240.0, f1: float = 560.0, dur: float = 0.18) -> np.ndarray:
    """Elastic springy cartoon bloop/boing."""
    n = max(1, int(dur * SR))
    t = np.linspace(0.0, dur, n, endpoint=False)
    u = t / dur
    f = f0 + (f1 - f0) * (u ** 0.65) + np.sin(2.0 * np.pi * 22.0 * t) * 28.0 * (1.0 - u)
    phase = 2.0 * np.pi * np.cumsum(f) / SR
    env = np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 0.7 * np.exp(-t * 6.5)
    return (np.sin(phase) + 0.18 * np.sin(2.0 * phase)) * env * 0.62


def synth_exhale(dur: float = 0.55) -> np.ndarray:
    """Soft deterministic filtered breath puff."""
    n = max(1, int(dur * SR))
    t = np.linspace(0.0, dur, n, endpoint=False)
    rng = np.random.default_rng(42)
    noise = rng.standard_normal(n)
    # Simple moving-average smoothing for warm airy exhale
    k = 19
    kernel = np.ones(k) / k
    smooth = np.convolve(noise, kernel, mode="same")
    # Gentle subtract slower baseline to keep soft breath band
    k2 = 95
    low = np.convolve(noise, np.ones(k2) / k2, mode="same")
    band = smooth - low * 0.65
    env = np.sin(np.pi * (t / dur)) ** 1.3
    return band / (np.max(np.abs(band)) + 1e-6) * env * 0.26


def synth_chime(freqs: list[float], dur: float = 0.48) -> np.ndarray:
    """Bright sparkle chord."""
    n = max(1, int(dur * SR))
    t = np.linspace(0.0, dur, n, endpoint=False)
    out = np.zeros(n, dtype=np.float64)
    for i, f in enumerate(freqs):
        delay = i * 0.035
        td = np.maximum(0.0, t - delay)
        active = (t >= delay).astype(np.float64)
        env = np.exp(-td * 7.5) * np.minimum(1.0, td / 0.008) * active
        out += (np.sin(2.0 * np.pi * f * td) + 0.25 * np.sin(4.0 * np.pi * f * td)) * env
    return out / max(1, len(freqs)) * 0.68


def synth_alarm(dur: float = 0.72) -> np.ndarray:
    """Snappy comedy 2-tone boss alert ('bee-boo bee-boo')."""
    n = max(1, int(dur * SR))
    t = np.linspace(0.0, dur, n, endpoint=False)
    out = np.zeros(n, dtype=np.float64)
    segs = [(0.00, 0.14, 920.0), (0.14, 0.28, 690.0), (0.31, 0.45, 960.0), (0.45, 0.62, 660.0)]
    for s0, s1, freq in segs:
        mask = (t >= s0) & (t < s1)
        tl = t[mask] - s0
        seg_dur = s1 - s0
        env = np.minimum(1.0, tl / 0.01) * np.minimum(1.0, (seg_dur - tl) / 0.015)
        sig = np.sin(2.0 * np.pi * freq * tl) + 0.35 * np.sin(6.0 * np.pi * freq * tl)
        out[mask] += sig * env * 0.36
    # Subtle quick upward warning zip at the end
    whoosh_t = np.linspace(0.0, 0.12, int(0.12 * SR), endpoint=False)
    wf = 380.0 + 980.0 * (whoosh_t / 0.12) ** 1.4
    wp = 2.0 * np.pi * np.cumsum(wf) / SR
    whoosh = np.sin(wp) * np.sin(np.pi * whoosh_t / 0.12) * 0.22
    out[n - len(whoosh) :] += whoosh
    return out


def synth_fanfare(dur: float = 2.5) -> np.ndarray:
    """Cheerful arcade victory arpeggio + celebratory popper crackle."""
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    notes = [(0.00, 523.25), (0.11, 659.25), (0.22, 783.99), (0.34, 1046.5)]
    for start, freq in notes:
        mix_at(buf, synth_chime([freq, freq * 1.5], 0.55), start, 0.58)
    mix_at(buf, synth_chime([523.25, 659.25, 783.99, 1046.5], 1.1), 0.48, 0.72)

    # Party popper deterministic crackle burst
    rng = np.random.default_rng(7)
    mix_at(buf, synth_pop(360.0, 0.09, 0.72), 0.02, 0.85)
    for i in range(18):
        pos = 0.08 + i * 0.065 + float(rng.uniform(0.0, 0.03))
        freq = float(rng.uniform(1100.0, 2600.0))
        mix_at(buf, synth_pop(freq, 0.045, 0.25), pos, 0.14)
    return buf


def save_wav(path: Path, samples: np.ndarray) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    peak = float(np.max(np.abs(samples)))
    if peak > 0.78:
        samples = samples * (0.78 / peak)
    pcm = np.clip(samples * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"wrote {path.name} ({len(samples)/SR:.2f}s, {path.stat().st_size/1024:.1f} KB)")


def build_countdown(duration_sec: float) -> np.ndarray:
    buf = np.zeros(int(duration_sec * SR), dtype=np.float64)
    seg = duration_sec / 3.0
    mix_at(buf, synth_pop(520.0, 0.14, 0.25), 0.04, 0.72)
    mix_at(buf, synth_pop(620.0, 0.14, 0.25), seg + 0.02, 0.76)
    mix_at(buf, synth_pop(740.0, 0.14, 0.25), seg * 2.0 + 0.02, 0.80)
    mix_at(buf, synth_chime([659.25, 987.77, 1318.5], 0.42), max(0.0, duration_sec - 0.40), 0.65)
    return buf


def build_gameplay_ankle(dur: float = 52.5) -> np.ndarray:
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    for beat, track, dur_beats in ANKLE_RAW:
        t = ANKLE_FIRST_BEAT + beat * SEC_PER_BEAT
        if track == "left":
            mix_at(buf, synth_pop(640.0, 0.09, 0.48), t, 0.52)
        elif track == "right":
            mix_at(buf, synth_pop(480.0, 0.09, 0.48), t, 0.52)
        else:
            mix_at(buf, synth_pop(560.0, 0.10, 0.40), t, 0.56)
            mix_at(buf, synth_chime([784.0, 1046.5], 0.22), t, 0.28)
        if dur_beats > 0:
            mix_at(buf, synth_exhale(0.45), t + dur_beats * SEC_PER_BEAT, 0.55)
    for lv_t in ANKLE_LEVELS:
        mix_at(buf, synth_chime([587.33, 880.0, 1174.66], 0.55), lv_t, 0.62)
    mix_at(buf, synth_alarm(0.72), ANKLE_BOSS[0], 0.85)
    mix_at(buf, synth_chime([659.25, 987.77, 1318.5], 0.48), ANKLE_BOSS[1], 0.68)
    return buf


def build_gameplay_kegel(dur: float = 52.5) -> np.ndarray:
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    for beat, ntype, dur_beats in KEGEL_RAW:
        t = KEGEL_FIRST_BEAT + beat * SEC_PER_BEAT
        if ntype == "tap":
            mix_at(buf, synth_boing(280.0, 620.0, 0.16), t, 0.58)
        else:
            mix_at(buf, synth_boing(220.0, 520.0, 0.26), t, 0.62)
            mix_at(buf, synth_exhale(0.65), t + dur_beats * SEC_PER_BEAT, 0.72)
    for lv_t in KEGEL_LEVELS:
        mix_at(buf, synth_chime([523.25, 783.99, 1046.5], 0.55), lv_t, 0.60)
    mix_at(buf, synth_alarm(0.72), KEGEL_BOSS[0], 0.85)
    mix_at(buf, synth_chime([659.25, 987.77, 1318.5], 0.48), KEGEL_BOSS[1], 0.68)
    return buf


def build_gameplay_neck(dur: float = 52.5) -> np.ndarray:
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    track_freqs = {"left": [523.25, 659.25], "right": [493.88, 622.25], "up": [659.25, 880.0], "down": [392.0, 523.25]}
    for beat, track, dur_beats in NECK_RAW:
        t = NECK_FIRST_BEAT + beat * SEC_PER_BEAT
        mix_at(buf, synth_chime(track_freqs[track], 0.36), t, 0.46)
        mix_at(buf, synth_exhale(0.55), t + dur_beats * SEC_PER_BEAT, 0.48)
    for lv_t in NECK_LEVELS:
        mix_at(buf, synth_chime([587.33, 880.0, 1174.66], 0.55), lv_t, 0.58)
    mix_at(buf, synth_alarm(0.72), NECK_BOSS[0], 0.85)
    mix_at(buf, synth_chime([659.25, 987.77, 1318.5], 0.48), NECK_BOSS[1], 0.68)
    return buf


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    save_wav(OUT_DIR / "countdown-douyin.wav", build_countdown(3.0))
    save_wav(OUT_DIR / "countdown-shorts.wav", build_countdown(1.8))
    save_wav(OUT_DIR / "outro-cheer.wav", synth_fanfare(2.6))
    save_wav(OUT_DIR / "gameplay-ankle.wav", build_gameplay_ankle(52.5))
    save_wav(OUT_DIR / "gameplay-kegel.wav", build_gameplay_kegel(52.5))
    save_wav(OUT_DIR / "gameplay-neck.wav", build_gameplay_neck(52.5))


if __name__ == "__main__":
    main()

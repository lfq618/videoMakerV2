import { Easing, interpolate, spring } from "remotion";
import {
  ActiveJudgment,
  BossAlertState,
  CharacterPose,
  ExerciseId,
  ExerciseLocalizedCopy,
  ExercisePlugin,
  LevelDef,
  LevelNumber,
  PlatformType,
  RhythmNote,
  TrackId,
  WorkoutFrameState,
} from "../exercises/types";

export function getBossAlertWindow(
  exercise: ExerciseId,
  gameplayDurationSec?: number,
): {
  startSec: number;
  endSec: number;
  clearEndSec: number;
} {
  const base =
    exercise === "kegel"
      ? { startSec: 24.0, endSec: 28.0, clearEndSec: 30.0 }
      : exercise === "neck"
        ? { startSec: 27.5, endSec: 31.5, clearEndSec: 33.5 }
        : { startSec: 28.0, endSec: 32.0, clearEndSec: 34.0 };
  const ratio = exercise === "kegel" ? 0.46 : exercise === "neck" ? 0.53 : 0.54;

  if (gameplayDurationSec !== undefined) {
    if (gameplayDurationSec < 12) {
      return { startSec: -1, endSec: -1, clearEndSec: -1 };
    }
    if (gameplayDurationSec < base.clearEndSec + 2.0) {
      const startSec = Math.round(gameplayDurationSec * ratio * 100) / 100;
      const endSec = Math.round((startSec + 4.0) * 100) / 100;
      const clearEndSec = Math.round((endSec + 2.0) * 100) / 100;
      return { startSec, endSec, clearEndSec };
    }
  }

  return base;
}

const ALL_TRACKS: TrackId[] = ["left", "right", "both", "up", "down", "squeeze"];

function emptyTrackBools(): Record<TrackId, boolean> {
  return {
    left: false,
    right: false,
    both: false,
    up: false,
    down: false,
    squeeze: false,
  };
}

function emptyTrackNums(): Record<TrackId, number> {
  return {
    left: 0,
    right: 0,
    both: 0,
    up: 0,
    down: 0,
    squeeze: 0,
  };
}

export function getNoteTrackProgress(
  noteTimeSec: number,
  gameplayTimeSec: number,
  approachSec: number,
): number {
  const spawnSec = noteTimeSec - approachSec;
  return interpolate(gameplayTimeSec, [spawnSec, noteTimeSec], [0, 1], {
    extrapolateLeft: "extend",
    extrapolateRight: "extend",
  });
}

function resolveDynamicDanmaku(
  copy: ExerciseLocalizedCopy,
  notes: RhythmNote[],
  gameplayTimeSec: number,
  gameplayDurationSec: number,
  currentLevel: LevelDef,
  totalReps: number,
): string {
  const { danmakuRules } = copy;
  let text = "";

  const activeOrUpcomingHold = notes.find(
    (n) =>
      n.type === "hold" &&
      gameplayTimeSec >= n.timeSec - 1.4 &&
      gameplayTimeSec <= n.timeSec + n.durationSec + 0.12,
  );
  if (activeOrUpcomingHold) {
    text = danmakuRules.holdIncoming;
  } else {
    const justReleasedHold = notes.find(
      (n) =>
        n.type === "hold" &&
        gameplayTimeSec - (n.timeSec + n.durationSec) > 0.12 &&
        gameplayTimeSec - (n.timeSec + n.durationSec) <= 1.5,
    );
    const lastNoteEndSec = notes.length
      ? notes[notes.length - 1].timeSec + notes[notes.length - 1].durationSec
      : gameplayDurationSec;

    if (justReleasedHold) {
      text = danmakuRules.holdRelease;
    } else if (gameplayTimeSec < 2.8) {
      text = danmakuRules.opening;
    } else if (
      gameplayTimeSec >= gameplayDurationSec - 3.6 ||
      gameplayTimeSec >= lastNoteEndSec - 2.6
    ) {
      text = danmakuRules.finale;
    } else if (
      currentLevel.level === 2 &&
      gameplayTimeSec - currentLevel.startSec < 3.4
    ) {
      text = danmakuRules.enterLv2;
    } else if (
      currentLevel.level === 3 &&
      gameplayTimeSec - currentLevel.startSec < 3.4
    ) {
      text = danmakuRules.enterLv3;
    } else {
      const lines = danmakuRules.levelLines[currentLevel.level];
      const slot = Math.floor(
        Math.max(0, gameplayTimeSec - currentLevel.startSec) / 4.2,
      );
      text = lines[slot % lines.length];
    }
  }
  return text.replaceAll("{totalReps}", String(totalReps));
}

export function evaluateWorkoutFrame(
  plugin: ExercisePlugin,
  copy: ExerciseLocalizedCopy,
  notes: RhythmNote[],
  gameplayFrame: number,
  fps: number,
  bpm: number,
  gameplayDurationSec: number,
  levelBoundaries: readonly [number, number],
  primaryColor: string,
  secondaryColor: string,
  platform: PlatformType = "douyin",
): WorkoutFrameState {
  const gameplayTimeSec = Math.max(0, gameplayFrame / fps);
  const secPerBeat = 60 / Math.max(60, bpm);
  const firstBeatSec = notes[0]?.timeSec ?? 0.08;
  const totalReps = notes[notes.length - 1]?.cumulativeReps ?? 1;

  const trackHolding = emptyTrackBools();
  const trackHitPulse = emptyTrackNums();
  const activeJudgments: ActiveJudgment[] = [];

  let completedReps = 0;
  let lastHitSec = -10;
  let activeNote: RhythmNote | null = null;
  let latestStartedNote: RhythmNote | null = null;

  for (const note of notes) {
    const startW = note.timeSec - 0.14;
    const endW = note.timeSec + Math.max(0.24, note.durationSec);
    if (gameplayTimeSec >= startW && gameplayTimeSec <= endW) {
      activeNote = note;
    }

    if (
      note.type === "hold" &&
      gameplayTimeSec >= note.timeSec &&
      gameplayTimeSec <= note.timeSec + note.durationSec
    ) {
      if (note.track === "both") {
        trackHolding.left = true;
        trackHolding.right = true;
        trackHolding.both = true;
      } else {
        trackHolding[note.track] = true;
      }
    }

    const dt = gameplayTimeSec - note.timeSec;
    if (dt >= 0) {
      completedReps = note.cumulativeReps;
      lastHitSec = note.timeSec;
      latestStartedNote = note;

      if (dt <= 0.5) {
        const pulse = interpolate(dt, [0, 0.5], [1, 0], {
          easing: Easing.out(Easing.quad),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        if (note.track === "both") {
          trackHitPulse.left = Math.max(trackHitPulse.left, pulse);
          trackHitPulse.right = Math.max(trackHitPulse.right, pulse);
          trackHitPulse.both = Math.max(trackHitPulse.both, pulse);
        } else {
          trackHitPulse[note.track] = Math.max(trackHitPulse[note.track], pulse);
        }
        activeJudgments.push({
          id: note.id,
          track: note.track,
          label: note.feedbackText,
          progress: interpolate(dt, [0, 0.5], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          color: plugin.getTrackColor(note.track, primaryColor, secondaryColor),
        });
      }
    }
  }

  // Clamp unused tracks sanity
  for (const t of ALL_TRACKS) {
    trackHitPulse[t] = Math.max(0, Math.min(1, trackHitPulse[t]));
  }

  const beatPhase = ((gameplayTimeSec - firstBeatSec) / secPerBeat + 100) % 1;
  const beatPulse = interpolate(beatPhase, [0, 0.35], [1, 0], {
    easing: Easing.out(Easing.quad),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const headBob = Math.sin(beatPhase * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5;

  const lastRepPulse =
    lastHitSec >= 0
      ? interpolate(gameplayTimeSec - lastHitSec, [0, 0.24], [1, 0], {
          easing: Easing.out(Easing.cubic),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 0;

  const [lv2Start, lv3Start] = levelBoundaries;
  const levelNum: LevelNumber =
    gameplayTimeSec < lv2Start ? 1 : gameplayTimeSec < lv3Start ? 2 : 3;
  const currentLevel: LevelDef = {
    level: levelNum,
    badge: copy.levels[levelNum].badge,
    title: copy.levels[levelNum].title,
    startSec: levelNum === 1 ? 0 : levelNum === 2 ? lv2Start : lv3Start,
    endSec:
      levelNum === 1
        ? lv2Start
        : levelNum === 2
          ? lv3Start
          : gameplayDurationSec + 1,
    accent:
      levelNum === 1
        ? primaryColor
        : levelNum === 2
          ? secondaryColor
          : "#38BDF8",
  };

  const ctx = {
    notes,
    gameplayFrame,
    gameplayTimeSec,
    fps,
    bpm,
    beatPulse,
    headBob,
    currentLevel: levelNum,
    trackHolding,
    trackHitPulse,
    activeNote,
    latestStartedNote,
  };

  const { actionKey, actionTrack } = plugin.resolveAction(ctx);
  const nextNote = notes.find((n) => n.timeSec > gameplayTimeSec) ?? null;
  const promptText = plugin.resolvePrompt(ctx, actionKey, platform, nextNote);
  const basePose = plugin.evaluatePose(ctx);

  // 老板路过警报状态机
  const bossWin = getBossAlertWindow(plugin.id, gameplayDurationSec);
  let bossAlert: BossAlertState = { phase: "none", progress: 0 };
  if (gameplayTimeSec >= bossWin.startSec && gameplayTimeSec < bossWin.endSec) {
    bossAlert = {
      phase: "alert",
      progress: Math.min(1, Math.max(0, (gameplayTimeSec - bossWin.startSec) / (bossWin.endSec - bossWin.startSec))),
    };
  } else if (gameplayTimeSec >= bossWin.endSec && gameplayTimeSec < bossWin.clearEndSec) {
    bossAlert = {
      phase: "cleared",
      progress: Math.min(1, Math.max(0, (gameplayTimeSec - bossWin.endSec) / (bossWin.clearEndSec - bossWin.endSec))),
    };
  }

  // 发力强度（提肛 hold/高张力 或 脚尖双脚长按保持）
  const effortIntensity =
    plugin.id === "kegel"
      ? basePose.kegelPhase === "hold"
        ? 1
        : basePose.kegelTension > 0.72
          ? Math.min(1, (basePose.kegelTension - 0.72) / 0.28)
          : 0
      : plugin.id === "ankle" && trackHolding.left && trackHolding.right
        ? 1
        : 0;

  // 长按憋力微颤（0~1）
  let strainShake = 0;
  if (plugin.id === "kegel" && basePose.kegelPhase === "hold" && basePose.kegelHoldProgress > 0.58) {
    strainShake = Math.min(1, (basePose.kegelHoldProgress - 0.58) / 0.34);
    if (gameplayTimeSec > 43) {
      strainShake = Math.min(1, Math.max(strainShake, 0.85));
    }
  } else if (plugin.id === "ankle" && trackHolding.left && trackHolding.right) {
    strainShake = 0.55;
  }

  // 假装敲键盘律动强度（0~1）
  const typingIntensity =
    bossAlert.phase === "alert"
      ? 1.0
      : plugin.id !== "kegel"
        ? currentLevel.level === 3
          ? 0.55
          : currentLevel.level === 2
            ? 0.35
            : 0.15
        : 0;

  // 表情状态机升级：LV.01 tired -> LV.02 focused -> 发力 effort -> LV.03 happy
  let expression = basePose.expression;
  if (
    effortIntensity > 0.55 &&
    (currentLevel.level < 3 || (plugin.id === "kegel" && basePose.kegelPhase === "hold"))
  ) {
    expression = "effort";
  }

  // 随音乐节拍轻度俏皮摆头（颈部拉伸模式强制置 0，确保拉伸动作规范）
  const grooveAmpDeg =
    currentLevel.level === 3 ? 5.2 : currentLevel.level === 2 ? 3.8 : 2.5;
  let headGrooveRad =
    plugin.id === "neck"
      ? 0
      : Math.sin(((gameplayTimeSec - firstBeatSec) / secPerBeat) * Math.PI) *
        ((grooveAmpDeg * Math.PI) / 180);

  // 老板路过时强切“正经盯屏 + 停止晃头 + 微紧张发抖”；危机解除时瞬间笑眼
  if (bossAlert.phase === "alert") {
    expression = "focused";
    headGrooveRad = 0;
    strainShake = Math.max(strainShake, 0.25);
  } else if (bossAlert.phase === "cleared") {
    expression = "happy";
  }

  // 闭眼/笑眼表情自动抑制眨眼冲突
  const isClosedEyeExpr =
    expression === "happy" || expression === "relieved" || expression === "effort";
  const blinkWeight = isClosedEyeExpr ? 0 : computeBlinkWeight(gameplayTimeSec);

  const pose: CharacterPose = {
    ...basePose,
    expression,
    blinkWeight,
    effortIntensity,
    headGrooveRad,
    isBossAlert: bossAlert.phase === "alert",
    strainShake,
    typingIntensity,
  };

  const danmaku = resolveDynamicDanmaku(
    copy,
    notes,
    gameplayTimeSec,
    gameplayDurationSec,
    currentLevel,
    totalReps,
  );
  const thoughtBubble =
    bossAlert.phase === "alert"
      ? copy.bossAlertBubble
      : bossAlert.phase === "cleared"
        ? copy.bossClearedBubble
        : danmaku.replace(/^♪\s*/, "");
  const remainingSec = Math.max(0, Math.ceil(gameplayDurationSec - gameplayTimeSec));

  return {
    gameplayTimeSec,
    completedReps,
    comboCount: completedReps,
    lastRepPulse,
    remainingSec,
    currentLevel,
    actionKey,
    actionTrack,
    promptText,
    danmaku,
    thoughtBubble,
    bossAlert,
    activeJudgments,
    beatPulse,
    headBob,
    trackHolding,
    trackHitPulse,
    activeNote,
    latestStartedNote,
    pose,
  };
}

/**
 * 确定性自然眨眼权重（每 3.1s 眨一次 ~0.16s，每 3 轮附带一次萌系双击眨眼）
 */
export function computeBlinkWeight(timeSec: number): number {
  const cycleSec = 3.1;
  const cycleIdx = Math.floor(Math.max(0, timeSec) / cycleSec);
  const phase = Math.max(0, timeSec) % cycleSec;

  const evalTri = (start: number, end: number) => {
    if (phase < start || phase > end) return 0;
    const mid = (start + end) * 0.5;
    if (phase <= mid) {
      return interpolate(phase, [start, mid], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
    }
    return interpolate(phase, [mid, end], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  };

  let w = evalTri(1.40, 1.56);
  if (cycleIdx % 3 === 1) {
    w = Math.max(w, evalTri(1.68, 1.82));
  }
  return w;
}

/**
 * 为开场倒计时注入热身预演动作，为片尾结算页注入柔和归位与欢呼庆祝
 */
export function applyIntroAndOutroPose(
  basePose: CharacterPose,
  plugin: ExercisePlugin,
  frame: number,
  introFrames: number,
  gameplayFrames: number,
  fps: number,
): CharacterPose {
  const isIntro = frame < introFrames;
  const isOutro = frame >= introFrames + gameplayFrames;

  if (isIntro) {
    const seg = introFrames / 3;
    const pulseAt = (s0: number, s1: number, peak: number) => {
      const a = Math.max(0, s0 * seg);
      const b = Math.max(a + 1, (s0 + 0.22) * seg);
      const c = Math.max(b + 1, (s1 - 0.22) * seg);
      const d = Math.max(c + 1, s1 * seg);
      return frame >= a && frame < d
        ? interpolate(frame, [a, b, c, d], [0, peak, peak, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        : 0;
    };

    const p3 = pulseAt(0.06, 0.96, 0.78);
    const p2 = pulseAt(1.06, 1.96, 0.78);
    const p1 = pulseAt(2.06, 2.92, 0.72);
    // 第 0 帧封面英雄姿态光效包络：一开场就呈现发光核心波纹 / 勾脚 / 轻倾颈部
    const coverHero = interpolate(frame, [0, 18, 36], [0.85, 0.75, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const bob = Math.sin((frame / fps) * Math.PI * 2.5) * 0.5 + 0.5;

    const introBlink = computeBlinkWeight(frame / fps);
    const introGroove =
      plugin.id === "neck"
        ? 0
        : Math.sin((frame / fps) * Math.PI * 1.6) * ((2.6 * Math.PI) / 180);

    if (plugin.id === "ankle") {
      const l = Math.max(coverHero * 0.65, p3, p1);
      const r = Math.max(p2, p1);
      return {
        ...basePose,
        leftFootLift: l,
        rightFootLift: r,
        leftAnkleRad: l * ((44 * Math.PI) / 180),
        rightAnkleRad: r * ((44 * Math.PI) / 180),
        leftHitPulse: Math.max(coverHero * 0.75, p3 * 0.7),
        rightHitPulse: p2 * 0.7,
        headBob: bob,
        beatPulse: Math.max(coverHero * 0.6, bob * 0.6),
        expression: "tired",
        blinkWeight: introBlink,
        effortIntensity: 0,
        headGrooveRad: introGroove,
        isBossAlert: false,
        strainShake: 0,
        typingIntensity: 0,
      };
    }
    if (plugin.id === "neck") {
      const tilt = (Math.max(coverHero * 0.65, p3) - p2) * ((18 * Math.PI) / 180);
      return {
        ...basePose,
        neckRollRad: tilt,
        neckPitchRad: p1 * ((10 * Math.PI) / 180),
        leftHitPulse: Math.max(coverHero * 0.7, p3 * 0.7),
        rightHitPulse: p2 * 0.7,
        upHitPulse: p1 * 0.7,
        headBob: bob,
        beatPulse: Math.max(coverHero * 0.55, bob * 0.5),
        expression: "tired",
        blinkWeight: introBlink,
        effortIntensity: 0,
        headGrooveRad: 0,
        isBossAlert: false,
        strainShake: 0,
        typingIntensity: 0,
      };
    }
    // kegel intro
    const kegelWave = Math.max(p3 * 0.7, p2 * 0.9, p1 * 0.65);
    const activeTension = Math.max(coverHero * 0.85, kegelWave);
    return {
      ...basePose,
      kegelTension: activeTension,
      kegelPhase: coverHero > 0.25 || kegelWave > 0.2 ? "squeeze" : "relax",
      spineLift: Math.max(coverHero * 0.72, kegelWave * 0.85),
      centerHitPulse: Math.max(coverHero * 0.75, kegelWave * 0.6),
      headBob: bob,
      beatPulse: Math.max(coverHero * 0.6, bob * 0.55),
      expression: "tired",
      blinkWeight: introBlink,
      effortIntensity: 0,
      headGrooveRad: introGroove,
      isBossAlert: false,
      strainShake: 0,
      typingIntensity: 0,
    };
  }

  if (isOutro) {
    const outroFrame = frame - (introFrames + gameplayFrames);
    const cheerIn = spring({
      frame: outroFrame,
      fps,
      config: { damping: 12, stiffness: 180, mass: 0.65 },
    });
    const settle = interpolate(outroFrame, [0, 14], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const bob = Math.sin((outroFrame / fps) * Math.PI * 3.0) * 0.5 + 0.5;

    return {
      ...basePose,
      leftFootLift: basePose.leftFootLift * settle,
      rightFootLift: basePose.rightFootLift * settle,
      leftAnkleRad: basePose.leftAnkleRad * settle,
      rightAnkleRad: basePose.rightAnkleRad * settle,
      neckRollRad: basePose.neckRollRad * settle,
      neckPitchRad: basePose.neckPitchRad * settle,
      neckYawRad: basePose.neckYawRad * settle,
      kegelTension: basePose.kegelTension * settle,
      kegelPhase: "relax",
      kegelHoldProgress: 0,
      spineLift: 0.25 * cheerIn,
      leftHitPulse: 0,
      rightHitPulse: 0,
      upHitPulse: 0,
      downHitPulse: 0,
      centerHitPulse: 0,
      headBob: bob,
      beatPulse: bob * 0.5,
      outroProgress: Math.max(0, Math.min(1, cheerIn)),
      expression: "relieved",
      blinkWeight: 0,
      effortIntensity: 0,
      headGrooveRad: Math.sin((outroFrame / fps) * Math.PI * 3.0) * ((4.5 * Math.PI) / 180),
      isBossAlert: false,
      strainShake: 0,
      typingIntensity: 0,
    };
  }

  return basePose;
}

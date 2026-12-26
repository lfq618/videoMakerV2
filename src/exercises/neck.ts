import { Easing, interpolate } from "remotion";
import { LEFT_CYAN, RIGHT_ORANGE, SKY_BLUE, SOFT_VIOLET } from "../data/presets";
import {
  ActionKey,
  CharacterExpression,
  CharacterPose,
  ExercisePlugin,
  FeedbackLabel,
  LevelNumber,
  PlatformType,
  PoseEvalContext,
  RhythmNote,
  TrackId,
} from "./types";

const MAX_ROLL_RAD = (24 * Math.PI) / 180; // 左右侧倾最大 24°（安全舒适）
const MAX_PITCH_RAD = (16 * Math.PI) / 180; // 仰头/低头最大 16°（温和拉伸）
const FIRST_BEAT_SEC = 0.25;

type NeckRawTuple = readonly [number, "left" | "right" | "up" | "down", number, LevelNumber, FeedbackLabel];

// 安全慢节奏四向拉伸演示谱（134 BPM，以 4~5 拍舒缓保持为主，间隔 >= 2 拍回正）
const NECK_RAW: NeckRawTuple[] = [
  // LV.01 左右舒缓倾摆 (6 reps)
  [0, "left", 4.5, 1, "PERFECT!"],
  [7, "right", 4.5, 1, "PERFECT!"],
  [14, "left", 4.5, 1, "GREAT!"],
  [21, "right", 4.5, 1, "PERFECT!"],
  [28, "left", 4.0, 1, "GREAT!"],
  [35, "right", 4.0, 1, "PERFECT!"],
  // LV.02 四向拉伸 (6 reps -> 12)
  [42, "up", 4.0, 2, "PERFECT!"],
  [49, "down", 4.0, 2, "GREAT!"],
  [56, "left", 4.0, 2, "PERFECT!"],
  [63, "right", 4.0, 2, "PERFECT!"],
  [70, "up", 3.5, 2, "GREAT!"],
  [76, "down", 3.5, 2, "PERFECT!"],
  // LV.03 流畅四向循环 (5 reps -> 17)
  [82, "left", 3.5, 3, "PERFECT!"],
  [88, "up", 3.5, 3, "GREAT!"],
  [94, "right", 3.5, 3, "PERFECT!"],
  [100, "down", 3.5, 3, "PERFECT!"],
  [106, "up", 4.0, 3, "PERFECT!"],
];

function computeNeckEnvelope(gameplayFrame: number, note: RhythmNote, fps: number): number {
  const hitFrame = note.timeSec * fps;
  const rampInFrames = Math.round(0.32 * fps); // 慢入 ~0.32s，严防甩头
  const startFrame = hitFrame - rampInFrames * 0.6;
  const peakStart = hitFrame + rampInFrames * 0.4;
  const holdEnd = hitFrame + Math.max(0.6, note.durationSec) * fps;
  const returnEnd = holdEnd + Math.round(0.42 * fps); // 舒缓回正 ~0.42s

  if (gameplayFrame < startFrame || gameplayFrame > returnEnd) {
    return 0;
  }
  if (gameplayFrame < peakStart) {
    return interpolate(gameplayFrame, [startFrame, peakStart], [0, 1], {
      easing: Easing.inOut(Easing.sin),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }
  if (gameplayFrame <= holdEnd) {
    return 1;
  }
  return interpolate(gameplayFrame, [holdEnd, returnEnd], [1, 0], {
    easing: Easing.inOut(Easing.sin),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

function expressionForLevel(level: LevelNumber): CharacterExpression {
  if (level === 3) return "happy";
  if (level === 2) return "focused";
  return "tired";
}

export const neckPlugin: ExercisePlugin = {
  id: "neck",
  nameZh: "颈部拉伸",
  nameEn: "Neck Relief Flow",
  hudLayout: "neck-compass",
  approachSec: 2.2, // 慢节奏提前量更充裕
  defaultPrimaryColor: SKY_BLUE,
  defaultSecondaryColor: SOFT_VIOLET,
  defaultBpm: 134,
  defaultGameplaySec: 52.0,
  defaultLevelBoundaries: [17.5, 35.5],
  copy: {
    douyin: {
      badgeIconText: "颈部",
      hookBadge: "低头族颈椎僵硬救星🔥 52秒慢节奏拉伸",
      defaultTitle: "跟着节奏做颈部操",
      introGuides: [
        { label: "←/→ 轻柔侧倾", color: LEFT_CYAN },
        { label: "肩膀下沉别耸肩", color: "#E2E8F0" },
        { label: "↑/↓ 缓慢仰俯", color: SKY_BLUE },
      ],
      countdownTips: ["放松双肩，自然呼吸", "动作一定要慢，绝不甩头", "GO! 温柔唤醒颈椎"],
      timeLeftLabel: "剩余时间",
      repsLabel: "拉伸组数",
      repUnit: "组",
      comboLabel: "STREAK",
      holdLabel: "拉伸",
      trackLabels: {
        left: "← 左倾",
        up: "↑ 仰头",
        down: "↓ 低头",
        right: "→ 右倾",
      },
      levels: {
        1: { badge: "LV.01", title: "左右舒缓" },
        2: { badge: "LV.02", title: "四向拉伸" },
        3: { badge: "LV.03", title: "柔韧循环" },
      },
      actions: {
        left: "慢慢向左倾",
        right: "慢慢向右倾",
        up: "轻轻抬头看",
        down: "下巴收低头",
        both: "回正放松",
        squeeze: "保持拉伸",
        hold: "保持拉伸",
        relax: "缓慢回正",
        ready: "放松双肩",
      },
      danmakuRules: {
        opening: "♪ 慢节奏安全限速，跟着长条温柔侧倾",
        holdIncoming: "♪ 深呼吸，感受斜方肌慢慢拉长",
        holdRelease: "♪ 慢慢回到正中，肩膀再沉一点",
        enterLv2: "♪ 进入 LV.02 四向拉伸，解锁仰头低头",
        enterLv3: "♪ LV.03 柔韧循环！颈椎正在发出欢呼！",
        finale: "♪ 最后一组向上舒展，告别酸胀！",
        levelLines: {
          1: ["♪ 千万别猛甩头，慢就是有效", "♪ 呼气时再多倾一点点"],
          2: ["♪ 仰头不要过猛，轻拉喉前即可", "♪ 感觉肩颈发热了吗？继续保持"],
          3: ["♪ 四向流畅循环，酸爽又解压", "♪ 每天 1 分钟，远离富贵包！"],
        },
      },
      outroBadge: "★ STRETCH COMPLETE ★",
      outroTitle: "肩颈松开啦！",
      outroSubtitle: "告别低头僵硬 · {songTitle}",
      outroStatLabels: ["拉伸时长", "完成组数", "流畅连击", "通关关卡"],
      outroCta: "评论区打「脖子已松开」",
      outroSubCta: "#颈椎拉伸  #低头族  #工位放松",
    },
    shorts: {
      badgeIconText: "NECK",
      hookBadge: "TECH NECK RELIEF 🔥 50s GENTLE FLOW",
      defaultTitle: "Neck Relief Flow",
      introGuides: [
        { label: "←/→ Side Tilt", color: LEFT_CYAN },
        { label: "Drop Shoulders", color: "#E2E8F0" },
        { label: "↑/↓ Up & Down", color: SKY_BLUE },
      ],
      countdownTips: ["Drop your shoulders!", "Move slow & smooth", "GO! Breathe & stretch"],
      timeLeftLabel: "TIME LEFT",
      repsLabel: "STRETCHES",
      repUnit: "",
      comboLabel: "STREAK",
      holdLabel: "HOLD",
      trackLabels: {
        left: "← LEFT",
        up: "↑ UP",
        down: "↓ DOWN",
        right: "→ RIGHT",
      },
      levels: {
        1: { badge: "LV.01", title: "SIDE TILT" },
        2: { badge: "LV.02", title: "4-WAY FLOW" },
        3: { badge: "LV.03", title: "FULL RELEASE" },
      },
      actions: {
        left: "TILT LEFT",
        right: "TILT RIGHT",
        up: "LOOK UP",
        down: "TUCK CHIN",
        both: "CENTER",
        squeeze: "STRETCH",
        hold: "HOLD GENTLY",
        relax: "RETURN CENTER",
        ready: "RELAX SHOULDERS",
      },
      danmakuRules: {
        opening: "♪ Slow & safe pace — follow the long bars",
        holdIncoming: "♪ Exhale slowly and lengthen your neck",
        holdRelease: "♪ Gently return back to center",
        enterLv2: "♪ LV.02! Unlock UP & DOWN stretches",
        enterLv3: "♪ LV.03 Full Release! Feel lighter!",
        finale: "♪ One last gentle lift to finish!",
        levelLines: {
          1: ["♪ Never snap or jerk your neck", "♪ Keep both shoulders relaxed down"],
          2: ["♪ Breathe into the stretch", "♪ Instant tension relief!"],
          3: ["♪ Smooth 4-direction flow", "♪ Say goodbye to desk stiffness!"],
        },
      },
      outroBadge: "★ STRETCH COMPLETE ★",
      outroTitle: "SO LIGHTER!",
      outroSubtitle: "Tech Neck Relief · {songTitle}",
      outroStatLabels: ["DURATION", "STRETCHES", "MAX STREAK", "CLEARED"],
      outroCta: 'Comment "RELAXED ✨" after trying!',
      outroSubCta: "Feel that release?  #NeckStretch #Shorts",
    },
  },
  buildDemoBeatmap(bpm = 134): RhythmNote[] {
    const secPerBeat = 60 / bpm;
    let cumulative = 0;
    return NECK_RAW.map(([beat, track, durationBeats, level, feedbackText], idx) => {
      cumulative += 1;
      return {
        id: idx + 1,
        beat,
        timeSec: FIRST_BEAT_SEC + beat * secPerBeat,
        track,
        type: "hold",
        durationSec: durationBeats * secPerBeat,
        level,
        feedbackText,
        reps: 1,
        cumulativeReps: cumulative,
      };
    });
  },
  resolveAction(ctx: PoseEvalContext): { actionKey: ActionKey; actionTrack: TrackId | "idle" } {
    const { activeNote, latestStartedNote, gameplayTimeSec } = ctx;
    if (
      activeNote &&
      gameplayTimeSec >= activeNote.timeSec - 0.25 &&
      gameplayTimeSec <= activeNote.timeSec + activeNote.durationSec + 0.08
    ) {
      return { actionKey: activeNote.track, actionTrack: activeNote.track };
    }
    if (latestStartedNote) {
      const sinceEnd = gameplayTimeSec - (latestStartedNote.timeSec + latestStartedNote.durationSec);
      if (sinceEnd >= 0 && sinceEnd <= 0.65) {
        return { actionKey: "relax", actionTrack: "idle" };
      }
    }
    return { actionKey: "ready", actionTrack: "idle" };
  },
  resolvePrompt(
    _ctx: PoseEvalContext,
    actionKey: ActionKey,
    platform: PlatformType,
    nextNote: RhythmNote | null,
  ): string {
    if (platform === "shorts") {
      if (actionKey === "left") return "Tilt Left · Drop Shoulders";
      if (actionKey === "right") return "Tilt Right · Drop Shoulders";
      if (actionKey === "up") return "Look Up · Breathe Slow";
      if (actionKey === "down") return "Tuck Chin · Gentle Pull";
      if (nextNote?.track === "left") return "Return Center · Next Left";
      if (nextNote?.track === "right") return "Return Center · Next Right";
      if (nextNote?.track === "up") return "Return Center · Next Up";
      if (nextNote?.track === "down") return "Return Center · Next Down";
      return "Relax Shoulders · Breathe";
    }
    if (actionKey === "left") return "慢慢向左倾 · 沉肩呼吸";
    if (actionKey === "right") return "慢慢向右倾 · 沉肩呼吸";
    if (actionKey === "up") return "轻轻抬头看 · 缓慢呼吸";
    if (actionKey === "down") return "下巴收低头 · 温柔拉伸";
    if (nextNote?.track === "left") return "准备拉伸 · 下一拍左倾";
    if (nextNote?.track === "right") return "准备拉伸 · 下一拍右倾";
    if (nextNote?.track === "up") return "准备拉伸 · 下一拍仰头";
    if (nextNote?.track === "down") return "准备拉伸 · 下一拍低头";
    return "放松双肩 · 自然呼吸";
  },
  evaluatePose(ctx: PoseEvalContext): CharacterPose {
    const { notes, gameplayFrame, fps, headBob, beatPulse, currentLevel, trackHitPulse } = ctx;
    let roll = 0;
    let pitch = 0;
    for (const note of notes) {
      const env = computeNeckEnvelope(gameplayFrame, note, fps);
      if (env <= 0) continue;
      if (note.track === "left") roll += env * MAX_ROLL_RAD;
      else if (note.track === "right") roll -= env * MAX_ROLL_RAD;
      else if (note.track === "up") pitch += env * MAX_PITCH_RAD;
      else if (note.track === "down") pitch -= env * MAX_PITCH_RAD;
    }
    return {
      leftFootLift: 0,
      rightFootLift: 0,
      leftAnkleRad: 0,
      rightAnkleRad: 0,
      neckRollRad: Math.max(-MAX_ROLL_RAD, Math.min(MAX_ROLL_RAD, roll)),
      neckPitchRad: Math.max(-MAX_PITCH_RAD, Math.min(MAX_PITCH_RAD, pitch)),
      neckYawRad: roll * 0.14,
      headBob,
      kegelTension: 0,
      kegelPhase: "idle",
      kegelHoldProgress: 0,
      spineLift: Math.min(1, (Math.abs(roll) / MAX_ROLL_RAD) * 0.35),
      expression: expressionForLevel(currentLevel),
      blinkWeight: 0,
      effortIntensity: 0,
      headGrooveRad: 0,
      beatPulse,
      outroProgress: 0,
      activeZone: "neck",
      leftHitPulse: trackHitPulse.left,
      rightHitPulse: trackHitPulse.right,
      upHitPulse: trackHitPulse.up,
      downHitPulse: trackHitPulse.down,
      centerHitPulse: 0,
    };
  },
  getTrackColor(track: TrackId): string {
    if (track === "left") return LEFT_CYAN;
    if (track === "right") return RIGHT_ORANGE;
    if (track === "up") return SKY_BLUE;
    return SOFT_VIOLET;
  },
};

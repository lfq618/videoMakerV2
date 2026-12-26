import { Easing, interpolate, spring } from "remotion";
import { LEFT_CYAN, RIGHT_ORANGE } from "../data/presets";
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

const MAX_ANKLE_RAD = (48 * Math.PI) / 180;
const FIRST_BEAT_SEC = 0.084;

type RawTuple = readonly [number, "left" | "right" | "both", number, LevelNumber, FeedbackLabel];

// 内置《卡农》82 次抬脚演示谱面（134 BPM，末拍 ~50.2s，兼容抖音 52s / Shorts 50.7s）
const ANKLE_RAW: RawTuple[] = [
  // LV.01 节拍入门 (16 reps)
  [0, "left", 0, 1, "PERFECT!"],
  [1, "right", 0, 1, "PERFECT!"],
  [2, "left", 0, 1, "GREAT!"],
  [3, "both", 0, 1, "PERFECT!"],
  [5, "right", 0, 1, "PERFECT!"],
  [6, "left", 0, 1, "GREAT!"],
  [7, "right", 0, 1, "PERFECT!"],
  [8, "both", 0, 1, "PERFECT!"],
  [12, "both", 4, 1, "PERFECT!"],
  [18, "left", 0, 1, "GREAT!"],
  [19, "right", 0, 1, "PERFECT!"],
  [20, "both", 0, 1, "PERFECT!"],
  // LV.02 交替变奏 (22 reps -> 38)
  [24, "left", 0, 2, "NICE!"],
  [25.5, "right", 0, 2, "PERFECT!"],
  [27, "left", 0, 2, "GREAT!"],
  [28.5, "both", 0, 2, "PERFECT!"],
  [31, "right", 0, 2, "GREAT!"],
  [32.5, "left", 0, 2, "NICE!"],
  [34, "both", 0, 2, "PERFECT!"],
  [36.5, "right", 0, 2, "NICE!"],
  [38, "left", 0, 2, "GREAT!"],
  [39.5, "right", 0, 2, "NICE!"],
  [41, "both", 0, 2, "PERFECT!"],
  [44, "left", 0, 2, "NICE!"],
  [45, "right", 0, 2, "GREAT!"],
  [46, "left", 0, 2, "NICE!"],
  [47, "right", 0, 2, "PERFECT!"],
  [49, "both", 0, 2, "PERFECT!"],
  [52, "both", 4, 2, "PERFECT!"],
  // LV.03 高潮合奏 (44 reps -> 82)
  [58, "left", 0, 3, "NICE!"],
  [59.5, "right", 0, 3, "GREAT!"],
  [61, "left", 0, 3, "NICE!"],
  [62.5, "both", 0, 3, "PERFECT!"],
  [64.5, "right", 0, 3, "GREAT!"],
  [66, "left", 0, 3, "NICE!"],
  [67.5, "right", 0, 3, "NICE!"],
  [69, "both", 0, 3, "PERFECT!"],
  [71, "left", 0, 3, "GREAT!"],
  [72, "right", 0, 3, "NICE!"],
  [73, "left", 0, 3, "NICE!"],
  [74, "right", 0, 3, "GREAT!"],
  [75.5, "both", 0, 3, "PERFECT!"],
  [77.5, "left", 0, 3, "GREAT!"],
  [78.5, "right", 0, 3, "NICE!"],
  [79.5, "left", 0, 3, "GREAT!"],
  [80.5, "right", 0, 3, "NICE!"],
  [82, "both", 0, 3, "PERFECT!"],
  [84, "left", 0, 3, "GREAT!"],
  [85.5, "right", 0, 3, "NICE!"],
  [87, "left", 0, 3, "GREAT!"],
  [88.5, "both", 0, 3, "PERFECT!"],
  [90.5, "right", 0, 3, "NICE!"],
  [92, "left", 0, 3, "GREAT!"],
  [93.5, "right", 0, 3, "NICE!"],
  [95, "both", 0, 3, "PERFECT!"],
  [97, "left", 0, 3, "GREAT!"],
  [98, "right", 0, 3, "NICE!"],
  [99, "left", 0, 3, "GREAT!"],
  [100, "right", 0, 3, "NICE!"],
  [101.5, "both", 0, 3, "PERFECT!"],
  [103.5, "left", 0, 3, "GREAT!"],
  [105, "right", 0, 3, "GREAT!"],
  [106.5, "left", 0, 3, "NICE!"],
  [108, "right", 0, 3, "GREAT!"],
  [112, "both", 0, 3, "PERFECT!"],
];

function computeSingleFootLift(gameplayFrame: number, note: RhythmNote, fps: number): number {
  const hitFrame = note.timeSec * fps;
  const startFrame = hitFrame - 5;
  const holdFrames = note.type === "hold" ? Math.round(note.durationSec * fps) : 8;
  const releaseFrame = hitFrame + holdFrames;
  const settleFrames = Math.round(0.32 * fps);

  if (gameplayFrame < startFrame || gameplayFrame > releaseFrame + settleFrames) {
    return 0;
  }
  if (gameplayFrame < hitFrame) {
    return interpolate(gameplayFrame, [startFrame, hitFrame], [0, 1], {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }
  if (gameplayFrame <= releaseFrame) {
    return 1;
  }
  const dropProgress = spring({
    frame: gameplayFrame - releaseFrame,
    fps,
    config: { damping: 14, stiffness: 200, mass: 0.7 },
  });
  return interpolate(dropProgress, [0, 1], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

function expressionForLevel(level: LevelNumber): CharacterExpression {
  if (level === 3) return "happy";
  if (level === 2) return "focused";
  return "tired";
}

export const anklePlugin: ExercisePlugin = {
  id: "ankle",
  nameZh: "脚尖运动",
  nameEn: "Toe-Tap Pump",
  hudLayout: "dual-lane",
  approachSec: 1.55,
  defaultPrimaryColor: LEFT_CYAN,
  defaultSecondaryColor: RIGHT_ORANGE,
  defaultBpm: 134,
  defaultGameplaySec: 52.0,
  defaultLevelBoundaries: [10.5, 25.8],
  copy: {
    douyin: {
      badgeIconText: "脚尖",
      hookBadge: "久坐小腿水肿/粗壮救星🔥 52秒跟练",
      defaultTitle: "用脚尖弹《卡农》",
      introGuides: [
        { label: "L 左脚勾起", color: LEFT_CYAN },
        { label: "脚跟稳贴地面", color: "#E2E8F0" },
        { label: "R 右脚勾起", color: RIGHT_ORANGE },
      ],
      countdownTips: ["坐直身体，双脚踩稳", "准备迎接四连拍！", "GO! 跟着音乐弹起来"],
      timeLeftLabel: "剩余时间",
      repsLabel: "抬脚次数",
      repUnit: "次",
      comboLabel: "COMBO",
      holdLabel: "保持",
      trackLabels: { left: "L 左脚", right: "R 右脚" },
      levels: {
        1: { badge: "LV.01", title: "节拍入门" },
        2: { badge: "LV.02", title: "交替变奏" },
        3: { badge: "LV.03", title: "高潮合奏" },
      },
      actions: {
        left: "左脚勾起",
        right: "右脚勾起",
        both: "双脚同勾",
        up: "向上抬起",
        down: "轻轻放下",
        squeeze: "发力勾脚",
        hold: "双脚保持",
        relax: "轻轻放下",
        ready: "准备就绪",
      },
      danmakuRules: {
        opening: "♪ 开局四连拍，直接进入心流！",
        holdIncoming: "♪ 长条来了，双脚保持！",
        holdRelease: "♪ 长条结束，轻轻放下",
        enterLv2: "♪ 漂亮！进入 LV.02 交替变奏",
        enterLv3: "♪ LV.03 高潮合奏！冲击 {totalReps} COMBO！",
        finale: "♪ 双脚一起帅气收尾！",
        levelLines: {
          1: ["♪ 这双脚，有点音乐天赋！", "♪ 脚跟稳住，只抬前脚掌"],
          2: ["♪ 小腿前侧发力，水肿拜拜！", "♪ 左右交替，节奏真稳！"],
          3: ["♪ 你的脚尖自带节拍器！", "♪ 酸爽就是有效，最后冲刺！"],
        },
      },
      outroBadge: "★ CHALLENGE CLEAR ★",
      outroTitle: "训练完成！",
      outroSubtitle: "小腿微循环已唤醒 · {songTitle}",
      outroStatLabels: ["跟练时长", "抬脚次数", "最高连击", "通关关卡"],
      outroCta: "评论区打「脚尖已打卡」",
      outroSubCta: "#工位健身  #瘦小腿  #音游跟练",
    },
    shorts: {
      badgeIconText: "ANKLE",
      hookBadge: "SITTING ALL DAY? 🔥 50s LEG PUMP",
      defaultTitle: "Canon Toe-Tap Flow",
      introGuides: [
        { label: "LEFT Toe Up", color: LEFT_CYAN },
        { label: "Heels Planted", color: "#E2E8F0" },
        { label: "RIGHT Toe Up", color: RIGHT_ORANGE },
      ],
      countdownTips: ["Sit tall & plant heels!", "Feel the rhythm beat!", "GO! TAP ALONG!"],
      timeLeftLabel: "TIME LEFT",
      repsLabel: "TOE LIFTS",
      repUnit: "",
      comboLabel: "COMBO",
      holdLabel: "HOLD",
      trackLabels: { left: "L LEFT", right: "R RIGHT" },
      levels: {
        1: { badge: "LV.01", title: "WARM UP" },
        2: { badge: "LV.02", title: "ALTERNATE" },
        3: { badge: "LV.03", title: "CLIMAX FINALE" },
      },
      actions: {
        left: "LEFT UP",
        right: "RIGHT UP",
        both: "BOTH UP",
        up: "LIFT UP",
        down: "LOWER DOWN",
        squeeze: "PUMP",
        hold: "HOLD BOTH",
        relax: "RELAX",
        ready: "GET READY",
      },
      danmakuRules: {
        opening: "♪ Instant 4-beat combo! Follow the arrows!",
        holdIncoming: "♪ Hold bar! Keep both toes UP!",
        holdRelease: "♪ Nice hold! Relax & lower gently",
        enterLv2: "♪ LV.02! Focus mode ON!",
        enterLv3: "♪ LV.03 Finale! Chase {totalReps} COMBO!",
        finale: "♪ Finish strong with BOTH feet!",
        levelLines: {
          1: ["♪ Warm-up flow! Keep heels planted!", "♪ Nice rhythm! Ready to speed up?"],
          2: ["♪ Faster now! Alternate L & R!", "♪ Feel that shin burn! 🔥"],
          3: ["♪ Your feet are a metronome!", "♪ Final sprint to {totalReps} COMBO! 🔥"],
        },
      },
      outroBadge: "★ WORKOUT COMPLETE ★",
      outroTitle: "YOU MADE IT!",
      outroSubtitle: "Desk Calf Pump · {songTitle}",
      outroStatLabels: ["DURATION", "TOE LIFTS", "MAX COMBO", "CLEARED"],
      outroCta: 'Comment "DONE 🔥" if you survived LV.3!',
      outroSubCta: "Did your shins burn?  #DeskWorkout #Shorts",
    },
  },
  buildDemoBeatmap(bpm = 134): RhythmNote[] {
    const secPerBeat = 60 / bpm;
    let cumulative = 0;
    return ANKLE_RAW.map(([beat, track, durationBeats, level, feedbackText], idx) => {
      const reps = track === "both" ? 2 : 1;
      cumulative += reps;
      return {
        id: idx + 1,
        beat,
        timeSec: FIRST_BEAT_SEC + beat * secPerBeat,
        track,
        type: durationBeats > 0 ? "hold" : "tap",
        durationSec: durationBeats * secPerBeat,
        level,
        feedbackText,
        reps,
        cumulativeReps: cumulative,
      };
    });
  },
  resolveAction(ctx: PoseEvalContext): { actionKey: ActionKey; actionTrack: TrackId | "idle" } {
    const { trackHolding, activeNote, latestStartedNote, gameplayTimeSec } = ctx;
    if (trackHolding.left && trackHolding.right) {
      return { actionKey: "hold", actionTrack: "both" };
    }
    if (
      activeNote &&
      gameplayTimeSec >= activeNote.timeSec - 0.14 &&
      gameplayTimeSec <= activeNote.timeSec + Math.max(0.24, activeNote.durationSec)
    ) {
      if (activeNote.track === "both") {
        return {
          actionKey: activeNote.type === "hold" ? "hold" : "both",
          actionTrack: "both",
        };
      }
      return { actionKey: activeNote.track, actionTrack: activeNote.track };
    }
    if (latestStartedNote) {
      const sinceEnd =
        gameplayTimeSec -
        (latestStartedNote.timeSec + Math.max(0.14, latestStartedNote.durationSec));
      if (sinceEnd >= 0 && sinceEnd <= 0.35 && latestStartedNote.type === "hold") {
        return { actionKey: "relax", actionTrack: "idle" };
      }
      if (sinceEnd < 0.65) {
        return {
          actionKey: latestStartedNote.track === "both" ? "both" : latestStartedNote.track,
          actionTrack: latestStartedNote.track,
        };
      }
      return { actionKey: "relax", actionTrack: "idle" };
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
      if (actionKey === "left") return "Left Toe Up · Heel Down";
      if (actionKey === "right") return "Right Toe Up · Heel Down";
      if (actionKey === "both") return "Both Toes Up · Steady";
      if (actionKey === "hold") return "Hold Both · Keep Tempo";
      if (nextNote?.track === "left") return "Ready · Next Left Toe";
      if (nextNote?.track === "right") return "Ready · Next Right Toe";
      if (nextNote?.track === "both") return "Ready · Next Both Toes";
      return "Ready · Stay On Beat";
    }
    if (actionKey === "left") return "左脚勾起 · 脚跟贴地";
    if (actionKey === "right") return "右脚勾起 · 脚跟贴地";
    if (actionKey === "both") return "双脚同勾 · 脚跟贴地";
    if (actionKey === "hold") return "双脚保持 · 稳住节奏";
    if (nextNote?.track === "left") return "准备勾脚 · 下一拍左脚";
    if (nextNote?.track === "right") return "准备勾脚 · 下一拍右脚";
    if (nextNote?.track === "both") return "准备勾脚 · 下一拍双脚";
    return "准备勾脚 · 稳住节奏";
  },
  evaluatePose(ctx: PoseEvalContext): CharacterPose {
    const { notes, gameplayFrame, fps, headBob, beatPulse, currentLevel, trackHitPulse } = ctx;
    let leftFootLift = 0;
    let rightFootLift = 0;
    for (const note of notes) {
      const lift = computeSingleFootLift(gameplayFrame, note, fps);
      if (lift > 0) {
        if (note.track === "left" || note.track === "both") {
          leftFootLift = Math.max(leftFootLift, lift);
        }
        if (note.track === "right" || note.track === "both") {
          rightFootLift = Math.max(rightFootLift, lift);
        }
      }
    }
    return {
      leftFootLift,
      rightFootLift,
      leftAnkleRad: leftFootLift * MAX_ANKLE_RAD,
      rightAnkleRad: rightFootLift * MAX_ANKLE_RAD,
      neckRollRad: 0,
      neckPitchRad: 0,
      neckYawRad: 0,
      headBob,
      kegelTension: 0,
      kegelPhase: "idle",
      kegelHoldProgress: 0,
      spineLift: 0,
      expression: expressionForLevel(currentLevel),
      blinkWeight: 0,
      effortIntensity: 0,
      headGrooveRad: 0,
      beatPulse,
      outroProgress: 0,
      activeZone: "feet",
      leftHitPulse: trackHitPulse.left,
      rightHitPulse: trackHitPulse.right,
      upHitPulse: 0,
      downHitPulse: 0,
      centerHitPulse: 0,
    };
  },
  getTrackColor(track: TrackId, primary: string, secondary: string): string {
    if (track === "left") return primary;
    if (track === "right") return secondary;
    return "#FDE047";
  },
};

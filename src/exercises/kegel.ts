import { Easing, interpolate } from "remotion";
import { GOLD_YELLOW, MINT_GREEN, ROSE_PINK } from "../data/presets";
import {
  ActionKey,
  CharacterExpression,
  CharacterPose,
  ExercisePlugin,
  FeedbackLabel,
  KegelPhase,
  LevelNumber,
  PlatformType,
  PoseEvalContext,
  RhythmNote,
  TrackId,
} from "./types";

const FIRST_BEAT_SEC = 0.20;

type KegelRawTuple = readonly [number, "tap" | "hold", number, LevelNumber, FeedbackLabel];

// 真实盆底肌训练节律（134 BPM）：
// LV.01: 慢提保持 (4~5拍) + 充分放松 (>= 4拍)
// LV.02: 快提 4 连脉冲 + 慢提保持 + 放松
// LV.03: 耐力冲刺 + 终局超级慢提保持收尾
const KEGEL_RAW: KegelRawTuple[] = [
  // LV.01 慢提唤醒 (4 holds)
  [0, "hold", 4.5, 1, "PERFECT!"],
  [9, "hold", 4.5, 1, "PERFECT!"],
  [18, "hold", 5.0, 1, "GREAT!"],
  [28, "hold", 5.0, 1, "PERFECT!"],
  // LV.02 快慢交替 (12 reps -> 16)
  [38, "tap", 0, 2, "GREAT!"],
  [40, "tap", 0, 2, "GREAT!"],
  [42, "tap", 0, 2, "PERFECT!"],
  [44, "tap", 0, 2, "PERFECT!"],
  [47, "hold", 5.5, 2, "PERFECT!"],
  [57, "tap", 0, 2, "GREAT!"],
  [59, "tap", 0, 2, "GREAT!"],
  [61, "tap", 0, 2, "PERFECT!"],
  [63, "tap", 0, 2, "PERFECT!"],
  [66, "hold", 5.5, 2, "PERFECT!"],
  // LV.03 耐力冲刺 (11 reps -> 27)
  [76, "tap", 0, 3, "GREAT!"],
  [78, "tap", 0, 3, "PERFECT!"],
  [80, "tap", 0, 3, "GREAT!"],
  [82, "tap", 0, 3, "PERFECT!"],
  [85, "hold", 5.0, 3, "PERFECT!"],
  [94, "tap", 0, 3, "PERFECT!"],
  [96, "tap", 0, 3, "PERFECT!"],
  [98, "tap", 0, 3, "PERFECT!"],
  [100, "hold", 7.5, 3, "PERFECT!"],
];

function evaluateKegelNote(
  gameplayFrame: number,
  note: RhythmNote,
  fps: number,
): { tension: number; isHolding: boolean; holdProgress: number; isReleasing: boolean } {
  const hitFrame = note.timeSec * fps;
  const riseFrames = note.type === "hold" ? Math.round(0.22 * fps) : Math.round(0.10 * fps);
  const startFrame = hitFrame - riseFrames * 0.5;
  const holdFrames = note.type === "hold" ? Math.round(note.durationSec * fps) : Math.round(0.18 * fps);
  const releaseFrame = hitFrame + holdFrames;
  const relaxEnd = releaseFrame + Math.round((note.type === "hold" ? 0.35 : 0.22) * fps);

  if (gameplayFrame < startFrame || gameplayFrame > relaxEnd) {
    return { tension: 0, isHolding: false, holdProgress: 0, isReleasing: false };
  }
  if (gameplayFrame < hitFrame + riseFrames * 0.5) {
    const t = interpolate(gameplayFrame, [startFrame, hitFrame + riseFrames * 0.5], [0, 1], {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    return { tension: t, isHolding: false, holdProgress: 0, isReleasing: false };
  }
  if (gameplayFrame <= releaseFrame) {
    const prog = holdFrames > 0 ? Math.min(1, Math.max(0, (gameplayFrame - hitFrame) / holdFrames)) : 1;
    // 保持期间叠加轻微呼吸微波动增加生命力
    const micro = note.type === "hold" ? Math.sin((gameplayFrame / fps) * Math.PI * 5.0) * 0.03 : 0;
    return {
      tension: Math.min(1, 0.97 + micro),
      isHolding: note.type === "hold",
      holdProgress: prog,
      isReleasing: false,
    };
  }
  const drop = interpolate(gameplayFrame, [releaseFrame, relaxEnd], [1, 0], {
    easing: Easing.inOut(Easing.sin),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return { tension: drop, isHolding: false, holdProgress: 0, isReleasing: true };
}

function expressionForLevel(level: LevelNumber): CharacterExpression {
  if (level === 3) return "happy";
  if (level === 2) return "focused";
  return "tired";
}

export const kegelPlugin: ExercisePlugin = {
  id: "kegel",
  nameZh: "提肛律动",
  nameEn: "Kegel Rhythm",
  hudLayout: "kegel-pulse",
  approachSec: 1.85,
  defaultPrimaryColor: ROSE_PINK,
  defaultSecondaryColor: MINT_GREEN,
  defaultBpm: 134,
  defaultGameplaySec: 52.0,
  defaultLevelBoundaries: [15.5, 33.5],
  copy: {
    douyin: {
      badgeIconText: "提肛",
      hookBadge: "工位隐蔽提肛打卡🔥 52秒核心盆底唤醒",
      defaultTitle: "工位隐蔽提肛节奏操",
      introGuides: [
        { label: "收紧向上提", color: ROSE_PINK },
        { label: "保持自然呼吸别憋气", color: GOLD_YELLOW },
        { label: "彻底放松再下一次", color: MINT_GREEN },
      ],
      countdownTips: ["坐直放松腹部与大腿", "别人根本看不出你在练", "GO! 跟着光环一提一放"],
      timeLeftLabel: "剩余时间",
      repsLabel: "完成次数",
      repUnit: "次",
      comboLabel: "COMBO",
      holdLabel: "慢提保持",
      trackLabels: { squeeze: "盆底收紧" },
      levels: {
        1: { badge: "LV.01", title: "慢提唤醒" },
        2: { badge: "LV.02", title: "快慢交替" },
        3: { badge: "LV.03", title: "耐力冲刺" },
      },
      actions: {
        left: "向上收紧",
        right: "向上收紧",
        both: "向上收紧",
        up: "向上收紧",
        down: "呼气放松",
        squeeze: "快提收紧",
        hold: "稳住保持",
        relax: "呼气放松",
        ready: "准备吸气",
      },
      danmakuRules: {
        opening: "♪ 别人以为你在加班，其实你在偷偷自律！",
        holdIncoming: "♪ 慢提保持！千万别憋气，正常呼吸",
        holdRelease: "♪ 呼气彻底放松！放松比收紧更重要",
        enterLv2: "♪ 进入 LV.02 快慢交替：4 次快提 + 慢提保持",
        enterLv3: "♪ LV.03 耐力冲刺！最后还有超级保持挑战",
        finale: "♪ 稳住最后一次慢提！你太厉害了！",
        levelLines: {
          1: ["♪ 找准盆底向上提的感觉", "♪ 大腿和屁股尽量不要借力"],
          2: ["♪ 快提干脆利落，像眨眼睛一样", "♪ 办公桌下的隐藏大招🔥"],
          3: ["♪ 坚持住！核心越来越稳啦", "♪ 悄悄打卡，惊艳所有人！"],
        },
      },
      outroBadge: "★ STEALTH CLEAR ★",
      outroTitle: "悄悄练完啦！",
      outroSubtitle: "核心盆底已唤醒 · {songTitle}",
      outroStatLabels: ["跟练时长", "完成次数", "最高连击", "通关关卡"],
      outroCta: "评论区打「悄悄练完了」",
      outroSubCta: "#提肛运动  #盆底肌  #工位隐蔽健身",
    },
    shorts: {
      badgeIconText: "KEGEL",
      hookBadge: "SECRET DESK KEGEL 🔥 50s CORE PULSE",
      defaultTitle: "Core Kegel Rhythm",
      introGuides: [
        { label: "Squeeze & Lift", color: ROSE_PINK },
        { label: "Keep Breathing", color: GOLD_YELLOW },
        { label: "Fully Relax", color: MINT_GREEN },
      ],
      countdownTips: ["Relax thighs & glutes", "Nobody can even tell!", "GO! Pulse with the beat"],
      timeLeftLabel: "TIME LEFT",
      repsLabel: "REPS",
      repUnit: "",
      comboLabel: "COMBO",
      holdLabel: "HOLD",
      trackLabels: { squeeze: "CORE PULSE" },
      levels: {
        1: { badge: "LV.01", title: "SLOW HOLDS" },
        2: { badge: "LV.02", title: "MIXED TEMPO" },
        3: { badge: "LV.03", title: "ENDURANCE" },
      },
      actions: {
        left: "SQUEEZE",
        right: "SQUEEZE",
        both: "SQUEEZE",
        up: "LIFT UP",
        down: "RELAX",
        squeeze: "QUICK LIFT",
        hold: "HOLD STEADY",
        relax: "EXHALE RELAX",
        ready: "GET READY",
      },
      danmakuRules: {
        opening: "♪ Stealth desk workout — follow the energy bar!",
        holdIncoming: "♪ Hold strong! Keep breathing normally",
        holdRelease: "♪ Fully relax on the exhale",
        enterLv2: "♪ LV.02! Quick pulses + slow holds",
        enterLv3: "♪ LV.03 Endurance finale! Don't hold your breath",
        finale: "♪ Final long hold — you got this!",
        levelLines: {
          1: ["♪ Lift gently up and inward", "♪ Keep thighs and jaw relaxed"],
          2: ["♪ Crisp quick pulses!", "♪ Nobody in the office notices 😎"],
          3: ["♪ Core stability leveling up!", "♪ Finish strong!"],
        },
      },
      outroBadge: "★ STEALTH CLEAR ★",
      outroTitle: "DONE IN SECRET!",
      outroSubtitle: "Core Pelvic Flow · {songTitle}",
      outroStatLabels: ["DURATION", "TOTAL REPS", "MAX COMBO", "CLEARED"],
      outroCta: 'Comment "DONE 💪" — nobody noticed!',
      outroSubCta: "Stealth desk workout  #KegelRhythm #Shorts",
    },
  },
  buildDemoBeatmap(bpm = 134): RhythmNote[] {
    const secPerBeat = 60 / bpm;
    let cumulative = 0;
    return KEGEL_RAW.map(([beat, type, durationBeats, level, feedbackText], idx) => {
      cumulative += 1;
      return {
        id: idx + 1,
        beat,
        timeSec: FIRST_BEAT_SEC + beat * secPerBeat,
        track: "squeeze",
        type,
        durationSec: durationBeats * secPerBeat,
        level,
        feedbackText,
        reps: 1,
        cumulativeReps: cumulative,
      };
    });
  },
  resolveAction(ctx: PoseEvalContext): { actionKey: ActionKey; actionTrack: TrackId | "idle" } {
    const { trackHolding, activeNote, latestStartedNote, gameplayTimeSec } = ctx;
    if (trackHolding.squeeze) {
      return { actionKey: "hold", actionTrack: "squeeze" };
    }
    if (
      activeNote &&
      gameplayTimeSec >= activeNote.timeSec - 0.14 &&
      gameplayTimeSec <= activeNote.timeSec + Math.max(0.22, activeNote.durationSec)
    ) {
      return {
        actionKey: activeNote.type === "hold" ? "hold" : "squeeze",
        actionTrack: "squeeze",
      };
    }
    if (latestStartedNote) {
      const sinceEnd =
        gameplayTimeSec -
        (latestStartedNote.timeSec + Math.max(0.14, latestStartedNote.durationSec));
      if (sinceEnd >= 0 && sinceEnd <= 2.2) {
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
      if (actionKey === "hold") return "Hold Steady · Keep Breathing";
      if (actionKey === "squeeze") return "Quick Lift · Stay Soft";
      if (actionKey === "relax") return "Exhale Relax · Release Fully";
      if (nextNote?.type === "hold") return "Ready · Next Slow Hold";
      return "Ready · Next Quick Lift";
    }
    if (actionKey === "hold") return "稳住保持 · 自然呼吸";
    if (actionKey === "squeeze") return "快提收紧 · 大腿放松";
    if (actionKey === "relax") return "呼气放松 · 准备下一次";
    if (nextNote?.type === "hold") return "准备吸气 · 下一拍慢提";
    return "准备吸气 · 下一拍快提";
  },
  evaluatePose(ctx: PoseEvalContext): CharacterPose {
    const { notes, gameplayFrame, fps, headBob, beatPulse, currentLevel, trackHitPulse } = ctx;
    let kegelTension = 0;
    let isHolding = false;
    let holdProgress = 0;
    let isReleasing = false;

    for (const note of notes) {
      const res = evaluateKegelNote(gameplayFrame, note, fps);
      if (res.tension > kegelTension) {
        kegelTension = res.tension;
        isHolding = res.isHolding;
        holdProgress = res.holdProgress;
        isReleasing = res.isReleasing;
      }
    }

    let kegelPhase: KegelPhase = "idle";
    if (isHolding) kegelPhase = "hold";
    else if (kegelTension > 0.15 && !isReleasing) kegelPhase = "squeeze";
    else kegelPhase = "relax";

    return {
      leftFootLift: 0,
      rightFootLift: 0,
      leftAnkleRad: 0,
      rightAnkleRad: 0,
      neckRollRad: 0,
      neckPitchRad: 0,
      neckYawRad: 0,
      headBob,
      kegelTension,
      kegelPhase,
      kegelHoldProgress: holdProgress,
      spineLift: kegelTension,
      expression: expressionForLevel(currentLevel),
      blinkWeight: 0,
      effortIntensity: 0,
      headGrooveRad: 0,
      beatPulse,
      outroProgress: 0,
      activeZone: "core",
      leftHitPulse: 0,
      rightHitPulse: 0,
      upHitPulse: 0,
      downHitPulse: 0,
      centerHitPulse: trackHitPulse.squeeze,
    };
  },
  getTrackColor(_track: TrackId, primary: string): string {
    return primary || ROSE_PINK;
  },
};

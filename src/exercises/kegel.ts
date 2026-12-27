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
      hookBadge: "工位带薪提肛🔥 表面搬砖暗中发力",
      defaultTitle: "工位隐蔽提肛神功",
      introGuides: [
        { label: "收紧向上提", color: ROSE_PINK },
        { label: "保持自然呼吸别憋气", color: GOLD_YELLOW },
        { label: "彻底放松再下一次", color: MINT_GREEN },
      ],
      countdownTips: ["坐直装作在思考人生", "全办公室没人看得出来", "GO! 表面淡定暗中发力"],
      introBubble: "同事以为我在发呆",
      bossAlertBanner: "⚠️ 警报：老板路过！淡定别露馅！",
      bossClearedBanner: "✅ 完美伪装！继续偷偷变强！",
      bossAlertBubble: "正在深度思考年度OKR…",
      bossClearedBubble: "稳如老狗！完全没破绽！",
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
        opening: "同事以为我发呆，其实在练神功",
        holdIncoming: "慢提稳住！千万别憋红脸！",
        holdRelease: "呼气松开~ 放松比发力爽",
        enterLv2: "LV.02 快慢连招！暗中加速",
        enterLv3: "LV.03 终极耐力！别露馅！",
        finale: "最后超级慢提！憋住别笑！",
        levelLines: {
          1: ["表面淡定喝美式，暗中提肛", "大腿别借力，全靠内功！"],
          2: ["快提四连，比眨眼还隐蔽", "全办公室只有你知道在练🔥"],
          3: ["核心稳如老狗，气质拉满", "悄悄自律，惊艳所有人！"],
        },
      },
      outroBadge: "★ STEALTH CLEAR ★",
      outroTitle: "悄悄练完啦！",
      outroSubtitle: "核心盆底已唤醒 · {songTitle}",
      outroRankTitle: "隐蔽提肛宗师",
      outroPaidTag: "带薪暗中变强 +52s",
      outroStatLabels: ["跟练时长", "完成次数", "最高连击", "通关关卡"],
      outroCta: "评论区扣「同事没发现」",
      outroSubCta: "@工位搭子 表面敲代码暗中提肛  #提肛运动 #工位健身",
    },
    shorts: {
      badgeIconText: "KEGEL",
      hookBadge: "SECRET DESK KEGEL 🔥 ZERO COWORKERS KNOW",
      defaultTitle: "Stealth Kegel Power",
      introGuides: [
        { label: "Squeeze & Lift", color: ROSE_PINK },
        { label: "Keep Breathing", color: GOLD_YELLOW },
        { label: "Fully Relax", color: MINT_GREEN },
      ],
      countdownTips: ["Act like you're deep thinking", "Zero coworkers will ever know!", "GO! Stealth mode ON"],
      introBubble: "They think I'm zoning out",
      bossAlertBanner: "⚠️ BOSS WALKING BY! STAY CHILL!",
      bossClearedBanner: "✅ PERFECT DISGUISE! KEEP GOING!",
      bossAlertBubble: "Just reviewing Q4 strategy...",
      bossClearedBubble: "Smooth! Not a single clue!",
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
        opening: "They think I'm staring — nope, core day!",
        holdIncoming: "Slow hold! Don't turn red!",
        holdRelease: "Exhale! Relax feels SO good",
        enterLv2: "LV.02! Fast pulses + secret holds",
        enterLv3: "LV.03 Endurance! Poker face ON!",
        finale: "Final mega hold — don't laugh!",
        levelLines: {
          1: ["Sipping coffee, training in secret", "Relax thighs — pure ninja core!"],
          2: ["Four quick pulses — stealth level 99", "Only YOU know what's happening 😎"],
          3: ["Core rock-solid, face unbothered", "Secretly unstoppable!"],
        },
      },
      outroBadge: "★ STEALTH CLEAR ★",
      outroTitle: "DONE IN SECRET!",
      outroSubtitle: "Core Pelvic Flow · {songTitle}",
      outroRankTitle: "Stealth Core Ninja",
      outroPaidTag: "Paid Power-Up +50s",
      outroStatLabels: ["DURATION", "TOTAL REPS", "MAX COMBO", "CLEARED"],
      outroCta: 'Comment "NO ONE KNEW 💪"',
      outroSubCta: "Tag your work bestie  #KegelRhythm #Shorts",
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
      isBossAlert: false,
      strainShake: 0,
      typingIntensity: 0,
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

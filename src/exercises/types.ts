import { z } from "zod";

export const ExerciseIdSchema = z.enum(["ankle", "neck", "kegel"]);
export type ExerciseId = z.infer<typeof ExerciseIdSchema>;

export const PlatformTypeSchema = z.enum(["douyin", "shorts"]);
export type PlatformType = z.infer<typeof PlatformTypeSchema>;

export const CharacterModeSchema = z.enum(["2.5d-puppet", "3d-rigged"]);
export type CharacterMode = z.infer<typeof CharacterModeSchema>;

export const CharacterPostureSchema = z.enum(["seated", "standing", "squat"]);
export type CharacterPosture = z.infer<typeof CharacterPostureSchema>;

export const TrackIdSchema = z.enum([
  "left",
  "right",
  "both",
  "up",
  "down",
  "squeeze",
]);
export type TrackId = z.infer<typeof TrackIdSchema>;

export const NoteTypeSchema = z.enum(["tap", "hold"]);
export type NoteType = z.infer<typeof NoteTypeSchema>;

export const FeedbackLabelSchema = z.enum(["PERFECT!", "GREAT!", "NICE!"]);
export type FeedbackLabel = z.infer<typeof FeedbackLabelSchema>;

export const LevelNumberSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type LevelNumber = z.infer<typeof LevelNumberSchema>;

export const RhythmNoteSchema = z.object({
  id: z.number(),
  beat: z.number(),
  timeSec: z.number(),
  track: TrackIdSchema,
  type: NoteTypeSchema,
  durationSec: z.number(),
  level: LevelNumberSchema,
  feedbackText: FeedbackLabelSchema,
  reps: z.number(),
  cumulativeReps: z.number(),
});
export type RhythmNote = z.infer<typeof RhythmNoteSchema>;

export const ChartFileSchema = z.object({
  version: z.literal(2),
  exercise: ExerciseIdSchema,
  slug: z.string(),
  bpm: z.number().min(60).max(220),
  audioStartSec: z.number().min(0),
  gameplaySec: z.number().min(10).max(180),
  totalReps: z.number().int().min(1),
  levelBoundaries: z.tuple([z.number(), z.number()]),
  bgmSrc: z.string(),
  sfxSrc: z.string(),
  notes: z.array(RhythmNoteSchema).min(1),
});
export type ChartFile = z.infer<typeof ChartFileSchema>;

export type CharacterExpression =
  | "tired"
  | "focused"
  | "effort"
  | "happy"
  | "relieved"
  | "shocked"
  | "frustrated";

export type BossAlertPhase = "none" | "alert" | "cleared";

export type BossAlertState = {
  phase: BossAlertPhase;
  progress: number; // 0 -> 1 within current phase
};

export type KegelPhase = "idle" | "squeeze" | "hold" | "relax";

export type ActionKey =
  | "left"
  | "right"
  | "both"
  | "up"
  | "down"
  | "squeeze"
  | "hold"
  | "relax"
  | "ready";

export type ActiveJudgment = {
  id: number;
  track: TrackId;
  label: FeedbackLabel;
  progress: number; // 0 -> 1
  color: string;
};

export type LevelDef = {
  level: LevelNumber;
  badge: string;
  title: string;
  startSec: number;
  endSec: number;
  accent: string;
};

/** 驱动 2.5D 分层偶人与 3D 骨骼蒙皮角色的统一姿态向量 */
export type CharacterPose = {
  // 脚尖运动
  leftFootLift: number; // 0~1
  rightFootLift: number; // 0~1
  leftAnkleRad: number;
  rightAnkleRad: number;

  // 颈部运动（弧度）
  neckRollRad: number; // +左倾 / -右倾
  neckPitchRad: number; // +仰头 / -低头
  neckYawRad: number;
  headBob: number; // 0~1 BPM 呼吸点头

  // 提肛 / 盆底核心
  kegelTension: number; // 0~1
  kegelPhase: KegelPhase;
  kegelHoldProgress: number; // 0~1 保持进度条
  spineLift: number; // 0~1 挺直幅度

  // 通用表情与反馈脉冲
  expression: CharacterExpression;
  blinkWeight: number; // 0~1 确定性自动眨眼权重
  effortIntensity: number; // 0~1 长按/保持发力强度
  headGrooveRad: number; // 随重拍轻度摇摆角（颈部拉伸模式为 0）
  isBossAlert: boolean; // 老板路过警报状态
  strainShake: number; // 0~1 长按憋力微颤
  typingIntensity: number; // 0~1 假装敲键盘律动
  beatPulse: number; // 0~1
  outroProgress: number; // 0~1
  activeZone: "feet" | "neck" | "core" | "none";

  // 分通道命中光效脉冲 0~1
  leftHitPulse: number;
  rightHitPulse: number;
  upHitPulse: number;
  downHitPulse: number;
  centerHitPulse: number;
};

export type DanmakuRules = {
  opening: string;
  holdIncoming: string;
  holdRelease: string;
  enterLv2: string;
  enterLv3: string;
  finale: string;
  levelLines: Record<LevelNumber, readonly string[]>;
};

export type ExerciseLocalizedCopy = {
  badgeIconText: string;
  hookBadge: string;
  defaultTitle: string;
  introGuides: readonly [
    { label: string; color: string },
    { label: string; color: string },
    { label: string; color: string },
  ];
  countdownTips: readonly [string, string, string];
  introBubble: string;
  bossAlertBanner: string;
  bossClearedBanner: string;
  bossAlertBubble: string;
  bossClearedBubble: string;
  timeLeftLabel: string;
  repsLabel: string;
  repUnit: string;
  comboLabel: string;
  holdLabel: string;
  trackLabels: Partial<Record<TrackId, string>>;
  levels: Record<LevelNumber, { badge: string; title: string }>;
  actions: Record<ActionKey, string>;
  danmakuRules: DanmakuRules;
  outroBadge: string;
  outroTitle: string;
  outroSubtitle: string;
  outroRankTitle: string;
  outroPaidTag: string;
  outroStatLabels: readonly [string, string, string, string];
  outroCta: string;
  outroSubCta: string;
};

export type WorkoutFrameState = {
  gameplayTimeSec: number;
  completedReps: number;
  comboCount: number;
  lastRepPulse: number;
  remainingSec: number;
  currentLevel: LevelDef;
  actionKey: ActionKey;
  actionTrack: TrackId | "idle";
  promptText: string;
  danmaku: string;
  thoughtBubble: string | null;
  bossAlert: BossAlertState;
  activeJudgments: ActiveJudgment[];
  beatPulse: number;
  headBob: number;
  trackHolding: Record<TrackId, boolean>;
  trackHitPulse: Record<TrackId, number>;
  activeNote: RhythmNote | null;
  latestStartedNote: RhythmNote | null;
  pose: CharacterPose;
};

export type PoseEvalContext = {
  notes: RhythmNote[];
  gameplayFrame: number;
  gameplayTimeSec: number;
  fps: number;
  bpm: number;
  beatPulse: number;
  headBob: number;
  currentLevel: LevelNumber;
  trackHolding: Record<TrackId, boolean>;
  trackHitPulse: Record<TrackId, number>;
  activeNote: RhythmNote | null;
  latestStartedNote: RhythmNote | null;
};

export type HudLayoutType = "dual-lane" | "neck-compass" | "kegel-pulse";

export type ExercisePlugin = {
  id: ExerciseId;
  nameZh: string;
  nameEn: string;
  hudLayout: HudLayoutType;
  approachSec: number;
  defaultPrimaryColor: string;
  defaultSecondaryColor: string;
  defaultBpm: number;
  defaultGameplaySec: number;
  defaultLevelBoundaries: readonly [number, number];
  copy: Record<PlatformType, ExerciseLocalizedCopy>;
  buildDemoBeatmap: (bpm: number) => RhythmNote[];
  resolveAction: (ctx: PoseEvalContext) => {
    actionKey: ActionKey;
    actionTrack: TrackId | "idle";
  };
  resolvePrompt: (
    ctx: PoseEvalContext,
    actionKey: ActionKey,
    platform: PlatformType,
    nextNote: RhythmNote | null,
  ) => string;
  evaluatePose: (ctx: PoseEvalContext) => CharacterPose;
  getTrackColor: (track: TrackId, primary: string, secondary: string) => string;
};

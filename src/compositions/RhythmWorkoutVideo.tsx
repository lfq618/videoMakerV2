import React, { useMemo } from "react";
import { Audio } from "@remotion/media";
import { useWindowedAudioData, visualizeAudio } from "@remotion/media-utils";
import { zColor } from "@remotion/zod-types";
import {
  AbsoluteFill,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { z } from "zod";
import { IntroCountdown } from "../components/IntroCountdown";
import { OutroSummary } from "../components/OutroSummary";
import { SafeAreaOverlay } from "../components/SafeAreaOverlay";
import { BossAlertBanner } from "../components/hud/BossAlertBanner";
import { HudOverlay } from "../components/hud/HudOverlay";
import { OfficeGirl25DStage } from "../components/stage/OfficeGirl25DStage";
import { OfficeGirl3DStage } from "../components/stage/OfficeGirl3DStage";
import {
  PLATFORM_TIMING,
  STAGE_HEIGHT,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  formatTimeMMSS,
} from "../data/presets";
import { applyIntroAndOutroPose, evaluateWorkoutFrame } from "../engine/evaluator";
import { getExercisePlugin } from "../exercises/registry";
import {
  CharacterModeSchema,
  CharacterPostureSchema,
  ExerciseId,
  ExerciseIdSchema,
  PlatformType,
  PlatformTypeSchema,
  RhythmNoteSchema,
} from "../exercises/types";

export const RhythmWorkoutSchema = z.object({
  exercise: ExerciseIdSchema,
  platform: PlatformTypeSchema,
  characterMode: CharacterModeSchema,
  primaryColor: zColor(),
  secondaryColor: zColor(),
  hookBadge: z.string(),
  songTitle: z.string(),
  outroCta: z.string(),
  outroSubCta: z.string(),
  bpm: z.number().min(60).max(220),
  chartPath: z.string(),
  bgmSrc: z.string(),
  sfxSrc: z.string(),
  bgmVolume: z.number().min(0).max(1),
  sfxVolume: z.number().min(0).max(1),
  beatOffsetMs: z.number().min(-300).max(300),
  gameplaySec: z.number().min(10).max(180),
  audioStartSec: z.number().min(0),
  levelBoundaries: z.tuple([z.number(), z.number()]),
  customNotes: z.array(RhythmNoteSchema).optional(),
  glbModelSrc: z.string(),
  glbPoseMode: z.enum(["seated-baked", "auto-sit-from-standing"]),
  posture: CharacterPostureSchema,
  squatDepth: z.number().min(0).max(1),
  glbScale: z.number().min(0.1).max(5),
  glbOffsetY: z.number().min(-2).max(2),
  glbRotationYDeg: z.number().min(-180).max(180),
  ankleAxis: z.enum(["x", "-x", "z", "-z"]),
  swapLeftRightFeet: z.boolean(),
  show3DDesk: z.boolean(),
  debugRig: z.boolean(),
  showSafeArea: z.boolean(),
  enableAudioVis: z.boolean(),
});

export type RhythmWorkoutProps = z.infer<typeof RhythmWorkoutSchema>;

export function makeDefaultWorkoutProps(
  exercise: ExerciseId,
  platform: PlatformType,
): RhythmWorkoutProps {
  const plugin = getExercisePlugin(exercise);
  const copy = plugin.copy[platform];
  return {
    exercise,
    platform,
    characterMode: "3d-rigged",
    primaryColor: plugin.defaultPrimaryColor,
    secondaryColor: plugin.defaultSecondaryColor,
    hookBadge: copy.hookBadge,
    songTitle: copy.defaultTitle,
    outroCta: copy.outroCta,
    outroSubCta: copy.outroSubCta,
    bpm: plugin.defaultBpm,
    chartPath: "",
    bgmSrc: "bgm.mp3",
    sfxSrc: `sfx/gameplay-${exercise}.wav`,
    bgmVolume: 0.76,
    sfxVolume: 0.58,
    beatOffsetMs: 0,
    gameplaySec: platform === "shorts" ? 50.7 : plugin.defaultGameplaySec,
    audioStartSec: 3.0,
    levelBoundaries: [plugin.defaultLevelBoundaries[0], plugin.defaultLevelBoundaries[1]],
    glbModelSrc: "models/office-girl-hunyuan-rigged.fbx",
    glbPoseMode: "auto-sit-from-standing",
    posture: "seated",
    squatDepth: 0,
    glbScale: 1,
    glbOffsetY: 0,
    glbRotationYDeg: 0,
    ankleAxis: "-x",
    swapLeftRightFeet: true,
    show3DDesk: exercise !== "kegel",
    debugRig: false,
    showSafeArea: false,
    enableAudioVis: false, // 默认关闭以保障无头批量渲染速度；可在 Studio 一键开启
  };
}

/** 独立子组件读取音频低频能量（仅在 enableAudioVis 且有 BGM 时挂载） */
const AudioBassReactiveLayer: React.FC<{
  bgmSrc: string;
  frame: number;
  fps: number;
  color: string;
}> = ({ bgmSrc, frame, fps, color }) => {
  const { audioData, dataOffsetInSeconds } = useWindowedAudioData({
    src: staticFile(bgmSrc),
    frame,
    fps,
    windowInSeconds: 15,
  });

  if (!audioData) return null;

  const freqs = visualizeAudio({
    fps,
    frame,
    audioData,
    numberOfSamples: 64,
    optimizeFor: "speed",
    dataOffsetInSeconds,
  });
  const low = freqs.slice(0, 12);
  const bass = low.reduce((sum, v) => sum + v, 0) / Math.max(1, low.length);

  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: 260,
        width: 960,
        height: 460,
        transform: `translateX(-50%) scale(${1 + bass * 0.16})`,
        borderRadius: "50%",
        background: `radial-gradient(ellipse, ${color}28 0%, transparent 70%)`,
        opacity: Math.min(0.85, bass * 1.4),
        pointerEvents: "none",
        zIndex: 0,
      }}
    />
  );
};

export const RhythmWorkoutVideo: React.FC<RhythmWorkoutProps> = ({
  exercise,
  platform,
  characterMode,
  primaryColor,
  secondaryColor,
  hookBadge,
  songTitle,
  outroCta,
  outroSubCta,
  bpm,
  bgmSrc,
  sfxSrc,
  bgmVolume,
  sfxVolume,
  beatOffsetMs,
  gameplaySec,
  audioStartSec,
  levelBoundaries,
  customNotes,
  glbModelSrc,
  glbPoseMode,
  posture,
  squatDepth,
  glbScale,
  glbOffsetY,
  glbRotationYDeg,
  ankleAxis,
  swapLeftRightFeet,
  show3DDesk,
  debugRig,
  showSafeArea,
  enableAudioVis,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const plugin = getExercisePlugin(exercise);
  const copy = plugin.copy[platform];
  const timing = PLATFORM_TIMING[platform];
  const { introFrames, outroFrames } = timing;
  const gameplayFrames = Math.max(60, Math.round(gameplaySec * fps));
  const gameplayDurationSec = gameplayFrames / fps;
  const premountFrames = Math.round(fps * 0.5);

  const notes = useMemo(() => {
    const base =
      customNotes && customNotes.length > 0
        ? customNotes
        : plugin.buildDemoBeatmap(bpm);
    const offsetSec = beatOffsetMs / 1000;
    if (Math.abs(offsetSec) < 0.0005) return base;
    return base.map((n) => ({
      ...n,
      timeSec: Math.max(0.02, n.timeSec + offsetSec),
    }));
  }, [customNotes, plugin, bpm, beatOffsetMs]);

  const totalReps = notes[notes.length - 1]?.cumulativeReps ?? 1;
  const durationText = formatTimeMMSS(Math.round(gameplayDurationSec));

  const isIntro = frame < introFrames;
  const isOutro = frame >= introFrames + gameplayFrames;
  const gameplayFrame = Math.max(0, Math.min(gameplayFrames, frame - introFrames));

  const workoutState = evaluateWorkoutFrame(
    plugin,
    copy,
    notes,
    gameplayFrame,
    fps,
    bpm,
    gameplayDurationSec,
    levelBoundaries,
    primaryColor,
    secondaryColor,
    platform,
  );

  const pose = applyIntroAndOutroPose(
    workoutState.pose,
    plugin,
    frame,
    introFrames,
    gameplayFrames,
    fps,
  );

  const bgmOffsetSec = audioStartSec - introFrames / fps;
  const sfxStartFrame = Math.max(0, introFrames + Math.round((beatOffsetMs / 1000) * fps));
  const showMusicNotes = isOutro || (!isIntro && workoutState.currentLevel.level === 3);
  const cameraFloatY = Math.sin((frame / fps) * Math.PI * 0.55) * 0.035;
  const activeThoughtBubble = isIntro ? copy.introBubble : isOutro ? null : workoutState.thoughtBubble;
  const bubbleVariant = isIntro
    ? "intro"
    : workoutState.bossAlert.phase === "alert"
      ? "alert"
      : workoutState.bossAlert.phase === "cleared"
        ? "cleared"
        : "normal";
  const outroTimeSec = Math.max(0, (frame - (introFrames + gameplayFrames)) / fps);

  return (
    <AbsoluteFill
      style={{
        width: VIDEO_WIDTH,
        height: VIDEO_HEIGHT,
        background:
          "linear-gradient(180deg, #0C1126 0%, #121733 22%, #151D3C 44%, #1E2348 66%, #252A52 74%, #38365E 83%, #433E64 89%, #4B3A54 95%, #3F334B 100%)",
        overflow: "hidden",
      }}
    >
      {/* 左侧冷青-宝蓝流光漫射（closest-side 彻底消除圆形裁切边缘） */}
      <div
        style={{
          position: "absolute",
          left: -240,
          top: 240,
          width: 960,
          height: 1120,
          background:
            "radial-gradient(ellipse closest-side, rgba(0, 210, 215, 0.22) 0%, rgba(30, 95, 185, 0.14) 52%, transparent 100%)",
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />
      {/* 右侧暖橙-紫罗兰-梅红流光漫射 */}
      <div
        style={{
          position: "absolute",
          right: -240,
          top: 240,
          width: 960,
          height: 1120,
          background:
            "radial-gradient(ellipse closest-side, rgba(255, 122, 47, 0.20) 0%, rgba(140, 58, 135, 0.18) 52%, transparent 100%)",
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />
      {/* 顶部微弱主题双色背光 */}
      <div
        style={{
          position: "absolute",
          top: -40,
          left: -260,
          width: 820,
          height: 760,
          background: `radial-gradient(circle closest-side, ${primaryColor}16 0%, transparent 100%)`,
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: -40,
          right: -260,
          width: 820,
          height: 760,
          background: `radial-gradient(circle closest-side, ${secondaryColor}16 0%, transparent 100%)`,
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />
      {/* 影棚地平线过渡柔光带（平滑连接深靛背墙与绸缎感地面） */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 1585,
          height: 160,
          background:
            "linear-gradient(180deg, transparent 0%, rgba(112, 108, 162, 0.16) 44%, rgba(96, 76, 122, 0.12) 72%, transparent 100%)",
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />
      {/* 左下方冷蓝青地平线晕染 */}
      <div
        style={{
          position: "absolute",
          left: -180,
          bottom: -100,
          width: 920,
          height: 620,
          background:
            "radial-gradient(ellipse closest-side, rgba(56, 138, 196, 0.24) 0%, rgba(42, 86, 148, 0.12) 52%, transparent 100%)",
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />
      {/* 右下方及正中底部暖玫紫梅红地面晕染 */}
      <div
        style={{
          position: "absolute",
          right: -140,
          bottom: -120,
          width: 1120,
          height: 640,
          background:
            "radial-gradient(ellipse closest-side, rgba(148, 72, 118, 0.28) 0%, rgba(92, 54, 108, 0.18) 52%, transparent 100%)",
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />

      {enableAudioVis && bgmSrc.trim().length > 0 ? (
        <AudioBassReactiveLayer bgmSrc={bgmSrc} frame={frame} fps={fps} color={primaryColor} />
      ) : null}

      {/* 双轨分离音频：BGM + 专属 SFX */}
      {bgmSrc.trim().length > 0 ? (
        bgmOffsetSec >= 0 ? (
          <Audio
            src={staticFile(bgmSrc)}
            volume={bgmVolume}
            trimBefore={Math.round(bgmOffsetSec * fps) > 0 ? Math.round(bgmOffsetSec * fps) : undefined}
          />
        ) : (
          <Sequence from={Math.round(-bgmOffsetSec * fps)} premountFor={premountFrames} name="BGMDelay">
            <Audio src={staticFile(bgmSrc)} volume={bgmVolume} />
          </Sequence>
        )
      ) : null}

      {sfxSrc.trim().length > 0 && sfxVolume > 0 ? (
        <Sequence from={sfxStartFrame} premountFor={premountFrames} name="SFXTrack">
          <Audio src={staticFile(sfxSrc)} volume={sfxVolume} />
        </Sequence>
      ) : null}

      {sfxVolume > 0 ? (
        <Sequence from={0} durationInFrames={introFrames} premountFor={premountFrames} name="IntroSFX">
          <Audio src={staticFile(`sfx/countdown-${platform}.wav`)} volume={sfxVolume * 0.9} />
        </Sequence>
      ) : null}

      {sfxVolume > 0 ? (
        <Sequence
          from={introFrames + gameplayFrames}
          durationInFrames={Math.min(outroFrames, Math.round(2.8 * fps))}
          premountFor={premountFrames}
          name="OutroSFX"
        >
          <Audio src={staticFile("sfx/outro-cheer.wav")} volume={sfxVolume * 0.92} />
        </Sequence>
      ) : null}

      {/* 双引擎角色舞台 */}
      {characterMode === "3d-rigged" ? (
        <OfficeGirl3DStage
          width={VIDEO_WIDTH}
          height={STAGE_HEIGHT}
          exercise={exercise}
          pose={pose}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          modelSrc={glbModelSrc}
          poseMode={glbPoseMode}
          posture={posture}
          squatDepth={squatDepth}
          glbScale={glbScale}
          glbOffsetY={glbOffsetY}
          glbRotationYDeg={glbRotationYDeg}
          ankleAxis={ankleAxis}
          swapLeftRightFeet={swapLeftRightFeet}
          show3DDesk={show3DDesk}
          debugRig={debugRig}
          cameraFloatY={cameraFloatY}
          actionText={copy.actions[workoutState.actionKey]}
          promptText={workoutState.promptText}
          actionTrack={workoutState.actionTrack}
          isIntro={isIntro}
          isOutro={isOutro}
          showMusicNotes={showMusicNotes}
          particleTimeSec={frame / fps}
          thoughtBubble={activeThoughtBubble}
          bubbleVariant={bubbleVariant}
          currentLevel={workoutState.currentLevel.level}
          outroTimeSec={outroTimeSec}
        />
      ) : (
        <OfficeGirl25DStage
          exercise={exercise}
          pose={pose}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          actionText={copy.actions[workoutState.actionKey]}
          promptText={workoutState.promptText}
          actionTrack={workoutState.actionTrack}
          isIntro={isIntro}
          isOutro={isOutro}
          showMusicNotes={showMusicNotes}
          particleTimeSec={frame / fps}
          thoughtBubble={activeThoughtBubble}
          bubbleVariant={bubbleVariant}
        />
      )}

      {/* HUD 位于角色层下方（zIndex: 2），使发梢自然微叠右卡底边内角；开场与结算位于顶层（zIndex: 6） */}
      <div style={{ position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none" }}>
        <Sequence
          from={introFrames}
          durationInFrames={gameplayFrames}
          premountFor={premountFrames}
          name="GameplayHUD"
        >
          <HudOverlay
            plugin={plugin}
            copy={copy}
            notes={notes}
            state={workoutState}
            totalReps={totalReps}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
          />
        </Sequence>
      </div>

      <div style={{ position: "absolute", inset: 0, zIndex: 6, pointerEvents: "none" }}>
        {!isIntro && !isOutro ? (
          <BossAlertBanner
            bossAlert={workoutState.bossAlert}
            alertText={copy.bossAlertBanner}
            clearedText={copy.bossClearedBanner}
            frame={frame}
            fps={fps}
          />
        ) : null}

        <Sequence from={0} durationInFrames={introFrames} premountFor={premountFrames} name="IntroCountdown">
          <IntroCountdown
            exercise={exercise}
            platform={platform}
            copy={copy}
            hookBadge={hookBadge}
            songTitle={songTitle}
            introFrames={introFrames}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
            totalReps={totalReps}
            bpm={bpm}
            durationText={durationText}
          />
        </Sequence>

        <Sequence
          from={introFrames + gameplayFrames}
          durationInFrames={outroFrames}
          premountFor={premountFrames}
          name="OutroSummary"
        >
          <OutroSummary
            platform={platform}
            copy={copy}
            songTitle={songTitle}
            rankTitle={copy.outroRankTitle}
            paidTag={copy.outroPaidTag.replace(/\+\d+s/, `+${Math.round(gameplayDurationSec)}s`)}
            outroCta={outroCta}
            outroSubCta={outroSubCta}
            totalReps={totalReps}
            durationText={durationText}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
          />
        </Sequence>
      </div>

      {showSafeArea ? <SafeAreaOverlay /> : null}
    </AbsoluteFill>
  );
};

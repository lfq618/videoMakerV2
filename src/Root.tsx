import React from "react";
import {
  CalculateMetadataFunction,
  Composition,
  Folder,
  Still,
  staticFile,
} from "remotion";
import {
  RhythmWorkoutProps,
  RhythmWorkoutSchema,
  RhythmWorkoutVideo,
  makeDefaultWorkoutProps,
} from "./compositions/RhythmWorkoutVideo";
import {
  WorkoutCoverSchema,
  WorkoutCoverStill,
} from "./compositions/WorkoutCoverStill";
import {
  PLATFORM_TIMING,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from "./data/presets";
import { getExercisePlugin } from "./exercises/registry";
import { ChartFileSchema } from "./exercises/types";

const calcDuration = (props: RhythmWorkoutProps) => {
  const timing = PLATFORM_TIMING[props.platform];
  const gameplayFrames = Math.max(60, Math.round(props.gameplaySec * VIDEO_FPS));
  return timing.introFrames + gameplayFrames + timing.outroFrames;
};

const calculateWorkoutMetadata: CalculateMetadataFunction<
  RhythmWorkoutProps
> = async ({ props, abortSignal }) => {
  const timing = PLATFORM_TIMING[props.platform];

  if (props.chartPath.trim().length > 0) {
    const res = await fetch(staticFile(props.chartPath), { signal: abortSignal });
    if (!res.ok) {
      throw new Error(`Failed to load chart JSON: ${props.chartPath} (HTTP ${res.status})`);
    }
    const chart = ChartFileSchema.parse(await res.json());
    const gameplayFrames = Math.max(60, Math.round(chart.gameplaySec * VIDEO_FPS));
    return {
      durationInFrames: timing.introFrames + gameplayFrames + timing.outroFrames,
      defaultOutName: `${chart.exercise}-${chart.slug}-${props.platform}.mp4`,
      props: {
        ...props,
        exercise: chart.exercise,
        bpm: chart.bpm,
        gameplaySec: chart.gameplaySec,
        audioStartSec: chart.audioStartSec,
        levelBoundaries: chart.levelBoundaries,
        customNotes: chart.notes,
        bgmSrc: props.bgmSrc.trim().length > 0 ? props.bgmSrc : chart.bgmSrc,
        sfxSrc: props.sfxSrc.trim().length > 0 ? props.sfxSrc : chart.sfxSrc,
      },
    };
  }

  return {
    durationInFrames: calcDuration(props),
    defaultOutName: `${props.exercise}-${props.platform}.mp4`,
  };
};

const ankleDouyin = makeDefaultWorkoutProps("ankle", "douyin");
const ankleShorts = makeDefaultWorkoutProps("ankle", "shorts");
const neckDouyin = makeDefaultWorkoutProps("neck", "douyin");
const neckShorts = makeDefaultWorkoutProps("neck", "shorts");
const kegelDouyin = makeDefaultWorkoutProps("kegel", "douyin");
const kegelShorts = makeDefaultWorkoutProps("kegel", "shorts");

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Folder name="Ankle">
        <Composition
          id="AnkleDouyin"
          component={RhythmWorkoutVideo}
          durationInFrames={calcDuration(ankleDouyin)}
          fps={VIDEO_FPS}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={RhythmWorkoutSchema}
          defaultProps={ankleDouyin}
          calculateMetadata={calculateWorkoutMetadata}
        />
        <Composition
          id="AnkleShorts"
          component={RhythmWorkoutVideo}
          durationInFrames={calcDuration(ankleShorts)}
          fps={VIDEO_FPS}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={RhythmWorkoutSchema}
          defaultProps={ankleShorts}
          calculateMetadata={calculateWorkoutMetadata}
        />
      </Folder>

      <Folder name="Neck">
        <Composition
          id="NeckDouyin"
          component={RhythmWorkoutVideo}
          durationInFrames={calcDuration(neckDouyin)}
          fps={VIDEO_FPS}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={RhythmWorkoutSchema}
          defaultProps={neckDouyin}
          calculateMetadata={calculateWorkoutMetadata}
        />
        <Composition
          id="NeckShorts"
          component={RhythmWorkoutVideo}
          durationInFrames={calcDuration(neckShorts)}
          fps={VIDEO_FPS}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={RhythmWorkoutSchema}
          defaultProps={neckShorts}
          calculateMetadata={calculateWorkoutMetadata}
        />
      </Folder>

      <Folder name="Kegel">
        <Composition
          id="KegelDouyin"
          component={RhythmWorkoutVideo}
          durationInFrames={calcDuration(kegelDouyin)}
          fps={VIDEO_FPS}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={RhythmWorkoutSchema}
          defaultProps={kegelDouyin}
          calculateMetadata={calculateWorkoutMetadata}
        />
        <Composition
          id="KegelShorts"
          component={RhythmWorkoutVideo}
          durationInFrames={calcDuration(kegelShorts)}
          fps={VIDEO_FPS}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={RhythmWorkoutSchema}
          defaultProps={kegelShorts}
          calculateMetadata={calculateWorkoutMetadata}
        />
      </Folder>

      <Folder name="Covers">
        <Still
          id="CoverAnkle"
          component={WorkoutCoverStill}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={WorkoutCoverSchema}
          defaultProps={{
            exercise: "ankle",
            badgeText: "久坐水肿救星 · 52秒",
            titleLine1: "用脚尖弹",
            titleLine2: "《卡农》",
            subtitle: "工位偷偷瘦小腿 · 音游跟练",
            primaryColor: getExercisePlugin("ankle").defaultPrimaryColor,
            secondaryColor: getExercisePlugin("ankle").defaultSecondaryColor,
          }}
        />
        <Still
          id="CoverNeck"
          component={WorkoutCoverStill}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={WorkoutCoverSchema}
          defaultProps={{
            exercise: "neck",
            badgeText: "低头族救星 · 慢节奏",
            titleLine1: "52秒松开",
            titleLine2: "僵硬颈椎",
            subtitle: "四向舒缓拉伸 · 告别富贵包",
            primaryColor: getExercisePlugin("neck").defaultPrimaryColor,
            secondaryColor: getExercisePlugin("neck").defaultSecondaryColor,
          }}
        />
        <Still
          id="CoverKegel"
          component={WorkoutCoverStill}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          schema={WorkoutCoverSchema}
          defaultProps={{
            exercise: "kegel",
            badgeText: "工位隐蔽打卡 · 52秒",
            titleLine1: "悄悄提肛",
            titleLine2: "盆底觉醒",
            subtitle: "快慢呼吸节律 · 没人看得出来",
            primaryColor: getExercisePlugin("kegel").defaultPrimaryColor,
            secondaryColor: getExercisePlugin("kegel").defaultSecondaryColor,
          }}
        />
      </Folder>
    </>
  );
};

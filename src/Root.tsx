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
> = async ({ props, defaultProps, abortSignal }) => {
  const timing = PLATFORM_TIMING[props.platform];

  if (props.chartPath.trim().length > 0) {
    const res = await fetch(staticFile(props.chartPath), { signal: abortSignal });
    if (!res.ok) {
      throw new Error(`Failed to load chart JSON: ${props.chartPath} (HTTP ${res.status})`);
    }
    const chart = ChartFileSchema.parse(await res.json());
    const gameplayFrames = Math.max(60, Math.round(chart.gameplaySec * VIDEO_FPS));
    const hasCustomBgm =
      props.bgmSrc.trim().length > 0 && props.bgmSrc !== defaultProps.bgmSrc;
    const hasCustomSfx =
      props.sfxSrc.trim().length > 0 && props.sfxSrc !== defaultProps.sfxSrc;
    const hasCustomDesk = props.show3DDesk !== defaultProps.show3DDesk;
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
        bgmSrc: hasCustomBgm ? props.bgmSrc : chart.bgmSrc,
        sfxSrc: hasCustomSfx ? props.sfxSrc : chart.sfxSrc,
        show3DDesk: hasCustomDesk ? props.show3DDesk : chart.exercise !== "kegel",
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
            badgeText: "带薪摸鱼练小腿 · 52秒",
            titleLine1: "桌下踩电音",
            titleLine2: "《卡农》",
            subtitle: "老板路过看不出 · 缝纫机大师",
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
            badgeText: "摸鱼护颈 · 专治PPT颈椎",
            titleLine1: "带薪拯救",
            titleLine2: "僵硬脖子",
            subtitle: "咔吧一声复活 · 铁血颈椎战士",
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
            badgeText: "工位带薪提肛 · 零破绽",
            titleLine1: "表面敲代码",
            titleLine2: "暗中练神功",
            subtitle: "同事以为我在发呆 · 提肛宗师",
            primaryColor: getExercisePlugin("kegel").defaultPrimaryColor,
            secondaryColor: getExercisePlugin("kegel").defaultSecondaryColor,
          }}
        />
      </Folder>
    </>
  );
};

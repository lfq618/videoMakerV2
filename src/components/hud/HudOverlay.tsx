import React from "react";
import { HUD_FONT_FAMILY } from "../../data/presets";
import {
  ExerciseLocalizedCopy,
  ExercisePlugin,
  RhythmNote,
  WorkoutFrameState,
} from "../../exercises/types";
import { DualLaneTrack } from "./DualLaneTrack";
import { KegelPulseTrack } from "./KegelPulseTrack";
import { NeckCompassTrack } from "./NeckCompassTrack";
import { TopStatusBar } from "./TopStatusBar";

export type HudOverlayProps = {
  plugin: ExercisePlugin;
  copy: ExerciseLocalizedCopy;
  notes: RhythmNote[];
  state: WorkoutFrameState;
  totalReps: number;
  primaryColor: string;
  secondaryColor: string;
  audioBass?: number;
};

/**
 * 自适应赛博霓虹 HUD 总容器（严格参照 assets/打工人.webp 比例与层级）
 * - 顶部状态栏: y = 250..358
 * - 轨道卡片区: y = 384..1104（无底部多余弹幕胶囊）
 */
export const HudOverlay: React.FC<HudOverlayProps> = ({
  plugin,
  copy,
  notes,
  state,
  totalReps,
  primaryColor,
  secondaryColor,
  audioBass = 0,
}) => {
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: 1080,
        height: 1160,
        paddingTop: 250,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 26,
        boxSizing: "border-box",
        pointerEvents: "none",
        fontFamily: HUD_FONT_FAMILY,
        overflow: "visible",
      }}
    >
      {/* 1) 顶部圆角矩形玻璃状态栏 */}
      <TopStatusBar
        currentLevel={state.currentLevel}
        remainingSec={state.remainingSec}
        completedReps={state.completedReps}
        totalReps={totalReps}
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        beatPulse={state.beatPulse}
        audioBass={audioBass}
      />

      {/* 2) 按运动自动装配对应轨道 */}
      {plugin.hudLayout === "dual-lane" ? (
        <DualLaneTrack
          notes={notes}
          state={state}
          copy={copy}
          approachSec={plugin.approachSec}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
        />
      ) : plugin.hudLayout === "neck-compass" ? (
        <NeckCompassTrack
          notes={notes}
          state={state}
          copy={copy}
          approachSec={plugin.approachSec}
        />
      ) : (
        <KegelPulseTrack
          notes={notes}
          state={state}
          copy={copy}
          approachSec={plugin.approachSec}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
        />
      )}
    </div>
  );
};

import React from "react";
import { interpolate } from "remotion";
import {
  HUD_FONT_FAMILY,
  LEFT_CYAN,
  RIGHT_ORANGE,
  SKY_BLUE,
  SOFT_VIOLET,
} from "../../data/presets";
import { getNoteTrackProgress } from "../../engine/evaluator";
import { ExerciseLocalizedCopy, RhythmNote, WorkoutFrameState } from "../../exercises/types";

export type NeckCompassTrackProps = {
  notes: RhythmNote[];
  state: WorkoutFrameState;
  copy: ExerciseLocalizedCopy;
  approachSec: number;
};

const TRACK_WRAP_WIDTH = 920;
const TRACK_HEIGHT = 710;
const JUDGMENT_LINE_Y = 546;
const LABEL_DIVIDER_Y = 602;

const LANES = [
  { id: "left" as const, arrow: "←", color: LEFT_CYAN },
  { id: "up" as const, arrow: "↑", color: SKY_BLUE },
  { id: "down" as const, arrow: "↓", color: SOFT_VIOLET },
  { id: "right" as const, arrow: "→", color: RIGHT_ORANGE },
];

export const NeckCompassTrack: React.FC<NeckCompassTrackProps> = ({
  notes,
  state,
  copy,
  approachSec,
}) => {
  const { gameplayTimeSec, trackHitPulse, trackHolding, comboCount, lastRepPulse, activeJudgments } = state;

  return (
    <div
      style={{
        position: "relative",
        width: TRACK_WRAP_WIDTH,
        height: TRACK_HEIGHT,
        borderRadius: 28,
        background: "linear-gradient(180deg, rgba(16, 24, 54, 0.72) 0%, rgba(10, 16, 38, 0.90) 100%)",
        border: "2px solid rgba(56, 189, 248, 0.55)",
        boxShadow: "0 0 28px rgba(56, 189, 248, 0.22), inset 0 0 36px rgba(15, 23, 42, 0.65)",
        overflow: "hidden",
        display: "flex",
        boxSizing: "border-box",
        fontFamily: HUD_FONT_FAMILY,
      }}
    >
      {/* 右上角浮动 STREAK/COMBO 徽章 */}
      {comboCount > 0 ? (
        <div
          style={{
            position: "absolute",
            right: 18,
            top: 14,
            padding: "4px 14px",
            borderRadius: 999,
            background: "rgba(253, 224, 71, 0.14)",
            border: "1.5px solid rgba(253, 224, 71, 0.65)",
            color: "#FDE047",
            fontSize: 20,
            fontWeight: 900,
            fontStyle: "italic",
            transform: `scale(${1 + lastRepPulse * 0.2})`,
            zIndex: 14,
          }}
        >
          {copy.comboLabel} x{comboCount}
        </div>
      ) : null}

      {/* 统一发光判定地平线 */}
      <div
        style={{
          position: "absolute",
          left: 16,
          right: 16,
          top: JUDGMENT_LINE_Y - 2,
          height: 4,
          borderRadius: 99,
          background:
            "linear-gradient(90deg, #00E5C3 0%, #38BDF8 35%, #FFFFFF 50%, #A78BFA 65%, #FF7A2F 100%)",
          boxShadow: "0 0 14px rgba(56, 189, 248, 0.85)",
          zIndex: 5,
        }}
      />

      {LANES.map((lane, laneIdx) => {
        const pulse = trackHitPulse[lane.id];
        const holding = trackHolding[lane.id];
        const laneNotes = notes.filter((n) => n.track === lane.id);

        return (
          <div
            key={lane.id}
            style={{
              position: "relative",
              flex: 1,
              height: "100%",
              borderRight: laneIdx < 3 ? "1px solid rgba(148, 163, 210, 0.16)" : "none",
              background: holding
                ? `linear-gradient(180deg, ${lane.color}28 0%, ${lane.color}12 100%)`
                : "transparent",
            }}
          >
            {/* 导轨竖线 */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: 0,
                height: JUDGMENT_LINE_Y,
                width: 2,
                transform: "translateX(-50%)",
                background: `linear-gradient(180deg, ${lane.color}00 0%, ${lane.color}55 100%)`,
              }}
            />

            {/* 判定点目标圆环 */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: JUDGMENT_LINE_Y,
                width: 56 + pulse * 16,
                height: 22 + pulse * 8,
                transform: "translate(-50%, -50%)",
                borderRadius: "50%",
                border: `2.5px solid ${holding || pulse > 0.2 ? "#FFFFFF" : lane.color}`,
                boxShadow: `0 0 ${12 + pulse * 22}px ${lane.color}`,
                background: `${lane.color}${holding ? "55" : "22"}`,
                zIndex: 6,
              }}
            />

            {/* 舒缓长条拉伸胶囊 */}
            {laneNotes.map((note) => {
              const headProg = getNoteTrackProgress(note.timeSec, gameplayTimeSec, approachSec);
              const tailProg = getNoteTrackProgress(
                note.timeSec + note.durationSec,
                gameplayTimeSec,
                approachSec,
              );
              if (tailProg < -0.1 || headProg > 1.25) return null;

              const headY = headProg * JUDGMENT_LINE_Y;
              const tailY = tailProg * JUDGMENT_LINE_Y;
              const topY = Math.max(0, tailY);
              const botY = Math.min(JUDGMENT_LINE_Y, headY);
              const barH = Math.max(0, botY - topY);
              const isActive = holding && headProg >= 1 && tailProg <= 1;

              return (
                <React.Fragment key={note.id}>
                  {barH > 4 ? (
                    <div
                      style={{
                        position: "absolute",
                        left: "50%",
                        top: topY,
                        height: barH,
                        width: 78,
                        transform: "translateX(-50%)",
                        borderRadius: 39,
                        background: `linear-gradient(180deg, ${lane.color}55 0%, ${lane.color}E6 100%)`,
                        border: isActive ? "3px solid #FFFFFF" : `2px solid ${lane.color}`,
                        boxShadow: isActive ? `0 0 26px ${lane.color}` : `0 0 12px ${lane.color}88`,
                        display: "flex",
                        alignItems: "flex-end",
                        justifyContent: "center",
                        paddingBottom: 14,
                        boxSizing: "border-box",
                        zIndex: 4,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 40,
                          fontWeight: 900,
                          color: "#FFFFFF",
                          lineHeight: 1,
                          textShadow: `0 2px 10px rgba(0,0,0,0.45)`,
                        }}
                      >
                        {lane.arrow}
                      </span>
                    </div>
                  ) : null}
                </React.Fragment>
              );
            })}

            {/* 判定飘字 */}
            {activeJudgments
              .filter((j) => j.track === lane.id)
              .map((j) => (
                <div
                  key={`nj-${j.id}`}
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: JUDGMENT_LINE_Y - 64 - j.progress * 38,
                    transform: "translate(-50%, -50%)",
                    opacity: interpolate(j.progress, [0, 0.15, 0.8, 1], [0, 1, 1, 0], {
                      extrapolateLeft: "clamp",
                      extrapolateRight: "clamp",
                    }),
                    fontSize: 22,
                    fontWeight: 900,
                    fontStyle: "italic",
                    color: "#FFFFFF",
                    textShadow: `0 0 12px ${lane.color}`,
                    whiteSpace: "nowrap",
                    zIndex: 12,
                  }}
                >
                  {j.label}
                </div>
              ))}

            {/* 底部方向标签 */}
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: LABEL_DIVIDER_Y,
                height: TRACK_HEIGHT - LABEL_DIVIDER_Y,
                background: holding ? `${lane.color}26` : "rgba(8, 13, 32, 0.84)",
                borderTop: `2px solid ${holding || pulse > 0.2 ? lane.color : "rgba(148,163,210,0.2)"}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 30,
                fontWeight: 900,
                color: holding || pulse > 0.2 ? "#FFFFFF" : lane.color,
                letterSpacing: 1.5,
                textShadow: `0 0 ${10 + pulse * 18}px ${lane.color}`,
                zIndex: 9,
              }}
            >
              {copy.trackLabels[lane.id] ?? lane.arrow}
            </div>
          </div>
        );
      })}
    </div>
  );
};

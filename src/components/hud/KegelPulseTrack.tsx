import React from "react";
import { interpolate } from "remotion";
import { GOLD_YELLOW, HUD_FONT_FAMILY, MINT_GREEN, ROSE_PINK } from "../../data/presets";
import { getNoteTrackProgress } from "../../engine/evaluator";
import { ExerciseLocalizedCopy, RhythmNote, WorkoutFrameState } from "../../exercises/types";

export type KegelPulseTrackProps = {
  notes: RhythmNote[];
  state: WorkoutFrameState;
  copy: ExerciseLocalizedCopy;
  approachSec: number;
  primaryColor: string;
  secondaryColor: string;
};

const TRACK_WRAP_WIDTH = 920;
const TRACK_HEIGHT = 710;
const CENTER_WIDTH = 412;
const SIDE_WIDTH = 232;
const JUDGMENT_LINE_Y = 546;
const LABEL_DIVIDER_Y = 602;

export const KegelPulseTrack: React.FC<KegelPulseTrackProps> = ({
  notes,
  state,
  copy,
  approachSec,
  primaryColor,
  secondaryColor,
}) => {
  const { gameplayTimeSec, pose, comboCount, lastRepPulse, activeJudgments, trackHolding } = state;
  const squeezeColor = primaryColor || ROSE_PINK;
  const relaxColor = secondaryColor || MINT_GREEN;

  const phaseColor =
    pose.kegelPhase === "hold"
      ? GOLD_YELLOW
      : pose.kegelPhase === "squeeze"
        ? squeezeColor
        : relaxColor;

  const phaseLabel =
    pose.kegelPhase === "hold"
      ? copy.actions.hold
      : pose.kegelPhase === "squeeze"
        ? copy.actions.squeeze
        : copy.actions.relax;

  const ringRadius = 64;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringProgress =
    pose.kegelPhase === "hold" ? pose.kegelHoldProgress : pose.kegelTension;
  const dashOffset = ringCirc * (1 - Math.max(0.04, Math.min(1, ringProgress)));
  const tensionPct = Math.round(pose.kegelTension * 100);
  const pulse = pose.centerHitPulse;
  const holding = trackHolding.squeeze;

  return (
    <div
      style={{
        width: TRACK_WRAP_WIDTH,
        height: TRACK_HEIGHT,
        display: "flex",
        alignItems: "stretch",
        justifyContent: "space-between",
        fontFamily: HUD_FONT_FAMILY,
      }}
    >
      {/* 左侧遥测面板：实时呼吸节律环（收紧 / 保持 / 放松） */}
      <div
        style={{
          width: SIDE_WIDTH,
          borderRadius: 28,
          background: "linear-gradient(180deg, rgba(16, 23, 52, 0.84) 0%, rgba(10, 15, 36, 0.90) 100%)",
          border: `2px solid ${phaseColor}88`,
          boxShadow: `0 0 ${14 + pose.kegelTension * 20}px ${phaseColor}44`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: "18px 12px",
          boxSizing: "border-box",
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 800, color: "#94A3B8", letterSpacing: 1.5 }}>
          {copy.trackLabels.squeeze ?? "CORE PULSE"}
        </div>

        <div style={{ position: "relative", width: 150, height: 150, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="150" height="150" style={{ position: "absolute", transform: "rotate(-90deg)" }}>
            <circle cx="75" cy="75" r={ringRadius} stroke="rgba(148,163,210,0.22)" strokeWidth="11" fill="rgba(12,18,40,0.65)" />
            <circle
              cx="75"
              cy="75"
              r={ringRadius}
              stroke={phaseColor}
              strokeWidth="11"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={ringCirc}
              strokeDashoffset={dashOffset}
              style={{ filter: `drop-shadow(0 0 12px ${phaseColor})` }}
            />
          </svg>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 32, fontWeight: 900, color: phaseColor, lineHeight: 1.05, fontVariantNumeric: "tabular-nums" }}>
              {tensionPct}%
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#CBD5E1", marginTop: 4 }}>
              {pose.kegelPhase.toUpperCase()}
            </div>
          </div>
        </div>

        <div
          style={{
            padding: "7px 18px",
            borderRadius: 999,
            background: `${phaseColor}26`,
            border: `1.5px solid ${phaseColor}`,
            color: "#FFFFFF",
            fontSize: 20,
            fontWeight: 900,
            letterSpacing: 1,
            whiteSpace: "nowrap",
          }}
        >
          {phaseLabel}
        </div>
      </div>

      {/* 中央垂直能量柱轨道 */}
      <div
        style={{
          position: "relative",
          width: CENTER_WIDTH,
          height: TRACK_HEIGHT,
          borderRadius: 28,
          overflow: "hidden",
          background: `linear-gradient(180deg, ${squeezeColor}1E 0%, rgba(12, 18, 42, 0.90) 55%, ${relaxColor}1E 100%)`,
          border: `2.5px solid ${phaseColor}`,
          boxShadow: `0 0 ${20 + pulse * 26}px ${phaseColor}55, inset 0 0 36px ${phaseColor}22`,
          boxSizing: "border-box",
        }}
      >
        {/* 中心垂直能量槽背景 */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            height: JUDGMENT_LINE_Y,
            width: 8,
            transform: "translateX(-50%)",
            background: `linear-gradient(180deg, ${squeezeColor}11 0%, ${phaseColor}66 100%)`,
            borderRadius: 99,
          }}
        />

        {/* 判定发光水平线 */}
        <div
          style={{
            position: "absolute",
            left: 20,
            right: 20,
            top: JUDGMENT_LINE_Y - 2,
            height: 4,
            borderRadius: 99,
            background: `linear-gradient(90deg, ${phaseColor}22 0%, ${phaseColor} 30%, #FFFFFF 50%, ${phaseColor} 70%, ${phaseColor}22 100%)`,
            boxShadow: `0 0 ${14 + pulse * 22}px ${phaseColor}`,
            zIndex: 5,
          }}
        />

        {/* 判定波纹环 */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: JUDGMENT_LINE_Y,
            width: 196 + pulse * 48,
            height: 48 + pulse * 14,
            transform: "translate(-50%, -50%)",
            borderRadius: "50%",
            border: `2.5px solid ${phaseColor}`,
            background: `${phaseColor}${holding ? "44" : "18"}`,
            boxShadow: `0 0 ${14 + pulse * 26}px ${phaseColor}`,
            zIndex: 4,
          }}
        />

        {/* 下落的快提脉冲球 & 慢提长能量条 */}
        {notes.map((note) => {
          const headProg = getNoteTrackProgress(note.timeSec, gameplayTimeSec, approachSec);
          const tailProg = getNoteTrackProgress(
            note.timeSec + note.durationSec,
            gameplayTimeSec,
            approachSec,
          );
          if (tailProg < -0.12 || headProg > 1.22) return null;

          const headY = headProg * JUDGMENT_LINE_Y;
          const tailY = tailProg * JUDGMENT_LINE_Y;
          const topY = Math.max(0, tailY);
          const botY = Math.min(JUDGMENT_LINE_Y, headY);
          const barH = Math.max(0, botY - topY);
          const isTap = note.type === "tap";
          const nearHit = headProg >= 0.85 && headProg <= 1.08;

          if (isTap) {
            const opacity = interpolate(headProg, [-0.1, 0.08, 1, 1.18], [0, 1, 1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <div
                key={note.id}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: Math.min(JUDGMENT_LINE_Y + 6, headY),
                  minWidth: 168,
                  padding: "0 22px",
                  height: 60,
                  transform: `translate(-50%, -50%) scale(${nearHit ? 1.12 : 1})`,
                  borderRadius: 999,
                  background: `radial-gradient(circle at 50% 35%, #FFFFFF 0%, ${squeezeColor} 65%, #BE185D 100%)`,
                  border: "2.5px solid #FFFFFF",
                  boxShadow: `0 0 ${nearHit ? 28 : 16}px ${squeezeColor}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxSizing: "border-box",
                  opacity,
                  zIndex: 7,
                }}
              >
                <span style={{ color: "#FFFFFF", fontSize: 22, fontWeight: 900, letterSpacing: 1, whiteSpace: "nowrap" }}>
                  ↑ {copy.actions.squeeze}
                </span>
              </div>
            );
          }

          return (
            <div
              key={note.id}
              style={{
                position: "absolute",
                left: "50%",
                top: topY,
                height: Math.max(24, barH),
                width: 96,
                transform: "translateX(-50%)",
                borderRadius: 48,
                background: `linear-gradient(180deg, ${GOLD_YELLOW}AA 0%, ${squeezeColor}EE 100%)`,
                border: holding && headProg >= 1 && tailProg <= 1 ? "3px solid #FFFFFF" : `2px solid #FFFFFFCC`,
                boxShadow: `0 0 ${holding ? 28 : 16}px ${squeezeColor}`,
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
                paddingBottom: 14,
                boxSizing: "border-box",
                zIndex: 6,
              }}
            >
              <span style={{ color: "#0B1120", fontSize: 20, fontWeight: 900, letterSpacing: 1, whiteSpace: "nowrap" }}>
                {copy.holdLabel}
              </span>
            </div>
          );
        })}

        {/* 判定飘字 */}
        {activeJudgments.map((j) => (
          <div
            key={`kj-${j.id}`}
            style={{
              position: "absolute",
              left: "50%",
              top: JUDGMENT_LINE_Y - 72 - j.progress * 44,
              transform: "translate(-50%, -50%)",
              opacity: interpolate(j.progress, [0, 0.15, 0.8, 1], [0, 1, 1, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
              fontSize: 28,
              fontWeight: 900,
              fontStyle: "italic",
              color: "#FFFFFF",
              textShadow: `0 0 16px ${phaseColor}`,
              whiteSpace: "nowrap",
              zIndex: 12,
            }}
          >
            {j.label}
          </div>
        ))}

        {/* 底栏标签 */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: LABEL_DIVIDER_Y,
            height: TRACK_HEIGHT - LABEL_DIVIDER_Y,
            background: "rgba(9, 14, 34, 0.84)",
            borderTop: `1.5px solid ${phaseColor}66`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 34,
            fontWeight: 900,
            color: "#FFFFFF",
            letterSpacing: 2,
            textShadow: `0 0 14px ${phaseColor}`,
            zIndex: 9,
          }}
        >
          ↑ {phaseLabel}
        </div>
      </div>

      {/* 右侧遥测面板：COMBO 与 盆底张力柱 */}
      <div
        style={{
          width: SIDE_WIDTH,
          borderRadius: 28,
          background: "linear-gradient(180deg, rgba(16, 23, 52, 0.84) 0%, rgba(10, 15, 36, 0.90) 100%)",
          border: "2px solid rgba(148, 163, 210, 0.35)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "22px 16px",
          boxSizing: "border-box",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#94A3B8", letterSpacing: 2 }}>
            {copy.comboLabel}
          </div>
          <div
            style={{
              fontSize: 50,
              fontWeight: 900,
              fontStyle: "italic",
              color: GOLD_YELLOW,
              fontVariantNumeric: "tabular-nums",
              transform: `scale(${1 + lastRepPulse * 0.24})`,
              textShadow: "0 0 22px rgba(253, 224, 71, 0.72)",
              lineHeight: 1.05,
            }}
          >
            {comboCount > 0 ? `x${comboCount}` : "—"}
          </div>
        </div>

        {/* 垂直张力柱 */}
        <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 410,
              borderRadius: 99,
              background: "rgba(30, 41, 59, 0.8)",
              border: `1.5px solid rgba(148, 163, 210, 0.35)`,
              position: "relative",
              overflow: "hidden",
              padding: 4,
              boxSizing: "border-box",
              display: "flex",
              alignItems: "flex-end",
            }}
          >
            <div
              style={{
                width: "100%",
                height: `${Math.max(8, tensionPct)}%`,
                borderRadius: 99,
                background: `linear-gradient(0deg, ${relaxColor} 0%, ${squeezeColor} 65%, ${GOLD_YELLOW} 100%)`,
                boxShadow: `0 0 18px ${phaseColor}`,
              }}
            />
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#CBD5E1", letterSpacing: 1 }}>
            LIFT LEVEL
          </div>
        </div>
      </div>
    </div>
  );
};

import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { GOLD_YELLOW, HUD_FONT_FAMILY } from "../data/presets";
import { ExerciseLocalizedCopy, PlatformType } from "../exercises/types";

export type OutroSummaryProps = {
  platform: PlatformType;
  copy: ExerciseLocalizedCopy;
  songTitle: string;
  rankTitle: string;
  paidTag: string;
  outroCta: string;
  outroSubCta: string;
  totalReps: number;
  durationText: string;
  primaryColor: string;
  secondaryColor: string;
};

export const OutroSummary: React.FC<OutroSummaryProps> = ({
  platform,
  copy,
  songTitle,
  rankTitle,
  paidTag,
  outroCta,
  outroSubCta,
  totalReps,
  durationText,
  primaryColor,
  secondaryColor,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 200, mass: 0.65 },
  });

  const stats = [
    { label: copy.outroStatLabels[0], value: durationText, unit: "", color: "#38BDF8", delay: 6, highlight: false },
    { label: copy.outroStatLabels[1], value: String(totalReps), unit: copy.repUnit, color: primaryColor, delay: 12, highlight: false },
    { label: copy.outroStatLabels[2], value: `x${totalReps}`, unit: "", color: GOLD_YELLOW, delay: 18, highlight: true },
    { label: copy.outroStatLabels[3], value: "LV.03", unit: "", color: secondaryColor, delay: 24, highlight: false },
  ];

  const ctaSpring = spring({
    frame: Math.max(0, frame - 30),
    fps,
    config: { damping: 12, stiffness: 210, mass: 0.65 },
  });
  const pulse = 1 + Math.sin(frame * 0.16) * 0.03;

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: 1080,
        height: 1070,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start",
        fontFamily: HUD_FONT_FAMILY,
        color: "#F8FAFC",
        pointerEvents: "none",
        padding: "208px 80px 0",
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          padding: "7px 26px",
          borderRadius: 999,
          background: `${primaryColor}24`,
          border: `1.5px solid ${primaryColor}`,
          color: primaryColor,
          fontSize: 20,
          fontWeight: 800,
          letterSpacing: 2.5,
          marginBottom: 14,
          opacity: interpolate(headerSpring, [0, 1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          boxShadow: `0 0 24px ${primaryColor}44`,
        }}
      >
        {copy.outroBadge}
      </div>

      <div
        style={{
          fontSize: 58,
          fontWeight: 900,
          letterSpacing: platform === "shorts" ? 1.5 : 3.2,
          marginBottom: 8,
          transform: `translateY(${interpolate(headerSpring, [0, 1], [24, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}px) scale(${0.86 + headerSpring * 0.14})`,
          textShadow: "0 8px 32px rgba(0,0,0,0.5)",
        }}
      >
        {copy.outroTitle}
      </div>

      <div
        style={{
          fontSize: 23,
          fontWeight: 600,
          color: "#CBD5E1",
          letterSpacing: 1,
          marginBottom: 28,
        }}
      >
        {copy.outroSubtitle.replaceAll("{songTitle}", songTitle)}
      </div>

      <div style={{ display: "flex", gap: 16, marginBottom: 22 }}>
        {stats.map((item) => {
          const s = spring({
            frame: Math.max(0, frame - item.delay),
            fps,
            config: { damping: 12, stiffness: 220, mass: 0.62 },
          });
          return (
            <div
              key={item.label}
              style={{
                width: 194,
                padding: "20px 10px",
                borderRadius: 22,
                background: item.highlight
                  ? "rgba(253, 224, 71, 0.14)"
                  : "linear-gradient(180deg, rgba(22, 28, 60, 0.84) 0%, rgba(12, 16, 38, 0.90) 100%)",
                border: `2px solid ${item.highlight ? item.color : `${item.color}88`}`,
                boxShadow: item.highlight
                  ? "0 18px 40px rgba(0,0,0,0.42), 0 0 32px rgba(253, 224, 71, 0.35)"
                  : `0 16px 36px rgba(0,0,0,0.36), 0 0 20px ${item.color}22`,
                textAlign: "center",
                boxSizing: "border-box",
                transform: `translateY(${interpolate(s, [0, 1], [30, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}px) scale(${0.82 + s * 0.18})`,
                opacity: interpolate(s, [0, 0.4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
              }}
            >
              <div style={{ fontSize: 18, fontWeight: 700, color: item.highlight ? "#FEF08A" : "#94A3B8", marginBottom: 8 }}>
                {item.label}
              </div>
              <div
                style={{
                  fontSize: item.value.length >= 5 ? 42 : 46,
                  fontWeight: 900,
                  fontStyle: item.highlight ? "italic" : "normal",
                  color: item.color,
                  fontVariantNumeric: "tabular-nums",
                  lineHeight: 1.1,
                  textShadow: `0 0 22px ${item.color}66`,
                  whiteSpace: "nowrap",
                }}
              >
                {item.value}
                {item.unit ? (
                  <span style={{ fontSize: 20, marginLeft: 3, color: "#E2E8F0" }}>{item.unit}</span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* 搞笑摸鱼成就称号 + 带薪自律徽章 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          marginBottom: 24,
          opacity: interpolate(ctaSpring, [0, 0.5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          transform: `translateY(${interpolate(ctaSpring, [0, 1], [16, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}px)`,
        }}
      >
        <div
          style={{
            padding: "10px 24px",
            borderRadius: 999,
            background: "linear-gradient(135deg, rgba(253, 224, 71, 0.22) 0%, rgba(245, 158, 11, 0.18) 100%)",
            border: `1.5px solid ${GOLD_YELLOW}`,
            boxShadow: "0 0 22px rgba(253, 224, 71, 0.28)",
            fontSize: 23,
            fontWeight: 900,
            color: "#FEF08A",
            letterSpacing: 0.8,
            whiteSpace: "nowrap",
          }}
        >
          🏆 {platform === "shorts" ? "RANK · " : "称号 · "}
          {rankTitle}
        </div>
        <div
          style={{
            padding: "10px 24px",
            borderRadius: 999,
            background: `${primaryColor}20`,
            border: `1.5px solid ${primaryColor}`,
            boxShadow: `0 0 22px ${primaryColor}33`,
            fontSize: 23,
            fontWeight: 900,
            color: "#F8FAFC",
            letterSpacing: 0.6,
            whiteSpace: "nowrap",
          }}
        >
          💰 {paidTag}
        </div>
      </div>

      <div
        style={{
          padding: platform === "shorts" ? "16px 34px" : "16px 46px",
          maxWidth: 824,
          borderRadius: 999,
          background: `linear-gradient(135deg, ${primaryColor} 0%, ${secondaryColor} 100%)`,
          color: "#0B1120",
          fontSize: platform === "shorts" ? 25 : 29,
          fontWeight: 900,
          letterSpacing: platform === "shorts" ? 0.3 : 1.6,
          textAlign: "center",
          boxShadow: `0 14px 40px ${primaryColor}55, 0 0 36px ${secondaryColor}44`,
          transform: `scale(${ctaSpring * pulse})`,
          opacity: interpolate(ctaSpring, [0, 0.5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          whiteSpace: "nowrap",
        }}
      >
        {outroCta}
      </div>

      <div
        style={{
          marginTop: 16,
          fontSize: 22,
          fontWeight: 700,
          color: "#94A3B8",
          letterSpacing: 1,
          opacity: interpolate(ctaSpring, [0, 0.6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          whiteSpace: "nowrap",
        }}
      >
        {outroSubCta}
      </div>
    </div>
  );
};

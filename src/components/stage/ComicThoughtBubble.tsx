import React from "react";
import { HUD_FONT_FAMILY } from "../../data/presets";

export type ComicThoughtBubbleProps = {
  text: string | null;
  variant?: "normal" | "intro" | "alert" | "cleared";
  accentColor: string;
  topPx: number;
  leftPx?: number;
  timeSec: number;
};

/**
 * 漫画感打工人内心 OS 吐槽气泡
 * - 第 0 帧即完整可见（zero fadeIn），增强封面点击欲
 * - 位于角色头侧（默认 left: 56），绝不遮挡上方 HUD 卡片与左下角提示条
 */
export const ComicThoughtBubble: React.FC<ComicThoughtBubbleProps> = ({
  text,
  variant = "normal",
  accentColor,
  topPx,
  leftPx = 56,
  timeSec,
}) => {
  if (!text) return null;

  const isAlert = variant === "alert";
  const isCleared = variant === "cleared";
  const isIntro = variant === "intro";

  const bgColor = isAlert ? "#FEF2F2" : isCleared ? "#ECFDF5" : "#FFFDF7";
  const borderColor = isAlert
    ? "#EF4444"
    : isCleared
      ? "#10B981"
      : isIntro
        ? accentColor
        : "#0F172A";
  const textColor = isAlert ? "#991B1B" : isCleared ? "#065F46" : "#0F172A";
  const shadowGlow = isAlert
    ? "0 12px 28px rgba(239, 68, 68, 0.36)"
    : isCleared
      ? "0 12px 28px rgba(16, 185, 129, 0.32)"
      : `0 12px 26px rgba(0, 0, 0, 0.38), 0 0 18px ${accentColor}33`;

  const floatY = isAlert
    ? Math.sin(timeSec * 22) * 2.2
    : Math.sin(timeSec * 3.2) * 3.0;
  const tiltDeg = isAlert ? Math.sin(timeSec * 16) * 1.4 : -1.2;

  return (
    <div
      style={{
        position: "absolute",
        left: leftPx,
        top: topPx,
        maxWidth: 385,
        zIndex: 14,
        pointerEvents: "none",
        transform: `translateY(${floatY}px) rotate(${tiltDeg}deg)`,
        transformOrigin: "100% 60%",
      }}
    >
      <div
        style={{
          position: "relative",
          padding: isIntro ? "13px 22px" : "14px 22px",
          borderRadius: 24,
          background: bgColor,
          border: `3px solid ${borderColor}`,
          boxShadow: `${shadowGlow}, inset 0 -3px 0 rgba(15, 23, 42, 0.08)`,
          fontFamily: HUD_FONT_FAMILY,
          fontSize: isIntro ? 25 : 23,
          fontWeight: 900,
          color: textColor,
          lineHeight: 1.28,
          letterSpacing: 0.5,
          textAlign: "left",
        }}
      >
        {text}
        {/* 右侧漫画尖角指向角色头部 */}
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          style={{
            position: "absolute",
            right: -19,
            top: "52%",
            transform: "translateY(-50%)",
            overflow: "visible",
          }}
        >
          <path d="M0 3 L20 12 L0 21 Z" fill={bgColor} />
          <path
            d="M0 3 L20 12 L0 21"
            fill="none"
            stroke={borderColor}
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
};

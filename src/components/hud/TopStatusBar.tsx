import React from "react";
import { HUD_FONT_FAMILY, formatTimeMMSS } from "../../data/presets";
import { LevelDef } from "../../exercises/types";

export type TopStatusBarProps = {
  badgeIconText?: string;
  currentLevel: LevelDef;
  remainingSec: number;
  completedReps: number;
  totalReps: number;
  primaryColor: string;
  secondaryColor: string;
  beatPulse: number;
  audioBass?: number;
};

/**
 * 顶部单行圆角矩形毛玻璃状态栏（严格参照 assets/打工人.webp: y=250..358, width=920, height=108）
 */
export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  currentLevel,
  remainingSec,
  completedReps,
  totalReps,
  primaryColor,
  secondaryColor,
  beatPulse,
  audioBass = 0,
}) => {
  const pulseGlow = Math.min(1, beatPulse * 0.55 + audioBass * 0.45);

  return (
    <div
      style={{
        width: 920,
        height: 108,
        borderRadius: 24,
        background:
          "linear-gradient(180deg, rgba(28, 34, 62, 0.80) 0%, rgba(16, 21, 44, 0.88) 100%)",
        border: `1.5px solid rgba(148, 163, 210, ${0.34 + pulseGlow * 0.2})`,
        boxShadow: `0 14px 36px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.14), 0 0 ${12 + pulseGlow * 14}px ${currentLevel.accent}24`,
        backdropFilter: "blur(14px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 40px",
        boxSizing: "border-box",
        fontFamily: HUD_FONT_FAMILY,
        color: "#F8FAFC",
      }}
    >
      {/* 左侧：关卡标题 + 等级胶囊（无多余最左侧运动图标胶囊） */}
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <span
          style={{
            fontSize: 44,
            fontWeight: 900,
            letterSpacing: 2,
            color: "#FFFFFF",
            whiteSpace: "nowrap",
            lineHeight: 1,
          }}
        >
          {currentLevel.title}
        </span>
        <span
          style={{
            padding: "5px 18px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.12)",
            border: "1px solid rgba(255,255,255,0.18)",
            fontSize: 24,
            fontWeight: 800,
            color: "#E2E8F0",
            letterSpacing: 1,
            lineHeight: 1.1,
            whiteSpace: "nowrap",
          }}
        >
          {currentLevel.badge}
        </span>
      </div>

      {/* 分隔线 */}
      <div style={{ width: 2, height: 38, background: "rgba(148, 163, 210, 0.26)" }} />

      {/* 中间：倒计时 */}
      <div
        style={{
          fontSize: 48,
          fontWeight: 900,
          color: primaryColor,
          fontVariantNumeric: "tabular-nums",
          letterSpacing: 1.5,
          textShadow: `0 0 18px ${primaryColor}66`,
          lineHeight: 1,
        }}
      >
        {formatTimeMMSS(remainingSec)}
      </div>

      {/* 分隔线 */}
      <div style={{ width: 2, height: 38, background: "rgba(148, 163, 210, 0.26)" }} />

      {/* 右侧：完成进度 */}
      <div
        style={{
          fontSize: 48,
          fontWeight: 900,
          fontVariantNumeric: "tabular-nums",
          letterSpacing: 1,
          whiteSpace: "nowrap",
          lineHeight: 1,
        }}
      >
        <span
          style={{
            color: secondaryColor,
            textShadow: `0 0 18px ${secondaryColor}66`,
          }}
        >
          {String(completedReps).padStart(2, "0")}
        </span>
        <span style={{ color: "#FFFFFF" }}>/{String(totalReps).padStart(2, "0")}</span>
      </div>
    </div>
  );
};

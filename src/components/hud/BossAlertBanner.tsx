import React from "react";
import { interpolate, spring } from "remotion";
import { HUD_FONT_FAMILY } from "../../data/presets";
import { BossAlertState } from "../../exercises/types";

export type BossAlertBannerProps = {
  bossAlert: BossAlertState;
  alertText: string;
  clearedText: string;
  frame: number;
  fps: number;
};

/**
 * 「⚠️ 老板路过！」剧情反转警报横幅 + 边缘呼吸红晕
 * - 稳居 top: 158，完全避开 TopStatusBar (top: 250)
 */
export const BossAlertBanner: React.FC<BossAlertBannerProps> = ({
  bossAlert,
  alertText,
  clearedText,
  frame,
  fps,
}) => {
  if (bossAlert.phase === "none") return null;

  if (bossAlert.phase === "alert") {
    const pulseOp = 0.26 + Math.sin(frame * 0.35) * 0.14;
    const shakeX = Math.sin(frame * 0.9) * 3.5;
    const barScale = 0.94 + Math.sin(frame * 0.38) * 0.025;
    const fadeOut = interpolate(bossAlert.progress, [0.92, 1], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          zIndex: 8,
          opacity: fadeOut,
        }}
      >
        {/* 全屏四周脉冲警戒红晕 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            boxShadow: `inset 0 0 92px rgba(239, 68, 68, ${pulseOp}), inset 0 0 28px rgba(239, 68, 68, ${pulseOp * 0.9})`,
          }}
        />
        {/* 顶部警报胶囊（位于 TopStatusBar 上方） */}
        <div
          style={{
            position: "absolute",
            top: 152,
            left: "50%",
            width: 820,
            transform: `translateX(calc(-50% + ${shakeX}px)) scale(${barScale})`,
            borderRadius: 18,
            background: "linear-gradient(90deg, #DC2626 0%, #EA580C 52%, #DC2626 100%)",
            border: "2.5px solid #FEF08A",
            boxShadow:
              "0 12px 34px rgba(220, 38, 38, 0.56), 0 0 26px rgba(254, 240, 138, 0.35)",
            overflow: "hidden",
            fontFamily: HUD_FONT_FAMILY,
          }}
        >
          <div
            style={{
              padding: "13px 26px 11px",
              fontSize: 30,
              fontWeight: 900,
              color: "#FFFFFF",
              textAlign: "center",
              letterSpacing: 1.2,
              textShadow: "0 2px 10px rgba(0,0,0,0.45)",
              whiteSpace: "nowrap",
            }}
          >
            {alertText}
          </div>
          {/* 倒计时警戒耗尽进度条 */}
          <div
            style={{
              width: "100%",
              height: 6,
              background: "rgba(0,0,0,0.28)",
            }}
          >
            <div
              style={{
                width: `${Math.max(0, (1 - bossAlert.progress) * 100)}%`,
                height: "100%",
                background: "linear-gradient(90deg, #FEF08A 0%, #FFFFFF 100%)",
                boxShadow: "0 0 10px #FEF08A",
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  // phase === "cleared"
  const pop = spring({
    frame: Math.max(0, Math.round(bossAlert.progress * 2.0 * fps)),
    fps,
    config: { damping: 12, stiffness: 260, mass: 0.55 },
  });
  const fadeOut = interpolate(bossAlert.progress, [0.76, 1], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        top: 156,
        left: "50%",
        width: 720,
        transform: `translateX(-50%) scale(${0.82 + pop * 0.18})`,
        opacity: fadeOut,
        padding: "13px 26px",
        borderRadius: 999,
        background: "linear-gradient(90deg, #059669 0%, #10B981 52%, #0D9488 100%)",
        border: "2.5px solid #A7F3D0",
        boxShadow:
          "0 12px 30px rgba(16, 185, 129, 0.48), 0 0 24px rgba(167, 243, 208, 0.35)",
        fontFamily: HUD_FONT_FAMILY,
        fontSize: 28,
        fontWeight: 900,
        color: "#FFFFFF",
        textAlign: "center",
        letterSpacing: 1,
        textShadow: "0 2px 8px rgba(0,0,0,0.3)",
        whiteSpace: "nowrap",
        pointerEvents: "none",
        zIndex: 8,
      }}
    >
      {clearedText}
    </div>
  );
};

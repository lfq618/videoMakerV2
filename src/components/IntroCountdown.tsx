import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { GOLD_YELLOW, HUD_FONT_FAMILY } from "../data/presets";
import { ExerciseId, ExerciseLocalizedCopy, PlatformType } from "../exercises/types";

export type IntroCountdownProps = {
  exercise: ExerciseId;
  platform: PlatformType;
  copy: ExerciseLocalizedCopy;
  hookBadge: string;
  songTitle: string;
  introFrames: number;
  primaryColor: string;
  secondaryColor: string;
  totalReps: number;
  bpm: number;
  durationText: string;
};

function getBenefitCopy(exercise: ExerciseId, platform: PlatformType) {
  if (platform === "shorts") {
    if (exercise === "kegel") {
      return {
        liveTag: "FOLLOW ALONG",
        levelTag: "3 LEVELS · NO GEAR",
        rhythmTag: "STEALTH DESK CORE",
        startLabel: "STARTS IN",
      };
    }
    if (exercise === "neck") {
      return {
        liveTag: "FOLLOW ALONG",
        levelTag: "3 LEVELS · GENTLE",
        rhythmTag: "SAFE SLOW STRETCH",
        startLabel: "STARTS IN",
      };
    }
    return {
      liveTag: "FOLLOW ALONG",
      levelTag: "3 LEVELS · SEATED",
      rhythmTag: "DESK CALF PUMP",
      startLabel: "STARTS IN",
    };
  }
  if (exercise === "kegel") {
    return {
      liveTag: "跟练打卡",
      levelTag: "新手零器械",
      rhythmTag: "坐姿隐蔽 · 随时可练",
      startLabel: "秒后开练",
    };
  }
  if (exercise === "neck") {
    return {
      liveTag: "跟练打卡",
      levelTag: "新手零器械",
      rhythmTag: "慢节奏 · 安全护颈",
      startLabel: "秒后开练",
    };
  }
  return {
    liveTag: "跟练打卡",
    levelTag: "新手零器械",
    rhythmTag: "工位久坐 · 随时跟练",
    startLabel: "秒后开练",
  };
}

/**
 * 全运动高转化封面级开场钩子 + 全息倒计时
 * - 第 0 帧即 100% 不透明满状态呈现（零 fadeIn），直接作为平台默认高点击封面
 * - 结尾 14 帧平滑淡出衔接 Gameplay HUD
 */
export const IntroCountdown: React.FC<IntroCountdownProps> = ({
  exercise,
  platform,
  copy,
  hookBadge,
  songTitle,
  introFrames,
  primaryColor,
  secondaryColor,
  totalReps,
  bpm,
  durationText,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const framesPerDigit = Math.max(1, introFrames / 3);
  const digitIndex = Math.min(2, Math.floor(frame / framesPerDigit));
  const countdownNum = 3 - digitIndex;
  const localFrame = frame - digitIndex * framesPerDigit;

  // 第 0 帧保持饱满 scale=1 与 opacity=1；切数字 (2, 1) 时保留轻快弹性
  const isFirstDigit = digitIndex === 0;
  const digitPop = isFirstDigit
    ? 1 + Math.sin(Math.max(0, frame - 2) * 0.16) * 0.03
    : 0.78 +
      spring({
        frame: localFrame,
        fps,
        config: { damping: 10, stiffness: 260, mass: 0.58 },
      }) *
        0.24;

  const hookPulse = 1 + Math.sin(frame * 0.18) * 0.018;

  // 仅在片头最后 14 帧淡出，绝不遮暗第 0 帧封面
  const fadeOut = interpolate(
    frame,
    [Math.max(1, introFrames - 14), introFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const ringProgress = interpolate(localFrame, [0, framesPerDigit], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ringColor =
    countdownNum === 3
      ? primaryColor
      : countdownNum === 2
        ? "#38BDF8"
        : secondaryColor;

  const meta = getBenefitCopy(exercise, platform);
  const eqHeights = [0.46, 0.88, 0.62, 1.0, 0.54].map((base, i) => {
    const wave = Math.sin(frame * 0.24 + i * 1.15) * 0.22;
    return Math.max(0.24, Math.min(1, base + wave));
  });
  const tipChevronShift = Math.sin(frame * 0.22) * 3;

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: 1080,
        height: 1075,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start",
        fontFamily: HUD_FONT_FAMILY,
        color: "#F8FAFC",
        opacity: fadeOut,
        pointerEvents: "none",
        padding: "198px 80px 0",
        boxSizing: "border-box",
      }}
    >
      {/* 1) 顶部高点击痛点钩子横幅 + 实时跟练角标 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
          marginBottom: 20,
          transform: `scale(${hookPulse})`,
        }}
      >
        <div
          style={{
            padding: "10px 18px",
            borderRadius: 999,
            background: "rgba(15, 23, 42, 0.82)",
            border: `1.5px solid ${primaryColor}AA`,
            boxShadow: `0 0 18px ${primaryColor}44`,
            display: "flex",
            alignItems: "center",
            gap: 8,
            whiteSpace: "nowrap",
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: "#34D399",
              boxShadow: "0 0 10px #34D399",
            }}
          />
          <span
            style={{
              fontSize: 20,
              fontWeight: 900,
              color: "#E2E8F0",
              letterSpacing: 1.2,
            }}
          >
            {meta.liveTag}
          </span>
        </div>

        <div
          style={{
            padding: "11px 28px",
            maxWidth: 680,
            borderRadius: 999,
            background: `linear-gradient(135deg, ${secondaryColor} 0%, #EA580C 52%, #F43F5E 100%)`,
            border: "2.5px solid #FEF08A",
            fontSize: platform === "shorts" ? 25 : 29,
            fontWeight: 900,
            letterSpacing: platform === "shorts" ? 0.6 : 1.2,
            color: "#FFFFFF",
            boxShadow: `0 12px 34px ${secondaryColor}66, 0 0 28px rgba(254, 240, 138, 0.36)`,
            textShadow: "0 3px 10px rgba(0,0,0,0.38)",
            whiteSpace: "nowrap",
          }}
        >
          {hookBadge}
        </div>
      </div>

      {/* 2) 海报级主标题 + 赛博流光底线 */}
      <div
        style={{
          width: 920,
          textAlign: "center",
          fontSize: platform === "shorts" ? 60 : 74,
          fontWeight: 900,
          letterSpacing: platform === "shorts" ? 0.8 : 3,
          lineHeight: 1.12,
          color: "#FFFFFF",
          textShadow: `0 8px 34px rgba(0,0,0,0.72), 0 0 32px ${primaryColor}55`,
          marginBottom: 14,
          whiteSpace: "nowrap",
        }}
      >
        {songTitle}
      </div>
      <div
        style={{
          width: 420,
          height: 5,
          borderRadius: 999,
          background: `linear-gradient(90deg, transparent 0%, ${primaryColor} 22%, #FFFFFF 50%, ${secondaryColor} 78%, transparent 100%)`,
          boxShadow: `0 0 18px ${primaryColor}88, 0 0 18px ${secondaryColor}66`,
          marginBottom: 26,
        }}
      />

      {/* 3) 三张磨砂霓虹动作/收益要点卡 */}
      <div
        style={{
          width: 920,
          display: "flex",
          gap: 16,
          marginBottom: 24,
        }}
      >
        {copy.introGuides.map((g, idx) => (
          <div
            key={idx}
            style={{
              flex: 1,
              position: "relative",
              padding: "16px 14px 15px",
              borderRadius: 18,
              background:
                "linear-gradient(180deg, rgba(24, 34, 68, 0.78) 0%, rgba(13, 19, 42, 0.88) 100%)",
              border: `1.5px solid ${g.color}88`,
              boxShadow: `0 10px 26px rgba(0,0,0,0.38), inset 0 0 22px ${g.color}1E`,
              backdropFilter: "blur(12px)",
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              boxSizing: "border-box",
            }}
          >
            {/* 顶部霓虹细灯条 */}
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 18,
                right: 18,
                height: 3,
                borderRadius: 999,
                background: g.color,
                boxShadow: `0 0 12px ${g.color}`,
              }}
            />
            <span
              style={{
                width: 11,
                height: 11,
                flexShrink: 0,
                borderRadius: "50%",
                background: g.color,
                boxShadow: `0 0 12px ${g.color}`,
              }}
            />
            <span
              style={{
                fontSize: platform === "shorts" ? 21 : 24,
                fontWeight: 800,
                color: "#F8FAFC",
                letterSpacing: 0.6,
                whiteSpace: "nowrap",
              }}
            >
              {g.label}
            </span>
          </div>
        ))}
      </div>

      {/* 4) 核心训练数据 & 全息倒计时传送门主卡片 */}
      <div
        style={{
          position: "relative",
          width: 920,
          height: 312,
          borderRadius: 28,
          background:
            "linear-gradient(180deg, rgba(20, 30, 60, 0.76) 0%, rgba(12, 18, 42, 0.88) 100%)",
          border: `2px solid ${primaryColor}77`,
          boxShadow: `0 18px 46px rgba(0,0,0,0.48), 0 0 32px ${primaryColor}28, inset 0 0 36px ${secondaryColor}18`,
          backdropFilter: "blur(14px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 36px",
          boxSizing: "border-box",
          overflow: "hidden",
          marginBottom: 22,
        }}
      >
        {/* 阶梯式半透明竖光柱呼应正片 DualLaneTrack */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            bottom: 0,
            width: 340,
            transform: "translateX(-50%)",
            background: `radial-gradient(ellipse closest-side at 50% 50%, ${ringColor}28 0%, transparent 100%)`,
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            bottom: 0,
            width: 248,
            transform: "translateX(-50%)",
            borderLeft: `1px solid ${primaryColor}24`,
            borderRight: `1px solid ${secondaryColor}24`,
            background: "rgba(255,255,255,0.03)",
            pointerEvents: "none",
          }}
        />

        {/* 左列：时长 + 次数 + 三阶闯关承诺 */}
        <div
          style={{
            position: "relative",
            width: 270,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 10,
            zIndex: 2,
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span
              style={{
                fontSize: 54,
                fontWeight: 900,
                color: primaryColor,
                fontVariantNumeric: "tabular-nums",
                textShadow: `0 0 22px ${primaryColor}77`,
                lineHeight: 1,
              }}
            >
              {durationText}
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: "#94A3B8" }}>
              {platform === "shorts" ? "FLOW" : "极速跟练"}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: 38,
                fontWeight: 900,
                color: GOLD_YELLOW,
                fontVariantNumeric: "tabular-nums",
                textShadow: "0 0 18px rgba(253, 224, 71, 0.55)",
                lineHeight: 1,
              }}
            >
              {totalReps}
              {copy.repUnit}
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: "#CBD5E1" }}>
              {copy.repsLabel}
            </span>
          </div>

          <div
            style={{
              marginTop: 6,
              padding: "6px 14px",
              borderRadius: 999,
              background: "rgba(255,255,255,0.08)",
              border: "1px solid rgba(255,255,255,0.18)",
              fontSize: 17,
              fontWeight: 800,
              color: "#E2E8F0",
              letterSpacing: 0.5,
              whiteSpace: "nowrap",
            }}
          >
            {platform === "shorts" ? meta.levelTag : `LV.01–03 · ${meta.levelTag}`}
          </div>
        </div>

        {/* 中央：全息霓虹倒计时传送门 */}
        <div
          style={{
            position: "relative",
            width: 224,
            height: 224,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 2,
          }}
        >
          <svg
            width={224}
            height={224}
            style={{
              position: "absolute",
              inset: 0,
              overflow: "visible",
              filter: `drop-shadow(0 0 16px ${ringColor}88)`,
            }}
          >
            {/* 外层科技虚线环 */}
            <circle
              cx={112}
              cy={112}
              r={104}
              stroke="#60A5FA"
              strokeOpacity="0.48"
              strokeWidth="2.5"
              strokeDasharray="18 12"
              fill="none"
            />
            {/* 背景暗环 */}
            <circle
              cx={112}
              cy={112}
              r={radius}
              stroke="rgba(148, 163, 210, 0.25)"
              strokeWidth="12"
              fill="rgba(10, 16, 38, 0.80)"
            />
            {/* 发光倒计时进度环（frame=0 时 100% 满环点亮） */}
            <circle
              cx={112}
              cy={112}
              r={radius}
              stroke={ringColor}
              strokeWidth="12"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * ringProgress}
              transform="rotate(-90 112 112)"
            />
          </svg>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${digitPop})`,
            }}
          >
            <div
              style={{
                fontSize: 106,
                fontWeight: 900,
                color: "#FFFFFF",
                textShadow: `0 0 32px ${ringColor}, 0 0 12px ${ringColor}`,
                lineHeight: 0.92,
              }}
            >
              {countdownNum}
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 17,
                fontWeight: 800,
                color: ringColor,
                letterSpacing: 1.5,
                whiteSpace: "nowrap",
              }}
            >
              {meta.startLabel}
            </div>
          </div>
        </div>

        {/* 右列：音乐节奏 hook + 动态均衡器 + 场景卖点 */}
        <div
          style={{
            position: "relative",
            width: 270,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 14,
            zIndex: 2,
          }}
        >
          <div
            style={{
              padding: "7px 16px",
              borderRadius: 999,
              background: `${secondaryColor}24`,
              border: `1.5px solid ${secondaryColor}AA`,
              color: "#FFFFFF",
              fontSize: 22,
              fontWeight: 900,
              fontVariantNumeric: "tabular-nums",
              letterSpacing: 1,
              boxShadow: `0 0 16px ${secondaryColor}44`,
              whiteSpace: "nowrap",
            }}
          >
            ♪ {bpm} BPM
          </div>

          {/* 5 根确定性霓虹音频均衡器柱 */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 10,
              height: 58,
              paddingRight: 6,
            }}
          >
            {eqHeights.map((h, i) => {
              const barColor =
                i % 3 === 0
                  ? primaryColor
                  : i % 3 === 1
                    ? "#38BDF8"
                    : secondaryColor;
              return (
                <div
                  key={i}
                  style={{
                    width: 12,
                    height: Math.round(h * 56),
                    borderRadius: 999,
                    background: `linear-gradient(180deg, #FFFFFF 0%, ${barColor} 40%, ${barColor}AA 100%)`,
                    boxShadow: `0 0 12px ${barColor}AA`,
                  }}
                />
              );
            })}
          </div>

          <div
            style={{
              padding: "6px 14px",
              borderRadius: 999,
              background: `${primaryColor}1E`,
              border: `1px solid ${primaryColor}77`,
              fontSize: 18,
              fontWeight: 800,
              color: "#E2E8F0",
              letterSpacing: 0.6,
              whiteSpace: "nowrap",
            }}
          >
            {meta.rhythmTag}
          </div>
        </div>
      </div>

      {/* 5) 底部实时跟练指引胶囊（位于 y≈935..1005，稳居角色发顶之上） */}
      <div
        style={{
          padding: "12px 34px",
          borderRadius: 999,
          background:
            "linear-gradient(180deg, rgba(36, 48, 84, 0.84) 0%, rgba(18, 26, 52, 0.90) 100%)",
          border: `1.5px solid ${ringColor}AA`,
          boxShadow: `0 10px 28px rgba(0,0,0,0.42), 0 0 22px ${ringColor}33`,
          display: "flex",
          alignItems: "center",
          gap: 12,
          whiteSpace: "nowrap",
        }}
      >
        <span
          style={{
            fontSize: 22,
            color: ringColor,
            transform: `translateY(${tipChevronShift}px)`,
            display: "inline-block",
          }}
        >
          ▼
        </span>
        <span
          style={{
            fontSize: 26,
            fontWeight: 900,
            color: "#FFFFFF",
            letterSpacing: platform === "shorts" ? 0.8 : 2,
          }}
        >
          {copy.countdownTips[digitIndex]}
        </span>
      </div>
    </div>
  );
};

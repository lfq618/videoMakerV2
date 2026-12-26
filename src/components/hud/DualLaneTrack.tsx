import React from "react";
import { interpolate } from "remotion";
import { HUD_FONT_FAMILY } from "../../data/presets";
import { getNoteTrackProgress } from "../../engine/evaluator";
import { ExerciseLocalizedCopy, RhythmNote, WorkoutFrameState } from "../../exercises/types";

export type DualLaneTrackProps = {
  notes: RhythmNote[];
  state: WorkoutFrameState;
  copy: ExerciseLocalizedCopy;
  approachSec: number;
  primaryColor: string;
  secondaryColor: string;
};

const TRACK_WRAP_WIDTH = 924;
const CARD_WIDTH = 454;
const TRACK_HEIGHT = 720;
const JUDGMENT_LINE_Y = 546;
const LABEL_DIVIDER_Y = 612;
const SHIELD_WIDTH = 162;
const SHIELD_HEIGHT = 150;

/**
 * 半透明霓虹玻璃双描边倒五边形箭头盾牌音符（高还原 assets/打工人.webp）
 */
const ShieldNoteSvg: React.FC<{
  idSuffix: string;
  color: string;
  bright: boolean;
}> = ({ idSuffix, color, bright }) => {
  const gradId = `shield-${idSuffix}`;
  return (
    <svg
      width={SHIELD_WIDTH}
      height={SHIELD_HEIGHT}
      viewBox="0 0 162 150"
      fill="none"
      style={{
        filter: bright
          ? `drop-shadow(0 0 24px ${color}) drop-shadow(0 0 8px #FFFFFF)`
          : `drop-shadow(0 0 18px ${color}DD) drop-shadow(0 6px 16px rgba(0,0,0,0.35))`,
      }}
    >
      <defs>
        <linearGradient id={gradId} x1="81" y1="8" x2="81" y2="142" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
          <stop offset="28%" stopColor={color} stopOpacity="0.54" />
          <stop offset="100%" stopColor={color} stopOpacity="0.34" />
        </linearGradient>
      </defs>
      {/* 外层霓虹发光描边 + 半透明玻璃底色 */}
      <path
        d="M28 10 H134 C146 10 152 17 152 29 V78 C152 90 146 100 135 108 L92 136 C85 141 77 141 70 136 L27 108 C16 100 10 90 10 78 V29 C10 17 16 10 28 10 Z"
        fill={`url(#${gradId})`}
        stroke={color}
        strokeWidth="5"
      />
      {/* 亮白高光外细边 */}
      <path
        d="M28 10 H134 C146 10 152 17 152 29 V78 C152 90 146 100 135 108 L92 136 C85 141 77 141 70 136 L27 108 C16 100 10 90 10 78 V29 C10 17 16 10 28 10 Z"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.78"
        strokeWidth="2"
      />
      {/* 内层玻璃双描边 */}
      <path
        d="M32 20 H130 C138 20 142 25 142 33 V75 C142 84 138 92 129 98 L89 124 C84 128 78 128 73 124 L33 98 C24 92 20 84 20 75 V33 C20 25 24 20 32 20 Z"
        fill="rgba(255,255,255,0.08)"
        stroke="#FFFFFF"
        strokeOpacity="0.62"
        strokeWidth="2"
      />
      {/* 居中粗白圆角向下箭头 */}
      <path
        d="M81 36 V92 M55 68 L81 95 L107 68"
        stroke="#FFFFFF"
        strokeWidth="16"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/**
 * 虹彩双色调等离子能量涡环（对应参考图红圈 #2：宝蓝紫罗兰外漩涡 + 青/金炽白核心 + 微星火花）
 */
const NoteHoloHalo: React.FC<{
  idSuffix: string;
  color: string;
  intensity: number;
  timeSec: number;
  isLeft: boolean;
}> = ({ idSuffix, color, intensity, timeSec, isLeft }) => {
  const outerGradId = `nh-out-${idSuffix}`;
  const midGradId = `nh-mid-${idSuffix}`;
  const coreGradId = `nh-core-${idSuffix}`;
  const rotDash = (timeSec * 36 * (isLeft ? 1 : -1)) % 360;
  const microSparks = [
    { x: 54, y: 38, r: 1.8, c: "#93C5FD" },
    { x: 78, y: 66, r: 1.5, c: "#FFFFFF" },
    { x: 102, y: 26, r: 1.6, c: color },
    { x: 130, y: 74, r: 2.0, c: "#BAE6FD" },
    { x: 158, y: 22, r: 1.4, c: "#FFFFFF" },
    { x: 186, y: 72, r: 1.7, c: color },
    { x: 214, y: 28, r: 1.6, c: "#93C5FD" },
    { x: 238, y: 64, r: 1.9, c: "#FFFFFF" },
    { x: 256, y: 40, r: 1.5, c: "#818CF8" },
    { x: 120, y: 58, r: 1.5, c: "#FFFFFF" },
  ];

  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        bottom: -44,
        width: 304,
        height: 96,
        transform: "translateX(-50%)",
        pointerEvents: "none",
      }}
    >
      {/* 柔和等离子扩散底晕（不依赖内部 mixBlendMode，规避 3D transform 堆叠伪影） */}
      <div
        style={{
          position: "absolute",
          inset: "8px 18px",
          borderRadius: "50%",
          background: `radial-gradient(ellipse at 50% 50%, rgba(255,255,255,${0.62 * intensity}) 0%, ${color}${Math.round(0.65 * intensity * 255).toString(16).padStart(2, "0")} 24%, rgba(59,130,246,${0.44 * intensity}) 50%, rgba(99,102,241,${0.28 * intensity}) 68%, transparent 82%)`,
          filter: "blur(6px)",
        }}
      />
      <svg
        width="304"
        height="96"
        viewBox="0 0 304 96"
        fill="none"
        style={{
          position: "absolute",
          inset: 0,
          overflow: "visible",
          filter: `drop-shadow(0 0 10px rgba(96,165,250,${0.62 * intensity}))`,
        }}
      >
        <defs>
          <linearGradient id={outerGradId} x1="20" y1="48" x2="284" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.9 * intensity} />
            <stop offset="32%" stopColor="#818CF8" stopOpacity={0.95 * intensity} />
            <stop offset="68%" stopColor="#60A5FA" stopOpacity={0.95 * intensity} />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity={0.9 * intensity} />
          </linearGradient>
          <linearGradient id={midGradId} x1="66" y1="48" x2="238" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60A5FA" stopOpacity={0.95 * intensity} />
            <stop offset="48%" stopColor="#FFFFFF" stopOpacity={intensity} />
            <stop offset="100%" stopColor={color} stopOpacity={intensity} />
          </linearGradient>
          <radialGradient id={coreGradId} cx="152" cy="48" r="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.95 * intensity} />
            <stop offset="35%" stopColor={color} stopOpacity={0.62 * intensity} />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 外层宝蓝-紫罗兰等离子光环 */}
        <ellipse cx="152" cy="48" rx="132" ry="27" stroke={`url(#${outerGradId})`} strokeWidth="2.8" />
        {/* 反向动态亮青高光断弧 */}
        <ellipse
          cx="152"
          cy="48"
          rx="114"
          ry="23"
          stroke="#BAE6FD"
          strokeOpacity={0.78 * intensity}
          strokeWidth="2.2"
          strokeDasharray="46 22 18 26"
          strokeDashoffset={rotDash * 0.9}
        />
        {/* 中层虹彩过渡环 */}
        <ellipse cx="152" cy="48" rx="86" ry="17.5" stroke={`url(#${midGradId})`} strokeWidth="2.6" />
        {/* 内层炽白核心环 */}
        <ellipse
          cx="152"
          cy="48"
          rx="50"
          ry="10.5"
          fill={`url(#${coreGradId})`}
          stroke="#FFFFFF"
          strokeOpacity={0.92 * intensity}
          strokeWidth="2.4"
        />
        {/* 横向变形镜头眩光细线 */}
        <line
          x1="36"
          y1="48"
          x2="268"
          y2="48"
          stroke="#FFFFFF"
          strokeOpacity={0.65 * intensity}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* 炽白中心亮点 */}
        <ellipse cx="152" cy="48" rx="22" ry="4.8" fill="#FFFFFF" fillOpacity={0.92 * intensity} />

        {/* 确定性飘散微星火花 */}
        {microSparks.map((sp, i) => (
          <circle
            key={i}
            cx={sp.x}
            cy={sp.y}
            r={sp.r}
            fill={sp.c}
            fillOpacity={(0.55 + 0.45 * Math.sin(timeSec * 4.2 + i * 1.1)) * intensity}
          />
        ))}
      </svg>
    </div>
  );
};

/**
 * 底部判定传送门全息涡环 + 常驻斜向飞射能量火花（命中时炽亮爆发）
 */
const HoloRing: React.FC<{
  color: string;
  pulse: number;
  timeSec: number;
  side: "left" | "right";
}> = ({ color, pulse, timeSec, side }) => {
  const isLeft = side === "left";
  const rotDeg = (timeSec * 40 * (isLeft ? 1 : -1)) % 360;
  const rippleScale = 0.88 + (1 - pulse) * 0.54;
  const energyStrength = 0.48 + pulse * 0.52;
  const diagStreaks = [
    { angle: -148, len: 54, off: 28, w: 2.2 },
    { angle: -130, len: 68, off: 32, w: 2.6 },
    { angle: -116, len: 42, off: 38, w: 1.8 },
    { angle: -64, len: 44, off: 38, w: 1.8 },
    { angle: -50, len: 74, off: 30, w: 2.8 },
    { angle: -32, len: 58, off: 26, w: 2.2 },
    { angle: -158, len: 36, off: 46, w: 1.6 },
    { angle: -22, len: 38, off: 46, w: 1.6 },
  ];
  const outerGradId = `hr-out-${side}`;

  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: JUDGMENT_LINE_Y,
        width: 340,
        height: 150,
        transform: "translate(-50%, -50%)",
        pointerEvents: "none",
        zIndex: 6,
      }}
    >
      {/* 传送门核心柔光扩散 */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 280,
          height: 86,
          transform: "translate(-50%, -50%)",
          borderRadius: "50%",
          background: `radial-gradient(ellipse at 50% 50%, rgba(255,255,255,${0.55 + pulse * 0.35}) 0%, ${color}${Math.round((0.46 + pulse * 0.36) * 255).toString(16).padStart(2, "0")} 28%, rgba(59,130,246,${0.26 + pulse * 0.24}) 56%, transparent 78%)`,
          filter: "blur(8px)",
        }}
      />

      <svg width="340" height="150" viewBox="0 0 340 150" fill="none" style={{ overflow: "visible" }}>
        <defs>
          <linearGradient id={outerGradId} x1="20" y1="75" x2="320" y2="75" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={color} />
            <stop offset="28%" stopColor="#60A5FA" />
            <stop offset="50%" stopColor="#FFFFFF" />
            <stop offset="72%" stopColor="#818CF8" />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>

        {/* 常驻斜向上飞射能量光丝与余烬火花（±28°..62°） */}
        {diagStreaks.map((s, idx) => {
          const rad = (s.angle * Math.PI) / 180;
          const phase = ((timeSec * 0.9 + idx * 0.23) % 1) * 14;
          const d0 = s.off + phase + (1 - pulse) * 8;
          const d1 = d0 + s.len * (0.72 + pulse * 0.45);
          const x1 = 170 + Math.cos(rad) * d0 * 1.45;
          const y1 = 75 + Math.sin(rad) * d0 * 0.82;
          const x2 = 170 + Math.cos(rad) * d1 * 1.45;
          const y2 = 75 + Math.sin(rad) * d1 * 0.82;
          return (
            <g key={idx}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={idx % 2 === 0 ? "#FFFFFF" : color}
                strokeWidth={s.w}
                strokeLinecap="round"
                strokeOpacity={energyStrength * (idx % 3 === 0 ? 0.85 : 0.62)}
              />
              <circle
                cx={x2}
                cy={y2}
                r={1.6 + pulse * 1.0}
                fill="#FFFFFF"
                fillOpacity={energyStrength * 0.9}
              />
            </g>
          );
        })}

        {/* 外层双色调大椭圆光环 */}
        <ellipse
          cx="170"
          cy="75"
          rx="132"
          ry="34"
          stroke={`url(#${outerGradId})`}
          strokeWidth={2.4 + pulse * 2.0}
          strokeOpacity={0.62 + pulse * 0.36}
        />
        {/* 旋转亮蓝青虚线环 */}
        <ellipse
          cx="170"
          cy="75"
          rx="102"
          ry="26"
          stroke="#BAE6FD"
          strokeWidth={1.9 + pulse * 1.4}
          strokeOpacity={0.56 + pulse * 0.4}
          strokeDasharray="34 14 14 18"
          strokeDashoffset={rotDeg * 1.1}
        />
        {/* 内层主色光环 */}
        <ellipse
          cx="170"
          cy="75"
          rx="68"
          ry="17"
          fill={color}
          fillOpacity={0.32 + pulse * 0.38}
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeOpacity={0.82 + pulse * 0.18}
        />
        {/* 炽白中心焦点 */}
        <ellipse cx="170" cy="75" rx="30" ry="7.2" fill="#FFFFFF" fillOpacity={0.78 + pulse * 0.22} />

        {/* 命中扩散波纹 */}
        {pulse > 0.03 ? (
          <ellipse
            cx="170"
            cy="75"
            rx={124 * rippleScale}
            ry={32 * rippleScale}
            stroke={color}
            strokeWidth="3.2"
            strokeOpacity={pulse * 0.85}
          />
        ) : null}
      </svg>
    </div>
  );
};

export const DualLaneTrack: React.FC<DualLaneTrackProps> = ({
  notes,
  state,
  copy,
  approachSec,
  primaryColor,
  secondaryColor,
}) => {
  const { gameplayTimeSec, trackHitPulse, trackHolding, activeJudgments } = state;

  const renderLaneCard = (side: "left" | "right") => {
    const color = side === "left" ? primaryColor : secondaryColor;
    const pulse = trackHitPulse[side];
    const holding = trackHolding[side];
    const laneNotes = notes.filter((n) => n.track === side || n.track === "both");
    const isLeft = side === "left";
    const cardTransform = `perspective(1180px) rotateY(${isLeft ? 9 : -9}deg)`;
    const cardOrigin = isLeft ? "left center" : "right center";

    return (
      /* 外层透视容器（overflow: visible），承载向外漫溢的卡片边缘霓虹流光 */
      <div
        style={{
          position: "relative",
          width: CARD_WIDTH,
          height: TRACK_HEIGHT,
          flexShrink: 0,
          transformOrigin: cardOrigin,
          transform: cardTransform,
          overflow: "visible",
        }}
      >
        {/* 卡片外缘大气流光光晕（Red Circle #1 外侧溢光） */}
        <div
          style={{
            position: "absolute",
            inset: -18,
            borderRadius: 42,
            background: isLeft
              ? `radial-gradient(ellipse at 50% 62%, rgba(0, 229, 195, ${0.24 + pulse * 0.16}) 0%, rgba(38, 128, 215, 0.14) 50%, transparent 78%)`
              : `radial-gradient(ellipse at 50% 62%, rgba(255, 122, 47, ${0.24 + pulse * 0.16}) 0%, rgba(217, 70, 120, 0.12) 52%, transparent 78%)`,
            filter: "blur(26px)",
            pointerEvents: "none",
            zIndex: 0,
          }}
        />

        {/* 主玻璃轨道卡片 */}
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            borderRadius: 26,
            overflow: "hidden",
            background: isLeft
              ? "linear-gradient(180deg, rgba(16, 44, 68, 0.56) 0%, rgba(12, 28, 56, 0.72) 54%, rgba(10, 58, 72, 0.80) 84%, rgba(26, 38, 58, 0.90) 100%)"
              : "linear-gradient(180deg, rgba(64, 34, 30, 0.52) 0%, rgba(28, 22, 46, 0.72) 54%, rgba(72, 34, 18, 0.80) 84%, rgba(44, 32, 44, 0.90) 100%)",
            border: `2.5px solid ${color}`,
            boxShadow: `0 0 ${22 + pulse * 28}px ${color}77, inset 0 0 42px ${color}44, inset 18px 0 38px ${color}22, inset -18px 0 38px ${color}22`,
            boxSizing: "border-box",
            zIndex: 1,
          }}
        >
          {/* 三层阶梯式半透明玻璃光柱（Red Circle #1 质感核心） */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: 0,
              height: LABEL_DIVIDER_Y,
              width: 348,
              transform: "translateX(-50%)",
              background: isLeft ? "rgba(72, 165, 205, 0.08)" : "rgba(215, 120, 68, 0.08)",
              borderLeft: `1px solid ${color}22`,
              borderRight: `1px solid ${color}22`,
              pointerEvents: "none",
            }}
          />
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: 0,
              height: LABEL_DIVIDER_Y,
              width: 232,
              transform: "translateX(-50%)",
              background: isLeft ? "rgba(56, 205, 220, 0.11)" : "rgba(240, 138, 66, 0.11)",
              borderLeft: `1px solid ${color}26`,
              borderRight: `1px solid ${color}26`,
              pointerEvents: "none",
            }}
          />
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: 0,
              height: LABEL_DIVIDER_Y,
              width: 118,
              transform: "translateX(-50%)",
              background: `linear-gradient(180deg, ${color}1F 0%, ${color}36 65%, ${color}52 100%)`,
              pointerEvents: "none",
            }}
          />

          {/* 卡片下半部升腾体积穹顶辉光（位于底栏分割线之上） */}
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: TRACK_HEIGHT - LABEL_DIVIDER_Y,
              height: 340,
              background: isLeft
                ? `radial-gradient(ellipse 88% 68% at 50% 88%, ${color}52 0%, rgba(38, 128, 215, 0.24) 48%, transparent 82%)`
                : `radial-gradient(ellipse 88% 68% at 50% 88%, ${color}52 0%, rgba(234, 88, 12, 0.26) 48%, transparent 82%)`,
              pointerEvents: "none",
            }}
          />

          {/* 中轴发光分段激光束（替代暗淡 CSS 虚线） */}
          <svg
            width="28"
            height={JUDGMENT_LINE_Y - 10}
            viewBox={`0 0 28 ${JUDGMENT_LINE_Y - 10}`}
            style={{
              position: "absolute",
              left: "50%",
              top: 10,
              transform: "translateX(-50%)",
              pointerEvents: "none",
              filter: `drop-shadow(0 0 8px ${color})`,
              zIndex: 2,
            }}
          >
            {/* 柔和光晕底座 */}
            <line
              x1="14"
              y1="0"
              x2="14"
              y2={JUDGMENT_LINE_Y - 10}
              stroke={color}
              strokeOpacity="0.22"
              strokeWidth="8"
              strokeLinecap="round"
            />
            {/* 锐利白芯霓虹分段激光 */}
            <line
              x1="14"
              y1="0"
              x2="14"
              y2={JUDGMENT_LINE_Y - 10}
              stroke="#FFFFFF"
              strokeOpacity="0.72"
              strokeWidth="3.2"
              strokeDasharray="16 14"
              strokeLinecap="round"
            />
          </svg>

          {/* 判定地平线点阵扫描科技带（32px 高） */}
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: JUDGMENT_LINE_Y - 16,
              height: 32,
              backgroundImage: `radial-gradient(circle, ${color}88 1.15px, transparent 1.3px)`,
              backgroundSize: "8px 6px",
              opacity: 0.72,
              WebkitMaskImage:
                "linear-gradient(180deg, transparent 0%, #000 35%, #000 65%, transparent 100%)",
              maskImage:
                "linear-gradient(180deg, transparent 0%, #000 35%, #000 65%, transparent 100%)",
              pointerEvents: "none",
              zIndex: 3,
            }}
          />

          {/* 判定双细水平激光线（全宽贯通至霓虹边框） */}
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: JUDGMENT_LINE_Y - 8,
              height: 1.5,
              background: `linear-gradient(90deg, ${color}CC 0%, ${color} 50%, ${color}CC 100%)`,
              boxShadow: `0 0 8px ${color}`,
              zIndex: 4,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: JUDGMENT_LINE_Y + 7,
              height: 1.5,
              background: `linear-gradient(90deg, ${color}CC 0%, ${color} 50%, ${color}CC 100%)`,
              boxShadow: `0 0 8px ${color}`,
              zIndex: 4,
            }}
          />

          {/* 判定线两侧白芯高能发光胶囊块 */}
          <div
            style={{
              position: "absolute",
              left: 0,
              width: 124,
              top: JUDGMENT_LINE_Y - 6.5,
              height: 13,
              borderRadius: "0 999px 999px 0",
              background: `linear-gradient(90deg, ${color}CC 0%, ${color} 45%, #FFFFFF 100%)`,
              boxShadow: `0 0 ${16 + pulse * 20}px ${color}, 0 0 6px #FFFFFF`,
              zIndex: 5,
            }}
          />
          <div
            style={{
              position: "absolute",
              right: 0,
              width: 124,
              top: JUDGMENT_LINE_Y - 6.5,
              height: 13,
              borderRadius: "999px 0 0 999px",
              background: `linear-gradient(270deg, ${color}CC 0%, ${color} 45%, #FFFFFF 100%)`,
              boxShadow: `0 0 ${16 + pulse * 20}px ${color}, 0 0 6px #FFFFFF`,
              zIndex: 5,
            }}
          />

          <HoloRing color={color} pulse={pulse} timeSec={gameplayTimeSec} side={side} />

          {/* 音符裁剪区域（严格裁切于底栏分割线以上，绝不遮挡 L 左脚 / R 右脚） */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: LABEL_DIVIDER_Y,
              overflow: "hidden",
              zIndex: 7,
            }}
          >
            {laneNotes.map((note) => {
              const headProg = getNoteTrackProgress(note.timeSec, gameplayTimeSec, approachSec);
              const tailProg = getNoteTrackProgress(
                note.timeSec + note.durationSec,
                gameplayTimeSec,
                approachSec,
              );
              if (tailProg < -0.15 || headProg > 1.24) return null;

              const headY = headProg * JUDGMENT_LINE_Y;
              const tailY = tailProg * JUDGMENT_LINE_Y;
              const clampedHeadY = Math.min(JUDGMENT_LINE_Y, headY);
              const opacity = interpolate(headProg, [-0.1, 0.08, 1.0, 1.2], [0, 1, 1, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
              const nearHit = headProg >= 0.86 && headProg <= 1.08;

              return (
                <React.Fragment key={`${side}-${note.id}`}>
                  {note.type === "hold" ? (
                    <div
                      style={{
                        position: "absolute",
                        left: "50%",
                        top: Math.max(0, tailY),
                        height: Math.max(0, clampedHeadY - Math.max(0, tailY)),
                        width: 82,
                        transform: "translateX(-50%)",
                        borderRadius: 34,
                        background: `linear-gradient(180deg, ${color}44 0%, ${color}CC 100%)`,
                        border: "2.5px solid #FFFFFF",
                        boxShadow: holding ? `0 0 28px ${color}` : `0 0 16px ${color}AA`,
                        zIndex: 3,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      <span
                        style={{
                          color: "#0B1120",
                          fontSize: 22,
                          fontWeight: 900,
                          letterSpacing: 1.5,
                        }}
                      >
                        {copy.holdLabel}
                      </span>
                    </div>
                  ) : null}

                  {headProg <= 1.18 ? (
                    <div
                      style={{
                        position: "absolute",
                        left: "50%",
                        top: Math.min(JUDGMENT_LINE_Y + 6, headY),
                        transform: `translate(-50%, -68%) scale(${nearHit ? 1.06 : 1})`,
                        opacity: note.type === "hold" && headProg > 1 ? 0 : opacity,
                        zIndex: 7,
                      }}
                    >
                      <NoteHoloHalo
                        idSuffix={`${side}-${note.id}`}
                        color={color}
                        intensity={nearHit ? 1.0 : 0.82}
                        timeSec={gameplayTimeSec}
                        isLeft={isLeft}
                      />
                      <ShieldNoteSvg idSuffix={`${side}-${note.id}`} color={color} bright={nearHit} />
                    </div>
                  ) : null}
                </React.Fragment>
              );
            })}
          </div>

          {/* 判定飘字抬高至箭头上方避免压住音符 */}
          {activeJudgments
            .filter((j) => j.track === side || j.track === "both")
            .map((j) => (
              <div
                key={`jdg-${side}-${j.id}`}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: JUDGMENT_LINE_Y - 165 - j.progress * 34,
                  transform: `translate(-50%, -50%) scale(${0.88 + (1 - j.progress) * 0.2})`,
                  opacity: interpolate(j.progress, [0, 0.14, 0.75, 1], [0, 0.95, 0.95, 0], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  }),
                  fontSize: 24,
                  fontWeight: 900,
                  fontStyle: "italic",
                  color: "#FFFFFF",
                  textShadow: `0 0 14px ${j.color}, 0 2px 8px rgba(0,0,0,0.65)`,
                  letterSpacing: 1.5,
                  whiteSpace: "nowrap",
                  zIndex: 12,
                  pointerEvents: "none",
                }}
              >
                {j.label}
              </div>
            ))}

          {/* 底栏标签：L 左脚 / R 右脚（height = 108px, top = 612px） */}
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: LABEL_DIVIDER_Y,
              height: TRACK_HEIGHT - LABEL_DIVIDER_Y,
              background: isLeft
                ? "linear-gradient(180deg, rgba(36, 52, 72, 0.80) 0%, rgba(24, 34, 52, 0.92) 100%)"
                : "linear-gradient(180deg, rgba(58, 44, 52, 0.80) 0%, rgba(38, 28, 38, 0.92) 100%)",
              borderTop: "1.5px solid rgba(255, 255, 255, 0.22)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: HUD_FONT_FAMILY,
              fontSize: 38,
              fontWeight: 900,
              letterSpacing: 2,
              color: holding || pulse > 0.2 ? "#FFFFFF" : "#F1F5F9",
              textShadow: `0 0 ${10 + pulse * 18}px ${color}`,
              zIndex: 9,
            }}
          >
            {copy.trackLabels[side] ?? side.toUpperCase()}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      style={{
        position: "relative",
        width: TRACK_WRAP_WIDTH,
        height: TRACK_HEIGHT,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        overflow: "visible",
      }}
    >
      {renderLaneCard("left")}
      {renderLaneCard("right")}
    </div>
  );
};

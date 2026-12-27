import React from "react";
import { Img, interpolate, staticFile } from "remotion";
import {
  GOLD_YELLOW,
  HUD_FONT_FAMILY,
  LEFT_CYAN,
  MINT_GREEN,
  RIGHT_ORANGE,
  ROSE_PINK,
  SKY_BLUE,
  SOFT_VIOLET,
} from "../../data/presets";
import { CharacterPose, ExerciseId, TrackId } from "../../exercises/types";
import { ComicThoughtBubble } from "./ComicThoughtBubble";

export type OfficeGirl25DStageProps = {
  exercise: ExerciseId;
  pose: CharacterPose;
  primaryColor: string;
  secondaryColor: string;
  actionText: string;
  promptText: string;
  actionTrack: TrackId | "idle";
  isIntro: boolean;
  isOutro: boolean;
  showMusicNotes: boolean;
  particleTimeSec: number;
  thoughtBubble?: string | null;
  bubbleVariant?: "normal" | "intro" | "alert" | "cleared";
};

// 与 assets/打工人.webp 1080×1920 像素实测严格对齐
const BODY_W = 690;
const BODY_H = 815;
const BODY_SCALE = 0.685;
const BODY_LEFT = 335;
const BODY_TOP = 1095;
const LEFT_HEEL_PIVOT: [number, number] = [148, 754];
const RIGHT_HEEL_PIVOT: [number, number] = [334, 779];
const LEFT_NATURAL_DEG = 35.37;
const RIGHT_NATURAL_DEG = -5.34;
const NECK_PIVOT: [number, number] = [459, 296];
const CORE_CENTER: [number, number] = [435, 594];

const DESK_W = 791;
const DESK_H = 550;
const DESK_SCALE = 0.838;
const DESK_LEFT = 223;
const DESK_TOP = 1217;

const toScreen = (lx: number, ly: number): [number, number] => [
  BODY_LEFT + lx * BODY_SCALE,
  BODY_TOP + ly * BODY_SCALE,
];

const FloatingMusicNotes2D: React.FC<{
  timeSec: number;
  baseX: number;
  baseY: number;
  c1: string;
  c2: string;
}> = ({ timeSec, baseX, baseY, c1, c2 }) => {
  const notes = [
    { dx: -155, phase: 0.0, speed: 0.48, color: c1, double: false, size: 34 },
    { dx: 152, phase: 0.3, speed: 0.45, color: c2, double: true, size: 40 },
    { dx: -78, phase: 0.58, speed: 0.52, color: GOLD_YELLOW, double: false, size: 30 },
    { dx: 84, phase: 0.78, speed: 0.5, color: c1, double: true, size: 34 },
    { dx: 6, phase: 0.16, speed: 0.44, color: ROSE_PINK, double: false, size: 28 },
  ];
  return (
    <div style={{ position: "absolute", left: baseX, top: baseY, width: 0, height: 0, pointerEvents: "none", zIndex: 12 }}>
      {notes.map((n, i) => {
        const cycle = (timeSec * n.speed + n.phase) % 1;
        const y = interpolate(cycle, [0, 1], [0, -125], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const x = n.dx + Math.sin(cycle * Math.PI * 2 + i * 1.3) * 15;
        const opacity = interpolate(cycle, [0, 0.16, 0.74, 1], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const scale = interpolate(cycle, [0, 0.18, 0.75, 1], [0.4, 1.06, 1.0, 0.6], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const rot = Math.sin(timeSec * 2.1 + i) * 14;
        return (
          <svg
            key={i}
            width={n.size}
            height={n.size}
            viewBox="0 0 36 36"
            fill="none"
            style={{
              position: "absolute",
              left: x,
              top: y,
              opacity,
              transform: `translate(-50%, -50%) scale(${scale}) rotate(${rot}deg)`,
              filter: `drop-shadow(0 0 10px ${n.color})`,
            }}
          >
            {n.double ? (
              <path d="M14 25V9L28 6V22M14 14L28 11" stroke={n.color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="M17 26V8C21 10 25 12 25 17" stroke={n.color} strokeWidth="3.4" strokeLinecap="round" />
            )}
            <ellipse cx={n.double ? 10 : 12.5} cy={n.double ? 26 : 26.5} rx="4.8" ry="3.6" fill={n.color} transform={`rotate(-18 ${n.double ? 10 : 12.5} ${n.double ? 26 : 26.5})`} />
            {n.double ? <ellipse cx="24" cy="23" rx="4.8" ry="3.6" fill={n.color} transform="rotate(-18 24 23)" /> : null}
          </svg>
        );
      })}
    </div>
  );
};

/** 紧贴鞋底的精致全息光环（rx=56, ry=13） */
const FloorGlowRing: React.FC<{
  cx: number;
  cy: number;
  color: string;
  intensity: number;
  hitPulse: number;
  showRing?: boolean;
}> = ({ cx, cy, color, intensity, hitPulse, showRing = true }) => {
  const rippleScale = 1 + (1 - hitPulse) * 0.52;
  return (
    <svg
      width={180}
      height={64}
      viewBox="0 0 180 64"
      style={{ position: "absolute", left: cx - 90, top: cy - 32, pointerEvents: "none", overflow: "visible", zIndex: 4 }}
    >
      <ellipse
        cx="90"
        cy="32"
        rx="68"
        ry="18"
        fill={color}
        fillOpacity={0.14 + intensity * 0.22 + hitPulse * 0.2}
        style={{ filter: "blur(6px)" }}
      />
      {showRing ? (
        <ellipse
          cx="90"
          cy="32"
          rx="56"
          ry="13"
          fill="none"
          stroke={color}
          strokeWidth={2.5 + intensity * 1.5}
          strokeOpacity={0.58 + intensity * 0.38}
          style={{ filter: `drop-shadow(0 0 9px ${color})` }}
        />
      ) : null}
      {showRing && hitPulse > 0.04 ? (
        <ellipse
          cx="90"
          cy="32"
          rx={56 * rippleScale}
          ry={13 * rippleScale}
          fill="none"
          stroke={color}
          strokeWidth="2.8"
          strokeOpacity={hitPulse * 0.85}
        />
      ) : null}
    </svg>
  );
};

const CurvedLiftArrow: React.FC<{
  x: number;
  y: number;
  color: string;
  lift: number;
  idSuffix: string;
  flip?: boolean;
}> = ({ x, y, color, lift, idSuffix, flip = false }) => {
  if (lift < 0.08) return null;
  const opacity = interpolate(lift, [0.08, 0.3], [0, 0.98], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const gradId = `lift-arrow-${idSuffix}`;
  return (
    <svg
      width={66}
      height={102}
      viewBox="0 0 72 110"
      fill="none"
      style={{
        position: "absolute",
        left: x,
        top: y,
        opacity,
        pointerEvents: "none",
        zIndex: 11,
        filter: `drop-shadow(0 0 10px ${color}) drop-shadow(0 0 4px #FFFFFF)`,
        transform: flip ? "scaleX(-1)" : undefined,
      }}
    >
      <defs>
        <linearGradient id={gradId} x1="54" y1="96" x2="28" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor="#E6FFF9" />
        </linearGradient>
      </defs>
      <path
        d="M54 96 C20 82 16 48 28 18"
        stroke={`url(#${gradId})`}
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeDasharray="108"
        strokeDashoffset={108 * (1 - (0.76 + lift * 0.24))}
      />
      <path
        d="M15 31 L28 13 L41 31"
        stroke="#FFFFFF"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

const NeckStretchGuide: React.FC<{ cx: number; cy: number; rollDeg: number; pitchDeg: number }> = ({
  cx,
  cy,
  rollDeg,
  pitchDeg,
}) => {
  const absRoll = Math.abs(rollDeg);
  const absPitch = Math.abs(pitchDeg);
  const activeColor =
    rollDeg > 3 ? LEFT_CYAN : rollDeg < -3 ? RIGHT_ORANGE : pitchDeg > 2.5 ? SKY_BLUE : pitchDeg < -2.5 ? SOFT_VIOLET : "#38BDF8";

  return (
    <svg
      width={360}
      height={260}
      viewBox="0 0 400 300"
      style={{ position: "absolute", left: cx - 180, top: cy - 192, pointerEvents: "none", zIndex: 5, overflow: "visible" }}
    >
      <ellipse
        cx="200"
        cy="232"
        rx="82"
        ry="20"
        fill="none"
        stroke={activeColor}
        strokeWidth="3.5"
        strokeOpacity={0.38 + Math.max(absRoll / 24, absPitch / 16) * 0.56}
        style={{ filter: `drop-shadow(0 0 12px ${activeColor})` }}
      />
      <path
        d="M90 105 A 132 132 0 0 0 48 188"
        fill="none"
        stroke={LEFT_CYAN}
        strokeWidth={rollDeg > 3 ? 7 : 3.5}
        strokeLinecap="round"
        strokeOpacity={rollDeg > 3 ? 0.96 : 0.25}
        style={{ filter: rollDeg > 3 ? `drop-shadow(0 0 12px ${LEFT_CYAN})` : undefined }}
      />
      <path
        d="M310 105 A 132 132 0 0 1 352 188"
        fill="none"
        stroke={RIGHT_ORANGE}
        strokeWidth={rollDeg < -3 ? 7 : 3.5}
        strokeLinecap="round"
        strokeOpacity={rollDeg < -3 ? 0.96 : 0.25}
        style={{ filter: rollDeg < -3 ? `drop-shadow(0 0 12px ${RIGHT_ORANGE})` : undefined }}
      />
      <path
        d="M182 32 L200 10 L218 32"
        fill="none"
        stroke={SKY_BLUE}
        strokeWidth={pitchDeg > 2.5 ? 7 : 3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={pitchDeg > 2.5 ? 0.98 : 0.25}
        style={{ filter: pitchDeg > 2.5 ? `drop-shadow(0 0 12px ${SKY_BLUE})` : undefined }}
      />
      <path
        d="M182 276 L200 298 L218 276"
        fill="none"
        stroke={SOFT_VIOLET}
        strokeWidth={pitchDeg < -2.5 ? 7 : 3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={pitchDeg < -2.5 ? 0.98 : 0.25}
        style={{ filter: pitchDeg < -2.5 ? `drop-shadow(0 0 12px ${SOFT_VIOLET})` : undefined }}
      />
    </svg>
  );
};

const KegelCoreAura: React.FC<{ cx: number; cy: number; tension: number; phase: string; timeSec: number }> = ({
  cx,
  cy,
  tension,
  phase,
  timeSec,
}) => {
  const color = phase === "hold" ? GOLD_YELLOW : phase === "squeeze" ? ROSE_PINK : MINT_GREEN;
  const ringCount = [0, 1, 2];

  return (
    <svg
      width={280}
      height={230}
      viewBox="0 0 320 260"
      style={{ position: "absolute", left: cx - 140, top: cy - 135, pointerEvents: "none", zIndex: 11, overflow: "visible" }}
    >
      <ellipse
        cx="160"
        cy="170"
        rx={78 + tension * 22}
        ry={24 + tension * 8}
        fill={color}
        fillOpacity={0.14 + tension * 0.24}
        style={{ filter: `blur(8px)` }}
      />
      {ringCount.map((i) => {
        const cyc = (timeSec * 0.65 + i * 0.33) % 1;
        const dirY = phase === "relax" ? cyc * 44 : -cyc * (68 + tension * 32);
        const rx = 54 + cyc * 42 * (phase === "relax" ? 1.15 : 0.85);
        const op = interpolate(cyc, [0, 0.2, 0.85, 1], [0, 0.72, 0.45, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <ellipse
            key={i}
            cx="160"
            cy={168 + dirY}
            rx={rx}
            ry={rx * 0.26}
            fill="none"
            stroke={color}
            strokeWidth={phase === "hold" ? 3.5 : 2.6}
            strokeOpacity={op * (0.45 + tension * 0.55)}
            style={{ filter: `drop-shadow(0 0 8px ${color})` }}
          />
        );
      })}
      {tension > 0.18 && phase !== "relax" ? (
        <g opacity={0.35 + tension * 0.65} style={{ filter: `drop-shadow(0 0 8px ${color})` }}>
          <path d="M142 132 L160 112 L178 132" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <path d="M142 110 L160 90 L178 110" stroke={color} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
      ) : null}
    </svg>
  );
};

/**
 * 2.5D 高精分层偶人舞台（像素级对齐 assets/打工人.webp）
 * Z-order:
 *   FloorGlowRing (4) -> shoes (5) -> body (6) -> desk.png (8) -> arrows/guides (11) -> prompt box (14)
 */
export const OfficeGirl25DStage: React.FC<OfficeGirl25DStageProps> = ({
  exercise,
  pose,
  primaryColor,
  secondaryColor,
  promptText,
  actionTrack,
  isIntro,
  isOutro,
  showMusicNotes,
  particleTimeSec,
  thoughtBubble = null,
  bubbleVariant = "normal",
}) => {
  const [lHeelX, lHeelY] = toScreen(LEFT_HEEL_PIVOT[0], LEFT_HEEL_PIVOT[1]);
  const [rHeelX, rHeelY] = toScreen(RIGHT_HEEL_PIVOT[0], RIGHT_HEEL_PIVOT[1]);
  const [leftFloorX, leftFloorY] = toScreen(122, 786);
  const [rightSoleX, rightSoleY] = toScreen(245, 784);
  const [neckScreenX, neckScreenY] = toScreen(NECK_PIVOT[0], NECK_PIVOT[1]);
  const [coreScreenX, coreScreenY] = toScreen(CORE_CENTER[0], CORE_CENTER[1]);

  // 脚尖鞋旋转角
  const leftShoeRotDeg = -LEFT_NATURAL_DEG * 0.72 + pose.leftFootLift * 44;
  const rightShoeRotDeg = -RIGHT_NATURAL_DEG * 0.35 + pose.rightFootLift * 36;

  // 颈部旋转与轻微透视俯仰
  const neckRollDeg = (pose.neckRollRad * 180) / Math.PI;
  const neckPitchDeg = (pose.neckPitchRad * 180) / Math.PI;
  const neckPitchY = -neckPitchDeg * 1.1;
  const neckPitchScaleY = 1 - Math.abs(neckPitchDeg) * 0.005;

  // 提肛核心微挺直 + BPM 呼吸浮动
  const breathY = (pose.headBob - 0.5) * 3.4;
  const kegelLiftY = -pose.spineLift * 9;
  const bodyScaleY = 1 + pose.spineLift * 0.018;

  // 鞋缘霓虹发光：左脚青色（抬起更亮），右脚橙色贴地暖光
  const leftShoeFilter = `drop-shadow(0 0 ${4 + pose.leftFootLift * 8}px ${primaryColor}) drop-shadow(0 0 ${10 + pose.leftFootLift * 14}px ${primaryColor}AA)`;
  const rightShoeFilter = `drop-shadow(0 0 ${3 + pose.rightFootLift * 7}px ${secondaryColor}) drop-shadow(0 0 ${8 + pose.rightFootLift * 12}px ${secondaryColor}99)`;

  const promptGlow =
    actionTrack === "right"
      ? `${secondaryColor}66`
      : actionTrack === "up"
        ? `${SKY_BLUE}66`
        : actionTrack === "down"
          ? `${SOFT_VIOLET}66`
          : actionTrack === "squeeze"
            ? `${primaryColor}66`
            : "rgba(96, 195, 255, 0.42)";

  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 3, pointerEvents: "none" }}>
      {/* 地面柔和漫反射大投影（大半径模糊融入影棚绸缎地面，绝无硬边） */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 1598,
          width: 820,
          height: 140,
          transform: "translateX(-50%)",
          borderRadius: "50%",
          background:
            "radial-gradient(ellipse, rgba(16, 16, 36, 0.48) 0%, rgba(24, 22, 48, 0.18) 54%, transparent 78%)",
          filter: "blur(24px)",
          zIndex: 1,
        }}
      />

      {/* 写实接触阴影（左/右桌腿脚垫精准贴合、转椅五星轮、右脚着地） */}
      {!isOutro ? (
        <>
          <div
            style={{
              position: "absolute",
              left: 301 - 68,
              top: 1603 - 11,
              width: 136,
              height: 22,
              borderRadius: "50%",
              background: "radial-gradient(ellipse, rgba(10, 10, 26, 0.62) 0%, transparent 72%)",
              filter: "blur(4px)",
              zIndex: 2,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 798 - 72,
              top: 1664 - 13,
              width: 144,
              height: 26,
              borderRadius: "50%",
              background: "radial-gradient(ellipse, rgba(10, 10, 26, 0.66) 0%, transparent 72%)",
              filter: "blur(4px)",
              zIndex: 2,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 615 - 118,
              top: 1624 - 22,
              width: 236,
              height: 44,
              borderRadius: "50%",
              background: "radial-gradient(ellipse, rgba(10, 10, 26, 0.56) 0%, transparent 74%)",
              filter: "blur(6px)",
              zIndex: 2,
            }}
          />
        </>
      ) : null}

      {/* 高光地面镜面流光倒影（左青、右橙垂直倒影带，mixBlendMode: screen） */}
      {exercise === "ankle" && !isOutro ? (
        <>
          {/* 右脚着地接触阴影 */}
          <div
            style={{
              position: "absolute",
              left: rightSoleX - 58,
              top: rightSoleY + 6 - 10,
              width: 116,
              height: 20,
              borderRadius: "50%",
              background: "radial-gradient(ellipse, rgba(12, 8, 22, 0.55) 0%, transparent 74%)",
              filter: "blur(3px)",
              zIndex: 3,
            }}
          />
          {/* 左脚近场青色高光池 + 向下拉伸镜面流光倒影 */}
          <div
            style={{
              position: "absolute",
              left: leftFloorX - 18 - 110,
              top: leftFloorY + 6 - 38,
              width: 220,
              height: 76,
              borderRadius: "50%",
              background: `radial-gradient(ellipse, rgba(0, 238, 210, ${0.42 + pose.leftFootLift * 0.22}) 0%, rgba(56, 189, 248, 0.16) 52%, transparent 76%)`,
              filter: "blur(12px)",
              mixBlendMode: "screen",
              zIndex: 3,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: leftFloorX - 18 - 85,
              top: leftFloorY - 4,
              width: 170,
              height: 185,
              borderRadius: "42%",
              background:
                "linear-gradient(180deg, rgba(0, 229, 195, 0.36) 0%, rgba(56, 189, 248, 0.16) 55%, transparent 100%)",
              filter: "blur(22px)",
              mixBlendMode: "screen",
              zIndex: 3,
            }}
          />
          {/* 右脚橙琥珀向下拉伸镜面流光倒影 */}
          <div
            style={{
              position: "absolute",
              left: rightSoleX - 90,
              top: rightSoleY - 2,
              width: 180,
              height: 170,
              borderRadius: "42%",
              background:
                "linear-gradient(180deg, rgba(255, 130, 52, 0.42) 0%, rgba(244, 114, 182, 0.14) 58%, transparent 100%)",
              filter: "blur(20px)",
              mixBlendMode: "screen",
              zIndex: 3,
            }}
          />
        </>
      ) : null}

      {/* 脚底地面光池 + 贴合鞋底的精致全息光环 */}
      {exercise === "ankle" && !isOutro ? (
        <>
          <FloorGlowRing
            cx={leftFloorX}
            cy={leftFloorY + 6}
            color={primaryColor}
            intensity={0.45 + pose.leftFootLift * 0.55}
            hitPulse={pose.leftHitPulse}
            showRing={pose.leftFootLift < 0.25}
          />
          <FloorGlowRing
            cx={rightSoleX}
            cy={rightSoleY + 4}
            color="#FF8A3D"
            intensity={0.72 + pose.rightFootLift * 0.28}
            hitPulse={pose.rightHitPulse}
            showRing
          />
        </>
      ) : null}

      {/* 角色主层（zIndex 5/6，位于办公桌 desk.png 后方） */}
      {isOutro ? (
        <Img
          src={staticFile("assets/office-girl-v2/expr-relieved.png")}
          style={{
            position: "absolute",
            left: BODY_LEFT + 28,
            top: BODY_TOP + 12 + breathY * 1.4,
            height: BODY_H * BODY_SCALE * 0.98,
            width: "auto",
            transformOrigin: "50% 90%",
            transform: `scale(${0.92 + pose.outroProgress * 0.08})`,
            filter: "drop-shadow(0 18px 34px rgba(0,0,0,0.48))",
            zIndex: 6,
          }}
        />
      ) : exercise === "ankle" ? (
        <>
          {/* 独立双鞋（zIndex: 5，脚后跟枢轴旋转） */}
          <div
            style={{
              position: "absolute",
              left: BODY_LEFT,
              top: BODY_TOP,
              width: BODY_W * BODY_SCALE,
              height: BODY_H * BODY_SCALE,
              zIndex: 5,
            }}
          >
            <Img
              src={staticFile("assets/office-girl-v2/shoe-left.png")}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                transformOrigin: `${LEFT_HEEL_PIVOT[0] * BODY_SCALE}px ${LEFT_HEEL_PIVOT[1] * BODY_SCALE}px`,
                transform: `rotate(${leftShoeRotDeg}deg)`,
                filter: leftShoeFilter,
              }}
            />
            <Img
              src={staticFile("assets/office-girl-v2/shoe-right.png")}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                transformOrigin: `${RIGHT_HEEL_PIVOT[0] * BODY_SCALE}px ${RIGHT_HEEL_PIVOT[1] * BODY_SCALE}px`,
                transform: `rotate(${rightShoeRotDeg}deg)`,
                filter: rightShoeFilter,
              }}
            />
          </div>
          {/* 裤管与上半身（zIndex: 6，自然遮盖脚踝接缝；下半身叠加暖橙轮廓逆光） */}
          <div
            style={{
              position: "absolute",
              left: BODY_LEFT,
              top: BODY_TOP,
              width: BODY_W * BODY_SCALE,
              height: BODY_H * BODY_SCALE,
              zIndex: 6,
              filter: "drop-shadow(0 16px 28px rgba(0,0,0,0.44))",
            }}
          >
            {/* 仅裁剪下半身黑裤管，模拟参考图暖橙边缘轮廓反光 */}
            <Img
              src={staticFile("assets/office-girl-v2/body-ankle.png")}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                clipPath: "inset(56% 0 0 0)",
                transform: `translateY(${breathY}px)`,
                filter:
                  "drop-shadow(2px 0 2px #FF8A3DCC) drop-shadow(-2px 0 2px #FF8A3D99) drop-shadow(0 0 8px #FF7A2F66)",
              }}
            />
            <Img
              src={staticFile("assets/office-girl-v2/body-ankle.png")}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                transform: `translateY(${breathY}px)`,
              }}
            />
          </div>
        </>
      ) : exercise === "neck" ? (
        <div
          style={{
            position: "absolute",
            left: BODY_LEFT,
            top: BODY_TOP,
            width: BODY_W * BODY_SCALE,
            height: BODY_H * BODY_SCALE,
            zIndex: 6,
            filter: "drop-shadow(0 16px 28px rgba(0,0,0,0.44))",
          }}
        >
          <Img
            src={staticFile("assets/office-girl-v2/neck-torso.png")}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              transform: `translateY(${breathY * 0.6}px)`,
            }}
          />
          <Img
            src={staticFile("assets/office-girl-v2/neck-head.png")}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              transformOrigin: `${NECK_PIVOT[0] * BODY_SCALE}px ${NECK_PIVOT[1] * BODY_SCALE}px`,
              transform: `translateY(${breathY * 0.6 + neckPitchY}px) rotate(${-neckRollDeg}deg) scaleY(${neckPitchScaleY})`,
            }}
          />
        </div>
      ) : (
        <div
          style={{
            position: "absolute",
            left: BODY_LEFT,
            top: BODY_TOP,
            width: BODY_W * BODY_SCALE,
            height: BODY_H * BODY_SCALE,
            transformOrigin: "50% 78%",
            transform: `translateY(${breathY * 0.8 + kegelLiftY}px) scaleY(${bodyScaleY})`,
            zIndex: 6,
            filter: "drop-shadow(0 16px 28px rgba(0,0,0,0.44))",
          }}
        >
          <Img
            src={staticFile("assets/office-girl-v2/body-full.png")}
            style={{ width: "100%", height: "100%" }}
          />
        </div>
      )}

      {/* 办公桌前景层（zIndex: 8，桌面/电脑/水杯/绿植位于腰手前方，桌下透明完整露腿露鞋） */}
      {!isOutro ? (
        <Img
          src={staticFile("assets/office-girl-v2/desk.png")}
          style={{
            position: "absolute",
            left: DESK_LEFT,
            top: DESK_TOP,
            width: DESK_W * DESK_SCALE,
            height: DESK_H * DESK_SCALE,
            opacity: 0.99,
            zIndex: 8,
            filter: "drop-shadow(0 14px 26px rgba(0,0,0,0.42))",
          }}
        />
      ) : null}

      {/* 运动专属可视化指示器 */}
      {!isOutro && exercise === "ankle" ? (
        <>
          <CurvedLiftArrow x={lHeelX - 154} y={lHeelY - 102} color={primaryColor} lift={pose.leftFootLift} idSuffix="left" />
          <CurvedLiftArrow x={rHeelX - 146} y={rHeelY - 96} color={secondaryColor} lift={pose.rightFootLift} idSuffix="right" />
        </>
      ) : null}

      {!isOutro && exercise === "neck" ? (
        <NeckStretchGuide cx={neckScreenX} cy={neckScreenY} rollDeg={neckRollDeg} pitchDeg={neckPitchDeg} />
      ) : null}

      {!isOutro && exercise === "kegel" ? (
        <KegelCoreAura
          cx={coreScreenX}
          cy={coreScreenY - 12}
          tension={pose.kegelTension}
          phase={pose.kegelPhase}
          timeSec={particleTimeSec}
        />
      ) : null}

      {/* LV.03 与结算庆祝：头顶飘浮音符 */}
      {showMusicNotes ? (
        <FloatingMusicNotes2D
          timeSec={particleTimeSec}
          baseX={neckScreenX}
          baseY={neckScreenY - 156}
          c1={primaryColor}
          c2={secondaryColor}
        />
      ) : null}

      {/* 漫画感打工人内心 OS 气泡 */}
      {!isOutro && thoughtBubble ? (
        <ComicThoughtBubble
          text={thoughtBubble}
          variant={bubbleVariant}
          accentColor={primaryColor}
          topPx={1178}
          leftPx={56}
          timeSec={particleTimeSec}
        />
      ) : null}

      {/* 左侧悬浮磨砂提示框（严格参照 assets/打工人.webp: left=78, top=1400, 圆角矩形无圆点） */}
      {!isIntro && !isOutro ? (
        <div
          style={{
            position: "absolute",
            left: 78,
            top: 1400,
            padding: "16px 26px",
            borderRadius: 20,
            background:
              "linear-gradient(180deg, rgba(44, 58, 92, 0.72) 0%, rgba(28, 38, 68, 0.84) 100%)",
            border: "1.5px solid rgba(148, 210, 255, 0.52)",
            boxShadow: `0 12px 30px rgba(0,0,0,0.42), 0 0 22px ${promptGlow}, inset 0 1px 0 rgba(255,255,255,0.18)`,
            backdropFilter: "blur(12px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 14,
          }}
        >
          <span
            style={{
              fontSize: 26,
              fontWeight: 800,
              color: "#FFFFFF",
              letterSpacing: 1,
              whiteSpace: "nowrap",
              fontFamily: HUD_FONT_FAMILY,
              textShadow: "0 2px 8px rgba(0,0,0,0.4)",
            }}
          >
            {promptText}
          </span>
        </div>
      ) : null}
    </div>
  );
};

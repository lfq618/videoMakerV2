import React, { useCallback, useLayoutEffect, useState } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { interpolate } from "remotion";
import * as THREE from "three";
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
import { CharacterPose, CharacterPosture, ExerciseId, LevelNumber, TrackId } from "../../exercises/types";
import { ComicThoughtBubble } from "./ComicThoughtBubble";
import {
  AnkleAxisOption,
  GlbPoseMode,
  GlbRiggedCharacter,
  RigAnchorsAndReport,
} from "./GlbRiggedCharacter";
import { OfficeDesk3D } from "./OfficeDesk3D";

export type OfficeGirl3DStageProps = {
  width: number;
  height: number;
  exercise: ExerciseId;
  pose: CharacterPose;
  primaryColor: string;
  secondaryColor: string;
  modelSrc: string;
  poseMode: GlbPoseMode;
  posture?: CharacterPosture;
  squatDepth?: number;
  glbScale: number;
  glbOffsetY: number;
  glbRotationYDeg: number;
  ankleAxis: AnkleAxisOption;
  swapLeftRightFeet: boolean;
  show3DDesk: boolean;
  debugRig: boolean;
  cameraFloatY: number;
  actionText: string;
  promptText: string;
  actionTrack: TrackId | "idle";
  isIntro: boolean;
  isOutro: boolean;
  showMusicNotes: boolean;
  particleTimeSec: number;
  thoughtBubble?: string | null;
  bubbleVariant?: "normal" | "intro" | "alert" | "cleared";
  currentLevel?: LevelNumber;
  outroTimeSec?: number;
};

const BASE_ASSEMBLY_YAW = -0.58;
const ASSEMBLY_POS: [number, number, number] = [0.22, 0.0, -0.02];
const KEGEL_ASSEMBLY_YAW = -0.96; // 约 -55° 斜侧 3/4 视角，腰背挺拔与核心上提最直观
const KEGEL_ASSEMBLY_POS: [number, number, number] = [0.08, 0.0, -0.02];

const OfficeCameraRig: React.FC<{
  floatY: number;
  posture: CharacterPosture;
  isDesklessKegel: boolean;
}> = ({ floatY, posture, isDesklessKegel }) => {
  const { camera } = useThree();
  useLayoutEffect(() => {
    if (isDesklessKegel) {
      camera.position.set(0.06, 1.24 + floatY, 4.15);
      camera.lookAt(0.04, 0.66, 0.04);
    } else if (posture === "seated") {
      camera.position.set(0.08, 1.32 + floatY, 4.55);
      camera.lookAt(0.04, 0.72, 0.06);
    } else if (posture === "squat") {
      camera.position.set(0.08, 1.18 + floatY, 4.35);
      camera.lookAt(0.02, 0.62, 0.05);
    } else {
      camera.position.set(0.06, 1.48 + floatY, 5.05);
      camera.lookAt(0.02, 0.90, 0.05);
    }
    camera.updateProjectionMatrix();
  }, [camera, floatY, posture, isDesklessKegel]);
  return null;
};

const FootBeatRing3D: React.FC<{
  position: [number, number, number];
  color: string;
  lift: number;
  hitPulse: number;
}> = ({ position, color, lift, hitPulse }) => {
  const rippleScale = 1 + (1 - hitPulse) * 0.85;
  return (
    <group position={[position[0], 0, position[2]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
        <ringGeometry args={[0.19, 0.24, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.44 + lift * 0.52 + hitPulse * 0.24} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <circleGeometry args={[0.19, 36]} />
        <meshBasicMaterial color={color} transparent opacity={0.08 + lift * 0.16 + hitPulse * 0.16} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {hitPulse > 0.01 ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} scale={[rippleScale, rippleScale, 1]}>
          <ringGeometry args={[0.21, 0.26, 48]} />
          <meshBasicMaterial color={color} transparent opacity={hitPulse * 0.82} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
    </group>
  );
};

const NeckHalo3D: React.FC<{ position: [number, number, number]; pose: CharacterPose }> = ({ position, pose }) => {
  const activeColor =
    pose.neckRollRad > 0.05
      ? LEFT_CYAN
      : pose.neckRollRad < -0.05
        ? RIGHT_ORANGE
        : pose.neckPitchRad > 0.04
          ? SKY_BLUE
          : pose.neckPitchRad < -0.04
            ? SOFT_VIOLET
            : SKY_BLUE;
  const intensity = Math.min(1, Math.abs(pose.neckRollRad) / 0.42 + Math.abs(pose.neckPitchRad) / 0.28);
  return (
    <group position={[position[0], position[1] - 0.14, position[2]]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.31, 0.014, 12, 48]} />
        <meshBasicMaterial color={activeColor} transparent opacity={0.28 + intensity * 0.45} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
};

const KegelAura3D: React.FC<{ position: [number, number, number]; pose: CharacterPose; timeSec: number }> = ({
  position,
  pose,
  timeSec,
}) => {
  const color = pose.kegelPhase === "hold" ? GOLD_YELLOW : pose.kegelPhase === "squeeze" ? ROSE_PINK : MINT_GREEN;
  return (
    <group position={[position[0], position[1] - 0.04, position[2]]}>
      {/* 静态骨盆基底锚定光环 */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.28, 0.014, 12, 48]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.34 + pose.kegelTension * 0.42}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {/* 三层呼吸上涌能量环 */}
      {[0, 1, 2].map((i) => {
        const cyc = (timeSec * 0.65 + i * 0.33) % 1;
        const yOff = pose.kegelPhase === "relax" ? -cyc * 0.22 : cyc * (0.34 + pose.kegelTension * 0.2);
        const s = 0.72 + cyc * 0.65;
        const op = interpolate(cyc, [0, 0.2, 0.85, 1], [0, 0.7, 0.35, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <mesh key={i} position={[0, yOff, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[s, s, 1]}>
            <torusGeometry args={[0.34, 0.018, 10, 48]} />
            <meshBasicMaterial color={color} transparent opacity={op * (0.4 + pose.kegelTension * 0.6)} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};

const FloatingMusicNotes3D: React.FC<{ timeSec: number; basePos: [number, number, number]; c1: string; c2: string }> = ({
  timeSec,
  basePos,
  c1,
  c2,
}) => {
  const specs = [
    { x: -0.56, z: 0.12, phase: 0.0, speed: 0.56, color: c1 },
    { x: 0.54, z: 0.1, phase: 0.34, speed: 0.52, color: c2 },
    { x: -0.32, z: -0.14, phase: 0.62, speed: 0.6, color: GOLD_YELLOW },
    { x: 0.36, z: 0.2, phase: 0.82, speed: 0.54, color: ROSE_PINK },
  ];
  return (
    <group position={[basePos[0], basePos[1] - 0.1, basePos[2]]}>
      {specs.map((n, i) => {
        const cycle = (timeSec * n.speed + n.phase) % 1;
        const y = interpolate(cycle, [0, 1], [0, 0.26], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const scale = interpolate(cycle, [0, 0.16, 0.72, 1], [0, 1, 0.92, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <group key={i} position={[n.x + Math.sin(cycle * Math.PI * 2 + i) * 0.08, y, n.z]} scale={[scale, scale, scale]}>
            <mesh scale={[1.2, 0.88, 0.65]}>
              <sphereGeometry args={[0.048, 12, 10]} />
              <meshStandardMaterial color={n.color} emissive={n.color} emissiveIntensity={1.2} />
            </mesh>
            <mesh position={[0.042, 0.105, 0]}>
              <cylinderGeometry args={[0.01, 0.01, 0.2, 8]} />
              <meshStandardMaterial color={n.color} emissive={n.color} emissiveIntensity={1} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

const CONFETTI_COLORS = [LEFT_CYAN, RIGHT_ORANGE, GOLD_YELLOW, ROSE_PINK, SKY_BLUE, MINT_GREEN, SOFT_VIOLET];

/** 片尾欢呼 3D 确定性礼花彩带爆发（零 Math.random） */
const OutroConfetti3D: React.FC<{ timeSec: number; basePos: [number, number, number] }> = ({
  timeSec,
  basePos,
}) => {
  const pieces = Array.from({ length: 36 }, (_, i) => {
    const s1 = Math.sin(i * 12.9898 + 1.3) * 43758.5453;
    const r1 = s1 - Math.floor(s1);
    const s2 = Math.sin(i * 78.233 + 2.7) * 43758.5453;
    const r2 = s2 - Math.floor(s2);
    const s3 = Math.sin(i * 39.425 + 4.1) * 43758.5453;
    const r3 = s3 - Math.floor(s3);
    const delay = r1 * 0.45;
    const t = Math.max(0, timeSec - delay);
    const cyc = t % 3.2;
    const angle = (r2 - 0.5) * Math.PI * 1.15;
    const speed = 0.85 + r3 * 0.95;
    const vx = Math.sin(angle) * speed * 1.05;
    const vy = Math.cos(angle) * speed * 1.25 + 0.55;
    const vz = (r1 - 0.5) * 0.65;
    const x = vx * cyc + Math.sin(cyc * 5 + i) * 0.08;
    const y = vy * cyc - 0.5 * 1.15 * cyc * cyc;
    const z = vz * cyc - 0.15;
    const op = interpolate(cyc, [0, 0.12, 2.5, 3.1], [0, 1, 1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    return {
      i,
      x,
      y,
      z,
      rx: cyc * (4 + r1 * 5) + i,
      ry: cyc * (3 + r2 * 6),
      rz: cyc * (5 + r3 * 4),
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      op,
    };
  });

  return (
    <group position={[basePos[0], basePos[1] - 0.35, basePos[2]]}>
      {pieces.map((p) => (
        <mesh key={p.i} position={[p.x, p.y, p.z]} rotation={[p.rx, p.ry, p.rz]}>
          <planeGeometry args={[0.048, 0.028]} />
          <meshBasicMaterial color={p.color} side={THREE.DoubleSide} transparent opacity={p.op} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
};

export const OfficeGirl3DStage: React.FC<OfficeGirl3DStageProps> = ({
  width,
  height,
  exercise,
  pose,
  primaryColor,
  secondaryColor,
  modelSrc,
  poseMode,
  posture = "seated",
  squatDepth = 0,
  glbScale,
  glbOffsetY,
  glbRotationYDeg,
  ankleAxis,
  swapLeftRightFeet,
  show3DDesk,
  debugRig,
  cameraFloatY,
  promptText,
  actionTrack,
  isIntro,
  isOutro,
  showMusicNotes,
  particleTimeSec,
  thoughtBubble = null,
  bubbleVariant = "normal",
  currentLevel = 1,
  outroTimeSec = 0,
}) => {
  const userYaw = (glbRotationYDeg * Math.PI) / 180;
  const [rigReport, setRigReport] = useState<RigAnchorsAndReport | null>(null);
  const handleRigReady = useCallback((info: RigAnchorsAndReport) => setRigReport(info), []);

  const cyanPos = rigReport?.cyanFootWorldPos ?? [-0.27, 0, 0.42];
  const orangePos = rigReport?.orangeFootWorldPos ?? [0.07, 0, 0.5];
  const neckPos = rigReport?.neckWorldPos ?? [0.22, 1.29, -0.02];
  const corePos = rigReport?.coreWorldPos ?? [0.22, 0.82, -0.02];
  const headTopPos = rigReport?.headTopWorldPos ?? [0.22, 1.94, -0.02];
  const isSeated = posture === "seated";
  const effectiveShowDesk = show3DDesk && isSeated;
  const effectiveShowChair = isSeated;
  const isDesklessKegel = isSeated && exercise === "kegel" && !effectiveShowDesk;
  const stageAssemblyPos: [number, number, number] = isDesklessKegel ? KEGEL_ASSEMBLY_POS : ASSEMBLY_POS;
  const stageBaseYaw = isDesklessKegel ? KEGEL_ASSEMBLY_YAW : BASE_ASSEMBLY_YAW;
  const charCenterPos: [number, number, number] = isSeated ? stageAssemblyPos : [0, 0, 0];
  const charYaw = isSeated ? stageBaseYaw + userYaw : userYaw;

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
    <div style={{ position: "absolute", left: 0, bottom: 0, width, height, zIndex: 3 }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows
        dpr={[1, 2]}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        camera={{ position: [0.08, 1.38, 4.95], fov: 36, near: 0.1, far: 40 }}
        style={{ width, height, display: "block" }}
      >
        <OfficeCameraRig floatY={cameraFloatY} posture={posture} isDesklessKegel={isDesklessKegel} />

        {/* 盲盒影棚三点布光 + 左青右橙双色轮廓光 */}
        <ambientLight intensity={0.78} color="#F1F5F9" />
        <hemisphereLight args={["#E0F2FE", "#3B2F52", 0.82]} />
        <directionalLight
          position={[3.4, 5.6, 5.2]}
          intensity={1.75}
          color="#FFF7ED"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-bias={-0.0004}
          shadow-radius={4}
        />
        <directionalLight position={[-4.0, 2.6, 1.2]} intensity={1.05} color={primaryColor} />
        <directionalLight position={[4.0, 2.6, 1.0]} intensity={0.95} color={secondaryColor} />
        <directionalLight position={[0, 3.0, -4.5]} intensity={0.65} color="#CBD5E1" />

        {/* 透明阴影接收地面（完全透出底层流光影棚地面渐变！） */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0.18]} receiveShadow>
          <planeGeometry args={[12, 12]} />
          <shadowMaterial transparent opacity={0.42} />
        </mesh>

        {isSeated ? (
          <group position={stageAssemblyPos} rotation={[0, stageBaseYaw, 0]}>
            <OfficeDesk3D
              showDesk={effectiveShowDesk}
              showChair={effectiveShowChair}
              showArmrests={!isDesklessKegel}
              seatTopY={0.34}
              deskTopY={0.69}
              beatPulse={pose.beatPulse}
              level={currentLevel}
            />
          </group>
        ) : null}

        <GlbRiggedCharacter
          modelSrc={modelSrc}
          exercise={exercise}
          timeSec={particleTimeSec}
          pose={pose}
          poseMode={poseMode}
          posture={posture}
          squatDepth={squatDepth}
          seatedHandsOnLap={isSeated && !effectiveShowDesk}
          ankleAxis={ankleAxis}
          swapLeftRightFeet={swapLeftRightFeet}
          scale={glbScale}
          offsetY={glbOffsetY}
          rotationYRad={charYaw}
          position={charCenterPos}
          debugRig={debugRig}
          onRigReady={handleRigReady}
        />

        {exercise === "ankle" ? (
          <>
            <FootBeatRing3D position={cyanPos} color={primaryColor} lift={pose.leftFootLift} hitPulse={pose.leftHitPulse} />
            <FootBeatRing3D position={orangePos} color={secondaryColor} lift={pose.rightFootLift} hitPulse={pose.rightHitPulse} />
          </>
        ) : null}

        {exercise === "neck" ? <NeckHalo3D position={neckPos} pose={pose} /> : null}
        {exercise === "kegel" ? <KegelAura3D position={corePos} pose={pose} timeSec={particleTimeSec} /> : null}

        {showMusicNotes ? (
          <FloatingMusicNotes3D timeSec={particleTimeSec} basePos={headTopPos} c1={primaryColor} c2={secondaryColor} />
        ) : null}

        {isOutro ? <OutroConfetti3D timeSec={outroTimeSec} basePos={headTopPos} /> : null}
      </ThreeCanvas>

      {/* 漫画感打工人内心 OS 气泡（第 0 帧封面 + 正片搞笑金句 + 老板警报反转） */}
      {!isOutro && thoughtBubble ? (
        <ComicThoughtBubble
          text={thoughtBubble}
          variant={bubbleVariant}
          accentColor={primaryColor}
          topPx={218}
          leftPx={56}
          timeSec={particleTimeSec}
        />
      ) : null}

      {/* 左侧悬浮磨砂提示框（与 2.5D 模式位置和风格完全一致） */}
      {!isIntro && !isOutro ? (
        <div
          style={{
            position: "absolute",
            left: 48,
            top: 1400 - (1920 - height),
            padding: "14px 22px",
            borderRadius: 20,
            background:
              "linear-gradient(180deg, rgba(44, 58, 92, 0.72) 0%, rgba(28, 38, 68, 0.84) 100%)",
            border: "1.5px solid rgba(148, 210, 255, 0.52)",
            boxShadow: `0 12px 30px rgba(0,0,0,0.42), 0 0 22px ${promptGlow}, inset 0 1px 0 rgba(255,255,255,0.18)`,
            backdropFilter: "blur(12px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 12,
            pointerEvents: "none",
          }}
        >
          <span
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: "#FFFFFF",
              letterSpacing: 0.8,
              whiteSpace: "nowrap",
              fontFamily: HUD_FONT_FAMILY,
              textShadow: "0 2px 8px rgba(0,0,0,0.4)",
            }}
          >
            {promptText}
          </span>
        </div>
      ) : null}

      {/* 可选骨骼调试面板 */}
      {debugRig && rigReport ? (
        <div
          style={{
            position: "absolute",
            left: 108,
            top: 228,
            maxWidth: 460,
            padding: "10px 14px",
            borderRadius: 12,
            background: "rgba(2, 6, 23, 0.86)",
            border: "1px solid rgba(56, 189, 248, 0.55)",
            color: "#E2E8F0",
            fontSize: 15,
            lineHeight: 1.45,
            fontFamily: "monospace",
            zIndex: 20,
            pointerEvents: "none",
          }}
        >
          <div style={{ color: "#38BDF8", fontWeight: 700, marginBottom: 4 }}>
            RIG DEBUG ({rigReport.allBoneNames.length} bones)
          </div>
          <div>Neck: {rigReport.matchedBones.neck ?? "—"} | Head: {rigReport.matchedBones.head ?? "—"}</div>
          <div>L-Foot: {rigReport.matchedBones.leftFoot ?? "—"} | R-Foot: {rigReport.matchedBones.rightFoot ?? "—"}</div>
          <div>Spine: {rigReport.matchedBones.spine ?? "—"} | Hips: {rigReport.matchedBones.hips ?? "—"}</div>
          <div>Morphs: {rigReport.morphTargetNames.length ? rigReport.morphTargetNames.join(", ") : "(none)"}</div>
        </div>
      ) : null}
    </div>
  );
};

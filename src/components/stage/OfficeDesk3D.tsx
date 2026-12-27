import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { LevelNumber } from "../../exercises/types";

export type OfficeDesk3DProps = {
  showDesk?: boolean;
  showChair?: boolean;
  showArmrests?: boolean;
  seatTopY?: number; // 椅面顶面高度（贴合 Q 版角色坐姿臀底）
  deskTopY?: number; // 桌面顶面高度（贴合 Q 版角色坐姿肘/前臂高度）
  beatPulse?: number; // 0~1 重拍弹跳
  level?: LevelNumber;
};

const COMEDY_FONT = "'Microsoft YaHei', 'Noto Sans SC', 'PingFang SC', sans-serif";

function makeStickyTexture(bg: string, line1: string, line2: string, accent: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // 顶部胶带微暗阴影条
  ctx.fillStyle = "rgba(0,0,0,0.08)";
  ctx.fillRect(0, 0, 256, 30);

  // 边角折痕高光
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 256, 10);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#1E293B";
  ctx.font = `900 58px ${COMEDY_FONT}`;
  ctx.fillText(line1, 128, 106);
  ctx.font = `900 52px ${COMEDY_FONT}`;
  ctx.fillText(line2, 128, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeLaptopStickerTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#38BDF8";
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 112);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#38BDF8";
  ctx.font = `900 54px ${COMEDY_FONT}`;
  ctx.fillText("摸鱼Pro", 128, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeCoffeeMugTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, 512, 256);

  // 咖啡棕腰封底带
  ctx.fillStyle = "#78350F";
  ctx.fillRect(0, 56, 512, 144);
  ctx.fillStyle = "#D97706";
  ctx.fillRect(0, 52, 512, 8);
  ctx.fillRect(0, 196, 512, 8);

  // 文字居中于 u=0.5（配合杯身旋转 Math.PI + 0.58 精确正对镜头）
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#FEF3C7";
  ctx.font = `900 44px ${COMEDY_FONT}`;
  ctx.fillText("续命美式", 256, 108);
  ctx.fillStyle = "#FDE047";
  ctx.font = `900 32px ${COMEDY_FONT}`;
  ctx.fillText("班味超标", 256, 160);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export const OfficeDesk3D: React.FC<OfficeDesk3DProps> = ({
  showDesk = true,
  showChair = true,
  showArmrests = true,
  seatTopY = 0.34,
  deskTopY = 0.69,
  beatPulse = 0,
  level = 1,
}) => {
  const geoms = useMemo(
    () => ({
      tableTop: new RoundedBoxGeometry(1.78, 0.044, 0.62, 4, 0.015),
      deskMat: new RoundedBoxGeometry(0.52, 0.008, 0.32, 2, 0.004),
      laptopBase: new RoundedBoxGeometry(0.38, 0.016, 0.25, 3, 0.007),
      laptopLid: new RoundedBoxGeometry(0.38, 0.25, 0.013, 3, 0.006),
      folderTall: new RoundedBoxGeometry(0.052, 0.24, 0.19, 2, 0.007),
      folderMid: new RoundedBoxGeometry(0.05, 0.21, 0.18, 2, 0.007),
      notepad: new RoundedBoxGeometry(0.18, 0.02, 0.13, 2, 0.005),
      chairSeat: new RoundedBoxGeometry(0.52, 0.074, 0.48, 4, 0.032),
      chairBack: new RoundedBoxGeometry(0.48, 0.56, 0.074, 4, 0.034),
      armPad: new RoundedBoxGeometry(0.066, 0.032, 0.26, 3, 0.014),
    }),
    [],
  );

  const textures = useMemo(() => {
    const stickyYellow = makeStickyTexture("#FDE68A", "准点", "下班!", "#F59E0B");
    const stickyBlue = makeStickyTexture("#93C5FD", "PPT", "终稿v99", "#3B82F6");
    const laptopBadge = makeLaptopStickerTexture();
    const coffeeMug = makeCoffeeMugTexture();
    return { stickyYellow, stickyBlue, laptopBadge, coffeeMug };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geoms).forEach((g) => g.dispose());
      Object.values(textures).forEach((t) => t?.dispose());
    };
  }, [geoms, textures]);

  const mugBounceY = level >= 2 ? beatPulse * (level === 3 ? 0.018 : 0.008) : 0;
  const plantBounceY = level >= 2 ? beatPulse * (level === 3 ? 0.014 : 0.006) : 0;
  const plantRockZ = level >= 2 ? Math.sin(beatPulse * Math.PI) * (level === 3 ? 0.055 : 0.025) : 0;

  const legXs = [-0.82, 0.82];
  const deskZ = 0.56;
  const topY = deskTopY - 0.022;
  const seatCenterY = seatTopY - 0.037;
  const stemHeight = Math.max(0.14, seatCenterY - 0.09);
  const wheelAngles = [0, 1, 2, 3, 4].map((i) => (i * Math.PI * 2) / 5 + 0.35);

  return (
    <group name="OfficeDesk3DAssembly">
      {showDesk ? (
        <group name="ModernWhiteDesk">
          {/* 桌面 */}
          <mesh geometry={geoms.tableTop} position={[0, topY, deskZ]} castShadow receiveShadow>
            <meshStandardMaterial color="#ECEEF3" roughness={0.44} metalness={0.05} />
          </mesh>
          {/* 桌底横梁 */}
          <mesh position={[0, topY - 0.062, deskZ - 0.14]} castShadow>
            <boxGeometry args={[1.6, 0.03, 0.03]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.45} metalness={0.35} />
          </mesh>
          {/* 左右桌腿与底脚 */}
          {legXs.map((lx, idx) => (
            <group key={idx} position={[lx, 0, deskZ]}>
              <mesh position={[0, topY / 2 - 0.01, 0.04]} castShadow receiveShadow>
                <boxGeometry args={[0.052, topY - 0.04, 0.066]} />
                <meshStandardMaterial color="#DCE2EC" roughness={0.38} metalness={0.28} />
              </mesh>
              <mesh position={[0, 0.022, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.072, 0.044, 0.52]} />
                <meshStandardMaterial color="#E2E8F0" roughness={0.38} metalness={0.22} />
              </mesh>
            </group>
          ))}
          {/* 桌垫 */}
          <mesh geometry={geoms.deskMat} position={[-0.06, topY + 0.026, deskZ - 0.04]} receiveShadow>
            <meshStandardMaterial color="#CBD5E1" roughness={0.85} metalness={0} />
          </mesh>
          {/* 银色笔记本 + 便利贴 */}
          <group position={[-0.04, topY + 0.034, deskZ + 0.03]}>
            <mesh geometry={geoms.laptopBase} castShadow receiveShadow>
              <meshStandardMaterial color="#CFD6E2" roughness={0.28} metalness={0.68} />
            </mesh>
            <group position={[0, 0.122, 0.12]} rotation={[0.14, 0, 0]}>
              <mesh geometry={geoms.laptopLid} castShadow receiveShadow>
                <meshStandardMaterial color="#DFE5EF" roughness={0.26} metalness={0.62} />
              </mesh>
              <mesh position={[-0.098, -0.012, 0.0085]} rotation={[0, 0, 0.06]}>
                <planeGeometry args={[0.088, 0.092]} />
                <meshStandardMaterial
                  color={textures.stickyYellow ? "#FFFFFF" : "#FDE68A"}
                  map={textures.stickyYellow ?? undefined}
                  roughness={0.78}
                />
              </mesh>
              <mesh position={[0.102, 0.016, 0.0085]} rotation={[0, 0, -0.05]}>
                <planeGeometry args={[0.084, 0.088]} />
                <meshStandardMaterial
                  color={textures.stickyBlue ? "#FFFFFF" : "#93C5FD"}
                  map={textures.stickyBlue ?? undefined}
                  roughness={0.78}
                />
              </mesh>
              <mesh position={[0.0, 0.078, 0.0088]}>
                <planeGeometry args={[0.125, 0.062]} />
                <meshStandardMaterial
                  color={textures.laptopBadge ? "#FFFFFF" : "#0F172A"}
                  map={textures.laptopBadge ?? undefined}
                  roughness={0.48}
                />
              </mesh>
            </group>
          </group>
          {/* 文件夹组 */}
          <group position={[0.62, topY + 0.022, deskZ + 0.05]}>
            {[
              { x: -0.084, color: "#334155", g: geoms.folderTall },
              { x: -0.026, color: "#0D9488", g: geoms.folderMid },
              { x: 0.03, color: "#64748B", g: geoms.folderTall },
              { x: 0.086, color: "#FB923C", g: geoms.folderMid },
            ].map((f, i) => (
              <mesh key={i} geometry={f.g} position={[f.x, i % 2 === 0 ? 0.12 : 0.105, 0]} castShadow receiveShadow>
                <meshStandardMaterial color={f.color} roughness={0.58} metalness={0.05} />
              </mesh>
            ))}
            <mesh geometry={geoms.notepad} position={[0.12, 0.011, -0.16]} rotation={[0, -0.14, 0]} castShadow receiveShadow>
              <meshStandardMaterial color="#F8FAFC" roughness={0.72} />
            </mesh>
          </group>
          {/* 续命美式咖啡杯（LV.02+ 随重拍微弹） */}
          <group position={[0.24, topY + 0.022 + mugBounceY, deskZ - 0.09]} rotation={[0, Math.PI + 0.58, 0]}>
            <mesh position={[0, 0.056, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.048, 0.041, 0.112, 28]} />
              <meshStandardMaterial
                color="#FFFFFF"
                map={textures.coffeeMug ?? undefined}
                roughness={0.30}
                metalness={0.04}
              />
            </mesh>
          </group>
          {/* 绿植盆栽（LV.02+ 随重拍轻摇） */}
          <group position={[-0.58, topY + 0.022 + plantBounceY, deskZ + 0.04]} rotation={[0, 0, plantRockZ]}>
            <mesh position={[0, 0.052, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.064, 0.048, 0.104, 24]} />
              <meshStandardMaterial color="#F1F5F9" roughness={0.34} />
            </mesh>
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const ang = (i * Math.PI * 2) / 6;
              return (
                <mesh
                  key={i}
                  position={[Math.cos(ang) * 0.034, 0.126, Math.sin(ang) * 0.034]}
                  rotation={[Math.sin(ang) * 0.48, -ang, -Math.cos(ang) * 0.48]}
                  scale={[1.12, 0.5, 0.7]}
                  castShadow
                >
                  <sphereGeometry args={[0.04, 12, 10]} />
                  <meshStandardMaterial color={i % 2 === 0 ? "#4ADE80" : "#22C55E"} roughness={0.55} />
                </mesh>
              );
            })}
          </group>
        </group>
      ) : null}

      {showChair ? (
        <group name="ErgonomicSwivelChair" position={[0, 0, -0.10]}>
          {/* 椅垫（顶面高度 = seatTopY） */}
          <mesh geometry={geoms.chairSeat} position={[0, seatCenterY, 0.02]} castShadow receiveShadow>
            <meshStandardMaterial color="#334155" roughness={0.68} metalness={0.08} />
          </mesh>
          {/* 椅背 */}
          <mesh
            geometry={geoms.chairBack}
            position={[0, seatTopY + 0.28, -0.22]}
            rotation={[-0.12, 0, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#2A3446" roughness={0.66} metalness={0.12} />
          </mesh>
          {/* 左右扶手（提肛无桌斜侧模式下可隐藏，让骨盆与大腿轮廓更干净） */}
          {showArmrests
            ? [-0.27, 0.27].map((ax, i) => (
                <group key={i} position={[ax, seatCenterY, 0.02]}>
                  <mesh position={[0, 0.11, -0.04]} castShadow>
                    <boxGeometry args={[0.03, 0.2, 0.042]} />
                    <meshStandardMaterial color="#1E293B" roughness={0.4} metalness={0.55} />
                  </mesh>
                  <mesh geometry={geoms.armPad} position={[0, 0.21, 0.02]} castShadow>
                    <meshStandardMaterial color="#3B4558" roughness={0.6} metalness={0.1} />
                  </mesh>
                </group>
              ))
            : null}
          {/* 气压棒 */}
          <mesh position={[0, 0.09 + stemHeight / 2, 0]} castShadow>
            <cylinderGeometry args={[0.032, 0.036, stemHeight, 18]} />
            <meshStandardMaterial color="#1E293B" roughness={0.32} metalness={0.78} />
          </mesh>
          {/* 五星脚轮 */}
          {wheelAngles.map((ang, i) => {
            const len = 0.28;
            const wx = Math.cos(ang) * len;
            const wz = Math.sin(ang) * len;
            return (
              <group key={i}>
                <mesh position={[wx * 0.5, 0.085, wz * 0.5]} rotation={[0, -ang, 0.12]} castShadow>
                  <boxGeometry args={[len, 0.026, 0.032]} />
                  <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.52} />
                </mesh>
                <mesh position={[wx, 0.03, wz]} rotation={[Math.PI / 2, 0, -ang]} castShadow>
                  <cylinderGeometry args={[0.03, 0.03, 0.022, 14]} />
                  <meshStandardMaterial color="#0F172A" roughness={0.75} metalness={0.15} />
                </mesh>
              </group>
            );
          })}
        </group>
      ) : null}
    </group>
  );
};

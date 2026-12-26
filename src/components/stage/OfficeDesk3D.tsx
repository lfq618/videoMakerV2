import React, { useEffect, useMemo } from "react";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type OfficeDesk3DProps = {
  showDesk?: boolean;
  showChair?: boolean;
  showArmrests?: boolean;
  seatTopY?: number; // 椅面顶面高度（贴合 Q 版角色坐姿臀底）
  deskTopY?: number; // 桌面顶面高度（贴合 Q 版角色坐姿肘/前臂高度）
};

export const OfficeDesk3D: React.FC<OfficeDesk3DProps> = ({
  showDesk = true,
  showChair = true,
  showArmrests = true,
  seatTopY = 0.34,
  deskTopY = 0.69,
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

  useEffect(() => {
    return () => {
      Object.values(geoms).forEach((g) => g.dispose());
    };
  }, [geoms]);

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
              <mesh position={[-0.095, -0.01, 0.0085]} rotation={[0, 0, 0.06]}>
                <planeGeometry args={[0.062, 0.066]} />
                <meshStandardMaterial color="#FDE68A" roughness={0.78} />
              </mesh>
              <mesh position={[0.098, 0.016, 0.0085]} rotation={[0, 0, -0.05]}>
                <planeGeometry args={[0.058, 0.062]} />
                <meshStandardMaterial color="#93C5FD" roughness={0.78} />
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
          {/* 咖啡杯 */}
          <group position={[0.24, topY + 0.022, deskZ - 0.09]}>
            <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.042, 0.036, 0.1, 24]} />
              <meshStandardMaterial color="#F8FAFC" roughness={0.28} metalness={0.04} />
            </mesh>
          </group>
          {/* 绿植盆栽 */}
          <group position={[-0.58, topY + 0.022, deskZ + 0.04]}>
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

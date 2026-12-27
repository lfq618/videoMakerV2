import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { continueRender, delayRender, staticFile } from "remotion";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { CharacterPose, CharacterPosture, ExerciseId } from "../../exercises/types";

export type AnkleAxisOption = "x" | "-x" | "z" | "-z";
export type GlbPoseMode = "seated-baked" | "auto-sit-from-standing";

export type RigRole =
  | "hips"
  | "spine"
  | "spine1"
  | "chest"
  | "neck"
  | "head"
  | "leftShoulder"
  | "rightShoulder"
  | "leftUpLeg"
  | "rightUpLeg"
  | "leftLeg"
  | "rightLeg"
  | "leftFoot"
  | "rightFoot"
  | "leftToeBase"
  | "rightToeBase"
  | "leftUpperArm"
  | "rightUpperArm"
  | "leftForeArm"
  | "rightForeArm"
  | "leftHand"
  | "rightHand";

export type RigAnchorsAndReport = {
  cyanFootWorldPos: [number, number, number];
  orangeFootWorldPos: [number, number, number];
  cyanFootDir: [number, number, number];
  orangeFootDir: [number, number, number];
  neckWorldPos: [number, number, number];
  coreWorldPos: [number, number, number];
  headTopWorldPos: [number, number, number];
  seatedHipHeight: number;
  seatedFootZ: number;
  matchedBones: Record<RigRole, string | null>;
  allBoneNames: string[];
  morphTargetNames: string[];
};

export type GlbRiggedCharacterProps = {
  modelSrc: string;
  exercise?: ExerciseId;
  timeSec?: number;
  pose: CharacterPose;
  poseMode?: GlbPoseMode;
  posture?: CharacterPosture;
  squatDepth?: number; // 0..1 when posture === "squat"
  seatedHandsOnLap?: boolean;
  ankleAxis?: AnkleAxisOption;
  swapLeftRightFeet?: boolean;
  scale?: number;
  offsetY?: number;
  rotationYRad?: number;
  position?: [number, number, number];
  debugRig?: boolean;
  onRigReady?: (report: RigAnchorsAndReport) => void;
};

type ExprTexKey = "tired" | "blink" | "focused" | "effort" | "happy" | "relieved";
const EXPR_TEX_KEYS: ExprTexKey[] = ["tired", "blink", "focused", "effort", "happy", "relieved"];
const exprTexCache = new Map<string, Promise<Record<ExprTexKey, THREE.Texture>>>();

function loadExpressionTexturesCached(): Promise<Record<ExprTexKey, THREE.Texture>> {
  const cacheKey = "hunyuan-office-girl-expr-v1";
  const existing = exprTexCache.get(cacheKey);
  if (existing) return existing;

  const loader = new THREE.TextureLoader();
  const promise = Promise.all(
    EXPR_TEX_KEYS.map(
      (k) =>
        new Promise<[ExprTexKey, THREE.Texture]>((resolve, reject) => {
          loader.load(
            staticFile(`models/expressions/expr-${k}.jpg`),
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = 4;
              tex.flipY = true;
              tex.needsUpdate = true;
              resolve([k, tex]);
            },
            undefined,
            reject,
          );
        }),
    ),
  ).then((entries) => Object.fromEntries(entries) as Record<ExprTexKey, THREE.Texture>);

  exprTexCache.set(cacheKey, promise);
  return promise;
}

/** 轻量 3D 情绪挂件（同步至 Head 骨骼归一化坐标，随转头/点头/深蹲无缝跟随） */
const HeadEmotionFX: React.FC<{
  pose: CharacterPose;
  exercise?: ExerciseId;
  timeSec: number;
}> = ({ pose, exercise, timeSec }) => {
  const expr = pose.expression;
  const isTired = expr === "tired";
  const isFocusedOrEffort = expr === "focused" || expr === "effort";
  const isHappy = expr === "happy" || expr === "relieved";
  const isBossAlert = pose.isBossAlert;
  const isStraining = !isBossAlert && pose.strainShake > 0.35;
  const isKegelRelax = exercise === "kegel" && pose.kegelPhase === "relax" && pose.outroProgress < 0.1 && !isBossAlert;

  // 4-point star helper geometry via rotated boxes
  const renderStar = (pos: [number, number, number], s: number, color: string, op: number) => (
    <group position={pos} scale={[s, s, s]}>
      <mesh>
        <boxGeometry args={[0.022, 0.09, 0.012]} />
        <meshBasicMaterial color={color} transparent opacity={op} depthWrite={false} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <boxGeometry args={[0.022, 0.09, 0.012]} />
        <meshBasicMaterial color={color} transparent opacity={op} depthWrite={false} />
      </mesh>
    </group>
  );

  const renderSweatdrop = (pos: [number, number, number], scaleMult = 1, key?: string) => (
    <group key={key} position={pos} rotation={[0, 0, -0.18]} scale={[scaleMult, scaleMult, scaleMult]}>
      <mesh scale={[0.78, 1.28, 0.75]}>
        <sphereGeometry args={[0.038, 14, 12]} />
        <meshStandardMaterial
          color="#7DD3FC"
          emissive="#38BDF8"
          emissiveIntensity={0.5}
          roughness={0.18}
          transparent
          opacity={0.94}
        />
      </mesh>
      <mesh position={[-0.009, 0.018, 0.022]}>
        <sphereGeometry args={[0.011, 8, 8]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.92} />
      </mesh>
    </group>
  );

  return (
    <group name="HeadEmotionFX">
      {/* 老板路过警报：头顶鲜红惊叹号 ! + 紧张冷汗 */}
      {isBossAlert ? (
        <>
          <group
            position={[0.35, 0.22 + Math.abs(Math.sin(timeSec * 14)) * 0.025, 0.16]}
            scale={[1 + Math.sin(timeSec * 18) * 0.12, 1 + Math.sin(timeSec * 18) * 0.12, 1]}
          >
            <mesh position={[0, 0.075, 0]}>
              <boxGeometry args={[0.044, 0.15, 0.028]} />
              <meshStandardMaterial color="#EF4444" emissive="#EF4444" emissiveIntensity={1.1} />
            </mesh>
            <mesh position={[0, -0.045, 0]}>
              <sphereGeometry args={[0.028, 12, 12]} />
              <meshStandardMaterial color="#EF4444" emissive="#EF4444" emissiveIntensity={1.1} />
            </mesh>
          </group>
          {renderSweatdrop([0.25, 0.06 - ((timeSec * 2.2) % 0.05), 0.23], 1.1)}
        </>
      ) : null}

      {/* LV.01 疲惫：左侧太阳穴轻晃冰蓝小汗滴（+X 避开眼罩边缘，正/斜侧视角均清晰可见） */}
      {isTired && !isBossAlert
        ? renderSweatdrop([0.25, 0.06 - Math.abs(Math.sin(timeSec * 1.9)) * 0.028, 0.23], 1.0)
        : null}

      {/* 长按憋力发抖：双侧狂冒冷汗 */}
      {isStraining ? (
        <>
          {renderSweatdrop([0.26, 0.08 - ((timeSec * 1.8) % 0.06), 0.23], 0.92, "s1")}
          {renderSweatdrop([-0.25, 0.10 - (((timeSec + 0.4) * 1.6) % 0.06), 0.21], 0.85, "s2")}
        </>
      ) : null}

      {/* LV.02 专注 / effort 发力：眼罩两侧跃动金橙星芒 */}
      {isFocusedOrEffort && !isBossAlert ? (
        <>
          {renderStar(
            [0.27, 0.34, 0.16],
            0.78 + pose.effortIntensity * 0.38 + pose.beatPulse * 0.18,
            pose.effortIntensity > 0.55 ? "#FB923C" : "#FDE047",
            0.72 + pose.beatPulse * 0.28,
          )}
          {renderStar(
            [-0.28, 0.28, 0.14],
            0.56 + pose.effortIntensity * 0.30 + pose.beatPulse * 0.16,
            "#FDE047",
            0.64 + pose.beatPulse * 0.28,
          )}
        </>
      ) : null}

      {/* LV.03 happy / 片尾 relieved：头顶两侧粉金/青色闪烁星星 */}
      {isHappy ? (
        <>
          {renderStar(
            [-0.29, 0.38 + Math.sin(timeSec * 3.8) * 0.02, 0.15],
            0.78 + pose.beatPulse * 0.32,
            "#FDE047",
            0.85,
          )}
          {renderStar(
            [0.31, 0.35 + Math.cos(timeSec * 3.5) * 0.02, 0.14],
            0.68 + pose.beatPulse * 0.28,
            "#00E5C3",
            0.82,
          )}
          {renderStar(
            [0.02, 0.49 + Math.sin(timeSec * 4.2 + 1) * 0.018, 0.16],
            0.58 + pose.beatPulse * 0.25,
            "#F472B6",
            0.8,
          )}
        </>
      ) : null}

      {/* 提肛 relax 呼气：嘴前方轻飘柔和薄荷白小雾团 */}
      {isKegelRelax
        ? [0, 1, 2].map((i) => {
          const cyc = (timeSec * 0.72 + i * 0.33) % 1;
          const z = 0.26 + cyc * 0.24;
          const y = -0.10 + cyc * 0.065 + Math.sin(cyc * Math.PI * 2 + i) * 0.012;
          const x = (i - 1) * 0.02;
          const s = 0.58 + cyc * 0.88;
          const op = Math.sin(cyc * Math.PI) * 0.48;
          return (
            <mesh key={i} position={[x, y, z]} scale={[s, s * 0.82, s]}>
              <sphereGeometry args={[0.03, 12, 10]} />
              <meshBasicMaterial color="#D1FAE5" transparent opacity={op} depthWrite={false} />
            </mesh>
          );
        })
        : null}
    </group>
  );
};

type RestTransform = {
  quaternion: THREE.Quaternion;
  position: THREE.Vector3;
};

type PreparedRig = {
  normRoot: THREE.Group; // 归一化坐标系（+Y 上, +Z 正面, 脚底 y=0, 标准身高 ~1.88）
  modelRoot: THREE.Object3D;
  normScale: number;
  normOffsetY: number;
  facingFixY: number;
  bones: Partial<Record<RigRole, THREE.Bone>>;
  matchedBones: Record<RigRole, string | null>;
  allBoneNames: string[];
  restPose: Map<THREE.Bone, RestTransform>;
  restArmIsTPose: boolean;
  skinnedMeshes: THREE.SkinnedMesh[];
  morphMeshes: THREE.Mesh[];
  morphTargetNames: string[];
  skeletonHelper: THREE.SkeletonHelper;
  floorOffsetInModel: number; // bind pose minY in modelRoot-space (before normScale)
  hipsBindPosNorm: THREE.Vector3;
  headRestNormQInv: THREE.Quaternion;
  // 预设脚/头/颈/核心局部锚点（在 normRoot 空间下动态更新）
  localAnkleLeft: THREE.Vector3;
  localAnkleRight: THREE.Vector3;
  localNeck: THREE.Vector3;
  localCore: THREE.Vector3;
  localHeadTop: THREE.Vector3;
};

const TARGET_STANDING_HEIGHT = 1.88;
const DEG = Math.PI / 180;

const ROLE_PATTERNS: Record<RigRole, RegExp[]> = {
  hips: [/^hips?$/, /^pelvis$/],
  spine: [/^spine$/, /^spine0?0$/, /^torso$/],
  spine1: [/^spine0?1$/, /^midspine$/],
  chest: [/^upperchest$/, /^chest$/, /^spine0?2$/],
  neck: [/^neck\d*$/],
  head: [/^head$/],
  leftShoulder: [/^leftshoulder$/, /^clavicle[._-]?l$/, /^l[._-]?clavicle$/, /^shoulder[._-]?l$/],
  rightShoulder: [/^rightshoulder$/, /^clavicle[._-]?r$/, /^r[._-]?clavicle$/, /^shoulder[._-]?r$/],
  leftUpLeg: [/^leftupleg$/, /^thigh[._-]?l$/, /^l[._-]?thigh$/, /^leftthigh$/],
  rightUpLeg: [/^rightupleg$/, /^thigh[._-]?r$/, /^r[._-]?thigh$/, /^rightthigh$/],
  leftLeg: [/^leftleg$/, /^calf[._-]?l$/, /^shin[._-]?l$/, /^leftshin$/, /^l[._-]?calf$/],
  rightLeg: [/^rightleg$/, /^calf[._-]?r$/, /^shin[._-]?r$/, /^rightshin$/, /^r[._-]?calf$/],
  leftFoot: [/^leftfoot$/, /^foot[._-]?l$/, /^l[._-]?foot$/, /^ankle[._-]?l$/, /^leftankle$/],
  rightFoot: [/^rightfoot$/, /^foot[._-]?r$/, /^r[._-]?foot$/, /^ankle[._-]?r$/, /^rightankle$/],
  leftToeBase: [/^lefttoebase$/, /^lefttoe$/, /^ball[._-]?l$/, /^toe[._-]?l$/, /^l[._-]?toe$/],
  rightToeBase: [/^righttoebase$/, /^righttoe$/, /^ball[._-]?r$/, /^toe[._-]?r$/, /^r[._-]?toe$/],
  leftUpperArm: [/^leftarm$/, /^leftupperarm$/, /^upperarm[._-]?l$/, /^arm[._-]?l$/],
  rightUpperArm: [/^rightarm$/, /^rightupperarm$/, /^upperarm[._-]?r$/, /^arm[._-]?r$/],
  leftForeArm: [/^leftforearm$/, /^forearm[._-]?l$/, /^lowerarm[._-]?l$/],
  rightForeArm: [/^rightforearm$/, /^forearm[._-]?r$/, /^lowerarm[._-]?r$/],
  leftHand: [/^lefthand$/, /^hand[._-]?l$/, /^l[._-]?hand$/],
  rightHand: [/^righthand$/, /^hand[._-]?r$/, /^r[._-]?hand$/],
};

function normalizeBoneName(name: string): string {
  return name
    .toLowerCase()
    .replace(/^mixamorig\d*[:_.-]?/, "")
    .replace(/^armature[:_.-]?/, "")
    .replace(/^bip\d*[:_.-]?/, "")
    .replace(/\s+/g, "");
}

const assetCache = new Map<string, Promise<THREE.Object3D>>();

function load3DAssetCached(url: string): Promise<THREE.Object3D> {
  const existing = assetCache.get(url);
  if (existing) return existing;

  const isFbx = url.toLowerCase().split("?")[0].endsWith(".fbx");
  const promise = isFbx
    ? fetch(url)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
          return res.arrayBuffer();
        })
        .then((buf) => {
          const loader = new FBXLoader();
          const origWarn = console.warn;
          // 静音混元 FBX 材质中 Three.js 不支持的 ShininessExponent/ReflectionFactor 无害警告
          console.warn = (...args: unknown[]) => {
            const first = typeof args[0] === "string" ? args[0] : "";
            const second = typeof args[1] === "string" ? args[1] : "";
            if (
              first.includes("THREE.FBXLoader") &&
              /ShininessExponent|ReflectionFactor/i.test(`${first} ${second}`)
            ) {
              return;
            }
            origWarn(...args);
          };
          try {
            return loader.parse(buf, "");
          } finally {
            console.warn = origWarn;
          }
        })
    : new Promise<THREE.Object3D>((resolve, reject) => {
        const loader = new GLTFLoader();
        loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
      });
  assetCache.set(url, promise);
  return promise;
}

/** 将 FBX Phong 材质升级为柔和盲盒质感 PBR MeshStandardMaterial，保留贴图并校正 sRGB */
function upgradeMaterialForStudio(mat: THREE.Material): THREE.Material {
  if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    const std = mat as THREE.MeshStandardMaterial;
    if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
    std.roughness = Math.max(std.roughness ?? 0.6, 0.56);
    std.metalness = Math.min(std.metalness ?? 0.04, 0.08);
    std.needsUpdate = true;
    return std;
  }

  const phong = mat as THREE.MeshPhongMaterial;
  const map = phong.map ?? null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.needsUpdate = true;
  }
  const std = new THREE.MeshStandardMaterial({
    name: phong.name,
    color: map ? new THREE.Color("#FFFFFF") : phong.color?.clone() ?? new THREE.Color("#FFFFFF"),
    map,
    normalMap: phong.normalMap ?? null,
    roughness: 0.62,
    metalness: 0.03,
    transparent: phong.transparent,
    opacity: phong.opacity,
    side: THREE.DoubleSide,
  });
  return std;
}

function prepareRigFromAsset(sourceObj: THREE.Object3D): PreparedRig {
  const modelRoot = SkeletonUtils.clone(sourceObj);
  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  const morphMeshes: THREE.Mesh[] = [];
  const morphNamesSet = new Set<string>();
  const allBones: THREE.Bone[] = [];
  const boneSet = new Set<THREE.Bone>();

  modelRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      const b = obj as THREE.Bone;
      if (!boneSet.has(b)) {
        boneSet.add(b);
        allBones.push(b);
      }
    }
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(upgradeMaterialForStudio);
      } else if (mesh.material) {
        mesh.material = upgradeMaterialForStudio(mesh.material);
      }

      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = mesh as THREE.SkinnedMesh;
        skinnedMeshes.push(sm);
        if (sm.skeleton) {
          for (const b of sm.skeleton.bones) {
            if (!boneSet.has(b)) {
              boneSet.add(b);
              allBones.push(b);
            }
          }
        }
      }

      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        morphMeshes.push(mesh);
        for (const name of Object.keys(mesh.morphTargetDictionary)) {
          morphNamesSet.add(name);
        }
      }
    }
  });

  // 自动匹配骨骼角色（兼容 Hunyuan hy-3d-rigging / Mixamo / UniRig）
  const bones: Partial<Record<RigRole, THREE.Bone>> = {};
  const matchedBones = {} as Record<RigRole, string | null>;
  (Object.keys(ROLE_PATTERNS) as RigRole[]).forEach((role) => {
    const patterns = ROLE_PATTERNS[role];
    const found = allBones.find((b) => patterns.some((re) => re.test(normalizeBoneName(b.name))));
    bones[role] = found;
    matchedBones[role] = found ? found.name : null;
  });

  modelRoot.updateMatrixWorld(true);

  // 为无内置 BlendShape 的单网格人脸合成轻量程序化微形变（cheekPuff / smileLift）
  // 使用 morphTargetsRelative = true（纯增量偏移），未命中顶点天然保持 0 偏移，杜绝全身塌缩
  if (morphMeshes.length === 0 && skinnedMeshes.length > 0 && bones.head) {
    const sm = skinnedMeshes[0];
    const geom = sm.geometry;
    const posAttr = geom.attributes.position;
    if (posAttr && posAttr.count > 0) {
      const mw = sm.matrixWorld.clone();
      const mwInv = mw.clone().invert();
      const originInv = new THREE.Vector3(0, 0, 0).applyMatrix4(mwInv);
      const nCount = posAttr.count;
      const cheekArr = new Float32Array(nCount * 3);
      const smileArr = new Float32Array(nCount * 3);
      const vLocal = new THREE.Vector3();
      const vWorld = new THREE.Vector3();
      const dWorld = new THREE.Vector3();
      const dLocal = new THREE.Vector3();

      let cheekHits = 0;
      let smileHits = 0;
      for (let i = 0; i < nCount; i++) {
        vLocal.fromBufferAttribute(posAttr, i);
        vWorld.copy(vLocal).applyMatrix4(mw);
        if (vWorld.y < 110 || vWorld.y > 132 || vWorld.z < 4) continue;

        // 双颊鼓腮 cheekPuff（围绕左右脸颊柔和向外/向前微膨 ~0.75cm）
        const dl = Math.hypot((vWorld.x - 11.5) / 4.8, (vWorld.y - 120.5) / 4.4, (vWorld.z - 8.5) / 5.5);
        const dr = Math.hypot((vWorld.x + 11.5) / 4.8, (vWorld.y - 120.5) / 4.4, (vWorld.z - 8.5) / 5.5);
        const wCheek = Math.max(Math.exp(-dl * dl * 1.4), Math.exp(-dr * dr * 1.4));
        if (wCheek > 0.04) {
          const sx = vWorld.x >= 0 ? 1 : -1;
          dWorld.set(sx * 0.55 * wCheek, 0.12 * wCheek, 0.72 * wCheek);
          dLocal.copy(dWorld).applyMatrix4(mwInv).sub(originInv);
          cheekArr[i * 3] = dLocal.x;
          cheekArr[i * 3 + 1] = dLocal.y;
          cheekArr[i * 3 + 2] = dLocal.z;
          cheekHits++;
        }

        // 嘴角上扬 smileLift（围绕嘴角柔和微抬 ~0.48cm）
        const ml = Math.hypot((vWorld.x - 4.2) / 2.8, (vWorld.y - 117.2) / 2.6, (vWorld.z - 11.0) / 4.0);
        const mr = Math.hypot((vWorld.x + 4.8) / 2.8, (vWorld.y - 117.2) / 2.6, (vWorld.z - 11.0) / 4.0);
        const wSmile = Math.max(Math.exp(-ml * ml * 1.5), Math.exp(-mr * mr * 1.5));
        if (wSmile > 0.04) {
          const sx = vWorld.x >= 0 ? 1 : -1;
          dWorld.set(sx * 0.22 * wSmile, 0.45 * wSmile, 0.20 * wSmile);
          dLocal.copy(dWorld).applyMatrix4(mwInv).sub(originInv);
          smileArr[i * 3] = dLocal.x;
          smileArr[i * 3 + 1] = dLocal.y;
          smileArr[i * 3 + 2] = dLocal.z;
          smileHits++;
        }
      }

      if (cheekHits > 0 || smileHits > 0) {
        const clonedGeom = geom.clone();
        clonedGeom.morphAttributes.position = [
          new THREE.BufferAttribute(cheekArr, 3),
          new THREE.BufferAttribute(smileArr, 3),
        ];
        clonedGeom.morphTargetsRelative = true;
        sm.geometry = clonedGeom;
        sm.updateMorphTargets();
        sm.morphTargetDictionary = { cheekPuff: 0, smileLift: 1 };
        sm.morphTargetInfluences = [0, 0];
        morphMeshes.push(sm);
        morphNamesSet.add("cheekPuff");
        morphNamesSet.add("smileLift");
      }
    }
  }
  const restPose = new Map<THREE.Bone, RestTransform>();
  for (const b of allBones) {
    restPose.set(b, { quaternion: b.quaternion.clone(), position: b.position.clone() });
  }

  // 计算归一化缩放与脚底贴地偏移（自动适配 cm 级 FBX 与 m 级 GLB）
  const rawBox = new THREE.Box3().setFromObject(modelRoot);
  const rawHeight = Math.max(1e-4, rawBox.max.y - rawBox.min.y);
  const normScale = TARGET_STANDING_HEIGHT / rawHeight;
  const floorOffsetInModel = rawBox.min.y;
  const normOffsetY = -rawBox.min.y * normScale;

  // 自动检测正面朝向（脚尖 Z 相对于脚踝 Z；目标面朝 +Z）
  let facingFixY = 0;
  if (bones.leftFoot && bones.leftToeBase) {
    const footW = new THREE.Vector3();
    const toeW = new THREE.Vector3();
    bones.leftFoot.getWorldPosition(footW);
    bones.leftToeBase.getWorldPosition(toeW);
    if (toeW.z - footW.z < -0.01) {
      facingFixY = Math.PI;
    }
  }

  // 检测 bind pose 手臂是 T-pose（接近水平）还是 A-pose（下斜 ~35°）
  let restArmIsTPose = false;
  if (bones.leftUpperArm && bones.leftForeArm) {
    const ua = new THREE.Vector3();
    const fa = new THREE.Vector3();
    bones.leftUpperArm.getWorldPosition(ua);
    bones.leftForeArm.getWorldPosition(fa);
    const armDir = fa.sub(ua).normalize();
    restArmIsTPose = Math.abs(armDir.y) < 0.25;
  }

  // 组装归一化根组 normRoot
  const normRoot = new THREE.Group();
  normRoot.name = "NormalizedRigRoot";
  modelRoot.scale.setScalar(normScale);
  modelRoot.position.set(0, normOffsetY, 0);
  modelRoot.rotation.set(0, facingFixY, 0);
  normRoot.add(modelRoot);
  normRoot.updateMatrixWorld(true);

  const readNorm = (b: THREE.Bone | undefined, fallback: THREE.Vector3) => {
    if (!b) return fallback.clone();
    const v = new THREE.Vector3();
    b.getWorldPosition(v);
    normRoot.worldToLocal(v);
    return v;
  };

  const hipsBindPosNorm = readNorm(bones.hips, new THREE.Vector3(0, 0.72, 0));
  const headRestNormQInv = new THREE.Quaternion();
  if (bones.head) {
    const normQInv = new THREE.Quaternion();
    normRoot.getWorldQuaternion(normQInv).invert();
    bones.head.getWorldQuaternion(headRestNormQInv);
    headRestNormQInv.premultiply(normQInv).invert();
  }
  const localAnkleLeft = readNorm(bones.leftFoot, new THREE.Vector3(0.11, 0, 0.05));
  const localAnkleRight = readNorm(bones.rightFoot, new THREE.Vector3(-0.11, 0, 0.05));
  localAnkleLeft.y = 0;
  localAnkleRight.y = 0;
  const localNeck = readNorm(bones.neck, new THREE.Vector3(0, 1.36, 0));
  const localCore = readNorm(bones.hips, new THREE.Vector3(0, 0.72, 0));
  const localHeadTop = new THREE.Vector3(0, TARGET_STANDING_HEIGHT, 0);

  return {
    normRoot,
    modelRoot,
    normScale,
    normOffsetY,
    facingFixY,
    bones,
    matchedBones,
    allBoneNames: allBones.map((b) => b.name),
    restPose,
    restArmIsTPose,
    skinnedMeshes,
    morphMeshes,
    morphTargetNames: Array.from(morphNamesSet),
    skeletonHelper: new THREE.SkeletonHelper(modelRoot),
    floorOffsetInModel,
    hipsBindPosNorm,
    headRestNormQInv,
    localAnkleLeft,
    localAnkleRight,
    localNeck,
    localCore,
    localHeadTop,
  };
}

/**
 * 确定性 3D 骨骼蒙皮角色驱动（兼容 Hunyuan3D .fbx 与 .glb/.gltf）
 * - 使用角色空间（normRoot）父子解耦四元数旋转，彻底杜绝骨轴不一致导致的扭曲
 * - 支持三种灵活自然全身姿态：seated（坐立办公椅）/ standing（自然站立）/ squat（连续深蹲 squatDepth 0..1）
 * - 自动双脚贴地锁（auto foot-to-floor grounding），严格零 useFrame()
 */
export const GlbRiggedCharacter: React.FC<GlbRiggedCharacterProps> = ({
  modelSrc,
  exercise,
  timeSec = 0,
  pose,
  poseMode = "auto-sit-from-standing",
  posture = "seated",
  squatDepth = 0,
  seatedHandsOnLap = false,
  swapLeftRightFeet = true,
  scale = 1,
  offsetY = 0,
  rotationYRad = 0,
  position = [0, 0, 0],
  debugRig = false,
  onRigReady,
}) => {
  const url = staticFile(modelSrc);
  const useExprAtlases = modelSrc.toLowerCase().includes("office-girl-hunyuan-rigged");
  const [rig, setRig] = useState<PreparedRig | null>(null);
  const [exprTextures, setExprTextures] = useState<Record<ExprTexKey, THREE.Texture> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const fxGroupRef = useRef<THREE.Group | null>(null);

  const delayHandleRef = useRef<number | null>(null);
  const continuedUrlRef = useRef<string | null>(null);
  if (delayHandleRef.current === null && continuedUrlRef.current !== url) {
    delayHandleRef.current = delayRender(`Loading 3D rig: ${modelSrc}`, { timeoutInMilliseconds: 45000 });
  }

  useEffect(() => {
    let active = true;
    const finish = () => {
      if (delayHandleRef.current !== null) {
        continueRender(delayHandleRef.current);
        delayHandleRef.current = null;
        continuedUrlRef.current = url;
      }
    };

    const texPromise = useExprAtlases ? loadExpressionTexturesCached() : Promise.resolve(null);
    Promise.all([load3DAssetCached(url), texPromise])
      .then(([obj, texMap]) => {
        if (!active) return;
        setRig(prepareRigFromAsset(obj));
        setExprTextures(texMap);
        setLoadError(null);
        finish();
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        console.error("[GlbRiggedCharacter] Load error:", modelSrc, err);
        finish();
      });

    return () => {
      active = false;
    };
  }, [url, modelSrc, useExprAtlases]);

  useEffect(() => {
    return () => {
      if (rig?.skeletonHelper) {
        rig.skeletonHelper.geometry.dispose();
        const mat = rig.skeletonHelper.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    };
  }, [rig]);

  const scratch = useMemo(
    () => ({
      q: new THREE.Quaternion(),
      parentQ: new THREE.Quaternion(),
      parentQInv: new THREE.Quaternion(),
      rootQInv: new THREE.Quaternion(),
      localDelta: new THREE.Quaternion(),
      euler: new THREE.Euler(0, 0, 0, "XYZ"),
      v: new THREE.Vector3(),
      v2: new THREE.Vector3(),
      rootMatInv: new THREE.Matrix4(),
      axisX: new THREE.Vector3(1, 0, 0),
      axisY: new THREE.Vector3(0, 1, 0),
      axisZ: new THREE.Vector3(0, 0, 1),
    }),
    [],
  );

  // 每帧确定性姿态解算 + 实时锚点汇报
  useLayoutEffect(() => {
    if (!rig) return;
    const { normRoot, bones, restPose, restArmIsTPose, skinnedMeshes, morphMeshes, normScale } = rig;

    // 1. 严格还原 Bind Pose，消除跨帧累积误差
    restPose.forEach((tf, bone) => {
      bone.quaternion.copy(tf.quaternion);
      bone.position.copy(tf.position);
    });
    normRoot.updateMatrixWorld(true);

    // 获取 normRoot 的逆世界旋转，将旋转精确定义在角色空间（+X=左, +Y=上, +Z=正前方）
    const getRootSpaceQuat = (obj: THREE.Object3D, out: THREE.Quaternion) => {
      obj.getWorldQuaternion(out);
      normRoot.getWorldQuaternion(scratch.rootQInv).invert();
      out.premultiply(scratch.rootQInv);
      return out;
    };

    const getNormPos = (bone: THREE.Bone | undefined, out: THREE.Vector3): THREE.Vector3 => {
      if (!bone) return out.set(0, 0, 0);
      bone.getWorldPosition(out);
      return normRoot.worldToLocal(out);
    };

    /**
     * 在角色空间（normRoot）围绕指定轴旋转骨骼，完全无视模型自带的任意局部骨轴方向！
     *  - +X（左）：负角前屈/上抬（大腿前抬、脚尖勾起、手臂前伸、仰头）；正角后伸/下弯（小腿向后折、低头）
     *  - +Y（上）：正角左转
     *  - +Z（前）：正角逆时针（左臂向下收、右臂外展、左倾头）
     */
    const rotateCharSpace = (bone: THREE.Bone | undefined, ax: number, ay: number, az: number, angleRad: number) => {
      if (!bone || Math.abs(angleRad) < 1e-6) return;
      normRoot.updateMatrixWorld(true);
      const axis = scratch.v.set(ax, ay, az).normalize();
      scratch.q.setFromAxisAngle(axis, angleRad);
      if (bone.parent) {
        getRootSpaceQuat(bone.parent, scratch.parentQ);
      } else {
        scratch.parentQ.identity();
      }
      scratch.parentQInv.copy(scratch.parentQ).invert();
      // R_local_new = P^-1 * Q_char * P * R_local_old
      scratch.localDelta.copy(scratch.parentQInv).multiply(scratch.q).multiply(scratch.parentQ);
      bone.quaternion.premultiply(scratch.localDelta);
      bone.updateMatrixWorld(true);
    };

    const shiftHipsCharY = (deltaNormY: number) => {
      const hips = bones.hips;
      if (!hips || Math.abs(deltaNormY) < 1e-6) return;
      normRoot.updateMatrixWorld(true);
      // 将角色空间位移 (0, deltaNormY, 0) 转换为 hips.parent 局部空间位移
      const curPos = new THREE.Vector3();
      hips.getWorldPosition(curPos);
      const deltaWorld = new THREE.Vector3(0, deltaNormY, 0);
      normRoot.getWorldQuaternion(scratch.q);
      deltaWorld.applyQuaternion(scratch.q);
      const targetWorld = curPos.clone().add(deltaWorld);
      if (hips.parent) {
        hips.parent.worldToLocal(targetWorld);
        hips.position.copy(targetWorld);
      } else {
        hips.position.y += deltaNormY / Math.max(1e-4, normScale);
      }
      normRoot.updateMatrixWorld(true);
    };

    // 记录原始双脚接地最低高度（用于精确贴地锁）
    const restFootMinY = Math.min(
      getNormPos(bones.leftToeBase, scratch.v).y,
      getNormPos(bones.rightToeBase, scratch.v2).y,
    );

    const effectivePosture: CharacterPosture =
      poseMode === "seated-baked" ? "standing" : posture;

    // 片尾欢呼权重：平滑卸载姿态手臂旋转，避免与欢呼举臂叠加产生糖果纸拧转与袖口撕裂
    const cheer = Math.max(0, Math.min(1, pose.outroProgress));
    const postureArmWeight = 1 - cheer;

    // 手臂基准下垂角（T-pose 需要向下放 ~68°；A-pose 只需放 ~26°）
    const armDropDeg = restArmIsTPose ? 66 : 24;

    if (effectivePosture === "standing") {
      // ── 自然站立（放松双臂、微屈双膝、呼吸韵律） ──
      if (postureArmWeight > 0.001) {
        rotateCharSpace(bones.leftShoulder, 0, 0, 1, -6 * postureArmWeight * DEG);
        rotateCharSpace(bones.rightShoulder, 0, 0, 1, 6 * postureArmWeight * DEG);
        rotateCharSpace(bones.leftUpperArm, 0, 0, 1, -armDropDeg * postureArmWeight * DEG);
        rotateCharSpace(bones.rightUpperArm, 0, 0, 1, armDropDeg * postureArmWeight * DEG);
        rotateCharSpace(bones.leftUpperArm, 1, 0, 0, -6 * postureArmWeight * DEG);
        rotateCharSpace(bones.rightUpperArm, 1, 0, 0, -6 * postureArmWeight * DEG);
        rotateCharSpace(bones.leftForeArm, 1, 0, 0, -14 * postureArmWeight * DEG);
        rotateCharSpace(bones.rightForeArm, 1, 0, 0, -14 * postureArmWeight * DEG);
      }

      rotateCharSpace(bones.leftUpLeg, 1, 0, 0, -3 * DEG);
      rotateCharSpace(bones.rightUpLeg, 1, 0, 0, -3 * DEG);
      rotateCharSpace(bones.leftLeg, 1, 0, 0, 6 * DEG);
      rotateCharSpace(bones.rightLeg, 1, 0, 0, 6 * DEG);
    } else if (effectivePosture === "seated") {
      // ── 自然坐立在办公椅上（大腿前平放、小腿垂直、双脚踏地、双手前放在桌面键盘区） ──
      rotateCharSpace(bones.leftUpLeg, 1, 0, 0, -86 * DEG);
      rotateCharSpace(bones.rightUpLeg, 1, 0, 0, -86 * DEG);
      // 轻微自然外八，防止大腿内侧穿模
      rotateCharSpace(bones.leftUpLeg, 0, 0, 1, 5 * DEG);
      rotateCharSpace(bones.rightUpLeg, 0, 0, 1, -5 * DEG);
      rotateCharSpace(bones.leftLeg, 1, 0, 0, 84 * DEG);
      rotateCharSpace(bones.rightLeg, 1, 0, 0, 84 * DEG);
      // 轻微回正脚掌
      rotateCharSpace(bones.leftFoot, 1, 0, 0, 2 * DEG);
      rotateCharSpace(bones.rightFoot, 1, 0, 0, 2 * DEG);
      // 脊柱微前倾专注办公
      rotateCharSpace(bones.spine, 1, 0, 0, 3 * DEG);
      // 坐姿手臂：有桌前放键盘区；无桌提肛模式自然轻放大腿/膝盖上（大臂保持低位无拉伸）
      if (postureArmWeight > 0.001) {
        if (seatedHandsOnLap) {
          // 双手内收下垂轻放在大腿面上（+X 正角将前伸前臂向下压贴大腿，±Y 内收至膝上）
          rotateCharSpace(bones.leftShoulder, 0, 0, 1, -6 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightShoulder, 0, 0, 1, 6 * postureArmWeight * DEG);
          rotateCharSpace(bones.leftUpperArm, 0, 1, 0, -20 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 0, 1, 0, 20 * postureArmWeight * DEG);
          rotateCharSpace(bones.leftUpperArm, 0, 0, 1, -(armDropDeg - 1) * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 0, 0, 1, (armDropDeg - 1) * postureArmWeight * DEG);
          rotateCharSpace(bones.leftUpperArm, 1, 0, 0, 10 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 1, 0, 0, 10 * postureArmWeight * DEG);
          rotateCharSpace(bones.leftForeArm, 0, 1, 0, -34 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightForeArm, 0, 1, 0, 34 * postureArmWeight * DEG);
          rotateCharSpace(bones.leftForeArm, 1, 0, 0, 14 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightForeArm, 1, 0, 0, 14 * postureArmWeight * DEG);
        } else {
          rotateCharSpace(bones.leftShoulder, 0, 0, 1, -6 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightShoulder, 0, 0, 1, 6 * postureArmWeight * DEG);
          rotateCharSpace(bones.leftUpperArm, 0, 1, 0, -52 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 0, 1, 0, 52 * postureArmWeight * DEG);
          rotateCharSpace(bones.leftUpperArm, 0, 0, 1, -(armDropDeg - 18) * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 0, 0, 1, (armDropDeg - 18) * postureArmWeight * DEG);
          rotateCharSpace(bones.leftUpperArm, 1, 0, 0, 12 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 1, 0, 0, 12 * postureArmWeight * DEG);
          rotateCharSpace(bones.leftForeArm, 0, 1, 0, -28 * postureArmWeight * DEG);
          rotateCharSpace(bones.rightForeArm, 0, 1, 0, 28 * postureArmWeight * DEG);
          // 假装敲键盘律动（老板路过时疯狂敲键；LV.02/03 轻快敲击）
          const tType =
            pose.typingIntensity > 0.02
              ? Math.sin(timeSec * 24) * 5.2 * pose.typingIntensity * postureArmWeight
              : 0;
          const tShld =
            pose.typingIntensity > 0.02
              ? Math.sin(timeSec * 24) * 1.5 * pose.typingIntensity * postureArmWeight
              : 0;
          if (Math.abs(tShld) > 0.01) {
            rotateCharSpace(bones.leftShoulder, 0, 0, 1, tShld * DEG);
            rotateCharSpace(bones.rightShoulder, 0, 0, 1, tShld * DEG);
          }
          rotateCharSpace(bones.leftForeArm, 1, 0, 0, (-10 * postureArmWeight + tType) * DEG);
          rotateCharSpace(bones.rightForeArm, 1, 0, 0, (-10 * postureArmWeight - tType) * DEG);
        }
      }
    } else {
      // ── 自然蹲下 / 连续深蹲（d ∈ [0, 1]，默认传 0 时取完整深蹲 1.0） ──
      const d = squatDepth > 0.001 ? Math.min(1, Math.max(0, squatDepth)) : 1.0;

      // 骨盆与上身自然前倾保持重心在脚掌中轴
      rotateCharSpace(bones.hips, 1, 0, 0, 12 * d * DEG);
      rotateCharSpace(bones.spine, 1, 0, 0, 14 * d * DEG);
      rotateCharSpace(bones.spine1, 1, 0, 0, 8 * d * DEG);
      // 颈/头补偿抬头看向前方
      rotateCharSpace(bones.neck, 1, 0, 0, -12 * d * DEG);
      rotateCharSpace(bones.head, 1, 0, 0, -10 * d * DEG);

      // 髋屈曲 + 自然膝外展，膝盖顺脚尖方向外开不内扣
      rotateCharSpace(bones.leftUpLeg, 1, 0, 0, -104 * d * DEG);
      rotateCharSpace(bones.rightUpLeg, 1, 0, 0, -104 * d * DEG);
      rotateCharSpace(bones.leftUpLeg, 0, 0, 1, 14 * d * DEG);
      rotateCharSpace(bones.rightUpLeg, 0, 0, 1, -14 * d * DEG);
      rotateCharSpace(bones.leftUpLeg, 0, 1, 0, 10 * d * DEG);
      rotateCharSpace(bones.rightUpLeg, 0, 1, 0, -10 * d * DEG);

      // 屈膝
      rotateCharSpace(bones.leftLeg, 1, 0, 0, 114 * d * DEG);
      rotateCharSpace(bones.rightLeg, 1, 0, 0, 114 * d * DEG);
      // 踝背屈保持脚跟贴地
      rotateCharSpace(bones.leftFoot, 1, 0, 0, -22 * d * DEG);
      rotateCharSpace(bones.rightFoot, 1, 0, 0, -22 * d * DEG);

      // 双臂前平举配重平衡（从自然垂臂 d=0 平滑过渡至正前平举 d=1）
      if (postureArmWeight > 0.001) {
        rotateCharSpace(bones.leftShoulder, 0, 0, 1, -4 * (1 - d) * postureArmWeight * DEG);
        rotateCharSpace(bones.rightShoulder, 0, 0, 1, 4 * (1 - d) * postureArmWeight * DEG);
        if (restArmIsTPose) {
          // 先绕 +Y 向正前方挥臂（左负右正），再按 d 控制下垂角
          rotateCharSpace(bones.leftUpperArm, 0, 1, 0, -(18 + 60 * d) * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 0, 1, 0, (18 + 60 * d) * postureArmWeight * DEG);
          rotateCharSpace(bones.leftUpperArm, 0, 0, 1, -(armDropDeg * (1 - d) + 10 * d) * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 0, 0, 1, (armDropDeg * (1 - d) + 10 * d) * postureArmWeight * DEG);
          rotateCharSpace(bones.leftForeArm, 0, 1, 0, -(10 + 10 * d) * postureArmWeight * DEG);
          rotateCharSpace(bones.rightForeArm, 0, 1, 0, (10 + 10 * d) * postureArmWeight * DEG);
        } else {
          rotateCharSpace(bones.leftUpperArm, 0, 0, 1, -(armDropDeg * (1 - d)) * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 0, 0, 1, (armDropDeg * (1 - d)) * postureArmWeight * DEG);
          rotateCharSpace(bones.leftUpperArm, 1, 0, 0, (-8 - 70 * d) * postureArmWeight * DEG);
          rotateCharSpace(bones.rightUpperArm, 1, 0, 0, (-8 - 70 * d) * postureArmWeight * DEG);
          rotateCharSpace(bones.leftForeArm, 1, 0, 0, (-12 - 14 * d) * postureArmWeight * DEG);
          rotateCharSpace(bones.rightForeArm, 1, 0, 0, (-12 - 14 * d) * postureArmWeight * DEG);
        }
      }
    }

    // 2. 自动脚底贴地锁（无论 seated / standing / squat 哪一档，双脚鞋底严格落回 y=0.0！）
    const posedFootMinY = Math.min(
      getNormPos(bones.leftToeBase, scratch.v).y,
      getNormPos(bones.rightToeBase, scratch.v2).y,
    );
    const groundDeltaY = restFootMinY - posedFootMinY;
    shiftHipsCharY(groundDeltaY);

    // 3. 叠加运动韵律：呼吸 + 提肛核心挺拔（略微增强幅值，斜侧 55° 视角清晰可见收紧/放松起伏）
    const bobSigned = (pose.headBob - 0.5) * 2;
    if (pose.spineLift > 0.001) {
      shiftHipsCharY(pose.spineLift * 0.024);
    }
    rotateCharSpace(bones.spine, 1, 0, 0, bobSigned * 1.4 * DEG - pose.spineLift * 6.0 * DEG);
    rotateCharSpace(bones.chest ?? bones.spine1, 1, 0, 0, bobSigned * 1.1 * DEG - pose.spineLift * 4.5 * DEG);

    // 4. 叠加脚尖勾脚动画（-X 轴旋转使前脚掌自然上翘）
    const anatLeftLift = swapLeftRightFeet ? pose.rightFootLift : pose.leftFootLift;
    const anatRightLift = swapLeftRightFeet ? pose.leftFootLift : pose.rightFootLift;
    const anatLeftRad = swapLeftRightFeet ? pose.rightAnkleRad : pose.leftAnkleRad;
    const anatRightRad = swapLeftRightFeet ? pose.leftAnkleRad : pose.rightAnkleRad;

    rotateCharSpace(bones.leftFoot, 1, 0, 0, -anatLeftRad * 0.92);
    rotateCharSpace(bones.rightFoot, 1, 0, 0, -anatRightRad * 0.92);
    rotateCharSpace(bones.leftToeBase, 1, 0, 0, -anatLeftLift * 14 * DEG);
    rotateCharSpace(bones.rightToeBase, 1, 0, 0, -anatRightLift * 14 * DEG);

    // 5. 叠加颈部三轴拉伸动画（58% 颈椎 + 42% 头部）+ 随重拍俏皮摆头（颈部拉伸模式为 0）+ 长按憋力微颤
    const roll = pose.neckRollRad;
    const pitch = -pose.neckPitchRad; // 负角仰头，正角低头
    const yaw = pose.neckYawRad;
    const groove = pose.headGrooveRad ?? 0;
    const tremor =
      pose.strainShake > 0.05
        ? Math.sin(timeSec * 44) * 1.4 * pose.strainShake * DEG
        : 0;
    if (Math.abs(tremor) > 1e-5) {
      rotateCharSpace(bones.chest ?? bones.spine1, 0, 0, 1, tremor * 0.65);
    }
    if (bones.neck) {
      rotateCharSpace(bones.neck, 0, 0, 1, roll * 0.58 + groove * 0.45);
      rotateCharSpace(bones.neck, 1, 0, 0, pitch * 0.55 + bobSigned * 1.1 * DEG);
      rotateCharSpace(bones.neck, 0, 1, 0, yaw * 0.5 + groove * 0.18);
      rotateCharSpace(bones.head, 0, 0, 1, roll * 0.42 + groove * 0.55 + tremor);
      rotateCharSpace(bones.head, 1, 0, 0, pitch * 0.45 + bobSigned * 1.8 * DEG);
      rotateCharSpace(bones.head, 0, 1, 0, yaw * 0.5 + groove * 0.22);
    } else {
      rotateCharSpace(bones.head, 0, 0, 1, roll + groove + tremor);
      rotateCharSpace(bones.head, 1, 0, 0, pitch + bobSigned * 2.5 * DEG);
      rotateCharSpace(bones.head, 0, 1, 0, yaw + groove * 0.35);
    }

    // 6. 片尾结算欢呼（低肘 W 字开心欢呼：大臂保持在原始 A-Pose 无拉伸安全区，前臂自然上折至脸颊两侧）
    if (cheer > 0.001) {
      const upperZDeg = restArmIsTPose ? -30 : 4; // 保持大臂在水平线下方 ~30°，彻底杜绝短袖拉丝变形
      // 大臂轻度前展并保持低肘自然角（不强抬锁骨）
      rotateCharSpace(bones.leftUpperArm, 0, 1, 0, -20 * cheer * DEG);
      rotateCharSpace(bones.rightUpperArm, 0, 1, 0, 20 * cheer * DEG);
      rotateCharSpace(bones.leftUpperArm, 0, 0, 1, upperZDeg * cheer * DEG);
      rotateCharSpace(bones.rightUpperArm, 0, 0, 1, -upperZDeg * cheer * DEG);
      // 前臂于肘关节向上折起 ~98°，双手自然举在脸颊两侧形成可爱 W 字欢呼
      rotateCharSpace(bones.leftForeArm, 0, 0, 1, 98 * cheer * DEG);
      rotateCharSpace(bones.rightForeArm, 0, 0, 1, -98 * cheer * DEG);
      rotateCharSpace(bones.leftForeArm, 0, 1, 0, -10 * cheer * DEG);
      rotateCharSpace(bones.rightForeArm, 0, 1, 0, 10 * cheer * DEG);
    }

    // 7. 动态脸部表情贴图切换（自动眨眼 + 等级/发力切换，仅在引用变更时更新）
    if (exprTextures) {
      const exprKey: ExprTexKey =
        pose.blinkWeight > 0.45 &&
          pose.expression !== "happy" &&
          pose.expression !== "relieved" &&
          pose.expression !== "effort"
          ? "blink"
          : pose.expression === "happy" ||
            pose.expression === "relieved" ||
            pose.expression === "effort" ||
            pose.expression === "focused"
            ? pose.expression
            : "tired";
      const nextTex = exprTextures[exprKey];
      for (const sm of skinnedMeshes) {
        const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std && std.isMeshStandardMaterial && std.map !== nextTex) {
            std.map = nextTex;
            std.needsUpdate = true;
          }
        }
      }
    }

    // 7b. 表情微形变权重（内置 BlendShape 或程序化 cheekPuff / smileLift）
    const smileWeight =
      pose.expression === "relieved" ? 1.0 : pose.expression === "happy" ? 0.75 : 0.0;
    const focusWeight = pose.expression === "focused" ? 1.0 : 0.0;
    const cheekWeight = Math.min(1, Math.max(pose.effortIntensity * 0.85, pose.kegelTension * 0.55));
    for (const mesh of morphMeshes) {
      const dict = mesh.morphTargetDictionary;
      const infl = mesh.morphTargetInfluences;
      if (!dict || !infl) continue;
      for (const [key, idx] of Object.entries(dict)) {
        const k = key.toLowerCase();
        if (k.includes("smile") || k.includes("happy")) infl[idx] = smileWeight;
        else if (k.includes("cheek")) infl[idx] = cheekWeight;
        else if (k.includes("focus") || k.includes("browdown")) infl[idx] = focusWeight;
      }
    }

    normRoot.updateMatrixWorld(true);
    for (const sm of skinnedMeshes) {
      if (sm.skeleton) sm.skeleton.update();
    }

    // 同步头部 3D 情绪挂件至 Head 骨骼归一化坐标（精确跟随 spine/neck/head 全部旋转增量）
    if (fxGroupRef.current && bones.head) {
      const hp = getNormPos(bones.head, scratch.v);
      fxGroupRef.current.position.copy(hp);
      getRootSpaceQuat(bones.head, scratch.q);
      fxGroupRef.current.quaternion.copy(scratch.q).multiply(rig.headRestNormQInv);
    }

    // 8. 回传当前实时世界锚点（用于脚底光环、颈环、核心光波与椅面匹配）
    if (onRigReady) {
      const tmpMat = new THREE.Matrix4().compose(
        new THREE.Vector3(position[0], position[1] + offsetY, position[2]),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationYRad),
        new THREE.Vector3(scale, scale, scale),
      );
      const worldForward = new THREE.Vector3(0, 0, 1)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), rotationYRad)
        .normalize();

      const lToe = getNormPos(bones.leftToeBase ?? bones.leftFoot, new THREE.Vector3(0.11, 0, 0.08));
      const rToe = getNormPos(bones.rightToeBase ?? bones.rightFoot, new THREE.Vector3(-0.11, 0, 0.08));
      lToe.y = 0;
      rToe.y = 0;

      const neckN = getNormPos(bones.neck, new THREE.Vector3(0, 1.36, 0));
      const coreN = getNormPos(bones.hips, new THREE.Vector3(0, 0.42, 0));
      const headTopN = getNormPos(bones.head, new THREE.Vector3(0, 1.5, 0));
      headTopN.y += 0.34;

      const anatLW = lToe.clone().applyMatrix4(tmpMat);
      const anatRW = rToe.clone().applyMatrix4(tmpMat);
      const neckW = neckN.clone().applyMatrix4(tmpMat);
      const coreW = coreN.clone().applyMatrix4(tmpMat);
      const headTopW = headTopN.clone().applyMatrix4(tmpMat);

      const cyanW = swapLeftRightFeet ? anatRW : anatLW;
      const orangeW = swapLeftRightFeet ? anatLW : anatRW;

      onRigReady({
        cyanFootWorldPos: [cyanW.x, Math.max(0, cyanW.y), cyanW.z],
        orangeFootWorldPos: [orangeW.x, Math.max(0, orangeW.y), orangeW.z],
        cyanFootDir: [worldForward.x, 0, worldForward.z],
        orangeFootDir: [worldForward.x, 0, worldForward.z],
        neckWorldPos: [neckW.x, neckW.y, neckW.z],
        coreWorldPos: [coreW.x, coreW.y, coreW.z],
        headTopWorldPos: [headTopW.x, headTopW.y, headTopW.z],
        seatedHipHeight: Math.max(0.28, coreN.y),
        seatedFootZ: (lToe.z + rToe.z) * 0.5,
        matchedBones: rig.matchedBones,
        allBoneNames: rig.allBoneNames,
        morphTargetNames: rig.morphTargetNames,
      });
    }
  }, [
    rig,
    exprTextures,
    pose,
    poseMode,
    posture,
    squatDepth,
    seatedHandsOnLap,
    scale,
    offsetY,
    rotationYRad,
    position,
    swapLeftRightFeet,
    onRigReady,
    scratch,
  ]);

  if (loadError || !rig) return null;

  return (
    <group
      ref={groupRef}
      name="GlbRiggedCharacterRoot"
      position={[position[0], position[1] + offsetY, position[2]]}
      rotation={[0, rotationYRad, 0]}
      scale={[scale, scale, scale]}
    >
      <primitive object={rig.normRoot} />
      <group ref={fxGroupRef}>
        <HeadEmotionFX pose={pose} exercise={exercise} timeSec={timeSec} />
      </group>
      {debugRig ? <primitive object={rig.skeletonHelper} /> : null}
    </group>
  );
};

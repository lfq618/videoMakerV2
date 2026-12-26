import { PlatformType } from "../exercises/types";

export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
export const VIDEO_FPS = 60;

/** 3D/2.5D 舞台高度（从底部向上占据 y = 960..1920，与 y = 384..1110 HUD 精准衔接） */
export const STAGE_HEIGHT = 960;

export type PlatformTimingPreset = {
  platform: PlatformType;
  introFrames: number;
  outroFrames: number;
  audioTrimBeforeFrames: number;
};

export const PLATFORM_TIMING: Record<PlatformType, PlatformTimingPreset> = {
  douyin: {
    platform: "douyin",
    introFrames: 180, // 3.0s 痛点钩子 + 倒计时
    outroFrames: 300, // 5.0s 打卡结算页
    audioTrimBeforeFrames: 0,
  },
  shorts: {
    platform: "shorts",
    introFrames: 108, // 1.8s 极速开打
    outroFrames: 150, // 2.5s 紧凑结算页
    audioTrimBeforeFrames: 72,
  },
};

export const HUD_FONT_FAMILY =
  "'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";

export const LEFT_CYAN = "#00E5C3";
export const RIGHT_ORANGE = "#FF7A2F";
export const SKY_BLUE = "#38BDF8";
export const SOFT_VIOLET = "#A78BFA";
export const ROSE_PINK = "#F472B6";
export const MINT_GREEN = "#34D399";
export const GOLD_YELLOW = "#FDE047";

export function formatTimeMMSS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

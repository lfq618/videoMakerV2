import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { zColor } from "@remotion/zod-types";
import { z } from "zod";
import { HUD_FONT_FAMILY, VIDEO_HEIGHT, VIDEO_WIDTH } from "../data/presets";
import { getExercisePlugin } from "../exercises/registry";
import { ExerciseIdSchema } from "../exercises/types";

export const WorkoutCoverSchema = z.object({
  exercise: ExerciseIdSchema,
  badgeText: z.string(),
  titleLine1: z.string(),
  titleLine2: z.string(),
  subtitle: z.string(),
  primaryColor: zColor(),
  secondaryColor: zColor(),
});

export type WorkoutCoverProps = z.infer<typeof WorkoutCoverSchema>;

export const WorkoutCoverStill: React.FC<WorkoutCoverProps> = ({
  exercise,
  badgeText,
  titleLine1,
  titleLine2,
  subtitle,
  primaryColor,
  secondaryColor,
}) => {
  const plugin = getExercisePlugin(exercise);
  const sprite =
    exercise === "neck"
      ? "assets/office-girl-v2/expr-relieved.png"
      : exercise === "kegel"
        ? "assets/office-girl-v2/expr-happy.png"
        : "assets/office-girl-v2/body-full.png";

  return (
    <AbsoluteFill
      style={{
        width: VIDEO_WIDTH,
        height: VIDEO_HEIGHT,
        background:
          "linear-gradient(180deg, #070B19 0%, #0F1736 45%, #171B3E 80%, #0A0E22 100%)",
        fontFamily: HUD_FONT_FAMILY,
        color: "#F8FAFC",
        alignItems: "center",
        justifyContent: "flex-start",
        paddingTop: 150,
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: -120,
          left: -160,
          width: 780,
          height: 780,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${primaryColor}33 0%, transparent 65%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 80,
          right: -180,
          width: 780,
          height: 780,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${secondaryColor}33 0%, transparent 65%)`,
        }}
      />

      <div
        style={{
          padding: "16px 40px",
          borderRadius: 999,
          background: `linear-gradient(135deg, ${secondaryColor} 0%, #F43F5E 100%)`,
          border: "3px solid #FEF08A",
          fontSize: 38,
          fontWeight: 900,
          letterSpacing: 2,
          marginBottom: 38,
          boxShadow: `0 16px 44px ${secondaryColor}66`,
        }}
      >
        {badgeText}
      </div>

      <div
        style={{
          fontSize: 112,
          fontWeight: 900,
          lineHeight: 1.08,
          textAlign: "center",
          textShadow: `0 0 36px ${primaryColor}66, 0 12px 32px rgba(0,0,0,0.65)`,
          letterSpacing: 4,
        }}
      >
        {titleLine1}
      </div>
      <div
        style={{
          fontSize: 96,
          fontWeight: 900,
          lineHeight: 1.12,
          textAlign: "center",
          color: primaryColor,
          textShadow: `0 0 42px ${primaryColor}88`,
          letterSpacing: 3,
          marginBottom: 24,
        }}
      >
        {titleLine2}
      </div>

      <div
        style={{
          fontSize: 34,
          fontWeight: 700,
          color: "#E2E8F0",
          letterSpacing: 2,
          padding: "10px 30px",
          borderRadius: 999,
          background: "rgba(15, 23, 42, 0.72)",
          border: `1.5px solid ${primaryColor}66`,
          marginBottom: 26,
        }}
      >
        {subtitle || plugin.nameZh}
      </div>

      <Img
        src={staticFile(sprite)}
        style={{
          height: 980,
          width: "auto",
          objectFit: "contain",
          filter: `drop-shadow(0 24px 48px rgba(0,0,0,0.62)) drop-shadow(0 0 38px ${primaryColor}44)`,
        }}
      />
    </AbsoluteFill>
  );
};

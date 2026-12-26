import React from "react";

export const SafeAreaOverlay: React.FC = () => {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 50,
        pointerEvents: "none",
        fontFamily: "sans-serif",
        fontSize: 22,
        fontWeight: 700,
        color: "#FCA5A5",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 185,
          background: "rgba(239, 68, 68, 0.16)",
          borderBottom: "2.5px dashed rgba(248, 113, 113, 0.9)",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          paddingBottom: 10,
          boxSizing: "border-box",
        }}
      >
        TOP SAFE AREA (0–185px)
      </div>
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 384,
          background: "rgba(239, 68, 68, 0.16)",
          borderTop: "2.5px dashed rgba(248, 113, 113, 0.9)",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          paddingTop: 10,
          boxSizing: "border-box",
        }}
      >
        BOTTOM 20% SAFE AREA (1536–1920px)
      </div>
      <div
        style={{
          position: "absolute",
          top: 185,
          bottom: 384,
          left: 0,
          width: 100,
          background: "rgba(239, 68, 68, 0.1)",
          borderRight: "2px dashed rgba(248, 113, 113, 0.7)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 185,
          bottom: 384,
          right: 0,
          width: 100,
          background: "rgba(239, 68, 68, 0.1)",
          borderLeft: "2px dashed rgba(248, 113, 113, 0.7)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 850,
          height: 686,
          right: 0,
          width: 150,
          background: "rgba(251, 191, 36, 0.14)",
          borderLeft: "2.5px dashed rgba(251, 191, 36, 0.85)",
          borderTop: "2.5px dashed rgba(251, 191, 36, 0.85)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#FDE68A",
          writingMode: "vertical-rl",
          letterSpacing: 3,
        }}
      >
        LIKE / COMMENT RAIL
      </div>
    </div>
  );
};

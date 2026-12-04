"use client";

import { useEffect, useId, useState } from "react";
import { DiagramViewport } from "./DiagramViewport";
import styles from "./MermaidDiagram.module.css";

// 블로그 배경 위에서 노드·선·라벨이 분명히 구분되도록 대비를 높인 팔레트
const sharedTheme = {
  fontSize: "18px",
  fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif",
};

const lightTheme = {
  ...sharedTheme,
  background: "#fafafa",
  primaryColor: "#dbeafe",
  primaryBorderColor: "#1d4ed8",
  primaryTextColor: "#0f172a",
  secondaryColor: "#fef3c7",
  secondaryBorderColor: "#b45309",
  secondaryTextColor: "#0f172a",
  tertiaryColor: "#f1f5f9",
  tertiaryBorderColor: "#475569",
  tertiaryTextColor: "#0f172a",
  lineColor: "#334155",
  textColor: "#0f172a",
  edgeLabelBackground: "#ffffff",
  clusterBkg: "#f8fafc",
  clusterBorder: "#94a3b8",
};

const darkTheme = {
  ...sharedTheme,
  darkMode: true,
  background: "#0a0a0a",
  primaryColor: "#1e3a8a",
  primaryBorderColor: "#93c5fd",
  primaryTextColor: "#f8fafc",
  secondaryColor: "#78350f",
  secondaryBorderColor: "#fcd34d",
  secondaryTextColor: "#f8fafc",
  tertiaryColor: "#1e293b",
  tertiaryBorderColor: "#94a3b8",
  tertiaryTextColor: "#f8fafc",
  lineColor: "#cbd5e1",
  textColor: "#f8fafc",
  edgeLabelBackground: "#1e293b",
  clusterBkg: "#111827",
  clusterBorder: "#475569",
};

export function MermaidDiagram({ chart }: { chart: string }) {
  const reactId = useId();
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const render = async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          themeVariables: media.matches ? darkTheme : lightTheme,
        });

        const diagramId = `mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
        const result = await mermaid.render(diagramId, chart);
        if (active) {
          setSvg(result.svg);
          setError("");
        }
      } catch (reason) {
        if (active) {
          setSvg("");
          setError(reason instanceof Error ? reason.message : "다이어그램을 렌더링하지 못했습니다.");
        }
      }
    };

    void render();
    media.addEventListener("change", render);
    return () => {
      active = false;
      media.removeEventListener("change", render);
    };
  }, [chart, reactId]);

  if (error) {
    return (
      <div className={`${styles.diagram} ${styles.error}`}>
        <p>Mermaid 다이어그램 오류: {error}</p>
        <pre>{chart}</pre>
      </div>
    );
  }

  return (
    <DiagramViewport label="Mermaid 다이어그램" loading={!svg}>
      {svg ? (
        <div className={styles.diagram} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <p className={styles.loading}>다이어그램을 불러오는 중…</p>
      )}
    </DiagramViewport>
  );
}

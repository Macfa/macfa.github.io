"use client";

import { useEffect, useId, useState } from "react";
import { DiagramViewport } from "./DiagramViewport";
import styles from "./MermaidDiagram.module.css";

// 노드: 검은 배경 + 흰 테두리 + 흰 글자 (라이트/다크 공통)
const nodeTheme = {
  fontSize: "18px",
  fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif",
  primaryColor: "#000000",
  primaryBorderColor: "#ffffff",
  primaryTextColor: "#ffffff",
  secondaryColor: "#000000",
  secondaryBorderColor: "#ffffff",
  secondaryTextColor: "#ffffff",
  tertiaryColor: "#000000",
  tertiaryBorderColor: "#ffffff",
  tertiaryTextColor: "#ffffff",
  mainBkg: "#000000",
  nodeBorder: "#ffffff",
  nodeTextColor: "#ffffff",
  clusterBkg: "#111111",
  clusterBorder: "#ffffff",
  titleColor: "#ffffff",
};

// 화살표 색만 배경에 맞춰 대비를 준다
const lightTheme = { ...nodeTheme, lineColor: "#111111", textColor: "#111111", edgeLabelBackground: "#000000" };
const darkTheme = { ...nodeTheme, darkMode: true, lineColor: "#ffffff", textColor: "#ffffff", edgeLabelBackground: "#000000" };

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

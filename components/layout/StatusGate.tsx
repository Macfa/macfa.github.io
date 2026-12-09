import { ImprovementPage } from "@/components/layout/ImprovementPage";
import { isOperating } from "@/lib/status";

/** 페이지를 그리기 전에 운영상태를 확인한다. 운영이면 평소대로, 비운영이면 개선 페이지를 띄운다. */
export function StatusGate({ children }: { children: React.ReactNode }) {
  return isOperating ? <>{children}</> : <ImprovementPage />;
}

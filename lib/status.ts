export type OperationStatus = "운영" | "비운영";

/**
 * 운영상태. "비운영"이면 모든 페이지 대신 개선 중 안내 페이지를 보여 준다.
 * 정적 사이트라 빌드할 때 정해진다: 값을 바꿔 push하면 다시 빌드되어 반영된다.
 */
export const 운영상태 = "비운영" as OperationStatus;

export const isOperating = 운영상태 === "운영";

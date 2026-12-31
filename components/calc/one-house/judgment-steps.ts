/** 판정 메뉴·중과 메뉴의 단계 라벨 — 화면(StepIndicator)과 사이드바가 이 값 하나를 쓴다(2026-11 리뷰 I-18). */
export const JUDGMENT_STEPS = ["세대", "양도 대상 주택", "보유 주택·권리", "판정 결과"] as const;
export const JUDGMENT_RESULT_STEP = 3;
export const SURCHARGE_STEPS = [...JUDGMENT_STEPS, "세부담 시뮬레이션"] as const;

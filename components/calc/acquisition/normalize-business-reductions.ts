/**
 * ③ 지식산업센터 §58의2·창업중소기업 §58의3·공장 지방 이전 §80 감면 칸 — 저장본 정규화
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §6 · RA-3 선례)
 *
 * 문자열·enum 칸은 저장된 문자열을 그대로 보존한다(이상값은 ⑧·엔진이 미응답·불성립으로 읽는다) — 값을 바꾸거나 기본값으로 메꾸지 않는다.
 * 저장본에 없는 칸은 초기값이다.
 */
import { INITIAL_BUSINESS_REDUCTIONS, type BusinessReductionFormFields } from "./form-state-business-reductions";

type Legacy = Record<string, unknown>;

export function normalizeBusinessReductions(legacy: Legacy): BusinessReductionFormFields {
  const I = INITIAL_BUSINESS_REDUCTIONS;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(I) as (keyof BusinessReductionFormFields)[]) {
    const init = I[key];
    const saved = legacy[key];
    out[key] = typeof init === "boolean" ? saved === true : typeof saved === "string" ? saved : init;
  }
  return out as unknown as BusinessReductionFormFields;
}

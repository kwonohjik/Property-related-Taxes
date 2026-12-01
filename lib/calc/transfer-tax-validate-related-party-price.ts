/**
 * ⑧ 특수관계인 등 고가양도·저가양수 가격 조정(소득세법 §96③ · 소득세법 시행령 §163⑩) 검증
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.2 · §5.1 (PR-4)
 *
 * 판정은 `relatedPartyFormScope` → `evaluateRelatedPartyPrice` **하나**다 — ⑫(Zod refine)·route 치환과 같은 함수이고,
 * 입력은 ④가 실제로 보내는 본문이라 「⑧은 통과, ⑫는 차단」(또는 반대) 모순이 생기지 않는다(`__tests__/calc/related-party-price-parity.anchor.test.ts`).
 *
 * - 상대방이 둘 다 `none`이면 아무것도 보지 않는다(빠른 길 — 본문을 만들지 않는다).
 * - 범위 밖 구조(다필지·지분·겸용·재개발·일괄양도 …)·취득측 조건(매매·실가)·필수 입력(시가·3-state)·연혁 하한·반대 방향(법인에 대가 ≤ 시가)은
 *   이유와 함께 막는다. 조용히 조정하지 않는다(자동 안분 fallback 금지).
 * - 막힌 사용자가 빠져나갈 길: ⑤ 섹션이 상대방이 `none`이 아니면 범위 밖에서도 라디오를 그린다 — 「해당 없음」으로 되돌려 풀 수 있다.
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { fieldError } from "./transfer-tax-validate-field";
import { relatedPartyFormScope, relatedPartyRequested } from "./related-party-price-form-scope";

export function validateRelatedPartyPrice(form: TransferFormData, label: string): string | null {
  if (!relatedPartyRequested(form)) return null;
  const { evaluation } = relatedPartyFormScope(form);
  const first = evaluation?.issues[0];
  if (!first) return null;
  return fieldError(first.path, `${label}: ${first.message}`);
}

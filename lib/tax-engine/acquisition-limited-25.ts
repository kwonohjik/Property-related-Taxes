/**
 * 25% 경감 + 조례 추가 경감 + 한도 — 지특법 §75의5④⑤·§75의6①②(한도형) · §33의3④⑤·§75의5 2025.1.1. ③ 체제(한도 없음)
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md D-3)
 *
 * 한도형: 법률분 = min(세액 × 25%, 75만원 × 지분율) · 조례 추가분 = 세액 × 조례율 · 합계 = min(법률분 + 추가분, 150만원 × 지분율).
 * 지분율(Q-4 권고) — 공동명의는 한도에 취득 지분율을 곱한다(유추 · 호출부가 확인 필요를 고지). 한도 없는 체제는 지분과 무관.
 * 금액은 `applyRate`(세율 × 금액 직후 floor). 6호 농특세 재산정도 같은 함수를 2% 치환 세액에 다시 건다(`acquisition-reduction-surtax.ts`).
 */
import { ACQUISITION_REGIONAL_CONST as C } from "./legal-codes";
import { applyRate } from "./tax-utils";

export interface Limited25Params {
  /** 조례 추가 경감율(0~0.25) — 없으면 0 */
  ordinanceRate: number;
  /** 취득 지분율(0<share<1이면 한도에 곱한다) */
  share?: number;
  /** false면 한도 없음(§33의3 · §75의5 2025 체제) */
  capped: boolean;
}

export interface Limited25Result {
  amount: number;
  /** 한도 반영 법률분 */
  base: number;
  /** 한도 반영 전 법률분(세액 × 25%) */
  baseUncapped: number;
  extra: number;
  capApplied: boolean;
}

export function calcLimited25(tax: number, p: Limited25Params): Limited25Result {
  const baseUncapped = applyRate(tax, C.RATE_25);
  const extra = p.ordinanceRate > 0 ? applyRate(tax, p.ordinanceRate) : 0;
  if (!p.capped) return { amount: baseUncapped + extra, base: baseUncapped, baseUncapped, extra, capApplied: false };
  const scale = (limit: number) => (p.share !== undefined && p.share > 0 && p.share < 1 ? applyRate(limit, p.share) : limit);
  const base = Math.min(baseUncapped, scale(C.LIMIT_1));
  const amount = Math.min(base + extra, scale(C.LIMIT_2));
  return { amount, base, baseUncapped, extra, capApplied: amount < baseUncapped + extra };
}

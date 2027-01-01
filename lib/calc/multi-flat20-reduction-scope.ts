/**
 * 연간 합산(다건) — 조특법 §98①1호 20% 세율 주택과 **다른 건의 세액감면**이 한 신고에 함께 있는 조합만 막는다.
 * ⑧(`multi-transfer-tax-validate.ts`)과 ⑫(`transfer-tax-schema.ts`)가 같은 술어·같은 문구를 쓴다.
 *
 * 미분양주택 감면(§98·§98의2~§98의8·§99의2)은 연간 합산도 단건과 같은 세액을 낸다
 * (anchor `transfer.route.multi-unsold-98-series.anchor.test.ts`). 이 조합만 남긴 이유는 **감면세액의 분모**다:
 * §98 주택은 20%로 따로 과세하는데(사용자 결정 Q-9 b), §104⑤ 「전체 누진」 쪽 감면세액은 §98 주택까지 더한
 * 산출세액·과세표준으로 나눈다(`choose104_5AfterReduction` — 계획서 `transfer-aggregate-reduction-per-clause.plan.md` Q-2).
 * 실측(§98 주택 차익 3억 + 수용 토지 소득 1.8억, 2026 양도): 감면 6,268,180 ↔ 호별 산정(재산세과-3820) 7,269,000.
 * 어느 쪽이 맞는지 정해지지 않아 계산하지 않는다.
 *
 * 소득금액 차감형(5년 뒤 양도한 §98의7·§99의2 등)은 감면세액을 만들지 않으므로 막지 않는다.
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { isWithin5YearsCheck } from "@/lib/tax-engine/transfer-reductions/new-99-3";
import { isTaxAmountTrack } from "@/lib/tax-engine/transfer-reductions/income-deduction-router";

export const MULTI_FLAT20_WITH_TAX_REDUCTION_MESSAGE =
  "미분양주택 20% 세율(조특법 §98)과 다른 양도 건의 세액감면이 한 신고에 함께 있으면 감면세액 산정 방법이 확인되지 않아 합산 계산을 지원하지 않습니다.";

export interface MultiReductionFacts {
  reductionTypes: readonly string[];
  /** `YYYY-MM-DD` — 5년 이내(세액감면)·5년 뒤(소득금액 차감) 구분용 */
  acquisitionDate?: string;
  transferDate?: string;
}

function makesTaxReduction(facts: MultiReductionFacts): boolean {
  const acq = toOptionalDate(facts.acquisitionDate || undefined);
  const tr = toOptionalDate(facts.transferDate || undefined);
  // 날짜가 비면 5년 구분을 할 수 없어 세액감면으로 본다(보수적).
  const within5 = acq && tr ? isWithin5YearsCheck(acq, tr) : true;
  // §98은 세율 특례라 세액감면이 아니고, §98의4(10%)는 5년 뒤에도 세액감면이다 — 둘 다 5년 구분으로 가르는 술어와 다르다.
  return facts.reductionTypes.some((t) => t === "unsold_98_4" || (t !== "unsold_98" && t !== "unsold_98_2" && isTaxAmountTrack(t, within5)));
}

/** 이 조합을 만드는 §98 건의 위치 — 없으면 빈 배열. */
export function flat20WithTaxReductionIndexes(items: readonly MultiReductionFacts[]): number[] {
  return items.flatMap((item, i) =>
    item.reductionTypes.includes("unsold_98") && items.some((other, k) => k !== i && makesTaxReduction(other)) ? [i] : [],
  );
}

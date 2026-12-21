/**
 * 상증법 §28① 단서 — 증여세액공제를 하지 않는 두 경우의 단일 판정 (요약·영리법인·상속인별 배부 공용).
 *
 *  · 전단: 「상속세 과세가액에 가산하는 증여재산에 대하여 「국세기본법」 제26조의2제4항 또는 제5항에 따른 기간의
 *    만료로 인하여 증여세가 부과되지 아니하는 경우」 — PriorGift.giftTaxTimeBarred. 1997.1.1. 전부개정본에 이미
 *    있어 엔진 하한(1997.1.1. 개시) 전 구간에 적용한다. §13 상속재산 가산·배부 ⑥은 그대로 두고 공제에서만 뺀다.
 *    §28② 한도 분자(「가산한 증여재산의 과세표준」 — 구 시행본은 「가산한 증여재산」 가액)에도 그대로 남는다:
 *    단서는 ① 공제에만 걸리고, 집행기준 28-0-2 ②도 「공제되지 않는다」, 28-20의4-1 분자에 제외 서술이 없다.
 *    그래서 filterCreditableGifts는 공제할 증여세 집계에만 쓴다(증여세 §58②와 같은 읽기).
 *  · 후단: 「상속세 과세가액이 5억원 이하인 경우」 — 2015.12.15. 개정으로 신설. 그 법률 부칙 제2조
 *    「이 법은 이 법 시행 이후 상속이 개시되거나 증여받는 경우부터 적용한다」(시행 2016.1.1., §28 개별 적용례 없음)
 *    → 상속개시일 2016.1.1. 이후분부터. 그 전 개시분은 5억 이하라도 공제한다.
 *
 * 조특법 §30의5⑩(§30의6⑤ 준용)은 §28 중 ②(한도)만 배제하므로 특례 증여세에도 ① 단서가 미친다.
 */

import { TAX_CREDIT } from "./legal-codes";
import type { PriorGift } from "./types/inheritance-prior-gift.types";

/**
 * §28① 단서 후단(과세가액 5억원 이하) 적용 시작 상속개시일.
 * 2015.12.15. 개정 상증법 부칙 제2조(일반적 적용례) — 같은 부칙을 쓰는 GENERATION_SKIP_40_FROM과 같은 날.
 */
export const GIFT_TAX_CREDIT_THRESHOLD_FROM = "2016-01-01";

/**
 * §28① 단서 후단 — 상속세 과세가액 5억원 이하라 증여세액공제를 하지 않는가.
 * 과세가액 미전달이면 false(종전 동작), 상속개시일 미전달이면 현행 규정(isGenerationSkip40Era 관례).
 */
export function isGiftCreditExcludedByEstateThreshold(
  taxableEstateValue: number | undefined,
  deathDate?: string,
): boolean {
  if (taxableEstateValue === undefined) return false;
  if (deathDate && deathDate < GIFT_TAX_CREDIT_THRESHOLD_FROM) return false;
  return taxableEstateValue <= TAX_CREDIT.GIFT_TAX_CREDIT_EXCLUSION_THRESHOLD;
}

/** §28① 단서 전단 — 증여세 부과제척기간 만료분을 뺀 공제 대상 사전증여. 공제할 증여세 집계 전용 — 한도 분자에는 쓰지 않는다 */
export function filterCreditableGifts<T extends Pick<PriorGift, "giftTaxTimeBarred">>(gifts: T[]): T[] {
  return gifts.filter((g) => g.giftTaxTimeBarred !== true);
}

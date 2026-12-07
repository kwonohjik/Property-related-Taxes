/**
 * §22 순금융재산 base의 자산 가액 (상속 형제 리뷰 IB-1, 2026-12-07).
 *
 * `resolveEstateItemValue`(§60 시가류 칸 우선순위)는 대여금·전환사채·전세보증금·신탁수익권 등 **종류별 평가기**를 몰라
 * §22를 켜도 0원(또는 남은 옛 시가 칸 값)으로 셌다. 그런 종류는 카드·서버와 같은 엔진 평가액(`resolveEngineValuatedAmount`)을 쓴다.
 * 예금(financial)·현금·주식은 종전대로 `resolveEstateItemValue` — 예금 §63④ 자동 모드의 미수이자는 이 함수만
 * 평가기준일로 반영한다(엔진 `evaluateFinancial`은 날짜를 받지 않는다 — `deposit-financial-22-base.anchor.test.ts`).
 * §22① 「순금융재산의 가액」 — 자동 기준액·결과 분해·부표5·상세 카드가 모두 이 함수를 쓴다.
 */
import type { EstateItem } from "./types/inheritance-gift.types";
import { resolveEstateItemValue } from "./valuation/resolve-estate-item-value";
import { resolveEngineValuatedAmount } from "./property-valuation";

/** `evaluateEstateItem`이 전용 평가기로 보내는 종류 — 시가류 칸 우선순위로는 값이 나오지 않는다 */
const DEDICATED_EVALUATOR_CATEGORIES: ReadonlySet<EstateItem["category"]> = new Set<EstateItem["category"]>([
  "deposit",
  "superficies",
  "intangible_ip",
  "receivable",
  "convertible_bond",
  "trust_benefit",
  "periodic_payment",
  "crypto_asset",
]);

export function resolveFinancialAssetValue(item: EstateItem, valuationDate?: string): number {
  return DEDICATED_EVALUATOR_CATEGORIES.has(item.category)
    ? resolveEngineValuatedAmount(item, valuationDate)
    : resolveEstateItemValue(item, valuationDate);
}

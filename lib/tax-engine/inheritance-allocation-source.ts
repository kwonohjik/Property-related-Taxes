/**
 * 상속인별 배부표(calcHeirAllocation) 인자 중 과세가액 단계에서 정해지는 것 — 본 계산과 가업상속공제 200% 판정이 함께 쓴다.
 */
import { isGiftCreditExcludedByEstateThreshold } from "./inheritance-gift-credit-proviso";
import { isGiftCreditValueRatioEra } from "./inheritance-gift-credit-value-ratio";
import { allocationDebtItems, type runEstateValuationSteps } from "./inheritance-tax-estate-steps";
import type { HeirAllocationParams } from "./types/inheritance-allocation-params.types";
import type { InheritanceTaxInput } from "./types/inheritance-gift.types";

export function allocationSourceParams(input: InheritanceTaxInput, estate: ReturnType<typeof runEstateValuationSteps>) {
  const { taxableEstateValue } = estate;
  return {
    heirs: input.heirs,
    estateItems: input.estateItems,
    presumedItems: input.presumedItems ?? [],
    // 담보채무 §14 자동공제분을 협의분할 채무에 합산 (heirAllocations 비율 환산 완료)
    // 비거주자: §14②로 빼지 않는 무담보 일반채무는 배부에서도 제외 — STEP 3 과세가액 차감과 같은 기준
    //   (Σ perHeir.debtShare == deductedBeforeAggregation). RO2612 view-inheritance-03.
    debtItems: allocationDebtItems(input, estate.collateralDebts),
    // 공과금·채무 합산 입력(debtItems 없음·거주자) — 협의분할하지 않은 채무 항목처럼 법정상속분(민법 §1009)으로 배분.
    //   대법원 97다8809 판결요지 [1]: 「금전채무와 같이 급부의 내용이 가분인 채무가 공동상속된 경우, 이는 상속 개시와
    //   동시에 당연히 법정상속분에 따라 공동상속인에게 분할되어 귀속되는 것이므로, 상속재산 분할의 대상이 될 여지가 없다.」
    //   섞인 공과금(국세)은 국세기본법 §24③·시행령 §11④ 비율과 다를 수 있다 — 배부표 고지(확인 필요).
    //   종전엔 넘기지 않아 Σ상속인별 ④ = ④ + 합산 채무 → 간접배부 초과분을 영리법인 유증 몫·최다 상속인이 떠안음(RO2612 확인 필요 1).
    aggregateDebt: estate.legacyAggregateDebts,
    // H-34/M-8: 장례비 인별 안분 단일진실 — 엔진 총액(§9② floor·한도·비거주자 반영) 주입
    funeralDeduction: estate.funeralDeduction,
    // 2-C: cutoff-필터된 증여만 (§13 도과분 제외 — STEP 4.5와 단일 진실)
    priorGifts: estate.cutoffFilteredGifts,
    presumedAddedById: new Map((estate.presumedDetail?.items ?? []).map((r) => [r.id, r.addedAmount])),
    valuatedAmountById: new Map(estate.valuationResults.map((v) => [v.estateItemId, v.valuatedAmount])),
    grossEstateWithGifts: taxableEstateValue,
    // 작업4: 비과세 협의분할 — 인정 비과세액(itemResults[].exemptAmount)을 ruleId 키로 주입
    // 구 §12 2호 비과세 문화재(2022.12.31. 이전 개시분)도 같은 비과세 차감 경로로 상속인별에서 뺀다
    exemptionItems: [...(input.exemptions ?? []), ...estate.legacyCulturalNonTaxable.exemptionItems],
    recognizedExemptByRuleId: new Map((estate.exemptionDetail?.itemResults ?? []).map((r) => [r.ruleId, r.exemptAmount])),
    // §28① 단서 후단 — 요약 calcGiftTaxCredit과 같은 판정(과세가액·상속개시일)
    giftCreditExcludedByThreshold: isGiftCreditExcludedByEstateThreshold(taxableEstateValue, input.deathDate),
    // 2001.1.1. 전 상속개시분 — 구 §28② 재산가액 비율 한도(요약 calcGiftTaxCredit과 같은 판정·같은 과세가액)
    ...(isGiftCreditValueRatioEra(input.deathDate) ? { giftCreditValueRatio: { taxableEstateValue } } : {}),
  } satisfies Partial<HeirAllocationParams>;
}

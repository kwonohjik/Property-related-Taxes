/**
 * 상속세 비과세·과세가액 불산입 입력 검증 (inheritance-validate.ts에서 800줄 정책 분리, 2026-06-09).
 *  - validateExemptionAreaInput: 금양임야·묘토 면적 입력 (상증령 §8③)
 *  - validateExemptionItemAllocations: 협의분할 합계 (작업4)
 *  - exemptionOverEstateIssue: 비과세·불산입 인정액 합 > 상속재산가액 (부표 1 Q4)
 */

import type { ExemptionCheckedItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { runEstateValuationSteps } from "@/lib/tax-engine/inheritance-tax-estate-steps";
import { injectSavingsAccrualForItems } from "@/lib/api/savings-accrual-route-inject";
import { findExemptionRuleById } from "@/lib/tax-engine/exemption-rules";
import { relatedStockEra } from "@/lib/tax-engine/public-interest-stock-limit";
import { relatedStockTypeOptions } from "@/lib/tax-engine/public-interest-stock-limit";
import type { RelatedStockOpening } from "@/lib/tax-engine/public-interest-stock-limit";

/**
 * 금양임야·묘토 비과세 면적 입력 검증 (상증령 §8③1·2호).
 * 면적 한도 항목 선택 시 면적(claimedAreaM2) 미입력 차단 — 자동 0 fallback 금지.
 * UI(ExemptionChecklist)가 면적 입력 위젯을 제공하므로 validate 차단과 정합 (CLAUDE.md ⑧).
 */
export function validateExemptionAreaInput(
  exemptions: ExemptionCheckedItem[] | undefined,
): string | null {
  for (const it of exemptions ?? []) {
    if (
      (it.ruleId === "inh_forest_burial" || it.ruleId === "inh_grave_land") &&
      (it.claimedAreaM2 == null || it.claimedAreaM2 <= 0)
    ) {
      const name = it.ruleId === "inh_forest_burial" ? "금양임야" : "묘토";
      return `${name} 비과세를 선택한 경우 면적(㎡)을 입력해야 합니다. (면적 한도 판정에 필요)`;
    }
  }
  return null;
}

/**
 * §16② 비율이 상속개시일·신고기한으로 확정되지 않는 구간 — 주식을 출연받은 사업연도의 답이 있고
 * 고른 유형이 그 답의 시기여야 한다(법률 제17654호 부칙 §3·§5). 다른 시기는 남은 답을 읽지 않는다.
 * ⑧·⑫·단계 진행·화면 미리보기·사이드바가 같은 술어를 쓴다.
 */
export function relatedStockBusinessYearIssue(
  item: ExemptionCheckedItem,
  opening: RelatedStockOpening,
): string | null {
  if (item.ruleId !== "inh_public_interest" || item.publicInterestType == null) return null;
  if (relatedStockEra(opening) !== "transition") return null;
  if (item.relatedStockBusinessYear == null)
    return "공익법인 주식 한도(§16②): 주식을 출연받은 공익법인의 사업연도가 2021.1.1. 전에 시작했는지 선택하세요.";
  if (!relatedStockTypeOptions(opening, item.relatedStockBusinessYear).includes(item.publicInterestType))
    return "공익법인 주식 한도(§16②): 선택한 사업연도에 맞는 공익법인 유형을 고르세요.";
  return null;
}

/**
 * 갭5a — 공익법인 특수관계법인 주식 한도 자동계산 입력 검증 (§16②).
 * publicInterestType(유형 토글) 선택 시 발행총수·출연주식수·주당평가액 미입력 차단.
 * 부분 입력을 허용하면 전액 불산입으로 fallback되어 과소과세 → 차단(자동 fallback 금지, ⑧).
 * UI(RelatedStockLimitInput)가 토글 ON 시 입력 위젯을 제공하므로 validate 차단과 정합.
 */
export function validateRelatedStockInput(
  exemptions: ExemptionCheckedItem[] | undefined,
  opening: RelatedStockOpening,
): string | null {
  for (const it of exemptions ?? []) {
    if (it.ruleId !== "inh_public_interest" || it.publicInterestType == null) continue;
    const yearIssue = relatedStockBusinessYearIssue(it, opening);
    if (yearIssue) return yearIssue;
    if ((it.relatedStockTotalShares ?? 0) <= 0)
      return "공익법인 특수관계법인 주식 한도(§16②)를 적용하려면 발행주식총수등을 입력해야 합니다.";
    if ((it.relatedStockDonatedShares ?? 0) <= 0)
      return "공익법인 특수관계법인 주식 한도(§16②)를 적용하려면 출연 주식수를 입력해야 합니다.";
    if ((it.relatedStockValuePerShare ?? 0) <= 0)
      return "공익법인 특수관계법인 주식 한도(§16②)를 적용하려면 1주당 평가액을 입력해야 합니다.";
  }
  return null;
}

/**
 * 비과세 협의분할 합계 검증 (작업4). 입력 시 Σamount === claimedAmount 강제 (미입력=통과).
 * validateEstateItemAllocations 패턴 복제. UI(HeirAllocationInput)가 분배 위젯 제공 → validate 정합 (⑧).
 */
export function validateExemptionItemAllocations(
  item: ExemptionCheckedItem,
): string | null {
  if (!item.heirAllocations || item.heirAllocations.length === 0) {
    return null; // 분배 미입력은 허용 (법정상속분 자동 안분)
  }
  const name = findExemptionRuleById(item.ruleId)?.name ?? "비과세 항목";
  const sum = item.heirAllocations.reduce((s, a) => s + a.amount, 0);
  if (sum !== item.claimedAmount) {
    return `"${name}" 협의분할 합계 ${sum.toLocaleString("ko-KR")}원 ≠ 청구액 ${item.claimedAmount.toLocaleString("ko-KR")}원`;
  }
  return null;
}

/**
 * 비과세·과세가액 불산입 인정액 합(구 §12 2호 문화재 포함)이 상속재산가액(별지9호 부표1 ⑩)보다 큰 입력 — 계산 전에 차단.
 * 엔진은 합계를 상속재산가액으로 자르고(구 문화재는 그 뒤에 더한다) 과세가액 0으로 계산해, 부표1 ⑬~⑳에 상속재산보다 큰 금액이 남는다.
 * 금액은 엔진 STEP 1~2(`runEstateValuationSteps`)가 낸 값이다. ⑧·⑫·단계 진행이 같은 헬퍼를 쓴다(사용자 결정 2026-12-26).
 * 평가할 수 없는 재산이 있으면 null — 그 입력의 검증이 따로 알린다.
 */
export function exemptionOverEstateIssue(
  input: Pick<InheritanceTaxInput, "estateItems" | "exemptions" | "deathDate" | "decedentType" | "foreignAddressHeir">,
): string | null {
  if (!input.exemptions?.length) return null;
  let estate: ReturnType<typeof runEstateValuationSteps>;
  try {
    estate = runEstateValuationSteps(
      {
        ...input,
        // §63④ auto 예금 미수이자 — ⑭ route와 같은 leaf·평가기준일
        estateItems: injectSavingsAccrualForItems(input.estateItems, input.deathDate, "deathDate"),
        funeralExpense: 0,
        funeralIncludesBongan: false,
        debts: 0,
        preGiftsWithin10Years: [],
        heirs: [],
        deductionInput: { heirs: [] },
        creditInput: { isFiledOnTime: true },
      },
      [], new Set(), [], [],
    );
  } catch {
    return null;
  }
  const total = (estate.exemptionDetail?.itemResults ?? []).reduce((s, r) => s + r.exemptAmount, 0);
  if (total <= estate.grossEstateValue) return null;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  const legacy = estate.legacyCulturalNonTaxable.total;
  return (
    `비과세·과세가액 불산입 인정액 합계 ${won(total)}이 상속재산가액 ${won(estate.grossEstateValue)}보다 큽니다. ` +
    (legacy > 0 ? `합계에는 2022.12.31. 이전 개시분의 국가·시도지정문화재 비과세 ${won(legacy)}이 들어 있습니다. ` : "") +
    "비과세·불산입으로 넣은 재산이 상속재산에도 입력됐는지와 금액을 확인하세요."
  );
}

/**
 * 비과세·불산입 입력 전체 집계 검증 (면적 + 특수관계법인 주식 + 협의분할). 첫 오류 반환·없으면 null.
 * 메인 inheritance-validate.ts의 인라인 3블록을 단일 호출로 통합 (800줄 정책).
 */
export function validateAllExemptionInputs(
  exemptions: ExemptionCheckedItem[] | undefined,
  opening: RelatedStockOpening,
): string | null {
  const areaErr = validateExemptionAreaInput(exemptions);
  if (areaErr) return areaErr;
  const stockErr = validateRelatedStockInput(exemptions, opening);
  if (stockErr) return stockErr;
  for (const ex of exemptions ?? []) {
    const allocErr = validateExemptionItemAllocations(ex);
    if (allocErr) return allocErr;
  }
  return null;
}

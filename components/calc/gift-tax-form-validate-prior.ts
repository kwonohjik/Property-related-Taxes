/**
 * gift-tax-form-validate-prior.ts — 증여세 ⑧ 사전증여 검사 (800줄 정책 분리)
 *
 * 주 건(`validateStep` 2·4단계)과 동시증여 추가 건이 **같은 함수**를 부른다.
 * 종전에는 추가 건 루프에 이 검사가 없어 「10년 내 기사용 공제」 공란이 통과했고(한도 전액 재공제),
 * ⑫가 추가 건에 요구하는 필수 칸이 화면을 지나 API 400이 됐다.
 */
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { missingPriorRoundInputs } from "@/lib/calc/gift-required-inputs";
import { belowThresholdPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { otherGroupSamePoolPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { deceasedDonorPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { isNomineeGeneralStreamFiling } from "@/lib/tax-engine/gift-nominee-trust-era";
import { checkSpecialTreatmentEraRule } from "@/lib/calc/special-treatment-era-rule";
import { giftPriorSpecialDonorIssue } from "@/lib/calc/special-treatment-relation-rule";
import { giftPriorSpecialExclusionIssue } from "@/lib/calc/special-treatment-exclusion-rule";
import { giftPriorSpecialLimitIssue } from "@/lib/calc/special-treatment-era-rule";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { priorGiftDateIssue } from "@/lib/calc/prior-gift-date-rule";
import { roundMarriageBirthRowIssue } from "@/lib/calc/gift-round-marriage-birth";
import { ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE } from "@/lib/calc/gift-round-marriage-birth";
import { fullyReducedFarmlandPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { FULLY_REDUCED_FARMLAND_USED_DEDUCTION_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { hasReducedFarmlandItem } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorRowsForCurrentRound } from "@/lib/tax-engine/gift-prior-round-rules";

/**
 * 사전증여 회차별 필수 입력·값 범위. 문제가 없으면 null.
 * @param exclusionPriors §30의5⑭·§30의6⑦ 기록 행 공존 판정 대상 — 주 건·추가 건 모두 `giftFormSpecialExclusionPriors(form)`(모든 건 합집합)
 */
export function priorGiftRowsError(form: GiftSubFormState, exclusionPriors: ReadonlyArray<SpecialExclusionPrior>): string | null {
  // 사전증여 입력 시 동일인 그룹·⑤·⑦ 필수 (UI ↔ validate 모순 방지)
  // G-M4: isSameDonorGroup 엔진 헬퍼 재사용 — 그룹 C~G 포함 전수 적용
  // 누락 판정은 ⑫와 같은 술어(`missingPriorRoundInputs`) — 동일인 합산 회차의 ⑤·⑦·⑫는
  // **존재**만 요구한다(공제 범위 안 회차는 실제 0 — 종전 `> 0`은 그 회차를 화면에서 막았다).
  // D2: 조특법 특례(§30의5/6) 회차는 §47 합산 제외 → §47 카드 미노출 → ⑤·⑦ 검증 면제(술어 안).
  const nomineeGeneral = isNomineeGeneralStreamFiling([...form.giftItems, ...form.stockItems], form.giftDate);
  // 비어 있는 ㉯는 엔진·⑫와 같이 채워서 본다
  const currentRows = priorRowsForCurrentRound(form.priorGifts, form.giftItems, form.giftDate);
  for (let i = 0; i < form.priorGifts.length; i++) {
    const p = form.priorGifts[i];
    // 증여일 공란·이번 증여일보다 뒤(상증법 §47② 「해당 증여일 전」 — 같은 날은 허용) — ⑫ refineGiftRequiredInputs와 같은 술어·문구
    const dateIssue = priorGiftDateIssue(p.giftDate, form.giftDate, "gift");
    if (dateIssue) return `사전증여 ${i + 1}: ${dateIssue}`;
    // 조특법 §30의5·§30의6 신설 전 증여 + 특례 — ⑫ priorGiftSchema와 같은 헬퍼(Step 3 재검사는 `giftDeductionEraError`)
    const specialEra = checkSpecialTreatmentEraRule(p);
    if (specialEra) return `사전증여 ${i + 1}: ${specialEra}`;
    // 조특법 §30의5①·§30의6① 특례 증여자 요건 — 부·모·조부모 외 특례 행 차단(⑫ refineGiftRequiredInputs와 같은 술어)
    const specialDonor = giftPriorSpecialDonorIssue(p);
    if (specialDonor) return `사전증여 ${i + 1}: ${specialDonor}`;
    // 조특법 §30의5⑭·§30의6⑦ 창업자금·가업승계 특례 행 공존 — ⑫ refineGiftRequiredInputs와 같은 술어
    const specialExclusion = giftPriorSpecialExclusionIssue(p, exclusionPriors);
    if (specialExclusion) return `사전증여 ${i + 1}: ${specialExclusion}`;
    // 조특법 §30의5①·§30의6① 증여일 시행본 과세가액 한도 — 넘는 부분은 일반 증여 행으로(⑫ refineGiftRequiredInputs와 같은 술어)
    const specialLimit = giftPriorSpecialLimitIssue(form.priorGifts, i);
    if (specialLimit) return `사전증여 ${i + 1}: ${specialLimit}`;
    const missing = missingPriorRoundInputs(p, form.donor, form.giftDate, nomineeGeneral);
    if (missing.includes("donor")) {
      return `사전증여 ${i + 1}: 증여자를 선택하세요 (§47 합산 그룹 판정).`;
    }
    // §71 농지 감면 회차이면 감면받은 증여세액 필수 (5년 1억 한도 누계 — 수증자별, donor 그룹 무관)
    if (missing.includes("farmlandReductionAmount")) {
      return `사전증여 ${i + 1}: §71 농지 감면 회차이면 감면받은 증여세액을 입력하세요.`;
    }
    // 조특법 §71 합산 배제(2022.12.31.까지 ⑥ · 2023.1.1.부터 ⑦) 과세부분 ㉯ — 설정 시 전액(giftAmount) 이하 (㉯ = 농지가액 − 감면부분 ㉮)
    if (
      p.giftAmount > 0 &&
      p.farmlandReductionApplied &&
      p.farmlandTaxablePortion != null &&
      p.farmlandTaxablePortion > p.giftAmount
    ) {
      return `사전증여 ${i + 1}: 과세부분 농지가액 ㉯은 증여재산가액 이하여야 합니다.`;
    }
    if (missing.includes("sameDonorAsCurrent")) {
      return `사전증여 ${i + 1}: 이번 증여자와 같은 사람인지 선택하세요 (상증법 §47② 동일인 합산).`;
    }
    if (missing.includes("giftTaxBase")) {
      return `사전증여 ${i + 1}: 동일인 합산 — 그 회차 합산과세표준 ⑤을 입력하세요.`;
    }
    if (missing.includes("computedTax")) {
      return `사전증여 ${i + 1}: 동일인 합산 — 그 회차 산출세액 ⑦을 입력하세요.`;
    }
    if (missing.includes("additionalGenerationSkipSurcharge")) {
      return `사전증여 ${i + 1}: 세대생략 회차이면 추가 할증세액 ⑫를 입력하세요.`;
    }
    // 그 회차 혼인·출산 공제액(부표 3 ⑨) — 합산 대상 2024.1.1. 이후 직계존속 회차의 공란은 차단, 0은 통과 (⑫와 같은 술어)
    if (missing.includes("roundMarriageBirthDeduction")) {
      return `사전증여 ${i + 1}: ${ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE}`;
    }
    const roundMbIssue = roundMarriageBirthRowIssue(currentRows[i], hasReducedFarmlandItem(form.giftItems));
    if (roundMbIssue) return `사전증여 ${i + 1}: ${roundMbIssue}`;
  }
  return null;
}

/**
 * 상증법 §53 후단 — 합산되지 않는 사전증여의 공제도 10년 한도에 들어간다. 「10년 내 기사용 공제」 공란 차단.
 */
export function priorUsedDeductionError(form: GiftSubFormState): string | null {
  // 일반 스트림 명의신탁은 증여재산공제가 없어(§55①1호) 아래 §53 후단 「10년 내 기사용 공제」를 요구하지 않는다.
  // 이번 증여가 감면 농지면 앞 감면 농지도 전액 합산한다 — 엔진과 같은 행으로 판정한다.
  const priorGiftsFor53 = isNomineeGeneralStreamFiling([...form.giftItems, ...form.stockItems], form.giftDate)
    ? []
    : priorRowsForCurrentRound(form.priorGifts, form.giftItems, form.giftDate);

  // 상증법 §53 후단 — §47② 미달로 합산에서 빠진 동일인 회차의 공제는 10년 한도에 들어간다.
  //   공란이면 엔진이 한도 전액을 다시 공제한다(조용한 과소과세) → 차단. 「0」 입력은 통과.
  const belowThresholdAmount = belowThresholdPriorNeedsUsedDeduction(
    priorGiftsFor53,
    form.giftDate,
    form.donor ?? "",
    form.priorUsedDeduction,
  );
  if (belowThresholdAmount > 0) {
    return (
      `동일인 사전증여 합계 ${belowThresholdAmount.toLocaleString("ko-KR")}원이 1천만원 미만이라 과세가액에 합산되지 않지만, ` +
      "그때 받은 증여재산공제는 10년 공제 한도에 들어갑니다. 「10년 내 기사용 공제」에 그 회차에서 공제받은 금액을 입력하세요(없었으면 0). (상증법 §53 후단)"
    );
  }
  // 상증법 §53 후단 — 다른 동일인(§47)이라 합산되지 않아도 §53 같은 호(예: 부·조부 = 직계존속)면
  //   그 회차 공제는 같은 10년 한도에 들어간다. 공란이면 엔진이 한도 전액을 다시 공제한다 → 차단.
  const otherGroupAmount = otherGroupSamePoolPriorNeedsUsedDeduction(
    priorGiftsFor53,
    form.giftDate,
    form.donor ?? "",
    form.priorUsedDeduction,
  );
  if (otherGroupAmount > 0) {
    return (
      `다른 증여자(같은 공제 구분)로부터 10년 내 받은 사전증여 ${otherGroupAmount.toLocaleString("ko-KR")}원은 합산되지 않지만, ` +
      "그때 받은 증여재산공제는 같은 10년 공제 한도에 들어갑니다. 「10년 내 기사용 공제」에 그 회차에서 공제받은 금액을 입력하세요(없었으면 0). (상증법 §53 후단)"
    );
  }
  // 상증법 §53 후단 — 증여자 사망으로 합산에서 빠진 회차의 공제도 10년 한도에 들어간다(조심2011서0221).
  const deceasedAmount = deceasedDonorPriorNeedsUsedDeduction(
    priorGiftsFor53,
    form.giftDate,
    form.donor ?? "",
    form.priorUsedDeduction,
  );
  if (deceasedAmount > 0) {
    return (
      `증여자 사망으로 합산되지 않는 10년 내 사전증여 ${deceasedAmount.toLocaleString("ko-KR")}원도 그때 받은 증여재산공제는 ` +
      "10년 공제 한도에 들어갑니다. 「10년 내 기사용 공제」에 그 회차에서 공제받은 금액을 입력하세요(없었으면 0). (상증법 §53 후단)"
    );
  }
  // 조특법 §71 전액 감면 농지 회차(㉯ 0)는 합산에서 빠지지만 그때 공제받은 금액은 10년 한도에 들어간다.
  const fullyReducedAmount = fullyReducedFarmlandPriorNeedsUsedDeduction(
    priorGiftsFor53,
    form.giftDate,
    form.donor ?? "",
    form.priorUsedDeduction,
  );
  if (fullyReducedAmount > 0) return FULLY_REDUCED_FARMLAND_USED_DEDUCTION_MESSAGE;
  return null;
}

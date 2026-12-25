/**
 * 증여세 가산세·분납 — 폼 → 서식(신고)별 산정 게이트 입력 (⑧ 지점).
 *
 * 판정 술어는 엔진 단일 소스(`giftPenaltyStreamInputIssue`)다 — ⑩ Zod(`gift-tax-input-refine.ts`)·엔진도 같은 함수를
 * 부른다. 이 파일은 ④(`gift-api.ts`)가 엔진 입력으로 바꾸는 것과 **같은 변환**(가산세 3-state·법정신고기한·분납)으로
 * 폼에서 게이트 입력을 만든다 — ⑧이 보는 값 = API가 받는 값.
 */
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { giftPenaltyStreamInputIssue } from "@/lib/tax-engine/gift-penalty-streams";
import { giftReportedFilingIssue } from "@/lib/calc/gift-reported-filing";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";

/**
 * 병존(일반분 + 합산배제·명의신탁·특례분)에서 서식별로 나눌 수 없는 입력이 있으면 차단 사유, 없으면 null.
 * 일반분 하나인 과소신고는 신고세액공제의 신고분 입력(신고한 과세표준)도 본다 — ⑩과 같은 술어(`giftReportedFilingIssue`).
 *
 * 엔진 입력은 ④ `buildGiftTaxInput`이 만드는 것과 **같은 객체**를 쓴다 — 특례 단건의 사업무관자산 비율분·한도 초과는
 * 평가액으로 정해지는데 평가는 ④의 주입(평가기준일 등)을 거친 자산으로 해야 엔진과 같은 값이 나온다.
 * 동시증여 추가 건은 호출부가 `{ ...sub, giftDate: form.giftDate }`를 넘긴다(④와 같은 변환).
 * `exclusionPriors`는 §30의5⑭·§30의6⑦ 판정용 — 주 건·추가 건 모두 `giftFormSpecialExclusionPriors(form)`(엔진과 같은 합집합).
 */
export function giftPenaltyStreamFormIssue(
  form: FormState,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
): string | null {
  let input: ReturnType<typeof buildGiftTaxInput>;
  try {
    input = buildGiftTaxInput(form);
  } catch {
    return null; // 입력 변환이 실패하면 다른 ⑧ 검사가 먼저 막는다 — 이 게이트가 새 사유를 만들지 않는다
  }
  const facts = {
    giftDate: input.giftDate,
    giftItems: input.giftItems,
    specialTreatment: input.creditInput?.specialTreatment,
    priorGiftsWithin10Years: input.priorGiftsWithin10Years,
    creditInput: input.creditInput,
    donor: input.donor,
    isSubstituteGift: input.isSubstituteGift,
    specialExclusionPriors: exclusionPriors,
    filingPenalty: input.filingPenalty,
    applyInstallmentSplit: input.applyInstallmentSplit,
    requestedSplitAmount: input.requestedSplitAmount,
  };
  return giftPenaltyStreamInputIssue(facts) ?? giftReportedFilingIssue(facts)?.message ?? null;
}

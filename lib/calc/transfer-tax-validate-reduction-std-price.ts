/**
 * STEP 2 (감면·공제) 검증 — 감면 조문의 기준시가 칸(§164⑦ 환산 입력 충분성 · 5년 발생분 안분)
 *
 * `transfer-tax-validate-reductions.ts` 800줄 정책 분리 (2027-01-01). 문장은 옮기기 전과 같다.
 */

import { parseAmount } from "@/lib/calc/number-parse";
import { isWithin5YearsCheck } from "@/lib/tax-engine/transfer-reductions/new-99-3";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { ValidationIssue } from "./transfer-tax-validate";
import { reductionPhdProvisoIssue } from "./reduction-phd-same-sum";
import { fieldError, type IssueField } from "./transfer-tax-validate-field";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";

/**
 * 「PHD 환산 모드」 메시지가 가리킬 입력칸 — 메시지는 5칸을 한꺼번에 묻지만(`canCalcReductionPhd`)
 * 화면은 한 칸씩 채우므로 **비어 있는 첫 칸**으로 보낸다. 앵커는 `ReductionPhdInput`이 조문 타입별로 단다.
 * (건물 칸은 취득시 건물 기준시가가 있을 때만 최초공시시 값을 요구한다 — `phd-helper.ts:189`)
 */
export function phdField(
  type: string,
  i: {
    firstDisclosurePrice: number;
    landAreaSqm: number;
    landPricePerSqmAtAcquisition: number;
    landPricePerSqmAtFirstDisclosure: number;
  },
): IssueField {
  const prop =
    !(i.firstDisclosurePrice > 0) ? "phdFirstDisclosurePrice"
    : !(i.landAreaSqm > 0) ? "phdLandAreaSqm"
    : !(i.landPricePerSqmAtAcquisition > 0) ? "phdLandPricePerSqmAtAcq"
    : !(i.landPricePerSqmAtFirstDisclosure > 0) ? "phdLandPricePerSqmAtFirst"
    : "phdBuildingStdAtFirst";
  return `reduction.${type}.${prop}`;
}

/** §164⑦ 산식 괄호 단서(§164⑧ 준용) — 환산 칸이 다 찬 뒤에 부른다. 칸 이름은 앵커 전수 검사가 읽도록 직접 적는다. */
export function phdProvisoError(
  type: string,
  label: string,
  input: Parameters<typeof reductionPhdProvisoIssue>[0],
  acquisitionDate: string | undefined,
  firstDisclosureDate: string | undefined,
): string | null {
  const issue = reductionPhdProvisoIssue(input, acquisitionDate, firstDisclosureDate);
  if (!issue) return null;
  const message = `${label} 적용: ${issue.message}`;
  return issue.prop === "phdMode"
    ? fieldError(`reduction.${type}.phdMode`, message)
    : fieldError(`reduction.${type}.phdFirstDisclosureDate`, message);
}

/**
 * 하이브리드 조문(§99의2·§98의3·§98의5·§98의6·§98의7·§98의8)의 PHD 환산 입력 충분성 검사를 **5년 이내 양도에서는 건너뛴다** (리뷰 US-72).
 * 기준시가 안분은 취득일부터 5년이 지난 뒤 양도할 때만 필요하다(5년 이내는 세액감면 경로 — 엔진이 취득시 기준시가를 쓰지 않는다).
 * 화면 제목도 「기준시가 (취득일부터 5년이 지난 후 양도 시 필수)」다. 일자 미입력이면 건너뛰지 않는다(종전 동작 유지).
 */
export function phdIrrelevantWithin5Y(asset: AssetForm, form: TransferFormData): boolean {
  const acquisitionDate = primaryAcquisitionDateOf(asset);
  if (!acquisitionDate || !form.transferDate) return false;
  return isWithin5YearsCheck(new Date(acquisitionDate), new Date(form.transferDate));
}

/**
 * 하이브리드 4조문(§99의2·§98의3·§98의5·§98의6·§98의7)과 §98의8 공용 — 취득 후 5년 경과 양도 시 5년 발생분
 * 기준시가 안분(조특령 §40① 준용)에 필요한 취득시·5년시점 기준시가(자산-수준 fallback 없음) 필수 (F-1).
 *
 * ⚠ §99의3(:44·50)·§99(:103)의 **무조건 필수**와 다르다 — 그 둘은 차감(income_deduction) 전용이라
 * 기준시가가 항상 필요하지만, 하이브리드는 5년 이내 양도가 세액감면 경로라 기준시가가 불요하다.
 * 따라서 반드시 5년 분기 조건부로만 차단한다(5년 내 미입력 사용자를 오차단하면 UI↔validate 모순).
 * 일자 미입력 시 낙관 통과(일자 자체는 step0 검증 영역).
 */
export function failIfStdPriceMissingOver5Y(
  fail: (message: string) => ValidationIssue,
  asset: AssetForm,
  form: TransferFormData,
  stdAcq: string | undefined,
  std5Y: string | undefined,
  articleLabel: string,
  /** PHD 환산 ON — 취득시 기준시가는 §164⑦ 환산으로 충족되므로 취득시 검증 skip(5년 시점만 검증) */
  phdSatisfiesAcq: boolean | undefined,
  /** 입력칸 이동 앵커의 조문 타입 — `ReductionStdPriceSection`이 `reduction.${fieldType}.standardPriceAt…`로 단다 */
  fieldType: string,
  /** 감면 카드의 양도시 기준시가 */
  stdTransfer: string | undefined,
  /** ④가 엔진에 싣는 자산 양도시 기준시가(`engineStdPriceAtTransfer` — 엔진 `?? ctx.standardPriceAtTransfer` 폴백과 같은 값) */
  engineStdTransfer: number,
): ValidationIssue | null {
  // 이월과세는 증여 등기접수일 — 화면(⑤ 패널)·④와 같은 leaf (L23). 칸 없는 `acquisitionDate` 잔재를 읽지 않는다.
  const acquisitionDate = primaryAcquisitionDateOf(asset);
  if (!acquisitionDate || !form.transferDate) return null;
  if (isWithin5YearsCheck(new Date(acquisitionDate), new Date(form.transferDate))) return null;
  if (!phdSatisfiesAcq && parseAmount(stdAcq || "0") <= 0)
    return fail(fieldError(`reduction.${fieldType}.standardPriceAtAcquisition`, `${articleLabel} 적용: 취득 후 5년 경과 양도는 취득시 기준시가를 입력하세요 (5년 발생분 안분 — 미입력 시 감면이 적용되지 않습니다).`));
  if (parseAmount(std5Y || "0") <= 0)
    return fail(fieldError(`reduction.${fieldType}.standardPriceAt5Years`, `${articleLabel} 적용: 취득 후 5년 경과 양도는 취득 5년 시점 기준시가를 입력하세요.`));
  /**
   * 양도시 기준시가도 안분의 분모라 필수다(리뷰 US-35). 종전에는 이 칸을 보지 않아, 실가 모드처럼 ④가 자산값을 싣지 않으면 ⑧은 통과하고
   * 엔진이 `MISSING_STD_PRICE`로 차감을 0으로 냈다(⑤ hint는 이미 「필수」라 ⑤↔⑧ 모순). §99의3 블록과 같은 leaf·같은 규칙이다.
   */
  if (!(parseAmount(stdTransfer || "0") > 0 || engineStdTransfer > 0))
    return fail(fieldError(`reduction.${fieldType}.standardPriceAtTransfer`, `${articleLabel} 적용: 취득 후 5년 경과 양도는 양도시 기준시가를 입력하세요 (5년 발생분 안분의 분모 — 환산취득가액·기준시가 안분 모드가 아니면 자산값이 전달되지 않습니다).`));
  return null;
}

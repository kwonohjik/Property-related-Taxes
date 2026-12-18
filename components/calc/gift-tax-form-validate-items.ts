/**
 * 증여세 ⑧ validateStep 자산 술어 — `gift-tax-form-validate.ts` 800줄 정책으로 분리(2026-11-28).
 * 본 건(step 1·3)과 동시증여 추가 건(step 3 루프)이 함께 쓰는, ⑩·⑫와 같은 술어·문구의 검사들.
 */
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { validateListedStockBesshi } from "@/lib/calc/inheritance-validate";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { isSpecialTreatmentEligibleCategory } from "@/lib/tax-engine/gift-special-stream";
import { SPECIAL_TREATMENT_CATEGORY_BLOCK_REASON } from "@/lib/tax-engine/gift-special-stream";
import { findFamilyBusinessItemsMissingTotalAssets } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import { buildSpecialTreatmentFacts } from "@/lib/calc/gift-special-treatment-facts";
import { buildSpecialTreatmentDonorFacts } from "@/lib/calc/gift-special-treatment-facts";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { specialTreatmentAgeInputIssue } from "@/lib/calc/special-treatment-era-rule";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { giftDisasterLossIssue } from "@/lib/calc/gift-required-inputs";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";

/**
 * U-17 ⑧ — 가업승계 특례 주식의 법인 총자산 미입력 여부. 엔진 입력(④ buildGiftTaxInput)과 같은
 * allItems·특례 요건 사실(buildSpecialTreatmentFacts — 영위기간·연령) 파생으로 엔진 술어를 부른다. 증여일이 2014.1.1. 전이면 가업자산상당액이
 * 없어 막지 않는다(⑫ 같은 술어 — 동시증여 추가 건은 호출부가 첫 건 증여일을 넣는다).
 */
export function familyBusinessTotalAssetsMissing(
  f: Pick<
    FormState,
    | "giftItems"
    | "stockItems"
    | "specialTreatment"
    | "startupInvestmentCompleted"
    | "familyBusinessYears"
    | "giftDate"
    | "doneeResidentNumber"
    | "specialTreatmentDoneeAge"
    | "specialTreatmentDonorAge"
    | "specialTreatmentDoneeMarried"
  > &
    Pick<GiftSubFormState, "donor" | "isSubstituteGift">,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
): boolean {
  // 증여자 요건·중복 적용 배제(§30의6⑦ — 동시증여 합집합)·연령 요건 미충족·미입력도 미적격(총자산 미사용) — ④와 같은 요건 사실 변환
  const donor = buildSpecialTreatmentDonorFacts(f);
  if (!donor) return false; // 증여자 미선택은 다른 ⑧ 검사가 먼저 막는다
  return (
    findFamilyBusinessItemsMissingTotalAssets(
      [...f.giftItems, ...f.stockItems],
      buildSpecialTreatmentFacts(f),
      f.giftDate,
      donor,
      exclusionPriors,
    ).length > 0
  );
}

/**
 * U-09 ⑧ — 주식 평가 입력 검증. 상속 ⑧(inheritance-validate.ts)과 같은 함수·문구를 부른다.
 *   - 비상장 정식평가(V2): validateUnlistedStockV2 — 사업연도·자본금 변동·사업개시일(U-10)·9호 + 일반기업(U-04) 등
 *     ⑫ unlistedStockValuationV2Schema 규칙과 Zod에 없는 규칙(§53⑧2호 매매계약일 등)까지
 *   - 상장 평가조서: validateListedStockBesshi — §63②3호·§63③ 기업 규모·9호 + 일반기업·§53⑧2호
 * 평가기준일 미입력 fallback = 증여일(상속은 상속개시일) — UI display fallback과 같다.
 * ④(buildGiftTaxInput)와 같이 비활성 평가 모드를 걷어낸 자산을 본다(간편평가 모드에 숨은 V2는 검사 안 함).
 */
export function stockValuationGateError(
  f: Pick<FormState, "giftItems" | "stockItems" | "giftDate">,
): string | null {
  // U-25 — 증여 마법사(본 건·동시증여 추가 건은 그 건의 giftDate): 평가기준일 ≠ 증여일 차단
  const ctx = { evaluationDateFallback: f.giftDate || undefined, requireEvaluationDateMatch: true };
  for (const raw of [...f.giftItems, ...f.stockItems]) {
    const it = resolveActiveUnlistedValuation(raw);
    const e = validateUnlistedStockV2(it, ctx) ?? validateListedStockBesshi(it, f.giftDate || undefined);
    if (e) return e;
  }
  return null;
}

/**
 * 혼합 자산(N≥2)에서 특례 선택 시 귀속 미설정 차단 — ⑩ Zod superRefine(gift-tax-input-refine.ts)과 같은 조건.
 * 자산 1개는 엔진이 자동 귀속하므로 차단 없음. 본 건·동시증여 추가 건이 함께 쓴다.
 */
export function unassignedSpecialItemsMessage(
  f: Pick<FormState, "giftItems" | "stockItems" | "specialTreatment">,
): string | null {
  if (f.specialTreatment === "") return null;
  const allItems = [...f.giftItems, ...f.stockItems];
  if (allItems.length < 2) return null;
  const unassigned = allItems.filter((it) => it.isSpecialTreatmentAsset === undefined);
  if (unassigned.length === 0) return null;
  const label = f.specialTreatment === "startup" ? "창업자금" : "가업승계";
  return `${label} 특례 적용 시 모든 자산의 특례 귀속 여부를 선택하세요. (위 "특례 귀속 자산 선택" 항목 — 미선택 ${unassigned.length}개)`;
}

/**
 * 특례 귀속 재산 종류 제약 — ⑩ Zod(gift-tax-input-refine.ts)와 같은 조건·문구.
 * startup: 소법 §94① 재산(부동산·주식) 제외 (조특령 §27의5①) / family_business: 주식만 (§30의6①).
 * 단일 자산은 엔진 자동 귀속이므로 그 자산을 검사한다. 본 건·동시증여 추가 건이 함께 쓴다.
 */
export function ineligibleSpecialCategoryMessage(
  f: Pick<FormState, "giftItems" | "stockItems" | "specialTreatment">,
): string | null {
  if (f.specialTreatment === "") return null;
  const specialTreatment = f.specialTreatment as "startup" | "family_business";
  const allItems = [...f.giftItems, ...f.stockItems];
  const effectiveSpecialItems =
    allItems.length === 1 ? allItems : allItems.filter((it) => it.isSpecialTreatmentAsset === true);
  const ineligible = effectiveSpecialItems.filter(
    (it) => !isSpecialTreatmentEligibleCategory(it.category, specialTreatment),
  );
  if (ineligible.length === 0) return null;
  return `특례 귀속 불가 재산 ${ineligible.length}개 — ${SPECIAL_TREATMENT_CATEGORY_BLOCK_REASON[specialTreatment]}`;
}

/**
 * §30의5①·§30의6① 연령 요건 — 특례를 골랐는데 증여일 시행본 요건을 판정할 만 나이가 비었으면 차단.
 * ④(`buildSpecialTreatmentFacts` — 수증자 나이는 주민등록번호 증여일 기준 우선)와 같은 변환을 거쳐 ⑫
 * `refineGiftDateEraInputs`와 같은 술어(`specialTreatmentAgeInputIssue`)를 부른다. 미충족은 막지 않는다(엔진 폴백).
 * 증여자 요건 불충족이면 나이를 묻지 않는다(④와 같은 `buildSpecialTreatmentDonorFacts` — 엔진이 연령보다 먼저 불성립).
 * 동시증여 추가 건은 호출부가 첫 건 증여일을 넣는다(④와 같은 날짜).
 */
export function specialTreatmentAgeMissingMessage(
  f: Pick<
    FormState,
    | "giftDate"
    | "specialTreatment"
    | "doneeResidentNumber"
    | "specialTreatmentDoneeAge"
    | "specialTreatmentDonorAge"
    | "specialTreatmentDoneeMarried"
  > &
    Pick<GiftSubFormState, "donor" | "isSubstituteGift">,
): string | null {
  return (
    specialTreatmentAgeInputIssue(f.specialTreatment, f.giftDate, buildSpecialTreatmentFacts(f), buildSpecialTreatmentDonorFacts(f))
      ?.message ?? null
  );
}

/**
 * ⑧ — 상증법 §54 재해손실공제(재산별) 입력 검사. ⑫(`refineGiftTaxInput`)와 같은 술어(`giftDisasterLossIssue`)를
 * 같은 평가(`evaluateAllEstateItems`)로 부른다 — 손실가액 > 0·재난일 필수·보전액 ≤ 손실가액·증여일 ≤ 재난일 ≤ 신고기한·손실가액 ≤ 평가액 − 인수 채무.
 * 평가액은 ④가 만든 입력(`buildGiftTaxInput` — 서버가 받는 재산 목록)으로 구한다. 평가가 던지면(입력 미완성 — 서버도 평가하지 못한다)
 * 상한 검사만 건너뛴다. 입력이 없는 폼은 평가하지 않는다. 대상이 아닌 재산(합산배제·이관 법정산식)은 술어가 검사하지 않는다.
 * 본 건·동시증여 추가 건이 함께 쓴다(추가 건은 호출부가 첫 건 증여일을 넣는다).
 */
export function giftDisasterLossFormError(f: FormState): string | null {
  const items = [...f.giftItems, ...f.stockItems];
  if (!items.some((it) => it.giftDisasterLoss !== undefined)) return null;
  let valuated: number[] | undefined;
  try {
    valuated = evaluateAllEstateItems(buildGiftTaxInput(f).giftItems, f.giftDate).map((v) => v.valuatedAmount);
  } catch {
    valuated = undefined;
  }
  for (let i = 0; i < items.length; i++) {
    const issue = giftDisasterLossIssue(items[i], f.giftDate, valuated?.[i]);
    if (issue) return issue.message;
  }
  return null;
}

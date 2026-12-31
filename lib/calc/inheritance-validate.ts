/**
 * 상속세 클라이언트 측 validation (Phase G ⑧ 동기화 지점)
 *
 * UI 마법사에서 단계별 호출. API/Zod 검증 전 1차 차단으로 사용자 즉시 피드백.
 *
 * 정책 (CLAUDE.md ⑧):
 *   - API/UI fallback이 있는 필드는 validate도 동일 fallback 인식
 *   - UI 통과 ↔ validate 차단 모순 금지
 *   - 자동 안분 fallback 금지 — 미입력은 검증 오류
 */

import { familyBusinessInputIssues } from "./family-business-input-issues";
import { familyBusinessLeasedValueIssues } from "./family-business-input-issues";
import { familyBusinessYearsIssue } from "./family-business-input-issues";
import { deathDateBelowTaxFloor } from "./inheritance-required-inputs";
import { PRE_2016_INHERITANCE_TAX_MESSAGE } from "./inheritance-required-inputs";
import { unrealDeathDateMessage } from "./inheritance-required-inputs";
import { familyBusinessAmendedClaim } from "./inheritance-required-inputs";
import { FAMILY_BUSINESS_AMENDED_MESSAGE } from "./inheritance-required-inputs";
import { inheritancePre2000GiftsOver30B } from "./pre-2000-gift-rate-transition";
import { PRE_2000_GIFTS_OVER_30B_MESSAGE } from "./pre-2000-gift-rate-transition";
import { familyBusinessMultiDoneeAutoTaxBase } from "./inheritance-required-inputs";
import { priorGiftsSpecialTreatmentLimitError } from "./special-treatment-era-rule";
import { priorGiftsSpecialTreatmentDoneeError } from "./special-treatment-era-rule";
import { inheritancePriorGiftsSpecialExclusionError } from "./special-treatment-exclusion-rule";
import { inheritancePriorGiftsSpecialDoneeError } from "./special-treatment-relation-rule";
import { inheritancePriorGiftsLegateeKinshipError } from "./prior-gift-legatee-kinship-rule";
import { inheritanceManualPriorGiftsError } from "./prior-gift-manual-row-rule";
import { priorGiftsSpecialDirectTaxError } from "./prior-gift-auto-tax";
import { priorGiftsOtherParentError } from "./prior-gift-other-parent";
import { priorGiftsDateError } from "./prior-gift-date-rule";
import { inheritancePriorGiftsTaxBaseError } from "./prior-gift-tax-base-rule";
import { FAMILY_BUSINESS_MULTI_DONEE_MESSAGE } from "./inheritance-required-inputs";
import { cohabitShareIssue } from "./inheritance-required-inputs";
import { cohabitMedicalUnanswered } from "./inheritance-required-inputs";
import { ANCILLARY_LAND_PARTIAL_MESSAGE } from "./inheritance-required-inputs";
import { nonPayerAllocationIssues } from "./inheritance-required-inputs";
import { reportedTaxBaseIssue } from "./inheritance-reported-filing";
import { emptyEstateIssue } from "@/lib/tax-engine/presumed-inheritance";
import { passbookEchoIssue, presumedEraIssue } from "@/lib/tax-engine/presumed-inheritance";
import { presumedWithoutHeirIssue } from "@/lib/tax-engine/presumed-inheritance";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { duplicateCohabitantIssues } from "@/lib/calc/cohabitant-duplicate-heir-rule";
import { duplicateHeirIssues } from "@/lib/calc/cohabitant-duplicate-heir-rule";
import { substituteRankConflictIssue } from "./inheritance-validate-substitute";
import { undividedWithoutHeirIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { kinshipDegreeMissingIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { corporateShareholderEraIssue } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateShareholderHeirLinkIssue } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateShareholderInputIssue } from "./corporate-shareholder-input-issue";
import { calcDividendDifferenceSection18_2 } from "@/lib/tax-engine/property-valuation/dividend-difference-section-63-2-3";
import type {
  InheritanceTaxInput,
  EstateItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { validateVacancyPortion } from "@/lib/calc/estate-item-vacancy-validate";
import { validateReceivableItem } from "./estate-item-receivable-validate";
import { trustScheduleIssue } from "./estate-item-trust-validate";
import { trustDateIssue } from "./estate-item-trust-validate";
import { validatePeriodicItem } from "./estate-item-periodic-validate";
import { validateIntangibleItem } from "./estate-item-intangible-validate";
import { disabledLifeTableMessage } from "./disabled-life-table-validate";
import { injectSavingsAccrualIfAuto } from "@/lib/tax-engine/property-valuation";
import { casualtyLossIssues } from "@/lib/calc/casualty-loss-input-issues";
import { section22ConflictIssues } from "@/lib/tax-engine/section22-major-shareholder-conflict";
import { validateUnlistedStockV2 } from "./inheritance-validate-unlisted";
import { farmingQualificationRequiredIssue } from "./inheritance-farming-issue";
import { listedStockPremiumError } from "./inheritance-validate-unlisted";
export { validateUnlistedStockV2 };
import { isCompleteResidentNumber } from "@/lib/calc/resident-number";
import { isPassportNumber } from "@/lib/calc/resident-number";
import { isLateFilingWithinDeadline } from "@/lib/tax-engine/late-filing-reduction";
import { lateFilingWithinDeadlineMessage } from "@/lib/tax-engine/late-filing-reduction";
import { underReportAmendmentIssue } from "@/lib/tax-engine/inheritance-gift-penalty";
import { heirLacksBirthDateSource } from "@/lib/calc/inheritance-required-inputs";
import { cohabitantBirthDateIssues } from "@/lib/calc/inheritance-required-inputs";
import { extraSpouseIndex } from "@/lib/calc/inheritance-required-inputs";
import { MULTIPLE_SPOUSE_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { fetusAndBirthDateIssues } from "@/lib/calc/inheritance-required-inputs";
import { ancillaryLandMissingKeys } from "@/lib/calc/inheritance-required-inputs";
import { foreignTaxBaseMissingIssue } from "@/lib/calc/inheritance-required-inputs";
import { shortTermReinheritIssue } from "@/lib/calc/inheritance-required-inputs";
import { foreignTaxResidencyIssue } from "@/lib/calc/inheritance-required-inputs";
import { validateAllExemptionInputs } from "./inheritance-validate-exemption";
import { exemptionOverEstateIssue } from "./inheritance-validate-exemption";
import { exemptRecipientUnassignedIssue } from "./inheritance-validate-exemption";
import { exemptOverReceivedIssue } from "./inheritance-validate-exemption";
import { directDeductionOverEstateIssue } from "./inheritance-estate-ceiling";
import { spouseActualOverCapIssue } from "./spouse-actual-cap-issue";
import { inheritanceSplitPaymentResult } from "./inheritance-split-payment";
import { inheritancePayableBaseTax } from "./inheritance-split-payment";
import { inheritancePayableBaseLabel } from "./inheritance-split-payment";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceSplitPaymentSlice } from "./inheritance-split-payment";
import type { InheritancePaymentInKindSlice } from "./inheritance-split-payment";
import { inheritancePaymentInKindFilingAmount } from "./inheritance-split-payment";
import { parseAmount } from "@/lib/calc/number-parse";
// 800줄 분리 — 외부 import 호환 보존 (feedback_800line_split_export_preservation)
export {
  validateExemptionAreaInput,
  validateExemptionItemAllocations,
  validateRelatedStockInput,
  validateAllExemptionInputs,
} from "./inheritance-validate-exemption";


/**
 * 800줄 분리 — 항목 단위 검증자는 `inheritance-validate-items.ts` 로 이동했다.
 *
 * ⚠️ `export … from` **만으로는 이 파일 스코프에 이름이 들어오지 않는다.** 아래
 *    오케스트레이터가 이 함수들을 직접 호출하므로 `import` 도 함께 있어야 한다
 *    (재export는 외부 import 사이트 보존용 —
 *    [[feedback_800line_split_export_preservation]]).
 */
import {
  validateFamilyBusinessEstateItem,
  validateFamilyBusinessDates,
  validateFamilyBusinessEnterpriseSize,
  validateFinancialSavingsFields,
  validateCryptoFields,
  validateEstateItemAllocations,
  validateDebtItemAllocations,
  validatePresumedItem,
  validatePriorGift,
  validateHeirReferences,
  validateCollateralDebtOptIn,
} from "./inheritance-validate-items";
import { presumedNonHeirAllocationIssues } from "./inheritance-validate-items";
export {
  validateFamilyBusinessEstateItem,
  validateFamilyBusinessDates,
  validateFamilyBusinessEnterpriseSize,
  validateFinancialSavingsFields,
  validateCryptoFields,
  validateEstateItemAllocations,
  validateDebtItemAllocations,
  validatePresumedItem,
  validatePriorGift,
  validateHeirReferences,
  validateCollateralDebtOptIn,
  warnCollateralDebtDuplication,
} from "./inheritance-validate-items";

// ────────────────────────────────────────────────────
// 통합 validation (마법사 마지막 단계 또는 API 호출 전)
// ────────────────────────────────────────────────────

/**
 * 전체 InheritanceTaxInput validation. 첫 오류 발견 시 그 메시지 반환.
 * 다중 오류 수집은 별도 호출자 책임 (필요 시 추후 확장).
 */
export function validateInheritanceTaxInput(
  input: InheritanceTaxInput,
): string | null {
  if (!input.deathDate) return "상속개시일을 입력하세요.";
  const unrealDeathDate = unrealDeathDateMessage(input.deathDate);
  if (unrealDeathDate) return unrealDeathDate;
  if (deathDateBelowTaxFloor(input.deathDate)) return PRE_2016_INHERITANCE_TAX_MESSAGE;
  // 2027.7.1. 이후 상속의 가업상속공제(개정 §18의2 미반영) — ⑫·4단계 진행과 같은 술어. 화면이 가업 칸을 숨기므로 아래 가업 요건 검사보다 먼저 본다
  if (familyBusinessAmendedClaim(input.deathDate, input.decedentType, input.deductionInput))
    return FAMILY_BUSINESS_AMENDED_MESSAGE;
  // 금액을 직접 입력한 가업상속공제의 경영 연수 — ⑫·4단계 진행과 같은 술어
  const fbYears = familyBusinessYearsIssue(input.deductionInput, input.decedentType, input.deathDate);
  if (fbYears) return fbYears.message;
  // 사전증여 행 증여일 공란·상속개시일보다 뒤(상증법 §13① 「상속개시일 전」 — 같은 날은 허용) — ⑫와 같은 술어·문구(두 목록)
  const priorDateErr =
    priorGiftsDateError(input.preGiftsWithin10Years, input.deathDate, "inheritance") ??
    priorGiftsDateError(input.creditInput?.priorGifts, input.deathDate, "inheritance");
  if (priorDateErr) return priorDateErr;
  // 법률 제6048호 부칙 §5 1호 — ⑫와 같은 술어
  if (inheritancePre2000GiftsOver30B(input.deathDate, input.preGiftsWithin10Years)) return PRE_2000_GIFTS_OVER_30B_MESSAGE;
  // 조특법 §30의5①·§30의6① 「상속인에게 증여」 켜진 특례 행 수증자 필수 — ⑫와 같은 술어. 아래 §30의6② 검사는 미선택 행을
  // 회차마다 다른 수증자로 세므로 그보다 먼저 본다(수증자를 고르라는 안내가 과세표준 직접 입력 안내보다 앞 — RO2612 별건 3)
  const specialDoneeRequiredErr =
    priorGiftsSpecialTreatmentDoneeError(input.preGiftsWithin10Years) ??
    priorGiftsSpecialTreatmentDoneeError(input.creditInput?.priorGifts);
  if (specialDoneeRequiredErr) return specialDoneeRequiredErr;
  // 조특법 §30의5⑭·§30의6⑦ 같은 수증자(doneeId)의 창업자금·가업승계 특례 행 공존 — ⑫와 같은 술어(수증자를 고른 뒤라 수증자 필수 다음)
  const specialExclusionErr =
    inheritancePriorGiftsSpecialExclusionError(input.preGiftsWithin10Years) ??
    inheritancePriorGiftsSpecialExclusionError(input.creditInput?.priorGifts);
  if (specialExclusionErr) return specialExclusionErr;
  // 조특법 §30의6② — ⑫와 같은 술어 (사전증여 목록·세액공제 목록 어느 쪽이든)
  if (
    familyBusinessMultiDoneeAutoTaxBase(input.preGiftsWithin10Years) ||
    familyBusinessMultiDoneeAutoTaxBase(input.creditInput?.priorGifts)
  )
    return FAMILY_BUSINESS_MULTI_DONEE_MESSAGE;
  const emptyEstateErr = emptyEstateIssue(input.estateItems.length, input.presumedItems);
  if (emptyEstateErr) return emptyEstateErr;

  // ⑧ 장례비 음수 가드 (상증령 §9②) — Zod min(0) 통과 후에도 방어적 검증
  if (input.funeralExpense < 0) return "일반 장례비는 0원 이상이어야 합니다.";
  if (input.funeralBonganExpense !== undefined && input.funeralBonganExpense < 0) {
    return "봉안시설·자연장지 비용은 0원 이상이어야 합니다.";
  }
  if (input.heirs.length === 0)
    return "상속인·수유자를 1명 이상 등록하세요. (협의분할·법정상속분 안분의 기준)";
  // 「배우자」 카드 2장 — 배분 검사보다 먼저(둘째 배우자를 「수유자로 바꾸세요」로 안내하지 않는다). ⑫·1단계 진행과 같은 술어
  if (extraSpouseIndex(input.heirs) >= 0) return MULTIPLE_SPOUSE_MESSAGE;
  // 대습 원래순위 혼합 — ⑫·1단계 진행과 같은 술어. 뒤의 배분 검사(「수유자로 바꾸세요」)보다 먼저 원인을 말한다
  const rankErr = substituteRankConflictIssue(input.heirs);
  if (rankErr) return rankErr;
  // 직계존속·4촌 이내 방계의 촌수 빈칸(민법 §1000②) — 배분 검사보다 먼저(상속인이 아닌 것으로 안내하지 않는다). ⑫·1단계 진행과 같은 술어
  const degreeErr = kinshipDegreeMissingIssue(input.heirs);
  if (degreeErr) return degreeErr;
  const undividedErr = undividedWithoutHeirIssue(input.estateItems, input.heirs);
  if (undividedErr) return undividedErr;
  // 영리법인 주주의 납부의무자 범위(상속개시일별) — ⑫·단계 진행과 같은 술어
  const shareholderEraErr = corporateShareholderEraIssue(input.heirs, input.deathDate);
  if (shareholderEraErr) return shareholderEraErr.message;
  // 주주 성명 빈칸·지분율 합 100% 초과 — ⑫ heirSchema.shareholders와 같은 조건·단계 진행과 같은 술어
  const shareholderInputErr = corporateShareholderInputIssue(input.heirs);
  if (shareholderInputErr) return shareholderInputErr;
  // 「입력된 상속인」 연결은 상속인이어야 한다 — ⑫·단계 진행과 같은 술어
  const shareholderLinkErr = corporateShareholderHeirLinkIssue(input.heirs);
  if (shareholderLinkErr) return shareholderLinkErr.message;

  // ⑧ 주민등록번호 필수 (자연인 전 관계, 법인 제외) — 앞 6자리에서 생년월일·성별 도출
  //    (계획서 의견1: 13자리 입력 받되 앞 7자리만 파싱, 뒷자리 체크섬 미검증)
  //    생년월일 원천 누락 판정은 ⑫와 같은 술어(`heirLacksBirthDateSource`).
  for (const heir of input.heirs) {
    if (heir.relation === "corporate") continue;
    const who = heir.name?.trim() || "상속인";
    const passport = isPassportNumber(heir.residentNumber ?? "");
    if (heir.residentNumber && !passport && !isCompleteResidentNumber(heir.residentNumber)) {
      return `${who}의 주민등록번호 형식이 올바르지 않습니다. (13자리 숫자)`;
    }
    if (heirLacksBirthDateSource(heir)) {
      if (passport) return `${who}의 생년월일을 직접 입력하세요. (여권번호에서는 생년월일을 알 수 없습니다)`;
      // 외국인 등록번호 등으로 주민번호가 없으면 생년월일 직접입력을 허용 (fallback)
      return heir.residentNumber
        ? `${who}의 주민등록번호 앞자리에서 생년월일을 도출할 수 없습니다. 앞 7자리를 확인하거나 생년월일을 직접 입력하세요.`
        : `${who}의 주민등록번호를 입력하세요. (생년월일·성별 자동 도출 — 미입력 시 생년월일 직접 입력)`;
    }
  }

  // 동거가족 생년월일 — ⑫·1단계 진행과 같은 술어
  const [dependentBirthIssue] = cohabitantBirthDateIssues(input.deductionInput?.cohabitantDependents);
  if (dependentBirthIssue) return dependentBirthIssue.message;

  // 태아 표시 ↔ 생년월일 모순 · 태아 수증자 — ⑫·1단계 진행과 같은 술어
  const [fetusIssue] = [input.preGiftsWithin10Years, input.creditInput?.priorGifts].flatMap((priorGifts) =>
    fetusAndBirthDateIssues({
      heirs: input.heirs,
      cohabitantDependents: input.deductionInput?.cohabitantDependents,
      priorGifts,
      deathDate: input.deathDate,
    }),
  );
  if (fetusIssue) return fetusIssue.message;

  // 같은 사람을 두 번 넣은 입력(상속인끼리·동거가족) — ⑫·1단계 진행과 같은 술어
  const [duplicateHeir] = duplicateHeirIssues(input.heirs);
  if (duplicateHeir) return duplicateHeir.message;
  const [duplicateCohabitant] = duplicateCohabitantIssues(input.heirs, input.deductionInput?.cohabitantDependents);
  if (duplicateCohabitant) return duplicateCohabitant.message;

  // ⑧ 장애인공제(§20①4호)는 성별·연령별 기대여명 필요 → 장애인 heir 성별 필수 (자동추정 금지)
  //    상속인이 아닌 카드(수유자·뒤 순위 친족)는 공제 대상이 아니라 칸도 없다 — ⑫와 같은 술어
  const statutoryIds = statutoryHeirIds(input.heirs);
  for (const heir of input.heirs) {
    const claimsDisabled = heir.isDisabled === true && statutoryIds.has(heir.id);
    if (claimsDisabled && !heir.gender) {
      const who = heir.name?.trim() || "장애인 상속인";
      return `${who}의 성별을 입력하세요. (장애인공제 §20①4호 — 성별·연령별 기대여명 기준)`;
    }
    // 상속개시일에 쓸 생명표가 없으면 기대여명 직접 입력 (⑧↔⑫ 같은 leaf)
    const lt = claimsDisabled ? disabledLifeTableMessage(heir, input.deathDate, "장애인 상속인") : null;
    if (lt) return lt;

    // ⑧ Phase 4: §23의2② 부득이사유 날짜 정합성 검증 (비차단 경고 사유는 엔진 처리)
    if (heir.cohabitReasons && heir.cohabitReasons.length > 0) {
      const who = heir.name?.trim() || "동거 상속인";
      for (const reason of heir.cohabitReasons) {
        if (!reason.startDate || !reason.endDate) return `${who}의 함께 살지 못한 기간에 시작일과 종료일을 모두 입력하세요.`;
        if (reason.startDate >= reason.endDate) {
          return `${who}의 부득이사유 종료일(${reason.endDate})은 시작일(${reason.startDate})보다 늦어야 합니다.`;
        }
        // 종료일이 상속개시일보다 늦으면 엔진이 상속개시일까지로 자른다
      }
    }
  }

  const medical = cohabitMedicalUnanswered(input.heirs, input.deathDate);
  if (medical) return medical.message;

  // ⑧ 동거가족(§20 P1, 시령 §18①) 장애인도 동일 — 성별 필수 (자동추정 금지)
  for (const dep of input.deductionInput?.cohabitantDependents ?? []) {
    if (dep.isDisabled === true && !dep.gender) {
      const who = dep.name?.trim() || "동거가족";
      return `${who}의 성별을 입력하세요. (장애인공제 §20①4호 — 성별·연령별 기대여명 기준)`;
    }
    const lt = disabledLifeTableMessage(dep, input.deathDate, "동거가족");
    if (lt) return lt;
  }

  // 비과세·불산입 입력 검증 (면적 §8③ + 특수관계법인 주식 §16② + 협의분할) — 단일 집계
  const exemptionErr = validateAllExemptionInputs(input.exemptions, input);
  if (exemptionErr) return exemptionErr;

  // §63④ 예금 auto 모드 pre-inject (H-1 패턴): 협의분할 합계 검증에 정확한 평가액 반영
  const deathDateObj = input.deathDate ? new Date(input.deathDate) : undefined;
  for (const rawItem of input.estateItems) {
    // §63④ 자동 계산 필수 필드 검증 (⑧ 동기화 지점)
    const sf = validateFinancialSavingsFields(rawItem);
    if (sf) return sf;
    // §60② 가상자산 필수 필드 검증 (⑧ 동기화 지점)
    const cf = validateCryptoFields(rawItem);
    if (cf) return cf;
    // 채권 현가할인 시기·입회금 5년 간주 (⑧↔⑫ 같은 leaf)
    const rce = validateReceivableItem(rawItem, input.deathDate);
    if (rce) return rce;
    // §61 신탁수익권 수익 일정·평가기준일 시기 (⑧↔⑫ 같은 leaf)
    const tbi = trustScheduleIssue(rawItem) ?? trustDateIssue(rawItem, input.deathDate);
    if (tbi) return tbi.message;
    // 정기금 시기(2004.1.1.·2011.1.1.)·필수 입력 (⑧↔⑫ 같은 leaf)
    const pe = validatePeriodicItem(rawItem, input.deathDate);
    if (pe) return pe;
    // 무체재산권 연도별 확정 수입 — 행 수=잔존연수 (⑧↔⑫ 같은 leaf)
    const ie = validateIntangibleItem(rawItem, input.deathDate);
    if (ie) return ie;
    // auto 모드 pre-inject — 미수이자·원천징수세액 주입 후 협의분할 검증
    const item = deathDateObj ? injectSavingsAccrualIfAuto(rawItem, deathDateObj) : rawItem;
    const e = validateEstateItemAllocations(item, input.deathDate);
    if (e) return e;
    // 가업상속공제 배타성·정합성 (2026-05-21, 상증법 §18의2)
    const fbe = validateFamilyBusinessEstateItem(item, input.deductionInput?.familyBusiness);
    if (fbe) return fbe;
    // 담보채무 §14 자동공제 opt-in 검증 (B8, 설계 §3-5)
    const cde = validateCollateralDebtOptIn(item);
    if (cde) return cde;
    // §61⑤ 미임대(공실) 부분 입력 정합 (rental-vacancy-portion)
    const ve = validateVacancyPortion(item);
    if (ve) return ve;
  }
  // §23의2 동거주택 상속인별 지분(협의분할) 미입력 — 엔진 share_missing과 같은 술어 (⑧↔⑫ 같은 leaf)
  const csi = cohabitShareIssue(input.estateItems, input.deductionInput, input.decedentType);
  if (csi) return csi.message;
  // 가업상속공제 요건 날짜 정합성 (Phase 1, 2026-06-02)
  const fbDateErr = validateFamilyBusinessDates(
    input.deductionInput?.familyBusiness,
    input.deathDate,
  );
  if (fbDateErr) return fbDateErr;
  // 기업 규모 요건 필수 입력 (IG-035 — 미입력이 「통과」로 굳는 것을 차단)
  const fbSizeErr = validateFamilyBusinessEnterpriseSize(input.deductionInput?.familyBusiness, input.deathDate);
  if (fbSizeErr) return fbSizeErr;
  // 가업상속인 미지정·재직구간 한쪽 날짜·추가 가업의 연수·재산 (⑧↔⑫ 같은 leaf)
  const fbIssue = familyBusinessInputIssues(input.deductionInput, input.heirs, input.estateItems, input.deathDate)[0];
  if (fbIssue) return fbIssue.message;
  const fbLeased = familyBusinessLeasedValueIssues(input.deductionInput, input.estateItems, input.deathDate)[0];
  if (fbLeased) return fbLeased.message;
  if (input.debtItems) {
    for (const di of input.debtItems) {
      const e = validateDebtItemAllocations(di);
      if (e) return e;
    }
  }
  // §15 상속추정 시기 — ⑫ superRefine·단계 진행 게이트와 같은 술어
  const presumedEraErr = presumedEraIssue(input.deathDate, input.presumedItems?.length ?? 0);
  if (presumedEraErr) return presumedEraErr;
  const presumedHeirErr = presumedWithoutHeirIssue(input.presumedItems, input.heirs, input.deathDate);
  if (presumedHeirErr) return presumedHeirErr;
  const passbookErr = passbookEchoIssue(input.deathDate, input.presumedItems);
  if (passbookErr) return passbookErr;
  if (input.presumedItems) {
    for (const pi of input.presumedItems) {
      const e = validatePresumedItem(pi, input.deathDate);
      if (e) return e;
    }
  }
  for (const gift of input.preGiftsWithin10Years) {
    const e = validatePriorGift(gift);
    if (e) return e;
  }
  // 조특법 §30의5①·§30의6① 특례 증여자 요건 — 수증자(상속인)가 자녀·대습 손자녀·세대생략 수유자가 아닌 특례 행 (⑫와 같은 술어)
  const specialDoneeErr =
    inheritancePriorGiftsSpecialDoneeError(input.preGiftsWithin10Years, input.heirs) ??
    inheritancePriorGiftsSpecialDoneeError(input.creditInput?.priorGifts ?? [], input.heirs);
  if (specialDoneeErr) return specialDoneeErr;
  // 수증자가 피상속인과의 관계를 고르지 않은 수유자 — 증여재산공제(§53)를 정할 수 없다 (⑫와 같은 술어)
  const kinshipErr =
    inheritancePriorGiftsLegateeKinshipError(input.preGiftsWithin10Years, input.heirs) ??
    inheritancePriorGiftsLegateeKinshipError(input.creditInput?.priorGifts ?? [], input.heirs);
  if (kinshipErr) return kinshipErr;
  // 수증자를 고르지 않은 행의 관계·증여 당시 미성년 여부 미선택 — 자동 성년·공제 0으로 두지 않는다 (⑫와 같은 술어)
  const manualErr =
    inheritanceManualPriorGiftsError(input.preGiftsWithin10Years, input.deathDate, input.heirs) ??
    inheritanceManualPriorGiftsError(input.creditInput?.priorGifts ?? [], input.deathDate, input.heirs);
  if (manualErr) return manualErr;
  // 조특법 §30의5①·§30의6① 한도 초과 특례 행 — ⑫ refineInheritanceRequiredInputs와 같은 술어 (결정 2-1 ①)
  const specialLimitErr =
    priorGiftsSpecialTreatmentLimitError(input.preGiftsWithin10Years) ??
    priorGiftsSpecialTreatmentLimitError(input.creditInput?.priorGifts ?? []);
  if (specialLimitErr) return specialLimitErr;
  // 자동값을 계산하지 않는 특례 행(§30의6② 다수 수증자·수증자 미선택)의 빈·예전 기납부 증여세 — ⑫와 같은 술어
  const specialDirectErr =
    priorGiftsSpecialDirectTaxError(input.preGiftsWithin10Years) ??
    priorGiftsSpecialDirectTaxError(input.creditInput?.priorGifts);
  if (specialDirectErr) return specialDirectErr;
  // 다른 부모 증여 칸은 증여일·가액을 함께 — 한쪽만 있으면 자동 기납부가 조용히 단건값으로 남는다
  const otherParentErr =
    priorGiftsOtherParentError(input.preGiftsWithin10Years) ??
    priorGiftsOtherParentError(input.creditInput?.priorGifts);
  if (otherParentErr) return otherParentErr;
  // 사전증여 행 과세표준 > 증여재산가액(앞 회차 합산 ⑤ 오입력 — 서면4팀-916) — ⑫와 같은 술어·문구(두 목록, RO2612 별건 3 결정 3-2)
  const taxBaseErr =
    inheritancePriorGiftsTaxBaseError(input.preGiftsWithin10Years) ??
    inheritancePriorGiftsTaxBaseError(input.creditInput?.priorGifts);
  if (taxBaseErr) return taxBaseErr;
  // 비상장주식 V2 입력 검증 (Phase 5-A)
  // ctx.evaluationDateFallback = deathDate — UI display fallback과 동일 fallback 인식 (CLAUDE.md ⑧)
  const evalCtx = { evaluationDateFallback: input.deathDate, requireEvaluationDateMatch: true }; // U-25
  for (const item of input.estateItems) {
    const e = validateUnlistedStockV2(item, evalCtx);
    if (e) return e;
    const lsErr = validateListedStockBesshi(item, input.deathDate);
    if (lsErr) return lsErr;
  }
  // 비과세·불산입 인정액 합 > 상속재산가액 — 재산 입력 검증을 지난 뒤에 평가한다. ⑫·단계 진행과 같은 헬퍼
  const overEstateErr = exemptionOverEstateIssue(input);
  if (overEstateErr) return overEstateErr;
  // 상속인이 아닌 곳이 받은 사건의 비과세·불산입 받은 사람 — ⑫·단계 진행과 같은 술어 (N-07)
  const recipientErr = exemptRecipientUnassignedIssue(input.exemptions, input.estateItems, input.heirs);
  if (recipientErr) return recipientErr;
  // 배우자 실제 상속액 상한 — ⑫·4단계 진행과 같은 헬퍼 (N-33)
  const spouseCapErr = spouseActualOverCapIssue(input);
  if (spouseCapErr) return spouseCapErr;
  const refErrs = validateHeirReferences(
    input.heirs,
    input.preGiftsWithin10Years,
    input.estateItems,
    input.debtItems ?? [],
    input.presumedItems ?? [],
    input.exemptions,
  );
  if (refErrs.length > 0) return refErrs[0];
  // 상속인·수유자가 아닌 사람에게 배분 — ⑫·단계 진행과 같은 술어. 상속인 id·대습 입력 검사 뒤에 본다
  const nonPayerErr = nonPayerAllocationIssues(input)[0];
  if (nonPayerErr) return nonPayerErr.message;
  // 추정상속재산의 상속인 아닌 배분(영리법인·수유자·비영리법인) — ⑫와 같은 술어 (N-20 · Q-19)
  const nonHeirPresumedErr = presumedNonHeirAllocationIssues(input)[0];
  if (nonHeirPresumedErr) return nonHeirPresumedErr.message;
  // 비과세·불산입의 상속인별 몫 > 받은 재산 — 상속인 참조·배분 검사 뒤에 본다. ⑫·단계 진행과 같은 헬퍼
  const overReceivedErr = exemptOverReceivedIssue(input);
  if (overReceivedErr) return overReceivedErr;
  // 순 금융재산·영농 직접 입력 > 상속재산가액 — ⑫·4단계 진행과 같은 헬퍼
  const directOver = directDeductionOverEstateIssue(input);
  if (directOver) return directOver.message;
  // 2016.2.5. 전 상속 — 영농 상속인을 알 수 없는데 2명 이상이 받는다. ⑫·5단계 진행과 같은 술어
  const farmingUnknown = farmingQualificationRequiredIssue(input);
  if (farmingUnknown) return farmingUnknown;

  // §30 단기재상속 교차검증 — 자동 안분 fallback 금지 (feedback_no_silent_apportion_fallback)
  // ⑫와 같은 leaf(`shortTermReinheritIssue`). ⑧ 체크리스트 "shortTermReinherit" 비활성 시
  // buildInput에서 필드 전부 undefined 전달 → 검증 완전 통과 (UI 통과 ↔ validate 차단 모순 없음).
  const stIssue = shortTermReinheritIssue(input.creditInput, input.deathDate);
  if (stIssue) return stIssue.message;

  // §29 거주자 요건 — ⑫와 같은 leaf
  const foreignResidency = foreignTaxResidencyIssue(input.creditInput, input.decedentType);
  if (foreignResidency) return foreignResidency.message;

  // §29 국외 상속재산 과세표준 필수 — ⑫와 같은 leaf
  const foreignBase = foreignTaxBaseMissingIssue(input.creditInput, input.decedentType);
  if (foreignBase) return foreignBase.message;

  // §29 외국납부세액공제 교차검증 (상증령 §21①)
  // ⑧ 체크리스트 "foreignTax" 비활성 시 buildInput에서 foreignTaxPaid·foreignInheritanceTaxBase
  //    모두 undefined 전달 → 아래 if(base != null) / if(paid == null) 분기 전부 미진입.
  //    UI 통과 ↔ validate 차단 모순 없음 (CLAUDE.md ⑧).
  const foreignCreditInput = input.creditInput;
  if (foreignCreditInput) {
    const base = foreignCreditInput.foreignInheritanceTaxBase;
    const paid = foreignCreditInput.foreignTaxPaid;
    // V-29-2: 음수 차단 (Zod nonnegative 동기화)
    if (base != null && base < 0) {
      return "외국납부세액공제 §29: 국외 상속재산 과세표준은 0 이상이어야 합니다.";
    }
    // V-29-3: 과세표준만 입력 + 외국납부세액 미입력 → 무의미 입력 차단 (역방향은 위 foreignTaxBaseMissingIssue)
    if (base != null && base > 0 && (paid == null || paid <= 0)) {
      return "외국납부세액공제 §29: 국외 상속재산 과세표준을 입력하려면 외국에서 납부한 상속세액도 입력해야 합니다.";
    }
  }

  // §23 재해손실공제 — ⑫와 같은 술어
  const casualtyIssue = casualtyLossIssues(input.deductionInput?.casualtyLoss, input)[0];
  if (casualtyIssue) return casualtyIssue.message;

  // §22② 최대주주 — 다른 칸의 최대주주 답과 어긋나면 고를 때까지 막는다. ⑫·단계 진행과 같은 술어
  const section22Issue = section22ConflictIssues(input)[0];
  if (section22Issue) return section22Issue.message;

  // ⑧ G4 §23의2① 주택부수토지 면적한도 — 다섯 칸 중 일부만 입력 차단 (전부 또는 전무)
  // 자동 안분 fallback 금지: 미입력=차감 없음이므로, 일부만 입력 시 의도 불명확 → 오류 차단
  //    ⑫와 같은 술어(`ancillaryLandMissingKeys`).
  {
    if (ancillaryLandMissingKeys(input.deductionInput).length > 0) {
      return ANCILLARY_LAND_PARTIAL_MESSAGE;
    }
  }

  /**
   * ⑧ 🔴 G-07 B1 — 신고불성실가산세 축 필수 입력 (「국세기본법」 §47의2·§47의3).
   *
   * 미입력을 통과시키면 엔진이 **조용히 납세자에게 불리한 값**을 낸다 —
   * 기한후신고일이 없으면 §48②2호 감면 구간을 가를 수 없어 감면율 0(가산세 전액)이 되고,
   * 당초 신고세액이 없으면 §47의3① base 가 결정세액 전액이 되어 과대 산출된다.
   * 「자동 안분 fallback 금지 — 미입력은 검증 오류로 차단」과 같은 층위다.
   */
  {
    const fp = input.filingPenalty;
    if (fp?.filingStatus === "late" && !fp.actualFilingDate) {
      return "기한후신고일을 입력하세요. (국세기본법 §48②2호 감면 구간 판정에 필요)";
    }
    // 연장된 법정신고기한(국세기본법 §5①) 이내면 기한 후 신고가 아니다 — ⑫와 같은 술어
    if (fp?.filingStatus === "late" && fp.statutoryDeadline && isLateFilingWithinDeadline(fp.statutoryDeadline, fp.actualFilingDate)) {
      return lateFilingWithinDeadlineMessage(fp.statutoryDeadline);
    }
    const reportedErr = reportedTaxBaseIssue(input);
    if (reportedErr) return reportedErr;
    if (fp?.filingStatus === "on_time" && fp.isUnderReported) {
      if (fp.originalFiledTax === undefined) {
        return "당초 신고세액을 입력하세요. (국세기본법 §47의3① 「과소신고한 납부세액」 산정에 필요)";
      }
      if (fp.originalFiledTax < 0) {
        return "당초 신고세액은 0원 이상이어야 합니다.";
      }
    }
    // 수정신고일·적용제외 금액 — ⑫와 같은 술어
    const amendment = underReportAmendmentIssue(fp);
    if (amendment) return amendment.message;
    /**
     * 🔴 G-07 B3 — 납부지연가산세(§47의4). 미납세액이 있는데 **법정납부기한이 없으면**
     * 산정기간을 세울 수 없어 가산세가 조용히 0이 된다(납세자에게 유리한 방향의 침묵도
     * 결함이다 — 실제 고지세액과 갈린다).
     *
     * 🔑 기한을 **자동으로 채우지 않는다** — 상증법 §70①은 연부연납·납부유예·물납
     *    신청분을 자진납부 대상에서 빼고 §70② 분납은 기한이 2개월 뒤다.
     */
    if ((fp?.unpaidTax ?? 0) > 0 && !fp?.paymentDeadline) {
      return "법정납부기한을 입력하세요. (국세기본법 §47의4①1호 산정기간의 기산점)";
    }
  }

  return null;
}

// ────────────────────────────────────────────────────
// 상장주식 평가조서(갑·을) 입력 검증 — §63②3호·§63③ 분기
// Plan: docs/00-pm/listed-stock-besshi-form-replica.plan.md
// 정책: 자동 fallback 금지 ([[feedback_no_silent_apportion_fallback]])
// ────────────────────────────────────────────────────

/**
 * §63②3호 신주의 배당차액 입력(액면·배당률·사업연도개시일·배당기산일) 누락·모순 문구 — 시행규칙 §18②.
 * ⑧(validateListedStockBesshi)과 주식 평가 도구가 같은 술어를 쓴다. 신주가 아니면 null.
 */
export function listedNewShareDividendError(item: EstateItem): string | null {
  if (!item.isCapitalIncreaseUnlistedShare) return null;
  const r = calcDividendDifferenceSection18_2(item);
  return r.ok ? null : `자산 "${item.name}" ${r.error}`;
}

export function validateListedStockBesshi(item: EstateItem, evaluationDate?: string): string | null {
  if (item.category !== "listed_stock") return null;

  // ⑫ listedStockItemSchema 필수 두 칸 — 종전에는 ⑧을 통과하고 서버에서 400(SV-B3)
  if (!(item.listedStockAvgPrice != null && item.listedStockAvgPrice > 0)) {
    return `자산 "${item.name}" — 전후 2개월 종가 단순평균(원/주) 입력 필요`;
  }
  const shares = item.listedStockShares;
  if (!(shares != null && Number.isInteger(shares) && shares > 0)) {
    return `자산 "${item.name}" — 보유 주식 수 입력 필요 (1주 이상 정수)`;
  }

  // §63②3호 분기 활성 시 액면가·배당률·배당기산일 필수
  if (item.isCapitalIncreaseUnlistedShare) {
    if (!item.faceValuePerShare || item.faceValuePerShare <= 0) {
      return `자산 "${item.name}" §63②3호 — 1주당 액면가 입력 필요`;
    }
    if (item.priorDividendRate == null || item.priorDividendRate < 0) {
      return `자산 "${item.name}" §63②3호 — 직전기 배당률 입력 필요 (0 허용)`;
    }
    // 사업연도개시일·배당기산일·일수 — 엔진·Zod(⑫)·주식 평가 도구와 같은 술어 (시행규칙 §18② 배당차액)
    const dividendError = listedNewShareDividendError(item);
    if (dividendError) return dividendError;
  }

  // §63③ 최대주주 할증 입력(연혁·규모·9호·§53⑧2호) — ⑫ 루트 refine·주식 평가 도구와 같은 술어
  return listedStockPremiumError(item, evaluationDate);
}


// ────────────────────────────────────────────────────
// 비상장주식 V2 평가 입력 검증 (Phase 5-A)
// Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
// KoreanLaw 검증 2026-05-22: §54④ 4호 삭제 / 조특법 §101 삭제
// ────────────────────────────────────────────────────


/**
 * ⑧ 분납 희망액 한도(상증법 §70②·상증령 §66②) — 결정세액을 받은 뒤(결과 화면 진입 전) 부른다.
 * 한도는 «§70①에 따라 납부할 금액»(결정세액 − §74 징수유예 − 물납 신청액, `inheritancePayableBaseTax`)에 달려 있어
 * 계산 전 단계 검증으로는 볼 수 없다. 빈칸은 최대 분납액으로 신청한 것으로 보아 통과한다
 * (분납 카드·별지9호 ㊹와 같은 calcInstallmentSplit — `inheritance-split-payment.ts`).
 * `paymentInKindRequested` = 별지9호 ㊸(`inheritancePaymentInKindFilingAmount`) — 물납과 분납을 함께 신청한 경우(§70①6호).
 */
export function validateInheritanceSplitPaymentLimit(
  result: Pick<InheritanceTaxResult, "finalTax" | "culturalHeritageDeferredTax">,
  slice: InheritanceSplitPaymentSlice,
  paymentInKindRequested?: number,
): string | null {
  const base = inheritancePayableBaseTax(result, { paymentInKindRequested });
  const split = inheritanceSplitPaymentResult(base, slice);
  if (!split?.applied || !slice.splitPaymentAmount) return null;
  const requested = parseAmount(slice.splitPaymentAmount);
  if (requested <= split.maxSplitAmount) return null;
  const baseLabel = inheritancePayableBaseLabel(result, { paymentInKindRequested });
  const basis = baseLabel
    ? `납부할 세액 ${base.toLocaleString("ko-KR")}원(${baseLabel})`
    : `결정세액 ${base.toLocaleString("ko-KR")}원`;
  return (
    `분납 희망액(${requested.toLocaleString("ko-KR")}원)이 최대 분납액(${split.maxSplitAmount.toLocaleString("ko-KR")}원)을 넘습니다. ` +
    `${basis} 기준 한도(2천만원 이하는 1천만원 초과분, 2천만원 초과는 세액의 50%)입니다. ` +
    "희망액을 한도 이하로 고치거나 비워 두세요(비우면 최대 분납액으로 신청합니다)."
  );
}

/**
 * ⑧ 결과 도착 후 분납 한도 검증의 호출 인자 조립 — 폼(InheritanceTaxForm)이 부르는 단일 진입점.
 * 물납 신청액(㊸)은 결과 화면과 같은 헬퍼·같은 자산 목록으로 계산해 넘긴다(§70①6호 — 카드·㊹ 기준과 같은 한도).
 * `estateItems` = 결과 화면에 넘기는 재산 목록과 같은 변환(폼 autoAllItems).
 */
export function validateInheritanceSplitPaymentForResult(
  result: InheritanceTaxResult,
  form: InheritanceSplitPaymentSlice & InheritancePaymentInKindSlice,
  estateItems: EstateItem[],
): string | null {
  return validateInheritanceSplitPaymentLimit(
    result,
    form,
    inheritancePaymentInKindFilingAmount(result, estateItems, form),
  );
}

/**
 * 상속세 폼 — **단계 오류 수집·문구 변환**.
 *
 * `InheritanceTaxForm.tsx`에서 분리했다(800줄 정책). 그 파일은 폼 상태·렌더링을 맡고,
 * 여기는 필드 라벨·API 오류 포매팅·단계별 필수값 수집만 맡는다(순수 함수 · leaf).
 */
import { validateSubstituteHeirs } from "@/lib/calc/inheritance-validate-substitute";
import { heirIdentityIssue } from "@/lib/calc/inheritance-required-inputs";
import { heirDisabledCohabitIssue } from "@/lib/calc/inheritance-required-inputs";
import { cohabitantDisabledIssue } from "@/lib/calc/inheritance-required-inputs";
import { withoutHiddenCohabitPeriods } from "@/lib/calc/inheritance-required-inputs";
import { shortTermReinheritOrdinal } from "@/lib/tax-engine/credits/short-term-reinheritance";
import { undividedWithoutHeirIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { kinshipDegreeMissingIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { substituteRankIssue } from "@/lib/calc/inheritance-validate-substitute";
import { presumedWithoutHeirIssue } from "@/lib/tax-engine/presumed-inheritance";
import { deathDateBelowTaxFloor } from "@/lib/calc/inheritance-required-inputs";
import { extraSpouseIndex } from "@/lib/calc/inheritance-required-inputs";
import { MULTIPLE_SPOUSE_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { fetusAndBirthDateIssues } from "@/lib/calc/inheritance-required-inputs";
import { cohabitantBirthDateIssues } from "@/lib/calc/inheritance-required-inputs";
import { duplicateCohabitantIssues } from "@/lib/calc/cohabitant-duplicate-heir-rule";
import { duplicateHeirIssues } from "@/lib/calc/cohabitant-duplicate-heir-rule";
import { PRE_2016_INHERITANCE_TAX_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { unrealDeathDateMessage } from "@/lib/calc/inheritance-required-inputs";
import { familyBusinessAmendedClaim } from "@/lib/calc/inheritance-required-inputs";
import { additionalBusinessSizeIssues, familyBusinessYearsIssue } from "@/lib/calc/family-business-input-issues";
import { familyBusinessLeasedValueIssues } from "@/lib/calc/family-business-input-issues";
import { FAMILY_BUSINESS_AMENDED_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { isManualItemActive } from "@/lib/calc/inheritance-deduction-checklist";
import { cohabitShareIssue } from "@/lib/calc/inheritance-required-inputs";
import { cohabitMedicalUnanswered } from "@/lib/calc/inheritance-required-inputs";
import { isCohabitHouseItem } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { nonPayerAllocationIssues } from "@/lib/calc/inheritance-required-inputs";
import { presumedNonHeirAllocationIssues } from "@/lib/calc/inheritance-validate-items";
import { relatedStockBusinessYearIssue } from "@/lib/calc/inheritance-validate-exemption";
import { exemptionOverEstateIssue } from "@/lib/calc/inheritance-validate-exemption";
import { exemptRecipientUnassignedIssue } from "@/lib/calc/inheritance-validate-exemption";
import { exemptOverReceivedIssue } from "@/lib/calc/inheritance-validate-exemption";
import { directDeductionOverEstateIssue } from "@/lib/calc/inheritance-estate-ceiling";
import { unassignedDebtIssue } from "@/lib/calc/inheritance-unassigned-debt-issue";
import { spouseActualOverCapIssue } from "@/lib/calc/spouse-actual-cap-issue";
import { buildInheritanceEngineItems } from "@/lib/calc/inheritance-engine-items";
import { buildLegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";
import { validateFinancialSavingsFields } from "@/lib/calc/inheritance-validate";
import { validateCryptoFields } from "@/lib/calc/inheritance-validate";
import { validateReceivableItem } from "@/lib/calc/estate-item-receivable-validate";
import { trustScheduleIssue } from "@/lib/calc/estate-item-trust-validate";
import { trustDateIssue } from "@/lib/calc/estate-item-trust-validate";
import { validatePeriodicItem } from "@/lib/calc/estate-item-periodic-validate";
import { validateIntangibleItem } from "@/lib/calc/estate-item-intangible-validate";
import { validateVacancyPortion } from "@/lib/calc/estate-item-vacancy-validate";
import { emptyEstateIssue } from "@/lib/tax-engine/presumed-inheritance";
import { section22FormIssues } from "@/lib/calc/financial-deduction-form";
import { passbookEchoIssue, presumedEraIssue, presumedItemIssue } from "@/lib/tax-engine/presumed-inheritance";
import { corporateShareholderEraIssue } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateShareholderHeirLinkIssue } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateShareholderInputIssue } from "@/lib/calc/corporate-shareholder-input-issue";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate";
import { validateListedStockBesshi } from "@/lib/calc/inheritance-validate";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import type { FormState } from "@/components/calc/inheritance/shared";
import { installmentMaxYearsFor } from "@/components/calc/inheritance/shared";
import { resolveInheritanceFilingStatus } from "@/components/calc/inheritance/shared";
import { installmentFbIssues } from "@/lib/calc/inheritance-installment-family-business";
import { acceptanceStockShares } from "@/lib/tax-engine/credits/payment-in-kind-acceptance";
import { capitalChangeIssues } from "@/lib/calc/payment-in-kind-capital-change";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { isSplitPaymentBeforeEnactment } from "@/lib/calc/inheritance-gift-filing-deadline";
import { getInheritanceFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritanceFilingAddressOf } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritancePriorGiftsLegateeKinshipError } from "@/lib/calc/prior-gift-legatee-kinship-rule";
import { inheritanceManualPriorGiftIssuesAt } from "@/lib/calc/prior-gift-manual-row-rule";
import { legacyGlobalGenerationSkipError } from "@/lib/calc/inheritance-legacy-generation-skip";
import { farmingQualificationRequiredIssue } from "@/lib/calc/inheritance-farming-issue";
import { farmingRequiresWholeTransfer } from "@/lib/calc/farming-asset-eligibility";
import { suggestFarmingAssetValue } from "@/lib/calc/inheritance-deduction-suggest";



// ============================================================
// API 에러 상세화 — Zod issues → 한국어 라벨 + 메시지
// ============================================================

/**
 * Zod issue path 세그먼트 → 한국어 라벨.
 *
 * 🔴 IG-157: 이 표는 **실제 `inheritanceTaxInputSchema` 키와 맞아야** 의미가 있다.
 * 종전엔 표에만 있고 스키마엔 없는 키(`inheritanceDate`·`reportDate`·`priorGiftsTotal`·
 * `decedentRelation`·`hasSpouse`·`hasLinealDescendant`·`filedWithinDeadline` 등)가 섞여 있었고,
 * 반대로 최상위 20개 키 중 라벨이 있는 것은 3개뿐이었다. 그래서 포매터를 배선하기만 해서는
 * `deductionInput.familyBusiness.heirId` 같은 내부 경로가 그대로 남는다.
 *
 * 아래 키는 `lib/validators/property-valuation-input.ts`의
 * `inheritanceTaxInputSchema` / `inheritanceDeductionInputSchema` /
 * `inheritanceTaxCreditInputSchema` / `heirSchema` / `estateItemSchema`에서 실측한 것이다.
 */
const INHERITANCE_FIELD_LABELS: Record<string, string> = {
  // ── inheritanceTaxInputSchema (최상위)
  decedentType: "거주자 구분",
  foreignAddressHeir: "외국에 주소를 둔 상속인",
  deathDate: "상속개시일",
  estateItems: "상속재산",
  funeralExpense: "장례비",
  funeralBonganExpense: "봉안시설·자연장지 비용",
  debts: "채무액",
  debtItems: "채무 명세",
  presumedItems: "추정상속재산",
  exemptions: "비과세·과세가액 불산입",
  preGiftsWithin10Years: "10년 내 사전증여",
  heirs: "상속인",
  deductionInput: "공제 입력",
  creditInput: "세액공제 입력",
  valuationBaseDate: "평가기준일",
  isGenerationSkip: "세대생략 상속",
  isMinorHeir: "미성년 수유자",
  generationSkipAssetAmount: "세대생략 상속재산",
  appraisalFee: "감정평가수수료",
  filingPenalty: "신고불성실가산세",

  // ── inheritanceDeductionInputSchema
  spouseActualAmount: "배우자 실제 상속액",
  netFinancialAssets: "순 금융재산",
  cohabitHouseStdPrice: "상속주택가액",
  cohabitSecuredDebt: "동거주택 담보채무",
  cohabitLeaseDeposit: "동거주택 차감 임대보증금·전세금",
  cohabitHouseRightType: "동거주택 권리 유형",
  cohabitDirectAmount: "동거주택공제 직접 입력",
  isCohabitantHouse: "동거주택 지정",
  cohabitantDependents: "동거 부양가족",
  farmingAssetValue: "영농상속재산가액",
  farming: "영농상속공제",
  familyBusinessValue: "가업상속재산가액",
  familyBusinessYears: "가업 영위기간",
  familyBusinessDirectAmount: "가업상속공제 직접 입력",
  familyBusiness: "가업상속공제",
  spouseLegalShareOverride: "배우자 법정상속분 직접 입력",
  legateeAmountNonHeir: "상속인 외 수유자 유증액",
  heirWaiverAmount: "상속포기자 관련 금액",
  priorGiftDeductionTotal: "사전증여재산 공제 합계",
  disasterLossDeduction: "재해손실공제",
  casualtyLoss: "재해손실공제",
  estateItemId: "재산",
  lossValue: "재해손실재산가액",
  compensatedValue: "보전가능금액",
  disasterDate: "재난 발생일",

  // ── inheritanceTaxCreditInputSchema
  priorGifts: "사전증여 이력",
  foreignTaxPaid: "외국납부세액",
  foreignInheritanceTaxBase: "국외 상속재산 과세표준",
  shortTermReinheritPriorDeathDate: "단기재상속 — 전 상속개시일",
  shortTermReinheritAssets: "단기재상속 재산",
  shortTermReinheritYears: "단기재상속 경과연수",
  shortTermReinheritTaxPaid: "단기재상속 — 전 상속세액",
  shortTermReinheritAssetValue: "단기재상속 재산가액",
  shortTermReinheritPriorEstateValue: "단기재상속 — 전 상속재산가액",
  shortTermReinheritPriorTaxEquivalent: "단기재상속 — 전의 상속세 상당액",
  shortTermReinheritPriorTaxableValue: "단기재상속 — 전의 상속세 과세가액",
  shortTermReinheritExtraPriors: "단기재상속 — 추가한 1차 상속",
  isFiledOnTime: "법정신고기한 내 신고",
  filingStatus: "신고 상태",
  statutoryDeadline: "법정신고기한",
  actualFilingDate: "실제 신고일",
  priorAssessmentNotified: "과세표준 결정 통지",
  isUnderReported: "과소신고 여부",
  underReportExclusionAmount: "적용제외 사유 해당 세액",
  amendedFilingDate: "수정신고일",
  reportedTaxBase: "신고한 과세표준",
  isUnfiled: "무신고 여부",

  // ── heirSchema
  id: "식별자",
  relation: "관계",
  residentNumber: "주민등록번호",
  birthDate: "생년월일",
  isDisabled: "장애인 여부",
  gender: "성별",
  isFetus: "태아 여부",
  heirId: "상속인",
  shareholders: "주주 명세",

  // ── priorGiftSchema (사전증여 행)
  doneeId: "수증자",
  manualDoneeName: "수증자 이름",

  // ── estateItemSchema (주요 필드)
  category: "재산 종류",
  name: "자산 명칭",
  marketValue: "시가",
  standardPrice: "기준시가/공시가격",
  appraisedValue: "감정평가액",
  listedStockAvgPrice: "상장주식 평균종가",
  listedStockShares: "상장주식 수량",
  listedStockCode: "상장주식 종목코드",
  leaseDeposit: "임대보증금",
  mortgageAmount: "저당권 설정액",
  heirAllocations: "협의분할 — 상속인별 분배",
  publicCharges: "공과금",
  debtAmount: "채무액",
};

/** 영리법인 주주(`heirs[].shareholders[]`) 안의 필드 — `name`이 자산의 「자산 명칭」과 겹쳐 따로 둔다 */
const SHAREHOLDER_FIELD_LABELS: Record<string, string> = {
  relation: "구분",
  heirRef: "연결된 상속인",
  name: "주주 성명",
  shareRatio: "지분율",
};

/** 단기재상속 추가 1차 상속(`shortTermReinheritExtraPriors[i]`) 안의 필드 — 순번은 첫 건이 ①이라 i + 2번째다 */
const EXTRA_PRIOR_FIELD_LABELS: Record<string, string> = {
  priorDeathDate: "전 상속개시일",
  taxPaid: "전 상속세액",
  priorEstateValue: "전 상속재산가액",
  priorTaxEquivalent: "전의 상속세 상당액",
  priorTaxableValue: "전의 상속세 과세가액",
  assets: "재상속분 재산",
  priorValue: "가액",
};

interface ApiIssue {
  path: string[];
  message: string;
  code?: string;
}

export function labelForInheritancePath(path: string[]): string {
  if (path.length === 0) return "입력";
  const parts: string[] = [];
  let inShareholders = false;
  let inExtraPriors = false;
  for (let i = 0; i < path.length; i++) {
    const seg = path[i];
    if (/^\d+$/.test(seg)) {
      if (path[i - 1] === "shortTermReinheritExtraPriors") {
        parts.push(`1차 상속 ${shortTermReinheritOrdinal(Number(seg) + 1)}`);
      } else {
        parts.push(`${Number(seg) + 1}번`);
      }
    } else {
      const nested = (inShareholders ? SHAREHOLDER_FIELD_LABELS[seg] : undefined) ?? (inExtraPriors ? EXTRA_PRIOR_FIELD_LABELS[seg] : undefined);
      parts.push(nested ?? INHERITANCE_FIELD_LABELS[seg] ?? seg);
    }
    if (seg === "shareholders") inShareholders = true;
    if (seg === "shortTermReinheritExtraPriors") inExtraPriors = true;
  }
  return parts.join(" › ");
}

export function formatInheritanceApiError(data: { error?: string; issues?: ApiIssue[] }): string {
  if (Array.isArray(data.issues) && data.issues.length > 0) {
    const lines = data.issues.slice(0, 8).map((iss) => {
      const label = labelForInheritancePath(iss.path);
      return `• ${label}: ${iss.message}`;
    });
    const more = data.issues.length > 8 ? `\n(외 ${data.issues.length - 8}건)` : "";
    return `${data.error ?? "입력값이 올바르지 않습니다."}\n${lines.join("\n")}${more}`;
  }
  return data.error ?? "계산 중 오류가 발생했습니다.";
}

// ============================================================
// 단계별 유효성 검사
// ============================================================

/** 부담자 미지정 채무 술어의 입력 — ④(buildInput)와 같은 장례비·채무 출처 */
function unassignedDebtInputOf(form: FormState) {
  return {
    heirs: form.heirs,
    estateItems: [...form.estateItems, ...form.stockItems],
    deathDate: form.deathDate,
    decedentType: form.decedentType,
    preGiftsWithin10Years: form.priorGifts,
    debtItems: form.debtItems,
    ...buildLegacyFuneralDebtInput(form),
  };
}

/**
 * 한 단계에서 발견되는 모든 차단 오류를 수집한다(첫 오류에서 멈추지 않음).
 *
 * - handleNext: 진행 차단 + 오류 전부를 한 번에 표시(두더지잡기식 1건씩 노출 제거).
 * - stepStatuses: 각 단계 완료/주의 배지 산정 — 오류 0건이면 "complete".
 *
 * 부수효과 없는 순수 함수(form만 의존) — StepIndicator 상태 계산에서 5단계 전부
 * 매 렌더 호출되므로 입력 규모가 큰 항목(비상장주식 V2)도 가벼운 검증만 수행.
 */
export function collectStepErrors(step: number, form: FormState): string[] {
  const errors: string[] = [];
  if (step === 0) {
    const unrealDeathDate = unrealDeathDateMessage(form.deathDate);
    if (!form.deathDate) errors.push("상속개시일(사망일)을 입력하세요.");
    else if (unrealDeathDate) errors.push(unrealDeathDate);
    else if (deathDateBelowTaxFloor(form.deathDate)) errors.push(PRE_2016_INHERITANCE_TAX_MESSAGE);
    if (form.heirs.length === 0)
      errors.push(
        "상속인·수유자를 1명 이상 등록하세요. (협의분할·법정상속분 안분의 기준)",
      );
    // 「배우자」 카드 2장 — 관계 변경·삭제가 이 단계에 있다. 최종 ⑧·⑫와 같은 술어
    if (extraSpouseIndex(form.heirs) >= 0) errors.push(MULTIPLE_SPOUSE_MESSAGE);
    // 대습 원래순위 빈칸·혼합 — 원래순위 칸이 이 단계 상속인 카드에 있다. 최종 ⑧·⑫와 같은 술어
    const rankErr = substituteRankIssue(form.heirs) ?? validateSubstituteHeirs(form.heirs)[0];
    if (rankErr) errors.push(rankErr);
    // 직계존속·4촌 이내 방계의 촌수 빈칸 — 칸이 이 단계 상속인 카드에 있다. 최종 ⑧·⑫와 같은 술어
    const degreeErr = kinshipDegreeMissingIssue(form.heirs);
    if (degreeErr) errors.push(degreeErr);
    // 주민등록번호·생년월일, 장애인 성별·기대여명, 동거하지 못한 기간 — 칸이 이 단계 카드에 있다. 최종 ⑧과 같은 술어
    const identityErr = heirIdentityIssue(form.heirs);
    if (identityErr) errors.push(identityErr);
    const disabledErr = heirDisabledCohabitIssue(withoutHiddenCohabitPeriods(form.heirs, form.deathDate || undefined), form.deathDate);
    if (disabledErr) errors.push(disabledErr);
    const dependentDisabledErr = cohabitantDisabledIssue(form.cohabitantDependents, form.deathDate);
    if (dependentDisabledErr) errors.push(dependentDisabledErr);
    // 동거가족 생년월일 — 칸이 이 단계 동거가족 카드에 있다. 최종 ⑧·⑫와 같은 술어
    const [dependentBirthIssue] = cohabitantBirthDateIssues(form.cohabitantDependents);
    if (dependentBirthIssue) errors.push(dependentBirthIssue.message);
    // 태아 표시 ↔ 생년월일 모순 · 태아 수증자 — 칸이 이 단계 상속인·동거가족 카드에 있다. 최종 ⑧·⑫와 같은 술어
    const [fetusIssue] = fetusAndBirthDateIssues({
      heirs: form.heirs,
      cohabitantDependents: form.cohabitantDependents,
      priorGifts: form.priorGifts,
      deathDate: form.deathDate || undefined,
    });
    if (fetusIssue) errors.push(fetusIssue.message);
    // 같은 사람을 두 번 넣은 입력(상속인끼리·동거가족) — 카드가 모두 이 단계에 있다. 최종 ⑧·⑫와 같은 술어
    const [duplicateHeir] = duplicateHeirIssues(form.heirs);
    if (duplicateHeir) errors.push(duplicateHeir.message);
    const [duplicateCohabitant] = duplicateCohabitantIssues(form.heirs, form.cohabitantDependents);
    if (duplicateCohabitant) errors.push(duplicateCohabitant.message);
    // 영리법인 주주의 납부의무자 범위(상속개시일별) — 주주 칸이 이 단계의 상속인 편집 모달에 있다. 최종 ⑧·⑫와 같은 술어
    const shareholderEraErr = corporateShareholderEraIssue(form.heirs, form.deathDate || undefined);
    // 주주 성명 빈칸·지분율 합 100% 초과·상속인이 아닌 연결 — 같은 모달의 주주 칸. 최종 ⑧과 같은 술어·순서
    const shareholderErr =
      shareholderEraErr?.message ??
      corporateShareholderInputIssue(form.heirs) ??
      corporateShareholderHeirLinkIssue(form.heirs)?.message;
    if (shareholderErr) errors.push(shareholderErr);
    // 사전증여 수증자인 수유자의 피상속인과의 관계(§53) — 칸이 이 단계 수유자 카드에 있다. 최종 ⑧과 같은 술어
    const kinshipErr = inheritancePriorGiftsLegateeKinshipError(form.priorGifts, form.heirs);
    if (kinshipErr) errors.push(kinshipErr);
    // 동거하지 못한 사유 「요양」의 질병 요건 — 칸이 이 단계 상속인 카드에 있다. 최종 ⑧·⑫와 같은 술어
    const medicalErr = cohabitMedicalUnanswered(form.heirs, form.deathDate || undefined);
    if (medicalErr) errors.push(medicalErr.message);
    // 옛 이력의 세대생략 할증 전역 입력 — 칸(지우기 버튼)이 이 단계에 있다. 계산 직전 폼 검사와 같은 술어·문구
    const legacyGenSkipErr = legacyGlobalGenerationSkipError(form);
    if (legacyGenSkipErr) errors.push(legacyGenSkipErr);
  }
  if (step === 1) {
    const emptyEstateErr = emptyEstateIssue(form.estateItems.length + form.stockItems.length, form.presumedItems);
    if (emptyEstateErr) {
      errors.push(emptyEstateErr);
    } else {
      // 비상장주식 V2 입력 검증 — 진행 차단
      // ctx.evaluationDateFallback = deathDate — display fallback과 동일 fallback 인식 (CLAUDE.md ⑧)
      // U-23 — ④(buildInput)·증여 stockValuationGateError와 같이 비활성 모드를 걷어낸 자산을 본다(간편평가로 돌아간 카드의 숨은 V2는 검사 안 함).
      const evalCtx = { evaluationDateFallback: form.deathDate || undefined, requireEvaluationDateMatch: true }; // U-25
      // 상장주식 평가조서(§63②3호·§63③) — 최종 validateInheritanceTaxInput·증여 stockValuationGateError와 같은 검사·평가기준일
      for (const item of [...form.estateItems, ...form.stockItems]) {
        const active = resolveActiveUnlistedValuation(item);
        const e = validateUnlistedStockV2(active, evalCtx) ?? validateListedStockBesshi(active, form.deathDate || undefined);
        if (e) errors.push(e);
        // 자산 종류별 필수 입력·시기 — 최종 validateInheritanceTaxInput·증여 1단계 게이트와 같은 leaf (IB-2, 2026-12-07).
        // 종전에는 주식만 봐서 정기금·채권·신탁·예금·가상자산·공실 오류가 마지막 단계에서야 나왔다.
        const itemErr =
          validateFinancialSavingsFields(item) ??
          validateCryptoFields(item) ??
          validateReceivableItem(item, form.deathDate) ??
          (trustScheduleIssue(item) ?? trustDateIssue(item, form.deathDate || undefined))?.message ??
          validatePeriodicItem(item, form.deathDate) ??
          validateIntangibleItem(item, form.deathDate || undefined) ??
          validateVacancyPortion(item);
        if (itemErr) errors.push(itemErr);
      }
    }
    // §22② 최대주주 — 다른 칸의 최대주주 답과 어긋난 주식. 칸이 이 단계 주식 카드에 있다. 최종 ⑧·⑫와 같은 술어
    errors.push(...section22FormIssues(form));
    const undividedErr = undividedWithoutHeirIssue([...form.estateItems, ...form.stockItems], form.heirs);
    if (undividedErr) errors.push(undividedErr);
    // §23의2 동거주택 상속인별 지분(협의분할) — 칸이 이 단계 자산 카드에 있다. 최종 ⑧·⑫·엔진 share_missing과 같은 술어
    const cohabitShareErr = cohabitShareIssue(
      form.estateItems,
      {
        cohabitHouseStdPrice: parseAmount(form.cohabitHouseStdPrice),
        cohabitDirectAmount: parseAmount(form.cohabitDirectAmount),
        cohabitHouseRightType: form.estateItems.find(isCohabitHouseItem)
          ?.cohabitHouseRightType,
      },
      form.decedentType,
    );
    if (cohabitShareErr) errors.push(cohabitShareErr.message);
    // §15 상속추정 시기 — 최종 validateInheritanceTaxInput·⑫와 같은 술어
    const presumedEraErr = presumedEraIssue(form.deathDate || undefined, form.presumedItems.length);
    if (presumedEraErr) errors.push(presumedEraErr);
    const presumedHeirErr = presumedWithoutHeirIssue(form.presumedItems, form.heirs, form.deathDate || undefined);
    if (presumedHeirErr) errors.push(presumedHeirErr);
    const passbookErr = passbookEchoIssue(form.deathDate || undefined, form.presumedItems);
    if (passbookErr) errors.push(passbookErr);
    for (const it of form.presumedItems) {
      const itemErr = presumedItemIssue(it, form.deathDate || undefined);
      if (itemErr) errors.push(itemErr);
    }
    // 상속인·수유자가 아닌 사람에게 배분한 자산·추정상속재산 — 최종 ⑧·⑫와 같은 술어
    errors.push(
      ...nonPayerAllocationIssues({
        heirs: form.heirs,
        estateItems: [...form.estateItems, ...form.stockItems],
        presumedItems: form.presumedItems,
        deathDate: form.deathDate || undefined,
      }).map((iss) => iss.message),
    );
    // 상속인이 아닌 사람에게 배분한 추정상속재산 — 해제 버튼이 이 단계에 있다. 최종 ⑧·⑫와 같은 술어
    errors.push(
      ...presumedNonHeirAllocationIssues({
        presumedItems: form.presumedItems,
        heirs: form.heirs,
        deathDate: form.deathDate || undefined,
      }).map((iss) => iss.message),
    );
  }
  if (step === 2) {
    // §16② 확정 불가 구간의 출연받은 사업연도 — 최종 ⑧·⑫와 같은 술어
    const opening = { deathDate: form.deathDate || undefined, ...inheritanceFilingAddressOf(form) };
    for (const ex of form.exemptionItems) {
      const yearIssue = relatedStockBusinessYearIssue(ex, opening);
      if (yearIssue) errors.push(yearIssue);
    }
    // 비과세·불산입 인정액 합 > 상속재산가액 — 칸이 이 단계에 있다. 최종 ⑧·⑫와 같은 헬퍼 (부표 1 Q4)
    if (form.exemptionItems.length > 0) {
      const overErr = exemptionOverEstateIssue({
        ...opening,
        deathDate: form.deathDate,
        decedentType: form.decedentType,
        estateItems: buildInheritanceEngineItems([...form.estateItems, ...form.stockItems], form.deathDate || undefined),
        exemptions: form.exemptionItems,
      });
      if (overErr) errors.push(overErr);
    }
    // 상속인이 아닌 곳이 받은 사건의 비과세·불산입 받은 사람 — 칸이 이 단계에 있다. 최종 ⑧·⑫와 같은 술어 (N-07)
    const recipientErr = exemptRecipientUnassignedIssue(
      form.exemptionItems,
      [...form.estateItems, ...form.stockItems],
      form.heirs,
    );
    if (recipientErr) errors.push(recipientErr);
    // 비과세·불산입의 상속인별 몫 > 받은 재산 — 최종 ⑧·⑫와 같은 헬퍼
    if (form.exemptionItems.length > 0) {
      const overReceived = exemptOverReceivedIssue({
        ...opening,
        deathDate: form.deathDate,
        decedentType: form.decedentType,
        estateItems: buildInheritanceEngineItems([...form.estateItems, ...form.stockItems], form.deathDate || undefined),
        heirs: form.heirs,
        exemptions: form.exemptionItems,
        presumedItems: form.presumedItems,
      });
      if (overReceived) errors.push(overReceived);
    }
    // 상속인·수유자가 아닌 사람에게 배분한 비과세·채무 — 최종 ⑧·⑫와 같은 술어
    errors.push(
      ...nonPayerAllocationIssues({ heirs: form.heirs, exemptions: form.exemptionItems, debtItems: form.debtItems }).map(
        (iss) => iss.message,
      ),
    );
    // 법정상속인 없는 신고의 부담자 미지정 채무·공과금·장례비 — 칸이 이 단계에 있다. 최종 ⑧·⑫와 같은 술어
    const unassignedDebt = unassignedDebtIssue(unassignedDebtInputOf(form));
    if (unassignedDebt) errors.push(unassignedDebt.message);
    // 방안 C — 협의분할 ON 모드일 때만 항목 검증
    if (form.debtItems !== undefined) {
      if (form.debtItems.length === 0) {
        errors.push(
          "협의분할 모드 ON — 채무·공과·장례비 항목을 1개 이상 추가하거나 토글을 끄세요.",
        );
      } else {
        for (const [idx, di] of form.debtItems.entries()) {
          // 이름 미입력 항목도 금액·분할 오류를 식별할 수 있게 순번 라벨 사용
          const label = di.name.trim() || `${idx + 1}번째 항목`;
          if (!di.name.trim()) {
            errors.push(
              `채무·공과·장례비 ${idx + 1}번째 항목 — 채권자/내용을 입력하세요.`,
            );
          }
          if (!Number.isFinite(di.amount) || di.amount <= 0) {
            errors.push(
              `채무·공과·장례비 "${label}" 항목 — 금액을 0보다 큰 값으로 입력하세요.`,
            );
          }
          // 협의분할 합계 ≠ 금액 차단 (기존 validateDebtItemAllocations 동일 규칙)
          if (
            di.heirAllocations &&
            di.heirAllocations.length > 0 &&
            di.category !== "funeral"
          ) {
            const sum = di.heirAllocations.reduce((s, a) => s + a.amount, 0);
            if (sum !== di.amount) {
              errors.push(
                `채무 "${label}" 협의분할 합계 ${sum.toLocaleString("ko-KR")}원 ≠ 금액 ${di.amount.toLocaleString("ko-KR")}원`,
              );
            }
          }
        }
      }
    }
  }
  if (step === 3) {
    // 수증자를 고르지 않은 행의 관계·증여 당시 미성년 여부(§53) — 칸이 이 단계 사전증여 행에 있다. 최종 ⑧과 같은 술어
    form.priorGifts.forEach((_, i) => {
      for (const iss of inheritanceManualPriorGiftIssuesAt(form.priorGifts, i, form.deathDate || undefined, form.heirs))
        errors.push(`사전증여 ${i + 1}: ${iss.message}`);
    });
    // 수증자인 수유자의 관계 — 수증자를 이 단계에서 고르므로 여기서도 알린다. 칸은 1단계 수유자 카드
    const legateeKinshipErr = inheritancePriorGiftsLegateeKinshipError(form.priorGifts, form.heirs);
    if (legateeKinshipErr) errors.push(legateeKinshipErr);
    // 사전증여를 이 단계에서 넣으면 부담자를 골라야 하는 구성이 될 수 있다 — 칸은 앞 단계 「채무·공과·장례비」
    const unassignedDebt = unassignedDebtIssue(unassignedDebtInputOf(form));
    if (unassignedDebt) errors.push(unassignedDebt.message);
  }
  if (step === 4) {
    // 2016.2.5. 전 상속의 영농 상속인 미상 — 빈칸(자동값)이 주 경로라 ④와 같은 자동값을 채워 ⑧·⑫와 같은 술어로 본다
    if (farmingRequiresWholeTransfer(form.deathDate)) {
      const items = [...form.estateItems, ...form.stockItems].map(resolveActiveUnlistedValuation);
      const farmingUnknown = farmingQualificationRequiredIssue({
        deathDate: form.deathDate,
        decedentType: form.decedentType,
        estateItems: items,
        heirs: form.heirs,
        deductionInput: {
          farming: form.farming,
          farmingAssetValue:
            form.farmingAssetValue === ""
              ? suggestFarmingAssetValue(items, form.farming, form.deathDate, form.heirs).value
              : parseAmount(form.farmingAssetValue),
        },
      });
      if (farmingUnknown) errors.push(farmingUnknown);
    }
    // 순 금융재산·영농 직접 입력 > 상속재산가액 — 빈칸(자동값)은 상속재산 안이라 보지 않는다. ⑧·⑫와 같은 헬퍼
    if (form.netFinancialAssets !== "" || form.farmingAssetValue !== "") {
      const directOver = directDeductionOverEstateIssue({
        deathDate: form.deathDate,
        decedentType: form.decedentType,
        foreignAddressHeir: inheritanceFilingAddressOf(form).foreignAddressHeir,
        estateItems: buildInheritanceEngineItems([...form.estateItems, ...form.stockItems], form.deathDate || undefined),
        presumedItems: form.presumedItems,
        deductionInput: {
          netFinancialAssets: parseAmount(form.netFinancialAssets),
          farmingAssetValue: parseAmount(form.farmingAssetValue),
        },
      });
      if (directOver) errors.push(directOver.message);
    }
    // 배우자 실제 상속액 상한 — ④와 같은 입력(빈칸이면 보내지 않는다) · ⑧·⑫와 같은 헬퍼 (N-33)
    if (form.spouseActualAmount !== "") {
      const spouseCap = spouseActualOverCapIssue({
        deathDate: form.deathDate,
        decedentType: form.decedentType,
        foreignAddressHeir: inheritanceFilingAddressOf(form).foreignAddressHeir,
        estateItems: buildInheritanceEngineItems([...form.estateItems, ...form.stockItems], form.deathDate || undefined),
        heirs: form.heirs,
        debts: parseAmount(form.debts),
        debtItems: form.debtItems,
        exemptions: form.exemptionItems,
        presumedItems: form.presumedItems,
        deductionInput: {
          heirs: form.heirs,
          spouseActualAmount: parseAmount(form.spouseActualAmount),
          legateeAmountNonHeir:
            isManualItemActive(form, "legatee") && form.legateeAmountNonHeir !== ""
              ? parseAmount(form.legateeAmountNonHeir)
              : undefined,
        },
      });
      if (spouseCap) errors.push(spouseCap);
    }
    // 2027.7.1. 이후 상속의 가업상속공제 — ④와 같은 게이트(항목을 끄면 값이 남아도 보내지 않는다) · ⑧·⑫와 같은 술어
    const familyBusinessSent = isManualItemActive(form, "familyBusiness")
      ? {
          familyBusinessDirectAmount: parseAmount(form.familyBusinessDirectAmount),
          familyBusinessValue: parseAmount(form.familyBusinessValue),
          familyBusinessYears: form.familyBusinessYears ? parseInt(form.familyBusinessYears, 10) : undefined,
          familyBusiness: form.familyBusiness,
        }
      : undefined;
    if (familyBusinessAmendedClaim(form.deathDate, form.decedentType, familyBusinessSent))
      errors.push(FAMILY_BUSINESS_AMENDED_MESSAGE);
    else {
      // 직접 입력한 금액의 경영 연수 — ⑧·⑫와 같은 술어
      const fbYears = familyBusinessYearsIssue(familyBusinessSent, form.decedentType, form.deathDate);
      if (fbYears) errors.push(fbYears.message);
      // 추가 가업의 규모·매출 — ⑧·⑫와 같은 함수
      const fbItems = [...form.estateItems, ...form.stockItems];
      for (const iss of additionalBusinessSizeIssues(familyBusinessSent, fbItems, form.deathDate || undefined))
        errors.push(iss.message);
      // 임대 중인 가업 자산의 임대 부분 가액 — ⑧·⑫와 같은 함수
      for (const iss of familyBusinessLeasedValueIssues({ familyBusiness: familyBusinessSent?.familyBusiness, familyBusinessDirectAmount: familyBusinessSent?.familyBusinessDirectAmount }, fbItems, form.deathDate || undefined))
        errors.push(iss.message);
    }
    // 연부연납 (§71·§72) — 활성 시 희망기간·미래율 검증
    if (form.installmentEnabled) {
      const years = parseInt(form.installmentYears, 10);
      const maxYears = installmentMaxYearsFor(form.deathDate);
      if (!Number.isFinite(years) || years < 1 || years > maxYears) {
        errors.push(
          maxYears === 10
            ? "연부연납 희망 기간은 1~10년(일반분 상한, §71②1나)으로 입력하세요."
            : `연부연납 희망 기간은 1~${maxYears}년으로 입력하세요 — 2022. 1. 1. 전 상속개시는 일반분 상한이 ${maxYears}년입니다(당시 §71②2호).`,
        );
      }
      // 허가일(선택) — 입력했다면 실제 날짜이고 상속개시일 이후여야 한다(결과 카드는 비정상 값을 신고기한으로 대체하므로 차단)
      if (form.installmentPermitDate) {
        if (!isRealIsoDate(form.installmentPermitDate)) {
          errors.push("연부연납 허가일을 올바른 날짜로 입력하세요.");
        } else if (form.deathDate && form.installmentPermitDate <= form.deathDate) {
          errors.push("연부연납 허가일은 상속개시일 이후여야 합니다.");
        }
      }
      const rate = parseFloat(form.installmentFutureRate);
      if (!Number.isFinite(rate) || rate < 0) {
        errors.push("연부연납 미래 회차 가산율은 0 이상으로 입력하세요.");
      }
      errors.push(...installmentFbIssues(form));
    }
    // R-1 분납·연부연납 배타 (§70② 단서) — UI disabled 1차 차단 + 방어
    // 기한 후 신고는 분납이 없어 남은 분납 토글을 보지 않는다(⑤와 같은 판정)
    const splitRequested = form.splitPaymentEnabled && resolveInheritanceFilingStatus(form) !== "late";
    if (splitRequested && form.installmentEnabled) {
      errors.push(
        "연부연납(§71)과 분납(§70②)은 동시에 신청할 수 없습니다. 하나만 선택하세요.",
      );
    }
    // 분납 신설(2001.1.1.) 전 신고기한분 — 분납 카드·별지9호 ㊹·calcInstallmentSplit과 같은 술어
    if (
      splitRequested &&
      isSplitPaymentBeforeEnactment(getInheritanceFilingDueDates(form.deathDate, inheritanceFilingAddressOf(form)).filing)
    ) {
      errors.push(
        "분납(§70②)은 2001. 1. 1. 전 신고기한분에는 제도가 없어 신청할 수 없습니다 — 분납 신청을 끄세요.",
      );
    }
    // 물납 (§73) — 활성 시 보정액·희망액 음수 차단(빈 문자열 허용, 허용한도 초과는 경고만)
    if (form.paymentInKindEnabled) {
      if (
        parseAmount(form.paymentInKindIneligibleAmount) < 0 ||
        parseAmount(form.paymentInKindLaterIneligibleAmount) < 0 ||
        parseAmount(form.paymentInKindRequestedAmount) < 0
      ) {
        errors.push(
          "물납 부적당 재산 가액·희망 물납액은 0 이상으로 입력하세요.",
        );
      }
      // 신청일이 요건·한도의 적용 시기를 정한다 — 비우면 신고기한(기한 후 신고면 그 신고일)
      const applied = form.paymentInKindApplicationDate;
      if (applied && (!isRealIsoDate(applied) || (form.deathDate && applied < form.deathDate))) {
        errors.push("물납 신청일은 상속개시일 이후의 날짜로 입력하세요(비워두면 신고기한에 신청한 것으로 봅니다).");
      }
      // 유가증권 수납가액(상증령 §75①3호) — 결과 카드가 계산할 입력이 모두 있어야 한다
      if (form.paymentInKindSecEnabled) {
        const item = [...form.estateItems, ...form.stockItems].find(
          (i) => i.id === form.paymentInKindSecItemId,
        );
        if (!item || acceptanceStockShares(resolveActiveUnlistedValuation(item)) <= 0) {
          errors.push("수납가액을 계산할 물납 신청 종목을 고르세요.");
        }
        if (!isRealIsoDate(form.paymentInKindApplicationDate)) {
          errors.push("물납 신청일을 입력하세요 — 하락 기준(100분의 50·30)이 신청일로 갈립니다.");
        }
        if (parseAmount(form.paymentInKindSecNoticeUnitValue) <= 0) {
          errors.push("물납허가통지서 발송일 전일 1주당 평가액을 입력하세요.");
        }
        // 빈칸을 0으로 보면 「다른 재산 없음」으로 굳어 근거 없이 미달 세액이 가산된다(§75①3호 후단) — 명시 입력
        if (form.paymentInKindSecOtherEstateValue.trim() === "") {
          errors.push(
            "물납 신청 주식 외 상속받은 다른 재산 가액을 입력하세요 — 없으면 0을 입력합니다(미달 세액 가산 판정에 씁니다).",
          );
        } else if (parseAmount(form.paymentInKindSecOtherEstateValue) < 0) {
          errors.push("물납 신청 주식 외 상속받은 다른 재산 가액은 0 이상으로 입력하세요.");
        }
        // 증자·감자(상증령 §75①1호) — 결과 블록과 같은 기준(lib/calc/payment-in-kind-capital-change)
        if (form.paymentInKindSecCapitalChangeEnabled) {
          errors.push(
            ...capitalChangeIssues(form.paymentInKindSecCapitalChanges, form.paymentInKindSecCurrentShares),
          );
        }
      }
    }
  }
  return errors;
}

/** 수집된 오류를 오류 박스용 문자열로 — 2건 이상이면 불릿 목록(whitespace-pre-line 렌더). */
export function formatStepErrors(errors: string[]): string {
  return errors.length === 1
    ? errors[0]
    : errors.map((e) => `• ${e}`).join("\n");
}

// ============================================================
// 메인 컴포넌트
// ============================================================

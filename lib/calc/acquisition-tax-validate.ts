/**
 * 취득세 마법사 cross-field 유효성 검사 (⑧ 동기화 지점)
 *
 * components/calc/acquisition/shared.ts 의 validateStep(단계별 필수값 검증)이
 * 마지막에 이 함수를 호출한다. 이 파일은 "필드 간 조합" 조건만 담당:
 * 엔진이 침묵 기본값으로 흡수할 수 있는 미입력 조합을 명시 차단한다
 * (자동 안분·침묵 fallback 금지 정책).
 *
 * 주의: FormState는 type-only import — shared.ts → 본 파일 → shared.ts
 * 순환을 만들지 않는다 (타입 import는 컴파일 시 제거됨).
 */

import type { FormState } from "@/components/calc/acquisition/shared";
import { isFixedDeductionReductionVisible } from "@/components/calc/acquisition/shared";
import { isFirstHomeReductionVisible } from "@/components/calc/acquisition/shared";
import { isOfficetelFirstHomeSelected } from "@/components/calc/acquisition/shared";
import { isOfficetelCheckApplicable, officetelInputIssue, officetelInputIssueMessage } from "@/lib/tax-engine/acquisition-first-home-era";
import { agriFieldFlags } from "@/lib/calc/acquisition-agri-fields";
import { seominFieldFlags } from "@/lib/calc/acquisition-seomin-fields";
import { calamityFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { veteranLoanFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { BEREAVED_RELATIONS } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { validateLocalReductions } from "@/lib/calc/acquisition-tax-validate-local-reduction";
import { validateBusinessReductions } from "@/lib/calc/acquisition-tax-validate-business-reduction";
import { validateNatHousing } from "@/lib/calc/acquisition-tax-validate-nat-housing";
import { SELF_CULTIVATION_LAND_KIND_LABEL } from "@/lib/tax-engine/acquisition-self-cultivation-reduction";
import {
  TEMPORARY_TWO_HOUSE_REGION_MESSAGE,
  missingTemporaryTwoHouseRegions,
} from "@/lib/calc/acquisition-required-inputs";
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { isGiftLikeCause } from "@/lib/calc/acquisition-cause-group";
import { isInheritanceCause } from "@/lib/calc/acquisition-cause-group";
import { isOriginalCause } from "@/lib/calc/acquisition-cause-group";
import { parseAmount } from "@/lib/calc/number-parse";
import { validateFamilySale } from "@/lib/calc/acquisition-family-sale-fields";
import { validateTaxBaseFields } from "@/lib/calc/acquisition-tax-base-fields";
import { formWholeHouseShare } from "@/lib/calc/acquisition-tax-base-fields";
import { formReportedPrice } from "@/lib/calc/acquisition-form-price";
import { smallHouseRequirementIssue } from "@/lib/tax-engine/acquisition-first-home-era";
import { smallHouseIssueMessage } from "@/lib/tax-engine/acquisition-first-home-era";
import { reductionWholeHouseValue } from "@/lib/tax-engine/acquisition-reduction-whole-value";
import { isSmallHouseCheckApplicable } from "@/lib/tax-engine/acquisition-first-home-era";
import { formAcquisitionDate } from "@/lib/calc/acquisition-form-date";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { rentalFieldFlags } from "@/lib/calc/acquisition-rental-fields";
import { isRentalReductionVisible } from "@/components/calc/acquisition/shared";
import { isReplacementReductionVisible } from "@/components/calc/acquisition/shared";
import { replacementFieldFlags } from "@/lib/calc/acquisition-replacement-fields";
import { isUrbanRedevReductionVisible } from "@/components/calc/acquisition/shared";
import { urbanRedevFieldFlags } from "@/lib/calc/acquisition-urban-redev-fields";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { isInheritedVehicleExemptForm } from "@/lib/calc/acquisition-inherited-vehicle-fields";
import { burdenedGiftSpecialRateIssue } from "@/lib/tax-engine/acquisition-burdened-special-rate";
import { formGiftStandardValueIssue } from "@/lib/calc/acquisition-gift-std-fields";
import { formGiftWholeValueIssue } from "@/lib/calc/acquisition-gift-std-fields";
import { formGiftHouseLandIssue } from "@/lib/calc/acquisition-gift-std-fields";
import { formHouseLandConversionIssue } from "@/lib/calc/acquisition-gift-std-fields";
import { formMergerDivisionIssue } from "@/lib/calc/acquisition-merger-fields";

/**
 * 단계 공통 cross-field 검증.
 * @returns 오류 메시지 (null이면 통과)
 */
export function validateAcquisitionCrossFields(
  step: number,
  form: FormState,
): string | null {
  // ── step 1 (물건 상세 — 사치성 재산) ──
  // 별장 중과 폐지(2023.3.14.)는 §20 취득일로 갈린다(법률 제19230호 부칙 제2조). 취득일을 정할
  // 날짜가 하나도 없으면 엔진은 오늘을 임시 취득일로 써서 날짜 없이 결과가 정해진다 → 막는다(Q-1).
  // 과점주주 물건별 구분 모드는 ④가 최상위 사치성 플래그를 보내지 않으므로 행별 별장 선택을 본다.
  if (step === 1) {
    const bucketMode =
      form.acquisitionCause === "deemed_major_shareholder" && form.deemedMajorUseBuckets === true;
    const villaChosen = bucketMode
      ? (form.deemedMajorAssetBuckets ?? []).some((r) => r.proviso === "luxury" && r.luxuryType === "villa")
      : form.isLuxuryProperty && form.luxuryType === "villa";
    if (villaChosen && !hasAcquisitionDateInput(form)) {
      return "별장은 취득일이 2023년 3월 14일 전인지에 따라 중과 여부가 갈립니다 — 취득일을 정할 날짜(잔금일·등기접수일·증여계약일·상속개시일·사용승인일 등)를 입력하세요.";
    }
  }

  // ── step 1 (물건 상세)·step 3 (전체 주택 시가표준액을 다시 보여 주는 단계) — 차량·기계장비 시가표준액 · 부속토지만 취득. ⑫와 같은 술어 ──
  if (step === 1 || step === 3) {
    const msg = validateTaxBaseFields(form) ?? formHouseLandConversionIssue(form);
    if (msg) return msg;
  }

  // ── step 1 (물건 상세) — 과세표준을 정할 값이 하나도 없으면 막는다 (V-4 · Q-2) ──
  // 엔진은 값이 없으면 과세표준 0원으로 조용히 계산한다. ④가 보내는 칸(`standardValue`·`marketValue`·
  // `constructionCost`)과 같은 칸을 본다 — ㎡당 단가 입력도 총액이 `standardValue`에 채워진다.
  if (step === 1) {
    const msg = missingTaxBaseSourceMessage(form);
    if (msg) return msg;
  }

  // ── step 1 (물건 상세)·step 4 (세율특례까지 고른 뒤) — 조정대상지역 증여 중과의 3억 판정. ⑫와 같은 술어 ──
  if (step === 1 || step === 4) {
    const msg = formGiftHouseLandIssue(form) ?? formGiftStandardValueIssue(form);
    if (msg) return msg;
  }

  // ── step 5 (지분 칸) — 지분 취득의 3억 판정은 전체 주택 시가표준액. ⑫와 같은 술어 ──
  if (step === 5) {
    const msg = formGiftWholeValueIssue(form);
    if (msg) return msg;
  }

  // ── step 4 (세율특례까지 고른 뒤) — 법인 합병·분할을 다른 원인·취득자·연부로 입력. ⑫와 같은 술어 ──
  if (step === 4) {
    const msg = formMergerDivisionIssue(form);
    if (msg) return msg;
  }

  // ── step 1 (매도인 관계·지급 증명 금액·시가 기준)·step 4 (세율특례와 겹침) — 배우자·직계존비속 매매(지법 §7⑪). ⑫와 같은 술어 ──
  if (step === 1 || step === 4) {
    const msg = validateFamilySale(form, step);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 생애최초 소형주택(지특법 §36의3①1호 가~다목) 요건 대조 ──
  // ⑫(`lib/validators/acquisition-input.ts`)·엔진과 같은 술어. ④가 보내는 조건(주택·개인·생애최초)과 같은 축.
  // 엔진이 요건을 보는 경우(유상거래 · 2025.1.1. 이후 취득)만 막는다 — 그 밖은 엔진이 200만원 한도·감면 제외로 계산하고 고지한다.
  // 취득일은 화면 Step5와 같은 값(비면 오늘 — 엔진 규약).
  if (
    step === 5 && isFirstHomeReductionVisible(form) && form.isFirstHome && form.isSmallHouseFirstHome &&
    isSmallHouseCheckApplicable({
      acquisitionCause: form.acquisitionCause,
      acquisitionDate: formAcquisitionDate(form) ?? acquisitionTimingToday(),
    })
  ) {
    const area = parseFloat(form.areaSqm);
    const small = smallHouseRequirementIssue({
      areaSqm: Number.isFinite(area) ? area : undefined,
      // ④가 보내는 값 그대로(비유상 0 · 연부 회차 합산) — ⑫와 같은 가액을 본다.
      // 공유지분은 주택 전체 가액(지분 가액 ÷ 지분율 — ④는 주택·지분 < 1일 때 지분을 싣는다 · 조세심판원 2025지2487)
      acquisitionValue: reductionWholeHouseValue(formReportedPrice(form), formWholeHouseShare(form)),
      isMetropolitanRegion: form.isMetropolitanRegion,
    });
    if (small) return smallHouseIssueMessage(small, form.isMetropolitanRegion, formAcquisitionDate(form) ?? acquisitionTimingToday());
  }

  // ── step 5 (감면) — 생애최초 오피스텔(지특법 §36의3①): 면적·수도권 미입력 차단 (⑫·엔진과 같은 술어) ──
  if (
    step === 5 && isOfficetelFirstHomeSelected(form) &&
    isOfficetelCheckApplicable({
      acquisitionCause: form.acquisitionCause,
      acquisitionDate: formAcquisitionDateAnyProperty(form) ?? acquisitionTimingToday(),
    })
  ) {
    const area = parseFloat(form.areaSqm);
    const office = officetelInputIssue({
      areaSqm: Number.isFinite(area) ? area : undefined,
      acquisitionValue: reductionWholeHouseValue(formReportedPrice(form), formWholeHouseShare(form)),
      isMetropolitanRegion: form.isMetropolitanRegion,
    });
    if (office) return officetelInputIssueMessage(office);
  }

  // ── step 5 (감면) — 출산·양육(지특법 §36의5①): 출산일 없이는 기간 요건을 판정할 수 없다 (⑫와 같은 술어) ──
  if (step === 5 && isFixedDeductionReductionVisible(form) && form.isBirthChildcare && !form.childBirthDate) {
    return "출산·양육 감면(지방세특례제한법 §36의5①)은 자녀 출산일이 필요합니다";
  }

  // ── step 5 (감면) — 자경농지(§6①)·농업용 시설(§6②)·귀농인(§6④): 면적 한도·거주 요건·시설 종류·귀농일은 값 없이 판정할 수 없다 ──
  // 화면 노출 조건(카드·시점·물건)과 같은 술어(`agriFieldFlags`). 엔진은 미입력을 「(확인 필요) 불성립」으로 계산한다.
  if (step === 5) {
    const msg = validateAgri(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 서민주택(지특법 §33②): 1가구 1주택·매각일·전용면적 미입력을 명시 차단(면적·가액 범위 밖은 엔진 불성립 + 사유 — Q-5) ──
  if (step === 5) {
    const msg = validateSeomin(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 국가유공자 대부금(§29①)·천재지변 피해(§92): 엔진이 「…입력 필요」로 불성립 처리하는 미입력을 명시 차단(범위 밖 값은 엔진 불성립 + 사유 — D-10) ──
  if (step === 5) {
    const msg = validateVeteranLoan(form) ?? validateCalamity(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6): 엔진이 「…입력 필요」로 불성립 처리하는 미입력을 명시 차단 ──
  if (step === 5) {
    const msg = validateLocalReductions(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80): 엔진이 「…입력 필요」로 불성립 처리하는 미입력을 명시 차단 ──
  if (step === 5) {
    const msg = validateBusinessReductions(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 민간임대사업자(지특법 §31·§31의3): 엔진이 「불성립」으로 흡수할 미입력을 명시 차단 ──
  if (step === 5 && isRentalReductionVisible(form) && form.isPrivateRentalReduction) {
    const msg = validatePrivateRental(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 토지수용 등 대체취득(지특법 §73): 엔진이 「…입력 필요」로 불성립 처리하는 미입력을 명시 차단 ──
  if (step === 5 && isReplacementReductionVisible(form) && form.isReplacementReduction) {
    const msg = validateReplacement(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 주거환경개선·재개발(지특법 §74④⑤): 엔진이 「…입력 필요」로 불성립 처리하는 미입력 + §73 동시 적용을 명시 차단 ──
  if (step === 5 && isUrbanRedevReductionVisible(form) && form.isUrbanRedevReduction) {
    const msg = validateUrbanRedev(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤): 유형·배율·가구·서민주택이 아닌 부분 과세표준 ──
  // 카드는 읍·면 토글 바로 뒤(모든 감면 카드 뒤)라 이 검사를 감면 검사 맨 끝에 둔다(UI 순서 = 검증 순서). ⑫와 같은 질문 술어
  if (step === 5) {
    const msg = validateNatHousing(form);
    if (msg) return msg;
  }

  // ── step 3 (중과 분기) ──
  if (step === 3) {
    // 일시적 2주택 처분기한(시행령 §28의5)은 종전·신규 주택 지역 조합으로
    // 결정된다. 미선택 시 엔진이 비조정으로 침묵 기본 처리하므로 명시 차단.
    // ⑫와 같은 술어 — `lib/calc/acquisition-required-inputs.ts`.
    const [first] = missingTemporaryTwoHouseRegions({
      isHousing: form.propertyType === "housing",
      isTemporaryTwoHouse: form.isTemporaryTwoHouse,
      previousHouseRegion: form.previousHouseRegion,
      newHouseRegion: form.newHouseRegion,
    });
    if (first) return TEMPORARY_TWO_HOUSE_REGION_MESSAGE[first];
  }

  // ── step 4 (법인·특수) — 부담부증여와 함께 성립하지 않는 세율특례(지방세법 §15①) ──
  if (step === 4) {
    const msg = burdenedGiftSpecialRateIssue(form);
    if (msg) return msg;
  }

  // ── step 2 (주택 현황 — 보유주택 목록) ──
  if (step === 2 && form.propertyType === "housing") {
    const msg = validateOwnedHouses(form);
    if (msg) return msg;
  }

  return null;
}

/**
 * 민간임대사업자 감면 필수 입력 — ⑤(Step5RentalBusiness)·④(`rentalReductionBody`)와 같은 술어·같은 시점 게이트(엔진 era 단일 소스).
 * 토글류(최초 취득·20호)는 막지 않는다 — 꺼짐 = 불성립(엔진이 사유를 알린다).
 * 수도권(3억 초과~6억 이하 한도)은 3단계 토글이 항상 예/아니오 값이라 「미입력」 상태가 없다 — 차단 대상 아님.
 */
function validatePrivateRental(form: FormState): string | null {
  const head = "민간임대사업자 감면(지방세특례제한법 §31·§31의3)";
  const f = rentalFieldFlags(form);
  if (!form.rentalRegistrationType) return `${head} — 임대사업자 등록 유형을 선택하세요.`;
  if (!form.rentalRegistrationDate) return `${head} — 임대사업자 등록일을 입력하세요.`;
  if (f.permitDate && !form.rentalPermitDate) {
    return `${head} — 토지는 사업계획승인(주택법 §15) 또는 건축허가(건축법 §11)를 받은 날을 입력하세요.`;
  }
  if (!f.kind) return `${head} — 대상 구분(공동주택·오피스텔·임대형기숙사)을 선택하세요.`;
  if (f.kind !== "dormitory" && f.area === undefined) {
    return `${head} — 전용면적(㎡)을 입력하세요${form.propertyType === "housing" ? " (1단계 물건 상세)" : ""}.`;
  }
  if (f.applyDate && !form.rentalRegistrationApplyDate) {
    return `${head} — 장기일반민간임대주택 아파트는 임대사업자등록 신청일을 입력하세요 (2020.7.11. 이후 신청분 제외 판정).`;
  }
  if (f.tradeReportArea && form.rentalInHousingTradeReportArea !== "yes" && form.rentalInHousingTradeReportArea !== "no") {
    return `${head} — 2015.7.24. 전 취득은 주택거래신고지역 소재 여부를 선택하세요.`;
  }
  // 엔진은 이번 산출세액 200만원 이하일 때만 합산분을 요구하지만 화면은 산출세액을 모르므로
  // 「면제 경로 + 2022.1.1. 이후 취득」이면 입력을 받는다(없으면 0).
  if (f.minTaxPrior && !form.minTaxSameOwnerPriorTax.trim()) {
    return `${head} — 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계를 입력하세요 (없으면 0, 지방세특례제한법 §177의2①).`;
  }
  return null;
}

/**
 * 토지수용 등 대체취득 필수 입력 — ⑤(Step5Replacement)·④(`replacementReductionBody`)와 같은 칸 술어(`replacementFieldFlags`).
 * 엔진 `assessReplacementReduction`이 「…입력 필요」 사유로 처리하는 칸과 1:1 — 토글류(분양·자경농민)는 막지 않는다(꺼짐 = 해당 없음).
 * 취득일이 2011.1.1. 전이면 엔진이 입력 검사 전에 불성립 처리하므로 막지 않는다.
 */
function validateReplacement(form: FormState): string | null {
  const head = "토지수용 등 대체취득 감면(지방세특례제한법 §73)";
  const f = replacementFieldFlags(form);
  if (f.regime.outOfRange) return null;
  if (!form.replacementPath) return `${head} — 대체취득인지 환매권 행사 매수인지 선택하세요.`;
  if (!f.replacement) return null; // 환매권 — 요건을 묻지 않는다(전액 면제)
  if (!form.replacementStartKind) return `${head} — 기간의 시기 종류(사업인정고시일 / 그 전 협의매수 계약일)를 선택하세요.`;
  if (!form.replacementStartDate) return `${head} — ${form.replacementStartKind === "project_notice" ? "사업인정고시일" : "협의매수 계약일"}을 입력하세요.`;
  if (!form.replacementCompensationTotal.trim()) return `${head} — 보상금 합계를 입력하세요 (지장물 보상금 제외).`;
  if (!form.replacementCompensationUsed.trim()) return `${head} — 이미 다른 대체취득에 충당한 보상금을 입력하세요 (없으면 0).`;
  if (parseAmount(form.replacementCompensationUsed) > parseAmount(form.replacementCompensationTotal)) {
    return `${head} — 이미 충당한 보상금이 보상금 합계를 넘습니다. 두 금액을 확인하세요.`;
  }
  if (!form.replacementBasisKind) return `${head} — 보상금을 마지막으로 받은 날의 종류를 선택하세요.`;
  if (!form.replacementBasisDate) return `${head} — 보상금을 마지막으로 받은 날(또는 해당 예외의 날)을 입력하세요.`;
  if (!form.replacementContractDate) return `${head} — ${f.newConstruction ? "건축허가일" : "대체 부동산 계약일"}을 입력하세요.`;
  if (f.presale && !form.replacementPresaleDate) return `${head} — 건축 중인 주택 분양계약일을 입력하세요.`;
  if (!form.replacementRegion) return `${head} — 대체 부동산이 있는 지역을 선택하세요.`;
  if (f.designatedAsk && !form.replacementInDesignatedArea) return `${head} — 「소득세법」 §104의2① 지정지역 소재 여부를 선택하세요.`;
  if (!form.replacementAbsentee) return `${head} — 종전 부동산 기준 부재부동산 소유자 여부를 선택하세요.`;
  if (f.askPriceProven && !form.replacementPriceProven) {
    return `${head} — 2018.12.31. 이전 취득은 사실상 취득가격 입증 취득(영 §34①1호 각 목) 여부를 선택하세요.`;
  }
  if (f.askStandardValues) {
    if (!form.replacementOldStandardValue.trim()) return `${head} — 사업인정고시일 현재 종전 부동산의 시가표준액을 입력하세요.`;
    if (!(parseAmount(form.standardValue) > 0)) return `${head} — 입증 취득이 아니면 새로 취득한 부동산의 시가표준액이 필요합니다 (1단계 물건 상세).`;
  }
  return null;
}

/**
 * 주거환경개선·재개발 필수 입력 — ⑤(Step5UrbanRedevelopment)·④(`urbanRedevReductionBody`)와 같은 칸 술어(`urbanRedevFieldFlags`).
 * 엔진 `assessUrbanRedevReduction`·`assessLegacyUrbanRedev`가 「…입력 필요」 사유로 처리하는 칸과 1:1(엔진 입력 검사 순서와 같다).
 * 취득일이 판정 범위(2020.1.1.~2028.12.31.) 밖이면 엔진이 입력 검사 전에 불성립 처리하므로 막지 않는다.
 * 「해당 없음」·「85㎡ 초과」처럼 사용자가 고른 값이 불성립을 만드는 경우는 막지 않는다 — 결과 화면이 사유를 보여준다.
 * §177의2 합산분은 엔진이 이번 산출세액 200만원 이하일 때만 요구하지만 화면은 산출세액을 모르므로 면제 경로 + 2022.1.1. 이후 취득이면 받는다(없으면 0).
 */
function validateUrbanRedev(form: FormState): string | null {
  const head = "주거환경개선·재개발 감면(지방세특례제한법 §74④⑤)";
  const f = urbanRedevFieldFlags(form);
  if (f.regime.outOfRange) return null;
  if (!form.urbanRedevProject) return `${head} — 사업 구분(주거환경개선사업 / 재개발사업)을 선택하세요.`;
  if (!form.urbanRedevClause) return `${head} — 감면 근거 호(시행자 취득 / 고시일 현재 소유자)를 선택하세요.`;
  if (f.planDate && !form.urbanRedevPlanApprovalDate) return `${head} — 사업시행계획 인가일을 입력하세요 (2020.1.1. 전 인가 사업은 종전 규정 적용).`;
  if (f.mgmtDate && !form.urbanRedevMgmtPlanDate) {
    if (form.urbanRedevClause === "developer_compulsory") return `${head} — 관리처분계획 인가일을 입력하세요 (2026.8.13. 이후 인가 사업만 §74⑥ 대상).`;
    return `${head} — 취득일 2023.1.1. 이후 재개발 소유자는 관리처분계획 인가일을 입력하세요 (2023.1.1. 전 인가는 종전 규정 적용).`;
  }
  if (f.replacementConflict) {
    return `${head} — 2022.12.31. 이전 취득(또는 2023.1.1. 전 관리처분계획 인가 재개발 소유자)은 지방세특례제한법 §180 종전 단서가 적용되어 토지수용 대체취득(§73)과 함께 적용할 때 감면율 비교 방식의 해석례가 없습니다. 둘 중 하나만 켜세요.`;
  }
  if (!f.routeKnown) return null;
  if (!form.urbanRedevOldScopeType && f.oldScopeType) {
    return `${head} — 종전 §74③ 대상 유형 해당 여부를 선택하세요 (재개발 = 주거환경개선형 / 주거환경개선 = 도시저소득 주민 집단거주·극히 열악한 지역).`;
  }
  if (f.ownerStatus && !form.urbanRedevOwnerStatus) return `${head} — 정비구역지정 고시일 현재 지위(소유자 / 상속인 / 해당 없음)를 선택하세요.`;
  if (f.improveMethod && !form.urbanRedevImproveMethod) return `${head} — 개량 방법(스스로 개량 / 사업 시행)을 선택하세요.`;
  if (f.areaForMethod4 && f.area === undefined) return `${head} — 사업 시행 방법은 전용면적(㎡)이 필요합니다 (1단계 물건 상세).`;
  if (f.household && !form.urbanRedevHousehold) return `${head} — 취득일 현재 세대의 주택 보유(1가구 1주택 / 일시적 2주택 / 그 밖)를 선택하세요.`;
  if (f.household && f.area === undefined) return `${head} — 전용면적(㎡)을 입력하세요 (1단계 물건 상세).`;
  if (f.successor && !form.urbanRedevIsSuccessor) return `${head} — 사업시행인가(승계취득일 현재 지정지역이면 정비구역 지정) 이후 환지 이전 승계취득 여부를 선택하세요.`;
  if (f.liquidation && !form.urbanRedevLiquidationAmount.trim()) return `${head} — 청산금 부담액을 입력하세요 (없으면 0).`;
  if (f.successorPriorBase && !form.urbanRedevSuccessorPriorBase.trim()) return `${head} — 승계취득 당시 취득세 과세표준을 입력하세요.`;
  if (f.replacementInStackConflict && f.liquidation && form.urbanRedevLiquidationAmount.trim() && (!f.successorPriorBase || form.urbanRedevSuccessorPriorBase.trim())) {
    return `${head} — 토지수용 대체취득(§73) 면제 뒤 남은 세액에는 종전 소유자 면제분·과세분 나눔 계산을 지원하지 않습니다(확인 필요). 둘 중 하나만 켜거나 청산금 부담이 없는 경우로 계산하세요.`;
  }
  if (f.reliefHousehold && !form.urbanRedevHousehold) return `${head} — 취득일 현재 세대의 주택 보유(1가구 1주택 / 일시적 2주택 / 그 밖)를 선택하세요.`;
  if (f.reliefHousehold && f.area === undefined) return `${head} — 전용면적(㎡)을 입력하세요 (1단계 물건 상세).`;
  if (f.minTaxPrior && !form.minTaxSameOwnerPriorTax.trim()) {
    return `${head} — 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계를 입력하세요 (없으면 0, 지방세특례제한법 §177의2①).`;
  }
  return null;
}

/**
 * 자경농지(§6①)·농업용 시설(§6②)·귀농인(§6④) 필수 입력 — ⑤(Step5Farm)·④(`agriReductionBody`)와 같은 칸 술어(`agriFieldFlags`).
 * 엔진 `assessAgriFacilityReduction`·`assessReturnFarmerReduction`·`assessFarmlandLocation`이 「(확인 필요)」로 불성립 처리하는 미입력과 1:1.
 * 취득일이 판정 범위 밖이거나 기준이 없는 시점이면 그 칸이 숨어 막지 않는다. 「해당 없음」처럼 사용자가 고른 값이 불성립을 만드는 경우는 막지 않는다.
 * 자경농지(§6①) 메시지는 종전 그대로다.
 */
function validateAgri(form: FormState): string | null {
  const f = agriFieldFlags(form);
  const head = f.selfCult ? "자경농민 감면" : f.facility ? "농업용 시설 감면(지방세특례제한법 §6②)" : "귀농인 감면(지방세특례제한법 §6④)";
  const kindLabel = SELF_CULTIVATION_LAND_KIND_LABEL[f.landKind];
  if (f.facilityKind && !form.agriFacilityKind) {
    return `${head} — 시설 종류(양잠·버섯재배용 건축물 / 고정식 온실 / 축산 시설 / 창고 / 농산물 선별처리시설)를 선택하세요 (지방세특례제한법 §6②).`;
  }
  if (f.returnFarmer && !form.returnFarmDate.trim()) {
    return `${head} — 귀농일(새로 이주한 농촌에 전입신고를 하고 거주를 시작한 날)을 입력하세요 (지방세특례제한법 시행령 §3⑦).`;
  }
  if (f.farmArea) {
    if (!form.farmlandArea.trim()) return `${head} — 취득 ${kindLabel} 면적(㎡)을 입력하세요 (지방세특례제한법 시행령 §3②3호)`;
    if (!form.existingFarmlandArea.trim()) return `${head} — 본인·배우자가 이미 소유한 ${kindLabel} 면적을 입력하세요 (없으면 0, 지방세특례제한법 시행령 §3②3호)`;
  }
  if (f.residence && !form.residesInSameOrAdjacentJurisdiction && !form.farmlandLocationDistance.trim()) {
    return f.subject === "시설"
      ? `${head} — 시설 소재 시·군·구(인접 포함) 거주가 아니면 시설까지 거리(km)를 입력하세요 (지방세특례제한법 시행령 §3④2호)`
      : `${head} — ${kindLabel} 소재 시·군·구(인접 포함) 거주가 아니면 ${kindLabel}까지 거리(km)를 입력하세요 (지방세특례제한법 시행령 §3②2호)`;
  }
  return null;
}

/**
 * 서민주택 필수 입력 — ⑤(Step5Seomin)·④(`seominHouseReductionBody`)와 같은 칸 술어(`seominFieldFlags`).
 * 엔진 `assessSeominHouseReduction`이 「(확인 필요)」로 불성립 처리하는 미입력 중 1가구 1주택·매각일·전용면적만 막는다.
 * 상시거주 목적 토글은 끈 상태가 곧 「해당 없음」이라 막지 않는다. 범위 밖 면적·가액·매각일은 엔진 불성립 + 사유(Q-5).
 */
function validateSeomin(form: FormState): string | null {
  const f = seominFieldFlags(form);
  if (!f.on) return null;
  const head = "서민주택 감면(지방세특례제한법 §33②)";
  if (!form.seominHousehold) return `${head} — 1가구 1주택 여부(취득일 현재 1주택 / 60일 이내 종전 주택 매각 / 그 밖)를 선택하세요 (지방세특례제한법 시행령 §15③).`;
  if (f.priorSaleDate && !form.seominPriorSaleDate.trim()) return `${head} — 종전 주택 매각일을 입력하세요 (취득일부터 60일 이내 매각).`;
  if (!(parseFloat(form.areaSqm) > 0)) return `${head} — 전용면적(㎡)을 입력하세요 (1단계 물건 상세 — 단독주택은 연면적, 40㎡ 이하 요건 판정).`;
  return null;
}

/**
 * 국가유공자 대부금(§29①) 필수 입력 — ⑤(Step5VeteranLoan)·④(`veteranCalamityReductionBody`)와 같은 칸 술어(`veteranLoanFlags`).
 * 엔진 `assessVeteranLoanReduction`이 불성립 처리하는 미입력(전용면적·수령일·2호 대부금)과 1:1. 기간 밖 수령일·일몰은 막지 않는다(엔진 사유).
 */
function validateVeteranLoan(form: FormState): string | null {
  const f = veteranLoanFlags(form);
  if (!f.on) return null;
  const head = "국가유공자 대부금 감면(지방세특례제한법 §29①)";
  if (form.propertyType === "housing" && f.clause === undefined) return `${head} — 전용면적(㎡)을 입력하세요 (1단계 물건 상세 — 전용 85㎡ 이하 여부로 1호·2호 판정).`;
  if (!form.veteranLoanReceiptDate.trim()) return `${head} — 대부금 수령일을 입력하세요.`;
  if (f.loanAmount && !(parseAmount(form.veteranLoanAmount) > 0)) return `${head} — 대부금(원)을 입력하세요 (전용 85㎡ 이하 주택이 아니면 대부금 범위만 면제).`;
  return null;
}

/**
 * 천재지변 등 피해(§92①⑤) 필수 입력 — ⑤(Step5Calamity)·④와 같은 칸 술어(`calamityFlags`).
 * 엔진 `assessCalamityReduction`의 「…입력해야 합니다」 사유와 1:1. 기간 밖·연면적 감소·건축물분 초과·관계 「그 밖」은 막지 않는다(엔진 불성립 + 사유).
 */
function validateCalamity(form: FormState): string | null {
  const f = calamityFlags(form);
  if (!f.on) return null;
  const head = "천재지변 피해 감면(지방세특례제한법 §92)";
  if (f.lossDate && !form.calamityLossDate.trim()) return `${head} — 멸실일 또는 파손일을 입력하세요 (그날부터 2년 이내 복구·대체취득).`;
  if (f.floorAreas) {
    if (!(parseFloat(form.calamityOldFloorArea) > 0)) return `${head} — 종전 건축물 연면적(㎡)을 입력하세요.`;
    if (!(parseFloat(form.calamityNewFloorArea) > 0)) return `${head} — 새로 취득한 건축물 연면적(㎡)을 입력하세요.`;
  }
  if (f.buildingValue && !form.calamityBuildingValue.trim()) return `${head} — 과세표준 중 건축물분(원)을 입력하세요 (토지가 없으면 과세표준 전액 — 토지는 면제 대상이 아닙니다).`;
  if (f.bereaved) {
    if (!(BEREAVED_RELATIONS as readonly string[]).includes(form.calamityBereavedRelation)) return `${head} — 사망자와 상속인의 관계(부모·배우자·자녀·그 밖)를 선택하세요 (§92⑤).`;
    if (!form.calamityDeathConfirmed) return `${head} — 특별재난지역 선포와 관련된 재난으로 사망한 사람 소유 부동산을 상속으로 취득하는지 확인하세요 (§92⑤).`;
  }
  return null;
}

/**
 * 보유주택 목록 — 엔진이 날짜 없이 조용히 계산하는 조합을 막는다(④·⑫와 같은 조건).
 *
 * - 입주권·분양권·오피스텔 행: 취득일 필수 — 법률 제17473호 부칙 제3조(2020.8.12. 전 취득분 제외)
 * - 분양권·입주권으로 취득(소급): 권리취득일 필수, 모든 행 취득일 필수 — §28의4① 후단 기준일 비교
 * - 상속 토글 ON: 상속개시일 필수 — ④는 날짜가 없으면 상속 정보를 통째로 보내지 않는다
 */
function validateOwnedHouses(form: FormState): string | null {
  if (form.acquiredViaRight && !form.rightAcquisitionDate) {
    return "분양권·입주권으로 취득 — 권리취득일(분양계약일)을 입력하세요.";
  }
  // §28의4⑥6호 — ⑤(토글 안 혼인일)·④(acquiredViaRight && acquiredViaPreMarriageRight)와 같은 조건
  if (form.acquiredViaRight && form.acquiredViaPreMarriageRight) {
    if (!form.marriageDate) {
      return "혼인 전 소유한 주택분양권으로 취득 — 혼인일(혼인신고일)을 입력하세요.";
    }
    if (form.rightAcquisitionDate && form.rightAcquisitionDate >= form.marriageDate) {
      return "혼인 전 소유한 주택분양권으로 취득 — 권리취득일(분양계약일)이 혼인일보다 앞서야 합니다.";
    }
  }
  const rows = form.ownedHouses ?? [];
  for (let i = 0; i < rows.length; i++) {
    const h = rows[i];
    const isRightOrOffice =
      h.propertyType === "officetel" || h.propertyType === "right" || h.propertyType === "subscription_right";
    if (!h.acquisitionDate && isRightOrOffice) {
      return `보유 주택 #${i + 1} — 입주권·분양권·오피스텔은 취득일을 입력하세요 (2020.8.12. 전 취득분은 주택 수에서 제외).`;
    }
    if (!h.acquisitionDate && form.acquiredViaRight) {
      return `보유 주택 #${i + 1} — 권리취득일 기준 소급 산정에는 취득일이 필요합니다.`;
    }
    if (h.isInherited && !h.inheritanceDate) {
      return `보유 주택 #${i + 1} — 상속개시일을 입력하세요.`;
    }
    const officeHansi = validateOfficeHansi(h, i);
    if (officeHansi) return officeHansi;
  }
  return null;
}

/**
 * 오피스텔 행의 한시 특례(§28의4⑥8·9호) — 선언을 켰으면 ④가 읽는 사실을 모두 받는다.
 * ④(`officeHansiFields`)·⑫(`officeAssetSchema` refine)와 같은 조건이다: 유형이 8호·9호가 아니면(오피스텔 행에 남은 주택용
 * `unsold_apt`·빈 값) ④가 선언을 보내지 않아 조용히 버려지므로 선택을 요구하고, 사실이 비면 엔진이 제외를 판정할 수 없다.
 */
function validateOfficeHansi(h: FormState["ownedHouses"][number], index: number): string | null {
  if (h.propertyType !== "officetel" || !h.isHansiBenefit) return null;
  const label = `보유 주택 #${index + 1}(오피스텔) 한시 특례`;
  if (h.hansiBenefitType !== "new_build" && h.hansiBenefitType !== "lease_registered") {
    return `${label} — 신축 최초 유상승계(시행령 §28의4⑥8호)와 유상승계 + 임대등록(⑥9호) 중에서 고르세요.`;
  }
  if (!(parseFloat(h.officeExclusiveAreaSqm) > 0)) return `${label} — 전용면적(㎡)을 입력하세요.`;
  if (!h.officeAcquisitionValue.trim()) return `${label} — 취득당시가액을 입력하세요.`;
  if (h.hansiBenefitType === "new_build") {
    if (!h.officeApprovalDate) return `${label} — 사용승인일을 입력하세요 (시행령 §28의4⑥8호).`;
  } else if (!h.officeLeaseRegisteredDate) {
    return `${label} — 임대주택 등록일을 입력하세요 (시행령 §28의4⑥9호).`;
  }
  return null;
}

const positive = (v: string | undefined) => parseAmount(v) > 0;

/** 비유상 원인의 과세표준 원천이 모두 비었으면 안내 문구, 아니면 null */
function missingTaxBaseSourceMessage(form: FormState): string | null {
  const cause = form.acquisitionCause;
  const sv = positive(form.standardValue);
  if (isGiftLikeCause(cause) && !sv && !positive(form.marketValue)) {
    return "과세표준을 정할 값이 없습니다 — 시가인정액 또는 시가표준액을 입력하세요.";
  }
  if (isInheritanceCause(cause) && !sv && !isInheritedVehicleExemptForm(form)) {
    return "과세표준을 정할 값이 없습니다 — 상속은 시가표준액으로 과세하므로 시가표준액을 입력하세요.";
  }
  if (isOriginalCause(cause) && !sv && !positive(form.constructionCost)) {
    return "과세표준을 정할 값이 없습니다 — 공사비(사실상 취득가액) 또는 시가표준액을 입력하세요.";
  }
  return null;
}

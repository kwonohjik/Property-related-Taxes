/**
 * gift-tax-form-validate.ts — 증여세 폼 단계별 유효성 검사 (800줄 정책 분리)
 *
 * gift-tax-form-shared.tsx에서 validateStep 추출.
 * 외부 import는 gift-tax-form-shared.tsx의 re-export를 통해 노출됨.
 *
 * 정책:
 *   - 자동 안분 fallback 금지 — 미입력=차단 (메모리 feedback_no_silent_apportion_fallback)
 *   - API/UI fallback ↔ validate 동기화 (메모리 feedback_validation_sync_8th_point)
 */

import { giftBgSelfBuiltHousingError } from "@/lib/calc/gift-burdened-self-built-housing";
import { giftBgSelfBuiltHousingScope } from "@/lib/calc/gift-burdened-self-built-housing";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { DONOR_LABELS } from "@/components/calc/gift-tax-form-shared";
import { STEPS } from "@/components/calc/gift-tax-form-shared";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { validateLatePaymentFields } from "@/lib/calc/inheritance-gift-filing-penalty-input";
import { giftPenaltyStreamFormIssue } from "@/lib/calc/gift-penalty-stream-gate";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { validateFinancialSavingsFields, validateCryptoFields } from "@/lib/calc/inheritance-validate";
import { canBeDifferentPerson } from "@/lib/tax-engine/gift-prior-aggregation";
import { getDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import { earlierSameGroupGifts } from "@/lib/calc/gift-same-donor-answer";
import { FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import { firstPrefilledPriorRoundIssue } from "@/lib/calc/gift-prior-prefill-gate";
import { giftNomineeBlockMessage } from "@/lib/calc/gift-required-inputs";
import { giftDeductionEraError } from "@/lib/calc/gift-required-inputs";
import { giftDateBelowTaxFloor } from "@/lib/calc/gift-required-inputs";
import { PRE_2000_GIFT_TAX_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { foreignGiftTaxBaseMissing } from "@/lib/calc/gift-required-inputs";
import { resolvePropertyType } from "@/lib/calc/gift-burdened-transfer-api";
import {
  burdenedTransferStdNonPositiveError,
  burdenedUnlistedEraError,
  missingBurdenedUnlistedValuationInputs,
} from "@/lib/calc/gift-burdened-stock-unlisted";
import { validateVacancyPortion } from "@/lib/calc/estate-item-vacancy-validate";
import { trustScheduleIssue } from "@/lib/calc/estate-item-trust-validate";
import { trustDateIssue } from "@/lib/calc/estate-item-trust-validate";
import { validateReceivableItem } from "@/lib/calc/estate-item-receivable-validate";
import { validatePeriodicItem } from "@/lib/calc/estate-item-periodic-validate";
import { giftBurdenedValuationBasis } from "@/lib/calc/gift-burdened-valuation-basis";
import { giftBgEffectiveStdAtAcquisition } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPreDeemedInScope } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPreDeemedThreeWayError } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPre1990IncompleteError } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPreDeemedUsesThreeWay } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgCommercial164Error } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgCommercial164Std } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgCommercial164Applies } from "@/lib/calc/gift-burdened-pre-deemed";
import {
  BG_PRESUMED_LABEL,
  GIFT_BG_EXTENSION_APPRAISAL_REQUIRED_ERROR,
  giftBgExtensionAppraisalExceedsError,
  GIFT_BG_PRESUMED_INHERITED_ERROR,
  giftBgAppraisalExtensionPenaltyApplies,
  giftBgPresumedBlockedByInheritance,
  isBgPresumedMethod,
} from "@/lib/calc/gift-burdened-presumed-acquisition";
import {
  giftBurdenedNewHouseOriginError,
  giftBurdenedTempTwoHouseIncompleteError,
  giftBurdenedTempTwoHouseRegulatedGate,
} from "@/lib/calc/gift-burdened-temp-two-house";
import { eraFormWithOriginDates, temporaryTwoHouseEraIssues } from "@/lib/calc/temporary-two-house-era-facts";
import { declaredNewHouseOriginOf } from "@/lib/calc/declared-new-house-origin";
import { directResidenceMonthsOverflowError } from "@/lib/calc/residence-interval-validate";
import { collectExemptionProvisoErrors } from "@/lib/calc/exemption-proviso-validate";
import { effectiveProvisoReason } from "@/lib/calc/transfer-tax-api-helpers";
import { collectFinalHouseRestartErrors } from "@/lib/calc/final-house-restart";
import {
  giftBurdenedFinalHouseRestartInScope,
  giftBurdenedInheritanceError,
  giftBurdenedInheritedConversionBlocked,
  GIFT_BURDENED_INHERITED_CONVERSION_ERROR,
  giftBurdenedPartialOwnershipError,
  giftBurdenedWinWinError,
  giftBurdenedMergeAgeError,
  giftBurdenedTwoMergeDatesError,
  giftBurdenedOneHouseSlice,
  giftBurdenedProvisoMode,
  giftBurdenedRegionCode,
} from "@/lib/calc/gift-burdened-one-house";
import { giftBurdenedRentalExceptionError } from "@/lib/calc/gift-burdened-rental-exception";
import { priorGiftRowsError } from "@/components/calc/gift-tax-form-validate-prior";
import { priorUsedDeductionError } from "@/components/calc/gift-tax-form-validate-prior";
import { familyBusinessTotalAssetsMissing } from "@/components/calc/gift-tax-form-validate-items";
import { stockValuationGateError } from "@/components/calc/gift-tax-form-validate-items";
import { ineligibleSpecialCategoryMessage } from "@/components/calc/gift-tax-form-validate-items";
import { unassignedSpecialItemsMessage } from "@/components/calc/gift-tax-form-validate-items";
import { giftInstallmentError } from "@/lib/calc/gift-installment";
import { isLateFilingWithinDeadline } from "@/lib/tax-engine/late-filing-reduction";
import { lateFilingWithinDeadlineMessage } from "@/lib/tax-engine/late-filing-reduction";
import { resolveGiftStatutoryDeadline } from "@/lib/calc/gift-api";

/**
 * G-M4: 동일그룹 판정은 isSameDonorGroup 엔진 헬퍼 재사용(동시증여는 earlierSameGroupGifts 경유).
 * 기존 하드코딩 (A=부/모, B=조부모) → 전 그룹 자동 적용.
 */
export function validateStep(step: number, form: FormState): string | null {
  if (step === 0) {
    if (!form.giftDate) return "증여일을 입력하세요.";
    if (giftDateBelowTaxFloor(form.giftDate)) return PRE_2000_GIFT_TAX_MESSAGE;
    if (!form.donor) return "증여자를 선택하세요.";
    // §57① 단서 (isSubstituteGift): donor !== "grandparent"이면 UI가 토글 미노출.
    // API 변환(④)에서 undefined strip되므로 여기서 추가 검증 불필요 — 3중 패턴 준수.
  }
  if (step === 1) {
    if (form.giftItems.length + form.stockItems.length === 0) {
      return "증여재산을 1개 이상 입력하세요.";
    }
    const allItems = [...form.giftItems, ...form.stockItems];
    // cash·financial·deposit은 위치 기반 자산이 아니므로 자산명 선택 입력
    const needsName = allItems.filter(
      (it) =>
        it.category !== "cash" &&
        it.category !== "financial" &&
        it.category !== "deposit" &&
        it.category !== "crypto_asset"
    );
    if (needsName.some((it) => !it.name.trim())) {
      return "모든 증여재산에 자산명을 입력하세요.";
    }
    // §61⑤ 미임대(공실) 부분 입력 정합 (rental-vacancy-portion) — 상속과 동일 단일 헬퍼
    for (const it of form.giftItems) {
      const ve = validateVacancyPortion(it);
      if (ve) return ve;
      // §61 신탁수익권 수익 일정·평가기준일 시기 (⑧↔⑫ 같은 leaf)
      const tbi = trustScheduleIssue(it) ?? trustDateIssue(it, form.giftDate || undefined);
      if (tbi) return tbi.message;
    }
    // U-04·U-10: 주식 평가 — ⑫와 같은 술어 (9호 + 일반기업 · V2 사업개시일)
    const stockGateErr = stockValuationGateError(form);
    if (stockGateErr) return stockGateErr;
    // §63④ 예금 자동 계산 필수 필드 검증 (⑧ 동기화 지점)
    for (const it of [...form.giftItems, ...form.stockItems]) {
      const sf = validateFinancialSavingsFields(it);
      if (sf) return sf;
      // §60② 가상자산 필수 필드 검증 (⑧ 동기화 지점)
      const cf = validateCryptoFields(it);
      if (cf) return cf;
    }
    // 채권 현가할인 시기·입회금 5년 간주 (⑧↔⑫ 같은 leaf)
    for (const it of form.giftItems) {
      const rce = validateReceivableItem(it, form.giftDate);
      if (rce) return rce;
      // 정기금 시기(2004.1.1.·2011.1.1.)·필수 입력 (⑧↔⑫ 같은 leaf)
      const pe = validatePeriodicItem(it, form.giftDate);
      if (pe) return pe;
    }
    // ─── 부담부증여 양도소득세 함께 계산 — 토글 ON 검증 ───
    // (설계 §9⑧ — 자동 안분 fallback 금지, 미입력=차단)
    const BURDENED_GIFT_RE_CATEGORIES = [
      "real_estate_land",
      "real_estate_building",
      "real_estate_apartment",
    ] as const;
    const bgItems = form.giftItems.filter(
      (it) =>
        it.burdenedGiftTransferTax !== undefined &&
        BURDENED_GIFT_RE_CATEGORIES.includes(
          it.category as (typeof BURDENED_GIFT_RE_CATEGORIES)[number],
        ),
    );
    // C-4: 다자산 동시 토글 ON 차단 (MVP 단일 자산 제한)
    if (bgItems.length > 1) {
      return "양도소득세 함께 계산은 자산 1건에만 켤 수 있습니다. (복수 토글 ON 비지원)";
    }
    if (bgItems.length === 1) {
      const bgItem = bgItems[0];
      const bgt = bgItem.burdenedGiftTransferTax!;
      const itemLabel = bgItem.name.trim() || "부담부증여 자산";

      // 필수: 취득일
      if (!bgt.acquisitionDate) {
        return `${itemLabel}: 취득일을 입력하세요. (양도소득세 계산 필수)`;
      }
      // housing 전용 — 거주기간 (resolvePropertyType 단일 진실로 dual-truth 방지)
      const propertyType = resolvePropertyType(bgItem.category, bgt.isHousing);
      // ─── 평가방식 분기 검증 ───
      // 평가방식·양도 시 시가는 증여세 평가에서 파생한다(1h-G1-2 · 결정 #23) — ⑤·④와 같은 leaf. 별도 입력이 없으니 그 값을 요구하지 않는다.
      const valuation = giftBurdenedValuationBasis(bgItem);
      const isMarketMode = valuation.mode === "sangjeungbeop_market";
      // 시가 평가인데 담보평가(§66)가 시가보다 커서 취득가액도 기준시가로 산정 — ⑤가 산정방식 라디오를 숨기고 ④가 환산을 싣는다(확인 필요 고지는 엔진).
      const acqForcedToStandard = isMarketMode && valuation.collateralForcesStandardAcquisition;
      // 필수: 취득시 기준시가 — 단, 시가 모드 + 실지취득가액(K-4) + 비-토지 자산은 제외.
      //   K-1~3(기준시가 안분): 취득가액 = 취득시 기준시가 × 채무비율 → 산식 직접 인자(필수). 담보평가 승(위)도 같다.
      //   K-5(환산): 환산취득가 분자 → 필수.
      //   K-4(실지): 비-토지 자산은 실지취득가액이 전액 건물분으로 귀속(landStd=0)되어
      //     취득시 기준시가가 양도차익 계산에 영향이 없음(inert) → 입력 불필요.
      //     토지는 공시지가 비율로 토지/건물 분배 라우팅에 필요 → 필수 유지.
      //   의제취득일(1985.1.1.) 전 상속 · 시가 평가(3자 max)는 산정방식이 없고 이 값이 ③의 분자라 늘 필수다(PR-7b-3).
      const preDeemedThreeWay = giftBgPreDeemedUsesThreeWay(bgItem);
      const acqStdPriceInert =
        isMarketMode && !acqForcedToStandard && !preDeemedThreeWay && bgt.acquisitionMethod === "actual" && propertyType !== "land";
      // 의제취득일 전 상속 토지는 등급 환산값도 원천이다(④·⑤와 같은 leaf)
      // 의제취득일 전 상속 토지 · 등급 환산을 켰는데 환산되지 않음 — ②가 조용히 빠지지 않게 먼저 막는다(리뷰 F2)
      const pre1990Incomplete = giftBgPre1990IncompleteError(bgItem, form.giftDate);
      if (pre1990Incomplete) return `${itemLabel}: ${pre1990Incomplete}`;
      // 의제취득일 전 상속 비주택 건물 · §164⑥ 일부 입력·단서 확인(PR-7b-3b)
      const commercial164Error = giftBgCommercial164Error(bgItem);
      if (commercial164Error) return `${itemLabel}: ${commercial164Error}`;
      // §164⑥ 8칸이 다 차면 그 값이 의제취득일 기준시가라 칸을 비워도 된다 — 기준시가 평가(Q-27 · 계산기 S-2b)와 시가 평가 ③의 분자
      // (사용자 결정 A안 · 계획서 commercial-pre-deemed-converted-numerator.plan.md) 모두.
      const deemedStdBy164_6 = giftBgCommercial164Std(bgItem) !== null;
      if (!acqStdPriceInert && !deemedStdBy164_6 && !(giftBgEffectiveStdAtAcquisition(bgItem, form.giftDate) > 0)) {
        return giftBgPreDeemedInScope(bgt)
          ? `${itemLabel}: 의제취득일(1985.1.1.) 현재 기준시가를 입력하세요 — 1984.12.31. 이전 상속 자산은 취득시기가 1985.1.1.로 의제됩니다${propertyType === "land" ? "(토지는 토지등급 환산으로도 구할 수 있습니다)" : giftBgCommercial164Applies(bgItem) ? "(비주택 건물은 §164⑥ 8개 항목을 모두 채워도 됩니다)" : ""} (소득세법 시행령 §159①1호·§164④·⑥).`
          : `${itemLabel}: 취득시 기준시가를 입력하세요. (양도소득세 계산 필수)`;
      }

      if (preDeemedThreeWay) {
        // 의제취득일 전 상속 · 시가 평가 — ①②③ 3자 max(Q-24·Q-32). 산정방식·실지·추계 금액은 묻지 않는다(④도 싣지 않는다).
        const preDeemedError = giftBgPreDeemedThreeWayError(bgItem, form.giftDate);
        if (preDeemedError) return `${itemLabel}: ${preDeemedError}`;
      } else if (isMarketMode && !acqForcedToStandard) {
        // K-4/K-5 시가 모드: 분모 C의 시가항은 증여재산 평가의 시가·감정가·매매사례가에서 온다(파생) — 별도 입력 없음.
        // 취득가액 산정방식 필수
        if (!bgt.acquisitionMethod) {
          return `${itemLabel}: 증여재산을 시가로 평가했으므로 양도소득세 취득가액 산정방식(실지취득가액·매매사례가액·감정가액·환산취득가액)을 선택하세요.`;
        }
        // K-6/K-7 매매사례가액·감정가액(§97①1호나목 · §176의2③1·2호)
        if (isBgPresumedMethod(bgt.acquisitionMethod)) {
          const methodLabel = BG_PRESUMED_LABEL[bgt.acquisitionMethod];
          // 상속받은 자산 — §163⑨ 평가액이 가목이라 나목(매매사례·감정·환산)에 닿지 않는다(⑤ 라디오와 같은 술어)
          if (giftBgPresumedBlockedByInheritance(bgt)) {
            return `${itemLabel}: ${GIFT_BG_PRESUMED_INHERITED_ERROR}`;
          }
          // 금액 필수 — 미입력을 0으로 두면 취득가액 0 → 양도차익 과대(막히지 않는 오답)
          if (!bgt.presumedAcquisitionTotal || bgt.presumedAcquisitionTotal <= 0) {
            return `${itemLabel}: 부담부증여 ${methodLabel} — 취득 당시 ${methodLabel}을 입력하세요 (소득세법 시행령 §176의2③${bgt.acquisitionMethod === "appraisal" ? "2" : "1"}호).`;
          }
          // 감정가액은 신축·증축 5년 이내면 §114조의2 가산세 — 신축일 필수(5년 기산), 증축은 base 칸이 없어 차단
          if (bgt.acquisitionMethod === "appraisal" && propertyType !== "land") {
            if (bgt.isSelfBuilt === true && !bgt.constructionDate) {
              return `${itemLabel}: 신축·증축 건물의 신축일(취득일)을 입력하세요. (§114조의2 5년 기산 필수)`;
            }
            // 증축(85㎡ 초과·5년 이내)은 가산세 base인 「증축한 부분의 감정가액」이 필수다 — 건물 전체로 대신하지 않는다
            if (giftBgAppraisalExtensionPenaltyApplies(bgt, false, form.giftDate)) {
              if (!bgt.presumedExtensionAppraisal || bgt.presumedExtensionAppraisal <= 0) {
                return `${itemLabel}: ${GIFT_BG_EXTENSION_APPRAISAL_REQUIRED_ERROR}`;
              }
              if (bgt.presumedExtensionAppraisal > bgt.presumedAcquisitionTotal) {
                return `${itemLabel}: ${giftBgExtensionAppraisalExceedsError(bgt.presumedAcquisitionTotal)}`;
              }
            }
          }
        }
        // 상속받은 자산(상속개시일 1985.1.1. 이후) — §163⑨ 평가액이 가목이라 환산(K-5) 불가(E-1 한계 G6 · ⑤ 라디오와 같은 술어)
        if (bgt.acquisitionMethod === "converted" && giftBurdenedInheritedConversionBlocked(bgt)) {
          return `${itemLabel}: ${GIFT_BURDENED_INHERITED_CONVERSION_ERROR}`;
        }
        // K-4 실지: 실지취득가액 합계 필수
        if (bgt.acquisitionMethod === "actual") {
          if (!bgt.actualAcquisitionTotal || bgt.actualAcquisitionTotal <= 0) {
            return `${itemLabel}: 실지취득가액 합계를 입력하세요. (K-4 실지 모드 필수)`;
          }
        }
        // K-5 환산: 양도시 기준시가(standardPrice = 분모)는 토지·건물 모두 «총액» 한 칸이다 — 침묵 0-base 차단 (소령 §176의2②2호).
        //   토지는 종전에 ㎡당 공시지가를 별도 칸에 받아 총액처럼 썼다(단위 결함 — 취득가액이 200억으로 부풀어 세액 0). 이제 증여재산 평가의
        //   보충적 평가(개별공시지가 총액)와 같은 한 칸이다.
        if (bgt.acquisitionMethod === "converted") {
          if (!bgItem.standardPrice || bgItem.standardPrice <= 0) {
            return `${itemLabel}: ${propertyType === "land" ? "토지 양도시(증여시) 개별공시지가 총액" : "양도시(증여시) 기준시가"}를 입력하세요. (K-5 환산 분모 필수)`;
          }
          // §114조의2 신축·증축: 신축일(취득일) 필수 (5년 기산 — 자동 fallback 금지) — 건물만(토지 제외)
          if (propertyType !== "land") {
            if (bgt.isSelfBuilt === true && !bgt.constructionDate) {
              return `${itemLabel}: 신축·증축 건물의 신축일(취득일)을 입력하세요. (§114조의2 5년 기산 필수)`;
            }
            // Phase 2 증축 필수 차단 — 자동 안분 fallback 금지
            if (bgt.isSelfBuilt === true && bgt.buildingType === "extension") {
              if (!bgt.extensionFloorArea || bgt.extensionFloorArea <= 0) {
                return `${itemLabel}: 증축부분 바닥면적 합계를 입력해 주세요. §114조의2① 85㎡ 초과 판정에 필요합니다.`;
              }
              if (!bgt.extensionStdPriceAtAcquisition || bgt.extensionStdPriceAtAcquisition <= 0) {
                return `${itemLabel}: 증축부분 취득시 기준시가를 입력해 주세요. §114조의2① 증축부분 한정 환산취득가 산출에 필요합니다.`;
              }
            }
          }
        }
      } else {
        // 기준시가 모드(K-1~K-3) 및 담보평가 승(위): 양도시 기준시가 필수 — 건물·아파트 및 토지 모두
        // 토지: standardPrice = 개별공시지가 총액 (LandPriceLookupField with area prop → 총액 저장)
        // 주택·건물: standardPrice = 공동주택가격·건물기준시가
        if (!bgItem.standardPrice || bgItem.standardPrice <= 0) {
          const transferStdLabel =
            propertyType === "land"
              ? "양도시(증여시) 개별공시지가 총액"
              : "양도시(증여시) 기준시가";
          return `${itemLabel}: ${transferStdLabel}를 입력하세요. (양도소득세 §159 안분 분모 필수)`;
        }
      }

      // 일체 주택 신축 × 환산·감정가액 — §114조의2 가산세 base 건물분 입력(V-7 · ⑤·④와 같은 leaf)
      const sbMethod = isMarketMode && !acqForcedToStandard && (bgt.acquisitionMethod === "converted" || bgt.acquisitionMethod === "appraisal") ? bgt.acquisitionMethod : null;
      const sbErr = giftBgSelfBuiltHousingError(bgt, giftBgSelfBuiltHousingScope(bgt, propertyType, sbMethod, form.giftDate), itemLabel);
      if (sbErr) return sbErr;

      if (propertyType === "housing" && bgt.isOneHousehold) {
        // 1세대1주택 비과세 판정 시 거주기간 필수 (H11)
        if (bgt.residencePeriodMonths === undefined || bgt.residencePeriodMonths < 0) {
          return `${itemLabel}: 1세대1주택 여부가 활성화되어 있으면 거주기간(개월)을 입력하세요.`;
        }
        // 거주 개월은 보유기간(취득일~증여일)을 넘을 수 없다 — ⑫(`residenceMonthsOverflowIssue`)와 같은 leaf. 종전에는 ⑧이 통과하고 route가
        //   400을 내 양도세 카드 대신 엉뚱한 배너가 떴다(2026-11 리뷰 D-91). 상속이면 취득일 = 상속개시일이다(§154⑧3호 거주는 별도 칸).
        const acqYmd = (bgt.acquisitionDate instanceof Date ? bgt.acquisitionDate.toISOString() : String(bgt.acquisitionDate)).slice(0, 10);
        const overflow = directResidenceMonthsOverflowError({
          months: bgt.residencePeriodMonths,
          acquisitionDate: acqYmd,
          transferDate: form.giftDate,
          field: "residencePeriodMonths",
        });
        if (overflow) return `${itemLabel}: ${overflow}`;
      }
      // 세대 보유 주택 수는 정수다 — ⑫ `z.number().int()`와 같은 규칙. 옛 기록의 소수값(2.5)은 ⑧이 막는다(D-94 · ④에서 조용히 내리지 않는다).
      if (bgt.householdHousingCount !== undefined && !Number.isInteger(bgt.householdHousingCount)) {
        return `${itemLabel}: 세대 보유 주택 수는 정수로 입력하세요(현재 ${bgt.householdHousingCount}).`;
      }
      // 일부 지분만 증여(1h-G1-6) — ⑤ 토글과 같은 주택 게이트. 지분율·물건 전체 가액 입력이 없어 12억 판정이 틀리므로 막는다.
      const partialOwnershipError = giftBurdenedPartialOwnershipError(bgt, propertyType === "housing");
      if (partialOwnershipError) return `${itemLabel}: ${partialOwnershipError}`;
      // 상속받은 자산(E-1 잔여 D · E-1 한계 G1) — ⑤·④와 같은 slice·같은 주택 게이트, 판정 메뉴·계산기와 같은 규칙·문구.
      //   피상속인 취득일은 ⑫ refine의 필수값이다(비우면 route 400). 토지·비주택 건물도 §104②1호 대상이라 같이 본다.
      const inheritanceError = giftBurdenedInheritanceError(bgt, propertyType === "housing");
      if (inheritanceError) return `${itemLabel}: ${inheritanceError}`;
      // §155①2호 새 입력(OH-01 A2b · E-1) — ⑤와 같은 게이트, 양도세 판정 메뉴와 같은 규칙 leaf.
      //   모순만 차단한다. 미입력(경고)은 엔진이 판정 보류로 고지하고 결과 카드 경고에 뜬다.
      if (propertyType === "housing") {
        // §155의3 상생임대주택(E-1 한계 G2) — ⑤·④와 같은 게이트, 판정 메뉴와 같은 필수값 규칙·문구.
        //   ⑤ 배치(거주기간 바로 뒤)와 같은 순서로 먼저 본다.
        const winWinError = giftBurdenedWinWinError(bgt, form.giftDate);
        if (winWinError) return `${itemLabel}: ${winWinError}`;
        // §155④ 동거봉양 합가 직계존속 연령(결정 #9) — 칸(`MergeDateSection`)과 같은 게이트.
        const mergeAgeError = giftBurdenedMergeAgeError(bgt);
        if (mergeAgeError) return `${itemLabel}: ${mergeAgeError}`;
        // 2주택 + 두 합가일 — 어느 합가인지 가를 목록이 없다(결정 Q-28 ① · D-83).
        const twoMergeDatesError = giftBurdenedTwoMergeDatesError(bgt);
        if (twoMergeDatesError) return `${itemLabel}: ${twoMergeDatesError}`;
        // §155① 입력을 건드렸는데 신규 주택 취득일이 비었다 — ④가 싣지 않으니(미완성 사실은 불성립) 침묵하지 않고 막는다(1h-G1-5).
        const tempTwoIncomplete = giftBurdenedTempTwoHouseIncompleteError(bgt);
        if (tempTwoIncomplete) return `${itemLabel}: ${tempTwoIncomplete}`;
        // 신규 주택 취득 경위(결정 #43-4) — 답했는데 앞뒤가 맞지 않으면 막는다. 미답은 막지 않는다(not_collected).
        const newHouseOriginError = giftBurdenedNewHouseOriginError(bgt);
        if (newHouseOriginError) return `${itemLabel}: ${newHouseOriginError}`;
        const gate = giftBurdenedTempTwoHouseRegulatedGate(bgt, form.giftDate, giftBurdenedRegionCode(bgItem));
        const eraError = gate
          ? temporaryTwoHouseEraIssues(eraFormWithOriginDates(bgt.temporaryTwoHouse ?? {}, declaredNewHouseOriginOf(bgt.temporaryTwoHouse ?? {})), {
              newAcquisitionDate: gate.newAcquisitionDate,
              determined: gate.regulated.determined,
              moveInRelevant: gate.regulated.moveInRelevant,
            }).find((i) => i.severity === "error")
          : undefined;
        if (eraError) return `${itemLabel}: ${eraError.message}`;
        // §154① 단서(삭제 전 4호 포함)·§154⑤ 단서 재기산 (E-1 후속) — ⑤·④와 같은 게이트, 양도세 계산기와 같은 규칙 leaf.
        //   카드가 숨는 맥락의 stale 사유·범위 밖 이력은 막지 않는다(영구 차단 방지).
        const oneHouse = giftBurdenedOneHouseSlice(bgt, form.giftDate);
        const provisoError = collectExemptionProvisoErrors({
          reason: effectiveProvisoReason(giftBurdenedProvisoMode(bgt), oneHouse.provisoReason),
          departureDate: oneHouse.provisoDepartureDate,
          departureOnlyHouse: oneHouse.provisoDepartureOnlyHouse,
          transferDate: oneHouse.transferDate,
          expropriationDate: oneHouse.provisoExpropriationDate,
          rentalLeaseResidenceMonths: oneHouse.provisoRentalLeaseResidenceMonths,
          preContractNoHouse: oneHouse.provisoPreContractNoHouse,
          rental4ho: oneHouse,
        })[0];
        if (provisoError) return `${itemLabel}: ${provisoError}`;
        const restartError = collectFinalHouseRestartErrors(
          oneHouse,
          giftBurdenedFinalHouseRestartInScope(bgt, form.giftDate),
        )[0];
        if (restartError) return `${itemLabel}: ${restartError}`;
        // §155⑳ 거주주택 특례(㉓ 말소일 포함 — E-1 잔여 C) — ⑤·④와 같은 게이트·합성 자산, 계산기와 같은 규칙 leaf.
        const rentalError = giftBurdenedRentalExceptionError(bgItem, bgt, form.giftDate, itemLabel);
        if (rentalError) return rentalError;
      }
      // C-4: 채무인수액(§47①) 필수 — assumedDebtForGift가 0이면 양도소득세 과세 대상 없음
      // (소득세법 §88: 유상양도 = 수증자 채무인수가 있어야 양도가액 발생)
      // Note: leaseDeposit·mortgageAmount는 §66 평가 목적 필드로 채무인수와 별개.
      const assumedDebt = bgItem.assumedDebtForGift ?? 0;
      if (assumedDebt <= 0) {
        return `${itemLabel}: 수증자 인수 채무액(§47①)을 입력하세요. 채무인수가 있어야 양도소득세가 발생합니다. "양도소득세 함께 계산" 토글을 끄거나 채무액을 입력하세요.`;
      }

      // C-4b: §47① 인수채무액 ↔ 임대보증금·저당권 채무액 **불일치 차단** (2026-08 코드리뷰 F26).
      //
      // ④ buildGiftBurdenedTransferBody(:154-155)는 leaseDeposit·mortgageAmount를 엔진 §159
      // 양도가액 B 슬롯(lendingDepositTotal·mortgageDebtAmount)에 그대로 싣고, 엔진은 그 합을
      // 채무비율 분자로 쓴다(burdened-gift-valuation.ts computeDebtRatio). 그런데 증여세 폼에서
      // 그 두 칸은 §66 평가 하한 목적이고 실제 인수채무는 assumedDebtForGift(§47①)라 축이 다르다.
      // 두 축이 어긋나면 **화면 경고 없이 세액이 틀린다** — 실측(공시가 8억·취득시 기준시가 4억·
      // 취득 2009-06-01·증여 2024-03-01):
      //   · §47① 5억 + 두 칸 공란       → B=0        → 결정세액 0원 (정답 45,458,000 전액 소실)
      //   · §47① 3억 + 두 칸 합계 5억   → B=5억      → 45,458,000 (정답 20,351,000 · 25,107,000 과대)
      //
      // 엔진 슬롯의 의미는 바꿀 수 없다 — 양도세 마법사 자체 경로(transfer-tax-api-burdened-gift.ts:107-108)와
      // 초과부담부 차단(burdened-gift-eligibility.ts)이 같은 슬롯을 인수채무로 쓰고 있고,
      // 엔진 anchor 다수가 현행 산식을 고정한다. ⇒ 두 축이 같은 값이 되도록 ⑧에서 강제한다
      // (자동 보정 금지 — 미입력·불일치는 차단이 이 저장소의 정답).
      const bgDebtDetail = (bgItem.leaseDeposit ?? 0) + (bgItem.mortgageAmount ?? 0);
      if (bgDebtDetail !== assumedDebt) {
        return `${itemLabel}: 수증자 인수 채무액(§47① ${assumedDebt.toLocaleString("ko-KR")}원)과 임대보증금·저당권 채무액의 합계(${bgDebtDetail.toLocaleString("ko-KR")}원)가 일치하지 않습니다. 양도소득세 §159 양도가액은 임대보증금·저당권 채무액 칸에서 산정되므로, 인수한 채무의 내역을 두 칸에 나누어 §47① 금액과 같아지도록 입력하세요.`;
      }
    }
    // ─── end 부동산 부담부증여 양도소득세 ───

    // ─── 주식 부담부증여 양도소득세 검증 C-S1~C-S5 ───
    const stockBgItems = form.stockItems.filter(
      (it) => it.burdenedGiftStockTransferTax !== undefined,
    );
    // C-S1: 다자산 동시 ON 차단 (MVP)
    if (stockBgItems.length > 1) {
      return "주식 양도소득세 함께 계산은 1건에만 켤 수 있습니다. (복수 토글 ON 비지원)";
    }
    if (stockBgItems.length === 1) {
      const sbItem = stockBgItems[0];
      const sbgt = sbItem.burdenedGiftStockTransferTax!;
      const sbLabel = sbItem.name.trim() || "주식(부담부증여)";

      // C-S2: 채무인수액 필수
      const sbDebt = sbItem.assumedDebtForGift ?? 0;
      if (sbDebt <= 0) {
        return `${sbLabel}: 수증자 인수 채무액(§47①)을 입력하세요. 채무인수가 있어야 양도소득세가 발생합니다.`;
      }
      // C-S3: 시장 구분 필수
      if (!sbgt.marketType) {
        return `${sbLabel}: 시장 구분(KOSPI·KOSDAQ·KONEX·비상장)을 선택하세요.`;
      }
      // C-S4: 증여자 취득일 필수
      const sbAcqDate =
        sbgt.acquisitionDate instanceof Date
          ? sbgt.acquisitionDate.toISOString()
          : (sbgt.acquisitionDate as string | undefined);
      if (!sbAcqDate) {
        return `${sbLabel}: 증여자 취득일을 입력하세요. (§95 보유기간 계산 필수)`;
      }
      // C-S5: 취득가액 산정 방식 필수 + 실지 모드 취득가 필수
      if (!sbgt.acquisitionMode) {
        return `${sbLabel}: 취득가액 산정 방식(실지 또는 환산)을 선택하세요.`;
      }
      if (sbgt.acquisitionMode === "actual") {
        if (!sbgt.actualAcquisitionPrice || sbgt.actualAcquisitionPrice <= 0) {
          return `${sbLabel}: 실지취득가액(증여자 당초 취득가 합계)을 입력하세요.`;
        }
      }
      // C-S6: 상장 환산 — §176의2②1호 환산비율 분모·분자 필수 (자동 fallback 금지).
      // 미입력이면 엔진의 0-가드에 걸려 취득가액·개산공제가 둘 다 0으로 산출된다.
      // ⑫ Zod superRefine과 3중 패턴(같은 축·같은 면제 조건).
      if (
        sbgt.acquisitionMode === "estimated" &&
        (sbgt.marketType === "kospi" ||
          sbgt.marketType === "kosdaq" ||
          sbgt.marketType === "konex")
      ) {
        if (!sbgt.transferDatePriceAvg1Month || sbgt.transferDatePriceAvg1Month <= 0) {
          return `${sbLabel}: 양도일(증여일) 이전 1개월 종가평균을 입력하세요. (소령 §176의2②1호 환산비율 분모)`;
        }
        if (!sbgt.acquisitionDatePriceAvg1Month || sbgt.acquisitionDatePriceAvg1Month <= 0) {
          return `${sbLabel}: 증여자 취득일 이전 1개월 종가평균을 입력하세요. (소령 §176의2②1호 환산비율 분자)`;
        }
      }
      // C-S6b: 비상장 환산 — §165④ 보충적 평가 입력 필수 (B23). 미입력이면 엔진이 양도기준시가
      // 0으로 읽어 취득가액 0이 된다. 규칙은 주식 마법사 ⑧의 거울(0·음수 적법 — 입력 누락은 존재만 본다).
      if (sbgt.acquisitionMode === "estimated" && sbgt.marketType === "unlisted") {
        // 증여일 연혁 — ⑫와 같은 조건(2000.4.2. 이전 · §165④3 사유 시행 시기). 입력 누락보다 먼저 알린다.
        const eraError = burdenedUnlistedEraError(sbgt, form.giftDate);
        if (eraError) return `${sbLabel}: ${eraError}`;
        const missingUnlisted = missingBurdenedUnlistedValuationInputs(sbgt, form.giftDate);
        if (missingUnlisted.length > 0) {
          return `${sbLabel}: ${missingUnlisted[0]}를 입력하세요. (소령 §165④ 비상장 보충적 평가 — 환산취득가 산정)`;
        }
        // Q-4b — 양도기준시가 0 이하(⑫와 같은 술어·문구). 입력이 다 있을 때만 잰다.
        const nonPositive = burdenedTransferStdNonPositiveError(sbgt, form.giftDate);
        if (nonPositive) return `${sbLabel}: ${nonPositive}`;
      }
      // C-S7: 대주주 판정 기준일 — §157①은 「양도일이 속하는 사업연도의 직전 사업연도 종료일」이다.
      // 미입력이면 ④가 증여일에서 파생하므로 증여일이 있어야 판정이 성립한다.
      if (!sbgt.majorJudgmentDate && !form.giftDate) {
        return `${sbLabel}: 대주주 판정 기준일(직전 사업연도 종료일)을 입력하거나 증여일을 먼저 입력하세요. (소령 §157①)`;
      }
    }
    // ─── end 주식 부담부증여 양도소득세 ───

    // §47① 채무인수액 > 재산평가액 경고 (차단 아님 — §47① 입증 후 허용 가능, 엔진 음수가드 위임)
    // 부동산(giftItems) + 주식(stockItems) 전수. 주식 평가액은 엔진 단일 진실(evaluateAllEstateItems)
    // — UI 자체 재계산 금지(dual-truth). 입력 미완성 예외는 try/catch → 0(경고 미발생, 엔진 위임).
    const debtCandidates = [...form.giftItems, ...form.stockItems];
    for (let i = 0; i < debtCandidates.length; i++) {
      const it = debtCandidates[i];
      const debtForGift = it.assumedDebtForGift ?? 0;
      if (debtForGift <= 0) continue;
      let valuation = 0;
      if (it.category === "listed_stock" || it.category === "unlisted_stock") {
        try {
          valuation = evaluateAllEstateItems([it], form.giftDate)[0]?.valuatedAmount ?? 0;
        } catch {
          valuation = 0;
        }
      } else {
        // 부동산 gross 평가액 단일 진실(시가→감정→매매사례→기준시가 + 상업용 건물 부수토지 §61①1호).
        // §66 담보하한 미적용 gross — 채무초과 경고 의미 보존.
        valuation = computeEffectiveValuation(it, form.giftDate);
      }
      if (valuation > 0 && debtForGift > valuation) {
        return `${it.name.trim() || `재산 ${i + 1}`}: 채무인수액(${debtForGift.toLocaleString("ko-KR")}원)이 평가액(${valuation.toLocaleString("ko-KR")}원)을 초과합니다. 입력값을 확인하세요. (과세가액 0으로 처리됩니다)`;
      }
    }
  }
  if (step === 2) {
    const priorRowError = priorGiftRowsError(form);
    if (priorRowError) return priorRowError;
    // ⑤·⑦ 자동 채움(단독·현행 한도 추정) 그대로인데 앞 회차 합산·과거 한도·미성년 회차면 신고서 값 요구
    const prefillIssue = firstPrefilledPriorRoundIssue(form);
    if (prefillIssue) return prefillIssue;
    const nomineeBlock = giftNomineeBlockMessage(form, false);
    if (nomineeBlock) return nomineeBlock;
  }
  if (step === 3) {
    // U-25 — 마지막 단계(계산) 재검사: 단계 표시줄(onStepClick)로 Step 0에서 증여일을 고친 뒤
    //   Step 1을 거치지 않고 계산하면 남은 평가기준일이 통과한다(증여 폼은 제출 전 전체 검증이 없다).
    const finalStockGateErr = stockValuationGateError(form);
    if (finalStockGateErr) return finalStockGateErr;
    // 명의신탁 증여의제 — 과세특례·대납은 이 단계에서 고르고, 앞 단계를 단계 표시줄로 고치면 재검사가 필요하다
    const finalNomineeBlock = giftNomineeBlockMessage(form, true);
    if (finalNomineeBlock) return finalNomineeBlock;
    // 증여일 연혁 게이트 — 하한(2000.1.1.) · 부칙 §10 필수 입력 · §53의2 시행 전 공제액 (⑫와 같은 술어)
    const eraErr = giftDeductionEraError(form);
    if (eraErr) return eraErr;
    /**
     * 🔴 G-07 B1 (⑧ 동기화 지점) — 가산세 축 필수 입력.
     *
     * 미입력이면 엔진이 **조용히 0**을 내거나(감면율 0 → 가산세 과대) 계산 자체가 어긋난다.
     * 「자동 안분 fallback 금지 — 미입력은 검증 오류로 차단」 정책과 같은 층위다.
     */
    if (form.filingStatus === "late" && !form.lateFilingDate) {
      return "기한후신고일을 입력하세요. (국세기본법 §48②2호 감면 구간 판정에 필요)";
    }
    // 연장된 법정신고기한(국세기본법 §5①) 이내면 기한 후 신고가 아니다 — ⑫와 같은 술어·같은 기한(④)
    if (form.filingStatus === "late") {
      const deadline = resolveGiftStatutoryDeadline(form);
      if (deadline && isLateFilingWithinDeadline(deadline, form.lateFilingDate)) {
        return lateFilingWithinDeadlineMessage(deadline);
      }
    }
    // 🔴 SC-K·RC-P: §68① 단서 건(§45의3·§45의5 이관)은 법정신고기한이 «증여일에서 파생되지
    //    않는다» — 「수혜법인 또는 특정법인의 법인세법 §60①에 따른 과세표준의 신고기한이
    //    속하는 달의 말일부터 3개월」이다. 이관 시 파생하지 못했으면(특정법인 사업연도
    //    종료일 미입력) 여기서 막는다. 본문 기한으로 되메우면 3개월 이른 값이 조용히
    //    §48②2호 감면 «구간»을 가른다(실측 20,000,000원 과다).
    if (
      form.filingStatus === "late" &&
      form.filingDeadlineBasis === "sec68_1_proviso" &&
      !form.statutoryDeadline?.trim()
    ) {
      return (
        "법정신고기한을 파생하지 못했습니다 — 의제 계산기로 돌아가 「특정법인의 사업연도 종료일」을 " +
        "입력하세요. (상증법 §68① 단서 — §45의3·§45의5는 법인세 신고기한이 속하는 달의 말일부터 3개월)"
      );
    }
    if (form.filingStatus === "on_time" && form.isUnderReported) {
      if (!form.originalFiledTax.trim()) {
        return "당초 신고세액을 입력하세요. (국세기본법 §47의3① 「과소신고한 납부세액」 산정에 필요)";
      }
      if (parseAmount(form.originalFiledTax) < 0) {
        return "당초 신고세액은 0원 이상이어야 합니다.";
      }
    }

    /**
     * 🔴 IG-086: 납부지연가산세(국세기본법 §47의4) 토글 ON인데 하위 칸이 비어 있으면,
     * ④가 키를 payload에서 빼고 엔진이 `LATE_PAYMENT_ZERO`를 돌려줘 **차단도 경고도 없이
     * 0원**이 된다. 증여 폼의 유일한 클라이언트 게이트는 이 validateStep이다(상속의
     * `validateInheritanceTaxInput` 같은 제출 전 전체 검증이 없다).
     *
     * 미납액 축은 IG-086 당시 「상속도 막지 않는 공유 갭」이라 미뤄 두었다 — 2026-09-11에
     * 공용 leaf 로 상속과 **함께** 열었다(`validateLatePaymentFields`). 조건·문구를
     * 세목마다 적으면 드리프트하므로 여기서는 leaf 를 부르기만 한다.
     */
    const lateErr = validateLatePaymentFields(form);
    if (lateErr) return lateErr;

    /**
     * 일반분 + 합산배제·명의신탁·과세특례분 병존 — 가산세·분납은 서식(신고)별로 산정한다. 서식별로 나눌 수 없는
     * 입력(과소신고 당초 신고세액, 납부지연 미납세액, 분납 희망액, 신고기한이 다른 건의 기한후신고)은 안분하지 않고
     * 막는다. ⑩ `gift-tax-input-refine.ts`·엔진과 같은 술어(`giftPenaltyStreamInputIssue`).
     */
    const streamErr = giftPenaltyStreamFormIssue(form);
    if (streamErr) return streamErr;

    // §53의2③ 기공제액 — 엔진이 min(입력값, 1억) 가드를 처리하므로 UI 단계에서는 차단하지 않음.
    // 단, 음수 입력은 의미 없으므로 차단.
    const cumUsed = parseAmount(form.priorUsedMarriageBirthDeduction);
    if (cumUsed < 0) {
      return "이미 공제받은 혼인·출산 공제액은 0원 이상이어야 합니다.";
    }
    // 1억 초과 입력은 엔진 가드(min 처리)로 안전 처리됨 — UI 차단 없음 (모순 방지)

    const priorUsedError = priorUsedDeductionError(form);
    if (priorUsedError) return priorUsedError;

    // §59 외국납부세액공제 §21① 점유비 한도 (H-32): foreignTaxPaid>0이면 국외 증여재산 과세표준 필수.
    // 미입력 시 엔진이 한도 미적용(전액 공제)하므로, 침묵 과다공제 방지 위해 입력 요구.
    if (
      foreignGiftTaxBaseMissing(parseAmount(form.foreignTaxPaid), parseAmount(form.foreignGiftTaxBase))
    ) {
      return "국외 증여재산 과세표준을 입력하세요. (§59 외국납부세액공제 §21① 점유비 한도 산정에 필요)";
    }

    // 엔진 superRefine 동기화 (⑧): 혼합 자산(N≥2)에서 특례 선택 시 귀속 미설정 차단 — ⑩과 같은 조건.
    if (form.specialTreatment !== "") {
      const unassignedMessage = unassignedSpecialItemsMessage(form);
      if (unassignedMessage) return unassignedMessage;

      // 특례 귀속 재산 종류 제약 — Zod superRefine 동기화 (⑧, R3 잔여 해소).
      const ineligibleMessage = ineligibleSpecialCategoryMessage(form);
      if (ineligibleMessage) return ineligibleMessage;
    }

    // §30의6① 가업 영위기간 — Zod min(0) 동기화 (음수만 차단).
    // 10년 미만은 엔진이 특례 불가 판정(일반 스트림 폴백)으로 안전 처리 — UI 차단 없음 (모순 방지)
    if (
      form.specialTreatment === "family_business" &&
      parseDecimal(form.familyBusinessYears) < 0
    ) {
      return "가업 영위기간은 0 이상이어야 합니다.";
    }

    // U-17: 가업자산상당액(조특령 §27의6⑩) — 특례 주식의 법인 총자산 미입력 차단(자동 fallback 금지).
    //   ⑩ Zod(gift-tax-input-refine.ts)·엔진과 같은 술어 — 영위기간 10년 미만 명시(미적격)는 차단하지 않는다.
    if (familyBusinessTotalAssetsMissing(form)) return FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE;

    // 연부연납(§71·§72) — 화면 선택지와 같은 기간 상한·허가일·분납 배타(§70② 단서). 결과 일정표 입력이라 API 미전송
    const installmentErr = giftInstallmentError(form);
    if (installmentErr) return installmentErr;

    // 상증령 §46①2호 동시증여 안분 (⑧) — Zod taxableValue.positive() 동기화.
    // §53(관계공제)·§53의2(혼인·출산공제) 모두 동시증여 안분(Phase 2) → 별도 차단 없음.
    if (form.simultaneousGifts !== undefined) {
      for (let i = 0; i < form.simultaneousGifts.length; i++) {
        if (parseAmount(form.simultaneousGifts[i].taxableValue) <= 0) {
          return `동시증여 ${i + 1}: 증여세 과세가액을 입력하세요. (자동 분할 없음 — §46①2호)`;
        }
      }
    }

    // D-2: 동시증여 다중 건 검증 (⑧ 지점) — 3-state: undefined skip, [] skip, [...] 전수 검증
    if (form.simultaneousGiftForms && form.simultaneousGiftForms.length > 0) {
      for (let i = 0; i < form.simultaneousGiftForms.length; i++) {
        // 증여일은 첫 번째 건의 것(④와 동일) — 추가 건에 남은 날짜로 검사하지 않는다
        const sub = { ...form.simultaneousGiftForms[i], giftDate: form.giftDate };
        // 증여자 관계 필수
        if (!sub.donor) {
          return `동시증여 건 ${i + 1}: 증여자 관계를 선택하세요.`;
        }
        // 동일 그룹 — 건 0 + 앞선 모든 추가 건과 비교. 관계만으로 사람을 구별할 수 없으면 «다른 사람» 답을 받는다
        const subSameGroup = earlierSameGroupGifts(sub.donor, form.donor, form.simultaneousGiftForms.slice(0, i));
        if (subSameGroup.length > 0) {
          const askable = canBeDifferentPerson(sub.donor);
          if (askable && sub.isDifferentDonorFromEarlier === undefined) {
            const others = subSameGroup.map((g) => g.label).join("·");
            return `동시증여 건 ${i + 1}(${DONOR_LABELS[sub.donor]}): ${others}과 다른 사람인지 선택하세요 (상증법 §47② 동일인 합산).`;
          }
          if (!askable || sub.isDifferentDonorFromEarlier === false) {
            const first = subSameGroup[0];
            return `동시증여 건 ${i + 1}(${DONOR_LABELS[sub.donor]})이 ${first.label}(${DONOR_LABELS[first.donor]})과 같은 동일인 그룹(상증법 §47②)입니다. 동일인의 증여는 한 건으로 합산해 입력하세요.`;
          }
        }
        // 증여재산 필수 (자동 안분 fallback 금지 정책 — ⑧)
        if (sub.giftItems.length + sub.stockItems.length === 0) {
          return `동시증여 건 ${i + 1}(${DONOR_LABELS[sub.donor]}): 증여재산을 1개 이상 입력하세요.`;
        }
        // 추가 건도 ⑩(giftSubFormSchema = giftTaxInputSchema)이 재산 종류·총자산을 같은 술어로 막는다 — UI 통과 ↔ API 400 방지
        const subStockGateErr = stockValuationGateError(sub);
        if (subStockGateErr) return `동시증여 건 ${i + 1}: ${subStockGateErr}`;
        // 추가 건의 사전증여 — 주 건(2·4단계)과 같은 검사. ⑫는 추가 건에도 같은 필수 칸을 요구한다
        const subPriorRowError = priorGiftRowsError(sub);
        if (subPriorRowError) return `동시증여 건 ${i + 1}: ${subPriorRowError}`;
        const subPrefillIssue = firstPrefilledPriorRoundIssue(sub);
        if (subPrefillIssue) return `동시증여 건 ${i + 1}: ${subPrefillIssue}`;
        // 추가 건 서브폼도 같은 가산세·분납 입력(신고 상태·과소신고·분납 희망액)을 가진다 — 주 건과 같은 술어
        const subStreamErr = giftPenaltyStreamFormIssue(sub as FormState);
        if (subStreamErr) return `동시증여 건 ${i + 1}: ${subStreamErr}`;
        const subNomineeBlock = giftNomineeBlockMessage(sub, true);
        if (subNomineeBlock) return `동시증여 건 ${i + 1}: ${subNomineeBlock}`;
        const subEraErr = giftDeductionEraError(sub);
        if (subEraErr) return `동시증여 건 ${i + 1}: ${subEraErr}`;
        const subPriorUsedError = priorUsedDeductionError(sub);
        if (subPriorUsedError) return `동시증여 건 ${i + 1}: ${subPriorUsedError}`;
        const subUnassignedMessage = unassignedSpecialItemsMessage(sub);
        if (subUnassignedMessage) return `동시증여 건 ${i + 1}: ${subUnassignedMessage}`;
        const subIneligibleMessage = ineligibleSpecialCategoryMessage(sub);
        if (subIneligibleMessage) return `동시증여 건 ${i + 1}: ${subIneligibleMessage}`;
        // U-17: 가업자산상당액 — 법인 총자산 미입력
        if (familyBusinessTotalAssetsMissing(sub)) {
          return `동시증여 건 ${i + 1}: ${FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE}`;
        }
      }
    }

    /**
     * 대납(代納) gross-up 차단 조합 ⑧ — Zod ⑫ superRefine과 동일 메시지.
     *
     * 🔴 IG-102·IG-161: 종전 ⓐ는 구 간이 필드 `simultaneousGifts`(증여의제 prefill 전용)만
     * 봤고, **현행 UI 경로가 쓰는 `simultaneousGiftForms`**를 보지 않았다. 두 토글은
     * GiftCreditChecklist에서 서로를 가리지 않는 형제라 함께 켤 수 있으므로, ⑧을 통과한 뒤
     * 서버 Zod(`giftSimultaneousRequestSchema`)가 400으로 막았다 — 이 저장소가 명시적으로
     * 금지하는 「UI 통과 ↔ API 400 모순」이고, 이 블록 주석이 선언한 「Zod ⑫와 동일 메시지」
     * 규약과도 어긋났다. ⇒ ⓓ·ⓔ를 Zod와 같은 문구로 추가한다.
     */
    // ⓔ 추가 건 자신의 대납 (SimultaneousGiftCard가 중첩 렌더하는 체크리스트로 켤 수 있다)
    if (form.simultaneousGiftForms) {
      const subIdx = form.simultaneousGiftForms.findIndex((sub) => sub.donorPaysGiftTax === true);
      if (subIdx >= 0) {
        return "동시증여 추가 건에는 대납(代納)을 사용할 수 없습니다.";
      }
    }
    if (form.donorPaysGiftTax === true) {
      // ⓐ 동시증여(구 간이 배열) + 대납
      if (form.simultaneousGifts && form.simultaneousGifts.length > 0) {
        return "동시증여와 대납(代納)은 현재 함께 계산할 수 없습니다.";
      }
      // ⓓ 동시증여 다중 건(현행 경로) + 대납
      if (form.simultaneousGiftForms && form.simultaneousGiftForms.length > 0) {
        return "동시증여 다중 건 계산과 대납(代納)은 현재 함께 계산할 수 없습니다.";
      }
      // ⓑ 2-스트림 특례 + 대납
      if (form.specialTreatment === "startup" || form.specialTreatment === "family_business") {
        return "가업·창업 특례(2-스트림)와 대납(代納)은 현재 함께 계산할 수 없습니다.";
      }
      // ⓒ 세대생략(donorGroup=B) + 대납
      if (form.donor && getDonorGroup(form.donor) === "B") {
        return "세대생략 할증 대상 증여와 대납(代納)은 현재 함께 계산할 수 없습니다.";
      }
    }
  }
  return null;
}

/**
 * SV-B4 — 단계 표시줄(onStepClick)은 검사 없이 단계를 옮겨, 건너뛴 앞 단계의 ⑧이 실행되지 않는다
 * (증여 폼에는 상속 `validateInheritanceTaxInput` 같은 제출 전 전체 검증이 없다). 계산 직전에
 * `step` 앞 단계를 순서대로 다시 검사해 처음 걸린 단계와 「단계 이름 — 문구」를 돌려준다.
 */
export function earlierStepError(
  form: FormState,
  step: number,
): { step: number; message: string } | null {
  for (let i = 0; i < step; i++) {
    const err = validateStep(i, form);
    if (err) return { step: i, message: `「${STEPS[i]}」 단계 입력을 확인하세요 — ${err}` };
  }
  return null;
}

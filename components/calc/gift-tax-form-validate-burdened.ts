/**
 * gift-tax-form-validate-burdened.ts — 증여세 Step1 부담부증여 양도소득세 함께 계산 검증 (800줄 정책 분리)
 *
 * gift-tax-form-validate.ts `validateStep(1)`에서 부동산(C-4)·주식(C-S1~C-S7) 블록을 그대로 옮겼다(동작 변경 없음).
 * 정책: 자동 안분 fallback 금지 — 미입력=차단 · ⑫와 같은 술어·문구.
 */
import { RESIDENCE_DECLARATION_MESSAGE, isResidenceDeclarationSubject } from "@/lib/tax-engine/lthd-residence-declaration";
import { giftBgSelfBuiltHousingError } from "@/lib/calc/gift-burdened-self-built-housing";
import { giftBgSelfBuiltHousingScope } from "@/lib/calc/gift-burdened-self-built-housing";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { resolvePropertyType } from "@/lib/calc/gift-burdened-transfer-api";
import { requiresAggregatedHolding } from "@/lib/tax-engine/stock-transfer/aggregated-holding-scope";
import { toOptionalDate } from "@/lib/api/date-coerce";
import {
  burdenedTransferStdNonPositiveError,
  burdenedUnlistedEraError,
  missingBurdenedUnlistedValuationInputs,
} from "@/lib/calc/gift-burdened-stock-unlisted";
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
  giftBurdenedAddressText,
  giftBurdenedEffectiveIsRegulatedArea,
} from "@/lib/calc/gift-burdened-one-house";
import { giftBurdenedRentalExceptionError } from "@/lib/calc/gift-burdened-rental-exception";
import { giftBurdenedReceivedByGiftError } from "@/lib/calc/gift-burdened-received-by-gift";
import { giftDoneeHouseholdError } from "@/lib/calc/gift-burdened-donee-household";
import { giftBurdenedDateOrderError } from "@/lib/calc/gift-burdened-temp-two-house";

/** 부담부증여 양도소득세 함께 계산 — 토글 ON 자산의 필수 입력·모순 검사. 문제가 없으면 null */
export function burdenedGiftTransferError(form: FormState): string | null {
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
    // 날짜 순서 — 양도 route ⑫와 같은 규칙. ⑧이 막지 않으면 결과 화면에 서버 오류 원문이 뜬다.
    const dateOrderError = giftBurdenedDateOrderError(bgt, form.giftDate, resolvePropertyType(bgItem.category, bgt.isHousing) === "housing");
    if (dateOrderError) return `${itemLabel}: ${dateOrderError}`;
    // 증여받아 취득한 자산 — 이월과세(§97의2) 대상이면 이 화면에서 계산하지 않는다(⑤ 안내와 같은 술어)
    const receivedByGiftError = giftBurdenedReceivedByGiftError(bgt, form.giftDate);
    if (receivedByGiftError) return `${itemLabel}: ${receivedByGiftError}`;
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
    // PR-12 — 2028.1.1. 이후 증여하는 주택은 1세대 여부와 무관하게 거주기간을 밝혀야 한다(0 = 거주한 적 없음 · ⑫와 같은 술어).
    if (bgt.residencePeriodMonths === undefined && isResidenceDeclarationSubject({ transferDate: form.giftDate, propertyType })) {
      return `${itemLabel}: ${RESIDENCE_DECLARATION_MESSAGE}`;
    }
    // 세대 보유 주택 수는 정수다 — ⑫ `z.number().int()`와 같은 규칙. 옛 기록의 소수값(2.5)은 ⑧이 막는다(D-94 · ④에서 조용히 내리지 않는다).
    if (bgt.householdHousingCount !== undefined && !Number.isInteger(bgt.householdHousingCount)) {
      return `${itemLabel}: 세대 보유 주택 수는 정수로 입력하세요(현재 ${bgt.householdHousingCount}).`;
    }
    // SR1225-36 — 조합원입주권 · 분양권 수도 0 이상의 정수(⑫ `z.number().int().min(0)`)
    if (bgt.householdRightCount !== undefined && !(Number.isInteger(bgt.householdRightCount) && bgt.householdRightCount >= 0)) {
      return `${itemLabel}: 세대의 조합원입주권·분양권 수는 0 이상의 정수로 입력하세요(현재 ${bgt.householdRightCount}).`;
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
      // 받는 사람이 증여자와 같은 세대인가 — §155①·②·④⑤ 의제 판정(⑤·④와 같은 게이트)
      const doneeError = giftDoneeHouseholdError(bgt, form.donor);
      if (doneeError) return `${itemLabel}: ${doneeError}`;
      // §155① 입력을 건드렸는데 신규 주택 취득일이 비었다 — ④가 싣지 않으니(미완성 사실은 불성립) 침묵하지 않고 막는다(1h-G1-5).
      const tempTwoIncomplete = giftBurdenedTempTwoHouseIncompleteError(bgt);
      if (tempTwoIncomplete) return `${itemLabel}: ${tempTwoIncomplete}`;
      // 신규 주택 취득 경위(결정 #43-4) — 답했는데 앞뒤가 맞지 않으면 막는다. 미답은 막지 않는다(not_collected).
      const newHouseOriginError = giftBurdenedNewHouseOriginError(bgt);
      if (newHouseOriginError) return `${itemLabel}: ${newHouseOriginError}`;
      const gate = giftBurdenedTempTwoHouseRegulatedGate(
        bgt,
        form.giftDate,
        giftBurdenedRegionCode(bgItem),
        giftBurdenedEffectiveIsRegulatedArea(bgt, giftBurdenedRegionCode(bgItem), form.giftDate, giftBurdenedAddressText(bgItem)),
      );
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
        rentalLeaseStartDate: oneHouse.provisoRentalLeaseStartDate,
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
    // C-S6c: 비상장·2022.12.31. 이전 상장은 합산해 판정한다(ST-03) — 빈칸은 ④가 0으로 보내므로 막는다(0 은 입력값)
    if (requiresAggregatedHolding(sbgt.marketType, toOptionalDate(form.giftDate))) {
      if (sbgt.combinedShareRatioPercent === undefined) {
        return `${sbLabel}: 비상장·2022.12.31. 이전 상장 양도는 특수관계인을 합산해 판정합니다. 합산 지분율(본인 포함)을 입력하세요.`;
      }
      if (sbgt.combinedMarketCap === undefined) {
        return `${sbLabel}: 비상장·2022.12.31. 이전 상장 양도는 특수관계인을 합산해 판정합니다. 합산 시가총액(본인 포함)을 입력하세요.`;
      }
    }
    // C-S7: 대주주 판정 기준일 — §157①은 「양도일이 속하는 사업연도의 직전 사업연도 종료일」이다.
    // 미입력이면 ④가 증여일에서 파생하므로 증여일이 있어야 판정이 성립한다.
    if (!sbgt.majorJudgmentDate && !form.giftDate) {
      return `${sbLabel}: 대주주 판정 기준일(직전 사업연도 종료일)을 입력하거나 증여일을 먼저 입력하세요. (소령 §157①)`;
    }
  }
  // ─── end 주식 부담부증여 양도소득세 ───
  return null;
}

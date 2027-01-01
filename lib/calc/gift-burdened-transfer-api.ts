/**
 * gift-burdened-transfer-api.ts — 증여세 부담부증여 자산 → 양도세 API 변환 (④ 지점)
 *
 * 설계:
 *   부동산: docs/02-design/features/gift-burdened-transfer-tax.design.md §4, §6
 *   주식:   docs/02-design/features/gift-stock-burdened-transfer-tax.ui.design.md §6
 *
 * 역할:
 *   - 증여세 폼 EstateItem.burdenedGiftTransferTax (토글 ON 자산) → /api/calc/transfer POST body 구성
 *   - 주식 부담부증여(/api/calc/stock-transfer)는 `gift-burdened-stock-transfer-api.ts`(아래 re-export)
 *   - POST 호출 → TransferTaxResult / StockTransferResult 반환
 *
 * 제약:
 *   - 신규 세금 계산 로직 0 — 기존 엔진을 /api/calc/transfer, /api/calc/stock-transfer 경유로만 재사용
 *   - gift 엔진 → transfer/stock-transfer 엔진 직접 import 금지 (2-레이어: 클라이언트 API 경유)
 *
 * 14개 동기화 지점: ④ (body 구성), ⑬ (body spread — TypeScript 미감지)
 *
 * category → propertyType 매핑 (§3):
 *   real_estate_land                    → land
 *   real_estate_building  (isHousing)   → housing
 *   real_estate_building  (!isHousing)  → building
 *   real_estate_apartment               → housing  (항상 주택)
 */

import { buildGiftBgSelfBuiltHousing } from "./gift-burdened-self-built-housing";
import { giftBgSelfBuiltHousingScope } from "./gift-burdened-self-built-housing";
import { isBgPresumedMethod } from "@/lib/calc/burdened-gift-presumed-acquisition";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import { giftEngineItems } from "@/lib/calc/gift-api";
import { priorGiftsNotUsed } from "@/lib/calc/gift-prior-not-used";
import { priorRowsForCurrentRound } from "@/lib/tax-engine/gift-prior-round-rules";
import { isReducedFarmlandRow } from "@/lib/tax-engine/gift-prior-round-rules";
import { farmlandRoundFacts } from "@/lib/tax-engine/gift-prior-round-rules";
import { giftBurdenedValuationBasis } from "@/lib/calc/gift-burdened-valuation-basis";
import { buildGiftBgPreDeemedPayload } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgEffectiveStdAtAcquisition } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPreDeemedUsesThreeWay } from "@/lib/calc/gift-burdened-pre-deemed";
import { eraFormWithOriginDates, toTemporaryTwoHouseEraFacts } from "@/lib/calc/temporary-two-house-era-facts";
import { declaredNewHouseOriginOf } from "@/lib/calc/declared-new-house-origin";
import { buildTempTwoHouseDeadlineExceptionFacts } from "@/lib/calc/transfer-tax-api-body-blocks";
import {
  giftBurdenedDeadlineExceptionFields,
  giftBurdenedEffectiveNewAcquisitionDate,
  giftBurdenedPreviousAcquisitionDate,
  giftBurdenedTempTwoHouseDeadlineInScope,
  giftBurdenedTempTwoHouseInScope,
} from "@/lib/calc/gift-burdened-temp-two-house";
import { buildExemptionProvisoPayload } from "@/lib/calc/exemption-proviso-payload";
import { buildFinalHouseRestartPayload } from "@/lib/calc/final-house-restart";
import { buildGiftBurdenedRentalExceptionPayload } from "@/lib/calc/gift-burdened-rental-exception";
import {
  buildGiftBurdenedInheritancePayload,
  buildGiftBurdenedMergePayload,
  buildGiftBurdenedWinWinPayload,
  giftBurdenedEffectiveIsRegulatedArea,
  giftBurdenedAsksFiledFrom2027,
  giftBurdenedSurchargeReliefInScope,
  giftBurdenedFinalHouseRestartInScope,
  giftBurdenedOneHouseSlice,
  giftBurdenedProvisoMode,
  giftBurdenedRegionCode,
  giftBurdenedAddressText,
  giftBurdenedEffectiveWasRegulatedAtAcquisition,
} from "@/lib/calc/gift-burdened-one-house";
import { giftDoneeSameHouseholdPayload } from "@/lib/calc/gift-burdened-donee-household";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isAggregationDonor } from "@/lib/tax-engine/gift-prior-aggregation";
import { parseAmount } from "@/lib/calc/number-parse";

// ─────────────────────────────────────────────────────────────────────────────
// § 1. category → propertyType 매핑 헬퍼
// ─────────────────────────────────────────────────────────────────────────────

export type GiftTransferPropertyType = "land" | "housing" | "building";

/**
 * 증여세 category + isHousing → 양도세 propertyType 변환 (설계 §3).
 * Export: validate(gift-tax-form-shared.tsx)에서 동일 로직 재사용 — dual-truth 방지.
 */
export function resolvePropertyType(
  category: EstateItem["category"],
  isHousing: boolean | undefined,
): GiftTransferPropertyType {
  if (category === "real_estate_land") return "land";
  if (category === "real_estate_apartment") return "housing";
  // real_estate_building: 주택 여부로 분기
  return isHousing ? "housing" : "building";
}

// ─────────────────────────────────────────────────────────────────────────────
// § 2. body 구성 (순수 함수 — fetch 없음, 테스트 가능)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * buildGiftBurdenedTransferBody — 순수 변환 함수.
 *
 * 입력:
 *   item  EstateItem with burdenedGiftTransferTax defined (토글 ON 자산)
 *   form  FormState (giftDate, donorRelation, priorGifts, isMinorDonee 등)
 *
 * 출력: /api/calc/transfer POST body (⑬ 지점 — Zod schema 호환 필수)
 *
 * 보유분 (A): 증여세가 이미 보유하는 데이터 → 변환 전달
 * 신규 (B):   burdenedGiftTransferTax 필드에서 추가 입력값 전달
 * 기본값 (C): 엔진 default 사용 / MVP 고정값
 */
export function buildGiftBurdenedTransferBody(
  item: EstateItem,
  form: FormState,
): Record<string, unknown> {
  const bgt = item.burdenedGiftTransferTax;
  if (!bgt) {
    throw new Error("burdenedGiftTransferTax가 undefined — 토글 OFF 자산은 호출 금지");
  }

  const propertyType = resolvePropertyType(item.category, bgt.isHousing);
  const isHousingType = propertyType === "housing";
  const isLandType = propertyType === "land";

  // ─── A. 증여세가 이미 보유 → 변환 전달 ───

  // 채무인수액 → 양도가액 (소득세법 §88: 부담부증여 양도가액 = 수증자 채무인수액)
  // assumedDebtForGift: §47① 수증자 실제 인수 채무액 → body.transferPrice(placeholder)
  // leaseDeposit·mortgageAmount: 증여세 폼에서는 §66 평가 하한(담보·임대) 목적으로 입력받지만,
  //   아래 burdenedGiftInfo에서 lendingDepositTotal·mortgageDebtAmount 슬롯으로 실려 엔진 §159의
  //   **양도가액 B**가 된다 — 「양도가액과 무관」이라던 종전 주석은 오기다(F26 실측).
  //   두 축의 일치는 ⑧ C-4b가 강제한다(`components/calc/gift-tax-form-validate.ts`).
  const assumedDebtForGift = item.assumedDebtForGift ?? 0;
  const burdenedGiftTransferPrice = assumedDebtForGift; // §159 양도가액 B = 채무인수총액
  const leaseDeposit = item.leaseDeposit ?? 0;
  const mortgageAmount = item.mortgageAmount ?? 0;

  // ─── K-4/K-5 평가방식 게이트 (§159①1호) ───
  // 증여세 평가에서 파생한다(1h-G1-2 · 결정 #23) — 저장된 bgt.valuationMode·marketValueAtTransfer(옛 독립 입력)는 읽지 않는다.
  //   시가·감정가·매매사례가로 평가 → "sangjeungbeop_market"(시가 평가 → K-4 실지 또는 K-5 환산), 보충적 평가 → 기준시가 안분(K-1~K-3).
  const valuation = giftBurdenedValuationBasis(item);
  const valuationMode = valuation.mode;
  const isMarketMode = valuationMode === "sangjeungbeop_market";
  // 시가 평가인데 담보평가(§66)가 이겨 취득가액도 기준시가로 산정(엔진이 강제) — 산정방식 선택은 의미가 없다(확인 필요 고지는 엔진).
  const acquisitionForcedToStandard = isMarketMode && valuation.collateralForcesStandardAcquisition;
  // 의제취득일 전 상속 · 시가 평가(담보 패) — 엔진이 ①②③ 3자 max로 정한다(Q-24 · ⑤가 산정방식 라디오를 숨긴다). 남은 산정방식·금액은 싣지 않는다.
  const preDeemedThreeWay = giftBgPreDeemedUsesThreeWay(item);
  const acquisitionMethod = acquisitionForcedToStandard
    ? ("converted" as const)
    : preDeemedThreeWay
      ? undefined
      : bgt.acquisitionMethod;
  // K-6/K-7 — 매매사례가액·감정가액(§176의2③1·2호). 담보평가가 이겨 기준시가로 강제되면 이미 "converted"라 여기 오지 않는다.
  const isPresumedMethod = isBgPresumedMethod(acquisitionMethod);

  // 기준시가 배정: land → landStd, building/housing → buildingStd (§3)
  // 상업용 건물 경로 B(§61①2호+1호): standardPrice(건물분)에 부수토지 개별공시지가를 합산한
  // 통합 양도시 기준시가를 §159 안분 분자로 사용(엔진은 상업용 건물을 buildingStd에 통째로 넣어 sum).
  const stdAtTransfer =
    (item.standardPrice ?? 0) +
    (item.category === "real_estate_building"
      ? (item.appurtenantLandStandardPrice ?? 0)
      : 0);
  // 의제취득일 전 상속 토지는 등급 환산값이 서면 그 값(⑤ 표시·⑧과 같은 leaf) — 범위 밖이면 칸 값 그대로
  const stdAtAcquisition = giftBgEffectiveStdAtAcquisition(item, form.giftDate);

  // 표준 모드(K-1~K-3): 기준시가 안분용 분자/분모
  const landStdAtTransfer = isLandType ? stdAtTransfer : 0;
  const buildingStdAtTransfer = isLandType ? 0 : stdAtTransfer;
  const landStdAtAcquisition = isLandType ? stdAtAcquisition : 0;
  const buildingStdAtAcquisition = isLandType ? 0 : stdAtAcquisition;

  // 시가 모드(K-4/K-5): 분모 C의 시가항 = 증여세 평가의 시가(감정가·매매사례가) — 사용자가 따로 입력하지 않는다
  const marketValueAtTransfer = isMarketMode ? (valuation.marketValue ?? 0) : undefined;

  // 월세 → 연간 임대료 환산 (C1 핵심: 누락 시 임대평가 1/12 오류)
  const annualRentTotal = (item.monthlyRent ?? 0) * 12;

  // mortgageSetAmount: MVP에서 설정액 = 인수액 동일 가정.
  // 저당권 설정액(대출한도)과 실제 채권액(인수액)이 다른 경우는 Phase 2 별도 입력 필드 예정.
  //
  // 🔴 2026-08 정정 (코드리뷰 F26): 종전 주석은 「MVP는 sangjeungbeop_standard 단일 모드」·
  //    「일부인수는 validate에서 차단」이라고 적었는데 **둘 다 사실이 아니었다** —
  //    valuationMode는 K-4/K-5(sangjeungbeop_market)까지 분기하고(:97-98),
  //    ⑧(`components/calc/gift-tax-form-validate.ts`)은 그때 `assumedDebtForGift > 0`만 보았다.
  //    그 결과 §47① 인수채무액과 아래 두 칸(leaseDeposit·mortgageAmount)이 어긋나도 통과했고,
  //    엔진 §159의 양도가액 B는 **두 칸의 합**이라 세액이 조용히 0원이 되거나 과대해졌다.
  //    ⇒ ⑧에 C-4b 불일치 차단을 신설했다(`review-2026-08-f26.test.ts`). 아래 두 칸은 여전히
  //    §66 평가(담보·임대 하한)와 §159 양도가액을 **겸용**하므로, 그 겸용을 푸는 축 신설은
  //    별도 PR 범위다(설계상 「일부 인수」 비범위).
  const mortgageSetAmount = mortgageAmount;

  // 증여세 side에서 오는 부담부증여 정보
  // 수증자→증여자 관계 (burdened-gift-apportionment.ts:360가 역매핑).
  // 채택안 A: store form.donorRelation 직접 read 대신 resolveIsMinorDonee 기반 derive(자동판정 미성년 반영).
  // ⑧이 미선택("")을 차단하므로 ④ 도달 시 항상 선택돼 있다 — 되메움 금지(리뷰 #1).
  const donorRelation = deriveDonorRelation(form.donor as GiftDonorRelation, resolveIsMinorDonee(form));
  const isGenerationSkip = form.donor === "grandparent";
  const isMinorDonee = resolveIsMinorDonee(form);

  // 사전증여 10년 합산 내역 (PriorGift.giftAmount: number)
  // 엔진(`burdened-gift-gift-tax.ts`)은 이 목록을 전부 이번 증여자 것으로 본다(입력 모델에 증여자 칸이 없는 단일 증여자 설계).
  // 증여 마법사 사전증여 행에는 증여자가 따로 있으므로 §47② 합산 대상(같은 증여자)만 싣는다 —
  // 주 건 계산(`calcGiftTax` · `isAggregationDonor`)과 같은 술어. 합산되지 않는 회차의 §53 공제는 아래 priorUsedDeduction이 받는다.
  // ⑤ 과세표준·⑦ 산출세액은 §58 기납부세액공제의 한도·대상이다 — 빠지면 공제가 0이 된다(⑧이 동일인 회차에 필수로 요구).
  // §58 R-6 drop-out 차단(`giftDropoutPriorDeductionIssue` 등)은 양도 route ⑫도 같은 함수로 본다(`bgR6PriorGiftIssue` — 2026-12-22).
  // 증여세 ⑧(2·3단계)·증여 API ⑫가 같은 행을 먼저 막고, GiftTaxForm handleCalculate는 증여 API가 실패하면 이 호출 전에 끝난다.
  // 전액 채무 인수(양도)이거나 나머지가 모두 비과세라 증여세 계산이 앞 증여를 쓰지 않으면 싣지 않는다 — 양도 route ⑫가 같은 행으로 막지 않게
  const engineItems = giftEngineItems({ giftItems: form.giftItems ?? [], stockItems: form.stockItems ?? [], giftDate: form.giftDate });
  const priorsUnused = priorGiftsNotUsed(engineItems, form.giftDate, form.donorPaysGiftTax, form.exemptionItems);
  // 증여 ④·⑧·⑫와 같은 행 — 이번 증여에 §71 감면 농지가 있으면 앞 농지의 과세부분 ㉯를 뗀다(양도 ⑫만 막지 않게)
  const currentPriorRows = priorRowsForCurrentRound(form.priorGifts, form.giftItems, form.giftDate);
  // 아래 목록에는 조부모 등 합산되지 않는 증여 행이 없다 — 감면 농지 회차가 쓸 수 있던 공제(§53)는 전체 행에서 구해 값으로 싣는다
  const roundOtherUsedDeductionOf = (p: PriorGift) =>
    isReducedFarmlandRow(p)
      ? farmlandRoundFacts(currentPriorRows, p.giftDate, form.giftDate, form.donor as GiftDonorRelation).used
      : p.farmlandReductionApplied === true
        ? p.roundOtherUsedDeduction
        : undefined;
  const priorGiftsWithin10Years = !priorsUnused && form.priorGifts.some((p) => p.giftDate)
    ? currentPriorRows
        // 조특법 §30의5·§30의6 특례 행은 §47② 일반 합산에 들지 않는다(엔진 `aggregatePriorGiftsForGift` — 특례 스트림 별도 합산).
        //   일반 행으로 실으면 양도 쪽 합산·R-6 판정이 증여 쪽과 갈린다(양도 ⑫만 막고 증여 화면엔 풀 칸이 없음 — 2026-12-22 리뷰)
        .filter((p) => p.giftDate && p.specialTreatmentType === undefined && isAggregationDonor(p, form.donor as GiftDonorRelation))
        .map((p) => ({
          giftDate: p.giftDate,
          giftAmount: p.giftAmount ?? 0,
          giftTaxPaid: p.giftTaxPaid ?? 0,
          computedTax: p.computedTax || undefined,
          giftTaxBase: p.giftTaxBase || undefined,
          // 부표 3 ⑨ — 증여 화면 행의 그 회차 혼인·출산 공제액. 0은 「공제 없음」 응답이라 보존하고 미입력만 생략한다
          ...(p.roundMarriageBirthDeduction !== undefined ? { roundMarriageBirthDeduction: p.roundMarriageBirthDeduction } : {}),
          // 증여자 사망일 — 이번 증여일 전 사망이면 엔진이 주 건과 같이 §47② 합산에서 빼고 §58을 안분한다(재산-58·서일46014-11750)
          ...(p.donorDeceasedDate ? {donorDeceasedDate: p.donorDeceasedDate } : {}),
          // 부과제척기간 만료 회차 — 주 건(`calcGiftTax`)과 같은 §58① 단서. ⑧이 막는 조합(`giftPriorTimeBarredIssue`)은 증여 API ⑫가 먼저 막는다
          ...(p.giftTaxTimeBarred === true ? { giftTaxTimeBarred: true } : {}),
          // 그 회차 납부세액공제 — 겹쳐 쌓이지 않는 합산이면 주 건과 같이 ⑭ = Σ(⑦ − 이 값)(재산세과-602). 0은 「공제 없음」이라 보존
          ...(p.roundPriorTaxCredit !== undefined ? { roundPriorTaxCredit: p.roundPriorTaxCredit } : {}),
          // 그 회차 증여세 과세가액 — 양도 route ⑫ R-6 게이트(`bgR6PriorGiftIssue`)가 증여 ⑫와 같은 판정을 하려면 같이 실어야 한다
          ...(p.roundGiftTaxableValue !== undefined ? { roundGiftTaxableValue: p.roundGiftTaxableValue } : {}),
          // 조특법 §71 감면 농지 회차 — 주 건처럼 합산 가액 = 과세부분 ㉯(§71⑥)·R-6 농지 판정. 빠지면 양도 쪽만 총액으로 합산한다
          ...(p.farmlandReductionApplied === true ? { farmlandReductionApplied: true } : {}),
          ...(p.farmlandTaxablePortion !== undefined ? { farmlandTaxablePortion: p.farmlandTaxablePortion } : {}),
          ...(roundOtherUsedDeductionOf(p) !== undefined ? { roundOtherUsedDeduction: roundOtherUsedDeductionOf(p) } : {}),
          // §57 — 그 회차 세대생략 할증세액(상증령 §46의3② 종전 납부 할증과세액). 증여세 마법사 ⑧이 세대생략 회차에 요구한다
          ...(p.additionalGenerationSkipSurcharge !== undefined
            ? { additionalGenerationSkipSurcharge: p.additionalGenerationSkipSurcharge }
            : {}),
        }))
    : undefined;

  // ─── C. 기본값 ───
  const isUnregistered = bgt.isUnregistered ?? false;

  // ─── burdenedGiftInfo — 평가방식별 분기 ───
  // 공통 필드 (K-1~K-3 및 K-4/K-5 모두)
  const burdenedGiftInfoBase = {
    valuationMode,
    lendingDepositTotal: leaseDeposit,
    mortgageDebtAmount: mortgageAmount,
    annualRentTotal,
    mortgageSetAmount,
    // 증여재산 평가용 건물 기준시가 (§61 층별가감 — building·apt는 동일값, H2)
    giftBuildingStdPriceAtTransfer: isLandType ? undefined : buildingStdAtTransfer,
    // 증여세 측 정보 (Phase 3 통합 — apportionment.ts:309 역매핑 처리)
    donorRelation,
    isMinorDonee: isMinorDonee || undefined,
    isGenerationSkip: isGenerationSkip || undefined,
    priorGiftsWithin10Years,
    // §53 후단 — 합산되지 않는 증여(다른 증여자·1천만원 미만·사망 증여자)에서 이미 받은 공제. 주 건과 같은 칸(⑧ priorUsedDeductionError)
    priorUsedDeduction: parseAmount(form.priorUsedDeduction) || undefined,
    // 이 화면에는 세대 보유 주택 목록 입력 칸이 없다 — 엔진이 §155④⑤ 합가 전 구성 「모름」을 불성립으로 보지 않는 예외(Q-10)의
    // 유일한 근거 표식이다(1h-G1-12 · 결정 #27). 양도 형태(transferType)로 화면을 짐작하지 않는다. 계산기 ④는 싣지 않는다.
    houseRosterInputUnavailable: true,
    // 받는 사람이 증여자와 같은 세대인가 — §155①·②·④⑤ 의제 판정(주택만). 배우자는 위 `donorRelation`으로 엔진이 정한다.
    ...(isHousingType ? giftDoneeSameHouseholdPayload(bgt, form.donor) : {}),
  };

  // 시가 모드(K-4/K-5) 추가 필드
  const burdenedGiftInfoMarket = isMarketMode
    ? {
        marketValueAtTransfer,
        acquisitionMethod,
        // K-4: 실지취득가액 (건물+토지 통합, 증여 category에 general_building 없음)
        actualAcquisitionTotal: acquisitionMethod === "actual" && !acquisitionForcedToStandard
          ? (bgt.actualAcquisitionTotal ?? 0)
          : undefined,
        // K-6/K-7: 매매사례가액·감정가액 — 토지는 토지 칸으로, 그 밖은 총액으로(엔진이 건물 몫을 취득시 기준시가 비율로 나눈다).
        ...(isPresumedMethod
          ? isLandType
            ? { presumedLandAcquisitionPrice: bgt.presumedAcquisitionTotal ?? 0, presumedBuildingAcquisitionPrice: 0 }
            : { presumedAcquisitionTotal: bgt.presumedAcquisitionTotal ?? 0 }
          : {}),
        // K-7 × 증축 — 증축한 부분의 감정가액(§114조의2① 가산세 base). 신축·증축 입력이 살아 있는 감정가액 증축 건물일 때만 싣는다
        // (아래 body의 isSelfBuilt 전송 조건과 같은 게이트 — 신축이거나 매매사례가액이면 stale 값이 새지 않게).
        ...(acquisitionMethod === "appraisal" &&
        !acquisitionForcedToStandard &&
        bgt.isSelfBuilt === true &&
        !isLandType &&
        bgt.buildingType === "extension" &&
        (bgt.presumedExtensionAppraisal ?? 0) > 0
          ? { presumedExtensionAppraisalValue: bgt.presumedExtensionAppraisal }
          : {}),
        // K-5: 환산 분자/분모용 기준시가 — 양도시 기준시가는 토지·건물 모두 «총액»(item.standardPrice)이다.
        //   종전 토지는 별도 칸의 ㎡당 공시지가(bgt.landStdPriceAtTransfer)를 총액처럼 실어 취득가액이 단가×수만큼 부풀고(실측: 정답
        //   66,666,666이 200억 → 세액 0) 막히지 않았다(1h-G1-2). 이제 증여재산 평가의 «보충적 평가(개별공시지가 총액)»와 같은 한 칸이다.
        //   비적용 측은 0으로 전달(undefined 금지) — Zod number 필수 + 엔진 totalStd 안분 분모 안전.
        //   비-토지 K-4 실지: 취득시 기준시가 미입력이어도 landStd=0/buildingStd=0이 전액 건물분으로 귀속(inert).
        landStdPriceAtTransfer: isLandType ? stdAtTransfer : 0,
        buildingStdPriceAtTransfer: isLandType ? 0 : buildingStdAtTransfer,
        landStdPriceAtAcquisition: isLandType ? stdAtAcquisition : 0,
        buildingStdPriceAtAcquisition: isLandType ? 0 : buildingStdAtAcquisition,
      }
    : {
        // 기준시가 모드(K-1~K-3): 안분용 기준시가 4종
        landStdPriceAtTransfer: landStdAtTransfer,
        buildingStdPriceAtTransfer: buildingStdAtTransfer,
        landStdPriceAtAcquisition: landStdAtAcquisition,
        buildingStdPriceAtAcquisition: buildingStdAtAcquisition,
      };

  // ─── body 구성 (⑬ — Zod transfer schema 호환) ───
  const body: Record<string, unknown> = {
    // propertyType / transferType
    propertyType,
    transferType: "burdened_gift" as const,

    // 양도일 = 증여일 (§4-A, H3)
    transferDate: form.giftDate,

    // 양도가액 placeholder (엔진 STEP 0.48 override) — Zod schema: transferPrice >0 요구
    transferPrice: burdenedGiftTransferPrice > 0 ? burdenedGiftTransferPrice : 1,

    // 취득일 (§4-B) — Date 타입 → string ISO 변환 (JSON 직렬화 대비)
    acquisitionDate: bgt.acquisitionDate instanceof Date
      ? bgt.acquisitionDate.toISOString().slice(0, 10)
      : (bgt.acquisitionDate as unknown as string),

    // 취득가액 = 0 (엔진이 기준시가 안분 또는 K-4 실지/K-5 환산으로 계산)
    acquisitionPrice: 0,

    // 취득방법: 기준시가 모드에서는 엔진 STEP 0.48이 override; K-4/K-5는 acquisitionMethod로 제어
    useEstimatedAcquisition: false,
    acquisitionMethod: "actual" as const,

    // 부담부증여 채무 정보 (⑬ — BurdenedGiftInfoPayload)
    burdenedGiftInfo: { ...burdenedGiftInfoBase, ...burdenedGiftInfoMarket },

    // 실비 (K-4 실지 모드 시 유효) — Zod strip 방지를 위해 body 최상위에 배치 (⑫⑬ 설계 §4)
    // K-5 환산 모드에서는 엔진이 §176의2②2호 + §163⑥(3% 개산공제) 적용 → 이 값 무시
    // K-6/K-7은 개산공제만 쓰므로(§97②2호 단서 실비 택일은 환산 전용) 전환 전 방식의 stale 실비를 싣지 않는다.
    capitalExpenditure: isPresumedMethod ? 0 : (bgt.capitalExpenditure ?? 0),
    transferExpense: isPresumedMethod ? 0 : (bgt.transferExpense ?? 0),

    // 필요경비: 0 (부담부증여는 §159 엔진이 안분 후 자동 계산; 실비는 별도 최상위)
    expenses: 0,

    // 기본값 (§4-C)
    isUnregistered,
    reductions: [] as unknown[],
    annualBasicDeductionUsed: 0,
    priorReductionUsage: [] as unknown[],
    specialHouseExclusions: [] as unknown[],
    isNonBusinessLand: isLandType ? (bgt.isNonBusinessLand ?? false) : false,
    isDesignatedArea: isLandType ? bgt.isDesignatedArea : undefined,

    // §114조의2 신축·증축 가산세 (K-5 환산·K-7 감정가액 + 건물 전용) — body 최상위 (Zod propertyBaseShape 수용)
    // land 제외(건물 행위). 엔진 step이 converted+isSelfBuilt(estimatedBase)·appraisal+isSelfBuilt(penaltyAxis)에서 penalty base 결선.
    // 매매사례가액은 조문(「감정가액 또는 환산취득가액」)에 없어 싣지 않는다.
    ...(isMarketMode &&
    (acquisitionMethod === "converted" || acquisitionMethod === "appraisal") &&
    !acquisitionForcedToStandard &&
    bgt.isSelfBuilt === true &&
    !isLandType
      ? {
          isSelfBuilt: true,
          buildingType: bgt.buildingType ?? "new",
          constructionDate:
            bgt.constructionDate instanceof Date
              ? bgt.constructionDate.toISOString().slice(0, 10)
              : (bgt.constructionDate as unknown as string | undefined),
          extensionFloorArea: bgt.extensionFloorArea,
          // Phase 2 증축 신규: extension 시 증축부분 취득기준시가 명시 전송 (최상위 경로 통일)
          ...(bgt.buildingType === "extension" && bgt.extensionStdPriceAtAcquisition != null
            ? { extensionStdPriceAtAcquisition: bgt.extensionStdPriceAtAcquisition }
            : {}),
          // 일체 주택 신축 — 가산세 base 건물분 안분 입력(V-7 · ⑤·⑧과 같은 leaf `giftBgSelfBuiltHousingScope`)
          ...(() => {
            const sb = buildGiftBgSelfBuiltHousing(
              bgt,
              giftBgSelfBuiltHousingScope(bgt, propertyType, acquisitionMethod === "converted" || acquisitionMethod === "appraisal" ? acquisitionMethod : null, form.giftDate),
            );
            return sb ? { selfBuiltHousing: sb } : {};
          })(),
        }
      : {}),
  };

  // ─── B. 주택 판정 필드 (Zod propertyBaseShape 필수 — 전 유형 무조건 전송) ───
  // propertyBaseShape(transfer-tax-schema.ts:123~135)는 단건 공유 base라 building·land
  // 포함 모든 propertyType에 required. 비주택은 엔진이 propertyType==="housing"에서만
  // 이 값들을 사용하므로 안전 기본값(false/1/0)이 무해. 일반 양도세 변환
  // (transfer-tax-api.ts:417-427)과 동일하게 isHousingType 무관하게 전송해야 Zod 통과.
  body.isOneHousehold = bgt.isOneHousehold ?? false;
  body.householdHousingCount = bgt.householdHousingCount ?? 1;
  // SR1225-36 — 세대의 조합원입주권 · 분양권 수(주택만 · 1 이상일 때). 빈칸 = 없음.
  if (isHousingType && (bgt.householdRightCount ?? 0) >= 1) body.undatedRightCount = bgt.householdRightCount;
  body.isRegulatedArea = bgt.isRegulatedArea ?? false;
  body.wasRegulatedAtAcquisition = bgt.wasRegulatedAtAcquisition ?? false;
  body.residencePeriodMonths = bgt.residencePeriodMonths ?? 0;

  // 일시적 2주택 (H4) — 주택 전용. ⑤ 블록이 보이고(세대 주택 수 2) 두 취득일이 모두 있을 때만 싣는다(1h-G1-4·G1-5 ·
  // ⑤·⑧과 같은 leaf). 주택 수를 바꿔 칸이 사라졌거나 신규 취득일이 빈 채 객체만 남은 값은 싣지 않는다 — 숨은 값으로 중첩 비과세가
  // 서거나 ⑫ 400이 나던 갭.
  if (isHousingType && bgt.temporaryTwoHouse && giftBurdenedTempTwoHouseInScope(bgt)) {
    // 신규 주택 취득 경위(결정 #43-4) — 미답은 `not_collected`(종전과 같이 취득일 그대로 판정 + 확인 필요).
    const newHouseOrigin = declaredNewHouseOriginOf(bgt.temporaryTwoHouse);
    body.temporaryTwoHouse = {
      // 종전 주택 = 이번 증여(양도) 주택 — ⑤·⑧과 같은 leaf (1h-G1-3). 저장된 옛 자유 입력값은 쓰지 않는다.
      previousAcquisitionDate: giftBurdenedPreviousAcquisitionDate(bgt),
      // 기존주택의 연장인 경위는 선후를 기존주택 취득일로 본다 — ⑤·⑧과 같은 leaf(`giftBurdenedEffectiveNewAcquisitionDate`).
      newAcquisitionDate: giftBurdenedEffectiveNewAcquisitionDate(bgt),
      // §155①2호 — 신규 취득 당시 두 주택의 조정 여부·계약일·전입·임차인 단서 (OH-01 A2b · E-1).
      //   양도세 계산기 ④(`buildHouseholdSpecialPayload`)·⑤ 판정 카드와 같은 leaf로 편다.
      //   신규 주택 법정동코드는 신규 주택 소재지 칸에서 온다(E-1 잔여 B — 계산기는 명부 행). 없으면 선언으로 판정.
      ...toTemporaryTwoHouseEraFacts(
        // 권리 유래 신규 주택은 §155①1호 괄호의 「권리 취득」 시점을 그 권리 취득일로 본다 — 폼 계약일 칸은 쓰지 않는다(양도세 ④와 같은 leaf).
        eraFormWithOriginDates(bgt.temporaryTwoHouse, newHouseOrigin),
        bgt.temporaryTwoHouse.newHouseRegionCode || undefined,
        // 지정 지구 안인가(#2055 후속) — leaf가 코드와 함께만 싣는다
        bgt.temporaryTwoHouse.newHouseInDesignatedDistrict,
      ),
      // §155⑯·⑱ 처분기한 예외(E-1 한계 G3) — 계산기·판정 메뉴와 같은 leaf, ⑤와 같은 게이트.
      //   신규 주택 시·군 코드는 신규 주택 소재지(E-1 잔여 B)에서 파생한다.
      ...(giftBurdenedTempTwoHouseDeadlineInScope(bgt)
        ? buildTempTwoHouseDeadlineExceptionFacts(giftBurdenedDeadlineExceptionFields(bgt))
        : {}),
      // 신규 주택의 취득 경위(분양권·조합원입주권 유래) — 이 경로에는 보유 주택 목록이 없어 화면이 한 번만 묻는다(결정 #43-4).
      // 답하지 않았으면 현행대로 판정하고 엔진이 §155①만이 비과세 근거일 때 확인 필요를 알린다(코드 가드: `not_collected`).
      newHouseOrigin,
    };
  }

  // ─── 상속받은 자산 (E-1 잔여 D · E-1 한계 G1) — 계산기와 같은 키(`acquisitionCause`·`decedent*`). 원인이 상속일 때만.
  //   엔진에서 바뀌는 축: §104②1호 세율 보유기간(주택·토지·건물 모두) · 영 §154⑧3호 동일세대 통산(주택만 —
  //   `isHousingType` 게이트, `gift-burdened-one-house.ts`). ⑤·⑧과 같은 게이트.
  Object.assign(body, buildGiftBurdenedInheritancePayload(bgt, isHousingType));
  // 의제취득일(1985.1.1.) 전 상속 — 양도세 계산기 PR-7a·7b-1과 같은 엔진 입력(`inheritedAcquisition` pre-deemed · 토지 등급 `pre1990Land`)
  Object.assign(body, buildGiftBgPreDeemedPayload(item, form.giftDate));

  // ─── 1세대1주택 후속 입력 (E-1 후속) — 주택 전용, ⑤·⑧과 같은 게이트(`gift-burdened-one-house.ts`) ───
  if (isHousingType) {
    // 증여 주택 주소(PNU 앞 10자리) — 양도세 계산기 ④(`primary.regionCode`)와 같은 키. 있으면 엔진이
    //   취득시 조정(거주요건)·§155①2호 종전 주택 조정 여부를 선언 대신 코드로 판정한다.
    const regionCode = giftBurdenedRegionCode(item);
    if (regionCode) body.regionCode = regionCode;
    // 지정 지구 안인가(#2055 후속) — 코드에 붙은 선언이다(계산기 ④와 같은 규약: 코드가 있을 때만).
    if (regionCode && bgt.regionInDesignatedDistrict !== undefined) {
      body.regionInDesignatedDistrict = bgt.regionInDesignatedDistrict;
    }
    // 「양도시 조정대상지역」 — 안 만진 토글은 주소 판정(계산기 `useRegulatedAreaAutoTip`과 같은 규칙 · ⑤⑧과 같은 leaf).
    //   중과(§104⑦ 폴백)·단기세율이 이 값을 쓴다(E-1 잔여 A).
    //   주소를 직접 입력해 코드가 없으면 두 토글 모두 주소 문자열로 판정한다(계산기 `calcStoredRegulatedFlags`와 같다).
    const addressText = giftBurdenedAddressText(item);
    body.isRegulatedArea = giftBurdenedEffectiveIsRegulatedArea(bgt, regionCode, form.giftDate, addressText);
    if (addressText) body.wasRegulatedAtAcquisition = giftBurdenedEffectiveWasRegulatedAtAcquisition(bgt, undefined, addressText);
    if (giftBurdenedSurchargeReliefInScope(bgt, regionCode, form.giftDate, addressText)) {
      if (bgt.surchargeReliefHouse) body.surchargeReliefHouse = bgt.surchargeReliefHouse;
      if (bgt.filedFrom2027 && giftBurdenedAsksFiledFrom2027(form.giftDate)) body.filedFrom2027 = bgt.filedFrom2027;
    }
    const slice = giftBurdenedOneHouseSlice(bgt, form.giftDate);
    // §154① 단서(삭제 전 4호 포함) — 계산기와 같은 조립 leaf. 카드가 숨는 맥락의 stale 사유는 싣지 않는다.
    Object.assign(body, buildExemptionProvisoPayload(slice, giftBurdenedProvisoMode(bgt)));
    // §154⑤ 단서 재기산 — 범위 밖·미답이면 키 없음(엔진이 판정 보류를 고지한다)
    Object.assign(
      body,
      buildFinalHouseRestartPayload(slice, giftBurdenedFinalHouseRestartInScope(bgt, form.giftDate)),
    );
    // §155⑳ 거주주택 특례(㉓ 말소일 포함 — E-1 잔여 C) — 계산기와 같은 leaf(`toRentalHousingExceptionApi`), ⑤⑧과 같은 게이트.
    Object.assign(body, buildGiftBurdenedRentalExceptionPayload(item, bgt));
    // §155의3 상생임대주택 거주기간 면제(E-1 한계 G2) — 계산기와 같은 leaf(`buildWinWinRentalPayload` → `winWinRentalHouse`).
    //   엔진에서 §154① 거주요건 · §155⑳1호 · §159의4 표2 거주요건을 면제한다. ⑤⑧과 같은 게이트.
    Object.assign(body, buildGiftBurdenedWinWinPayload(bgt));
    // §155④⑤ 합가(E-1 한계 G4) — 계산기와 같은 leaf(`buildMergeFacts`), ⑤와 같은 게이트(세대 주택 수 2 이상).
    Object.assign(body, buildGiftBurdenedMergePayload(bgt));
  }

  return body;
}

// ─────────────────────────────────────────────────────────────────────────────
// § 3. API 호출 함수
// ─────────────────────────────────────────────────────────────────────────────

/**
 * callGiftBurdenedTransferAPI — 토글ON 자산 1건 → POST /api/calc/transfer → TransferTaxResult
 *
 * 오케스트레이션: GiftTaxForm.tsx 계산 액션 내 증여세 API 직렬 후 호출 (C3).
 * 결과: GiftTaxResultView.transferTaxResults prop으로 주입.
 */
export async function callGiftBurdenedTransferAPI(
  item: EstateItem,
  form: FormState,
): Promise<TransferTaxResult> {
  const body = buildGiftBurdenedTransferBody(item, form);

  const res = await fetch("/api/calc/transfer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`양도소득세 API 오류 ${res.status}: ${text}`);
  }

  // 라우트 응답 형태: { data: { mode: "single", result: TransferTaxResult } }
  // (정상 양도세 클라이언트 callTransferTaxAPI와 동일 — json.data.result 추출).
  // 과거 res.json()을 곧장 result로 캐스팅 → result.transferGain undefined로 결과 카드 크래시.
  const json = (await res.json()) as {
    data?: { mode: string; result: TransferTaxResult };
  };
  const result = json.data?.result;
  if (!result) {
    throw new Error("양도소득세 계산 결과를 받지 못했습니다.");
  }
  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// § 4·5. 주식 부담부증여 — `gift-burdened-stock-transfer-api.ts`로 분리(800줄 정책). 기존 import 경로 보존용 re-export.
// ─────────────────────────────────────────────────────────────────────────────
export {
  resolveBurdenedGiftJudgmentDate,
  buildGiftStockBurdenedTransferBody,
  callGiftStockBurdenedTransferAPI,
  callGiftStockBurdenedTransferAggregateAPI,
} from "./gift-burdened-stock-transfer-api";

/**
 * 일괄양도 companion 자산 한도 초과 split 헬퍼 (G-2, 세율 축: 영 §167의5)
 *
 * 신축주택 + 부수토지 일체과세 케이스에서
 * companion 토지가 부수토지 인정 한도를 초과하면
 * 한도 내 자산(부수토지) + 한도 초과 자산(나대지)으로 split한다.
 *
 * split 진입 조건:
 *   1. primary.acquisitionCause === "newConstruction"
 *   2. companion.assetKind === "land"
 *   3. companion.areaM2 > 0 (면적 확인 가능)
 *   4. excessArea > 0  (resolveCompanionLandRate 결과)
 *   ※ companion.manualHoldingPeriodOverride(토지 세율 수동 지정)는 진입 조건이 아니다 — 세율 축만 정한다.
 *
 * 금액 안분 원칙 (정수 보존):
 *   - 각 금액을 Math.floor(금액 × 비율)로 excess 몫 계산
 *   - appurtenant 몫 = 전체 - excess 몫 (나머지 귀속, 절사 오차 흡수)
 *
 * 법령 근거 (세율 축):
 *   「소득세법」 §104①2·3호 괄호 (주택에 딸린 토지를 주택에 포함 — "이하 이 항에서 같다")
 *   같은 법 시행령 §167의5 (단기보유 주택부수토지의 범위 — 정착면적 × 배율)
 *     도시지역 내: 수도권 주거·상업·공업 3배 / 수도권 녹지 5배 / 수도권 밖 5배, 그 밖의 지역 10배
 *     ⚠️ 2022.1.1. 전 양도분은 종전 규정(도시지역 일률 5배) — 2020.2.11. 대통령령 제30395호 부칙 §39
 *   기재부 재산세제과-1354(2022.10.27) / 조심 2024인3140(2024.9.3. 기각)
 *
 * ※ 영 §154⑦(§89①3호 위임)은 **비과세 축**이라 여기서는 근거가 아니다 — 배율 수치만 동일하다.
 */

import { toEngineAppurtenantExcessFacts } from "@/lib/api/appurtenant-excess-coerce";
import { toEngineCommercialBuildingValuation } from "@/lib/api/commercial-valuation-coerce";
import type { TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { toEngineRedevelopment } from "./engine-input";
import { withRedevCommonExpense } from "./engine-input";
import { withAllocatedCommonExpense } from "./engine-input";
import { toEngineParcels } from "./route-parcels";
import { withMixedUseCommonExpense } from "./engine-input";
import { buildGbCompanionItems } from "./general-building-part-cards";
import { buildMixedUseCompanionItems } from "./mixed-use-companion-items";
import { mapReductionsToEngine } from "./route-reductions-mapper";
import { resolveCompanionSplit, splitCompanionIntoTwo } from "./bundled-companion-split";
import type {
  CompanionApportioned,
  CompanionBuildContext,
  CompanionOwnedKeys,
  CompanionRawAsset,
  ShareHouseFacts,
} from "./bundled-companion-types";
import {
  calculateHoldingPeriod,
} from "@/lib/tax-engine/tax-utils";
import { toDate, toOptionalDate } from "@/lib/api/date-coerce";
import { toEngineLandSameHousehold } from "@/lib/api/transfer-tax-schema-land-household";
import { toEngineSelfRebuiltHouse } from "@/lib/api/transfer-tax-schema-self-rebuild";
import { toEngineCarryoverTaxation } from "@/lib/api/carryover-engine-input";
import { toEngineSec163_9Inputs } from "./route-inherited-acquisition";
import { buildNblEngineInput } from "@/lib/calc/non-business-land-request";
import { buildNblEngineInputGiftBasis } from "@/lib/calc/non-business-land-request";

// ─── 사례 28 자동 분기 양방향 확장 ───────────────────────────────
// 자산 순서와 무관하게(primary가 land여도) companion에서 housing을 검색하여
// land 자산에 housing 컨텍스트(부수토지 한도·보유기간)를 주입하기 위한 헬퍼.

interface CompanionForHousingCtx {
  assetKind: string;
  acquisitionDate?: string;
  buildingFootprintArea?: number;
  isUrbanArea?: boolean;
  appurtenantLandZone?: "metropolitan_residential" | "non_metropolitan_or_green" | "non_urban";
}

/**
 * §166⑥ **안분 축**의 자산 종류 — `BundledAssetKind`는 `housing | land | building` **3종뿐**이다.
 *
 * 🔑 이 축에서 `assetKind`는 **라벨·표시용**이고 안분 키는 `standardPriceAtTransfer`(기준시가)라,
 *    접어도 안분 결과가 달라지지 않는다. 소비처는 결과 카드 2곳뿐이다(전수 확인:
 *    `BundledAllocationCard.tsx:583`은 일반건물 토지·건물 전용, `:788`은 표시 전달).
 *
 * ⚠️ 세율·환산이 걸리는 `propertyType` 축과 **혼동 금지** — 그쪽은 접으면 오산이 된다
 *    (분양권 60%·§166 3분할이 통째로 사라진다).
 *
 * - 재개발APT는 **완공 주택**이므로 `housing`이다.
 * - 입주권·분양권은 권리라 주택이 아니다. 상가와 함께 `building` 쪽으로 접는다 —
 *   `housing` 라벨을 붙이면 표시가 거짓이 된다.
 */
export function toApportionKind(
  kind: CompanionRawAsset["assetKind"],
): "housing" | "land" | "building" {
  // 겸용주택은 **주택**이다 — ⑭가 주택·상가 파트로 다시 펼치므로 이 축의 값은 안분 표
  // 라벨에만 쓰인다(안분 키는 기준시가). `building`으로 접으면 표시가 거짓이 된다.
  if (kind === "redevelopment_apt" || kind === "mixed_use_house") return "housing";
  if (
    kind === "commercial_building" ||
    kind === "presale_right" ||
    kind === "right_to_move_in" ||
    // 일반건물은 안분 축에서 `building`으로 접는다 — ⑭가 그 자산을 **토지·건물 파트 카드**로
    // 다시 펼치므로, 이 축의 값은 안분 표 라벨에만 쓰인다(안분 키는 기준시가).
    kind === "general_building"
  ) {
    return "building";
  }
  return kind;
}

interface PrimaryCtxResult {
  propertyType: "housing";
  holdingMonths: number;
  buildingFootprintArea?: number;
  isUrbanArea?: boolean;
  appurtenantLandZone?: "metropolitan_residential" | "non_metropolitan_or_green" | "non_urban";
  bundledSaleMode?: "actual" | "apportioned";
}

/**
 * primary가 housing이 아닌 경우 companion 배열에서 housing 자산을 검색하여
 * 부수토지 자동 분기에 필요한 housing 컨텍스트를 도출한다.
 * housing이 없거나 acquisitionDate가 없으면 undefined.
 */
export function resolveHousingContextFromCompanion(
  companions: CompanionForHousingCtx[],
  transferDate: Date,
  fallbackBuildingFootprintArea: number | undefined,
  fallbackIsUrbanArea: boolean | undefined,
  bundledSaleMode: "actual" | "apportioned" | undefined,
  fallbackAppurtenantLandZone?:
    | "metropolitan_residential"
    | "non_metropolitan_or_green"
    | "non_urban",
): PrimaryCtxResult | undefined {
  const housing = companions.find((c) => c.assetKind === "housing");
  if (!housing || !housing.acquisitionDate) return undefined;
  const hp = calculateHoldingPeriod(new Date(housing.acquisitionDate), transferDate);
  return {
    propertyType: "housing",
    holdingMonths: hp.years * 12 + hp.months,
    buildingFootprintArea: housing.buildingFootprintArea ?? fallbackBuildingFootprintArea,
    isUrbanArea: housing.isUrbanArea ?? fallbackIsUrbanArea,
    appurtenantLandZone: housing.appurtenantLandZone ?? fallbackAppurtenantLandZone,
    bundledSaleMode,
  };
}

// resolveUserModeOverride 제거됨 (2026-05-07): 자산별 landNature 명시 입력으로 대체.
// 폼-수준 appurtenantLandRateMode → companion manualHoldingPeriodOverride 매핑 불필요.

// ─── companion engineInput 빌드 + split 분기 통합 헬퍼 ────────────
// route.ts의 인라인 60줄을 헬퍼로 추출 (800줄 정책 준수).

/**
 * 축 B 주택 지분 판정 사실 — 명부의 양도 주택 행에 이 지분 카드의 취득일(`shareAcquisitionDate`)을 싣는다.
 *
 * 명부 양도 행은 첫 지분 취득일을 싣는다(`transfer-tax-api-houses.ts`). 엔진은 그 행 취득일로 중과 배제의 보유·취득 요건
 * (영 §167의3①12호·12의2호 · 제9270호 부칙 §14①)을 보므로, 늦게 취득한 지분이 첫 지분 날짜로 배제를 받았다.
 * 법 §95④ 보유기간은 「그 자산의 취득일부터」이고 양도 자산은 이 지분이다 — 비과세 판정도 지분별이다(#2813).
 * 행 `acquisitionDate`(주택 = 첫 지분)와 다른 행·키는 그대로다 — 주택 단위 판정은 바꾸지 않는다(타입 주석 · 계획서
 * `axis-b-late-share-surcharge-and-rhe-dead-end.plan.md` A).
 */
function withShareSellingAcquisitionDate(facts: ShareHouseFacts | undefined, acquisitionDate: Date): ShareHouseFacts | undefined {
  const selling = facts?.houses?.find((h) => h.id === facts.sellingHouseId);
  if (!facts?.houses || !selling || selling.acquisitionDate.getTime() === acquisitionDate.getTime()) return facts;
  return {
    ...facts,
    houses: facts.houses.map((h) =>
      h.id === facts.sellingHouseId ? { ...h, shareAcquisitionDate: acquisitionDate } : h,
    ),
  };
}

/**
 * companion 자산 1개 → engineInput 1~2개 (한도 초과 split 시 2개) 빌드.
 * 사용자 폼-수준 모드(userModeOverride)와 companion 자체 manualHoldingPeriodOverride를 합성.
 */
export function buildCompanionEngineInputs(
  c: CompanionRawAsset,
  a: CompanionApportioned,
  ctx: CompanionBuildContext,
): TransferTaxItemInput[] {
  const acqPrice = ctx.adjustedAcqPrice ?? a.allocatedAcquisitionPrice;
  // CP-5: 주 자산 취득일 대체 금지 — ⑫가 필수로 요구한다(다른 물건의 날짜로 보유기간을 세면 안 된다).
  const acqDate = toDate(c.acquisitionDate, "companionAssets[].acquisitionDate");
  const decedent =
    c.acquisitionCause === "inheritance" && c.decedentAcquisitionDate
      ? new Date(c.decedentAcquisitionDate)
      : undefined;
  /**
   * ⑭ 증여자 취득일 — `gift`뿐 아니라 **`carryover_gift`에도 싣는다**(D-2).
   *
   * 🔴 종전 게이트는 `"gift"` 하나뿐이라 **쓰이지 않는 경우에만 싣고, 쓰이는 경우에 버렸다** —
   *    `transfer-rate-holding-basis.ts`의 §104②2호 보유기간 소급은 `carryover_gift`에서만
   *    이 값을 읽는다(`gift`는 「증여받은 날」 기산이라 값이 있어도 통산하지 않는다).
   *    ⇒ 컴패니언 이월과세의 단기보유 세율 판정이 영영 발화하지 않았다.
   */
  const donor =
    (c.acquisitionCause === "gift" || c.acquisitionCause === "carryover_gift") &&
    c.donorAcquisitionDate
      ? new Date(c.donorAcquisitionDate)
      : undefined;
  // companion 자체 수동 override 사용 (폼-수준 userModeOverride 제거됨).
  const effectiveOverride = c.manualHoldingPeriodOverride;

  /**
   * ⑭ 자산종류 → 엔진 `propertyType`.
   *
   * 🔴 **`commercial_building` 추가 (2026-09-03).** 종전 3항 삼항식은 상가를 **`land`로 접었다** —
   *    ⑩ enum이 상가를 400으로 막고 있어 도달 자체가 없었지만, enum을 넓히는 순간
   *    그 fold가 침묵 오산이 된다(상가 환산·§101① 부수토지 축이 통째로 land 취급).
   */
  const propertyType: TransferTaxItemInput["propertyType"] =
    c.assetKind === "housing"
      ? "housing"
      : c.assetKind === "building"
        ? "building"
        : c.assetKind === "commercial_building"
          ? "commercial_building"
          : c.assetKind === "presale_right"
            ? "presale_right"
            : c.assetKind === "right_to_move_in"
              ? "right_to_move_in"
              : c.assetKind === "redevelopment_apt"
                ? "redevelopment_apt"
                : // 겸용주택은 아래 ⑭ 분기가 **파트 4건으로 대체**하므로 이 값이 세액에 닿지
                  // 않는다. 그래도 `land`로 두면 그 분기가 (mixedUse 누락 등으로) 안 타는 순간
                  // 침묵 오산이 되므로 정직하게 주택으로 접는다.
                  c.assetKind === "mixed_use_house"
                  ? "housing"
                  : "land";

  /**
   * ⑭ 분리취득 축 — ⑫가 통과시킨 필드를 **그대로** 엔진 모양으로 옮긴다.
   * 일자만 Date로 바꾸고, 나머지는 숫자·enum이라 변환이 없다.
   */
  const splitFields = {
    landAcquisitionDate: toOptionalDate(c.landAcquisitionDate),
    landAcquisitionCause: c.landAcquisitionCause,
    landDecedentAcquisitionDate: toOptionalDate(c.landDecedentAcquisitionDate),
    landSec164Value: c.landSec164Value,
    landSec164ValueWhole: c.landSec164ValueWhole,
    isPartialAreaTransfer: c.isPartialAreaTransfer,
    buildingSec164Value: c.buildingSec164Value,
    buildingHouseKind: c.buildingHouseKind,
    buildingBundledStdPrice: c.buildingBundledStdPrice,
    landHouseExisted: c.landHouseExisted,
    landHouseSec164Value: c.landHouseSec164Value,
    houseFirstDisclosureDate: c.houseFirstDisclosureDate,
    landDonorAcquisitionDate: toOptionalDate(c.landDonorAcquisitionDate),
    // ⑭ 역방향 — 토지를 건물보다 나중에 취득한 주택의 토지 보유기간 중 거주 개월(구간 입력). 게이트·상한은 엔진 진입 leaf(`transfer-land-holding-residence.ts`)가 막는다.
    landHoldingResidenceMonths: c.landHoldingResidenceMonths,
    // ⑭ 토지 취득일 기준 조정대상지역 여부 — 그 자산의 소재지 사실이라 주 자산 값으로 대신하지 않는다
    landWasRegulatedAtAcquisition: c.landWasRegulatedAtAcquisition,
    landSameHousehold: toEngineLandSameHousehold(c.landSameHousehold), // 그 토지의 사실 — 주 자산 값으로 대신하지 않는다
    selfOwns: c.selfOwns,
    buildingOwnerSameHousehold: c.buildingOwnerSameHousehold,
    landOnlyBuildingSoldTogether: c.landOnlyBuildingSoldTogether, // SR1225-140
    buildingOwnerHouseholdMerged: c.buildingOwnerHouseholdMerged,
    buildingOwnerHouseholdMergeDate: toOptionalDate(c.buildingOwnerHouseholdMergeDate),
    landAcqMode: c.landAcqMode,
    buildingAcqMode: c.buildingAcqMode,
    isSeparateAcquisition: c.isSeparateAcquisition,
    landSameDayDeclared: c.landSameDayDeclared,
    landAcquisitionPrice: c.landAcquisitionPrice,
    buildingAcquisitionPrice: c.buildingAcquisitionPrice,
    buildingIncidentalCost: c.buildingIncidentalCost,
    landDirectExpenses: c.landDirectExpenses,
    buildingDirectExpenses: c.buildingDirectExpenses,
    landSalesCaseValue: c.landSalesCaseValue,
    buildingSalesCaseValue: c.buildingSalesCaseValue,
    saleSplitMode: c.saleSplitMode,
    landTransferPrice: c.landTransferPrice,
    buildingTransferPrice: c.buildingTransferPrice,
    contractLandTransferPrice: c.contractLandTransferPrice,
    contractBuildingTransferPrice: c.contractBuildingTransferPrice,
    landAppraisalAtTransfer: c.landAppraisalAtTransfer,
    buildingAppraisalAtTransfer: c.buildingAppraisalAtTransfer,
    // 🔴 엔진은 **Date**를 요구한다 — string 그대로 두면 감정 유효창
    //    [(양도연도−1)-01-01, 양도연도-12-31] 비교가 침묵 false가 된다.
    appraisalDateAtTransfer: toOptionalDate(c.appraisalDateAtTransfer),
    landAppraisalAtAcquisition: c.landAppraisalAtAcquisition,
    buildingAppraisalAtAcquisition: c.buildingAppraisalAtAcquisition,
    saleSplitExemption: c.saleSplitExemption,
    landStandardPriceAtTransfer: c.landStandardPriceAtTransfer,
    buildingStandardPriceAtTransfer: c.buildingStandardPriceAtTransfer,
    buildingStandardPriceAtAcquisition: c.buildingStandardPriceAtAcquisition,
    acqContractLandPrice: c.acqContractLandPrice,
    acqContractBuildingPrice: c.acqContractBuildingPrice,
    acqContractOtherLaw: c.acqContractOtherLaw,
  };

  /**
   * ⑭ 컴패니언 엔진 input 조립.
   *
   * 🔑 **`satisfies`를 쓴다 — `: TransferTaxItemInput` 주석이 아니다.** 주석을 달면 추론
   *    타입이 엔진 타입으로 **넓어져** `keyof`가 항상 전체 키가 되고, 아래 키 커버리지
   *    가드가 **무엇도 잡지 못하는 상수 참**이 된다(실측 확인).
   *    `satisfies`는 좁은 리터럴 키 집합을 보존하면서 대입 가능성·초과 키 검사는 그대로 한다.
   *    계획서: `docs/02-design/features/companion-derived-type-guard.plan.md` §1.4
   */
  // 축 B 주택 지분 — 주 자산의 명부 행 ⑥ §99의4·§98의9 선언(NH-07). 토지·입주권 지분에는 싣지 않는다(아래 `shareHouseFacts`와 같은 게이트).
  const isShareHouse = c.assetKind === "housing" || c.assetKind === "mixed_use_house" || c.redevelopment?.subject === "apt";
  const shareCountExclusion = isShareHouse ? ctx.primaryEngineInput.shareCountExclusion : undefined;
  const companionEngine = {
    /**
     * ⑭ 토지·건물 **분리취득** 축 (N-6(A), 2026-08-23) — **키를 열거하지 않는다**.
     *
     * 위 `carryoverTaxation`과 같은 규약이다: 열거형은 ⑫·④가 실제로 보내는 필드를 빠뜨려
     * 침묵 strip을 만든다. spread는 키를 세지 않으므로 ⑫에 필드가 늘면 여기 수정 없이 따라간다.
     *
     * ⚠️ 일자 4개는 `toOptionalDate` 필수 — JSON 경유 string이 그대로 도달하면
     *    `calcSplitGain`의 취득일 비교·§104② 기산이 **침묵 오작동**한다.
     * ⚠️ 스프레드를 **맨 앞에** 둔다 — 아래 명시 매핑(`acquisitionDate`·`expenses` 등)이 이긴다.
     */
    ...splitFields,
    parcels: toEngineParcels(c.parcels),
    propertyType,
    transferPrice: a.allocatedSalePrice,
    totalPropertyTransferPrice: c.totalPropertyTransferPrice,
    transferDate: ctx.transferDate,
    acquisitionPrice: acqPrice,
    acquisitionDate: acqDate,
    assetContractDate: toOptionalDate(c.assetContractDate), // NH-81 — 정본 변환(`lib/api/date-coerce.ts`). 종전 `new Date` 직접 호출
    expenses: a.allocatedExpenses,
    capitalExpenditure: c.capitalExpenditure,
    transferExpense: c.transferExpense,
    // ⑭ §97③ 감가상각비 (TS 미감지 침묵 strip 주의)
    depreciationAmount: c.depreciationAmount,
    /**
     * ⑭ 환산취득가 사용 여부 — **원값만 전달**한다(acquisitionCause 재게이트 금지).
     *
     * 🔴 종전 `c.acquisitionCause === "purchase" &&` 게이트는 이월과세 `general` 환산
     *    (§97①1호나목)을 컴패니언에서 통째로 죽였다 — ④가 `topLevelOverrides`로 실은
     *    `useEstimatedAcquisition: true`가 여기서 false로 눌렸다.
     *    단건 경로(`engine-input.ts`)는 원값을 그대로 넘긴다 ⇒ 재게이트가 곧
     *    「단건 ≠ 일괄」 dual-truth였다. 어느 취득원인에 환산이 성립하는지는 엔진이 판정한다.
     */
    useEstimatedAcquisition: c.useEstimatedAcquisition ?? false,
    // ⑭ 신축·증축 특례(§114조의2) — 컴패니언도 자기 자산의 신축·증축 사실을 엔진에 싣는다(종전엔 ⑫에 없어 입력이 사라졌다).
    //    ⚠️ 날짜는 `toOptionalDate` 필수 — JSON 경유 string이 그대로 도달하면 5년 비교가 침묵 오작동한다.
    isSelfBuilt: c.isSelfBuilt,
    buildingType: c.buildingType,
    constructionDate: toOptionalDate(c.constructionDate),
    extensionFloorArea: c.extensionFloorArea,
    extensionStdPriceAtAcquisition: c.extensionStdPriceAtAcquisition,
    extensionAppraisalValue: c.extensionAppraisalValue,
    // ⑭ 일체 주택 본인 신축 × §114조의2 가산세 base 건물분(Q-12) — 컴패니언 주택도 자기 base 를 건물분으로 구한다. 중첩 객체에 Date 없음.
    selfBuiltHousing: c.selfBuiltHousing,
    // §114조의2 가산세 게이트(`calculateBuildingPenalty`)는 산정방식을 본다 — 본체 ④는 `acquisitionMethod: "estimated"`를 싣지만 컴패니언 ④는
    // 방식 필드가 없어 환산 컴패니언은 신축이어도 게이트에서 막혔다. 엔진에서 「estimated」를 읽는 곳은 가산세·다필지뿐이라 신축·증축 × 환산일 때만 싣는다.
    // 감정가액 컴패니언은 ④가 싣는 표시로 엔진 감정 분기(감정가액 + 개산공제 §163⑥)를 태운다 — 종전엔 이 키가 없어 실가로 읽혀 개산공제가 0이었다.
    // ⚠️ 키는 항상 둔다(값만 undefined) — 조건부 spread는 아래 키 커버리지 가드에서 「누락」으로 잡힌다.
    acquisitionMethod:
      c.acquisitionMethod === "appraisal"
        ? ("appraisal" as const)
        : c.isSelfBuilt && c.useEstimatedAcquisition
          ? ("estimated" as const)
          : undefined,
    //   `appraisalValue`도 함께 싣는다 — 양도차익은 `acquisitionPrice`로 대체하지만 §114조의2 가산세 base(finalize·손실 경로)는
    //   `appraisalValue`만 읽어, 빠지면 신축 가산세가 0이 된다(실측).
    appraisalValue: c.acquisitionMethod === "appraisal" ? acqPrice : undefined,
    standardPriceAtAcquisition: c.standardPriceAtAcquisition,
    // ⑭ 토지분 취득시 기준시가 단가(소득법 §99①1호 가목) — 면적은 아래 `acquisitionArea`.
    //    없으면 `calcAcqStdPair`가 토지분을 못 만들어 소유자 분리가 조용히 무시된다(침묵 strip 주의).
    standardPricePerSqmAtAcquisition: c.standardPricePerSqmAtAcquisition,
    standardPriceAtTransfer: c.standardPriceAtTransfer,
    // ⑭ §164⑧ 동일조정기간 환산 — 컴패니언도 자기 취득·양도일 축으로 판정된다.
    //    이 명시 매핑이 없으면 ⑫를 통과한 값이 엔진에 도달하지 못한다(침묵 strip).
    sameAdjustmentPeriod: c.sameAdjustmentPeriod,
    // ⑭ 의제취득일 전 매수 영 §176조의2④ — 주 자산(`engine-input.ts`)과 같은 변환
    preDeemedPurchase: c.preDeemedPurchase
      ? { ...c.preDeemedPurchase, originalAcquisitionDate: toDate(c.preDeemedPurchase.originalAcquisitionDate, "companionAssets.preDeemedPurchase.originalAcquisitionDate") }
      : undefined,
    // ⑭ 개산공제(§163⑥) base 지분 축소 — 기준시가는 물건 전체 값을 유지하고 개산공제만 지분분이 된다.
    //    단건 `engine-input.ts:218`·겸용 `route.ts:333`과 같은 축(F39).
    ownershipRatio: c.ownershipRatio,
    // ⑭ 부담부증여(소령 §159) — 축 B 컴패니언. 없으면 그 지분만 §159를 타지 않아
    //    양도차익이 「총계약가 × 지분율」로 남는다(실측 400,000,000 vs 정답 116,400,000).
    // ⑭ §166 서브객체 — 열거 누락 시 침묵 strip이라 그 자산만 인가전·인가후 3분할을 잃는다.
    //    Date 변환은 단건과 **같은 leaf**를 쓴다(`toEngineRedevelopment`) — 복제하면 한쪽만
    //    필드가 늘어 그 경로에서 `Date < string` silent false가 난다.
    ...(c.redevelopment ? { redevelopment: withRedevCommonExpense(toEngineRedevelopment(c.redevelopment), a.allocatedCommonExpense) } : {}),
    // ⑭ 승계조합원 입주권 표지 — 단건 `engine-input.ts`와 같은 키. 없으면 엔진이 원조합원 입주권으로 읽어 §95② 장특 배제가 빠진다(침묵 strip).
    isSuccessorRightToMoveIn: c.isSuccessorRightToMoveIn,
    // ⑭ 상가 서브객체 — 열거 누락 시 침묵 strip이라 그 자산만 §101①·환산을 잃는다.
    commercialAppurtenantLand: c.commercialAppurtenantLand,
    // 최초고시일(G-12 (b))은 Date로 변환 — 단건·다건과 같은 leaf
    commercialBuildingValuation: c.commercialBuildingValuation ? toEngineCommercialBuildingValuation(c.commercialBuildingValuation) : undefined,
    burdenedGiftInfo: c.burdenedGiftInfo,
    // ⑭ 가업상속공제 §97의2④ — 물건 전체 값 그대로(엔진 STEP 0.42가 카드 ownershipRatio로 줄인다 · transfer-fb-share Q-5). inheritanceDate는 문자열(주 자산과 같은 경로).
    familyBusinessInheritance: c.familyBusinessInheritance,
    transferType: c.transferType,
    // 공익수용 §164⑨ 1호 환산 min[] 특례 — 컴패니언 자산 지원(계획 Q5).
    // 엔진이 게이트 판정(적격 자산·환산·수용·2009.02.04·후보>0) — 여기선 원값만 전달.
    // ⚠️ 이 매핑이 없으면 ⑫ Zod를 통과한 값이 엔진에 **도달하지 못한다**(명시 매핑 = 침묵 strip 지점).
    transferCause: c.transferCause,
    appurtenantExcessFacts: toEngineAppurtenantExcessFacts(c.appurtenantExcessFacts), // ⑭ NBL2611-C4 — 컴패니언 주택·상가 배율 초과분 수용 의제·유예 사실
    standardPricePerSqmAtTransfer: c.standardPricePerSqmAtTransfer,
    transferArea: c.transferArea,
    compensationPerSqm: c.compensationPerSqm,
    compensationBasisStdPrice: c.compensationBasisStdPrice,
    // §164⑨2호 공매·경락 (P4 — 컴패니언). 엔진이 게이트 판정 — 여기선 원값 전달(침묵 strip 방지).
    isAuctionTransfer: c.isAuctionTransfer,
    auctionPrice: c.auctionPrice,
    // §164⑨1호 주택 총액 트랙 (P5 — 컴패니언 주택)
    housingCompensationTotal: c.housingCompensationTotal,
    housingCompensationBasisTotal: c.housingCompensationBasisTotal,
    householdHousingCount: ctx.primaryEngineInput.householdHousingCount,
    rosterOnPrimaryAsset: ctx.primaryEngineInput.rosterOnPrimaryAsset, // SR1225-79 — 명부 없는 중과 고지 문구 전용(세액 불변)
    // ⑭ 세대 단위 — 위 타입 주석 참조(R-5). 이 줄이 없으면 컴패니언 주택이 §89②·§104⑦을 면한다.
    presaleRights: ctx.primaryEngineInput.presaleRights,
    rightThreeYearException: ctx.primaryEngineInput.rightThreeYearException,
    // ⑭ 축 B 입주권 카드 — §89①4호 판정 사실(위 타입 주석). 입주권이 아니면 싣지 않는다.
    ...(c.redevelopment?.subject === "right" && ctx.primaryEngineInput.oneRightHouseholdFacts
      ? ctx.primaryEngineInput.oneRightHouseholdFacts
      : {}),
    // ⑭ 겸용 컴패니언 자기 법정동코드(SR1225-136) — 서브엔진·파트 카드가 단건 겸용처럼 당초 주택분(취득일)·바꾼 부분(용도변경일)을 날짜마다 판정한다.
    //   다른 종류에는 싣지 않는다(불리언 두 값만 — `regulated-companion-house-address.plan.md` §9). 축 B 지분은 바로 아래 `shareHouseFacts`(주 자산 코드)가 이긴다.
    ...(c.assetKind === "mixed_use_house" && c.regionCode
      ? { regionCode: c.regionCode, regionInDesignatedDistrict: c.regionInDesignatedDistrict }
      : {}),
    // ⑭ 축 B 주택 지분 — 위 타입 주석. 토지·입주권 지분에는 싣지 않는다.
    ...(isShareHouse
      ? withShareSellingAcquisitionDate(ctx.primaryEngineInput.shareHouseFacts, acqDate)
      : {}),
    // ⑭ §104①4호 단서(영 §167의6) — 컴패니언 분양권 전용(세대 단위 사실, 위 타입 주석 참조).
    presaleRightNoOtherRight: ctx.primaryEngineInput.presaleRightNoOtherRight,
    presaleRightAgeOrSpouseMet: ctx.primaryEngineInput.presaleRightAgeOrSpouseMet,
    /**
     * ⑬ `buildAssetPayload`가 컴패니언 payload에 `residencePeriodMonths`를 **한 번도 싣지 않아**
     * 컴패니언은 항상 거주 0개월이었다(F12) — 「소득세법 시행령」 §159의4 표2 대상 판정
     * (거주 2년 이상)에 영영 진입하지 못했다.
     *
     * 주택 부수토지(`landNature === "appurtenant_to_housing"`)는 §104①2호 괄호·§155⑳ 축에서
     * 주택과 일체로 다뤄지고 `transfer-tax-lthd.ts` L-1b도 「1세대1주택 여부·거주기간을 주택과
     * 공유」를 전제로 짜여 있으므로, 이 경우에만 primary 주택의 거주기간을 상속한다.
     *
     * ⚠️ **별개 주택 컴패니언에는 상속시키지 않는다** — 일괄 상속하면 자기 거주요건을 갖추지 못한
     *    컴패니언 주택이 primary의 거주기간으로 §154① 비과세·표2를 잘못 여는 방향이 된다.
     */
    residencePeriodMonths:
      c.residencePeriodMonths ??
      (c.landNature === "appurtenant_to_housing"
        ? ctx.primaryEngineInput.residencePeriodMonths
        : 0),
    selfRebuiltHouse: toEngineSelfRebuiltHouse(c.selfRebuiltHouse), // ⑭ §154⑧1호 — 함께 양도 주택이 세대 기준 자산일 때
    // 물건 단위 사실 — ④가 이 컴패니언의 소재지로 판정해 보냈으면 그 값, 없으면(소재지 미입력·옛 호출) 주 자산 값.
    isRegulatedArea: c.isRegulatedArea ?? ctx.primaryEngineInput.isRegulatedArea,
    wasRegulatedAtAcquisition: c.wasRegulatedAtAcquisition ?? ctx.primaryEngineInput.wasRegulatedAtAcquisition,
    isUnregistered: c.isUnregistered ?? false,
    isNonBusinessLand: c.isNonBusinessLand ?? false,
    nonBusinessLandDetails: buildNblEngineInput(c.nonBusinessLandRaw), // ⑭ 축 B 토지 지분 정밀판정 — 주 자산과 같은 함수(engine-input.ts)
    nonBusinessLandDetailsIfCarryoverExcluded: buildNblEngineInputGiftBasis(c.nonBusinessLandRaw, c.carryoverTaxation?.giftRegistryDate), // ⑭ 이월과세 배제 시 수증일 기준(NBL2611-R23)
    isDesignatedArea: c.isDesignatedArea,
    isOneHousehold: c.isOneHousehold ?? false,
    acquisitionCause: c.acquisitionCause,
    decedentAcquisitionDate: decedent,
    nonHeirBequest: c.acquisitionCause === "inheritance" ? c.nonHeirBequest : undefined,
    // ⑭ US-07 — 컴패니언 상속 자산의 분양권 상속 답
    inheritedPresaleCompletedByHeir: c.acquisitionCause === "inheritance" ? c.inheritedPresaleCompletedByHeir : undefined,
    longResidenceFacts: c.longResidenceFacts,
    filedFrom2027: c.filedFrom2027,
    surchargeReliefHouse: c.surchargeReliefHouse, // ⑭ §104⑧ — 지분 분할(축 B)도 지분마다의 답이다(세대 사실이 아니다)
    // ⑭ §154⑧3호 통산 3필드 — 없으면 컴패니언 상속주택의 비과세·표2 대상판정이 열리지 않는다(F13).
    //    ⚠️ 일자는 `toOptionalDate` 필수: JSON 경유 string이 그대로 도달하면
    //       `decedentCohabitationHoldingStartDate < acquisitionDate` 비교가 침묵 false가 된다.
    decedentSameHouseholdBeforeInheritance: c.decedentSameHouseholdBeforeInheritance,
    decedentCohabitationHoldingStartDate: toOptionalDate(c.decedentCohabitationHoldingStartDate),
    decedentCohabitationResidenceMonths: c.decedentCohabitationResidenceMonths,
    donorAcquisitionDate: donor,
    /**
     * ⑭ §163⑨ 상속·증여 취득가액 4키(②·③) — **주 자산과 같은 leaf**(`toEngineSec163_9Inputs`, CP-3).
     * 엔진 STEP 0.45(`runInheritedAcquisitionStep`)가 이 자산의 취득가액을 max(①,②)·③으로 확정한다.
     * ⚠️ pre-deemed ③(환산)의 분자는 **이 자산의 §166⑥ 안분 양도가액**이다(계약 총액이 아니다).
     */
    ...toEngineSec163_9Inputs(c, ctx.transferDate, a.allocatedSalePrice),
    // ⑭ 배우자등 이월과세 §97의2 — 단건과 같은 변환(`lib/api/carryover-engine-input.ts`).
    carryoverTaxation: toEngineCarryoverTaxation(c.carryoverTaxation, "companionAssets[].carryoverTaxation"),
    // ⑭ 감면 일자 변환은 **단건과 같은 정본 매퍼**를 쓴다(`route-reductions-mapper.ts`).
    //    전용 매퍼를 두면 variant가 늘 때마다 한쪽만 갱신되어 「같은 감면인데 자산1과 자산2의
    //    세액이 다르다」가 된다(F14 실측: §77의3 감면율 40%↔25%, §97 임대 전액 소실,
    //    §99의4·§98의9는 `.getTime is not a function` 500).
    reductions: [...mapReductionsToEngine(c.reductions ?? [], c.filedFrom2027), ...(shareCountExclusion?.reductions ?? [])],
    // §99의4·§98의9 「취득 전 보유」 순서 기준일 — 축 B 주택 지분이 주 자산 선언을 받을 때만 첫 지분 날짜(NH-07 · Q-27). 그 밖에는 엔진이 자기 취득일로 본다.
    houseCountExclusionAcquisitionDate: shareCountExclusion?.reductions.length ? shareCountExclusion.generalHouseAcquisitionDate : undefined,
    // ⑭ §77 직접 경작 토지 — 농특세령 §4①1호 괄호 (D11-02).
    isSelfCultivatedExpropriatedLand: c.isSelfCultivatedExpropriatedLand,
    propertyId: c.assetId,
    propertyLabel: c.assetLabel ?? "",
    manualHoldingPeriodOverride: effectiveOverride,
    landNature: c.landNature,
    primaryContextForCompanionRate: ctx.primaryCtxForSplit,
    // 분리 축(주택·건물)의 토지 면적이 우선, 없으면 G-2 토지 컴패니언 면적. 두 칸은 같은 자산에서 겹치지 않는다(⑫ 주석).
    acquisitionArea: c.acquisitionArea ?? c.areaM2,
    // ⑭ 컴패니언 주택의 부수토지 면적 사실 — 배율 초과분 «미분리» 고지 전용(세액 불변, #17). 빠지면 ⑫를 통과해도 고지가 침묵한다.
    companionHousingLand: c.companionHousingLand,
  } satisfies TransferTaxItemInput;

  /**
   * ⑭ **컴파일 타임 키 커버리지 가드** — 런타임 영향 없음(`void`로 소비).
   *
   * ## 무엇을 막는가
   *
   * ⑫가 파싱한 값이 여기서 **열거되지 않으면 조용히 사라진다.** 이 파일 헤더가 스스로
   * 경고하는 실패 모드이고, F13·F15가 실제로 터진 지점이다 — 필드는 타입에 **있었고**
   * 조립부가 안 실었다.
   *
   * 🔑 **`CompanionRawAsset` 전면 파생(장치 1)은 이 갭을 못 막는다.** 파생은 「타입에
   *    나타난다」(갭 1)까지이고, 「조립부가 싣는다」(갭 2)는 이 가드만 본다. 둘은 함께 있어야 한다.
   *
   * ## 어떻게 막는가
   *
   * `CompanionOwnedKeys` = **⑫ 스키마와 엔진 input에 둘 다 있는 키**. 그런 키는 사용자가
   * 입력할 수 있고 엔진이 읽으므로, 컴패니언 경로가 **반드시 전달해야 한다**.
   * ⑫에 그런 필드가 늘면 이 가드가 **즉시 빨간불**이 된다.
   *
   * ⚠️ `keyof TransferTaxItemInput` 전체로 잡지 않는 이유: 컴패니언이 의도적으로 싣지 않는
   *    **primary 전용 축**(폼-전역 세대 정보 등)까지 요구해 거짓 실패가 된다 — ⑧ 통과 ↔ ⑩ 400
   *    모순을 타입 층에 만드는 셈이다.
   *
   * ⚠️ 이 가드가 보는 것은 **키의 존재뿐**이다. 값이 옳은지·Date 변환을 했는지는 못 본다.
   *    anchor·뮤테이션을 대체하지 않는다.
   * ⚠️ ⑫에만 있고 엔진 input에 없는 키(⑭가 변환해 넘기는 키)는 이 가드 밖이다 — 그쪽은 런타임 가드
   *    `__tests__/api/transfer.route.companion-key-coverage.test.ts`가 매핑·거부·무효과로 분류를 강제한다.
   */
  type _Assembled = typeof companionEngine;
  const _companionKeyCoverageGuards: [
    // ① 타입 드리프트 — `satisfies`가 이미 보지만, 리팩터로 그것이 빠져도 여기서 잡힌다.
    _Assembled extends TransferTaxItemInput ? true : never,
    // ② 키 누락 — ⑫∩엔진 키를 하나라도 안 실으면 컴파일 실패.
    Exclude<CompanionOwnedKeys, keyof _Assembled> extends never ? true : never,
  ] = [true, true];
  void _companionKeyCoverageGuards;

  /**
   * ⑭ **겸용주택 컴패니언 — 1건이 파트 카드 4~5장으로 펼쳐진다.**
   *
   * 조립과 확장은 `mixed-use-companion-items.ts` · `mixed-use-part-cards.ts`가 한다(응집도 · 800줄 정책). 여기서는 진입만 판정한다.
   *
   * ⚠️ `mixedUse`가 없으면 이 분기가 안 타고 평범한 주택으로 계산된다 — ⑩ refine이 막는다.
   */
  if (c.assetKind === "mixed_use_house" && c.mixedUse) {
    return buildMixedUseCompanionItems(withMixedUseCommonExpense(c.mixedUse, a.allocatedCommonExpense), companionEngine, ctx, {
      ownershipRatio: c.ownershipRatio,
      isUnregistered: c.isUnregistered,
      totalPropertyTransferPrice: c.totalPropertyTransferPrice,
      assetId: c.assetId,
      assetLabel: c.assetLabel ?? "",
      allocatedSalePrice: a.allocatedSalePrice,
      isAxisB: ctx.isAxisB,
      onMixedBgDetail: ctx.onMixedBgDetail,
      onNblNotices: ctx.onMixedNblNotices,
      onMixedSkippedDeduction: ctx.onMixedSkippedDeduction,
      onMixedSellingStd: ctx.onMixedSellingStd,
      householdFacts: ctx.mixedHouseholdFacts,
      rentalResidence: ctx.primaryEngineInput.onShareMixedRentalNotices
        ? { input: { ...companionEngine, annualBasicDeductionUsed: 0 }, onNotices: ctx.primaryEngineInput.onShareMixedRentalNotices } // 판정 함수는 기본공제를 읽지 않는다
        : undefined,
    });
  }

  /**
   * ⑭ **일반건물 컴패니언 — 1건이 토지·건물(+증축) 파트 카드로 펼쳐진다.**
   * 조립은 `general-building-part-cards.ts`가 한다(축 B와 같은 leaf · 800줄 정책).
   */
  if (c.assetKind === "general_building" && c.generalBuildingValuation) {
    return buildGbCompanionItems(
      c.generalBuildingValuation as unknown as Record<string, unknown>,
      companionEngine,
      {
        ownershipRatio: c.ownershipRatio, assetId: c.assetId, assetLabel: c.assetLabel ?? "", totalPropertyTransferPrice: c.totalPropertyTransferPrice, commonExpense: a.allocatedCommonExpense,
        // §164⑨1호 공익수용 — 단건 `dispatchGeneralBuilding`과 같은 3필드(빠지면 특례가 조용히 사라진다 · anchor `bundled-gb-expropriation`)
        expropriation: {
          transferCause: companionEngine.transferCause,
          expropriationNoticeDate: companionEngine.appurtenantExcessFacts?.expropriationNoticeDate, // NBL2611-C4
          compensationPerSqm: companionEngine.compensationPerSqm,
          compensationBasisStdPrice: companionEngine.compensationBasisStdPrice,
        },
      },
      ctx.onGbDetail,
      ctx.onGbCarryoverUnit,
    );
  }

  // 총 양도비 몫을 엔진이 읽는 칸에 — 겸용·일반건물은 위에서 각자 처리했다(Q-5 · 주 자산과 같은 함수).
  const plainEngine = withAllocatedCommonExpense<TransferTaxItemInput>(companionEngine, a.allocatedCommonExpense);

  // G-2 한도 초과 split (세율 축 — 영 §167의5)
  if (ctx.primaryCtxForSplit) {
    const splitResult = resolveCompanionSplit(
      {
        assetId: c.assetId,
        assetLabel: c.assetLabel ?? "",
        // G-2 split은 **토지 컴패니언 전용**(진입조건 2 — 파일 헤더)이라 상가·권리 자산은 대상이
        // 아니다. 접어 넘겨도 `assetKind === "land"` 게이트에서 그대로 빠진다.
        assetKind: toApportionKind(c.assetKind),
        areaM2: c.areaM2,
        landNature: c.landNature,
      },
      {
        acquisitionCause: ctx.primaryAcquisitionCause,
        buildingFootprintArea: ctx.primaryEngineInput.buildingFootprintArea,
        isUrbanArea: ctx.primaryEngineInput.isUrbanArea,
        appurtenantLandZone: ctx.primaryEngineInput.appurtenantLandZone,
        holdingMonths: ctx.primaryCtxForSplit.holdingMonths,
        propertyType: ctx.primaryEngineInput.propertyType,
        bundledSaleMode: ctx.bundledSaleMode,
        ...ctx.appurtenantLimitShare,
      },
      ctx.transferDate,
    );
    /**
     * NBL2611-V6-PU01 — 부수토지 카드로 판정된 토지는 비사업용 토지 정밀판정 입력을 떼어 낸다(역방향 `splitReversePrimaryLand`와 같은 규칙).
     * 배율 이내분은 주택부수토지(§89①3호)이고 초과분은 비사업용 토지로 정해진다(§104의3①5호, F-13 Q-2) — 카드가 쥔 정밀판정(예: 별도합산 «사업용»)이
     * 양쪽에 복제되면 초과분이 사업용으로 판정돼 중과가 빠진다. 종전에는 비지분 컴패니언의 정밀판정이 서버에 오지 않아 도달하지 못했던 경로다.
     */
    const decided = { ...plainEngine, nonBusinessLandDetails: undefined };
    if (splitResult.applied) {
      return splitCompanionIntoTwo(decided, splitResult, ctx.primaryCtxForSplit);
    }
    // F-13 — 배율 이내로 **확인된** 부수토지는 짝 주택과 「1세대1주택 단위」를 이룬다.
    //   판정이 불가능했던 카드(면적·정착면적 없음)는 넣지 않는다 — 초과분이 비과세로 새지 않게.
    if (splitResult.withinLimit) {
      return [{ ...decided, oneHouseUnitRole: "appurtenant_land" as const }];
    }
  }

  return [plainEngine];
}

// ─── 한도초과 분리 (영 §167의5) — `bundled-companion-split.ts`로 분리 (800줄 정책) ───
// 재-export: 종전 이 파일에서 import하던 소비자가 깨지지 않게 한다.
export {
  resolveCompanionSplit,
  splitCompanionIntoTwo,
  type CompanionSplitContext,
  type PrimarySplitContext,
  type CompanionSplitNotApplied,
  type CompanionSplitApplied,
  type CompanionSplitResult,
} from "./bundled-companion-split";


// mapCompanionReductions 삭제됨 (2026-08-13, F14):
//   27 variant 중 3개(public_expropriation·replacement_land_comp·self_farming)만 Date 변환하고
//   나머지는 string 그대로 통과시켜 컴패니언에서만 다른 세액이 나왔다.
//   정본은 `route-reductions-mapper.ts`의 `mapReductionsToEngine` 하나다.

/**
 * 양도소득세 자산-수준(AssetForm 1건) 유효성 검사
 *
 * transfer-tax-validate.ts에서 분리 (800줄 정책, 2026-06-12 — 오류 일괄 수집 도입).
 * - validateAssetAcquisition: 취득 정보 (취득가·환산·1990·신축·이월과세·겸용주택)
 * - validateAssetEntry: step 0 자산 1건 전체 검증 (assetKind → 지분율 → 취득 → 특례 → 날짜 순서)
 *
 * 모든 함수는 첫 오류 메시지(string) 또는 null 반환 — 자산 내부는 첫 오류 1건,
 * 자산 간 일괄 수집은 transfer-tax-validate.ts의 collectStepIssues가 담당.
 *
 * ## 위임 규약
 *
 * 자산종류·취득원인 전용 규칙은 별도 모듈이 맡고(`-commercial-asset`·`-gb`·`-redev`·`-bg`·
 * `-mixed-use-asset`·`-usage-conversion`·`-nbl`·`-expropriation` 등), 본 파일은 **공통 흐름과
 * 순서**를 갖는다. ⚠️ **진입 조건은 호출부에 남긴다** — 위임 모듈에 조건을 넣어 null을 반환하게
 * 하면 조기 return 순서가 보이지 않아 dead code가 생긴다(용도변경이 부담부증여보다 앞인 이유).
 *
 * 799 → 697줄 (2026-08-07, 상가 3블록 위임 — 트리거 800 직하라 여유분 확보).
 */

import { PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE } from "./companion-parcels";
import { isMultiParcelLand } from "./multi-parcel-sec163-9";
import { validateHousingExcessGrace } from "./transfer-tax-validate-housing-excess-grace";
import { buildingStdTransferPartsError } from "./building-std-two-parts";
import { derivedSaleStdKind } from "./building-std-two-parts";
import { derivedSaleStdKeyError } from "./building-std-two-parts";
import { UNSOLD_98_SERIES_HOUSING_ONLY_IDS, UNSOLD_SPONSOR_FIRST_CONTRACT_EXTRA_IDS } from "@/lib/tax-engine/transfer-reductions/asset-kind-gate";
import { REDUCTION_METADATA } from "@/lib/tax-engine/transfer-reductions/metadata";
import { validateMixedSaleSplit } from "./transfer-tax-validate-mixed-use-sale-split";
import { normalizeBuildingCauseInputs } from "./transfer-land-part-cause";
import { fieldError } from "./transfer-tax-validate-field";
import type { IssueField } from "./transfer-tax-validate-field";
import { isLeftoverReplotIncrement } from "./transfer-tax-validate-parcels";
import { LEFTOVER_REPLOT_INCREMENT_MESSAGE } from "./transfer-tax-validate-parcels";
import { sellingStdPriceIssue } from "./selling-std-price-scope";
import { preDeemedConversionFieldShown } from "./selling-std-price-scope";
import { collectWithFields } from "./transfer-tax-validate-field";
import { preDeemedConversionInputError } from "./transfer-tax-validate-clause-a";
import { parseAmount } from "@/lib/calc/number-parse";
import {
  usesSelfComputedTransferPrice,
} from "./burdened-gift-transfer-price-scope";
import { stdPriceAtTransferComesFromElsewhere } from "./burdened-gift-transfer-price-scope";
import { burdenedGiftAssumedDebtTotal } from "./burdened-gift-assumed-debt";
import { replotIncrementStdPriceAtTransfer } from "./replot-increment-std-price";
import { validateExprValuationAsset } from "./transfer-tax-validate-expropriation";
import { validateAuctionAsset } from "./transfer-tax-validate-expropriation";
import { validateHousingExprAsset } from "./transfer-tax-validate-expropriation";
import { validateSplitLandExprAsset } from "./transfer-tax-validate-expropriation";
import { validateRentalHousingException } from "./transfer-tax-validate-rental-exception";
import { validateDepreciation } from "./transfer-tax-validate-depreciation";
import { validateRelatedPartyPrice } from "./transfer-tax-validate-related-party-price";
import { validateBuyerPaidTax } from "./buyer-paid-tax-form";
import { buildTransferTaxRequestBody } from "./transfer-tax-api";
import { buyerPaidTaxOn } from "@/lib/stores/calc-wizard-asset-buyer-paid-tax";
import { validateHousingExcessSplitInputs } from "./transfer-tax-validate-housing-excess";
import { footprintExtensionError } from "./house-footprint-extension";
import { appurtenantCardsZoneError } from "./transfer-tax-validate-housing-excess";
import { appurtenantCardsFootprintError } from "./transfer-tax-validate-housing-excess";
import { validateSeparateLandDateRequired } from "./separate-land-date-required";
import type { TransferFormData, AssetForm } from "@/lib/stores/calc-wizard-store";
import { isFullFractionalBundle } from "./transfer-tax-api-helpers";
import { reverseAppurtenantHouseAssetId } from "./reverse-appurtenant-house";
import { landFirstHouseAppurtenantBundle } from "./reverse-appurtenant-house";
import { landFirstHouseAppurtenantMessage } from "./reverse-appurtenant-house";
import { mixedUseAppurtenantCardBundle } from "./reverse-appurtenant-house";
import { appurtenantLandWithoutHouseOrBuilding } from "./reverse-appurtenant-house";
import { appurtenantLandWithoutHouseOrBuildingMessage } from "./reverse-appurtenant-house";
import { mixedUseAppurtenantCardMessage } from "./reverse-appurtenant-house";
import {
  ownershipRatioError,
  formatOwnershipPercent,
  isFractionalRatioStr,
  isOwnershipRatioBlank,
} from "./transfer-tax-api-asset-basics";
import { allowsFamilyBusinessInheritance } from "./transfer-fb-gate";
import { familyBusinessRateBasisError } from "@/lib/tax-engine/family-business-applied-rate";
import { familyBusinessShareError } from "./transfer-fb-share-basis";
import { calcGiftHouseholdFactAsked } from "./gift-household-payload";
import { giftCrisisOriginErrors } from "./gift-household-payload";
import { giftHouseholdFactErrors } from "./gift-household-payload";

/**
 * 오늘 날짜 — 로컬(KST) 기준 `YYYY-MM-DD` 문자열.
 * `toISOString()`(UTC)은 자정 부근 하루 어긋남 위험 → 로컬 연·월·일로 직접 조립.
 * 클라이언트 검증 전용이라 `new Date()` 허용 (엔진 `new Date(x)` 파싱 금지 정책과 무관).
 * validate.ts(collectStepWarnings)도 import — validate-asset.ts(leaf)에 두어 순환 import 회피.
 */
export function todayLocalISO(): string {
  const d = new Date();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${m}-${day}`;
}

// ─── ⑧ 취득가액 축 검증 — transfer-tax-validate-acquisition.ts로 분리 (800줄 정책, 재export 호환) ───
export { validateAssetAcquisition } from "./transfer-tax-validate-acquisition";
import { validateAssetAcquisition } from "./transfer-tax-validate-acquisition";
import { sameHouseholdInheritanceOrderError } from "./same-household-inheritance-order";
import { landHouseholdIssue } from "./transfer-later-land-household";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { decedentOrderBasisDate } from "./decedent-order-basis";
import { effectiveBundledSaleMode } from "@/lib/calc/bundled-sale-mode";
import { calcRentalResidenceFacts } from "./rental-residence-form-facts";

/**
 * 날짜 순서 교차 검증 — 자산 카드 실시간 인라인 경고(UI)와
 * 단계 차단(validateAssetEntry)이 공유하는 단일 진실.
 * label 없는 순수 메시지 + 고칠 입력칸(`data-field`) — 차단 경로에서는 호출부가 `${label}: ` prefix를 붙여
 * `fieldError`로 기록한다(칸 키가 없으면 오류를 눌러도 카드 맨 위로만 간다 — 계획서 `decedent-date-hint-followups.plan.md` Q-3).
 */
export function getAssetDateOrderIssue(
  a: AssetForm,
  transferDate: string | undefined,
): { message: string; field: IssueField } | null {
  // 취득일-양도일 순서 (다필지 모드 외)
  // 이월과세는 증여 등기접수일을 읽는다(④·⑧ 사건 머리와 같은 leaf · L23) — 취득일 칸이 없어 남은 `acquisitionDate` 잔재로 막다른 길을 만들지 않는다.
  const acquisitionDate = primaryAcquisitionDateOf(a);
  if (!a.parcelMode && acquisitionDate && transferDate && acquisitionDate >= transferDate)
    return a.acquisitionCause === "carryover_gift" && a.assetKind !== "general_building"
      ? { message: "증여 등기접수일은 양도일보다 이전이어야 합니다.", field: "carryover.giftRegistryDate" }
      : { message: "취득일은 양도일보다 이전이어야 합니다.", field: "acquisitionDate" };
  // 상속·증여자 취득일 순서
  // 상속개시일 = 일반건물 분리 ON이면 토지 상속개시일(`decedentOrderBasisDate` — ⑫와 같은 기준)
  const inheritedOn = decedentOrderBasisDate(
    a.assetKind === "general_building" && a.hasSeperateLandAcquisitionDate === true,
    a.acquisitionDate,
    a.landAcquisitionDate,
  );
  if (
    a.acquisitionCause === "inheritance" &&
    a.decedentAcquisitionDate &&
    inheritedOn &&
    a.decedentAcquisitionDate >= inheritedOn
  )
    return { message: "피상속인 취득일은 상속개시일보다 이전이어야 합니다.", field: "decedentAcquisitionDate" };
  if (
    a.acquisitionCause === "gift" &&
    a.donorAcquisitionDate &&
    a.acquisitionDate &&
    a.donorAcquisitionDate >= a.acquisitionDate
  )
    return { message: "증여자 취득일은 증여일보다 이전이어야 합니다.", field: "donorAcquisitionDate" };
  // §154⑧3호 동일세대 상속 통산 개시일 — 판정 메뉴 ⑧과 **같은 leaf**(E-2). 게이트는 ⑤
  // (`CompanionAcqInheritanceBlock` — 주택일 때만 동일세대 토글을 연다)와 같다.
  if (a.assetKind === "housing") {
    const cohabitation = sameHouseholdInheritanceOrderError(a);
    if (cohabitation) return { message: cohabitation, field: "decedentCohabitationHoldingStartDate" };
  }
  return null;
}

/** `getAssetDateOrderIssue`의 메시지만 — 카드 인라인 경고용. */
export function getAssetDateOrderError(a: AssetForm, transferDate: string | undefined): string | null {
  return getAssetDateOrderIssue(a, transferDate)?.message ?? null;
}

/**
 * step 0 자산 1건 전체 검증 — assetKind → 지분율 → 일괄양도 양도가액 → 취득 정보
 * → 가업상속·장기임대 특례 → 날짜 순서. 첫 오류 메시지 반환 (자산 내부 1건).
 *
 * collectStepIssues(transfer-tax-validate.ts)가 자산별로 호출해 일괄 수집한다.
 */
/**
 * 지분 분할 모드인데 축 B를 이루지 못한 묶음(지분 100%·빈칸 등) — 양도가액·기준시가·① 기본정보 칸은 화면에 없다.
 * 칸별 검사(`validateAssetEntry`)는 그 칸을 요구해 사용자가 풀 수 없으므로 지분 칸 오류만 낸다(`fractionalModeShareIssue`).
 */
export function isFractionalModeWithoutBundle(form: Pick<TransferFormData, "assets" | "assetSplitMode">): boolean {
  return form.assetSplitMode === "fractional" && form.assets.length > 1 && !isFullFractionalBundle(form.assets, form.assetSplitMode);
}

/** 그 묶음의 지분 칸 오류. 빈칸은 null — 「공유 지분율을 입력하세요」 전용 검사가 맡는다. */
export function fractionalModeShareIssue(a: AssetForm, index: number): string | null {
  if (isOwnershipRatioBlank(a)) return null;
  const message =
    ownershipRatioError(a.ownershipNumerator, a.ownershipDenominator) ??
    (isFractionalRatioStr(a.ownershipNumerator, a.ownershipDenominator) ? null : "지분 분할은 각 지분이 100% 미만이어야 합니다.");
  return message ? fieldError("ownershipNumerator", `자산 ${index + 1}: ${message}`) : null;
}

export function validateAssetEntry(
  a: AssetForm,
  index: number,
  form: TransferFormData,
  /** 자산 1의 비사업용 토지 정밀판정은 보유 상황 단계가 검사한다 — `validateAssetAcquisition` `skipNblDetailed` */
  opts: { skipNblDetailed?: boolean } = {},
): string | null {
  const label = form.assets.length === 1 ? "자산" : `자산 ${index + 1}`;

  if (!a.assetKind) return fieldError("assetKind", `${label}: 자산 유형을 선택하세요.`);
  // 지워야 할 자산이므로 다른 칸을 채우라는 안내보다 먼저 낸다.
  if (isLeftoverReplotIncrement(a, form.assets)) return fieldError("assetKind", `${label}: ${LEFTOVER_REPLOT_INCREMENT_MESSAGE}`);

  /**
   * ⑧ F-7 — 컴패니언 일반건물에 남은 **단일** 「미등기 양도」 값.
   *
   * 일반건물의 미등기(§104③)는 토지·건물 2축(`gbLandUnregistered`·`gbBuildingUnregistered`)이고,
   * route GB 분기는 그 2축만 읽는다(`bundled-split-helpers.ts` buildProperties 인자). 이 값이
   * 켜진 채 통과시키면 70%가 **조용히 빠진다**(실측 184,140,000 — 끈 것과 같다).
   * ⑤는 이 값을 켤 수 없고, 옛 기록에서만 남는다 — 안내 카드(`AssetSectionBasic.tsx`)가 해소 경로다.
   * 주 자산(index 0)은 폼-전역 값을 쓰므로 자산 값은 보지 않는다. 지분 분할(축 B)도 보지 않는다 —
   * 그 컴패니언은 ① 기본정보가 숨겨져(`CompanionAssetCard.tsx` hideInheritedSections) 안내 카드가
   * 없고, GB 축 B는 `companionAssets`를 만들지 않아(`generalBuildingShares`) 이 값이 가지도 않는다.
   */
  if (
    index > 0 &&
    a.assetKind === "general_building" &&
    a.isUnregistered &&
    !isFullFractionalBundle(form.assets, form.assetSplitMode)
  ) {
    return `${label}: 일반건물은 토지·건물의 미등기를 따로 고릅니다. 이전에 저장된 「미등기 양도」 값은 계산에 반영되지 않았으니 안내 카드에서 옮기거나 지우세요.`;
  }

  /**
   * ⑧ 소재지 — **물건 식별자**다. 엔진 계산에는 쓰이지 않지만 계산 이력의 dedup 키가
   * 이것으로 물건을 가른다. 비어 있으면 서로 다른 물건이 같은 키(`addr:|양도일`)를 갖고
   * **앞의 신고서를 덮어쓴다**(계획서 §1-1 — 실측 이력 1건).
   *
   * 지분 모드 컴패니언은 primary에서 승계된다(`mergePrimaryBasic`) — 호출부가 병합 후 넘긴다.
   */
  if (!a.addressRoad?.trim() && !a.addressJibun?.trim()) {
    return fieldError("addressJibun", `${label}: 소재지를 입력하세요. 계산 이력에서 물건을 구분하는 기준입니다.`);
  }
  /**
   * ⑧ 집합건물 세대 — 「고를 수 있었는데 안 골랐으면」 차단한다. 같은 지번의 두 세대는
   * 동·호가 없으면 **같은 키**가 된다(계획서 §1-2 실측).
   *
   * 집합건물 판별 축을 새로 만들지 않는다 — `assetKind`의 `"housing"`이 아파트와 단독주택을
   * 함께 담아 못 가른다. `AddressSearch`가 이미 세대 목록을 조회하므로 그 결과를 쓴다.
   *
   * ⚠️ `?? false` — stale sessionStorage에는 이 필드가 **없다**(undefined).
   *    없으면 「집합건물 아님」으로 본다(안전측: 동·호 미요구).
   *    memory `feedback_new_asset_field_stale_sessionstorage_guard`
   *
   * 토지(`"land"`)는 면제한다 — 필지(지번)로 특정되므로 같은 필지에 공동주택이 있어도 동·호는
   * 식별자가 아니다. 플래그가 아니라 자산 종류로 가르므로, 주택으로 주소를 고른 뒤 토지로 바꿔
   * 플래그가 남아 있어도 통과한다(계획서 `transfer-address-unit-gate-detached-house.plan.md` §5-B).
   */
  if (
    a.assetKind !== "land" &&
    (a.hasAddressUnits ?? false) &&
    !a.addressDong?.trim() &&
    !a.addressHo?.trim()
  ) {
    return fieldError("addressJibun", `${label}: 동·호를 선택하세요. 같은 지번의 다른 세대와 구분되지 않습니다.`);
  }

  // ── 양도일·취득일 정합 검증 (모든 자산 공통, 분기 진입 전) ──
  // YYYY-MM-DD 사전식 비교 = 날짜 비교 동치. 빈 값이면 skip(존재성은 분기별 검증). strict > → 당일(==) 통과.
  const today = todayLocalISO();
  // 이월과세는 증여 등기접수일(칸: `carryover.giftRegistryDate`) — 칸 없는 `acquisitionDate` 잔재로 막지 않는다 (L23).
  const acquisitionDate = primaryAcquisitionDateOf(a);
  //   일반건물은 예외다 — 건물 취득일 칸이 화면에 있고 leaf도 그 값을 먼저 읽는다.
  const readsGiftRegistry = a.acquisitionCause === "carryover_gift" && a.assetKind !== "general_building";
  const acquisitionDateField = readsGiftRegistry ? "carryover.giftRegistryDate" : "acquisitionDate";
  const acquisitionDateLabel = readsGiftRegistry ? "증여 등기접수일" : "취득일";
  //   등기접수일 ≥ 양도일은 이월과세 사건 머리(`validateCarryoverEventHead`)가 같은 칸을 지목해 막는다 — 문구를 하나로 둔다.
  if (!readsGiftRegistry && acquisitionDate && form.transferDate && acquisitionDate > form.transferDate) {
    return fieldError("acquisitionDate", `${label}: 양도일(${form.transferDate})이 취득일(${acquisitionDate})보다 빠릅니다. 취득 후에만 양도할 수 있습니다.`);
  }
  // 토지 취득일 칸이 화면에 있는 분리만 본다 — ④·⑧ 분리 검증과 같은 사본(stale 분리 입력·상속·증여 소유자 분리는 분리 없음).
  const sepEffective = normalizeBuildingCauseInputs(a).hasSeperateLandAcquisitionDate;
  if (
    sepEffective && a.landAcquisitionDate && form.transferDate &&
    a.landAcquisitionDate > form.transferDate
  ) {
    return fieldError("landAcquisitionDate", `${label}: 양도일(${form.transferDate})이 토지 취득일(${a.landAcquisitionDate})보다 빠릅니다.`);
  }
  // 취득일 미래 차단 (미래 취득은 입력 오류). 양도일<취득일 다음에 둠 — 둘 다 미래여도 모순이 먼저 잡히게.
  if (acquisitionDate && acquisitionDate > today) {
    return fieldError(acquisitionDateField, `${label}: ${acquisitionDateLabel}(${acquisitionDate})이 오늘 이후입니다. 미래 날짜는 입력할 수 없습니다.`);
  }
  if (sepEffective && a.landAcquisitionDate && a.landAcquisitionDate > today) {
    return fieldError("landAcquisitionDate", `${label}: 토지 취득일(${a.landAcquisitionDate})이 오늘 이후입니다.`);
  }

  // ⑧ §164⑨ 1호 공익수용 환산 min[] 특례 — 보상 2필드 필수 (별도 모듈, 800줄 정책)
  const exprError = validateExprValuationAsset(a, label, form.transferDate);
  if (exprError) return exprError;

  // ⑧ §164⑨ 2호 공매·경락 특례 — 공매·경락가액 필수 + N3 배타 (P4)
  const auctionError = validateAuctionAsset(a, label, form.transferDate);
  if (auctionError) return auctionError;

  // ⑧ §164⑨ 1호 주택 총액 트랙 — 보상 총액 2필드 필수 (P5)
  const housingExprError = validateHousingExprAsset(a, label, form.transferDate);
  if (housingExprError) return housingExprError;

  // ⑧ §164⑨ 1호 건물 split 토지분 트랙 — 토지분 보상 2필드 필수 + 주택 regular split 차단 (P6/D6)
  const splitLandExprError = validateSplitLandExprAsset(a, label, form.transferDate, index > 0);
  if (splitLandExprError) return splitLandExprError;

  // ⑧ landNature 필수 차단 — 토지 자산이 포함된 일괄양도 시 명시 선택 강제
  // 자동 안분 fallback 금지 원칙 준수 (부수토지/독립 나대지에 따라 세율 분기가 달라짐)
  if (a.assetKind === "land") {
    // 「같은 물건 지분 분할」(사용자 선택 — #2246)의 형제는 같은 토지의 다른 지분이다 — 저장 `assetKind`(기본값 `"housing"`)로 주택을 세지 않는다.
    //   그 묶음은 주택이 없는 토지 단건과 같은 요구다(단건 토지는 토지 성격 필수가 아니다 — 계획서 `axis-b-appurtenant-land-dead-end.plan.md` F2).
    const hasHousingInBundle = form.assetSplitMode !== "fractional" && form.assets.some(
      (other) =>
        other.assetId !== a.assetId &&
        (other.assetKind === "housing" ||
          other.assetKind === "redevelopment_apt" || // SR1225-28 — 재개발 완공 아파트도 주택
          other.assetKind === "right_to_move_in" ||
          other.assetKind === "presale_right"),
    );
    if (hasHousingInBundle && !a.landNature) {
      return fieldError("landNature", `${label}: 토지 성격(부수토지 / 독립 나대지)을 선택하세요. 주택·입주권과 함께 일괄양도하는 토지는 성격에 따라 세율이 달라집니다.`);
    }
    /**
     * G1 — 사례 28 역방향(첫 자산 주택부수토지 + 함께 양도 일반 주택 1건)은 화면에서 계산하지 않는다(⑤ 보유 상황 단계가 1세대1주택 판정
     * 입력 — 세대·주택 수·거주기간·취득 당시 조정대상지역·일시적 2주택 등 — 을 **첫 자산이 주택일 때만** 연다). 그대로 계산하면 숨은 기본값
     * (1세대 해당 · 1주택 · 조정대상지역 아님)으로 주택과 토지가 통째로 비과세된다(검토 실측: 조정대상지역 취득·거주 0 — 주택 먼저 173,646,000,
     * 토지 먼저 0). 주택을 첫 자산으로 넣으면 같은 사실을 배율 이내·초과 구분과 1세대1주택 합산 판정으로 계산한다(#17 K1 경로).
     */
    if (index === 0 && reverseAppurtenantHouseAssetId(form.assets, form.assetSplitMode) !== undefined) {
      return fieldError(
        "landNature",
        `${label}: 주택부수토지를 첫 자산으로 넣고 주택을 함께 양도하는 자산으로 넣으면 1세대1주택 판정에 필요한 세대·거주기간·조정대상지역 입력이 열리지 않아 계산할 수 없습니다. 주택을 첫 자산으로, 이 토지를 함께 양도하는 자산(주택부수토지)으로 입력하세요 — 배율 이내·초과 구분과 1세대1주택 합산 판정을 합니다(소득세법 §89①3호).`,
      );
    }
    // SR1225-29(Q-15) — 부수토지로 골랐는데 묶음에 주택도 건물도 없다(단독 · 같은 토지 지분 분할) — 주택 「본인 양도분은 토지뿐」 또는 「독립 나대지」로 안내(⑫ 짝 없음).
    if (appurtenantLandWithoutHouseOrBuilding(a, form.assets, form.assetSplitMode)) return fieldError("landNature", appurtenantLandWithoutHouseOrBuildingMessage(label));
    // SR1225-28(Q-14) — 겸용주택의 부수토지를 따로 넣은 묶음(겸용 + 부수토지 카드 · 부수토지 첫 자산 + 겸용)은 막는다(⑫ `mixedUseAppurtenantCardWire`).
    if (a.landNature === "appurtenant" && mixedUseAppurtenantCardBundle(form.assets, form.assetSplitMode)) {
      return fieldError("landNature", mixedUseAppurtenantCardMessage(label));
    }
    // SR1225-05 추가 결정 7 — 주택 + 부수토지를 함께 양도하는데 토지가 첫 자산(일반 토지 · 부수토지 + 주택 2건 등)이면 막는다.
    if (index === 0 && landFirstHouseAppurtenantBundle(form.assets, form.assetSplitMode)) {
      return fieldError("landNature", landFirstHouseAppurtenantMessage(label));
    }
    /**
     * US-34 — 조특법 §98 시리즈 감면주택의 부수토지를 별도 토지 카드로 나누면 토지분이 특례에서 빠진다(토지 카드에는 감면을 걸 수 없다 —
     * 조문 게이트 `UNSOLD_98_SERIES_HOUSING_ONLY_IDS`). 해석례는 실제 부수토지로 쓰는 부분도 특례 대상으로 본다(재산세과-861 · 재산세과-1685 ·
     * 부동산거래관리과-1097). 사용자 결정 2026-11-06 「조합 차단」 — 한 장의 주택 카드로 입력하게 안내한다(실측: 분리 시 §98의7 18,239,998 과대).
     * 2026-11-11 사용자 결정(선택지 A): §98의8·§99의2(`UNSOLD_SPONSOR_FIRST_CONTRACT_EXTRA_IDS`)도 같이 막는다 — 같은 구조(분리 시 §99의2 +34,430,000 ·
     * §98의8 +17,200,000 과대, mock 실측). 다만 위 해석례는 모두 §98의3 사건이고 이 두 조문의 부수토지 해석례는 확인하지 못했다(령 §99의2③만
     * 감면대상기존주택의 부수토지를 명문으로 포함) — 그래서 안내 문구가 «직접 해석례 미확인»을 밝힌다.
     */
    if (a.landNature === "appurtenant" && form.assetSplitMode !== "fractional") {
      const unsoldIds = new Set(
        form.assets
          .filter((o) => o.assetId !== a.assetId && o.assetKind === "housing")
          .flatMap((o) => (o.reductions ?? []).map((r) => r.type))
          .filter((t) => UNSOLD_98_SERIES_HOUSING_ONLY_IDS.has(t) || UNSOLD_SPONSOR_FIRST_CONTRACT_EXTRA_IDS.has(t)),
      );
      if (unsoldIds.size > 0) {
        const labels = [...unsoldIds].map((t) => REDUCTION_METADATA[t as keyof typeof REDUCTION_METADATA]?.uiLabel ?? t).join(" · ");
        // §98 시리즈는 해석례(재산세과-861)가 직접 근거다. §98의8·§99의2만 고른 경우 그 해석례는 §98의3 사건이라 «같은 방식으로 본다»고 밝힌다.
        const onlyExtra = [...unsoldIds].every((t) => UNSOLD_SPONSOR_FIRST_CONTRACT_EXTRA_IDS.has(t));
        const basis = onlyExtra
          ? "(§98 시리즈 해석례는 실제 주택 부수토지로 쓰는 부분도 특례 대상으로 봅니다 — 재산세과-861. 이 조문의 직접 해석례는 확인하지 못해 같은 방식으로 입력하게 합니다 — 확인 필요)"
          : "(실제 주택 부수토지로 쓰는 부분도 특례 대상 — 재산세과-861)";
        return fieldError(
          "landNature",
          `${label}: 함께 양도하는 주택에 ${labels} 특례를 선택했습니다. 그 주택의 부수토지를 별도 토지 카드로 나누면 토지분이 특례에서 빠집니다 ` +
            `${basis}. 주택과 부수토지를 한 장의 주택 카드로 입력하세요.`,
        );
      }
    }
    // Q-1 a — 주택부수토지 카드 × 다필지는 배율 이내·초과로 나눌 때 필지 목록이 양쪽에 복제된다(⑫ `refineBundleParcels`와 같은 문구).
    //   첫 자산이 부수토지인 구성은 위 역방향 차단이 받는다.
    if (index > 0 && hasHousingInBundle && a.landNature === "appurtenant" && isMultiParcelLand(a))
      return fieldError("landNature", `${label}: ${PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE}`);
    // #18 하위 1 — 부수토지로 선언한 토지는 면적이 있어야 배율 이내인지(비과세·표2 대상)와 12억 고가주택 판정 합계를 가를 수 있다.
    //   ④(`transfer-tax-api-companion-payload.ts`)가 `areaM2`로 싣는 식과 **같은 식**(양도면적 우선, 없으면 취득면적)이다 — 3중 패턴.
    if (hasHousingInBundle && a.landNature === "appurtenant") {
      const area = parseFloat(a.transferArea) || parseFloat(a.acquisitionArea) || 0;
      if (!(area > 0)) {
        return fieldError(
          "acquisitionArea",
          `${label}: 주택부수토지로 선언한 토지의 면적(㎡)을 입력하세요. 면적과 주택 정착면적으로 배율 이내인지(비과세·장기보유특별공제 표2 대상) 판정하고, 12억 고가주택 판정에도 이 토지 가액이 합산됩니다.`,
        );
      }
    }
  }

  // G2 후속 — 「토지·건물 취득일 다름」 ON인데 토지 취득일이 비면 같은 날 취득으로 조용히 계산됐다. 일반건물·겸용처럼 필수로 받는다.
  //   파트 방식 라디오·배율 초과분 검사보다 **앞**이다 — 토지 취득일이 정해져야 같은 날인지 다른 날인지(어느 방식이 정본인지) 알 수 있다.
  const separateLandDateError = validateSeparateLandDateRequired(a, label);
  if (separateLandDateError) return separateLandDateError;

  // #17 — 같은 날 취득 주택의 배율 초과분 분리 입력(기준시가 5칸) 필수. ⑤ 카드 노출·④ 전송·엔진 게이트와 같은 술어.
  // 보유 중 수평 증축 — ⑤ 칸 노출·④ 전송과 같은 술어(`footprintExtensionActive`). 분리 5칸(아래)보다 먼저 소재지·면적을 요구한다.
  const extensionError = footprintExtensionError(a, { transferDate: form.transferDate, isNonPrimary: index > 0 });
  if (extensionError) return fieldError(extensionError.field, `${label}: ${extensionError.message}`);
  const housingExcessError = validateHousingExcessSplitInputs(a, label, form.transferDate, index > 0, form.assets.length > 1);
  if (housingExcessError) return housingExcessError;

  // NBL2611-C4 — 배율 초과분 유예기간 행(영 §168의14①) 필수 입력·역순 — NBL 섹션과 같은 helper(`graceRowIssue`). 입력이 보이는 자산(⑤ `housingExcessGraceApplies`)만 막는다.
  const housingGraceError = validateHousingExcessGrace(a, label, form.transferDate);
  if (housingGraceError) return housingGraceError;

  // NBL2611-V4-HS02 — 주 자산 주택 + 함께 양도 부수토지 카드: 카드 합계가 정착면적 × 3을 넘으면 소재지 구분 필수(⑫ `refineAppurtenantCardsZone`과 같은 술어).
  if (index === 0) {
    // SR1225-05 — 부수토지 카드가 있으면 정착면적 필수(소재지 구분은 정착면적이 있어야 잰다). 「같은 물건 지분 분할」의 형제는 부수토지 카드가 아니다.
    const footprintError = form.assetSplitMode !== "fractional" ? appurtenantCardsFootprintError(a, form.assets.slice(1), label) : null;
    if (footprintError) return footprintError;
    const cardsZoneError = appurtenantCardsZoneError(a, form.assets.slice(1), label);
    if (cardsZoneError) return cardsZoneError;
  }

  // 공유 지분율 범위 — ⑤ 인라인 경고(`OwnershipRatioInput`)와 **같은 술어**를 쓴다.
  // 술어가 갈리면 「칸에는 경고가 없는데 다음을 누르면 막히는」 모순이 생긴다.
  const ownN = parseFloat(a.ownershipNumerator || "100");
  const ownD = parseFloat(a.ownershipDenominator || "100");
  const ownErr = ownershipRatioError(
    a.ownershipNumerator || "100",
    a.ownershipDenominator || "100",
  );
  if (ownErr) return fieldError("ownershipNumerator", `${label}: ${ownErr}`);

  /**
   * 단건 + 지분 모드 — **선언이 없으면** 차단한다 (R4, 2026-09-03).
   *
   * 폼 데이터만으로는 두 사용자가 **구별되지 않는다**:
   *  - 축 A(공유 소유): 물건의 60%만 내 것 → 이 1건으로 계산하는 것이 **정확**
   *  - 축 B 오입력: 100% 내 것인데 60%+40% 2회 취득 → 나머지 40%가 **통째로 누락 = 세액 과소**
   *
   * 종전에는 둘 다 막았다. 그런데 ① 기본정보는 「공유 지분율」 칸과 「100% 기준으로 입력하세요」
   * 안내를 **단건에도 렌더**한다(`AssetSectionBasic.tsx` — `splitMode !== "fractional"`).
   * 값을 넣으면 통과 경로가 없어 **dead-end**였다(memory `feedback_ui_gate_removes_sole_input_path`).
   *
   * 우회로도 성립하지 않는다. 「100/100 + 지분분 금액」으로 넣으면 **물건 전체 기준 판정**이
   * 지분분으로 내려간다 — 12억 고가주택 문턱을 가로지르는 구간에서 **전액 비과세로 오판**한다
   * (route 실측: 24억 물건 40% 지분 1세대1주택 → 정답 9,900,000원 vs 우회로 0원).
   * 지분율을 넣으면 `totalPropertyTransferPrice`(`transfer-tax-api.ts`)·부담부증여
   * `wholePropertySupplementary`가 물건 전체를 분모로 유지한다.
   *
   * ⇒ 사용자가 **스스로 축 A임을 선언**하면 통과시킨다. **자동판정은 금지**다 —
   *   판별 불가한 것을 추정하면 조용히 틀린다. E-1(`clauseADeclarationError`)과 같은 형태다.
   *
   * ⚠️ 조건의 `form.assets.length === 1`은 **유지**한다. 다자산(축 B — 지분 분할 취득)은
   *    이 게이트의 대상이 아니고, 부담부증여 × 축 B는 `transfer-tax-validate.ts`의
   *    별개 게이트(Gate-B)가 계속 막는다. 두 게이트는 서로 간섭하지 않는다.
   */
  if (form.assets.length === 1 && ownN < ownD && a.ownershipRemainderThirdParty !== "yes") {
    return `${label}: 지분 모드 자산(${formatOwnershipPercent(a.ownershipNumerator || "100", a.ownershipDenominator || "100")})은 단독으로 계산할 수 없습니다. 나머지 지분도 내 것이면 그 지분을 별도 자산으로 추가하고, 나머지가 타인 소유이면 「나머지 지분은 타인 소유」를 선택하세요. 단독 소유라면 지분율을 100%로 입력하세요.`;
  }

  // 다자산 양도가액 — 축 B(같은 물건 지분 분할, 전 자산 지분)는 양도가액이 총양도가 × ratio로
  // 자동 결정되므로 actualSalePrice·standardPriceAtTransfer 모두 검증 면제(사례 27 — 안분 키 입력 강요 차단).
  // 함께양도(다른 물건) 묶음에 지분 자산이 섞이면 그 자산도 요구한다 — 물건 전체(100%) 입력이고 ④가 지분율을 곱한다.
  // 종전에는 그 자산 하나의 ratio만 보고 면제해 route가 500(actual)·양도가액 0(apportioned)이었다(2026-10-10 실측).
  const axisBBundle = isFullFractionalBundle(form.assets, form.assetSplitMode);
  // 증환지 증가분 존재 시 양도가액 구분 기재(actual) 불가 → 양도시 기준시가 안분 강제 (Step1 토글 숨김과 일치)
  const effBundledMode = effectiveBundledSaleMode(form);
  if (form.assets.length > 1 && !axisBBundle) {
    /**
     * 🔴 부담부증여 자산은 ⑤가 **모드를 자산별로 덮어쓴다** (2026-09-07 UI 리뷰).
     *
     * 종전에는 폼-전역 모드만 봐서, 「구분 기재(actual)」에서 부담부증여 자산에도
     * 「계약서상 양도가액」을 요구했다 — 그 칸은 화면에 없고(⑤가 apportioned로 덮어씀),
     * 같은 화면은 「양도가액은 자동 산정됩니다」라고 안내한다. 값 자체도 쓰이지 않는다:
     * ④가 채무 합계를 placeholder로 넣고 엔진 STEP 0.48이 §159로 다시 계산한다.
     */
    if (effBundledMode === "actual" && !usesSelfComputedTransferPrice(a)) {
      if (!a.actualSalePrice || parseAmount(a.actualSalePrice) <= 0)
        return fieldError("actualSalePrice", `${label}: 계약서상 양도가액을 입력하세요.`);
    } else if (!stdPriceAtTransferComesFromElsewhere(a)) {
      /**
       * 🔴 부담부증여 × 일반건물·시가모드는 「양도시 기준시가」를 **다른 필드로 받는다**
       *   (`gb*` · `bgMarketValueAtTransfer`) — 공용 칸이 화면에 없으므로 요구하지 않는다.
       */
      // 증환지 증가분은 당초분(assets[0]) ㎡당 기준시가 × 증가분 면적으로 파생(live fallback) →
      // 자기 standardPriceAtTransfer 없어도 통과 (⑤·⑥·④와 **같은 leaf**, 모순 차단).
      // 건물(토지 제외) 두 칸 경로 — 안분 키 = 토지분 + 건물분(⑤ `BuildingSaleStdParts`와 같은 술어). 실지취득도 요구한다 —
      //   종전 판매 블록의 조회는 토지분만 썼다(계획서 building-std-land-only-other-paths P1·P2).
      //   비매매(증여·상속·이월과세·신축) 건물도 같은 술어다(V-5 · building-std-remaining-fixes §4 — 의제취득일 전·이월과세 C 제외 · 증여자 신축 건물은 포함 — V-10).
      const twoPartsKey = buildingStdTransferPartsError(a, label, { isNonPrimary: index > 0 });
      if (twoPartsKey) return twoPartsKey;
      // 일반건물·상가 — 키는 gb·cb 칸에서 파생한다(V-2 · 같은 계획서 §5 · 의제취득일 전 상속·증여도 — V-9 PR-B · 부담부증여는 `derivedSaleStdKind`가 뺀다).
      //   판매 블록에 키 입력 칸이 없으므로 아래 `standardPriceAtTransfer` 요구는 건너뛴다 — 빠진 gb·cb 칸·옛 키를 이 헬퍼가 지목한다.
      if (derivedSaleStdKind(a)) {
        const derivedKey = derivedSaleStdKeyError(a, label);
        if (derivedKey) return derivedKey;
      } else {
        const replotIncDerivable =
          replotIncrementStdPriceAtTransfer(a, form.assets[0]) !== undefined;
        if (!replotIncDerivable && (!a.standardPriceAtTransfer || parseAmount(a.standardPriceAtTransfer) <= 0))
          return fieldError("standardPriceAtTransfer", `${label}: 양도시 기준시가를 입력하세요.`);
      }
    }
  }

  // ⑧ 양도 주택의 양도 당시 기준시가 — 가액기준 지역 · 양도일 현재 조정대상지역(소득세법 시행령 §167의3①1호).
  //    ⑤ 칸(`SellingStdPriceField` 또는 같은 사실의 다른 칸)·④ 양도 주택 행과 같은 leaf다. 첫 자산만 — ④가 첫 자산만 싣는다.
  if (index === 0) {
    const sellingStd = sellingStdPriceIssue(a, form.transferDate);
    if (sellingStd) return fieldError(sellingStd.field, `${label}: ${sellingStd.message}`);
  }

  // ⑧ 의제취득일 전 상속·증여 상가 — ③ 환산 분모는 양도시 ㎡당 호별고시가 × (전용 + 공유)의 읽기 전용 합계다(V-9 PR-B · Q-1·Q-3 a).
  //    단건·구분 기재·함께 양도·축 B 첫 카드에서 아래 취득 검증(clause-a)보다 먼저 돈다 — clause-a는 입력 칸이 없는 `standardPriceAtTransfer`를 지목한다.
  //    축 B 둘째 이후 지분 카드는 빼고 clause-a에 맡긴다: 호별고시가는 물건 단위 칸이라 병합이 자산 1 값으로 덮고(지분 카드 입력은 효과 없음),
  //    자산 1(매매 · 실지)에는 그 칸이 없다 — 지분 카드는 PR-B 전처럼 자기 ③ 분모 칸(총액)을 받는다(⑤ `PreDeemedConversionFields` `shareCard` · 계획서 §14.8).
  const preDeemedCbKey = index > 0 && axisBBundle ? null : preDeemedCommercialStdKeyError(a, label, form.transferDate, index > 0);
  if (preDeemedCbKey) return preDeemedCbKey;

  // 자산별 취득 정보 검증 (취득일 + 취득가 + 환산 + 1990 + 신축)
  // `index > 0` = 첫 자산 아님 ⇒ §164⑦ PHD 요구 해제 (⑤ `isNonPrimaryAsset`와 같은 술어).
  /**
   * 컴패니언(다른 물건) 함께 부담부증여에서만 「채무 > 0」 판정을 **신고 단위**로 옮긴다.
   * 축 B(전 자산 지분 분할)는 물건이 하나이고 카드마다 물건 전체 채무를 입력하는 규약이라
   * 자산별 판정이 그대로 맞다 — `isFullFractionalBundle`이 두 축을 가른다.
   */
  const contractAssumedDebtTotal =
    form.assets.length > 1 &&
    !isFullFractionalBundle(form.assets, form.assetSplitMode) &&
    form.assets.some((x) => x.transferType === "burdened_gift")
      ? burdenedGiftAssumedDebtTotal(form.assets)
      : undefined;
  const acqError = validateAssetAcquisition(a, label, form.transferDate, index > 0, contractAssumedDebtTotal, form.isOneHousehold === true, isFullFractionalBundle(form.assets, form.assetSplitMode), form, opts.skipNblDetailed === true);
  if (acqError) return acqError;

  // ⑧ 결정 #38-1 — 증여받은 주택의 「증여자와 계속 같은 세대」 사실. 판정 메뉴와 같은 규칙(`giftHouseholdFactErrors`)으로 필수로 묻는다.
  //    ⑤(`CompanionAcquisitionCauseSection`)와 같은 게이트(`calcGiftHouseholdFactAsked` — 첫 자산). ④는 `form.assets[0]`만 싣는다.
  //    다건 화면(단건 마법사 임베드)도 같은 게이트다 — 다건 ④(`buildPropertyPayload`)가 같은 빌더로 싣는다(#38-3).
  if (calcGiftHouseholdFactAsked(a, { isPrimary: index === 0 })) {
    const giftFact = giftHouseholdFactErrors(a)[0];
    if (giftFact) return fieldError(giftFact.field as keyof AssetForm, `${label}: ${giftFact.message}`);
    // 위기 취득 특례 취득 경위(집행기준 104-0-10) — 증여 당시 세대. ⑤ `GiftHouseholdFactInputs`가 같은 술어(`giftCrisisOriginAsked`)로 묻는다. 미답은 막는다(「모름」은 답).
    const crisisFact = giftCrisisOriginErrors(a)[0];
    if (crisisFact) return fieldError(crisisFact.field as keyof AssetForm, `${label}: ${crisisFact.message}`);
  }

  // ⑧ §97③ 감가상각비 — 입력 가능 구조인지 · 취득가액 한도 (⑤ 게이트와 같은 술어 `depreciation-scope.ts`)
  const depreciationError = validateDepreciation(a, label, { isSingleAsset: form.assets.length === 1 });
  if (depreciationError) return depreciationError;

  // ⑧ 특수관계인 등 고가양도·저가양수 가격 조정(§96③·영 §163⑩) — ④가 첫 자산만 싣는다. ⑫·route와 같은 술어(`evaluateRelatedPartyPrice`)
  if (index === 0) {
    const relatedPartyError = validateRelatedPartyPrice(form, label);
    if (relatedPartyError) return relatedPartyError;
    // ⑧ 매수자 부담 양도소득세 합산 — 범위·미응답. ⑫·route와 같은 술어(`buyerPaidTaxIssue`)
    const buyerPaidError = validateBuyerPaidTax(form, label, buildTransferTaxRequestBody);
    if (buyerPaidError) return buyerPaidError;
  }

  // ⑧ 겸용주택 양도가액 안분 방식(계약서 구분·감정가액) — ⑤ `MixedUseSaleSplitSection`·④와 같은 범위 술어
  const mixedSaleSplitError = validateMixedSaleSplit(a, label, form);
  if (mixedSaleSplitError) return mixedSaleSplitError;

  // ⑧ 가업상속공제 §97의2④ 의제 취득가액 — 토글 ON 시 4필드 전수 입력 강제
  // 자동 안분 fallback 금지 원칙 준수 (feedback_no_silent_apportion_fallback)
  if (a.familyBusinessInheritance && !allowsFamilyBusinessInheritance(a)) {
    // ④가 이미 payload에서 떼어내지만, stale 저장소에서 복원된 입력이 화면에 보이지 않는 채
    // 남아 있을 수 있다. 「침묵 오산보다 명시 차단」 규약(A04).
    return `${label}: 가업상속공제 §97의2④는 상속으로 취득한 자산에만 적용됩니다. 취득원인을 상속으로 되돌리거나 가업상속공제 입력을 해제하세요.`;
  }
  // 겸용주택 잔재 — ④가 싣지 않는다(`sendsFamilyBusinessInheritance`). 조용히 버리지 않고 해제를 요구한다(사용자 결정 a · ⑤ 토글은 겸용이어도 끄기는 된다).
  if (a.familyBusinessInheritance && a.isMixedUseHouse) {
    return `${label}: 겸용주택은 가업상속공제 의제취득가액(§97의2④)을 지원하지 않습니다. 가업상속공제 입력을 해제하세요.`;
  }
  if (a.familyBusinessInheritance) {
    const fb = a.familyBusinessInheritance;
    if (fb.decedentAcquisitionPrice == null || parseAmount(String(fb.decedentAcquisitionPrice)) < 0)
      return `${label}: 가업상속공제 — 피상속인 취득가액을 입력하세요.`;
    if (fb.inheritanceMarketValue == null || parseAmount(String(fb.inheritanceMarketValue)) <= 0)
      return `${label}: 가업상속공제 — 상속개시일 현재 자산가액을 입력하세요.`;
    if (fb.fbDeductionAppliedRate == null || fb.fbDeductionAppliedRate < 0 || fb.fbDeductionAppliedRate > 1)
      return `${label}: 가업상속공제 — 적용률은 0~1 범위여야 합니다.`;
    // F-3 법정량(공제금액 ÷ 가업상속 재산가액) — ⑫ superRefine과 같은 술어·같은 문구
    const basisError = familyBusinessRateBasisError(fb.fbRateBasis, fb.fbDeductionAppliedRate);
    if (basisError) return `${label}: 가업상속공제 — ${basisError}`;
    if (!fb.inheritanceDate)
      return `${label}: 가업상속공제 — 상속개시일을 입력하세요.`;
    // 지분 모드(transfer-fb-share) — 금액은 물건 전체(100%) 기준이고 엔진이 지분율을 곱한다. 카드마다 자기 지분율로 판정한다.
    const fbShareError = familyBusinessShareError(a, fb);
    if (fbShareError) return `${label}: ${fbShareError}`;
  }

  // ⑧ 장기임대주택 거주주택 비과세 특례 검증 (소령 §155⑳) — 상생임대·조정 취득·§154① 단서·합가 문항은 ⑤ 카드와 같은 폼 사실(`calcRentalResidenceFacts`).
  const rf = calcRentalResidenceFacts(form, a, index);
  const rhError = validateRentalHousingException(
    a.rentalHousingException, a, index, label, form.transferDate, "full",
    rf.winWinResidenceExempt,
    rf.wasRegulatedAtAcquisition,
    undefined,
    // §161 취득 뒤 하락했다가 회복한 입력을 12억 이하에서만 연다 — 물건 양도가액은 ④가 보내는 값과 같은 단건 계약 총액이다.
    // 함께양도 묶음·부담부증여는 12억 판정가가 엔진/route에서 정해져 ⑧이 모른다 → 미전달(열지 않는다).
    // 매수자 부담세액을 더하면 매매대금이 판정가가 아니다 → 미전달.
    form.assets.length === 1 && a.transferType !== "burdened_gift" && !buyerPaidTaxOn(form) && parseAmount(form.contractTotalPrice) > 0
      ? { transferPrice: parseAmount(form.contractTotalPrice) }
      : undefined,
    rf.provisoReason,
    rf.mergeRental,
    // 계산기 카드에는 선언을 끌 칸이 없다 — 요건 미달은 막지 않고 카드의 「✗ 미충족」 표시로 안내한다(엔진은 불성립으로 계산).
    false,
  );
  if (rhError) return rhError;

  // 날짜 순서 (취득-양도·상속·증여) — 실시간 인라인 경고와 단일 진실 공유
  const dateOrder = getAssetDateOrderIssue(a, form.transferDate);
  if (dateOrder) return fieldError(dateOrder.field, `${label}: ${dateOrder.message}`);

  // ⑧ 증여·상속으로 받은 나중 부수토지의 동일세대 질문 — ⑤·④와 같은 술어.
  const land = landHouseholdIssue(a, form);
  if (land) return fieldError(land.field, `${label}: ${land.message}`);

  return null;
}

/**
 * 의제취득일(1985.1.1.) 전 상속·증여 상가의 ③ 환산 분모(양도시 기준시가) — 계획서 `docs/00-pm/building-std-pre-deemed-key.plan.md` §4.4.
 * 분모는 ③ 칸의 양도시 ㎡당 호별고시가 × round2(① 전용 + 공유)를 `withBuildingStdTotals`가 쓴 합계다(안분 키와 같은 값 · 「소득세법」 §99①1호 다목).
 * - 칸이나 저장된 합계가 하나라도 있으면: 빠진 칸·옛 총액(합계와 다른 값)을 지목한다(Q-3 a — 모드와 무관).
 * - 모두 비었으면 ③을 비교하지 않겠다는 입력일 수 있다 — clause-a가 이 자산에 양도시 기준시가를 요구할 때만(같은 함수로 판정) 그 대신 빠진 칸을 지목한다.
 * 부담부증여는 `derivedSaleStdKind`가 뺀다(시가 평가 부담부증여는 ③ 분모 칸을 종전대로 받는다).
 */
function preDeemedCommercialStdKeyError(a: AssetForm, label: string, transferDate: string | undefined, isNonPrimary: boolean): string | null {
  if (a.assetKind !== "commercial_building" || derivedSaleStdKind(a) !== "cb" || !preDeemedConversionFieldShown(a)) return null;
  const partsError = derivedSaleStdKeyError(a, label);
  if (!partsError) return null;
  if (parseAmount(a.standardPriceAtTransfer ?? "") > 0 || parseAmount(a.cbUnitPriceAtTransfer ?? "") > 0) return partsError;
  const probe = collectWithFields(() => preDeemedConversionInputError({ ...a, standardPriceAtTransfer: "" }, label, transferDate, isNonPrimary));
  return probe.result && probe.fieldOf(probe.result) === "standardPriceAtTransfer" ? partsError : null;
}

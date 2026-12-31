/**
 * UnifiedReductionPanel — 순수 기본값·토글 헬퍼 (800줄 정책 분리, 2026-06-11)
 *
 * 상태 무의존 순수 함수/상수만 보유. 패널 본체에서 import.
 */

import type { AssetReductionForm } from "@/lib/stores/calc-wizard-store";
import { REPLACEMENT_LAND_SUNSET_LABEL } from "@/lib/tax-engine/replacement-land-reduction";
import {
  REDUCTION_METADATA,
  type TransferReductionId,
  type ReductionCategory,
} from "@/lib/tax-engine/transfer-reductions";

export type StandaloneReductionType =
  | "self_farming"
  | "public_expropriation"
  | "gb_designated_land"
  | "replacement_land_comp"
  | "public_rental_land";

export const STANDALONE_LABELS: Record<StandaloneReductionType, { label: string; desc: string }> = {
  self_farming: { label: "자경농지 감면 (§69)", desc: "8년 이상 자경 (한도 1억)" },
  public_expropriation: { label: "공익사업 수용 감면 (§77)", desc: "현금 15% / 채권 20~45% (2025+ · 연간 2억)" },
  gb_designated_land: { label: "개발제한구역 매수 토지 감면 (§77의3)", desc: "40%(지정일 이전+거주) / 25%(20년 이전+거주) · 연간 2억" },
  replacement_land_comp: { label: "대토보상 과세특례 (§77의2)", desc: `대토보상분 40% 세액감면 · ${REPLACEMENT_LAND_SUNSET_LABEL}까지 · 연간 2억` },
  public_rental_land: { label: "공공매입임대주택 건설용 토지 감면 (§97의10)", desc: "15% · 2028.12.31.까지 양도 (2027.1.1. 전 양도 10%)" },
};

export function getStandaloneDefault(type: StandaloneReductionType): AssetReductionForm {
  if (type === "self_farming") {
    return { type: "self_farming", farmingYears: "0" };
  }
  if (type === "gb_designated_land") {
    return {
      type: "gb_designated_land",
      gbBranch: "in_zone",
      // 3-state 미선택 — §17(토지만)과 §20(토지등)은 대상 범위가 달라 어느 쪽도 안전한 기본값이 아니다.
      gbPurchaseRoute: "",
      gbDesignationDate: "",
      gbTriggerDate: "",
      gbReleasedDate: "",
      gbFreeEconZone: false,
      gbResided: false,
    };
  }
  if (type === "public_rental_land") return { type, prlQualified: "", prlRule: "" };
  if (type === "replacement_land_comp") {
    return {
      type: "replacement_land_comp",
      rlCashComp: "0",
      rlLandComp: "0",
    };
  }
  return {
    type: "public_expropriation",
    expropriationCash: "0",
    expropriationBond: "0",
    expropriationBondHoldingYears: "none",
    expropriationApprovalDate: "",
  };
}

/**
 * Legacy ID(자동변환 마이그레이션 전 또는 1개월 alias 기간) → 카테고리 매핑.
 * REDUCTION_METADATA에 등록되지 않은 legacy ID도 같은 카테고리 라디오 동작 시 제거되도록.
 * 사용자 결정사항 #4 (legacy 1개월 alias) 정책 준수.
 */
const LEGACY_TO_CATEGORY: Record<string, ReductionCategory> = {
  long_term_rental: "rental",
  new_housing: "new_housing",
  unsold_housing: "unsold_housing",
};

export function toggleGroupRadio(
  reductions: AssetReductionForm[],
  category: ReductionCategory,
  newId: TransferReductionId,
  alreadySelected: boolean,
): AssetReductionForm[] {
  // 1. 같은 카테고리 기존 선택 제거 (라디오 동작) — legacy ID도 포함
  const others = reductions.filter((r) => {
    const meta = REDUCTION_METADATA[r.type as TransferReductionId];
    const cat = meta?.category ?? LEGACY_TO_CATEGORY[r.type];
    return cat !== category;
  });

  // 2. 같은 항목 재클릭 시 해제 (사용자 결정사항 #5)
  if (alreadySelected) return others;

  // 3. 신규 선택 추가
  return [...others, getReductionDefault(newId)];
}

/** §97 시리즈 공통 기본값 (3-state 초기값 준수: rentIncreaseViolationMode="" / hasVacancyOverGrace=null) */
const RENTAL_COMMON_DEFAULTS = {
  registrationDate: "",
  isTaxRegistered: false,
  rentalStartDate: "",
  rentIncreaseViolationMode: "" as const,
  rentHistory: [],
  hasVacancyOverGrace: null,
  // D2-06 — 3-state. 미입력을 「계속 임대」로 읽지 않는다.
  rentalContinuesToTransfer: null,
  stdPriceAtRentalEnd: "",
  rentalEndDate: "",
  // Q10 — 안분 기준시가 override. 비우면 자산-수준 값으로 폴백한다(라우터).
  stdPriceAtAcquisition: "",
  stdPriceAtTransfer: "",
  vacancyPeriods: [],
};

export function getReductionDefault(id: TransferReductionId): AssetReductionForm {
  if (id === "new_99_3") {
    return {
      type: "new_99_3",
      contractDate993: "",
      usageApprovalDate993: "",
      standardPriceAt5Years: "",
      standardPriceAtAcquisition993: "",
      standardPriceAtTransfer993: "",
      isRecontractExcluded993: false,
      recontractUnavoidableCause993: false,
      isRedevelopedNewHouse993: false,
      previousHouseStdPrice993: "",
      exclusiveAreaSqm993: "",
      region993: "outside_speculation",
      acquisitionType993: "from_builder",
      constructionStartedBefore2003_993: "",
      houseType993: "",
      grossFloorAreaSqm993: "",
      attachedLandAreaSqm993: "",
      stdPriceFloorMet993: "",
      luxuryFacility993: "",
      firstContract993: "",
      hasOccupancyAtContract: false,
      isResident993: true,
      isHousingConstructionBusiness993: false,
    };
  }
  // ── §97 시리즈 기본값 (Phase 2, 2026-06-11) ──
  if (id === "rental_97_3") {
    return {
      type: "rental_97_3",
      ...RENTAL_COMMON_DEFAULTS,
      rentalHousingType: "long_term_private",
      region: "capital",
      officialPriceAtStart: "",
      isNationalHousingScale: false,
      clause4Grandfather: "", // PR-B — 대통령령 제29241호 부칙 §2② (미응답 = 한도 적용)
      isConvertedFromShortTerm: false,
      shortTermConversionMode: "none", // PR-C — 조특령 §97의3④ 후단
      conversionReportedDate: "",
      conversionAcceptedDate: "",
      isPrivateConstructionRental: false, // D2-07 — 확인 토글
      taxRegistrationDate: "", // 조특령 §97의3④ — 임대개시 기산의 한 축
      isInherited973: false, // V-14 — 상속 합산(조특령 §97의3④ → §97⑤3호)
      decedentRegistrationDate973: "",
      decedentRentalStartDate973: "",
      autoCancelled973: false, // 구 조특령 §97의3②2호 — 자동말소 8년 간주
      aptPurchaseAfter0711_973: "", // G-1 종전 §97의3① 괄호 — 2020.7.11. 이후 등록 신청 아파트 매입임대(미답)
    };
  }
  if (id === "rental_97_4") {
    return {
      type: "rental_97_4",
      ...RENTAL_COMMON_DEFAULTS,
      region: "capital",
      officialPriceAtStart: "",
      rental974Category: "",
      taxRegistrationDate: "", // 조특령 §97의4② — 임대개시 기산의 한 축
      isInherited974: false, // 조특령 §97⑤3호 — 상속 합산
      inheritanceDate974: "",
      decedentRegistrationDate974: "",
      decedentRentalStartDate974: "",
      isAutoCancelled974: false, // 민특법 §6⑤ 자동말소 — 임대기간 종점
      autoCancelledDate974: "",
      isVoluntaryCancelled974: false, // 민특법 §6①11호 자진말소 — 임대기간 종점 · 가목2) 단서
      voluntaryCancelledDate974: "",
      isApartment974: "", // 소령 §167의3①2호 가목2) — 아파트 양도기한
    };
  }
  if (id === "rental_97_5") {
    return {
      type: "rental_97_5",
      ...RENTAL_COMMON_DEFAULTS,
      officialPriceAtStart: "",
      region: "capital",
      isNationalHousingScale: false, // CA-01 — 확인 토글(ToggleCard 패턴, §97의3과 동일)
      clause4Grandfather: "", // PR-B — 대통령령 제29241호 부칙 §2② (미응답 = 한도 적용)
      isPurchaseRental: null, // §97의5①1호 — 3-state. 미선택을 매입임대로 읽지 않는다.
      taxRegistrationDate: "", // 조특령 §97의5③ — 임대개시 기산의 한 축
      hasDeemedRentalPeriod: false,
      deemedRentalPeriods: [],
      isInherited975: false, // V-13 — 상속 합산(조특령 §97의5③ → §97⑤3호)
      decedentRegistrationDate975: "",
      decedentRentalStartDate975: "",
    };
  }
  if (id === "rental_97_main") {
    return {
      type: "rental_97_main",
      ...RENTAL_COMMON_DEFAULTS,
      // D1-06·D1-07 — 3-state. 미입력을 충족으로 읽지 않는다.
      isMultiUnitHousing: null,
      isUnoccupiedAt1986: null,
      isUnoccupiedAtAcquisition: null,
      constructionYear: "",
      isNationalHousing: false,
      // 3-state — 미입력을 「충족」으로 읽지 않는다 (조특령 §97①)
      hasMin5RentalUnits: null,
      isCapitalAreaApartment: null, // §97① 양도기한
      belowMin5UnitsPeriods: [],
    };
  }
  if (id === "rental_97_proviso") {
    return {
      type: "rental_97_proviso",
      ...RENTAL_COMMON_DEFAULTS,
      // D1-06·D1-07 — 3-state. 미입력을 충족으로 읽지 않는다.
      isMultiUnitHousing: null,
      isUnoccupiedAt1986: null,
      isUnoccupiedAtAcquisition: null,
      constructionYear: "",
      isNationalHousing: false,
      provisoCase: undefined,
      hasMin5RentalUnits: null,
      isCapitalAreaApartment: null, // §97① 양도기한
      belowMin5UnitsPeriods: [],
    };
  }
  if (id === "rental_97_2") {
    return {
      type: "rental_97_2",
      ...RENTAL_COMMON_DEFAULTS,
      rental972Type: "",
      isNationalHousing: false,
      // §97의2는 「신축 1호 포함 2호 이상」 — §97의 5호와 다른 요건이라 필드를 나눈다
      hasNewRentalPlus2Units: null,
      isUnoccupiedAtAcquisition: null, // D1-07 — §97의2①2호
      // D9-01 — §97의2①1호 나목 (1999.8.19 이전 신축 공동주택 · 1999.8.20 현재 미입주)
      isMultiUnitHousing972: null,
      isUnoccupiedAt19990820: null,
      isCapitalAreaApartment: null, // §97의2① 양도기한
    };
  }
  // §99의4 농어촌·고향주택 (2026-06-11)
  if (id === "new_99_4_rural") {
    return {
      type: "new_99_4_rural",
      ruralHouseAcquisitionDate: "",
      ruralHouseStdPrice: "",
      isRegisteredHanok: false,
      // NH-30 — 연접 여부는 미응답으로 시작한다(⑧ 필수 · 모름 = 불성립 + 확인 필요). 기본 「아니오」로 미리 답하지 않는다.
      adjacentArea994: "",
      ruralLandAreaSqm994: "",
      ruralHouseType994: "",
      ruralHouseFloorAreaSqm994: "",
      meetsLocationRequirement: false,
    };
  }
  if (id === "new_99_4_hometown") {
    return {
      type: "new_99_4_hometown",
      ruralHouseAcquisitionDate: "",
      ruralHouseStdPrice: "",
      isRegisteredHanok: false,
      // NH-30 — 연접 여부는 미응답으로 시작한다(⑧ 필수 · 모름 = 불성립 + 확인 필요). 기본 「아니오」로 미리 답하지 않는다.
      adjacentArea994: "",
      ruralLandAreaSqm994: "",
      ruralHouseType994: "",
      ruralHouseFloorAreaSqm994: "",
      meetsLocationRequirement: false,
      meetsHometownRequirement: false,
    };
  }
  // P1 (2026-06-11): §99 신축주택 IMF 1차 — 차감형
  if (id === "new_99") {
    return {
      type: "new_99",
      isResident99: true,
      isHousingConstructionBusiness99: false,
      contractDate99: "",
      usageApprovalDate99: "",
      acquisitionType99: "from_builder",
      isNationalHousing99: false,
      standardPriceAtAcquisition99: "",
      standardPriceAt5Years99: "",
      standardPriceAtTransfer99: "",
      exclusiveAreaSqm99: "",
      houseType99: "",
      grossFloorAreaSqm99: "",
      attachedLandAreaSqm99: "",
      stdPriceFloorMet99: "",
      luxuryFacility99: "",
      firstContract99: "",
      hasOccupancyAtContract99: false,
      isRecontractExcluded99: false,
      recontractUnavoidableCause99: false,
      isRedevelopedNewHouse99: false,
      previousHouseStdPrice99: "",
    };
  }
  // P1 (2026-06-11): §98의8 준공후미분양 50% — 차감형
  if (id === "unsold_98_8") {
    return {
      type: "unsold_98_8",
      isResident988: true,
      contractDate988: "",
      acquisitionPrice988: "",
      exclusiveAreaSqm988: "",
      rentalContractDate988: "",
      rentalStartDate988: "",
      businessRegistrationDate988: "",
      rentalRegistrationDate988: "",
      rentalVacancyPeriods988: [],
      rentalEndDate988: "",
      inheritedRentalMonths988: "",
      isUnsoldAfterCompletion988: false,
      isFirstContract988: false,
      isNotRecontract988: false,
      standardPriceAtAcquisition988: "",
      standardPriceAt5Years988: "",
      standardPriceAtTransfer988: "",
    };
  }
  // P5 (2026-06-12): §98
  if (id === "unsold_98") {
    return {
      type: "unsold_98",
      isResident98: true,
      contractDate98: "",
      isNationalScale98: false,
      isOutsideSeoul98: false,
      isUnsoldConfirmed98: false,
      isNotRentalHousing98: false,
      isFirstBuyerNoOccupancy98: false,
      rentedFor5Years98: false,
      isCapitalAreaApartment: null, // §98①③ 양도기한
    };
  }
  // P4 (2026-06-12): §98의2 / §98의4
  if (id === "unsold_98_2") {
    return {
      type: "unsold_98_2",
      isResident982: true,
      contractDate982: "",
      isNonCapitalUnsold982: false,
      isFirstOrFcfsContract982: false,
      occupiedAtContract982: "",
    };
  }
  if (id === "unsold_98_4") {
    return {
      type: "unsold_98_4",
      contractDate984: "",
      isNonResidentNoPe984: false,
      isNotUnsold983House984: false,
    };
  }
  // P3 (2026-06-12): §98의3 / §98의5 / §98의6 — 하이브리드
  if (id === "unsold_98_3") {
    return {
      type: "unsold_98_3",
      residencyType983: "resident",
      houseType983: "purchased",
      contractDate983: "",
      downPaymentCompletedDate983: "",
      constructionStartDate983: "",
      usageApprovalDate983: "",
      isOutsideSeoulNotDesignated983: false,
      isOverconcentration983: "",
      landAreaSqm983: "",
      floorAreaSqm983: "",
      isUnsoldConfirmed983: false,
      isFirstContract983: false,
      isNotOccupiedAtContract983: false,
      isNotRecontract983: false,
      isNotExcludedSelfBuilt983: false,
      standardPriceAtAcquisition983: "",
      standardPriceAt5Years983: "",
      standardPriceAtTransfer983: "",
    };
  }
  if (id === "unsold_98_5") {
    return {
      type: "unsold_98_5",
      isEligibleSubject985: true,
      contractDate985: "",
      announcedPrice985: "",
      contractPrice985: "",
      isNonCapitalUnsoldAtCutoff985: false,
      isFirstContract985: false,
      isNotOccupiedAtContract985: false,
      isNotRecontract985: false,
      standardPriceAtAcquisition985: "",
      standardPriceAt5Years985: "",
      standardPriceAtTransfer985: "",
    };
  }
  if (id === "unsold_98_6") {
    return {
      type: "unsold_98_6",
      isEligibleSubject986: true,
      hoType986: "seller_rented",
      stdPriceSumAtBase986: "",
      floorAreaSqm986: "",
      isUnsoldAfterCompletion986: false,
      isFirstContract986: false,
      isNotOccupiedAfterCompletion986: false,
      isNotRecontract986: false,
      sellerRented2Years986: false,
      rentalContractDate986: "",
      rentalStartDate986: "",
      businessRegistrationDate986: "",
      rentalRegistrationDate986: "",
      rentalVacancyPeriods986: [],
      rentalEndDate986: "",
      inheritedRentalMonths986: "",
      standardPriceAtAcquisition986: "",
      standardPriceAt5Years986: "",
      standardPriceAtTransfer986: "",
    };
  }
  // P2 (2026-06-11): §98의7 9억↓ 미분양 — 하이브리드
  if (id === "unsold_98_7") {
    return {
      type: "unsold_98_7",
      isDomestic987: true,
      contractDate987: "",
      acquisitionPrice987: "",
      isUnsoldAtCutoff987: false,
      isFirstContract987: false,
      isNotOccupiedAtContract987: false,
      isNotRecontract987: false,
      standardPriceAtAcquisition987: "",
      standardPriceAt5Years987: "",
      standardPriceAtTransfer987: "",
    };
  }
  // P2 (2026-06-11): §99의2 신축·미분양·1세대1주택 — 하이브리드
  if (id === "unsold_99_2") {
    return {
      type: "unsold_99_2",
      houseType992: "new_or_unsold",
      contractDate992: "",
      usageApprovalDate992: "",
      acquisitionPrice992: "",
      exclusiveAreaSqm992: "",
      meetsHouseTypeRequirement992: false,
      isNotExcludedSelfBuilt992: false,
      meetsOneHouseSellerRequirement992: false,
      isOfficetel992: false,
      meetsOfficetelRequirement992: false,
      isNotRecontract992: false,
      hasConfirmationSeal992: false,
      standardPriceAtAcquisition992: "",
      standardPriceAt5Years992: "",
      standardPriceAtTransfer992: "",
    };
  }
  // §98의9 수도권 밖 준공후미분양 (2026-06-11)
  if (id === "unsold_98_9") {
    return {
      type: "unsold_98_9",
      unsoldHouseAcquisitionDate: "",
      unsoldHouseAcquisitionPrice: "",
      unsoldHouseExclusiveArea: "",
      isNonCapitalRegion: false,
      wasOneHouseholdAtAcquisition: false,
      meetsSellerAndContractRequirement: false,
    };
  }
  // Phase 1 stub: type만 (실제로 활성 클릭 불가하므로 도달하지 않음)
  return { type: id } as AssetReductionForm;
}

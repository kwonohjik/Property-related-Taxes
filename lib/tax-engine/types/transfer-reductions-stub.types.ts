/**
 * 양도세 감면 23개 조문 Phase 1 골격 — discriminated union stub 멤버
 *
 * 본 파일은 transfer.types.ts의 800줄 정책 준수를 위해 분리됨.
 * 23개 조문 중 신규 20개의 stub union 멤버를 정의 (자경/공익은 기존 멤버 유지).
 *
 * 본 단계는 stub — `type` 필드만 정의, 본 요건은 Phase 2~ 에서 추가.
 * 기존 long_term_rental/new_housing/unsold_housing 은 자동변환 마이그레이션
 * 완료 후 deprecated 처리 예정 (`lib/storage/migrations/`).
 *
 * 매핑: lib/tax-engine/transfer-reductions/types.ts TransferReductionId
 *      lib/tax-engine/transfer-reductions/metadata.ts REDUCTION_METADATA
 */

import type { AptTransferDeadlineExtension } from "../rental-article/rules";

/**
 * 장기임대 §97 시리즈 — Phase 2 본격 구현 공통 필드 (2026-06-11).
 * Date 필드는 route handler에서 date-coerce 적용 후 전달.
 * 상세: lib/tax-engine/transfer-reductions/types.ts Rental97EvaluationInput
 */
interface Rental97CommonFields {
  /** 지자체 임대사업자 등록일 */
  registrationDate?: Date;
  /** 임대개시일 */
  rentalStartDate?: Date;
  /** 세무서 사업자등록 여부 (소법 §168) */
  isTaxRegistered?: boolean;
  /** 임대료 5% 증액 위반 신고 (간소화 모드) */
  rentIncreaseViolated?: boolean;
  /** 계약별 임대료 이력 (정밀 모드 — 간소화보다 우선) */
  rentHistory?: { contractDate: Date; monthlyRent: number; deposit: number; contractType: "jeonse" | "monthly" | "semi_jeonse" }[];
  /** 6개월+ 공실 구간 */
  vacancyPeriods?: { startDate: Date; endDate: Date }[];
  /** 임대기간 안분용 기준시가 3점 (조특령 §97의3⑤·§97의5② — 임대개시>취득 시 필수) */
  stdPriceAtRentalStart?: number;
  /** D2-06 — 임대가 양도일까지 계속되었는가 (조특령 §97의3⑤ B·§97의5②) */
  rentalContinuesToTransfer?: boolean;
  /** D2-06 — 실제 임대기간 마지막 날의 기준시가 (원) */
  stdPriceAtRentalEnd?: number;
  /**
   * Q10 — 안분 산식 E·D의 **감면-수준 override** (조특령 §97의3⑤·§97의5②).
   * 라우터가 `?? ctx`로 자산-수준 값에 폴백하므로, 실지거래가액 모드처럼 자산-수준
   * 기준시가가 전송되지 않는 경로에서만 실질적으로 쓰인다.
   */
  stdPriceAtAcquisition?: number;
  stdPriceAtTransfer?: number;
}

/** §97 본문·단서 전용 — 조특령 §97① 5호 요건 + §97⑤4호 5호 미만 기간 (D1-01) */
interface Rental97UnitCountFields {
  /** 조특령 §97① — 임대주택 5호 이상 임대하는 거주자 (주체 요건) */
  hasMin5RentalUnits?: boolean;
  /** 조특령 §97⑤4호 — 5호 미만으로 임대한 기간 (임대기간 불산입, 유예 없음) */
  belowMin5UnitsPeriods?: { startDate: Date; endDate: Date }[];
  /** D1-06 — §97①2호 「1985.12.31 이전에 신축된 공동주택」 */
  isMultiUnitHousing?: boolean;
  /** D1-06 — §97①2호 「1986.1.1 현재 입주된 사실이 없는 주택」 */
  isUnoccupiedAt1986?: boolean;
  /** D1-07 — §97① 단서 나목 「취득 당시 입주된 사실이 없는 주택만 해당」 */
  isUnoccupiedAtAcquisition?: boolean;
  /** §97① 양도기한 — 수도권 소재 아파트 여부 */
  isCapitalAreaApartment?: boolean;
}

export type TransferReductionStub =
  // 장기임대 §97 시리즈 (rental_97_3 = 기존 long_term_rental 후속 — 정정된 ID)
  | ({ type: "rental_97_main";
      constructionYear?: number;
      isNationalHousing?: boolean;
    } & Rental97UnitCountFields & Rental97CommonFields)
  | ({ type: "rental_97_proviso";
      constructionYear?: number;
      isNationalHousing?: boolean;
      provisoCase?: "a_construction" | "b_purchase" | "c_10years";
    } & Rental97UnitCountFields & Rental97CommonFields)
  | ({ type: "rental_97_2";
      rental972Type?: "construction" | "purchase";
      isNationalHousing?: boolean;
      /** 조특령 §97의2① — 신축임대 1호 포함 2호 이상 임대 (D1-02) */
      hasNewRentalPlus2Units?: boolean;
      /** D1-07 — §97의2①2호 「취득 당시 입주된 사실이 없는 주택만 해당」 */
      isUnoccupiedAtAcquisition?: boolean;
      /** D9-01 — §97의2①1호 나목 (1999.8.19 이전 신축 공동주택 · 1999.8.20 현재 미입주) */
      isMultiUnitHousing972?: boolean;
      isUnoccupiedAt19990820?: boolean;
      /** §97의2① 양도기한 — 수도권 소재 아파트 여부 */
      isCapitalAreaApartment?: boolean;
    } & Rental97CommonFields)
  | ({ type: "rental_97_3";
      /** D2-07 — §97의3① 「민간건설임대주택」 한정 (2023.1.1 이후 등록분) */
      isPrivateConstructionRental?: boolean;
      /** @deprecated Phase 1 stub 호환 (단순 경로 입력) */
      rentalYears?: number;
      /** @deprecated Phase 1 stub 호환 */
      rentIncreaseRate?: number;
      /** 임대개시일 당시 주택+부속토지 기준시가 합계 (령 §97의3③4호 — 6억/3억 한도) */
      officialPriceAtStart?: number;
      /** 국민주택규모 이하 (령 §97의3③2호) — 사용자 확인 */
      isNationalHousingScale?: boolean;
      /** 대통령령 제29241호 부칙 §2② — 2018.9.13. 이전 주택(분양권·입주권 포함) 취득 또는 매매계약·계약금 지급을 사용자가 확인 → 6억/3억 한도 미적용 (PR-B) */
      clause4Grandfathered?: boolean;
      region?: "capital" | "non_capital";
      propertyType?: "apartment" | "non_apartment";
      rentalHousingType?: "long_term_private" | "public_support_private";
      /** 2020.7.11 이후 단기→장기 변경 신고분 (§97의3① 괄호 — 적용 제외) */
      isConvertedFromShortTerm?: boolean;
      /** 조특령 §97의3④ 후단 — 2020.7.10 이전 단기→장기 변경신고 (registrationDate = 단기 지자체 등록일) */
      shortTermConversion?: { reportedDate: Date; acceptedDate: Date };
      /** 조특령 §97의3④ → §97⑤3호 — 상속받은 임대주택의 피상속인 임대기간 (엔진 `Rental97EvaluationInput.inheritance973` · V-14) */
      inheritance973?: { inheritanceDate: Date; decedentRegistrationDate: Date; decedentRentalStartDate: Date };
      /** 구 조특령 §97의3②2호 — 민특법 §6⑤ 자동말소(종전 장기일반 아파트 매입임대) · 말소일 = rentalEndDate (엔진 `autoCancelled973`) */
      autoCancelled973?: boolean;
      /** 종전 §97의3① 괄호 — 2020.7.11. 이후 장기일반으로 등록 신청한 아파트 민간매입임대주택 (엔진 `aptPurchaseAfter0711_973` · G-1) */
      aptPurchaseAfter0711_973?: boolean;
      /** §97의3①1호 — 양도 전 임대 종료 시 실제 임대기간의 마지막 날 */
      rentalEndDate?: Date;
      /** 조특령 §97의3④ — 세무서 사업자등록일 (isTaxRegistered면 필수) */
      taxRegistrationDate?: Date;
    } & Rental97CommonFields)
  | ({ type: "rental_97_4";
      /** D2-04 — 임대개시일 당시 기준시가 합계 (소령 §167의3①2호 가목·다목 한도) */
      officialPriceAtStart?: number;
      /** D2-04 — 가목(민간매입 1호↑) / 다목(건설임대 2호↑) */
      rental974Category?: "purchase_a" | "construction_c";
      rentalHousingType4?: "long_term_private" | "public_support_private" | "public_construction" | "public_purchase";
      region?: "capital" | "non_capital";
      /** 조특령 §97의4② — 세무서 사업자등록일 (isTaxRegistered면 필수) */
      taxRegistrationDate?: Date;
      /** 조특령 §97⑤3호 준용 — 상속받은 임대주택의 피상속인 임대기간 (엔진 `Rental97EvaluationInput.inheritance974`) */
      inheritance974?: { inheritanceDate: Date; decedentRegistrationDate: Date; decedentRentalStartDate: Date };
      /** 민간임대주택에 관한 특별법 §6⑤ 자동말소일 — 임대기간 종점 (서면-2021-법규재산-1422) */
      autoCancelledDate974?: Date;
      /** 민간임대주택에 관한 특별법 §6①11호 자진말소일 — 임대기간 종점 · 가목2) 단서 사목 양도기한 (엔진 `voluntaryCancelledDate974`) */
      voluntaryCancelledDate974?: Date;
      /** 소령 §167의3①2호 가목2) — 아파트(도시형 생활주택 제외) 여부 (엔진 `Rental97EvaluationInput.isApartment974`) */
      isApartment974?: boolean;
      /** 소령 §167의3⑪ 기한 연장 사실 (엔진 `aptDeadlineExtension974`) */
      aptDeadlineExtension974?: AptTransferDeadlineExtension;
    } & Rental97CommonFields)
  | ({ type: "rental_97_5";
      /** CA-01 — §97의5①3호가 준용하는 조특령 §97의3③2호 (국민주택규모 이하) */
      isNationalHousingScale?: boolean;
      /** 대통령령 제29241호 부칙 §2② — 2018.9.13. 이전 주택(분양권·입주권 포함) 취득 또는 매매계약·계약금 지급을 사용자가 확인 → 6억/3억 한도 미적용 (PR-B) */
      clause4Grandfathered?: boolean;
      /** §97의5①2호 — 양도 전 임대 종료 시 실제 임대기간의 마지막 날 (`rentalContinuesToTransfer === false`이면 필수) */
      rentalEndDate?: Date;
      /** §97의5①1호 — 매입임대주택(매매·증여 등으로 소유권 취득) 여부. `true`만 충족 */
      isPurchaseRental?: boolean;
      /** 조특령 §97의5③ — 세무서 사업자등록일 (임대개시 기산의 한 축, isTaxRegistered면 필수) */
      taxRegistrationDate?: Date;
      /** 조특령 §97의5①2호·3호 — 수용·정비사업 간주기간 (redevelopment는 인가일~준공일 입력, 엔진이 ±6개월) */
      deemedRentalPeriods?: { reason: "expropriation" | "redevelopment"; startDate: Date; endDate: Date }[];
      /** 조특령 §97의5③ → §97⑤3호 — 상속받은 임대주택의 피상속인 임대기간 (엔진 `Rental97EvaluationInput.inheritance975` · V-13) */
      inheritance975?: { inheritanceDate: Date; decedentRegistrationDate: Date; decedentRentalStartDate: Date };
      officialPriceAtStart?: number;
      region?: "capital" | "non_capital";
    } & Rental97CommonFields)
  // 신축 §99 시리즈
  // §99 — P1 본격 구현 (2026-06-11): 차감형 본 필드 (Date — route mapper ⑭ 변환)
  | { type: "new_99";
      region?: "metropolitan" | "non_metropolitan"; // Phase 1 stub 호환
      contractDate99?: Date;
      usageApprovalDate99?: Date;
      standardPriceAtAcquisition99?: number;
      standardPriceAt5Years99?: number;
      standardPriceAtTransfer99?: number;
      exclusiveAreaSqm99?: number;
      isResident99?: boolean;
      isHousingConstructionBusiness99?: boolean;
      acquisitionType99?: "from_builder" | "self_built";
      isNationalHousing99?: boolean;
      hasOccupancyAtContract99?: boolean;
      isRecontractExcluded99?: boolean;
      recontractUnavoidableCause99?: boolean;
      isRedevelopedNewHouse99?: boolean;
      previousHouseStdPrice99?: number;
      /** 고급주택(기준일 당시 소득세법 시행령 §156) 주택 유형·단독주택 사실 (NH-02) */
      houseType99?: "apartment" | "detached";
      grossFloorAreaSqm99?: number;
      attachedLandAreaSqm99?: number;
      stdPriceFloorMet99?: "yes" | "no" | "unknown";
      luxuryFacility99?: "yes" | "no" | "unknown";
      /** (2호 · 매매) 최초 매매계약·계약금 납부자 본인 여부 — 조특법 §99①2호 (NH-03) */
      firstContract99?: "yes" | "no" | "unknown";
      /** 재개발 완공 아파트 조합원 — 기간 경과 후 사용승인 + 조합의 기간 내 잔여주택 직접 계약 사실 (조특령 §99③2호 · NH-27) */
      remainderContract99?: "yes" | "no" | "unknown"; }
  // §99의3 — Phase 2 본격 구현 (2026-05-06): 본 요건 필드 union 멤버
  | {
      type: "new_99_3";
      // Phase 1 stub 호환
      region?: "metropolitan" | "non_metropolitan";
      // Phase 2 본 요건 필드 (lib/tax-engine/transfer-reductions/new-99-3.ts New993Input 일부)
      contractDate993?: string;
      usageApprovalDate993?: string;
      standardPriceAt5Years?: number;
      standardPriceAtAcquisition993?: number;
      standardPriceAtTransfer993?: number;
      isRecontractExcluded993?: boolean;
      recontractUnavoidableCause993?: boolean;
      isRedevelopedNewHouse993?: boolean;
      previousHouseStdPrice993?: number;
      exclusiveAreaSqm993?: number;
      region993?: "outside_speculation" | "speculation";
      acquisitionType993?: "from_builder" | "self_built";
      /** (2호 · 사용승인 2003.1.1.~6.30.만) 2003.1.1. 전 착공 여부 — 법률 제6762호 부칙 §29② (NH-01) */
      constructionStartedBefore2003_993?: "yes" | "no" | "unknown";
      /** 종전 고급주택(기준일 당시 소득세법 시행령 §156) 주택 유형·단독주택 사실 — 종전 규정 적용분 (NH-02) */
      houseType993?: "apartment" | "detached";
      grossFloorAreaSqm993?: number;
      attachedLandAreaSqm993?: number;
      stdPriceFloorMet993?: "yes" | "no" | "unknown";
      luxuryFacility993?: "yes" | "no" | "unknown";
      /** (1호 · 매매) 최초 매매계약·계약금 납부자 본인 여부 — 조특법 §99의3①1호 (NH-17) */
      firstContract993?: "yes" | "no" | "unknown";
      /** 재개발 완공 아파트 조합원 — 기간 경과 후 사용승인 + 조합의 기간 내 잔여주택 직접 계약 사실 (조특령 §99의3③2호 단서 · NH-16) */
      remainderContract993?: "yes" | "no" | "unknown";
      hasOccupancyAtContract?: boolean;
      isResident993?: boolean;
      isHousingConstructionBusiness993?: boolean;
      // Round 10 (2026-05-06): PHD 환산 입력
      phdMode993?: boolean;
      phdFirstDisclosureDate993?: string;
      phdFirstDisclosurePrice993?: number;
      phdLandAreaSqm993?: number;
      phdLandPricePerSqmAtAcq993?: number;
      phdLandPricePerSqmAtFirst993?: number;
      phdBuildingStdAtAcq993?: number;
      phdBuildingStdAtFirst993?: number;
    }
  // §99의4 — Phase 2 본격 구현 (2026-06-11): 주택수 제외 본 필드 (Date — route mapper ⑭ 변환)
  | { type: "new_99_4_rural";
      /** 판정 메뉴 명부 행 id — 「어느 주택인가」 */
      houseId?: string;
      ruralHouseAcquisitionDate?: Date;
      ruralHouseStdPrice?: number;
      isRegisteredHanok?: boolean;
      /** ③ 연접 — 예/아니오/모름 (미입력 = 모름, NH-30) */
      adjacentArea994?: "yes" | "no" | "unknown";
      meetsLocationRequirement?: boolean;
      /** 종전 면적 요건 (NH-05 PR-2b — `new-99-4-size.ts`) */
      ruralLandAreaSqm994?: number;
      ruralHouseType994?: "multi_unit" | "other";
      ruralHouseAreaSqm994?: number;
      /** 명부 행 법정동코드 — ⑫ 수도권 모순 판정 전용(NH-20). 엔진 평가에는 쓰지 않는다 */
      ruralHouseRegionCode?: string; }
  | { type: "new_99_4_hometown";
      /** 판정 메뉴 명부 행 id — 「어느 주택인가」 */
      houseId?: string;
      ruralHouseAcquisitionDate?: Date;
      ruralHouseStdPrice?: number;
      isRegisteredHanok?: boolean;
      /** ③ 연접 — 예/아니오/모름 (미입력 = 모름, NH-30) */
      adjacentArea994?: "yes" | "no" | "unknown";
      meetsLocationRequirement?: boolean;
      /** 종전 면적 요건 (NH-05 PR-2b — `new-99-4-size.ts`) */
      ruralLandAreaSqm994?: number;
      ruralHouseType994?: "multi_unit" | "other";
      ruralHouseAreaSqm994?: number;
      /** 명부 행 법정동코드 — ⑫ 수도권 모순 판정 전용(NH-20). 엔진 평가에는 쓰지 않는다 */
      ruralHouseRegionCode?: string;
      meetsHometownRequirement?: boolean; }
  // 미분양 §98 시리즈 + §99의2
  // §98 — P5 본격 구현 (2026-06-12): 세율 20% 본 필드
  | { type: "unsold_98";
      contractDate98?: Date;
      isResident98?: boolean;
      isNationalScale98?: boolean;
      isOutsideSeoul98?: boolean;
      isUnsoldConfirmed98?: boolean;
      isNotRentalHousing98?: boolean;
      isFirstBuyerNoOccupancy98?: boolean;
      /** §98①③ 양도기한 — 수도권 소재 아파트 여부 */
      isCapitalAreaApartment?: boolean;
      rentedFor5Years98?: boolean; }
  // §98의2 — P4 본격 구현 (2026-06-12): 특칙 전용 본 필드
  | { type: "unsold_98_2";
      contractDate982?: Date;
      isResident982?: boolean;
      isNonCapitalUnsold982?: boolean;
      isFirstOrFcfsContract982?: boolean;
      /** 매매계약일 현재 입주 사실 3-state — "no"만 적용(US-15 · Q-1 (A)) */
      occupiedAtContract982?: "yes" | "no" | "unknown"; }
  // §98의3 — P3 본격 구현 (2026-06-12): 하이브리드 본 필드 (Date — route mapper ⑭ 변환)
  | { type: "unsold_98_3";
      residencyType983?: "resident" | "nonresident_no_pe" | "nonresident_with_pe";
      houseType983?: "purchased" | "self_built";
      contractDate983?: Date;
      /** US-21 — 계약서상 계약금 전액 완납일 (취득일 > 2010.2.11인 purchased만) */
      downPaymentCompletedDate983?: Date;
      constructionStartDate983?: Date;
      usageApprovalDate983?: Date;
      isOutsideSeoulNotDesignated983?: boolean;
      isOverconcentration983?: boolean;
      landAreaSqm983?: number;
      floorAreaSqm983?: number;
      isUnsoldConfirmed983?: boolean;
      isFirstContract983?: boolean;
      isNotOccupiedAtContract983?: boolean;
      isNotRecontract983?: boolean;
      isNotExcludedSelfBuilt983?: boolean;
      standardPriceAtAcquisition983?: number;
      standardPriceAt5Years983?: number;
      standardPriceAtTransfer983?: number; }
  // §98의4 — P4 본격 구현 (2026-06-12): 비거주자 10% 본 필드
  | { type: "unsold_98_4";
      contractDate984?: Date;
      isNonResidentNoPe984?: boolean;
      isNotUnsold983House984?: boolean; }
  // §98의5 — P3 본격 구현 (2026-06-12)
  | { type: "unsold_98_5";
      /** US-42 — 거주자 또는 국내사업장 없는 비거주자. 미제공 = true */
      isEligibleSubject985?: boolean;
      contractDate985?: Date;
      /** D2(US-58) 입주자 모집공고안에 공시된 분양가격(원) — 령 §98의4④. 화면 입력 */
      announcedPrice985?: number;
      /** D2(US-58) 매매계약서상의 매매가격(원) — 령 §98의4④. 화면 입력 */
      contractPrice985?: number;
      /** 직접 API 호환(0~100%) — 두 금액이 있으면 무시 */
      priceReductionRatePct985?: number;
      isNonCapitalUnsoldAtCutoff985?: boolean;
      isFirstContract985?: boolean;
      isNotOccupiedAtContract985?: boolean;
      isNotRecontract985?: boolean;
      standardPriceAtAcquisition985?: number;
      standardPriceAt5Years985?: number;
      standardPriceAtTransfer985?: number; }
  // §98의6 — P3 본격 구현 (2026-06-12)
  | { type: "unsold_98_6";
      hoType986?: "seller_rented" | "buyer_rented";
      /** US-42 — 거주자 또는 국내사업장 없는 비거주자. 미제공 = true */
      isEligibleSubject986?: boolean;
      stdPriceSumAtBase986?: number;
      floorAreaSqm986?: number;
      isUnsoldAfterCompletion986?: boolean;
      isFirstContract986?: boolean;
      isNotOccupiedAfterCompletion986?: boolean;
      isNotRecontract986?: boolean;
      sellerRented2Years986?: boolean;
      rentalContractDate986?: Date;
      rentalStartDate986?: Date;
      businessRegistrationDate986?: Date;
      rentalRegistrationDate986?: Date;
      rentalVacancyPeriods986?: Array<{ startDate: Date; endDate: Date }>;
      rentalEndDate986?: Date;
      inheritedRentalMonths986?: number;
      standardPriceAtAcquisition986?: number;
      standardPriceAt5Years986?: number;
      standardPriceAtTransfer986?: number; }
  // §98의7 — P2 본격 구현 (2026-06-11): 하이브리드 본 필드 (Date — route mapper ⑭ 변환)
  | { type: "unsold_98_7";
      contractDate987?: Date;
      acquisitionPrice987?: number;
      isDomestic987?: boolean;
      isUnsoldAtCutoff987?: boolean;
      isFirstContract987?: boolean;
      isNotOccupiedAtContract987?: boolean;
      isNotRecontract987?: boolean;
      standardPriceAtAcquisition987?: number;
      standardPriceAt5Years987?: number;
      standardPriceAtTransfer987?: number; }
  // §98의8 — P1 본격 구현 (2026-06-11): 차감형 50% 본 필드 (Date — route mapper ⑭ 변환)
  | { type: "unsold_98_8";
      contractDate988?: Date;
      acquisitionPrice988?: number;
      exclusiveAreaSqm988?: number;
      rentalContractDate988?: Date;
      rentalStartDate988?: Date;
      businessRegistrationDate988?: Date;
      rentalRegistrationDate988?: Date;
      rentalVacancyPeriods988?: Array<{ startDate: Date; endDate: Date }>;
      rentalEndDate988?: Date;
      inheritedRentalMonths988?: number;
      isResident988?: boolean;
      isUnsoldAfterCompletion988?: boolean;
      isFirstContract988?: boolean;
      isNotRecontract988?: boolean;
      standardPriceAtAcquisition988?: number;
      standardPriceAt5Years988?: number;
      standardPriceAtTransfer988?: number; }
  // §98의9 — Phase 2 본격 구현 (2026-06-11): 주택수 제외 본 필드 (Date — route mapper ⑭ 변환)
  | { type: "unsold_98_9";
      /** 판정 메뉴 명부 행 id — 「어느 주택인가」 */
      houseId?: string;
      unsoldHouseAcquisitionDate?: Date;
      unsoldHouseAcquisitionPrice?: number;
      unsoldHouseExclusiveArea?: number;
      isNonCapitalRegion?: boolean;
      wasOneHouseholdAtAcquisition?: boolean;
      meetsSellerAndContractRequirement?: boolean; }
  // §99의2 — P2 본격 구현 (2026-06-11): 하이브리드 본 필드 (Date — route mapper ⑭ 변환)
  | { type: "unsold_99_2";
      houseType992?: "new_or_unsold" | "self_built" | "existing_one_house";
      contractDate992?: Date;
      usageApprovalDate992?: Date;
      acquisitionPrice992?: number;
      exclusiveAreaSqm992?: number;
      meetsHouseTypeRequirement992?: boolean;
      isNotExcludedSelfBuilt992?: boolean;
      meetsOneHouseSellerRequirement992?: boolean;
      isOfficetel992?: boolean;
      meetsOfficetelRequirement992?: boolean;
      isNotRecontract992?: boolean;
      hasConfirmationSeal992?: boolean;
      standardPriceAtAcquisition992?: number;
      standardPriceAt5Years992?: number;
      standardPriceAtTransfer992?: number; };

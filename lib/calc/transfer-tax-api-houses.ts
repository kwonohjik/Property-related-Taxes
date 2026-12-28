/**
 * transfer-tax-api-houses.ts — 세대 보유 주택 목록 API 페이로드 빌더 (④⑬)
 *
 * transfer-tax-api.ts 800줄 정책 초과로 분리 (2026-06-16).
 * houses 인라인 map + 장기임대 9유형 매트릭스 18필드 게이트를 담당.
 */

import { sellingHouseStdPriceAtTransfer } from "./selling-std-price-scope";
import { parseAmount } from "@/lib/calc/number-parse";
import type { HouseEntry, RentalDeclaration } from "@/lib/stores/calc-wizard-asset-nbl";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { isHousingLike } from "./transfer-tax-api-helpers";
import { inventoryHouseApplies } from "./inventory-house-scope";
import { deriveHouseRegionFromCode } from "./house-region";
import { preDesignationContractInScope } from "./pre-designation-contract-scope";
import { rentIncreaseContractDatePayload } from "./rent-cap-contract-date-scope";
import { rentalGiftDonorPayload } from "./rental-gift-donor-scope";
import { effectiveSellingTaxIncentiveRental, taxIncentiveRentalPayload } from "./tax-incentive-rental-scope";
import { rentalPeriodDatesPayload } from "./tax-incentive-rental-scope";
import { effectiveSellingUrbanLife, sellingRentalDeclarationView } from "./tax-incentive-rental-scope";
import { aptDeadlineExtensionPayload, rentalDeclarationAptDeadlineInScope } from "./apt-deadline-extension-scope";
import { rentalDeclarationUrbanLifeQuestionInScope } from "./apt-deadline-extension-scope";
import { twoHouseExclusionStatusPayload } from "./two-house-exclusion-status";
import { dayCareUsageStatusPayload } from "./daycare-usage-status";
import { employeeHousingUsagePayload } from "./employee-housing-usage-status";
import { popDeclineAcquiredFromOther } from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import { decedentHouseholdEngineBoolean, decedentHouseholdOf } from "./decedent-household";
import { effectiveNewHouseAcquisitionDate, housesOwnedAtTransfer } from "./household-house-count";
import { effectiveBuildingCauseMix } from "./transfer-land-part-cause";
import { sellingCoInheritedPayload } from "./selling-co-inherited";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { sellingOriginalMemberHouseDate } from "./selling-house-origin-scope";
import { sellingHousePreviousDateOverride } from "./selling-house-origin-scope";
import { sellingOriginalMemberNonHouseFacts } from "./selling-house-origin-scope";
import { sellingSelfRebuildHouseDate } from "./selling-house-origin-scope";
import { sellingInheritedAsNonHouse } from "./selling-house-origin-scope";
import { inheritedAsNonHouseOf } from "./selling-house-origin-scope";
import { giftDonorHouseholdAtGiftOf } from "./gift-household-payload";
import { buildSuccessorGiftHouseholdPayload } from "./gift-household-payload";
import { sellingRedevZonePayload } from "./selling-house-12ho-9ho";
import { sellingSmallNewHousePayload } from "./selling-house-12ho-9ho";
import { SECOND_HOME_ACQ_FROM_YMD } from "@/lib/tax-engine/multi-house-surcharge-12ho";
import { secondHomeCompareQuestionOpen } from "./second-home-compare-question";
import { rentalTerminatedTypeInScope } from "./rental-terminated-type-scope";
import { rosterRentalTerminatedTypeInScope } from "./rental-terminated-type-scope";

/**
 * ④⑬ 양도 주택의 §167의3①2호 장기임대 선언 → `houseSchema` 필드.
 *
 * 명부 행 매핑(아래 `otherHouses`)과 **같은 규약**이다: 등록 경로는 `isLongTermRental`이 켜진
 * 때만, 9유형 매트릭스는 `rentalType`까지 고른 때만 싣는다. 미선언이면 `isLongTermRental: false`
 * 하나만 나가 종전과 동일하다(⑫ `isLongTermRental`은 필수 boolean이다).
 *
 * ⚠️ `acquisitionOfficialPrice`는 여기서 내보내지 않는다 — §167의10①3호(부득이)와 칸이 겹쳐
 *   호출부가 한 번에 결정한다(`sellingRentalAcquisitionPrice`).
 */
export function buildSellingRentalPayload(ltr: RentalDeclaration | undefined): object {
  if (!ltr?.isLongTermRental) return { isLongTermRental: false, isApartment: false };
  return {
    isLongTermRental: true,
    isApartment: ltr.isApartment ?? false,
    isRegisteredRental: ltr.isRegisteredRental,
    rentalRegistrationDate: ltr.rentalRegistrationDate || undefined,
    rentalRegisteredDate: ltr.rentalRegisteredDate || undefined, // V-3 「등록을 한」 경계·기산
    businessRegistrationDate: ltr.businessRegistrationDate || undefined,
    // 임대기간은 날짜로만 싣는다 — 연수(옛 기록)는 보내지 않는다(계획서 surcharge-rental-period-dates Q-3).
    ...rentalPeriodDatesPayload(ltr),
    rentalCancelledDate: ltr.rentalCancelledDate || undefined,
    // 말소 사유(§167의3①2호 단서) — 말소일이 있을 때만(⑤가 그때만 묻는다)
    rentalCancellationReason: (ltr.rentalCancelledDate && ltr.rentalCancellationReason) || undefined,
    // SR1225-18 — 말소 전 등록 유형(⑤ · ⑧과 같은 범위)
    terminatedRegistrationType: rentalTerminatedTypeInScope(ltr) ? ltr.terminatedRegistrationType : undefined,
    // S-4 — 증여자 세대(말소된 등록이 있을 때만)
    ...rentalGiftDonorPayload(ltr),
    // 가목2) 괄호 — 도시형 생활주택인 아파트는 양도기한(⑪)만 비적용. 명부 행과 같은 규약(묻는 범위에서 「예」일 때만).
    //   호출부가 3호 칸과 합친 유효 사실의 보기(`sellingRentalDeclarationView`)를 넘긴다.
    isUrbanLifeHousingApartment:
      rentalDeclarationUrbanLifeQuestionInScope(ltr) && ltr.isUrbanLifeHousingApartment === true ? true : undefined,
    ...(ltr.rentalType
      ? {
          rentalType: ltr.rentalType,
          rentIncreaseUnder5Pct: ltr.rentIncreaseUnder5Pct,
          ...rentIncreaseContractDatePayload(ltr),
          isNationalSizeHousing: ltr.isNationalSizeHousing,
          hasMinimum2Units: ltr.hasMinimum2Units,
          hasMinimum5UnitsInCity: ltr.hasMinimum5UnitsInCity,
          rentalLandArea: ltr.rentalLandArea ? parseFloat(ltr.rentalLandArea) : undefined,
          rentalTotalFloorArea: ltr.rentalTotalFloorArea
            ? parseFloat(ltr.rentalTotalFloorArea)
            : undefined,
          isConvertedToSale: ltr.isConvertedToSale,
          firstSaleContractDate: ltr.firstSaleContractDate || undefined,
          rentalStartOfficialPrice: ltr.rentalStartOfficialPrice
            ? parseInt(ltr.rentalStartOfficialPrice)
            : undefined,
          hasHalfDutyPeriodMet: ltr.hasHalfDutyPeriodMet,
          rentalCancellationDate: ltr.rentalCancellationDate || undefined,
          saMokBaseArticle: ltr.saMokBaseArticle,
          isExcluded918Rule: ltr.isExcluded918Rule,
          isExcludedAfter20200711Apt: ltr.isExcludedAfter20200711Apt,
          isExcludedShortToLongChange: ltr.isExcludedShortToLongChange,
          hasContractDepositProof: ltr.hasContractDepositProof,
          // §167의3⑪ 연장 사실 — ⑤·⑧과 같은 범위(아파트 가·나·라·마목). 범위 밖 stale 값은 싣지 않는다.
          rentalAptDeadlineExtension: rentalDeclarationAptDeadlineInScope(ltr)
            ? aptDeadlineExtensionPayload(ltr.rentalAptDeadlineExtension)
            : undefined,
        }
      : {}),
  };
}

/**
 * ④⑬ 양도 주택의 §167의3①**3호** 감면대상장기임대주택 선언 → `houseSchema` 필드.
 *
 * 🔴 종전에는 입력 경로가 없어 엔진의 3호 분기(`isTaxIncentiveRentalHousingExempt`)가 잠들어 있었다.
 * 🔑 2호 spread **뒤에** 둔다 — 2호 미선언이면 2호 빌더가 `isApartment: false`를 싣는데, 3호의
 *    아파트 사실(후단 판정 입력)이 그것을 덮어야 한다. 2호가 켜져 있으면 유효 사실이 2호 칸의 값이라
 *    덮어도 같은 값이다(`effectiveSellingTaxIncentiveRental`).
 */
export function buildSellingTaxIncentiveRentalPayload(
  se: TransferFormData["sellingHouseExclusion"],
): object {
  const eff = effectiveSellingTaxIncentiveRental(se);
  if (!eff) return {};
  // 도시형 생활주택 사실은 2호 칸과 하나다 — 3호가 묻지 않는 범위의 옛 값 대신 유효 사실(2호 spread와 같은 값)을 싣는다(V-12).
  return { ...taxIncentiveRentalPayload(eff), isApartment: eff.isApartment ?? false, isUrbanLifeHousingApartment: effectiveSellingUrbanLife(se) };
}

/** 장기임대 나·라목의 「취득 당시 기준시가」 — 부득이 3호와 칸을 겸하므로 분리했다. */
export function sellingRentalAcquisitionPrice(ltr: RentalDeclaration | undefined): number | undefined {
  if (!ltr?.isLongTermRental || !ltr.acquisitionOfficialPrice) return undefined;
  return parseInt(ltr.acquisitionOfficialPrice);
}

/**
 * ④⑬ MHS2612-MS-24 — 양도 행 `inheritedDate`(상속개시일). 상속 취득이고 D2(건물만 상속·증여 + 토지 매매)가 아니면 `inheritanceDate || acquisitionDate`.
 * 클라이언트 게이트 leaf(`surchargeHoldingStartOfPrimary`)가 같은 값을 읽는다 — `AssetForm.inheritanceDate`는 화면 칸이 없는 숨은 값이라
 * (D6 `assetFromRow`만 채운다) 따로 계산하면 엔진(상속개시일 기산)과 화면 게이트(취득일 기산)의 결론이 갈린다.
 */
export function sellingInheritedDate(primary: AssetForm): string | undefined {
  return primary.acquisitionCause === "inheritance" && !effectiveBuildingCauseMix(primary)
    ? primary.inheritanceDate || primary.acquisitionDate || undefined
    : undefined;
}

/**
 * 양도주택(selling) + 보유주택 목록 → Zod houseSchema 배열 페이로드 빌드.
 * isLongTermRental=true && rentalType 설정 시에만 9유형 18필드를 게이트.
 * sellingExclusion: 양도 주택 자체 배제 특례(2주택 이상 — 저당권·사원주택·문화재·어린이집 등) — selling 객체에 주입.
 */
export function buildHousesPayload(
  primary: AssetForm,
  houses: HouseEntry[],
  presaleRightsCount: number,
  sellingExclusion: TransferFormData["sellingHouseExclusion"] | undefined,
  /**
   * 양도일 — ① 그날 이후(같은 날 포함) 취득한 명부 행은 양도일 현재 보유 주택이 아니라 싣지 않는다
   * (`isOwnedAtTransfer` — D2). ② 공고 전 매매계약(11호) 범위 판정. 1세대1주택 판정 메뉴는
   * `sellingExclusion`을 넘기지 않으므로 ②는 그쪽에서 실리지 않는다(다주택 중과 판정 메뉴는 넘긴다 — MHS2612-MS-61). 필수: 빠뜨린 호출부를 컴파일러가 찾는다.
   */
  transferDate: string | undefined,
  /**
   * 명부가 비어도 양도 주택 행 하나는 싣는다 — 다주택 중과 판정 메뉴 전용. 판정 메뉴에서 「목록 미입력 = 없음」이라
   * 보유 주택이 양도 주택뿐인 세대도 정밀 판정(주택 수 1 · 조정대상지역)과 설명문을 받아야 한다. 계산기는 넘기지 않는다(카드 임대 호만 있는 세대는 `cardRentalHouses`).
   */
  options?: {
    includeSellingWithoutRoster?: boolean;
    /**
     * 중과 전용 행 사실(§167의3①3호 감면대상장기임대주택 칩 · ⑪ 연장 사실)을 싣지 않는다 — 1주택 판정 메뉴 본문 전용(`judgmentMenuFlags` ·
     * 2026-11 리뷰 D-13). 두 메뉴가 명부를 공유해 중과 메뉴에서 켠 미완 사실이 1주택 본문에 실려 400이 났는데, 1주택 화면에는 고칠 칸이 없고
     * 1주택 route는 이 사실을 읽지 않는다(3호 on·off 판정 결과 동일 실측).
     */
    omitSurchargeOnlyRowFacts?: boolean;
    /**
     * 행의 §155⑧ 선언 echo(`isUnavoidableOutsideCapital`)를 싣지 않는다 — 판정 메뉴의 입주권 양도 전용(2026-11 리뷰 D-66).
     * §155 특례는 일반주택을 양도할 때만 적용돼(서면-2015-부동산-1685) ⑤가 칸을 닫고 ⑧이 묻지 않는다 — 남은 선언이 ⑫ 「각각 1개씩」으로 400을 내지 않게.
     */
    omitOneHouseFactRows?: boolean;
    /**
     * MHS2612-MS-16 — 명부 행의 ⑤ 경위 질문이 열려 있는가(`rosterOriginQuestionOpen`). 넘긴 호출부(계산기 · 다주택 중과 판정 메뉴)만 원조합원 기존건물 취득일·
     * 상가 출자 표지를 싣는다 — 넘기지 않은 호출부(1주택 메뉴·다건)는 그 칸이 없어 싣지 않는다.
     */
    originQuestionOpen?: (house: HouseEntry) => boolean;
    /**
     * SR1225-10 — §155⑳ 카드의 임대 호수(`cardRentalSurchargeHouseCount`). 1 이상이면 명부와 권리가 비어도 양도 주택 행을 싣는다 — 그 호가 중과
     * 주택 수에 들어가므로 양도 주택 자신의 배제 사실이 필요하다. 1주택 판정 메뉴 · 일시적 2주택 후보 계산은 중과 축이 아니라 넘기지 않는다.
     */
    cardRentalHouses?: number;
  },
): object[] | undefined {
  const cardRentalHouses = options?.cardRentalHouses ?? 0;
  const hasMultiHouseEntries = houses.length > 0 || presaleRightsCount > 0 || cardRentalHouses > 0;
  if (!isHousingLike(primary.assetKind) || (!hasMultiHouseEntries && !options?.includeSellingWithoutRoster)) return undefined;

  // SR1225-10 — 취득 경위 질문의 「다른 주택·권리」 수(⑤·⑧ `sellingOriginHouseRows`와 같은 식). 1주택 판정 메뉴(`omitSurchargeOnlyRowFacts`)는 중과 축이 아니라 권리를 세지 않는다.
  const originHouseRows = houses.length + cardRentalHouses + (options?.omitSurchargeOnlyRowFacts ? 0 : presaleRightsCount);
  const se = sellingExclusion;
  // D2(건물 상속·증여 + 토지 매매, 계획서 §12 D2-Q3) — 영 §155②(상속주택 특례)·§167의3①7호(5년 내 상속주택 중과 배제)는
  // 건물만 상속에 적용하지 않는다(정면 해석례 없음 → 「모름 = 혜택 불성립」). 영 §154⑧3호 보유·거주 통산은 다른 경로(④ 본체·거주요건)가 보낸다.
  const d2 = !!effectiveBuildingCauseMix(primary);
  const sellingHouse = {
    id: "selling",
    // 양도 물건 regionCode에서 자동 파생 (수동 선택 폐지) — regionCode 우선·미입력 시 REGION 기본
    region: deriveHouseRegionFromCode(primary.regionCode),
    // ④⑬ 법정동코드 — 제공 시 엔진 isRegulatedByBjdCode() 정밀 판정, 미제공 시 boolean fallback
    regionCode: primary.regionCode || undefined,
    // ④⑬ SR1225-137 — 주소가 없으면 위 `region`은 사용자가 고른 값이 아니라 기본값이다. 12호 다·라목 2)의 「다른 시·군·구」를
    //   지역 구분 불일치로 확정하는 데 쓰지 않도록 표지를 싣는다(결정 Q-53 (가)). 중과 전용 사실이라 1주택 본문에는 싣지 않는다.
    ...(!primary.regionCode && !options?.omitSurchargeOnlyRowFacts ? { regionAssumed: true } : {}),
    // ④ 지정 지구 안인가 — 코드와 함께만 의미가 있다(소재 동이 지구 한정일 때)
    inDesignatedDistrict: primary.regionCode ? primary.regionInDesignatedDistrict : undefined,
    acquisitionDate: primaryAcquisitionDateOf(primary),
    // ④⑬ N-04 — 기존주택의 연장이면 헐기 전 취득일(§155④⑤ 합가 선후). 취득일보다 이른 값만 싣는다(승계조합원 준공일 대체는 제외).
    ...(() => {
      const prev = sellingHousePreviousDateOverride(primary, originHouseRows);
      return prev && prev < (primaryAcquisitionDateOf(primary) ?? "") ? { predecessorHouseAcquisitionDate: prev } : {};
    })(),
    // 양도 당시 기준시가 — 같은 사실을 모드마다 다른 칸이 받는다(§164⑦ 3시점·상속 주택 3시점). ⑤·⑧과 같은 leaf.
    officialPrice: sellingHouseStdPriceAtTransfer(primary),
    /**
     * ④⑬ §167의3①**7호** — 양도 주택 **자신**이 5년 내 상속주택이면 중과 대상에서 빠진다.
     *
     * 🔴 종전에는 `false` **하드코딩**이었다. 엔진은 D16(2026-09-18)부터 양도 주택에도 이 호를
     *    적용하는데(`multi-house-surcharge-exclusion.ts:461`), 어댑터가 사실을 싣지 않아 그 분기가
     *    **잠들어 있었다**. D16 anchor(A4·B9)는 `HouseInfo`를 직접 만드는 **엔진 leaf**라 이 배선을
     *    증명하지 못한다([[feedback_library_anchor_does_not_prove_component_uses_it]]).
     *    실측 −212,575,000(3주택) · −157,850,000(2주택) — **과다 과세** 방향이었다.
     *
     * 🔑 비과세 축은 **건드리지 않는다** — 상속주택 주택 수 제외
     *    (`transfer-inheritance-exclusion.ts:72`)와 §89② 판정(`transfer-tax-89-2-exclusion.ts:449`)은
     *    둘 다 `h.id !== sellingHouseId`로 양도 행을 **명시 제외**한다. 주택 수도 그대로다
     *    (7호는 §167의3① 본문 괄호의 불산입 대상이 아니다 — D16).
     */
    isInherited: primary.acquisitionCause === "inheritance" && !d2,
    // 위기 취득 특례 취득 경위 배제(집행기준 104-0-10) — 증여 당시 증여자 세대. 단건 본문(`buildGiftHouseholdPayload`)과 같은 술어. D2(건물만 증여·토지 매매)는 칸이 없다.
    //   SR1225-55 — 승계조합원의 입주권 증여는 재개발 카드의 「계속 같은 세대」 답(단건 본문 `buildSuccessorGiftHouseholdPayload`와 같은 술어)을 싣는다. 엔진은 배제하지 않고 확인 필요만 알린다.
    giftDonorHouseholdAtGift: d2 ? undefined : (giftDonorHouseholdAtGiftOf(primary) ?? (buildSuccessorGiftHouseholdPayload(primary).giftSameHouseholdContinuous ? "same" : undefined)),
    // 수유자 — §167의3①7호의 「제155조제2항에 해당하는 상속받은 주택」이 아니다(부동산거래관리과-307 · 조심2013중2654)
    nonHeirBequest: primary.acquisitionCause === "inheritance" && !d2 && primary.nonHeirBequest ? true : undefined,
    // ④⑬ SR1225-35 — 토지 · 상가를 상속받아 출자한 완공 주택(§155② · 7호의 상속받은 주택이 아니다). 1주택 본문에도 싣는다.
    inheritedAsNonHouse: sellingInheritedAsNonHouse(primary, originHouseRows, sellingInheritedDate(primary)),
    // ④⑬ MHS2612-COINH — 양도 주택 자신이 공동상속주택 소수지분(영 §167의3②2호)이면 중과 비적용. 3지선다 → 엔진 사실(⑤·⑧과 같은 leaf)
    ...sellingCoInheritedPayload(primary, se),
    /**
     * 기산일 fallback — **상속 자산의 취득시기가 곧 상속개시일**이다.
     *
     * 법문(실독 2026-09-22 · MST 286211) 영 §162①5호: 「**상속** 또는 증여에 의하여 취득한
     * 자산에 대하여는 그 **상속이 개시된 날** 또는 증여를 받은 날」.
     *
     * ⑧ validate는 `inheritanceDate`를 필수로 요구하지 않는다. fallback이 없으면 취득일만 적은
     * 사용자는 `isInherited: true`인데 기산일이 없어 7호가 **조용히 죽는다**(엔진은 둘 다 있어야
     * 판정한다 — `multi-house-surcharge-count.ts:442`).
     */
    inheritedDate: sellingInheritedDate(primary),
    // ④⑬ MHS2612-MS-16 — 양도 행의 12의2·구 12호 기산: 원조합원 블록의 기존주택 취득일(⑤ 블록이 열려 있을 때만 · 1주택 본문은 싣지 않는다).
    ...(options?.omitSurchargeOnlyRowFacts || !sellingOriginalMemberHouseDate(primary, originHouseRows)
      ? {}
      : { originalMemberHouseAcquisitionDate: sellingOriginalMemberHouseDate(primary, originHouseRows) }),
    // ④⑬ SR1225-144 — 자가 재건축 블록의 헐기 전 종전주택 취득일(위기 취득 판정일 전용 · 같은 게이트). 1주택 본문은 싣지 않는다.
    ...(options?.omitSurchargeOnlyRowFacts || !sellingSelfRebuildHouseDate(primary, originHouseRows)
      ? {}
      : { selfRebuildHouseAcquisitionDate: sellingSelfRebuildHouseDate(primary, originHouseRows) }),
    // ④⑬ 집행기준 104-0-9 — 상가·토지 출자 원조합원의 완공 주택(위기 취득 특례 취득 경위 배제). 기산일은 바꾸지 않는다. 1주택 본문은 중과 전용 사실이라 싣지 않는다.
    ...(options?.omitSurchargeOnlyRowFacts ? {} : sellingOriginalMemberNonHouseFacts(primary, originHouseRows)),
    // §155② 단서·순위 게이트 — 명부 행과 **같은 술어**(`passesHouseholdGate`·`passesRankingGate`).
    // 동일세대 사실은 §154⑧3호 칸을 그대로 쓴다(두 조문이 같은 질문 — 필드 주석의 실독 근거).
    decedentSameHouseholdAtInheritance:
      primary.acquisitionCause === "inheritance" && !d2
        ? primary.decedentSameHouseholdBeforeInheritance
        : undefined,
    parentalCareMergeInheritedHouse:
      primary.acquisitionCause === "inheritance" && !d2 && primary.decedentSameHouseholdBeforeInheritance
        ? primary.parentalCareMergeInheritedHouse
        : undefined,
    isRankingDisqualifiedInheritedHouse:
      primary.acquisitionCause === "inheritance" && !d2
        ? primary.isRankingDisqualifiedInheritedHouse
        : undefined,
    /**
     * ④⑬ §167의3①**2호** — 양도 주택 **자신**이 등록 장기임대주택이면 중과 대상에서 빠진다.
     *
     * 🔴 종전에는 `false` **하드코딩**이었다. 엔진은 양도 주택에도 2호를 적용하는데
     *    (`multi-house-surcharge-exclusion.ts` `isSurchargeExemptRental(sellingHouse, …)`)
     *    어댑터가 사실을 싣지 않아 그 분기가 **잠들어 있었다** — 문화유산(6호)·상속(7호)과
     *    같은 「어댑터 한 층만 끊긴 잠자는 분기」다.
     *
     * 🔑 9목 전부가 양도 주택에 성립하므로 명부 행과 **같은 필드 묶음**을 그대로 보낸다
     *    (근거: `RentalDeclaration` 주석의 법문 실독 — 사목은 문언이 「양도하는 주택」).
     */
    ...buildSellingRentalPayload(sellingRentalDeclarationView(se)),
    // ④⑬ §167의3①3호 — 위 2호 spread 뒤(아파트 사실 덮어쓰기 순서 — 함수 주석)
    ...buildSellingTaxIncentiveRentalPayload(se),
    // ④⑬ MHS2612-MS-05 — 9호 단서 3상태 · 12호 가·나목 4칸 + 아파트 여부(12호 칸이 답했을 때만). 12호 spread는 2호·3호 spread **뒤**에 둔다(앞선 `isApartment`를 덮지 않는 값만 싣는다).
    //   술어는 ⑤·⑧과 같은 leaf다 — 사실 범위만 보고 주택 수·조정대상지역·창은 엔진이 건다. `primary`는 호출부가 넘긴 세대 기준 자산이다.
    ...sellingRedevZonePayload(primary, se, transferDate),
    ...sellingSmallNewHousePayload(primary, se, transferDate),
    isOfficetel: false,
    isUnsoldHousing: false,
    // P2 양도 주택 자체 배제 특례(2주택 이상)
    isMortgageExecution: se?.isMortgageExecution,
    isEmployeeHousing: se?.isEmployeeHousing,
    freeProvisionYears:
      se?.isEmployeeHousing && se.freeProvisionYears ? parseFloat(se.freeProvisionYears) : undefined,
    // ④⑬ MHS2612-MS-23 사원용 4호 제공 상태(10년 미만일 때만) — 명부 행과 같은 leaf. 종료일은 ⑫ 검사용으로만 싣는다(엔진 미사용)
    ...employeeHousingUsagePayload(se ?? {}),
    isTaxSpecialExemption: se?.isTaxSpecialExemption,
    isCulturalHeritage: se?.isCulturalHeritage,
    isDayCareCenter: se?.isDayCareCenter,
    dayCareOperationYears:
      se?.isDayCareCenter && se.dayCareOperationYears ? parseFloat(se.dayCareOperationYears) : undefined,
    // ④⑬ 8호의2 사용 상태(종료일 · 「사용 중」 택일) — 명부 행과 같은 leaf
    ...dayCareUsageStatusPayload(se ?? {}),
    // P2 양도 주택 2주택 전용 배제 — §167의10①3호(부득이)·7호(소송)는 **양도하는 주택 자신**에도
    // 적용된다(F-16). 종전에는 이 두 호가 다른 주택 행에만 실려 입력 경로가 아예 없었다.
    isUnavoidableReason: se?.isUnavoidableReason,
    unavoidableResidenceYears:
      se?.isUnavoidableReason && se.unavoidableResidenceYears
        ? parseFloat(se.unavoidableResidenceYears)
        : undefined,
    // ④⑬ 3호·7호 기산 상태(해소일·미해소 / 확정판결일·진행 중) — ⑤·⑧·⑫와 같은 leaf
    ...twoHouseExclusionStatusPayload(se ?? {}),
    /**
     * 3호의 기준시가는 「취득 당시」다 — 양도 주택의 `officialPrice`에는 양도 당시 값이 실린다.
     *
     * ⚠️ **한 필드가 두 조문 축을 겸한다** — §167의10①3호(부득이)와 장기임대 나·라목이 둘 다
     *    「취득 당시 기준시가」를 본다. 가리키는 **사실이 같으므로** 값은 하나여야 하고, 어느
     *    칸에 적혔든 살아남아야 한다. 부득이 칸이 비어 있을 때 `undefined`로 덮으면 위 spread가
     *    실은 임대 쪽 값이 조용히 지워진다(속성 순서상 이 줄이 뒤에 온다).
     */
    acquisitionOfficialPrice:
      (se?.isUnavoidableReason && se.acquisitionOfficialPrice
        ? parseAmount(se.acquisitionOfficialPrice)
        : undefined) ?? sellingRentalAcquisitionPrice(se?.longTermRental),
    isLitigationHousing: se?.isLitigationHousing,
    /**
     * ④⑬ 공고 전 매매계약 — 영 §167의3①11호 · §167의4③5호 · §167의10①11호 · §167의11①10호.
     *
     * 🔴 종전에는 이 사실을 실을 칸이 폼·Zod·route 어디에도 없어 11호가 API 경로로 **도달 불가**였다
     *    (계획서 regulated-area-region-code-match D-2). 엔진은 장기임대 아목의 `hasContractDepositProof`
     *    (취득 계약금 「지급한」)를 11호 요건으로 읽었다(D-3) — 이제 `saleDepositReceived`만 본다.
     *
     * 범위는 ⑤·⑧과 같은 술어(`preDesignationContractInScope`). 범위 밖이거나 수령 ❌이면 계약일도 싣지 않는다.
     */
    ...(se?.saleDepositReceived &&
    se.saleContractDate &&
    preDesignationContractInScope({
      assetKind: primary.assetKind,
      transferType: primary.transferType,
      regionCode: primary.regionCode,
      regionInDesignatedDistrict: primary.regionInDesignatedDistrict,
      transferDate,
      houseRows: houses.length + cardRentalHouses,
      presaleRights: presaleRightsCount,
    })
      ? { contractDate: se.saleContractDate, saleDepositReceived: true }
      : {}),
  };

  return [
    sellingHouse,
    ...buildOtherHousesPayload(housesOwnedAtTransfer(houses, transferDate, primary.assetKind), {
      omitSurchargeOnlyRowFacts: options?.omitSurchargeOnlyRowFacts,
      omitOneHouseFactRows: options?.omitOneHouseFactRows,
      originQuestionOpen: options?.originQuestionOpen,
      // 재고주택 표지 게이트 — 거울 leaf(`inventoryCountExcludedHouseIds`)·⑤ 위젯과 같은 술어(조합원입주권 양도에는 싣지 않는다)
      inventoryApplies: inventoryHouseApplies(primary.assetKind),
    }),
  ];
}

/**
 * ④⑬ MHS2612-MS-16 — 원조합원 경위 행의 12의2·12호 기산 사실. 기존주택 취득일은 행 취득일(완공일) 이전일 때만 싣는다(엔진 leaf와 같은 술어).
 * 자가 재건축은 괄호 밖이라 싣지 않는다. 상가·토지 출자는 날짜 칸이 인가일이라 표지만 싣는다(건물 취득일 칸 없음 — P-03-V4).
 */
function originalMemberRowFacts(h: HouseEntry): {
  originalMemberHouseAcquisitionDate?: string;
  selfRebuildHouseAcquisitionDate?: string;
  originalMemberNonHouse?: true;
  originalMemberContributionUnspecified?: true;
} {
  if (h.acquisitionOrigin === "original_member_house" && h.rightAcquisitionDate && h.rightAcquisitionDate <= h.acquisitionDate) {
    return { originalMemberHouseAcquisitionDate: h.rightAcquisitionDate };
  }
  // SR1225-144 — 자가 재건축 행의 헐기 전 종전주택 취득일(위기 취득 판정일 전용 · 결정 Q-52)
  if (h.acquisitionOrigin === "self_rebuild" && h.rightAcquisitionDate && h.rightAcquisitionDate <= h.acquisitionDate) {
    return { selfRebuildHouseAcquisitionDate: h.rightAcquisitionDate };
  }
  // SR1225-56 (결정 Q-33) — 보유 행 선택지는 「상가·토지 등 출자」다 — 토지일 수도 있어 상가로 확정하지 않는다는 표지를 함께 싣는다
  if (h.acquisitionOrigin === "original_member_non_house") return { originalMemberNonHouse: true, originalMemberContributionUnspecified: true };
  return {};
}

/**
 * ④⑬ SR1225-44 (결정 Q-24 (가)) — 12호 다목 2) · 라목 2) 괄호(권리를 통해 공급하는 주택)의 비교 기준. ⑤ 경위 질문이 열린 행만 싣는다.
 * - 분양권 · 승계 입주권: 권리 취득일이 행 취득일 이전이면 그 날, 아니면(없거나 늦으면) 「모름」
 * - 상가·토지 출자 원조합원: 관리처분계획 인가일을 권리 취득일로 싣되 「모름」도 함께 — 인가일을 권리 보유 시작으로 본 직접 해석을
 *   확인하지 못해, 인가일이 후보 취득일보다 늦으면 특례 유지 + 확인 필요로 둔다. 인가일이 없으면 「모름」
 * - 주택 출자 원조합원 · 자가 재건축: 종전 주택 취득일(`predecessorHouseAcquisitionDate`)을 이미 싣는다 — 비어 있을 때만 「모름」
 * - 경위 「모름」 · 미답: 「모름」 / 일반 취득: 없음
 */
function supplyingRightRowFacts(h: HouseEntry): { supplyingRightAcquisitionDate?: string; acquiredViaRightUnconfirmed?: true } {
  const date = h.rightAcquisitionDate;
  switch (h.acquisitionOrigin) {
    case "general":
      return {};
    case "presale":
    case "successor_right":
      return date && date <= h.acquisitionDate ? { supplyingRightAcquisitionDate: date } : { acquiredViaRightUnconfirmed: true };
    case "original_member_non_house":
      return date ? { supplyingRightAcquisitionDate: date, acquiredViaRightUnconfirmed: true } : { acquiredViaRightUnconfirmed: true };
    case "original_member_house":
    case "self_rebuild":
      return date ? {} : { acquiredViaRightUnconfirmed: true };
    default:
      return { acquiredViaRightUnconfirmed: true };
  }
}

/**
 * ④⑬ SR1225-44 (결정 Q-24 (가)) — ⑤ 경위 질문이 닫힌 행(양도 주택보다 먼저 취득한 행)은 권리로 취득했는지 답할 칸이 없다.
 * 세컨드홈 후보(2026.1.1. 이후 취득)보다 늦게 취득했을 수 있는 행에만 「모름」 표지를 싣는다 — 엔진은 같은(또는 모르는) 시·군·구이고
 * 후보보다 늦게 취득한 행에서만 이 표지를 읽어 특례 유지 + 확인 필요를 낸다. 닫힌 질문에 남은 경위·날짜는 싣지 않는다(3중 패턴).
 */
function closedOriginRowRightFacts(h: HouseEntry): { acquiredViaRightUnconfirmed?: true } {
  return h.acquisitionDate > SECOND_HOME_ACQ_FROM_YMD ? { acquiredViaRightUnconfirmed: true } : {};
}

/**
 * ④⑬ SR1225-44 (결정 17) — 세컨드홈 비교 전용 칸이 열린 닫힌 행(`secondHomeCompareQuestionOpen`)의 답. 명부 행 경위(`supplyingRightRowFacts`)와 같은 규칙:
 * 일반 취득 → 없음 · 권리로 취득(기존주택 출자 원조합원·자가 재건축은 기존주택 취득일) + 그 날이 행 취득일 이전 → 그 날 ·
 * 상가·토지 출자 원조합원 → 인가일 + 「모름」(열린 경위 칸 `original_member_non_house`와 같다 — A3F-2) ·
 * 그 밖(날짜 없음·늦음 · 모름 · 미답) → 「모름」(결정 Q-24 (가)).
 * A3F-1 — 어느 답이든 `secondHomeCompareAnswerOnly`를 싣는다: 12호 비교는 닫힌 §155① 경위 칸에 남은 종전 주택 취득일(`predecessorHouseAcquisitionDate`)을 읽지 않는다.
 */
function secondHomeCompareRowFacts(h: HouseEntry): {
  secondHomeCompareAnswerOnly: true;
  supplyingRightAcquisitionDate?: string;
  acquiredViaRightUnconfirmed?: true;
} {
  const only = { secondHomeCompareAnswerOnly: true } as const;
  const date = h.secondHomeCompareRightDate;
  switch (h.secondHomeCompareRightOrigin) {
    case "general":
      return only;
    case "right":
      return date && date <= h.acquisitionDate ? { ...only, supplyingRightAcquisitionDate: date } : { ...only, acquiredViaRightUnconfirmed: true };
    case "member_non_house":
      return date ? { ...only, supplyingRightAcquisitionDate: date, acquiredViaRightUnconfirmed: true } : { ...only, acquiredViaRightUnconfirmed: true };
    default:
      return { ...only, acquiredViaRightUnconfirmed: true };
  }
}

/**
 * ④⑬ 명부(「다른 보유 주택」) 행 → Zod `houseSchema` 배열. 취득일 입력분만 싣는다.
 *
 * 🔑 단건(`buildHousesPayload`)과 다건(`multi-transfer-tax-api.ts` `buildPropertyPayload`)이
 *    **이 함수 하나**를 부른다. 종전 다건은 11필드만 손으로 옮겨 §155② 단서·순위·§155③
 *    공동상속 게이트가 빠졌고, 엔진은 그 부재를 「게이트 통과」로 읽어 상속주택을 주택 수에서
 *    무조건 뺐다(리뷰 OH-10 — 단건 과세 ↔ 다건 비과세).
 */
export function buildOtherHousesPayload(
  houses: HouseEntry[],
  /** D-13 — 1주택 판정 메뉴 본문은 중과 전용 행 사실(3호 칩 · ⑪ 연장)을 싣지 않는다(`buildHousesPayload` 옵션과 같은 값). */
  options?: {
    omitSurchargeOnlyRowFacts?: boolean;
    omitOneHouseFactRows?: boolean;
    /** MHS2612-MS-16 — `buildHousesPayload` 옵션과 같다(⑤ 경위 질문이 열린 행만 원조합원 사실을 싣는다). */
    originQuestionOpen?: (house: HouseEntry) => boolean;
    /**
     * 재고주택 표지(`isInventoryHouse`)를 싣는가 — `inventoryHouseApplies(양도 자산 종류)`. 넘기지 않으면 싣지 않는다(양도 자산을 모르는 호출부는 표지를 읽지 않는다).
     * 비과세 전용 표지 — 중과 주택 수는 엔진이 일반 행으로 센다.
     */
    inventoryApplies?: boolean;
  },
): object[] {
  return houses
    .filter((h) => h.acquisitionDate)
    .map((h) => ({
      id: h.id,
      region: h.region,
      // ④ 법정동 10자리 — 엔진 §167의3 지역기준(REGION/VALUE) 정밀 판정. houseSchema는
      // regionCode를 정확히 10자리(.length(10))만 수용 → ≠10자리는 undefined(Zod 400 회피).
      regionCode: h.regionCode?.length === 10 ? h.regionCode : undefined,
      inDesignatedDistrict: h.regionCode?.length === 10 ? h.inDesignatedDistrict : undefined,
      acquisitionDate: h.acquisitionDate,
      // ④⑬ 결정 #43 — 기존주택의 연장인 행(원조합원 기존주택·자가 재건축)의 기존주택 취득일. 취득 선후는 이 날짜로 가린다
      //   (§155① 명부 경로와 같은 술어 `effectiveNewHouseAcquisitionDate` · 엔진 §156의2⑤ `replacement-house.ts`).
      predecessorHouseAcquisitionDate:
        effectiveNewHouseAcquisitionDate(h) !== h.acquisitionDate ? effectiveNewHouseAcquisitionDate(h) : undefined,
      // ④⑬ MHS2612-MS-16 — 12의2·12호 괄호(원조합원은 기존건물 취득일부터 기산). ⑤ 경위 질문이 열린 행만 싣는다(3중) — 위 `predecessor…`와 달리
      //   표 ⑤의 중과 결론을 바꾸므로 질문이 닫힌 뒤 남은 값은 싣지 않는다. 중과 전용 사실이라 1주택 본문(`omitSurchargeOnlyRowFacts`)에도 싣지 않는다.
      //   SR1225-44 — 같은 게이트로 12호 다·라목 2) 괄호의 권리 취득일 · 「모름」 표지를 함께 싣는다.
      //   경위 질문이 닫힌 행은 경위를 모르므로 「모름」 표지만 싣는다(`closedOriginRowRightFacts`). 단 세컨드홈 후보보다 나중에 취득한 닫힌 행은
      //   세컨드홈 비교 전용 칸(결정 17 · ⑤와 같은 술어 `secondHomeCompareQuestionOpen`)의 답을 싣는다 — 칸이 닫히면 그 칸의 남은 값은 읽지 않는다.
      ...(!options?.omitSurchargeOnlyRowFacts && options?.originQuestionOpen
        ? options.originQuestionOpen(h)
          ? { ...originalMemberRowFacts(h), ...supplyingRightRowFacts(h) }
          : secondHomeCompareQuestionOpen(h, houses, false)
            ? secondHomeCompareRowFacts(h)
            : closedOriginRowRightFacts(h)
        : {}),
      officialPrice: parseInt(h.officialPrice) || 0,
      isInherited: h.isInherited,
      isLongTermRental: h.isLongTermRental,
      isApartment: h.isApartment,
      isOfficetel: h.isOfficetel,
      isUnsoldHousing: h.isUnsoldHousing,
      // ④⑬ 재고주택 표지 — 비과세 판정 주택 수에서만 뺀다(엔진 `resolveInventoryHouseExclusion`). false·게이트 밖은 키를 만들지 않는다.
      isInventoryHouse: options?.inventoryApplies && h.isInventoryHouse === true ? true : undefined,
      /**
       * ④⑬ §167의3①**6호** 국가유산주택 — **비과세 선언과 같은 칸에서 나온다**.
       *
       * 법문(실독 2026-09-22 · MST 286211): 「6. **제155조제6항제1호에 해당하는 국가유산주택**」
       * — 6호가 §155⑥1호를 **그대로 인용**한다. 그리고 §155⑥1호는 주택의 **정의**일 뿐이다
       * (「지정문화유산 … 국가등록문화유산 … 천연기념물등」). 「각각 1개씩」은 ⑥ **본문**에 있어
       * 6호로 넘어오지 않는다 ⇒ **행의 선언 그 자체가 6호의 요건 전부**다.
       *
       * 주택 수에는 **산입된다** — §167의3① 본문 괄호가 불산입으로 정한 것은 1호·12호뿐이라
       * `countEffectiveHouses`는 이 필드를 보지 않는다. 6호는 ⑩호 「유일한 일반주택」 판정
       * (`isGroupExcludable`)과 그 행 자신의 중과 배제에만 쓰인다.
       */
      isCulturalHeritage: h.oneHouseCulturalHeritage,
      // ④⑬ §155⑧ 행 echo(#16) — 판정은 세대 단위 `unavoidableOutsideCapitalHouse`가 하고, 이 값은 영 §167의10①4호가
      //   「⑧ 주택이 중과 주택 수 2채 안에 있는가」를 가리는 데만 쓴다(`multi-house-surcharge-exclusion.ts`).
      isUnavoidableOutsideCapital: options?.omitOneHouseFactRows ? undefined : h.oneHouseUnavoidableOutsideCapital,
      // ⑬ 소형신축·준공후미분양 특례 (§167의3①12가·나목)
      acquisitionPrice: parseAmount(h.acquisitionPrice || "") || undefined,
      exclusiveArea: h.exclusiveArea ? parseFloat(h.exclusiveArea) : undefined,
      isUnsoldNewHouse: h.isUnsoldNewHouse,
      completionDate: h.completionDate || undefined,
      // #2a 배우자 단독 보유 (§167의3⑨ 혼인 차감) — 양도주택(selling)은 본인 소유라 미설정
      isSpouseOwned: h.isSpouseOwned,
      // 결정 #47 — 「양도일 현재 배우자 보유」 3-state 응답. 레거시 isSpouseOwned보다 우선(엔진 `readSpouseHolding`)
      spouseHeldAtTransfer: h.spouseHeldAtTransfer,
      /**
       * §155④⑤ 합가 전 보유 쪽 — 판정 메뉴와 계산기가 같은 명부 입력(`mergeContextOf` — 합가일이 있을 때 노출)이다.
       * 계산기는 ⑧(`transfer-tax-validate-step1.ts`)이 미입력을 막고 ④가 이 값을 싣는다.
       * enum 밖 값(저장소 손상)은 싣지 않는다 — ⑫가 400을 내 판정 전체가 막히는 것보다
       * 「미입력 = 구성 판정 못 함(합가 특례 불성립 + 확인 필요)」이 안전측이다.
       */
      mergeOrigin:
        h.mergeOrigin === "seller_side" || h.mergeOrigin === "counterpart_side" || h.mergeOrigin === "second_merge_side"
          ? h.mergeOrigin
          : undefined,
      // 수유자(상속인 아닌 유증·사인증여) — isInherited=true 일 때만 전달(1주택 상속 특례만 읽는다)
      nonHeirBequest: h.isInherited && h.nonHeirBequest ? true : undefined,
      // ④⑬ SR1225-35 — 「상가·토지 등 출자」 행의 상속개시일 < 인가일(`rightAcquisitionDate`) → 상속주택 특례 불해당. 경위 질문이 닫힌 행은 싣지 않는다.
      //   1주택 본문에도 싣는다(비과세 결론이 함께 바뀐다 — `omitSurchargeOnlyRowFacts`로 막지 않는다).
      inheritedAsNonHouse:
        h.isInherited && h.acquisitionOrigin === "original_member_non_house" && (options?.originQuestionOpen?.(h) ?? true)
          ? inheritedAsNonHouseOf(h.inheritedDate || undefined, h.rightAcquisitionDate || undefined)
          : undefined,
      // 상속 5년 배제 — isInherited=true 일 때만 기산일 전달
      inheritedDate: h.isInherited ? h.inheritedDate || undefined : undefined,
      // §155③ 공동상속 (2-A2) — isInherited=true 일 때만 전달
      isCoInherited: h.isInherited ? h.isCoInherited : undefined,
      isLargestCoInheritedShareholder:
        h.isInherited && h.isCoInherited ? h.isLargestCoInheritedShareholder : undefined,
      // §155② 단서·순위 게이트 — isInherited=true 일 때만 전달. 동거봉양 예외는 동일세대일 때만.
      // 피상속인 세대는 한 칸의 3상태다(#42-2) — 별도세대·동일세대는 boolean으로, 모름·미답은 `decedentHouseholdUnconfirmed`로
      // 싣는다(엔진 게이트가 불성립으로 읽고 확인 필요를 알린다). 같은 답이 아래 §71의2① `popDeclDonorHousehold`에도 쓰인다.
      decedentSameHouseholdAtInheritance: h.isInherited ? decedentHouseholdEngineBoolean(h) : undefined,
      decedentHouseholdUnconfirmed: h.isInherited && decedentHouseholdOf(h) === "unknown" ? true : undefined,
      parentalCareMergeInheritedHouse:
        h.isInherited && h.decedentSameHouseholdAtInheritance
          ? h.parentalCareMergeInheritedHouse
          : undefined,
      // D17 재상속 — 동일세대일 때만 의미(동거봉양 예외와 같은 규약)
      reInheritedFromSeparateHousehold:
        h.isInherited && h.decedentSameHouseholdAtInheritance ? h.reInheritedFromSeparateHousehold : undefined,
      // P4 양론 C1 — 상속주택일 때만(판정 메뉴 양론 표시 전용, 판정 결론에는 쓰이지 않는다)
      inheritedGiftedToHouseholdMember: h.isInherited ? h.inheritedGiftedToHouseholdMember : undefined,
      isRankingDisqualifiedInheritedHouse: h.isInherited
        ? h.isRankingDisqualifiedInheritedHouse
        : undefined,
      // 장기임대 legacy 등록 경로 — isLongTermRental=true 일 때만 등록정보 전달
      isRegisteredRental: h.isLongTermRental ? h.isRegisteredRental : undefined,
      rentalRegistrationDate: h.isLongTermRental ? h.rentalRegistrationDate || undefined : undefined,
      rentalRegisteredDate: h.isLongTermRental ? h.rentalRegisteredDate || undefined : undefined, // V-3
      businessRegistrationDate: h.isLongTermRental ? h.businessRegistrationDate || undefined : undefined,
      // 임대기간은 날짜로만(Q-3). 3호가 켜져 있으면 아래 `taxIncentiveRentalPayload`가 같은 날짜를 다시 싣는다.
      ...(h.isLongTermRental ? rentalPeriodDatesPayload(h) : {}),
      rentalCancelledDate: h.isLongTermRental ? h.rentalCancelledDate || undefined : undefined,
      // 말소 사유(§167의3①2호 단서) — 말소일이 있을 때만(⑤가 그때만 묻는다)
      rentalCancellationReason:
        (h.isLongTermRental && h.rentalCancelledDate && h.rentalCancellationReason) || undefined,
      // SR1225-18 — 말소 전 등록 유형(⑤ · ⑧과 같은 범위)
      terminatedRegistrationType: rosterRentalTerminatedTypeInScope(h, !options?.omitSurchargeOnlyRowFacts)
        ? h.terminatedRegistrationType
        : undefined,
      // S-4 — 증여자 세대(말소된 등록이 있을 때만)
      ...rentalGiftDonorPayload(h),
      // P2 특수 배제 (2주택 전용·인구감소) — 독립 플래그, 토글 ON 시 부속값 전달
      isUnavoidableReason: h.isUnavoidableReason,
      // §167의10①3호는 「**취득 당시** 기준시가 3억 이하」다 — `officialPrice`(양도일 현재 공시된 연도 조회값)로
      // 갈음하지 않는다(F-16). 장기임대 9유형(라목)도 같은 칸을 쓰므로 그 게이트 밖에서 전달한다.
      acquisitionOfficialPrice: h.acquisitionOfficialPrice ? parseInt(h.acquisitionOfficialPrice) : undefined,
      unavoidableResidenceYears:
        h.isUnavoidableReason && h.unavoidableResidenceYears
          ? parseFloat(h.unavoidableResidenceYears)
          : undefined,
      // ④⑬ 3호·7호 기산 상태 — ⑤·⑧·⑫와 같은 leaf(「미해소·진행 중」이면 남은 날짜는 싣지 않는다)
      ...twoHouseExclusionStatusPayload(h),
      isLitigationHousing: h.isLitigationHousing,
      // ④⑬ D7 — 명부 행의 §167의3①4호·8호·8호의2. 양도 주택 매핑(`buildHousesPayload`)과 같은 변환이다.
      //   행에도 실리면 그 주택이 ⑩호 「유일한 일반주택」 판정(`isGroupExcludable`)에서 배제 주택으로 빠진다.
      isMortgageExecution: h.isMortgageExecution,
      isEmployeeHousing: h.isEmployeeHousing,
      freeProvisionYears:
        h.isEmployeeHousing && h.freeProvisionYears ? parseFloat(h.freeProvisionYears) : undefined,
      ...employeeHousingUsagePayload(h), // MHS2612-MS-23
      isDayCareCenter: h.isDayCareCenter,
      dayCareOperationYears:
        h.isDayCareCenter && h.dayCareOperationYears ? parseFloat(h.dayCareOperationYears) : undefined,
      ...dayCareUsageStatusPayload(h),
      isRedevelopmentZone: h.isRedevelopmentZone,
      isPopulationDeclineArea: h.isPopulationDeclineArea,
      populationAreaType: h.isPopulationDeclineArea ? h.populationAreaType : undefined,
      // 조특법 §71의2① 인구감소지역주택(결정 #42) — 명부에 없는 과거 사실. 키가 없으면 엔진이 「모름」으로 읽는다(불성립 + 확인 필요).
      popDeclSoleAtAcquisition: h.popDeclSoleAtAcquisition,
      popDeclAcquiredByGift: h.popDeclAcquiredByGift,
      // 피상속인·증여자 세대 — 상속·증여로 받은 행일 때만 싣는다(⑤ 위젯과 같은 술어 — 낡은 값이 남아도 엔진에 닿지 않는다).
      // 상속 행은 「상속 정보」의 피상속인 세대 한 칸에서 옮긴다(§155②와 같은 답 — 질문을 둘로 나누지 않는다). 증여 행만 이 칸이 따로 있다.
      popDeclDonorHousehold: !popDeclineAcquiredFromOther(h)
        ? undefined
        : h.isInherited
          ? decedentHouseholdOf(h)
          : h.popDeclDonorHousehold,
      popDeclPriorRight: h.popDeclPriorRight,
      popDeclPriorRightDate: h.popDeclPriorRight === "yes" ? h.popDeclPriorRightDate || undefined : undefined,
      // ④⑬ 장기임대 9유형 매트릭스 — isLongTermRental=true && rentalType 설정 시에만 전달
      ...(h.isLongTermRental && h.rentalType
        ? {
            rentalType: h.rentalType,
            rentIncreaseUnder5Pct: h.rentIncreaseUnder5Pct,
            // 부칙<제29523호> 제6조 — ⑤와 같은 범위 술어(stale 값은 싣지 않는다)
            ...rentIncreaseContractDatePayload(h),
            isNationalSizeHousing: h.isNationalSizeHousing,
            hasMinimum2Units: h.hasMinimum2Units,
            hasMinimum5UnitsInCity: h.hasMinimum5UnitsInCity,
            rentalLandArea: h.rentalLandArea ? parseFloat(h.rentalLandArea) : undefined,
            rentalTotalFloorArea: h.rentalTotalFloorArea ? parseFloat(h.rentalTotalFloorArea) : undefined,
            isConvertedToSale: h.isConvertedToSale,
            firstSaleContractDate: h.firstSaleContractDate || undefined,
            rentalStartOfficialPrice: h.rentalStartOfficialPrice
              ? parseInt(h.rentalStartOfficialPrice)
              : undefined,
            hasHalfDutyPeriodMet: h.hasHalfDutyPeriodMet,
            rentalCancellationDate: h.rentalCancellationDate || undefined,
            saMokBaseArticle: h.saMokBaseArticle,
            isExcluded918Rule: h.isExcluded918Rule,
            isExcludedAfter20200711Apt: h.isExcludedAfter20200711Apt,
            isExcludedShortToLongChange: h.isExcludedShortToLongChange,
            hasContractDepositProof: h.hasContractDepositProof,
            // 가목2) 괄호 도시형 생활주택인 아파트 — ⑤가 묻는 범위에서 「예」일 때만(3호 선언이면 아래 3호 spread가 같은 칸 값을 싣는다)
            isUrbanLifeHousingApartment:
              rentalDeclarationUrbanLifeQuestionInScope(h) && h.isUrbanLifeHousingApartment === true ? true : undefined,
            // §167의3⑪ 연장 사실 — 양도 주택 매핑과 같은 범위 술어(1주택 메뉴 본문에는 싣지 않는다 — D-13)
            rentalAptDeadlineExtension:
              !options?.omitSurchargeOnlyRowFacts && rentalDeclarationAptDeadlineInScope(h)
                ? aptDeadlineExtensionPayload(h.rentalAptDeadlineExtension)
                : undefined,
          }
        : {}),
      /**
       * ④⑬ §167의3①3호 감면대상장기임대주택 — 선언 시에만 키를 만든다. 임대기간·국민주택은 2호와
       * **같은 행 칸**이라 위 2호 매핑과 값이 같다(맨 뒤에 두어 2호 미선언이어도 실리게 한다).
       */
      ...(options?.omitSurchargeOnlyRowFacts ? {} : taxIncentiveRentalPayload(h)),
    }));
}

/**
 * D6 「이 주택을 양도 예정 주택으로 바꿔 판정」 — 양도 주택(assets[0]) ↔ 명부 행 맞바꾸기
 * (계획서 `multi-house-surcharge-judgment-menu.plan.md` §4.3 · V-6 · P9).
 *
 * 사용자 결정(2026-10-23): **주택 속성은 옮긴다**. 소재지·취득일·양도 당시 기준시가·상속 사실과, 양쪽에 같은 뜻의 칸이 있는
 * 중과 배제 사실(사원용·저당권·문화유산·어린이집·부득이·소송·장기임대·조특 감면 임대)을 서로 옮긴다.
 * 양도 행위 사실(예상 양도가액·거주기간·§155 특례 입력·§154① 단서·11호 공고 전 매매계약·한시 유예 나·다목)과
 * 한쪽에만 있는 칸은 비우고, **값이 있었던 것만** 묶음 이름으로 돌려준다(화면이 고지 — 조용히 버리지 않는다).
 *
 * 🔑 명부 행 칸의 처분은 `ROW_FIELD_DISPOSITION`이 정한다 — `satisfies Record<keyof HouseEntry, …>`라 행 칸이 새로 생기면
 *    컴파일이 실패해 처분을 정하게 만든다. 「옮김」 칸은 `swap-selling-house.test.ts`가 왕복으로 값을 확인한다.
 */
import { deriveHouseRegionFromCode } from "./house-region";
import { effectiveSellingTaxIncentiveRental } from "./tax-incentive-rental-scope";
import { effectiveSellingUrbanLife, sellingUrbanLifeAsked } from "./tax-incentive-rental-scope";
import { rentalUnitsToRosterRows } from "./rental-units-to-roster-rows";
import { sellingHouseApartmentAskedHere } from "./selling-house-12ho-9ho";
import { sellingRedevZoneFactInScope } from "./selling-house-12ho-9ho";
import { TRANSFER_RENTAL_HOUSING } from "@/lib/tax-engine/legal-codes/transfer";
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { mapSpecialHouseExclusionsToEngine } from "@/lib/api/transfer-route-multi-house";
import { rowSpecialHouseExclusions } from "./house-count-exclusion-rows";
import { isConfirmed5hoDeclaration } from "@/lib/tax-engine/surcharge-tax-incentive-house-link";
import { decedentHouseholdOf, decedentHouseholdPatch } from "./decedent-household";
import { mergeContextOf } from "./merge-house-origin";
import { mergeHouseSideOf } from "./merge-house-origin";
import { readSpouseHolding } from "@/lib/tax-engine/spouse-holding-at-transfer";
import { rosterOriginQuestionOpen } from "./roster-origin-question";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import {
  createInitialOneHouseJudgmentForm,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";
import { isRentalCardRowId } from "./rental-card-row-id";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry, RentalDeclaration, TaxIncentiveRentalFacts } from "@/lib/stores/calc-wizard-asset-nbl";

type SellingExclusion = NonNullable<OneHouseJudgmentFormData["sellingHouseExclusion"]>;

/**
 * 「값은 옮기되 값이 조건에 맞을 때만 그 라벨로 고지」 — 표 안에 손으로 쓴 고지 줄을 두지 않기 위한 처분이다.
 * 예: 9호 단서 「모름」은 행 칩에 자리가 없어 비우고 고지한다(MHS2612-MS-05).
 */
interface ConditionalNotice { carried: true; noticeWhen: (v: unknown) => boolean; label: string }

/**
 * 「옮김」 — 아래 두 변환 함수가 상대편 칸으로 옮긴다. 문자열은 비울 때 고지할 묶음 이름이다.
 * `null`은 값은 다른 칸으로 뜻이 옮겨지거나 화면 상태라 고지하지 않는다(MHS2612-MS-50 · MS-71).
 */
type Disposition = "carried" | string | null | ConditionalNotice;

const RENTAL_KEYS = [
  "isLongTermRental", "isApartment", "isRegisteredRental", "rentalRegistrationDate", "rentalRegisteredDate", "businessRegistrationDate", "rentalPeriodYears",
  "rentalStartDate", "rentalEndDate", "isInheritedRental", "decedentRentalMonths",
  "decedentBusinessRegistrationDate", "decedentRentalRegistrationDate", "decedentRentalRegisteredDate",
  "rentalCancelledDate", "rentalCancellationReason", "terminatedRegistrationType", "rentalGiftDonorHousehold", "rentalType", "rentIncreaseUnder5Pct", "rentIncreaseContractDate",
  "isNationalSizeHousing", "hasMinimum2Units", "hasMinimum5UnitsInCity", "rentalLandArea", "rentalTotalFloorArea", "isConvertedToSale",
  "firstSaleContractDate", "acquisitionOfficialPrice", "rentalStartOfficialPrice", "hasHalfDutyPeriodMet",
  "rentalCancellationDate", "saMokBaseArticle", "isExcluded918Rule", "isExcludedAfter20200711Apt", "isExcludedShortToLongChange",
  "hasContractDepositProof", "rentalAptDeadlineExtension",
  // 가목2) 괄호 도시형 생활주택인 아파트 — 명부 행은 2호·3호가 한 칸, 양도 주택은 3호 칸과 합친 유효 사실(V-12)
  "isUrbanLifeHousingApartment",
] as const satisfies readonly (keyof RentalDeclaration)[];

const TAX_INCENTIVE_KEYS = [
  "isTaxIncentiveRental", "isTaxIncentiveRentalPurchase", "taxIncentiveRentalRegistrationType", "isUrbanLifeHousingApartment",
  "taxIncentiveRentalAptDeadlineExtension", "rentalPeriodYears", "rentalStartDate", "rentalEndDate", "isNationalSizeHousing", "isApartment",
] as const satisfies readonly (keyof TaxIncentiveRentalFacts)[];

/** 양쪽에 같은 이름·같은 뜻으로 있는 중과 배제 사실(§167의3①4·8·8의2호 · §167의10①3·7호) */
export const SAME_NAME_EXCLUSION_KEYS = [
  "isMortgageExecution", "isEmployeeHousing", "freeProvisionYears", "employeeHousingInUse", "employeeHousingEndDate", "isDayCareCenter", "dayCareOperationYears", "dayCareEndDate",
  "dayCareInUse", "isUnavoidableReason", "unavoidableResidenceYears", "unavoidableReasonResolvedDate", "unavoidableReasonUnresolved",
  "acquisitionOfficialPrice", "isLitigationHousing", "litigationAcquisitionDate", "litigationPending",
] as const satisfies readonly (keyof SellingExclusion & keyof HouseEntry)[];

/** MHS2612-MS-05 12호 가·나목 4칸 — 양도 주택 칸과 행이 같은 이름·같은 뜻이다. 행 → 양도는 값이 하나라도 있으면 토글을 켜고, 양도 → 행은 토글이 켜졌을 때만 옮긴다. */
export const SMALL_NEW_HOUSE_KEYS = [
  "acquisitionPrice", "exclusiveArea", "completionDate", "isUnsoldNewHouse",
] as const satisfies readonly (keyof SellingExclusion & keyof HouseEntry)[];

const ADDRESS_KEYS = [
  "addressRoad", "addressJibun", "buildingName", "addressDetail", "addressDong", "addressHo", "longitude", "latitude",
] as const satisfies readonly (keyof AssetForm & keyof HouseEntry)[];

const INHERITED_FACTS = "상속 주택 세부(재상속·증여 사실)"; // MHS2612-MS-50
const RURAL = "농어촌주택 사실(§155⑦)";
const OUTSIDE_CAPITAL = "수도권 밖 부득이 취득 사실(§155⑧)";
const RIGHT_ORIGIN = "신규 주택 취득 경위(§155① — 분양권·입주권·재건축)";
const POP_DECLINE = "인구감소지역 사실";
/** SR1225-44 (결정 17) — 세컨드홈 비교 전용 칸. 양도 주택에는 칸이 없다 */
const SECOND_HOME_COMPARE = "세컨드홈 비교용 권리 취득 사실(§167의3①12호 다·라목 2))";
/** MHS2612-MS-16 — 원조합원 행의 완공일(행 「취득일」)은 양도 주택에 칸이 없어 비운다 — 취득일 칸이 기존주택 취득일로 바뀌기 때문이다. */
const MEMBER_COMPLETION = "원조합원 신축주택 완공일(취득일 칸은 헐기 전 종전주택 취득일로 옮김)";

export const ROW_FIELD_DISPOSITION = {
  id: "carried",
  region: "수도권 구분(직접 선택)",
  acquisitionDate: "carried",
  officialPrice: "carried",
  isInherited: "carried",
  isLongTermRental: "carried",
  isApartment: "아파트 여부",
  isOfficetel: "주거용 오피스텔 여부",
  isUnsoldHousing: "carried", // MHS2612-MS-21 — 양도 주택 5호 토글(`isTaxSpecialExemption`)과 같은 사실
  isInventoryHouse: "재고주택 표시", // 양도 주택 칸이 없다(재고주택의 양도는 사업소득이라 이 판정 대상이 아니다) — swap은 막지 않고 「옮길 칸이 없어 비운 입력」으로 고지한다(SWP-4f)
  inventoryBusinessKind: "재고주택 표시", // 표지와 한 묶음 — 양도 주택 칸이 없어 옮기지 않는다
  soldSameDay: "같은 날 양도 순서",
  sameDayTransferOrder: "같은 날 양도 순서",
  acquisitionOrigin: RIGHT_ORIGIN,
  rightAcquisitionDate: RIGHT_ORIGIN,
  rightApprovalDate: RIGHT_ORIGIN,
  secondHomeCompareRightOrigin: SECOND_HOME_COMPARE,
  secondHomeCompareRightDate: SECOND_HOME_COMPARE,
  acquisitionPrice: "carried", // MHS2612-MS-05
  exclusiveArea: "carried", // MHS2612-MS-05
  isUnsoldNewHouse: "carried", // MHS2612-MS-05
  completionDate: "carried", // MHS2612-MS-05
  isSpouseOwned: "배우자 보유·합가 사실",
  spouseHeldAtTransfer: "배우자 보유·합가 사실",
  mergeOrigin: "배우자 보유·합가 사실",
  nonHeirBequest: "carried",
  inheritedDate: "carried",
  // MHS2612-COINH — 양도 주택 칸 `isCoInherited`·`coInheritedShareAnswer`(3지선다)로 옮긴다(상속·수유자 아님 게이트는 `exclusionFromRow`·`rowFromSelling`). 행 칩에 「모름」은 없다
  isCoInherited: "carried",
  isLargestCoInheritedShareholder: "carried",
  decedentSameHouseholdAtInheritance: "carried",
  decedentHouseholdUnknown: "피상속인 세대 답(동일·별도 세대)", // MHS2612-MS-50
  decedentHouseholdSeparate: null, // MHS2612-MS-50 — 별도세대 답은 `assetFromRow`가 자산 `false`(별도세대)로 옮긴다
  parentalCareMergeInheritedHouse: "carried",
  reInheritedFromSeparateHousehold: INHERITED_FACTS, // MHS2612-MS-50
  inheritedGiftedToHouseholdMember: INHERITED_FACTS, // MHS2612-MS-50
  isRankingDisqualifiedInheritedHouse: "carried",
  oneHouseCulturalHeritage: "carried",
  oneHouseRuralHouse: RURAL,
  ruralHouseKind: RURAL,
  ruralOutsideCapitalEupMyeon: RURAL,
  ruralUrbanZone: RURAL,
  ruralDecedentResidenceYears: RURAL,
  ruralOwnerResidenceYears: RURAL,
  ruralLandAreaSqm: RURAL,
  ruralWholeHouseholdMoved: RURAL,
  ruralHighPriceAtAcquisition: RURAL,
  ruralReturnedToFarmExitHouse: RURAL,
  ruralFarmlandBasis: RURAL,
  ruralFarmlandHolder: RURAL,
  ruralPriorReturnFarmExemption: RURAL,
  ruralGeneralHouseBeforeReturn: RURAL,
  ruralHometownLocated: RURAL,
  oneHouseUnavoidableOutsideCapital: OUTSIDE_CAPITAL,
  unavoidableOutsideCapitalReason: OUTSIDE_CAPITAL,
  unavoidableOutsideCapitalResolvedDate: OUTSIDE_CAPITAL,
  unavoidableOutsideCapitalUnresolved: OUTSIDE_CAPITAL,
  countExclusion: "조세특례제한법 주택 수 제외 선언",
  isTaxIncentiveRental: "carried",
  isTaxIncentiveRentalPurchase: "carried",
  taxIncentiveRentalRegistrationType: "carried",
  isUrbanLifeHousingApartment: "carried",
  taxIncentiveRentalAptDeadlineExtension: "carried",
  isRegisteredRental: "carried",
  rentalRegistrationDate: "carried",
  rentalRegisteredDate: "carried",
  businessRegistrationDate: "carried",
  rentalPeriodYears: "carried",
  rentalStartDate: "carried",
  rentalEndDate: "carried",
  isInheritedRental: "carried",
  decedentRentalMonths: "carried",
  decedentBusinessRegistrationDate: "carried",
  decedentRentalRegistrationDate: "carried",
  decedentRentalRegisteredDate: "carried",
  rentalCancelledDate: "carried",
  rentalCancellationReason: "carried",
  terminatedRegistrationType: "carried",
  rentalGiftDonorHousehold: "carried",
  rentalType: "carried",
  rentIncreaseUnder5Pct: "carried",
  rentIncreaseContractDate: "carried",
  isNationalSizeHousing: "carried",
  hasMinimum2Units: "carried",
  hasMinimum5UnitsInCity: "carried",
  rentalLandArea: "carried",
  rentalTotalFloorArea: "carried",
  isConvertedToSale: "carried",
  firstSaleContractDate: "carried",
  acquisitionOfficialPrice: "carried",
  rentalStartOfficialPrice: "carried",
  hasHalfDutyPeriodMet: "carried",
  rentalCancellationDate: "carried",
  saMokBaseArticle: "carried",
  isExcluded918Rule: "carried",
  isExcludedAfter20200711Apt: "carried",
  isExcludedShortToLongChange: "carried",
  hasContractDepositProof: "carried",
  rentalAptDeadlineExtension: "carried",
  isUnavoidableReason: "carried",
  unavoidableResidenceYears: "carried",
  unavoidableReasonResolvedDate: "carried",
  unavoidableReasonUnresolved: "carried",
  isLitigationHousing: "carried",
  litigationAcquisitionDate: "carried",
  litigationPending: "carried",
  isMortgageExecution: "carried",
  isEmployeeHousing: "carried",
  freeProvisionYears: "carried",
  employeeHousingInUse: "carried", // MHS2612-MS-23
  employeeHousingEndDate: "carried", // MHS2612-MS-23
  isDayCareCenter: "carried",
  dayCareOperationYears: "carried",
  dayCareEndDate: "carried",
  dayCareInUse: "carried",
  isRedevelopmentZone: "carried", // MHS2612-MS-05 — 행 true ↔ 양도 「예」. 행 false는 「안 건드림」과 같아 비운다(⑧이 다시 묻는다)
  isPopulationDeclineArea: POP_DECLINE,
  populationAreaType: POP_DECLINE,
  popDeclSoleAtAcquisition: POP_DECLINE,
  popDeclAcquiredByGift: POP_DECLINE,
  popDeclDonorHousehold: POP_DECLINE,
  popDeclPriorRight: POP_DECLINE,
  popDeclPriorRightDate: POP_DECLINE,
  addressRoad: "carried",
  addressJibun: "carried",
  buildingName: "carried",
  addressDetail: "carried",
  addressDong: "carried",
  addressHo: "carried",
  longitude: "carried",
  latitude: "carried",
  regionCode: "carried",
  inDesignatedDistrict: "carried",
  addressPnu: "carried",
  addressLookupFilled: null, // MHS2612-MS-50 — 화면 상태일 뿐 세법 사실이 아니다
  officialPriceYear: "기준시가 조회 연도",
} as const satisfies Record<keyof HouseEntry, Disposition>;

/**
 * MHS2612-MS-71 — 양도 주택 배제 사실(`sellingHouseExclusion`) 키별 처분. `satisfies Record<keyof SellingExclusion, …>`라
 * 키가 새로 생기면 컴파일이 실패해 처분을 정하게 만든다(`ROW_FIELD_DISPOSITION`과 같은 장치).
 * `"same"`은 행과 같은 이름·같은 뜻이라 `SAME_NAME_EXCLUSION_KEYS`·`SMALL_NEW_HOUSE_KEYS`가 옮긴다.
 */
export const SELLING_EXCLUSION_DISPOSITION = {
  isMortgageExecution: "same",
  isEmployeeHousing: "same",
  freeProvisionYears: "same",
  employeeHousingInUse: "same",
  employeeHousingEndDate: "same",
  isDayCareCenter: "same",
  dayCareOperationYears: "same",
  dayCareEndDate: "same",
  dayCareInUse: "same",
  isUnavoidableReason: "same",
  unavoidableResidenceYears: "same",
  unavoidableReasonResolvedDate: "same",
  unavoidableReasonUnresolved: "same",
  acquisitionOfficialPrice: "same",
  isLitigationHousing: "same",
  litigationAcquisitionDate: "same",
  litigationPending: "same",
  acquisitionPrice: "same",
  exclusiveArea: "same",
  completionDate: "same",
  isUnsoldNewHouse: "same",
  isTaxSpecialExemption: "carried", // → 행 `isUnsoldHousing`(MHS2612-MS-21)
  isCulturalHeritage: "carried", // → 행 `oneHouseCulturalHeritage`
  longTermRental: "carried", // → 행 `RENTAL_KEYS`
  taxIncentiveRental: "carried", // → 행 `TAX_INCENTIVE_KEYS`
  smallNewHouseDeclared: "carried", // 행 12호 칸 값에서 다시 파생
  isApartment: "carried", // 12호 칸이 직접 답했을 때 행 아파트 여부로
  redevelopmentZoneAnswer: { carried: true, noticeWhen: (v) => v === "unknown", label: "정비구역·사업시행구역 소재 「모름」 답(보유 주택 칩에는 「모름」이 없습니다)" }, // MHS2612-MS-05
  isCoInherited: "carried", // MHS2612-COINH → 행 `isCoInherited`(상속 행일 때만)
  coInheritedShareAnswer: { carried: true, noticeWhen: (v) => v === "unknown", label: "공동상속 지분 지위 「모름」 답(보유 주택 칩에는 「모름」이 없어 비웁니다 — 행은 주택 수에 산입됩니다)" }, // MHS2612-COINH
  saleDepositReceived: "공고 전 매매계약(11호)",
  saleContractDate: "공고 전 매매계약(11호)",
} as const satisfies Record<keyof SellingExclusion, Disposition | "same">;

/**
 * 같은 양도자일 때 남기는 세대·양도자 사실. 나머지 폼 칸은 초기값으로 돌린다.
 * 비거주자 4키는 양도자 개인 사실이라, 파는 사람이 바뀌는 전환이면 값은 두고 `reAnswer`로 다시 확인을 요구한다(P-08-c).
 * 파는 사람이 바뀌는 전환에서는 `presaleRights`의 배우자 보유 응답만 비운다(MHS2612-Q1).
 * MHS2612-MS-77 — export해 `swap-selling-house.test.ts` SW-11이 전수 단언한다.
 */
export const KEEP_FORM_KEYS = [
  // MHS2612-MS-15 — marriageNewAcquisition은 세대 사실이라 전환해도 유지
  "isOneHousehold", "transferDate", "presaleRights", "marriageDate", "marriageNewAcquisition", "parentalCareMergeDate", "parentalCareParentAge",
  "transferorNonResident", "nonResidentPeriod", "nonResidentStartDate", "residentFromDate", "legacyHouseCountPrecedence",
  // SR1225-124(Q-49) — 2026년 소급분 신고 시기는 신고 단위 사실이다(부칙 §14②). 주택별 완화 답(`surchargeReliefHouse`)은 자산 칸이라 비운다.
  "filedFrom2027",
] as const satisfies readonly (keyof OneHouseJudgmentFormData)[];

function formKeyGroup(key: string): string {
  if (key === "contractTotalPrice") return "예상 양도가액";
  // MHS2612-MS-50 — 판정 메뉴 화면에 칸이 있는데 기본 묶음 이름으로 고지되던 형제 칸
  if (key === "isRegulatedArea" || key === "wasRegulatedAtAcquisition" || key === "isRegulatedAreaTouched" || key === "wasRegulatedAtAcquisitionTouched") return "조정대상지역(직접 선택)";
  if (key === "nonResidentResidedAtConversion") return "비거주자 사실(그 주택에 거주한 상태로 거주자가 됨)";
  if (key === "demolishedBeforeBalance" || key === "demolishedBeforeBalanceContractDate") return "잔금 전 멸실 특약";
  if (key === "usageChangedBeforeBalance" || key === "usageChangedBeforeBalanceContractDate") return "잔금 전 용도변경 특약";
  if (key === "nonHousingUse" || key === "nonHousingUseStartDate" || key === "nonHousingUseEndDate") return "보유 중 주택 외 용도 사용 기간";
  if (key.startsWith("residence")) return "거주기간";
  if (key === "gracePeriod") return "한시 유예 나·다목 사실";
  if (key.startsWith("finalHouseRestart")) return "최종 1주택 보유기간 재기산";
  if (key.startsWith("proviso")) return "보유·거주요건 단서(§154①)";
  if (key === "isUnregistered") return "미등기 여부";
  if (key === "surchargeSellingRightValue") return "양도 조합원입주권의 종전 주택의 가격";
  return "1세대1주택 특례 입력";
}

/**
 * 양도 주택 자산의 취득 경위 답(`sellingHouseRebuildKind`·`sellingHouseExistingAcquisitionDate`·`sellingHouseApprovalDate`) 고지 묶음.
 * 상가·토지 출자 원조합원(104-0-9)·자가 재건축은 명부 행에 되돌릴 칸이 없어 비운다 — 「그 밖의 입력」에 섞으면 무엇을 잃는지 읽을 수 없다.
 * (원조합원 기존주택은 행의 경위·기존주택 취득일로 되돌아가므로 `carriedAssetKeys`가 고지에서 뺀다.)
 */
export const SELLING_ORIGIN_ANSWER_NOTICE = "양도 주택의 취득 경위 답(자가 재건축·상가 출자 원조합원 — 보유 주택 행으로 옮길 칸이 없어 비움)";

function assetKeyGroup(key: string): string {
  if (key.startsWith("residence")) return "거주기간";
  if (key === "sellingHouseRebuildKind" || key === "sellingHouseExistingAcquisitionDate" || key === "sellingHouseApprovalDate") return SELLING_ORIGIN_ANSWER_NOTICE;
  if (key.startsWith("gift") || key.startsWith("donor")) return "증여 취득 사실";
  if (key.startsWith("decedent") || key.startsWith("inherit")) return "상속 취득 세부(피상속인 취득일 등)";
  return "양도 주택의 그 밖의 입력";
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** 고지할 만한 값인가 — 빈 문자열·false·빈 배열은 「입력 없음」이다(행은 팩토리 기본값이 없는 키가 많아 기본값 비교만으로는 오고지한다) */
const meaningful = (v: unknown) => !(v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0));
const pick = <T extends object, K extends keyof T>(o: T | undefined, keys: readonly K[]): Partial<Pick<T, K>> => {
  const out: Partial<Pick<T, K>> = {};
  for (const k of keys) if (o && o[k] !== undefined) out[k] = o[k];
  return out;
};

/**
 * MHS2612-MS-16 (P-03-d) — 원조합원 행이 양도 주택 블록으로 옮겨 갈 기존주택 취득일(없으면 `undefined`).
 * 판정 메뉴 Step3 규약(모델 1)대로 양도 주택 「취득일」은 헐기 전 종전주택 취득일이고, 블록의 기존주택 취득일에도 같은 날짜를 넣는다.
 * 기존주택 취득일이 비었거나 행 완공일보다 늦으면(⑧이 막는 모순 입력) 옮기지 않는다 — `sellingOriginalMemberHouseDate`와 같은 선후 조건이다.
 * 상속 행은 옮기지 않는다 — 상속 자산은 블록(`sellingHouseRebuildKind`)을 읽지 않는 별도 취득 갈래다(`sellingMemberExistingDateOf`와 같은 제외 · 법령 근거 확인 필요).
 * 행의 ⑤ 경위 질문이 닫혀 있으면(`rosterOriginQuestionOpen`) 남은 값이라 옮기지 않는다 — ④가 싣지 않는 값을 취득일로 옮기면 표 ⑤ 행과 전환 뒤 headline이 갈린다(MHS2612-MS-16 · P-03-V11).
 */
function memberExistingDateOf(row: HouseEntry, questionOpen: boolean): string | undefined {
  if (!questionOpen || row.isInherited || row.acquisitionOrigin !== "original_member_house" || !meaningful(row.rightAcquisitionDate)) return undefined;
  if (row.acquisitionDate && row.rightAcquisitionDate! > row.acquisitionDate) return undefined;
  return row.rightAcquisitionDate;
}

/** 옛 양도 주택이 원조합원 블록(갈래 + 기존주택 취득일)이면 그 기존주택 취득일 — 행으로 되돌릴 값(MHS2612-MS-16). 상속 자산은 제외. */
function sellingMemberExistingDateOf(asset: AssetForm): string | undefined {
  if (asset.acquisitionCause === "inheritance" || asset.sellingHouseRebuildKind !== "original_member_house") return undefined;
  return meaningful(asset.sellingHouseExistingAcquisitionDate) ? asset.sellingHouseExistingAcquisitionDate : undefined;
}

/** 명부 행 → 양도 주택 자산 — 판정 폼 초기 자산에서 시작한다(판정 메뉴 기본값 · 그 밖의 칸은 비운다) */
function assetFromRow(row: HouseEntry, prev: AssetForm, base: AssetForm, memberExisting: string | undefined): AssetForm {
  const inherited = row.isInherited;
  // MHS2612-MS-16 — 원조합원 행: 취득일 = 기존주택 취득일(모델 1) · 블록에도 같은 날짜
  const acquisitionDate = memberExisting ?? row.acquisitionDate;
  return {
    ...base,
    assetId: prev.assetId,
    assetKind: "housing",
    acquisitionCause: inherited ? "inheritance" : "purchase",
    acquisitionDate,
    // 분리 OFF 불변식 `landAcquisitionDate === acquisitionDate`(`calc-wizard-asset-migrate.ts` M-1a)
    landAcquisitionDate: acquisitionDate,
    ...(memberExisting ? { sellingHouseRebuildKind: "original_member_house" as const, sellingHouseExistingAcquisitionDate: memberExisting } : {}),
    standardPriceAtTransfer: row.officialPrice,
    regionCode: row.regionCode,
    regionInDesignatedDistrict: row.inDesignatedDistrict,
    addressPnu: row.addressPnu,
    ...Object.fromEntries(ADDRESS_KEYS.map((k) => [k, row[k] ?? ""])),
    ...(inherited
      ? {
          inheritanceDate: row.inheritedDate ?? "",
          nonHeirBequest: row.nonHeirBequest,
          decedentSameHouseholdBeforeInheritance: row.decedentSameHouseholdAtInheritance === true,
          parentalCareMergeInheritedHouse: row.parentalCareMergeInheritedHouse,
          isRankingDisqualifiedInheritedHouse: row.isRankingDisqualifiedInheritedHouse,
        }
      : {}),
  };
}

/**
 * MHS2612-MS-05 — 행의 12호 사실 → 양도 주택 12호 칸. 의미 있는 값이 하나라도 있으면 토글을 켜고 그 값을 옮긴다.
 * 아파트 여부는 행 `true`일 때만 옮긴다(행 `false`는 팩토리 기본값이라 「아파트 아님」이라는 답이 아니다 — 옮기면 손대지 않은 아파트 행에 12호 가목이 조용히 성립한다).
 * 행의 도시형 생활주택 「예」는 12호 칸의 「그 밖」이다. 행이 2호·3호 임대 선언이면 아파트 여부는 그 칸으로 옮겨져 12호 칸은 읽기 전용이다.
 */
function smallNewHouseFactsFromRow(row: HouseEntry): Partial<SellingExclusion> {
  const facts = Object.fromEntries(SMALL_NEW_HOUSE_KEYS.flatMap((k) => (meaningful(row[k]) ? [[k, row[k]]] : [])));
  if (Object.keys(facts).length === 0) return {};
  // 전용면적은 공시가격 조회가 자동으로 채우는 칸이라 12호 선언의 근거가 아니다 — 취득가액·준공일·미분양 칩이 있을 때만 토글을 켠다(면적만 있으면 옮기지 않는다).
  const declared = meaningful(row.acquisitionPrice) || meaningful(row.completionDate) || row.isUnsoldNewHouse === true;
  if (!declared) return {};
  const rentalShares = row.isLongTermRental || row.isTaxIncentiveRental;
  return {
    smallNewHouseDeclared: true,
    ...facts,
    // 행의 도시형 생활주택 사실은 2호·3호 선언일 때만 묻고 ④도 그때만 싣는다 — 선언이 없으면 남은 값이라 옮기지 않고 행의 아파트 「예」를 그대로 옮긴다.
    ...(row.isApartment === true && !rentalShares ? { isApartment: true } : {}),
  };
}

/** 이 행의 아파트 여부가 12호 칸으로 옮겨지는가 — 그러면 「아파트 여부」 고지를 내지 않는다 */
function apartmentCarriedToSmallNewHouse(row: HouseEntry): boolean {
  return smallNewHouseFactsFromRow(row).isApartment !== undefined;
}

/**
 * MHS2612-MS-21 — 행의 ⑥ 주택 수 제외 선언이 확인된 5호 조문(영 §167의3①5호)인가. 엔진이 그 행의 5호 표시로 잇는 조건과 같은 술어를 쓴다
 * (`isConfirmed5hoDeclaration` — 사본 금지). 양도일이 비었거나 요건이 확인되지 않으면 false(모름 = 불성립).
 * 선언 모양은 ④와 같은 변환(`rowSpecialHouseExclusions` → `mapSpecialHouseExclusionsToEngine`)을 거친다.
 */
function hasConfirmed5hoDeclaration(row: HouseEntry, transferDate: string): boolean {
  const date = toOptionalDate(transferDate || undefined);
  if (!date) return false;
  const decls = rowSpecialHouseExclusions([row], transferDate, "housing");
  if (decls.length === 0) return false;
  return mapSpecialHouseExclusionsToEngine(decls as Parameters<typeof mapSpecialHouseExclusionsToEngine>[0]).some((d) => isConfirmed5hoDeclaration(d, date));
}

/** 명부 행 → 양도 주택 배제 사실 */
function exclusionFromRow(row: HouseEntry, transferDate: string): SellingExclusion {
  return {
    ...pick(row, SAME_NAME_EXCLUSION_KEYS),
    ...(row.isRedevelopmentZone === true ? { redevelopmentZoneAnswer: "yes" as const } : {}),
    ...smallNewHouseFactsFromRow(row),
    // MHS2612-MS-21 — 행 5호 칩 또는 ⑥ 확인된 5호 선언 → 양도 주택 5호 토글(같은 배제 사실)
    ...(row.isUnsoldHousing === true || hasConfirmed5hoDeclaration(row, transferDate) ? { isTaxSpecialExemption: true } : {}),
    ...(row.oneHouseCulturalHeritage ? { isCulturalHeritage: true } : {}),
    // MHS2612-COINH — 상속 행의 공동상속 지위 → 양도 주택 3지선다(행의 최대지분 미답 = 소수지분 — 엔진 계약과 같다). 수유자 행도 값은 옮긴다(왕복 보존 — ④가 수유자면 싣지 않고 엔진도 읽지 않는다).
    ...(row.isInherited && row.isCoInherited
      ? { isCoInherited: true, coInheritedShareAnswer: row.isLargestCoInheritedShareholder === true ? ("owner" as const) : ("minor" as const) }
      : {}),
    ...(row.isLongTermRental ? { longTermRental: pick(row, RENTAL_KEYS) } : {}),
    ...(row.isTaxIncentiveRental ? { taxIncentiveRental: pick(row, TAX_INCENTIVE_KEYS) } : {}),
  };
}

/** 옛 양도 주택(자산 + 배제 사실) → 명부 행. 행 id는 맞바꾼 행의 id를 물려받는다(표 순서 유지). 옮긴 카드 호 행의 id는 물려받지 않는다(MHS2612-MS-71 — 증여 승계 이동 행 표시가 다른 주택으로 넘어가지 않게). */
function rowFromSelling(asset: AssetForm, se: SellingExclusion | undefined, id: string): HouseEntry {
  const inherited = asset.acquisitionCause === "inheritance";
  const ltr = se?.longTermRental?.isLongTermRental ? se.longTermRental : undefined;
  const tir = effectiveSellingTaxIncentiveRental(se);
  const memberExisting = sellingMemberExistingDateOf(asset); // MHS2612-MS-16
  return {
    ...createHouseEntry(id),
    region: deriveHouseRegionFromCode(asset.regionCode),
    regionCode: asset.regionCode,
    inDesignatedDistrict: asset.regionInDesignatedDistrict,
    addressPnu: asset.addressPnu,
    ...Object.fromEntries(ADDRESS_KEYS.map((k) => [k, asset[k] || undefined])),
    acquisitionDate: asset.acquisitionDate,
    ...(memberExisting ? { acquisitionOrigin: "original_member_house" as const, rightAcquisitionDate: memberExisting } : {}),
    officialPrice: asset.standardPriceAtTransfer ?? "",
    ...(inherited
      ? {
          isInherited: true,
          inheritedDate: asset.inheritanceDate || asset.acquisitionDate || undefined,
          nonHeirBequest: asset.nonHeirBequest,
          // MHS2612-MS-22 — 양도 주택 칸은 2상태라 켠 것(true)만 동일세대 답이다. 그 밖(OFF·미답)은 행 칸을 쓰지 않는다(미답 = 모름 — 답을 만들지 않는다).
          ...(asset.decedentSameHouseholdBeforeInheritance === true
            ? decedentHouseholdPatch("same", { parentalCareMergeInheritedHouse: asset.parentalCareMergeInheritedHouse, reInheritedFromSeparateHousehold: undefined })
            : {}),
          isRankingDisqualifiedInheritedHouse: asset.isRankingDisqualifiedInheritedHouse ?? false,
        }
      : {}),
    ...pick(se, SAME_NAME_EXCLUSION_KEYS),
    // MHS2612-MS-05 — 9호 단서 3상태(「모름」은 행 칩에 자리가 없어 비우고 고지) · 12호 가·나목 4칸(토글이 켜졌을 때만) · 아파트 여부(12호 칸이 직접 답했을 때만)
    ...(se?.redevelopmentZoneAnswer === "yes" ? { isRedevelopmentZone: true } : se?.redevelopmentZoneAnswer === "no" ? { isRedevelopmentZone: false } : {}),
    ...(se?.smallNewHouseDeclared ? pick(se, SMALL_NEW_HOUSE_KEYS) : {}),
    ...(se?.smallNewHouseDeclared && sellingHouseApartmentAskedHere(se) && se.isApartment !== undefined ? { isApartment: se.isApartment } : {}),
    ...(se?.isCulturalHeritage ? { oneHouseCulturalHeritage: true } : {}),
    // MHS2612-COINH — 양도 주택 공동상속 지위 → 행(「소수지분」·「소유자로 봄」만. 「모름」은 행 칩에 없어 비우면 행이 산입되므로 같은 결론이다).
    ...(inherited && se?.isCoInherited && (se.coInheritedShareAnswer === "minor" || se.coInheritedShareAnswer === "owner")
      ? { isCoInherited: true, isLargestCoInheritedShareholder: se.coInheritedShareAnswer === "owner" }
      : {}),
    // MHS2612-MS-21 — 양도 주택 5호 토글 → 행 5호 칩. 5호가 없던 주택은 키를 만들지 않는다.
    ...(se?.isTaxSpecialExemption ? { isUnsoldHousing: true } : {}),
    ...(ltr ? pick(ltr, RENTAL_KEYS) : {}),
    ...(tir ? pick(tir, TAX_INCENTIVE_KEYS) : {}),
    // 도시형 생활주택 사실은 2호·3호가 하나 — 어느 칸이 묻는 범위면 화면·④가 쓰는 유효 사실을 행의 한 칸으로 옮긴다(V-12).
    //   묻는 범위 밖이면 위 pick의 원값 그대로(왕복 보존 — SW-1).
    ...(sellingUrbanLifeAsked(se) ? { isUrbanLifeHousingApartment: effectiveSellingUrbanLife(se) } : {}),
  };
}

export interface SwapSellingHouseResult {
  form: OneHouseJudgmentFormData;
  /** 값이 있었는데 옮기지 못해 비운 입력의 묶음 이름(중복 없음) */
  cleared: string[];
  /**
   * MHS2612-MS-21 — 옮겼지만 사용자가 다시 확인할 답(옮긴 값이 옛 주택에서만 성립했을 수 있는 경우). 없으면 빈 배열.
   * `cleared`(비운 것)·`notices`(옮긴 것의 고지)와 섞지 않는다.
   */
  reAnswer: string[];
  /**
   * MHS2612-MS-12 — 비운 것이 아니라 **다른 칸으로 옮긴 것**의 고지문(카드 임대 호 → 보유 주택 목록). 없으면 키 자체가 없다.
   * `cleared`와 섞지 않는다 — 화면이 「옮길 칸이 없어 비운 입력」 줄에 이 문장을 넣으면 사실과 반대가 된다.
   */
  notices?: string[];
  /** MHS2612-MS-22 — 전환할 수 없는 사유. 있으면 `form`은 같은 참조이고 `cleared`·`reAnswer`는 비어 있다. 없으면 키 자체가 없다. */
  blocked?: string;
}

/**
 * MHS2612-MS-12 (P-05-f) — §155⑳ 카드(`assets[0].rentalHousingException`)의 임대 호를 명부 행으로 옮겨야 하는가.
 * 엔진이 카드 호를 중과 주택 집합에 더하는 조건의 클라이언트 쪽 짝이다(`cardRentalSurchargeHouses` R2·R4 — 시나리오 A · 미등기 아님 · 카드 ≥ 1호 ·
 * 명부에 「장기임대」 표시 행이 없음: `rosterCountsRentalUnits`). 표시 행이 있으면 엔진이 카드 호를 더하지 않으므로 옮기면 이중 계상이다(x-1·x-6).
 * 시나리오 B는 1세대일 때 성립이면 더하지 않고 불성립이면 더해 어느 쪽인지 클라이언트가 가를 수 없어 옮기지 않는다(전환 전 행 판정은 엔진 몫).
 * 1세대가 **아니면** 엔진 R5가 A·B와 성립 여부를 가리지 않고 카드 호를 더하므로 B도 옮긴다(MHS2612-MS-12 보완).
 */
function cardRentalUnitsToMove(form: OneHouseJudgmentFormData, prevAsset: AssetForm): AssetForm["rentalHousingException"]["rentalUnits"] {
  const rh = prevAsset.rentalHousingException;
  if (rh?.applyException !== true || (rh.scenario !== "A" && form.isOneHousehold) || prevAsset.assetKind !== "housing") return [];
  if (form.isUnregistered || form.houses.some((h) => h.isLongTermRental)) return [];
  return rh.rentalUnits ?? [];
}

/**
 * MHS2612-Q1 — 이 행으로 바꾸면 **양도하는 사람(본인 ↔ 배우자·합친 가족)이 바뀌는가**.
 * 합가 전 보유자가 배우자 쪽(`counterpart_side`)·나중에 합친 쪽(`second_merge_side`)이거나, 양도일 현재 배우자 보유 「예」인 행이다.
 * 합가 전 보유자 응답이 비어 있으면 가를 수 없어 거짓이다(확인 대화상자 문장이 보완 — 모름은 비트리거).
 */
function sellerChangesOnSwap(form: OneHouseJudgmentFormData, row: HouseEntry): boolean {
  const ctx = mergeContextOf(form);
  const side = ctx ? mergeHouseSideOf(row, ctx) : undefined;
  return side === "counterpart_side" || side === "second_merge_side" || readSpouseHolding(row) === "yes";
}

/**
 * MHS2612-MS-22 — 이 행으로 바꿀 수 없는 사유(없으면 null). 피상속인 세대를 「모름」으로 두었거나 고르지 않은 상속 행이다.
 * 양도 주택 칸에는 「모름」이 없어 그대로 옮기면 별도세대(특례 성립 쪽)로 읽히고 확인 필요도 사라진다. 술어는 행 ④·⑧과 같은 leaf를 쓴다(사본 금지).
 */
export function swapBlockedReason(row: HouseEntry): string | null {
  if (!row.isInherited || decedentHouseholdOf(row) !== "unknown") return null;
  return "이 주택으로 바꿔 판정할 수 없습니다 — 피상속인 세대를 「모름」으로 두었거나 고르지 않았는데, 양도 예정 주택 칸에는 「모름」이 없어 그대로 옮기면 별도세대로 읽힙니다. 알고 있다면 보유 주택 편집에서 「동일세대」나 「별도세대」를 고른 뒤 바꿔 주세요. 모르면 바꾼 판정은 할 수 없고, 지금 표의 이 줄은 피상속인 세대를 「모름」(상속주택 특례 불성립)으로 읽은 결론입니다.";
}

export function swapSellingHouse(form: OneHouseJudgmentFormData, houseId: string): SwapSellingHouseResult {
  const row = form.houses.find((h) => h.id === houseId);
  const prevAsset = form.assets[0];
  if (!row || !prevAsset) return { form, cleared: [], reAnswer: [] };
  const blocked = swapBlockedReason(row);
  if (blocked) return { form, cleared: [], reAnswer: [], blocked };
  const se = form.sellingHouseExclusion;
  const cleared = new Set<string>();
  const memberExisting = memberExistingDateOf(row, rosterOriginQuestionOpen(form, row, true)); // MHS2612-MS-16 — 양도 주택 블록으로 옮겨지는 원조합원 경위

  // ① 명부 행에서 옮기지 못한 칸
  for (const [key, disposition] of Object.entries(ROW_FIELD_DISPOSITION) as [keyof HouseEntry, Disposition][]) {
    if (disposition === "carried" || disposition === null || typeof disposition === "object" || !meaningful(row[key])) continue;
    if (key === "region" && row.regionCode) continue; // 소재지 코드에서 다시 파생된다
    if (key === "isApartment" && (row.isLongTermRental || row.isTaxIncentiveRental || apartmentCarriedToSmallNewHouse(row))) continue; // 임대 사실·12호 칸으로 옮겨진다
    // 「일반 취득」은 권리·재건축 사실이 아니다 — 양도 주택에는 이 질문이 없고 잃는 사실도 없다
    if (key === "acquisitionOrigin" && row.acquisitionOrigin === "general") continue;
    if (key === "secondHomeCompareRightOrigin" && row.secondHomeCompareRightOrigin === "general") continue; // SR1225-44 — 같은 까닭
    // MHS2612-MS-16 — 원조합원 행의 경위·기존주택 취득일은 양도 주택 블록으로 옮겨진다
    if (memberExisting && (key === "acquisitionOrigin" || key === "rightAcquisitionDate")) continue;
    cleared.add(disposition);
  }
  // MHS2612-MS-16 — 옮기지 못하는 사실은 행의 완공일뿐이다(양도 주택에 완공일 칸이 없다). 기존주택 취득일과 같은 날이면 잃는 값이 없다.
  if (memberExisting && meaningful(row.acquisitionDate) && row.acquisitionDate !== memberExisting) cleared.add(MEMBER_COMPLETION);
  // ② 옛 양도 주택의 배제 사실 중 행에 칸이 없는 것 — 처분 표(`SELLING_EXCLUSION_DISPOSITION`)를 순회한다(MHS2612-MS-71)
  for (const [key, disposition] of Object.entries(SELLING_EXCLUSION_DISPOSITION) as [keyof SellingExclusion, Disposition | "same"][]) {
    if (disposition === "same" || disposition === "carried" || disposition === null) continue;
    if (typeof disposition === "string") {
      if (meaningful(se?.[key])) cleared.add(disposition);
    } else if (disposition.noticeWhen(se?.[key])) {
      cleared.add(disposition.label);
    }
  }
  // ③ 옛 양도 주택 자산에서 행으로 옮기지 못한 칸
  // 🔴 `rentalHousingException`은 아래 처분 표(`ROW_FIELD_DISPOSITION`·`SELLING_EXCLUSION_DISPOSITION`) 밖의 자산 칸이다 — 컴파일 가드가 잡지 않는다.
  //    임대 호는 `cardRentalUnitsToMove`가 명부 행으로 옮기고(MHS2612-MS-12), 나머지 카드 사실은 아래 ③이 「그 밖의 입력」으로 고지한다.
  //    P-08-a가 이 대응을 전환 대응표 parity anchor로 옮길 수 있다(00-main S-12).
  const carriedAssetKeys = new Set<string>([
    "assetId", "assetLabel", "assetKind", "acquisitionCause", "acquisitionDate", "landAcquisitionDate", "standardPriceAtTransfer", "regionCode",
    "regionInDesignatedDistrict", "addressPnu", ...ADDRESS_KEYS, "inheritanceDate", "nonHeirBequest",
    "decedentSameHouseholdBeforeInheritance", "parentalCareMergeInheritedHouse", "isRankingDisqualifiedInheritedHouse",
    // MHS2612-MS-16 — 원조합원 블록은 행의 경위·기존주택 취득일로 되돌아간다(자가 재건축은 되돌릴 칸이 없어 계속 고지)
    ...(sellingMemberExistingDateOf(prevAsset) ? ["sellingHouseRebuildKind", "sellingHouseExistingAcquisitionDate"] : []),
  ]);
  const initial = createInitialOneHouseJudgmentForm();
  const defaultAsset = initial.assets[0] as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(prevAsset)) {
    if (!carriedAssetKeys.has(key) && meaningful(value) && !same(value, defaultAsset[key])) cleared.add(assetKeyGroup(key));
  }
  // ④ 폼 칸 — 세대 사실만 남긴다
  const skip = new Set<string>([...KEEP_FORM_KEYS, "assets", "houses", "sellingHouseExclusion"]);
  for (const [key, value] of Object.entries(form)) {
    if (!skip.has(key) && meaningful(value) && !same(value, (initial as unknown as Record<string, unknown>)[key])) {
      cleared.add(formKeyGroup(key));
    }
  }

  const nextExclusion = exclusionFromRow(row, form.transferDate);
  const movedRentalRows = rentalUnitsToRosterRows(cardRentalUnitsToMove(form, prevAsset), { asset: prevAsset, transferDate: form.transferDate });
  // store `updateFormData`는 얕은 병합이다 — 새 폼에 키가 없으면 옛 값(예: `gracePeriod`)이 남으므로 옛 키를 전부 명시한다.
  const unset = Object.fromEntries(Object.keys(form).map((k) => [k, undefined]));
  const notices: string[] = [];
  const reAnswer: string[] = [];
  // MHS2612-Q1 — 파는 사람이 바뀌면 다른 행·권리의 「합가 전 보유자」·「양도일 현재 배우자 보유」는 옛 양도자 기준이라 비우고 다시 묻는다(자동 반전 없음).
  //   행 팩토리 기본값(`isSpouseOwned: false`)·권리는 키 없음으로 되돌린다. 같은 양도자면 다른 행 객체를 그대로 둔다(SW-4 동일성).
  const sellerChanges = sellerChangesOnSwap(form, row);
  const answeredBefore = (a: Pick<HouseEntry, "mergeOrigin" | "spouseHeldAtTransfer" | "isSpouseOwned">) =>
    meaningful(a.mergeOrigin) || meaningful(a.spouseHeldAtTransfer) || meaningful(a.isSpouseOwned);
  const otherRows = form.houses.filter((h) => h.id !== houseId);
  const rights = form.presaleRights ?? [];
  if (sellerChanges && (otherRows.some(answeredBefore) || rights.some(answeredBefore))) {
    reAnswer.push("양도하는 사람이 바뀌어 비운 답 — 보유 주택·권리의 「합가 전 보유자」와 「양도일 현재 배우자 보유」를 새 양도자 기준으로 다시 답하세요.");
  }
  if (sellerChanges && (form.transferorNonResident === true || form.nonResidentPeriod === true)) {
    reAnswer.push("양도하는 사람이 바뀌었습니다 — 「양도일 현재 비거주자」와 「보유 중 비거주 기간」은 옛 양도자의 답입니다. 새 양도자 기준으로 다시 확인하세요.");
  } else if (!sellerChanges && form.nonResidentPeriod === true) {
    reAnswer.push("양도하는 주택이 바뀌었습니다 — 「보유 중 비거주 기간」은 새 양도 주택을 보유한 기간 기준입니다(「비거주자가 된 날」을 비웠다면 새 주택 취득일부터로 읽습니다). 다시 확인하세요.");
  }
  // MHS2612-MS-21 — 양도 주택 5호 토글은 조특법 §77(공익사업 시행자 양도·수용 감면)도 함께 받는 한 칸이다. §77은 그 주택을 이번에 팔 때만
  //   성립하므로, 토글이 조문을 가리지 않는 한 옮긴 5호가 보유 주택에 없는 사실일 수 있다 — 값은 옮기되 다시 확인하게 한다(00-main O-43 (a)).
  if (se?.isTaxSpecialExemption === true) {
    reAnswer.push(
      `옛 양도 주택의 「조특법 감면주택(5호)」을 보유 주택으로 옮겼습니다 — ${TRANSFER.REDUCTION_PUBLIC_EXPROPRIATION}(공익사업·정비사업 시행자에게 양도하거나 수용될 때의 감면) 때문에 켰다면 그 주택을 양도할 때만 성립하니, 보유 주택 편집에서 끄세요.`,
    );
  }
  // MHS2612-MS-22 — 양도 주택 칸의 OFF는 「별도세대」 답이 아니라 켜지 않은 상태다. 행은 미답(모름)으로 돌아오므로 다시 고르게 한다(상속 자산일 때만).
  if (prevAsset.acquisitionCause === "inheritance" && prevAsset.decedentSameHouseholdBeforeInheritance !== true) {
    reAnswer.push("피상속인 세대 — 양도 예정 주택 칸은 「동일세대」를 켜지 않은 상태를 별도세대로 읽었지만, 보유 주택은 고르지 않은 값을 「모름」으로 봅니다. 별도세대였다면 보유 주택 편집에서 「별도세대」를 고르세요.");
  }
  if (movedRentalRows.length > 0) {
    notices.push(
      `${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20} 카드의 임대주택 ${movedRentalRows.length}호를 보유 주택 목록의 「장기임대 등록주택」으로 옮겼습니다. 카드에 없던 취득일 등 빈 칸을 채워야 계산할 수 있습니다. 임대 유형(가~자목)과 임대 개시일은 카드 입력으로 채웠으니 확인하고, 비어 있는 호는 직접 채우세요 — 증여 승계 호는 임대 유형을 싣지 못하니 행의 「편집」 ③ 장기임대 정보에서 골라야 계산할 수 있습니다.`,
    );
  }
  // MHS2612-MS-05 — 행 칩(정비구역·사업시행구역 소재)에는 주거환경개선사업 사업시행자 양도 예외를 담을 자리가 없다. 「예」로 옮긴 뒤 그 예외를 알린다.
  //   새 양도 주택이 9호 범위 밖(기준시가 1억 초과 등)이라 그 칸이 화면에 없으면 바꿀 곳이 없으므로 고지하지 않는다.
  if (row.isRedevelopmentZone === true && sellingRedevZoneFactInScope(assetFromRow(row, prevAsset, initial.assets[0], memberExisting), form.transferDate)) {
    notices.push("정비구역·사업시행구역 소재 「예」를 양도 주택 칸으로 옮겼습니다. 주거환경개선사업 구역 주택을 그 사업시행자에게 양도하는 경우라면 「아니오」로 바꾸세요.");
  }
  return {
    form: {
      ...(unset as Partial<OneHouseJudgmentFormData>),
      ...initial,
      ...pick(form, KEEP_FORM_KEYS),
      assets: [assetFromRow(row, prevAsset, initial.assets[0], memberExisting)],
      houses: [
        ...form.houses.map((h) =>
          h.id === houseId
            ? rowFromSelling(prevAsset, se, isRentalCardRowId(row.id) ? `swapped-${row.id}` : row.id)
            : sellerChanges
              ? { ...h, mergeOrigin: undefined, spouseHeldAtTransfer: undefined, isSpouseOwned: false }
              : h,
        ),
        ...movedRentalRows,
      ],
      ...(sellerChanges ? { presaleRights: rights.map((r) => ({ ...r, spouseHeldAtTransfer: undefined, isSpouseOwned: undefined })) } : {}),
      sellingHouseExclusion: Object.keys(nextExclusion).length > 0 ? nextExclusion : undefined,
    },
    cleared: [...cleared],
    reAnswer,
    ...(notices.length > 0 ? { notices } : {}),
  };
}

/**
 * 2026-11 리뷰 I-06 — 명부 행 사실 격자: 두 판정 메뉴에서 「⑧ 오류 0 ⇒ ⑫ 성공」.
 *
 * 1주택 메뉴와 중과 메뉴는 명부 행을 공유한다. 한 메뉴가 만든 행 사실이 다른 메뉴에서는 ⑧을 지나고 ⑫에서 400이 되면
 * 화면에서 고칠 칸이 없다(D-13이 그 모양이었다). `HouseEntry`의 모든 칸을 한 번에 하나씩 채워 잰다.
 * 칸을 더하면 `GRID`의 `satisfies`가 tsc에서 막는다.
 */
import { describe, expect, it, vi, afterAll, beforeAll } from "vitest";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-house-entry";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const B = [true];
const D = ["2019-03-01"];
const N = ["100000000"];
const YNU = ["yes", "no", "unknown"];

const GRID = {
  region: ["capital", "non_capital"],
  acquisitionDate: D,
  officialPrice: N,
  isInherited: B,
  isLongTermRental: B,
  isApartment: B,
  isOfficetel: B,
  isUnsoldHousing: B,
  isInventoryHouse: B,
  inventoryBusinessKind: ["real_estate_dealer", "new_house_builder"],
  soldSameDay: B,
  sameDayTransferOrder: ["first", "later"],
  acquisitionOrigin: ["general", "successor_right", "original_member_house", "original_member_non_house", "presale", "self_rebuild", "unknown"],
  rightAcquisitionDate: D,
  rightApprovalDate: D,
  secondHomeCompareRightOrigin: ["general", "right", "member_non_house", "unknown"],
  secondHomeCompareRightDate: D,
  acquisitionPrice: N,
  exclusiveArea: ["84"],
  isUnsoldNewHouse: B,
  completionDate: D,
  isSpouseOwned: B,
  spouseHeldAtTransfer: YNU,
  mergeOrigin: ["seller_side", "counterpart_side", "second_merge_side"],
  nonHeirBequest: B,
  inheritedDate: D,
  isCoInherited: B,
  isLargestCoInheritedShareholder: B,
  decedentSameHouseholdAtInheritance: B,
  decedentHouseholdUnknown: B,
  decedentHouseholdSeparate: B,
  parentalCareMergeInheritedHouse: B,
  reInheritedFromSeparateHousehold: B,
  inheritedGiftedToHouseholdMember: B,
  isRankingDisqualifiedInheritedHouse: B,
  oneHouseCulturalHeritage: B,
  oneHouseRuralHouse: B,
  ruralHouseKind: ["inherited", "farm_exit", "return_to_farm"],
  ruralOutsideCapitalEupMyeon: B,
  ruralUrbanZone: ["urban", "non_urban", "unknown"],
  ruralDecedentResidenceYears: ["6"],
  ruralOwnerResidenceYears: ["6"],
  ruralLandAreaSqm: ["200"],
  ruralWholeHouseholdMoved: B,
  ruralHighPriceAtAcquisition: B,
  ruralReturnedToFarmExitHouse: B,
  ruralFarmlandBasis: ["ga", "na", "da", "none", "unknown"],
  ruralFarmlandHolder: ["self", "spouse"],
  ruralPriorReturnFarmExemption: ["none", "has", "unknown"],
  ruralGeneralHouseBeforeReturn: YNU,
  ruralHometownLocated: YNU,
  oneHouseUnavoidableOutsideCapital: B,
  unavoidableOutsideCapitalReason: ["study", "work", "illness", "other"],
  unavoidableOutsideCapitalResolvedDate: D,
  unavoidableOutsideCapitalUnresolved: B,
  countExclusion: [{}],
  isTaxIncentiveRental: B,
  isTaxIncentiveRentalPurchase: B,
  taxIncentiveRentalRegistrationType: ["long_term_general", "short_term", "other"],
  isUrbanLifeHousingApartment: B,
  taxIncentiveRentalAptDeadlineExtension: [{}],
  isRegisteredRental: B,
  rentalRegistrationDate: D,
  rentalRegisteredDate: D,
  businessRegistrationDate: D,
  rentalPeriodYears: ["8"],
  rentalStartDate: D,
  rentalEndDate: D,
  isInheritedRental: B,
  decedentRentalMonths: ["12"],
  decedentBusinessRegistrationDate: D,
  decedentRentalRegistrationDate: D,
  decedentRentalRegisteredDate: D,
  rentalCancelledDate: D,
  rentalCancellationReason: ["auto", "voluntary", "after_duty"],
  terminatedRegistrationType: ["short_term", "long_term_general"],
  rentalGiftDonorHousehold: ["none", "same", "separate"],
  rentalType: ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
  rentIncreaseUnder5Pct: B,
  rentIncreaseContractDate: D,
  isNationalSizeHousing: B,
  hasMinimum2Units: B,
  hasMinimum5UnitsInCity: B,
  rentalLandArea: ["200"],
  rentalTotalFloorArea: ["100"],
  isConvertedToSale: B,
  firstSaleContractDate: D,
  acquisitionOfficialPrice: N,
  rentalStartOfficialPrice: N,
  hasHalfDutyPeriodMet: B,
  rentalCancellationDate: D,
  saMokBaseArticle: ["가", "다", "라", "마"],
  isExcluded918Rule: B,
  isExcludedAfter20200711Apt: B,
  isExcludedShortToLongChange: B,
  hasContractDepositProof: B,
  rentalAptDeadlineExtension: [{}],
  isUnavoidableReason: B,
  unavoidableResidenceYears: ["2"],
  unavoidableReasonResolvedDate: D,
  unavoidableReasonUnresolved: B,
  isLitigationHousing: B,
  litigationAcquisitionDate: D,
  litigationPending: B,
  isMortgageExecution: B,
  isEmployeeHousing: B,
  freeProvisionYears: ["10"],
  employeeHousingInUse: B,
  employeeHousingEndDate: D,
  isDayCareCenter: B,
  dayCareOperationYears: ["5"],
  dayCareEndDate: D,
  dayCareInUse: B,
  isRedevelopmentZone: B,
  isPopulationDeclineArea: B,
  populationAreaType: ["decline", "interest"],
  popDeclSoleAtAcquisition: YNU,
  popDeclAcquiredByGift: YNU,
  popDeclDonorHousehold: ["separate", "same", "unknown"],
  popDeclPriorRight: YNU,
  popDeclPriorRightDate: D,
  addressRoad: ["서울특별시 강남구 테스트로 1"],
  addressJibun: ["서울특별시 강남구 테스트동 1"],
  buildingName: ["테스트"],
  addressDetail: ["101호"],
  addressDong: ["1"],
  addressHo: ["101"],
  longitude: ["127.0"],
  latitude: ["37.5"],
  regionCode: ["1168010100"],
  inDesignatedDistrict: B,
  addressPnu: ["1168010100100010000"],
  addressLookupFilled: B,
  officialPriceYear: ["2025"],
} satisfies Record<keyof Omit<HouseEntry, "id">, readonly unknown[]>;

const CELLS = Object.entries(GRID).flatMap(([k, vs]) => (vs as readonly unknown[]).map((v) => ({ [k]: v }) as Partial<HouseEntry>));

const formWith = (row: Partial<HouseEntry>) =>
  buildCaseForm({
    id: "grid",
    today: "2026-06-01",
    form: {
      transferDate: "2026-05-01",
      contractTotalPrice: "900000000",
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: "1168010100" },
      houses: [{ id: "h1", acquisitionOrigin: "general", ...row }],
    },
  } as unknown as RulingCase);

const MENUS = [
  { name: "1주택", body: buildOneHouseExemptionApiBody, validate: validateAllSteps },
  { name: "중과", body: (f: Parameters<typeof buildMultiHouseSurchargeApiBody>[0]) => buildMultiHouseSurchargeApiBody(f).property, validate: validateAllSurchargeSteps },
] as const;

beforeAll(() => vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-06-01T03:00:00Z")));
afterAll(() => vi.useRealTimers());

describe.each(MENUS)("I-06 $name 메뉴 — 명부 행 사실 격자", ({ body, validate }) => {
  it("⑧ 오류 0인 칸은 ⑫를 통과한다", () => {
    const broken: string[] = [];
    let open = 0;
    for (const cell of CELLS) {
      const form = formWith(cell);
      if (validate(form).some((e) => e.severity === "error")) continue;
      open++;
      const parsed = propertySchema.safeParse(JSON.parse(JSON.stringify(body(form))));
      if (!parsed.success) broken.push(`${JSON.stringify(cell)} → ${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}`);
    }
    expect(broken).toEqual([]);
    // ⑧이 대부분의 칸을 막으면 격자가 비어 버린다
    expect(open).toBeGreaterThan(CELLS.length / 2);
  }, 60_000);
});

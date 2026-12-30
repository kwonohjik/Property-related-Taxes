/**
 * P2 앵커 — 1세대1주택 **공유 판정 엔진 추출**은 세액을 바꾸지 않는다.
 *
 * 계획서 `docs/00-pm/one-house-exemption-automation.plan.md` §5.1 · §6 OH-22 · §8.1-0 · §8.2 P-4.
 *
 * 계산기는 이제 `TransferTaxInput`을 **`OneHouseFacts`로 분해했다가 다시 조립해** 판정한다
 * (`lib/tax-engine/one-house/judge.ts`). 이 왕복이 무손실이라야 「판정 메뉴(P4)가 넘기는 사실만으로
 * 계산기와 같은 세액이 나온다」가 성립한다.
 *
 * 🔴 **이 파일이 지키는 것은 두 층이다.**
 *
 *   ① **왕복 항등** (J-1·J-2) — `toOneHouseJudgeInput(extract…)`가 판정 입력과 **완전히 같은** 값을
 *      낸다. 이것이 참이면 판정이 바뀔 수 없다(표본이 아니라 증명이다).
 *   ② **필드별 구별력** (J-3~) — 항등이 깨졌을 때 **어느 사실이** 사라졌는지 이름으로 알려준다.
 *      각 사실마다 **긍정·음성 짝**을 둔다(`feedback_negative_anchor_needs_positive_twin`) —
 *      음성 짝이 없으면 「원래 과세인 케이스」와 「사실이 사라져 과세가 된 케이스」가 구별되지 않는다.
 *
 * 각 `it`은 그 사실을 어댑터에서 버렸을 때 **실제로 실패하는지** 뮤테이션으로 확인했다(34/34 검출).
 * 구별력 0인 단언은 「가드를 넣었다」는 착각만 준다(`feedback_mutation_zero_discrimination_is_not_proof`).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import {
  extractOneHouseFacts,
  extractOneHouseSale,
  toOneHouseJudgeInput,
} from "@/lib/tax-engine/one-house/judge";
import type { OneHouseJudgeInput } from "@/lib/tax-engine/one-house/types";
import { makeMockRates, baseTransferInput } from "../_helpers/mock-rates";

const rates = makeMockRates();
const D = (s: string) => new Date(s);
const run = (over: Partial<TransferTaxInput>) => calculateTransferTax(baseTransferInput(over), rates);
const exempt = (over: Partial<TransferTaxInput>) => run(over).isExempt;
/** §89② 「판정 불가」 고지가 가리키는 조문 목록 — 배제 예외 축의 유일한 관측 지점이다. */
const openArticles = (over: Partial<TransferTaxInput>) =>
  (run(over).warnings ?? []).filter((w) => w.includes("§89②")).join(" ");

/**
 * 판정 서브트리가 읽는 필드 — **동결 목록**.
 *
 * 아래 두 타입 가드가 이 배열을 `OneHouseJudgeInput`과 양방향으로 묶는다. 누가 판정 입력에
 * 필드를 늘리거나 줄이면 **여기서 컴파일이 깨진다** — 그때 어댑터(`judge.ts`)와 `OneHouseFacts`,
 * 그리고 P4 판정 메뉴의 입력 화면까지 함께 손봐야 한다는 신호다.
 */
const JUDGE_INPUT_KEYS = [
  "propertyType",
  "acquisitionDate",
  "transferDate",
  "transferPrice",
  "totalPropertyTransferPrice",
  "burdenedGiftDenominator",
  "isUnregistered",
  "acquisitionCause",
  "nonHousingToHousingConversion",
  "oneHouseUnitRole",
  "appurtenantHouseVerdict",
  "isOneHousehold",
  "householdHousingCount",
  "marriageMerge",
  "parentalCareMerge",
  "isFirstTransferredInMerge",
  "residencePeriodMonths",
  "residenceTransitionAcquisitionDate",
  "isRegulatedArea",
  "wasRegulatedAtAcquisition",
  "regionCode",
  "regionInDesignatedDistrict",
  "decedentSameHouseholdBeforeInheritance",
  "decedentCohabitationResidenceMonths",
  "decedentCohabitationHoldingStartDate",
  "generalHouseGiftedFromDecedentWithin2yr",
  // A3 OH-12c·OH-12 — 증여일(2018-02-13 부칙 게이트) · 상속개시 당시 보유 권리의 신축주택
  "generalHouseGiftDate",
  "generalHouseRightAtInheritance",
  "oneHouseExemptionProviso",
  "temporaryTwoHouse",
  "ruralHouse",
  "unavoidableOutsideCapitalHouse",
  "culturalHeritageHouse",
  "culturalHeritageHouseId",
  "longTermMortgageHouse",
  "winWinRentalHouse",
  "houses",
  "presaleRights",
  // SR1225-36 — 개수만 받은 권리(증여세 마법사 · §89② 예외 판정 불가)
  "undatedRightCount",
  "sellingHouseId",
  "knownHouseExclusionCount",
  "inheritedHouseExclusionCount",
  // S07-11 — STEP 0.95 §155②③ 제외 정본 결과 echo(서브트리가 같은 판정을 다른 입력으로 다시 하지 않는다)
  "inheritedHouseExclusionDetail",
  "knownHouseExclusionHouseIds",
  "noMergeRosterInputPath",
  // 혼인합가 1199 — 명부 밖 장기임대주택의 혼인 전 보유자
  "rentalHousingException",
  "replacementHouse",
  "rightThreeYearException",
  "mergedHouseholdFirstHouse",
  "inheritedRightChoiceWhenBothHeld",
  // OH-22 — §154⑤ 단서 최종 1주택 재기산 처분 이력
  "finalOneHouseRestart",
  // 보유 중 비거주 기간(§154⑧2호) — 판정 메뉴 전용
  "nonResidentHoldingPeriod",
  // 보유 중 주택 외 용도 사용 기간(집행기준 89-154-24) — 판정 메뉴 전용
  "nonHousingUsePeriod",
  // G3-4 — 토지 출자 원조합원 완공APT의 §154① 보유 기산일(사용승인일). 엔진이 채운다
  "exemptionHoldingStartDate",
  // #12 — 토지 출자 원조합원 완공APT의 입주권 전환일(= 관리처분계획 인가일) — 거주요건 예외 판정. 엔진이 채운다
  "residenceRightConversionDate",
  // #12 — 재개발 신축주택이 된 입주권의 취득일(승계일 · 토지 출자는 인가일) — §156의2⑥ 신축주택 갈래. 엔진이 채운다
  "newBuildRightAcquisitionDate",
  // 결정 #33·#34·#38 — 증여받은 주택의 증여자와 같은 세대 사실
  "giftHouseholdBasis",
  // 재개발 승계조합원 증여 승계의 세대 사실 상태 — 확인 필요 고지용(엔진이 채운다 · 계획서 redev-successor-gift-holding D-6)
  "redevSuccessorGift",
  // 결정 #42 — 조특법 §71의2 후보 중 사실을 확정하지 못한 건(엔진이 채운다 · 주택 수 제외 스텝의 echo)
  "popDecline71_2Unconfirmed",
  // 2026-11 리뷰 I-07 — 판정 메뉴 거주 구간(기한 말일 현재 거주)
  "residenceIntervals",
  // §154⑧1호 — 자가 재건축 보유·거주 통산 사실
  "selfRebuiltHouse",
  // 부수토지 카드(F-13)의 거주요건 사실 — 엔진이 채운다(ㄱ · later-land-residence)
  "actualAcquisitionDates",
  "landWasRegulatedAtAcquisition",
  "landHoldingResidenceMonths",
  "landRequirementResidenceMonths",
  "landSameHousehold",
  "transferType",
  // 부담부증여 수증자의 세대 echo — §155④⑤ 의제 게이트(`donee-household.ts`)
  "doneeHousehold",
  // §155⑳ 불성립 표식 — §156의2⑤ 대체주택 술어가 읽는다(엔진이 채운다 · STEP 0.96)
  "rentalResidenceUnmet",
] as const;

const _frozenKeyGuards: [
  // 목록이 판정 입력을 **덜** 덮으면 실패 — 새 필드가 늘었는데 여기 안 적은 경우.
  Exclude<keyof OneHouseJudgeInput, (typeof JUDGE_INPUT_KEYS)[number]> extends never ? true : never,
  // 목록에 **없는 필드**가 있으면 실패 — 판정 입력에서 빠졌는데 여기 남아 있는 경우.
  Exclude<(typeof JUDGE_INPUT_KEYS)[number], keyof OneHouseJudgeInput> extends never ? true : never,
] = [true, true];
void _frozenKeyGuards;

/** 판정 관련 필드를 **전부 비기본값으로** 채운 입력 — 왕복 항등의 시료. */
const MAXIMAL: Partial<TransferTaxInput> = {
  propertyType: "housing",
  acquisitionDate: D("2016-03-04"),
  transferDate: D("2024-07-08"),
  transferPrice: 1_450_000_000,
  totalPropertyTransferPrice: 1_900_000_000,
  burdenedGiftDenominator: 1_700_000_000,
  isUnregistered: false,
  acquisitionCause: "inheritance",
  nonHousingToHousingConversion: {
    residentialUseStartDate: D("2018-02-01"),
    residenceMonthsTrimmed: 7,
  },
  oneHouseUnitRole: "house",
  appurtenantHouseVerdict: {
    isExempt: true,
    isPartialExempt: false,
    houseAcquisitionDate: D("2015-01-02"),
    carryoverOneHouseExcluded: false,
  },
  isOneHousehold: true,
  householdHousingCount: 2,
  marriageMerge: { marriageDate: D("2020-05-06") },
  parentalCareMerge: { mergeDate: D("2019-09-10"), parentAge: "over_60" as const },
  isFirstTransferredInMerge: true,
  residencePeriodMonths: 37,
  actualAcquisitionDates: { building: D("2017-02-03"), land: D("2017-02-03") },
  landWasRegulatedAtAcquisition: true,
  landHoldingResidenceMonths: 25,
  landRequirementResidenceMonths: 13,
  landSameHousehold: { cause: "gift", basisDate: new Date("2016-03-01"), residenceMonths: 25 },
  transferType: "regular",
  residenceIntervals: [{ start: new Date("2019-01-01"), end: new Date("2022-01-31") }],
  residenceTransitionAcquisitionDate: D("2017-01-03"),
  isRegulatedArea: true,
  wasRegulatedAtAcquisition: true,
  regionCode: "1168010100",
  regionInDesignatedDistrict: true,
  decedentSameHouseholdBeforeInheritance: true,
  decedentCohabitationResidenceMonths: 19,
  decedentCohabitationHoldingStartDate: D("2011-08-08"),
  generalHouseGiftedFromDecedentWithin2yr: true,
  generalHouseGiftDate: D("2019-03-04"),
  generalHouseRightAtInheritance: "redevelopment_right",
  oneHouseExemptionProviso: { reason: "overseas_migration", departureDate: D("2024-01-15"), departureOnlyHouse: true },
  temporaryTwoHouse: {
    previousAcquisitionDate: D("2016-03-04"),
    newAcquisitionDate: D("2022-06-07"),
    publicInstitutionRelocation: true,
  },
  ruralHouse: { kind: "farm_exit", isOutsideCapitalEupMyeon: true, ownerResidenceYears: 7 },
  unavoidableOutsideCapitalHouse: { regionCode: "4311110100", reason: "illness", resolvedDate: D("2023-04-04") },
  culturalHeritageHouse: true,
  culturalHeritageHouseId: "heritage-row",
  houses: [
    {
      id: "sell",
      acquisitionDate: D("2016-03-04"),
      officialPrice: 800_000_000,
      region: "capital",
      isInherited: false,
      isLongTermRental: false,
      isApartment: true,
      isOfficetel: false,
      isUnsoldHousing: false,
    },
  ],
  presaleRights: [
    { id: "rr", type: "redevelopment_right", memberOrigin: "successor" as const, acquisitionDate: D("2018-01-01"), region: "capital" },
  ],
  undatedRightCount: 1, // SR1225-36
  sellingHouseId: "sell",
  knownHouseExclusionCount: 1,
  inheritedHouseExclusionCount: 1,
  inheritedHouseExclusionDetail: {
    soleExcludedCount: 1,
    coExcludedCount: 0,
    excludedCount: 1,
    sameHouseholdDisqualifiedCount: 0,
    householdUnconfirmedCount: 0,
    rankingDisqualifiedCount: 0,
    excludedHouses: [{ houseId: "inherited-house", basis: "sole" }],
    eligibleSoleCount: 1,
    eligibleCoMinorityCount: 0,
    generalHouseNotHeldCount: 0,
    inheritedDateUnknownCount: 0,
    sameInheritanceAsSoldCount: 0,
    rankingDisqualifiedCoMinorityCount: 0,
    unexcludedCoMinorityHouseIds: [],
    coveredBySpecialActHouseIds: [],
  },
  knownHouseExclusionHouseIds: ["inherited-house"],
  noMergeRosterInputPath: true,
  rentalHousingException: {
    applyException: true,
    scenario: "A",
    rentalUnits: [{ mergeOrigin: "counterpart_side" }],
  } as unknown as TransferTaxInput["rentalHousingException"],
  replacementHouse: {
    businessApprovalDate: D("2019-02-02"),
    completionDate: D("2023-03-03"),
    replacementResidenceMonths: 15,
    willResideNewHouse: true,
  },
  rightThreeYearException: {
    kind: "new_house",
    completionDate: D("2022-04-04"),
    movedInWithin3Years: true,
    residedOneYearOrMore: true,
  },
  mergedHouseholdFirstHouse: { kind: "succeeded_right", ownedBeforeRight: true },
  inheritedRightChoiceWhenBothHeld: "redevelopment_right",
  finalOneHouseRestart: {
    hadOtherHouseDisposal: true,
    disposals: [{ kind: "gift", date: D("2021-05-05"), temporaryTwoHouseSpecial: false }],
  },
  nonResidentHoldingPeriod: { startDate: D("2019-01-01"), endDate: D("2020-06-01"), residedAtConversion: true },
  nonHousingUsePeriod: { startDate: D("2021-01-01"), endDate: D("2021-09-01") },
  exemptionHoldingStartDate: D("2021-02-03"),
  residenceRightConversionDate: D("2020-01-10"),
  newBuildRightAcquisitionDate: D("2016-03-01"),
  giftHouseholdBasis: {
    giftDate: D("2019-03-04"),
    donorAcquisitionDate: D("2012-05-06"),
    continuousSameHousehold: true,
    householdHoldingStartDate: D("2014-07-08"),
  },
};

describe("P2 — 판정 입력 왕복 (세액 불변의 근거)", () => {
  it("J-1 사실로 분해했다 조립하면 판정 입력과 **완전히 같다** (전 필드 비기본값)", () => {
    const input = baseTransferInput(MAXIMAL);
    const round = toOneHouseJudgeInput(extractOneHouseFacts(input), extractOneHouseSale(input));
    const projected = Object.fromEntries(JUDGE_INPUT_KEYS.map((k) => [k, input[k]]));
    expect(round).toEqual(projected);
  });

  it("J-2 왕복 결과의 키 집합 = 동결 목록 (조립부가 조용히 필드를 빠뜨리지 않는다)", () => {
    const input = baseTransferInput(MAXIMAL);
    const round = toOneHouseJudgeInput(extractOneHouseFacts(input), extractOneHouseSale(input));
    expect(Object.keys(round).sort()).toEqual([...JUDGE_INPUT_KEYS].sort());
  });

  it("J-3 값이 없는 입력도 왕복에서 **키가 사라지지 않는다** (undefined ≠ 미존재)", () => {
    const input = baseTransferInput();
    const round = toOneHouseJudgeInput(extractOneHouseFacts(input), extractOneHouseSale(input));
    expect(Object.keys(round).sort()).toEqual([...JUDGE_INPUT_KEYS].sort());
  });

  it("J-4 `household` 묶음이 혼인·동거봉양을 뒤섞지 않는다", () => {
    const only = (over: Partial<TransferTaxInput>) =>
      extractOneHouseFacts(baseTransferInput(over)).household;
    expect(only({ marriageMerge: { marriageDate: D("2020-01-01") } })).toMatchObject({
      marriageDate: D("2020-01-01"),
      parentalCareMergeDate: undefined,
    });
    expect(only({ parentalCareMerge: { mergeDate: D("2021-02-02"), parentAge: "over_60" as const } })).toMatchObject({
      marriageDate: undefined,
      parentalCareMergeDate: D("2021-02-02"),
    });
  });
});

/**
 * 아래는 **필드별 구별력**이다. 각 짝의 두 값이 갈리지 않으면 그 사실은 안전망 밖이다.
 * 짝의 차이는 한 축뿐이어야 한다 — 두 축을 동시에 바꾸면 무엇이 판정을 갈랐는지 알 수 없다.
 */
describe("P2 — 판정 사실이 계산기까지 도달한다 (긍정·음성 짝)", () => {
  const REGULATED_SHORT = { wasRegulatedAtAcquisition: true, residencePeriodMonths: 0 } as const;

  it("J-5 §154① 단서 — 해외이주 출국(2호 나목)", () => {
    expect(
      exempt({
        ...REGULATED_SHORT,
        oneHouseExemptionProviso: { reason: "overseas_migration", departureDate: D("2023-09-01"), departureOnlyHouse: true },
      }),
    ).toBe(true);
    expect(exempt(REGULATED_SHORT)).toBe(false);
  });

  it("J-6 §154① 경과규정은 **수증자 실제 취득일**로 본다 (이월과세)", () => {
    // 2017-08-03 이전 취득이면 조정지역이라도 거주요건 면제.
    expect(exempt({ ...REGULATED_SHORT, residenceTransitionAcquisitionDate: D("2016-01-01") })).toBe(
      true,
    );
    expect(exempt({ ...REGULATED_SHORT, residenceTransitionAcquisitionDate: D("2019-01-01") })).toBe(
      false,
    );
  });

  it("J-7 §154⑧3호 — 동일세대 상속은 상속개시 전 거주를 통산한다", () => {
    const base = {
      wasRegulatedAtAcquisition: true,
      residencePeriodMonths: 6,
      decedentSameHouseholdBeforeInheritance: true,
      decedentCohabitationResidenceMonths: 30,
    } as const;
    expect(exempt({ ...base, acquisitionCause: "inheritance" })).toBe(true);
    expect(exempt(base)).toBe(false); // 취득원인이 없으면 통산하지 않는다
    expect(exempt({ ...base, acquisitionCause: "inheritance", decedentCohabitationResidenceMonths: 3 })).toBe(
      false,
    );
    expect(
      exempt({ ...base, acquisitionCause: "inheritance", decedentSameHouseholdBeforeInheritance: false }),
    ).toBe(false);
  });

  it("J-8 보유 기산 — 동일세대 상속은 피상속인 보유기간을 통산한다", () => {
    const base = {
      acquisitionDate: D("2023-06-01"), // 단독으로는 보유 2년 미달
      acquisitionCause: "inheritance",
      decedentSameHouseholdBeforeInheritance: true,
    } as const;
    expect(exempt({ ...base, decedentCohabitationHoldingStartDate: D("2012-01-01") })).toBe(true);
    expect(exempt(base)).toBe(false);
  });

  it("J-9 §155① 일시적 2주택", () => {
    const temp = {
      householdHousingCount: 2,
      temporaryTwoHouse: {
        previousAcquisitionDate: D("2018-01-01"),
        newAcquisitionDate: D("2022-06-01"),
      },
    } as const;
    expect(exempt(temp)).toBe(true);
    expect(exempt({ householdHousingCount: 2 })).toBe(false);
  });

  it("J-10 §155① 처분기한은 **신규 취득 당시 두 주택의 조정 여부 + 양도일**로 갈린다 (완화 2022-05-10 이전)", () => {
    // #30 — 조정 여부는 신규 취득일 기준 두 주택의 선언·소재지다. 양도일 기준 `isRegulatedArea` 토글이 아니다.
    const pre = {
      householdHousingCount: 2,
      acquisitionDate: D("2016-01-01"),
      transferDate: D("2021-06-01"),
      temporaryTwoHouse: {
        previousAcquisitionDate: D("2016-01-01"),
        newAcquisitionDate: D("2019-01-01"), // 양도까지 2.4년
      },
    } as const;
    const withFacts = (previous: boolean, next: boolean) => ({
      ...pre,
      temporaryTwoHouse: { ...pre.temporaryTwoHouse, previousHouseRegulatedAtNewAcquisition: previous, newHouseRegulatedAtAcquisition: next },
    });
    expect(exempt(withFacts(true, false))).toBe(true); // 한쪽만 조정 — 3년 이내
    expect(exempt(withFacts(true, true))).toBe(false); // 조정→조정 — 2년 초과
    expect(exempt({ ...pre, isRegulatedArea: false })).toBe(false); // 미입력은 불성립 독법(조정→조정) — 대리 지표(isRegulatedArea)가 아니다
  });

  it("J-11 §155④⑤ 합가 — 합가일·선양도가 모두 있어야 의제", () => {
    /**
     * 명부(`houses`+`sellingHouseId`+합가 전 소유 쪽)가 **있어야** 합가 전 구성이 「성립」으로
     * 판정된다(2026-10-05 정책 — 「모름」은 불성립, `merge-composition-unknown-unfavorable.plan.md`
     * §3-1). 이 테스트의 관심은 날짜·선양도 축이므로 구성은 항상 성립하게 채운다.
     */
    const merge = {
      householdHousingCount: 2,
      isFirstTransferredInMerge: true,
      acquisitionDate: D("2018-01-01"),
      transferDate: D("2025-06-01"),
      houses: [
        {
          id: "sell",
          region: "capital" as const,
          acquisitionDate: D("2018-01-01"),
          officialPrice: 300_000_000,
          isInherited: false,
          isLongTermRental: false,
          isApartment: false,
          isOfficetel: false,
          isUnsoldHousing: false,
        },
        {
          id: "h1",
          region: "capital" as const,
          acquisitionDate: D("2019-01-01"),
          officialPrice: 300_000_000,
          isInherited: false,
          isLongTermRental: false,
          isApartment: false,
          isOfficetel: false,
          isUnsoldHousing: false,
          mergeOrigin: "counterpart_side" as const,
        },
      ],
      sellingHouseId: "sell",
    };
    expect(exempt({ ...merge, marriageMerge: { marriageDate: D("2020-01-01") } })).toBe(true);
    expect(exempt({ ...merge, parentalCareMerge: { mergeDate: D("2020-01-01"), parentAge: "over_60" as const } })).toBe(true);
    expect(exempt(merge)).toBe(false); // 합가 사실 없음
    expect(
      exempt({
        ...merge,
        isFirstTransferredInMerge: false,
        marriageMerge: { marriageDate: D("2020-01-01") },
      }),
    ).toBe(false); // 선양도 아님
  });

  it("J-12 §155⑥ 문화유산 · §155⑦ 농어촌 · §155⑧ 부득이", () => {
    const two = { householdHousingCount: 2 } as const;
    expect(exempt({ ...two, culturalHeritageHouse: true })).toBe(true);
    expect(
      exempt({
        ...two,
        ruralHouse: { kind: "inherited", isOutsideCapitalEupMyeon: true, decedentResidenceYears: 6 },
      }),
    ).toBe(true);
    expect(exempt({ ...two, unavoidableOutsideCapitalHouse: { regionCode: "4311110100", reason: "work", unresolvedAtTransfer: true } })).toBe(true);
    expect(exempt(two)).toBe(false);
  });

  it("J-13 §156의2⑤ 대체주택", () => {
    const two = { householdHousingCount: 2 } as const;
    expect(
      exempt({
        ...two,
        replacementHouse: {
          businessApprovalDate: D("2019-01-01"),
          completionDate: D("2023-01-01"),
          replacementResidenceMonths: 14,
          willResideNewHouse: true,
        },
      }),
    ).toBe(true);
    expect(exempt(two)).toBe(false);
  });

  it("J-14 §91① 미등기는 비과세를 배제한다", () => {
    expect(exempt({})).toBe(true);
    expect(exempt({ isUnregistered: true })).toBe(false);
  });

  it("J-15 주택 수 스칼라 · 1세대 선언 · 자산 종류 게이트", () => {
    expect(exempt({})).toBe(true);
    expect(exempt({ householdHousingCount: 2 })).toBe(false);
    expect(exempt({ isOneHousehold: false })).toBe(false);
    expect(exempt({ propertyType: "land" })).toBe(false);
  });

  it("J-16 고가주택 판정은 **양도일 기준 금액**을 쓴다 (G-5)", () => {
    // 10억 양도: 2021-12-08 이후는 12억 이하라 전액 비과세, 그 전날은 9억 초과라 일부 과세.
    // 두 날짜 모두 §154⑤ 단서 구간 — 처분 이력 「없음」을 답한 세대로 둔다(미답이면 결정 #36에 따라 재기산으로 보아 과세).
    const none = { finalOneHouseRestart: { hadOtherHouseDisposal: false, disposals: [] } };
    expect(run({ transferPrice: 1_000_000_000, transferDate: D("2021-12-08"), ...none }).isExempt).toBe(true);
    expect(run({ transferPrice: 1_000_000_000, transferDate: D("2021-12-07"), ...none }).isExempt).toBe(false);
  });

  it("J-17 12억 안분 분모는 **합계액**이다 (지분·일괄양도)", () => {
    const a = run({ transferPrice: 1_000_000_000 });
    const b = run({ transferPrice: 1_000_000_000, totalPropertyTransferPrice: 2_000_000_000 });
    expect(a.isExempt).toBe(true);
    expect(b.isExempt).toBe(false); // 합계 20억 → 고가주택
  });

  it("J-18 F-13 부수토지 카드는 **짝 주택의 판정**을 따른다", () => {
    const land = {
      oneHouseUnitRole: "appurtenant_land",
      appurtenantHouseVerdict: {
        isExempt: true,
        isPartialExempt: false,
        houseAcquisitionDate: D("2015-01-01"),
        carryoverOneHouseExcluded: false,
      },
    } as const;
    expect(exempt(land)).toBe(true);
    expect(exempt({ ...land, appurtenantHouseVerdict: undefined })).toBe(false);
  });

  it("J-19 §154⑤ 단서 — 용도변경 주택은 거주기간 통산 규칙이 다르다", () => {
    const base = {
      wasRegulatedAtAcquisition: true,
      residencePeriodMonths: 30,
      acquisitionCause: "inheritance",
      decedentSameHouseholdBeforeInheritance: true,
      decedentCohabitationResidenceMonths: 30,
    } as const;
    expect(exempt(base)).toBe(true);
    expect(
      exempt({
        ...base,
        residencePeriodMonths: 6,
        nonHousingToHousingConversion: {
          residentialUseStartDate: D("2022-01-01"),
          residenceMonthsTrimmed: 4,
        },
      }),
    ).toBe(false); // 용도변경이면 통산하지 않고 실거주 6개월만 본다
  });

  it("J-20 취득 당시 조정지역은 `regionCode`로 정밀 판정한다", () => {
    const short = { residencePeriodMonths: 0, wasRegulatedAtAcquisition: true } as const;
    // 비조정 지역 코드가 붙으면 boolean 선언보다 코드가 우선한다.
    expect(exempt({ ...short, regionCode: "4813010100" })).toBe(true);
    expect(exempt(short)).toBe(false);
  });

  /**
   * 참고 — `knownHouseExclusionCount`·`knownHouseExclusionHouseIds`는 계산기 파이프라인
   * (`calculateTransferTax`)을 거치면 STEP 0.9가 **항상 실제 제외 건수·행 id로 재계산**하므로
   * (`runHouseCountExclusionStep`) `exempt()`(전체 파이프라인)로는 주입값을 관측할 수 없다 —
   * 사용자 입력이 아니라 echo이기 때문이다. 왕복 자체는 J-1~J-3(MAXIMAL)이 이미 전 필드 공통으로
   * 증명하고, 이 값이 실제로 합가 전 구성 판정을 가르는 동작은
   * `one-house-merge-composition.anchor.test.ts`(직접 `checkExemption` 호출, 파이프라인
   * 재계산 없음)에서 검증한다.
   */
});

/**
 * §89②(주택 + 조합원입주권·분양권) 축.
 *
 * 🔴 이 축의 예외 사실은 **버려도 세액이 그대로**다 — 판정이 「배제 확정」이 아니라 `undetermined`
 *    (종전 동작 유지 + 고지)로 가기 때문이다. 그래서 세액이 아니라 **고지가 가리키는 조문**을 본다.
 *    세액만 단언하면 이 축 전체가 구별력 0이 된다(실측).
 */
describe("P2 — §89② 배제 예외 사실 (고지 조문으로 관측)", () => {
  const S892 = {
    householdHousingCount: 1,
    acquisitionDate: D("2016-01-01"),
    presaleRights: [
      { id: "rr", type: "redevelopment_right" as const, memberOrigin: "successor" as const, acquisitionDate: D("2018-01-01"), region: "capital" as const },
    ],
  };

  it("J-21 §156의2④ 3년 초과 예외 — 선언하면 인정, 없으면 판정 불가", () => {
    expect(
      exempt({
        ...S892,
        rightThreeYearException: {
          kind: "new_house",
          completionDate: D("2022-01-01"),
          movedInWithin3Years: true,
          residedOneYearOrMore: true,
        },
      }),
    ).toBe(true);
    expect(openArticles(S892)).toContain("§156의2 ④");
  });

  it("J-22 §156의2⑧⑨ 합가 — 선언하면 고지가 사라진다", () => {
    const merged = {
      ...S892,
      marriageMerge: { marriageDate: D("2020-01-01") },
      isFirstTransferredInMerge: true,
    };
    expect(openArticles({ ...merged, mergedHouseholdFirstHouse: { kind: "house_only" } })).toBe("");
    expect(openArticles(merged)).toContain("§156의2 ⑨");
  });

  it("J-23 §156의2⑥⑦ 상속 권리 — 상속개시일(날짜)·일반주택 증여 단서가 갈래를 바꾼다", () => {
    // 결정 #8 — 「상속개시 당시 보유」는 선언 토글이 아니라 입주권 `inheritedDate`로 판정한다(일반주택 2016-01-01 ≤ 상속개시 2017-01-01).
    const inherited = {
      ...S892,
      presaleRights: [{ ...S892.presaleRights[0], isInherited: true, inheritedDate: D("2017-01-01") }],
    };
    expect(openArticles(inherited)).toBe(""); // ⑥ 성립 — 고지 없음
    // 상속개시일을 모르면(칸 비움) 불성립 + 확인 필요 — 종전의 「판정 불가·비과세 유지」가 아니다.
    const undated = { ...S892, presaleRights: [{ ...S892.presaleRights[0], isInherited: true }] };
    expect(openArticles(undated)).toContain("상속개시일이 없어");
    expect(exempt(undated)).toBe(false);
    // 상속개시일 소급 2년 내 피상속인 증여분이면 그 갈래에서 탈락해 ④ 축으로 넘어간다.
    expect(openArticles({ ...inherited, generalHouseGiftedFromDecedentWithin2yr: true })).toContain(
      "§156의2 ④",
    );
  });

  it("J-24 §156의2⑮ 선택 — 피상속인이 다른 종류 권리를 보유한 경우", () => {
    const both = {
      ...S892,
      presaleRights: [
        { ...S892.presaleRights[0], isInherited: true, decedentOwnedOtherRightTypeAtDeath: true },
      ],
    };
    const dated = {
      ...both,
      presaleRights: [{ ...both.presaleRights[0], inheritedDate: D("2017-01-01") }],
    };
    // ⑮ 선택이 「다른 종류의 권리 미소유」만 면제해 ⑥이 성립한다(고지 없음) / 선택이 없으면 일반 권리로 ④ 축.
    expect(openArticles({ ...dated, inheritedRightChoiceWhenBothHeld: "redevelopment_right" })).toBe("");
    expect(openArticles(dated)).toContain("§156의2 ④");
  });

  it("J-25 §156의2⑦ 후단 — 상속주택 보유 세대의 일반주택 한정", () => {
    const withInheritedHouse = {
      ...S892,
      householdHousingCount: 2,
      houses: [
        { id: "sell", acquisitionDate: D("2016-01-01"), officialPrice: 500_000_000, region: "capital" as const, isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false },
        { id: "inh", acquisitionDate: D("2021-01-01"), officialPrice: 300_000_000, region: "capital" as const, isInherited: true, inheritedDate: D("2021-01-01"), isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false },
      ],
      sellingHouseId: "sell",
    };
    // 🔴 ⑦ 후단이 날짜로 닫히면 남는 것은 3년 경과 예외(④·§75①) **미선언**뿐이다 — 2026-10-08부터 미선언은
    //    배제(모름=불리)라 과세다.
    expect(exempt(withInheritedHouse)).toBe(false);
    // A3 OH-12b(2026-09-26) — 일반주택 2016 취득 · 상속 2021이면 「상속개시 당시 보유」가 **날짜로 확인**된다
    //   (§155② 경로와 같은 leaf `qualifiesAsInheritanceGeneralHouse`) ⇒ 선언 없이도 ⑦ 후단이 닫힌다.
    expect(openArticles(withInheritedHouse)).not.toContain("§156의2 ⑦");
    // 상속개시일을 모르면(API 직접) 날짜로 확인할 수 없어 불성립 + 확인 필요다(종전 J-25의 구별력을 이 갈래로 옮겼다).
    //   🔑 공동상속(소수지분)으로 둔다 — §155③에는 「상속개시 당시 보유」 괄호가 없어 날짜 없이도 주택수가 준다.
    //   단독상속이면 2026-10-04 「모름은 불리하게」로 §155② 제외가 먼저 배제돼 이 갈래에 오지 않는다.
    const undated = {
      ...withInheritedHouse,
      houses: [
        withInheritedHouse.houses[0],
        { ...withInheritedHouse.houses[1], inheritedDate: undefined, isCoInherited: true, isLargestCoInheritedShareholder: false },
      ],
    };
    // 2026-11 D-42 · Q-16 (A) — 공동상속 소수지분은 ⑦1호 「상속받은 주택」이 아니다(② 풀만). §155③으로 주택 수에서 빠지고
    //   §156의2③④를 직접 적용하므로 ⑦ 후단의 상속개시일 확인을 묻지 않는다 — 이 사실관계는 3년 경과 예외 미선언으로 과세다.
    //   ⑦ 후단 「상속개시일 모름 = 불성립 + 확인 필요」(결정 #8)의 구별력은 단독상속 시료로 옮겼다(`article-89-2-two-house-axis.anchor.test.ts`).
    expect(exempt(undated)).toBe(false);
    expect(openArticles(undated)).not.toContain("§156의2 ⑦1호");
    expect(openArticles(undated)).toContain("3년이 지나");
  });

  it("J-26 권리 자체가 없으면 이 축은 발동하지 않는다 (긍정 짝)", () => {
    expect(openArticles({ householdHousingCount: 1, acquisitionDate: D("2016-01-01") })).toBe("");
  });
});

/**
 * §155④⑤ 합가 — 「모름」 불성립이 **결론을 가를 때만** 계산기 결과(warnings)에 확인 필요를
 * 고지한다(2026-10-05 `merge-composition-unknown-unfavorable.plan.md` §3-1 — §155⑳ 선례와
 * 같은 모양). `resolveMergeCompositionConfirmNotice`가 `transfer-tax.ts`까지 도달하는지 본다.
 */
describe("P2 — §155④⑤ 합가 「모름」 확인 필요 고지 (결론을 가를 때만)", () => {
  const mergeHouse = (id: string, acq: string, mergeOrigin?: "seller_side" | "counterpart_side") => ({
    id,
    region: "capital" as const,
    acquisitionDate: D(acq),
    officialPrice: 300_000_000,
    isInherited: false,
    isLongTermRental: false,
    isApartment: false,
    isOfficetel: false,
    isUnsoldHousing: false,
    ...(mergeOrigin ? { mergeOrigin } : {}),
  });
  const base = {
    acquisitionDate: D("2015-01-01"),
    marriageMerge: { marriageDate: D("2020-01-01") },
    isFirstTransferredInMerge: true,
    householdHousingCount: 2,
    sellingHouseId: "sell",
    wasRegulatedAtAcquisition: false,
  };
  const mergeNotices = (over: Partial<TransferTaxInput>) =>
    (run(over).warnings ?? []).filter((w) => w.includes("§155④⑤") && w.includes("확인 필요"));

  it("합가 전 소유 쪽 미입력 — 다른 요건은 전부 충족 → 확인 필요 고지", () => {
    const houses = [mergeHouse("sell", "2015-01-01"), mergeHouse("h1", "2018-01-01")];
    expect(mergeNotices({ ...base, houses })).toHaveLength(1);
  });

  it("긍정 짝 — 소유 쪽을 입력하면(배우자 쪽) 비과세가 되어 고지가 없다", () => {
    const houses = [mergeHouse("sell", "2015-01-01"), mergeHouse("h1", "2018-01-01", "counterpart_side")];
    expect(exempt({ ...base, houses })).toBe(true);
    expect(mergeNotices({ ...base, houses })).toEqual([]);
  });

  it("음성 짝 — 다른 주택을 합가 후 취득(날짜로 이미 불성립 확정) → 「모름」이 아니므로 고지 없다", () => {
    const houses = [mergeHouse("sell", "2015-01-01"), mergeHouse("h1", "2022-06-01")];
    expect(exempt({ ...base, houses })).toBe(false);
    expect(mergeNotices({ ...base, houses })).toEqual([]);
  });

  it("음성 짝 — §154① 보유·거주도 미충족(결론이 합가 하나로 갈리지 않음) → 고지 없다", () => {
    // acquisitionDate를 2017-08-03(거주요건 경과규정 기준일) 이후로 둔다 — 그 전 취득은
    // `prePolicyExemptResidence`로 거주요건이 면제되어 이 축(§154① 미충족)을 관측하지 못한다.
    const houses = [mergeHouse("sell", "2018-01-01"), mergeHouse("h1", "2019-01-01")];
    expect(
      mergeNotices({
        ...base,
        acquisitionDate: D("2018-01-01"),
        houses,
        wasRegulatedAtAcquisition: true,
        residencePeriodMonths: 0,
      }),
    ).toEqual([]);
  });
});

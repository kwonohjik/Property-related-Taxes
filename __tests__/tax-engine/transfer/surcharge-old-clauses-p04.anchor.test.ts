/**
 * anchor — P-04-a 구 §167의10①5호 요양급여 게이트(MHS2612-MS-10) · `resolveDeemedSurchargeExclusion` 반환형 `{ reason, notices }`.
 * route 관측은 `__tests__/calc/surcharge-old-clauses-p04-route.anchor.test.ts`.
 *
 * 구 5호(2023.2.28. 전)는 「60세 이상의 직계존속(어느 한 사람이 60세 미만인 경우 포함)」만 정하고 요양급여 갈래가 없다 —
 * 상류 의제는 §155④ 경로(요양급여 갈래 인정)로 서므로 중과 층에서 `"156_2_8"`(60세 이상만)로 다시 거른다.
 */
import { describe, it, expect } from "vitest";
import { resolveDeemedSurchargeExclusion } from "@/lib/tax-engine/multi-house-surcharge-deemed-exclusion";
import { determineSurchargeExclusion } from "@/lib/tax-engine/multi-house-surcharge-exclusion";
import {
  MULTI_HOUSE,
  TRANSFER,
} from "@/lib/tax-engine/legal-codes";
import type {
  DeemedOneHouseBasis,
  HouseInfo,
  MultiHouseSurchargeInput,
  PresaleRight,
} from "@/lib/tax-engine/types/multi-house-surcharge.types";
import type { ParentalCareParentAge } from "@/lib/tax-engine/types/transfer.types";
import { withRentalResidenceSurchargeHouses } from "@/lib/tax-engine/transfer-tax-mixed-use-rental-residence";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
const house = (id: string, acq: string): HouseInfo => ({
  id,
  acquisitionDate: D(acq),
  officialPrice: 500_000_000,
  region: "capital",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
});
const input = (
  transferDate: string,
  age: ParentalCareParentAge | undefined,
  over: Partial<MultiHouseSurchargeInput> = {},
): MultiHouseSurchargeInput => ({
  houses: [house("selling", "2015-01-01"), house("parent", "2012-01-01")],
  sellingHouseId: "selling",
  transferDate: D(transferDate),
  isOneHousehold: true,
  presaleRights: [],
  deemedOneHouseBy155: "parental_care_merge" as DeemedOneHouseBasis,
  parentalCareMerge: { mergeDate: D("2019-06-01"), ...(age ? { parentAge: age } : {}) },
  ...over,
});
const resolve = (i: MultiHouseSurchargeInput) => resolveDeemedSurchargeExclusion(i, 2, 0, false);
const terminal = (i: MultiHouseSurchargeInput) => determineSurchargeExclusion(i, 2, null, null, new Set(), false, 0, []);

describe("MHS2612-MS-10 resolveDeemedSurchargeExclusion — { reason, notices }", () => {
  it("over_60 · 2021-06-01 — 구 5호 배제 · 설명 없음(양성 짝)", () => {
    const r = resolve(input("2021-06-01", "over_60"));
    expect(r.reason?.type).toBe("parental_care_merge");
    expect(r.notices).toEqual([]);
  });

  it("care_benefit · 2021-06-01 — 배제 없음(reason undefined) · 설명 1건(조문 상수 보간 · 확인 필요 문구 없음)", () => {
    const r = resolve(input("2021-06-01", "care_benefit"));
    expect(r.reason).toBeUndefined();
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0]).toContain(MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD);
    expect(r.notices[0]).toContain(TRANSFER.PARENTAL_CARE_MERGE_EXEMPT);
    expect(r.notices[0]).toContain("「60세 이상」 갈래를 고르세요");
    expect(r.notices[0]).not.toContain("확인 필요");
  });

  it("none · 2021-06-01 — 게이트에는 닿지만 설명은 care_benefit일 때만(문구와 사실이 어긋나지 않게)", () => {
    // 의제가 서지 않는 값이라 실제 경로에는 오지 않는다 — 직접 호출로 문구 조건만 고정한다.
    const r = resolve(input("2021-06-01", "none"));
    expect(r).toEqual({ reason: undefined, notices: [] });
  });

  it("2023-02-28 이후 — 15호 경로(§155 전체 인용)라 게이트에 닿지 않는다", () => {
    const r = resolve(input("2023-03-01", "care_benefit"));
    expect(r.reason?.type).toBe("parental_care_merge");
    expect(r.notices).toEqual([]);
  });

  it("P-04-V2 10-9 §155① 중첩 의제(parental_care_merge_overlap) · 중과 주택 수 2 — 게이트가 같게 돈다", () => {
    const o = (age: ParentalCareParentAge) => resolve(input("2021-06-01", age, { deemedOneHouseBy155: "parental_care_merge_overlap" }));
    expect(o("care_benefit")).toMatchObject({ reason: undefined });
    expect(o("care_benefit").notices).toHaveLength(1);
    expect(o("over_60").reason?.type).toBe("parental_care_merge");
  });

  it("P-04-V2 구 8호(일시적 2주택)가 먼저 서면 그 배제가 남고 설명은 없다 — 구 호 선판정은 연령 게이트 앞", () => {
    const r = resolve(
      input("2021-06-01", "care_benefit", {
        deemedOneHouseBy155: "parental_care_merge_overlap",
        oldClause8TemporaryTwoHouse: true,
      }),
    );
    expect(r.reason?.type).toBe("temporary_two_house");
    expect(r.notices).toEqual([]);
  });
});

describe("MHS2612-MS-10 종단 — 중과 배제 여부가 갈릴 때만 warnings", () => {
  it("care_benefit · 2021-06-01 — 비배제 · warnings에 설명 1건", () => {
    const t = terminal(input("2021-06-01", "care_benefit"));
    expect(t.isExcluded).toBe(false);
    expect(t.warnings).toHaveLength(1);
    expect(t.warnings![0]).toContain(MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD);
  });

  it("over_60 — 배제가 서므로 설명 없음 · 의제 없음 — warnings 키 자체가 없다", () => {
    const t = terminal(input("2021-06-01", "over_60"));
    expect(t.isExcluded).toBe(true);
    expect(t.warnings).toBeUndefined();
    expect(terminal(input("2021-06-01", "care_benefit", { deemedOneHouseBy155: undefined })).warnings).toBeUndefined();
  });
});

/**
 * MHS2612-MS-09 — 구 §167의11①6·7호(주택 1 + 권리 1) 합가 전 보유 구성 · 차감 가드 · 고지(판정이 갈린 바로 그 분기에서 만든다).
 * 시료: 양도 주택 2016 · 입주권 2019 · 혼인 2020-05-01(또는 동거봉양 2014) · 양도 2022-03-02. 중과 주택 수 2(주택 1 + 권리 1).
 */
describe("MHS2612-MS-09 구 6·7호 — 합가 전 보유 구성 · { reason, notices }", () => {
  const RIGHT: PresaleRight = { id: "rt", type: "redevelopment_right", memberOrigin: "successor", acquisitionDate: D("2019-01-01"), region: "capital" };
  const RIGHT09 = { ...RIGHT, acquisitionDate: D("2013-06-01") };
  const marriage = (over: Partial<MultiHouseSurchargeInput> = {}): MultiHouseSurchargeInput => ({
    houses: [house("selling", "2016-01-01")],
    sellingHouseId: "selling",
    transferDate: D("2022-03-02"),
    isOneHousehold: true,
    presaleRights: [RIGHT],
    marriageMerge: { marriageDate: D("2020-05-01") },
    ...over,
  });
  const run = (i: MultiHouseSurchargeInput, subtracted = false) => resolveDeemedSurchargeExclusion(i, 2, 1, subtracted, [RIGHT]);

  it("09-2 미선택 — 배제 없음 + 고지 1건(채널 중립 · 판정 메뉴 공용 입력 · 「보유 주택·권리」 단계 · 확인 필요 · 조문 상수 보간)", () => {
    const r = run(marriage());
    expect(r.reason).toBeUndefined();
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0]).toContain(MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD);
    expect(r.notices[0]).toContain("판정 메뉴(1세대1주택 비과세·다주택 중과 공용 입력)");
    expect(r.notices[0]).toContain("「보유 주택·권리」 단계");
    expect(r.notices[0]).toContain("확인 필요");
  });
  it("09-4 house_only — 7호 배제 · 고지 없음(양성)", () => {
    const r = run(marriage({ mergedHouseholdFirstHouse: { kind: "house_only" } }));
    expect(r.reason?.type).toBe("marriage_merge");
    expect(r.notices).toEqual([]);
  });
  it("09-3 none · 입주권 갈래 · right_only — 사실로 불성립 · 고지 없음(열람 전 기본은 고지 없는 불성립)", () => {
    for (const kind of [{ kind: "none" as const }, { kind: "right_only" as const }, { kind: "succeeded_right" as const, ownedBeforeRight: true }]) {
      expect(run(marriage({ mergedHouseholdFirstHouse: kind })), kind.kind).toEqual({ reason: undefined, notices: [] });
    }
  });
  it("09-5 동거봉양(6호) 미선택 — 불성립 + 동거봉양 근거 상수 고지 · house_only면 6호 배제", () => {
    const pc = marriage({ houses: [house("selling", "2012-01-01")], presaleRights: [RIGHT09], marriageMerge: undefined, parentalCareMerge: { mergeDate: D("2014-01-01"), parentAge: "over_60" } });
    const run09 = (i: MultiHouseSurchargeInput) => resolveDeemedSurchargeExclusion(i, 2, 1, false, [RIGHT09]);
    const r = run09(pc);
    expect(r.reason).toBeUndefined();
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0]).toContain(MULTI_HOUSE.HOUSE_RIGHT_PARENTAL_CARE_MERGE_BASIS_OLD);
    expect(run09({ ...pc, mergedHouseholdFirstHouse: { kind: "house_only" } }).reason?.type).toBe("parental_care_merge");
  });
  it("09-10 차감 가드 — 배우자 차감이 일어난 세대는 혼인 축(7호)을 적용하지 않는다(house_only여도) · 미선택이어도 혼인 축 고지 없음", () => {
    expect(run(marriage({ mergedHouseholdFirstHouse: { kind: "house_only" } }), true)).toEqual({ reason: undefined, notices: [] });
    expect(run(marriage(), true)).toEqual({ reason: undefined, notices: [] });
  });
  it("09-10b 차감 가드는 혼인 축만 — 같은 세대의 동거봉양 축(6호)은 차감과 무관하게 선다", () => {
    const both = marriage({ parentalCareMerge: { mergeDate: D("2020-06-01"), parentAge: "over_60" }, mergedHouseholdFirstHouse: { kind: "house_only" } });
    expect(run(both, false).reason?.type).toBe("marriage_merge");
    expect(run(both, true).reason?.type).toBe("parental_care_merge");
  });
  it("구 1호가 먼저 서면 그 배제가 남고 고지는 없다 · 구 호 시기 밖(2023-03-01) 고지 없음", () => {
    const one = run(
      marriage({ deemedOneHouseBy155: "house_with_redevelopment_right", rightDeemingCitedByOldClause1: true }),
    );
    expect(one.reason?.type).toBe("right_holding_one_house");
    expect(one.notices).toEqual([]);
    expect(run(marriage({ transferDate: D("2023-03-01") })).notices).toEqual([]);
  });
  it("종단 — 미선택 비배제 시 warnings에 고지 1건 · house_only(배제)면 warnings 없음", () => {
    const unknown = determineSurchargeExclusion(marriage(), 2, null, null, new Set(), false, 1, [RIGHT]);
    expect(unknown.isExcluded).toBe(false);
    expect((unknown.warnings ?? []).filter((w) => w.includes("보유 구성을 선택하지 않아"))).toHaveLength(1);
    const ho = determineSurchargeExclusion(marriage({ mergedHouseholdFirstHouse: { kind: "house_only" } }), 2, null, null, new Set(), false, 1, [RIGHT]);
    expect(ho.isExcluded).toBe(true);
    expect(ho.warnings).toBeUndefined();
  });
});

/**
 * MHS2612-MS-09 V9 — 겸용 ⑳ 「명부 없음」 경로(`withRentalResidenceSurchargeHouses`)에 실제로 닿는 계산기 시료는 찾지 못했다(시료는 `asset.multiHouse` 경로를 탄다 —
 * 같은 시료에서 그 경로의 키를 지우면 결론이 바뀌지만 이 함수의 키를 지워도 바뀌지 않았다). 도달 시료가 없으므로 함수를 직접 불러 키가 실린다는 사실과
 * 「선택 키 누락은 컴파일이 못 잡는다」는 것을 고정한다(키 가드는 함수 안에 있다).
 */
describe("MHS2612-MS-09 withRentalResidenceSurchargeHouses — mergedHouseholdFirstHouse 키(도달 시료 없음 · 직접 호출)", () => {
  it("명부 없음(asset.multiHouse 없음) + ⑳ 판정 집합 — source 선언이 multiHouse 리터럴에 실린다", () => {
    const decl = { kind: "house_only" as const };
    const asset = {
      rentalResidenceInput: { isOneHousehold: true, presaleRights: [], mergedHouseholdFirstHouse: decl },
      surchargeFallback: { isRegulatedArea: true },
    } as unknown as MixedUseAssetInput;
    const houses = [house("selling", "2015-01-01")] as unknown as NonNullable<MixedUseAssetInput["multiHouse"]>["houses"];
    const r = withRentalResidenceSurchargeHouses(asset, { surchargeHouses: houses } as never);
    expect(r?.mergedHouseholdFirstHouse).toEqual(decl);
    expect(r?.sellingHouseId).toBe("selling");
  });
});

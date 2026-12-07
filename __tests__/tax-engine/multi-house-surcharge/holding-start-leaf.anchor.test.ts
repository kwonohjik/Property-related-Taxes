/**
 * anchor — 12의2·구 12호 「법 §95④ 보유기간」 기산 leaf (P-03-a · MHS2612-MS-16 · MHS2612-MS-24).
 *
 * L1~L13: `resolveSurchargeHoldingStart` 우선순위 격자(HouseInfo 직접) + 래퍼(`determineMultiHouseSurcharge`) echo·확인 필요 notice.
 * L14~L19: 위기 취득 판정일 leaf `resolveSurchargeCrisisAcquisition`(P-03-c · MHS2612-MS-20 · O-37).
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import {
  HOLDING_START_INHERITANCE_NOTICE,
  HOLDING_START_NON_HOUSE_NOTICE,
  resolveSurchargeCrisisAcquisition,
  resolveSurchargeHoldingStart,
} from "@/lib/tax-engine/multi-house-surcharge-holding-start";
import { defaultRules, makeHouse, makeInput, mockRegulatedHistory, suspensionActive } from "../_helpers/multi-house-mock";

const d = (s: string) => new Date(s);
const ymd = (x: Date) => x.toISOString().slice(0, 10);
const leaf = (over: Parameters<typeof makeHouse>[1]) => {
  const r = resolveSurchargeHoldingStart(makeHouse("s", { acquisitionDate: d("2024-01-15"), ...over }));
  return { kind: r.kind, date: ymd(r.date) };
};

describe("resolveSurchargeHoldingStart — 우선순위 격자", () => {
  it("[L1] 일반 취득 → acquisition · 취득일", () => {
    expect(leaf({})).toEqual({ kind: "acquisition", date: "2024-01-15" });
  });
  it("[L2] holdingPeriodStartDate만(이월과세) → carryover_donor", () => {
    expect(leaf({ holdingPeriodStartDate: d("2010-03-01") })).toEqual({ kind: "carryover_donor", date: "2010-03-01" });
  });
  it("[L3] holdingPeriodStartDate + kind redev_successor_completion", () => {
    expect(leaf({ holdingPeriodStartDate: d("2023-06-01"), holdingPeriodStartKind: "redev_successor_completion" })).toEqual({
      kind: "redev_successor_completion",
      date: "2023-06-01",
    });
  });
  it("[L4] 원조합원 2010-05-01 · 취득 2024-01-15 → original_member_house", () => {
    expect(leaf({ originalMemberHouseAcquisitionDate: d("2010-05-01") })).toEqual({ kind: "original_member_house", date: "2010-05-01" });
  });
  it("[L5] 원조합원 날짜 > 취득일(직접 호출) → 버리고 acquisition", () => {
    expect(leaf({ originalMemberHouseAcquisitionDate: d("2025-01-01") })).toEqual({ kind: "acquisition", date: "2024-01-15" });
  });
  it("[L6] predecessorHouseAcquisitionDate만(자가 재건축) → acquisition(불변)", () => {
    expect(leaf({ predecessorHouseAcquisitionDate: d("2005-01-01") })).toEqual({ kind: "acquisition", date: "2024-01-15" });
  });
  it("[L7] 지분 취득일 → share", () => {
    expect(leaf({ shareAcquisitionDate: d("2020-02-02") })).toEqual({ kind: "share", date: "2020-02-02" });
  });
  it("[L8] 상속 · 취득 2000-01-01 · 개시 2024-01-15 → inheritance", () => {
    expect(leaf({ acquisitionDate: d("2000-01-01"), isInherited: true, inheritedDate: d("2024-01-15") })).toEqual({
      kind: "inheritance",
      date: "2024-01-15",
    });
  });
  it("[L9] 상속 · 취득 2024-01-15 · 개시 2020-01-01(완공 예외) → acquisition — isInherited면 무조건 개시일로 세지 않는다", () => {
    expect(leaf({ isInherited: true, inheritedDate: d("2020-01-01") })).toEqual({ kind: "acquisition", date: "2024-01-15" });
  });
  it("[L10] 상속 · 두 날짜 같음 → acquisition(echo 없음)", () => {
    expect(leaf({ isInherited: true, inheritedDate: d("2024-01-15") })).toEqual({ kind: "acquisition", date: "2024-01-15" });
  });
  it("[L11] 지분 + 상속(개시가 늦음) → share(우선순위 3 > 4 — P-03-V6)", () => {
    expect(
      leaf({ acquisitionDate: d("2000-01-01"), shareAcquisitionDate: d("2010-01-01"), isInherited: true, inheritedDate: d("2024-01-15") }),
    ).toEqual({ kind: "share", date: "2010-01-01" });
  });
  it("[L18] 원조합원 + 지분 → 원조합원이 이긴다(우선순위 2 > 3)", () => {
    expect(leaf({ originalMemberHouseAcquisitionDate: d("2010-05-01"), shareAcquisitionDate: d("2015-01-01") })).toEqual({
      kind: "original_member_house",
      date: "2010-05-01",
    });
  });
});

describe("래퍼 — echo · 확인 필요 notice (MHS2612-MS-16 · MS-24)", () => {
  const run = (houses: ReturnType<typeof makeHouse>[], transfer: string, selling = houses[0].id) =>
    determineMultiHouseSurcharge(
      makeInput(houses, { sellingHouseId: selling, transferDate: d(transfer) }),
      defaultRules,
      mockRegulatedHistory,
      suspensionActive,
      true,
    );
  const sel = (over: Parameters<typeof makeHouse>[1]) =>
    makeHouse("s", { region: "capital", regionCode: "1168010100", acquisitionDate: d("2024-01-15"), ...over });
  const others = [makeHouse("o1", { acquisitionDate: d("2005-01-01") }), makeHouse("o2", { acquisitionDate: d("2006-01-01") })];

  it("[L4 래퍼] 원조합원 기존 2010-05-01 → 한시 유예 + echo(12의2)", () => {
    const r = run([sel({ originalMemberHouseAcquisitionDate: d("2010-05-01") }), ...others], "2025-03-04");
    expect(r.isSurchargeSuspended).toBe(true);
    expect(r.holdingStart).toMatchObject({ kind: "original_member_house", provision: "12의2" });
    expect(ymd(r.holdingStart!.startDate)).toBe("2010-05-01");
    expect(ymd(r.holdingStart!.rowAcquisitionDate)).toBe("2024-01-15");
  });

  it("[L4 대조] 같은 입력에서 원조합원 날짜를 빼면 중과 · echo 없음(MS-16 결함 재현)", () => {
    const r = run([sel({}), ...others], "2025-03-04");
    expect(r.isSurchargeSuspended).toBe(false);
    expect(r.holdingStart).toBeUndefined();
  });

  it("echo는 창 밖 양도에 싣지 않는다(12의2 끝 2026-11-09 다음날)", () => {
    const base = [sel({ originalMemberHouseAcquisitionDate: d("2010-05-01") }), ...others];
    expect(run(base, "2026-11-09").holdingStart?.provision).toBe("12의2");
    expect(run(base, "2026-11-10").holdingStart).toBeUndefined();
    expect(run(base, "2022-05-09").holdingStart).toBeUndefined();
    expect(run(base, "2022-05-10").holdingStart?.provision).toBe("12의2");
  });

  it("구 12호 10년 보유 배제 반환부에도 echo가 붙는다 — provision 12", () => {
    const r = run([sel({ acquisitionDate: d("2015-01-15"), originalMemberHouseAcquisitionDate: d("2005-05-01") }), ...others], "2020-03-02");
    expect(r.exclusionReasons.map((e) => e.type)).toContain("long_holding_10y_until_2020_06_30");
    expect(r.holdingStart).toMatchObject({ kind: "original_member_house", provision: "12" });
  });

  it("[L12] 상속 권리 완공 반례 — 보유 0 반사실과 결론이 갈리면 확인 필요 1줄, 개시 = 참값이면 0줄", () => {
    const inh = (inheritedDate: string) =>
      sel({ acquisitionDate: d("2010-01-01"), isInherited: true, inheritedDate: d(inheritedDate), decedentSameHouseholdAtInheritance: true });
    const hit = run([inh("2020-01-01"), ...others], "2025-03-04");
    expect(hit.holdingStart).toMatchObject({ kind: "inheritance" });
    expect(hit.warnings.filter((w) => w === HOLDING_START_INHERITANCE_NOTICE)).toHaveLength(1);
    const same = run([inh("2024-01-15"), ...others], "2025-03-04");
    expect(same.warnings).not.toContain(HOLDING_START_INHERITANCE_NOTICE);
  });

  it("[L13] originalMemberNonHouse — 기산 불변(완공일) · 가장 이른 날 반사실과 갈리면 확인 필요 1줄", () => {
    const row = sel({ originalMemberNonHouse: true });
    expect(leaf({ originalMemberNonHouse: true })).toEqual({ kind: "acquisition", date: "2024-01-15" });
    const r = run([row, ...others], "2025-03-04");
    expect(r.holdingStart).toBeUndefined();
    expect(r.isSurchargeSuspended).toBe(false);
    expect(r.warnings.filter((w) => w === HOLDING_START_NON_HOUSE_NOTICE)).toHaveLength(1);
    // 완공 2010-01-01(이미 2년 이상) — 어떤 참값에서도 같으므로 고지하지 않는다
    const early = run([sel({ originalMemberNonHouse: true, acquisitionDate: d("2010-01-01") }), ...others], "2025-03-04");
    expect(early.warnings).not.toContain(HOLDING_START_NON_HOUSE_NOTICE);
  });

  it("표지가 없으면 notice 0줄(일반 행)", () => {
    const r = run([sel({}), ...others], "2025-03-04");
    expect(r.warnings).not.toContain(HOLDING_START_NON_HOUSE_NOTICE);
    expect(r.warnings).not.toContain(HOLDING_START_INHERITANCE_NOTICE);
  });
});

// P-03-c — 위기 취득 판정일 leaf (MHS2612-MS-20 · O-37)
const crisis = (over: Parameters<typeof makeHouse>[1]) => {
  const r = resolveSurchargeCrisisAcquisition(makeHouse("s", { acquisitionDate: d("2024-01-15"), ...over }));
  return { kind: r.kind, date: ymd(r.date) };
};
describe("resolveSurchargeCrisisAcquisition — 위기 취득 판정일 우선순위 (O-37)", () => {
  it("[L14] crisisAcquisitionDate 2024-06-01 + kind 승계 · 행 취득일 2011-03-01 → redev_successor_completion · 준공일(우선순위 1)", () => {
    expect(crisis({ acquisitionDate: d("2011-03-01"), crisisAcquisitionDate: d("2024-06-01"), holdingPeriodStartKind: "redev_successor_completion" })).toEqual({
      kind: "redev_successor_completion",
      date: "2024-06-01",
    });
  });
  it("[L15] #12(redev_land_household_building) · 준공일 판정 → kind는 토지 출자(O-48 기본안 — #12여도 위기 취득 판정일은 준공일)", () => {
    expect(crisis({ crisisAcquisitionDate: d("2024-06-01"), holdingPeriodStartKind: "redev_land_household_building" })).toEqual({
      kind: "redev_land_completion",
      date: "2024-06-01",
    });
  });
  it("[L16] 원조합원 2010-05-01 · 행 취득일 2024-01-15 · crisisAcquisitionDate 없음 → original_member_house · 2010-05-01(우선순위 2)", () => {
    expect(crisis({ originalMemberHouseAcquisitionDate: d("2010-05-01") })).toEqual({ kind: "original_member_house", date: "2010-05-01" });
  });
  it("[L17] 원조합원 날짜 2025-01-01 > 행 취득일(직접 호출) → acquisition(버림 — L5와 같은 규칙)", () => {
    expect(crisis({ originalMemberHouseAcquisitionDate: d("2025-01-01") })).toEqual({ kind: "acquisition", date: "2024-01-15" });
  });
  it("[L18] 원조합원 2010-05-01 + 지분 2015-01-01 → original_member_house(원조합원 > 지분 — 기산 leaf 우선순위 2·3과 같은 순서)", () => {
    expect(crisis({ originalMemberHouseAcquisitionDate: d("2010-05-01"), shareAcquisitionDate: d("2015-01-01") })).toEqual({
      kind: "original_member_house",
      date: "2010-05-01",
    });
  });
  it("[L19] crisisAcquisitionDate 2024-06-01 + 원조합원 2010-05-01(메뉴 W3 반사실 사본) → 2024-06-01 · 기산 leaf는 crisisAcquisitionDate를 읽지 않는다", () => {
    const h = { crisisAcquisitionDate: d("2024-06-01"), originalMemberHouseAcquisitionDate: d("2010-05-01") };
    expect(crisis(h).date).toBe("2024-06-01");
    expect(leaf(h)).toEqual({ kind: "original_member_house", date: "2010-05-01" });
  });
  it("지분만 → share · 아무것도 없으면 acquisition · 상속은 바꾸지 않는다(O-37 범위 밖)", () => {
    expect(crisis({ shareAcquisitionDate: d("2020-02-02") })).toEqual({ kind: "share", date: "2020-02-02" });
    expect(crisis({})).toEqual({ kind: "acquisition", date: "2024-01-15" });
    expect(crisis({ acquisitionDate: d("2000-01-01"), isInherited: true, inheritedDate: d("2024-01-15") }).kind).toBe("acquisition");
  });
});

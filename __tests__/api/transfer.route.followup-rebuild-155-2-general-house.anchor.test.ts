/**
 * anchor — 「소득세법 시행령」 §155② 「일반주택」(상속개시 당시 보유한 주택) × 헐고 다시 지은 주택의 취득일, 그리고 그 요건을 묻는 ⑤⑧.
 *
 * - 원조합원 기존주택: 기존주택의 취득일이 일반주택의 취득일이다(서면-2021-부동산-5845). 「주택」 양도에서 「취득일」에 사용승인일을 넣고
 *   헐기 전 날짜를 따로 받는 입력도, 「취득일」에 헐기 전 날짜를 넣는 입력(판정 메뉴 · 「재개발/재건축 APT」)과 같은 세액이 난다.
 * - 자가 재건축: 상속개시가 멸실 전이면 기존주택의 취득일이다(서면-2021-부동산-5845 — 「일반주택을 멸실하고 재건축한 경우에는 기존주택의 취득일을
 *   일반주택의 취득일로 보아」). 상속개시가 멸실일 ~ 사용승인일 전(또는 멸실일 미입력)이면 직접 해석을 확보하지 못해 같은 날짜로 보되 「확인 필요」를 낸다.
 * - 상속 권리 축(§156의2⑥)은 엔진이 헐기 전 날짜를 쓰므로 ⑧도 「신축주택인지」를 묻지 않는다.
 *
 * 공통 시료: 강남 주택 5억 → 8억 · 헐기 전 2012-05-01 · 사용승인 2020-07-01 · 상속개시 2019-01-10 · 2023-05-01 양도 · 거주 30개월.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { generalHouseRightAtInheritanceVisible } from "@/lib/calc/inheritance-general-house-scope";
import { inheritedCountExcludedHouseIds } from "@/lib/calc/temp-two-house-candidate-exclusion";
import { blockedFields, mkForm, row, run, type Obj } from "./_helpers/sr1225-card-only-forms";
import { MIX, mkForm as mkMixedForm, run as runMixed } from "./_helpers/sr1225-mixed-forms";

const PREDECESSOR = "2012-05-01";
const SELF: Obj = { sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: PREDECESSOR, selfRebuildDemolitionDate: "2018-01-01" };
const MEMBER: Obj = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: PREDECESSOR };
const QUESTION = "generalHouseRightAtInheritance";
const GAP_NOTICE = "공사 중에 상속이 개시된 경우를 직접 다룬 해석은 확인하지 못했습니다";

/** 별도세대 단독상속 주택 — 상속개시 = 취득 */
const inheritedHouse = (date = "2019-01-10"): Obj =>
  row("h2", {
    isInherited: true, inheritedDate: date, acquisitionDate: date, officialPrice: "500000000",
    decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false,
  });
const inheritedRight: Obj = {
  id: "r0", type: "redevelopment_right", acquisitionDate: "2019-01-10", region: "capital", regionCode: "1165010100", memberOrigin: "successor",
  isInherited: true, inheritedDate: "2019-01-10", decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false,
};

const form = (asset: Obj, o: { houses?: Obj[]; rights?: Obj[] } = {}) =>
  mkForm({
    transferDate: "2023-05-01",
    price: "800000000",
    houses: o.houses,
    form: { isRegulatedArea: false, ...(o.rights ? { presaleRights: o.rights, householdNoPresaleRightsConfirmed: false } : {}) },
    asset: { acquisitionDate: "2020-07-01", residencePeriodMonthsAsset: "30", ...asset },
  });

describe("§155② 상속주택 — 「상속개시 당시 보유한 주택」", () => {
  const house = (asset: Obj, date?: string) => form(asset, { houses: [inheritedHouse(date)] });

  it("원조합원 기존주택은 헐기 전 취득일로 본다 — 「취득일」에 헐기 전 날짜를 넣은 입력과 같은 세액", async () => {
    const block = house(MEMBER);
    expect(blockedFields(block)).toEqual([]);
    expect(generalHouseRightAtInheritanceVisible(block)).toBe(false);
    expect([...inheritedCountExcludedHouseIds(block)]).toEqual(["h2"]);
    expect((await run(block)).totalTax).toBe(0);
    expect((await run(house({ ...MEMBER, acquisitionDate: PREDECESSOR }))).totalTax).toBe(0);
  });

  it("대조 — 일반 취득은 「취득일」 기준이라 취득 경위를 묻고 상속주택을 빼지 않는다", async () => {
    const f = house({});
    expect(blockedFields(f)).toEqual([QUESTION]);
    expect([...inheritedCountExcludedHouseIds(f)]).toEqual([]);
    expect((await run(f)).totalTax).toBe(102_421_000);
  });

  // 상속개시 2019-01-10 — 멸실 2019-06-01이면 멸실 전, 2018-01-01이면 공사 중, 2019-01-10이면 멸실 당일
  it.each([
    ["멸실 전", "2019-06-01", false],
    ["공사 중", "2018-01-01", true],
    ["멸실 당일", "2019-01-10", true],
    ["멸실일 미입력", "", true],
  ])("자가 재건축 · 상속개시가 %s — 헐기 전 취득일로 보아 비과세 · ⑤⑧도 같은 날짜", async (_l, demolition, unverified) => {
    const f = house({ ...SELF, selfRebuildDemolitionDate: demolition });
    expect(blockedFields(f)).toEqual([]);
    expect(generalHouseRightAtInheritanceVisible(f)).toBe(false);
    expect([...inheritedCountExcludedHouseIds(f)]).toEqual(["h2"]);
    const r = await run(f);
    expect(r.totalTax).toBe(0);
    expect(r.warnings.filter((w) => w.includes(GAP_NOTICE))).toHaveLength(unverified ? 1 : 0);
  });

  it("대조 — 상속개시가 사용승인 뒤면 어느 날짜로 보아도 같아 말하지 않는다", async () => {
    const r = await run(house(SELF, "2021-03-01"));
    expect(r.totalTax).toBe(0);
    expect(r.warnings.join("\n")).not.toContain(GAP_NOTICE);
  });

  it("겸용 · 공사 중 상속개시 — 상속주택을 빼고 확인 필요", async () => {
    const f = mkMixedForm({
      transferDate: "2023-05-01", houses: [inheritedHouse()], form: { isRegulatedArea: false },
      assets: [MIX({ ...SELF, acquisitionDate: "2020-07-01", landAcquisitionDate: "", mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", residencePeriodMonthsAsset: "30" })],
    });
    const r = await runMixed(f);
    expect(r.warnings.filter((w) => w.includes(GAP_NOTICE))).toHaveLength(1);
  });

  it("대조 — 상속개시가 헐기 전 주택 취득(2014)보다 앞서면 자가 재건축도 빼지 않는다", async () => {
    const f = house({ ...SELF, sellingHouseExistingAcquisitionDate: "2014-05-01" }, "2013-06-01");
    expect((await run(f)).totalTax).toBeGreaterThan(0);
  });

  it("대조 — 상속개시가 헐기 전 주택 취득(2014)보다 앞서면 원조합원도 빼지 않는다", async () => {
    const f = house({ ...MEMBER, sellingHouseExistingAcquisitionDate: "2014-05-01" }, "2013-06-01");
    expect(blockedFields(f)).toEqual([QUESTION]);
    expect((await run(f)).totalTax).toBeGreaterThan(0);
  });
});

describe("§156의2⑥ 상속 입주권 — ⑤⑧의 취득 경위 질문은 엔진과 같은 날짜", () => {
  const right = (asset: Obj) => form(asset, { rights: [inheritedRight] });

  it("헐고 다시 지은 주택은 헐기 전 취득일에 보유했으므로 묻지 않고 비과세", async () => {
    for (const asset of [SELF, MEMBER]) {
      const f = right(asset);
      expect(blockedFields(f)).toEqual([]);
      expect((await run(f)).totalTax).toBe(0);
    }
  });

  it("대조 — 일반 취득은 묻는다", () => {
    expect(blockedFields(right({}))).toEqual([QUESTION]);
  });
});

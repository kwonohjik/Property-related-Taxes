/**
 * anchor — 헐고 다시 지은 주택 입력이 조용히 버려지거나, 숨은 옛 값이 결론을 바꾸거나, 화면과 엔진이 갈리지 않는다(화면 ④ → route).
 *  1. 원조합원이 「취득일」에 헐기 전 날짜를 넣으면 「헐린 주택에서 거주한 개월」은 「거주기간」과 겹친다 → ⑧이 합쳐 넣게 한다
 *  2. 겸용주택은 취득 경위 블록이 숨는다 → 남은 옛 값은 §155②·⑤⑧에 닿지 않는다
 *  3. 원조합원 토글을 켰는데 헐기 전 취득일이 비면 다른 주택이 없어도 ⑧이 막는다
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
import { selfRebuildIssue } from "@/lib/calc/selling-house-origin-scope";
import { row, type Obj } from "./_helpers/sr1225-card-only-forms";
import { HOUSE, MIX, mkForm, run, blockedFields } from "./_helpers/sr1225-mixed-forms";

const MEMBER: Obj = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2012-05-01" };

describe("원조합원 — 「취득일」에 헐기 전 날짜를 넣은 입력의 헐린 주택 거주 개월", () => {
  const house = (o: Obj) =>
    mkForm({
      transferDate: "2024-05-01", n: 0,
      assets: [HOUSE({ ...MEMBER, sellingHouseExistingAcquisitionDate: "2018-01-01", acquisitionDate: "2018-01-01", actualSalePrice: "800000000", ...o })],
    });

  it("별도 칸에 값이 있으면 ⑧이 「거주기간」에 합쳐 넣게 한다", () => {
    expect(blockedFields(house({ residencePeriodMonthsAsset: "12", selfRebuildPriorResidenceMonths: "12" }))).toEqual(["selfRebuildPriorResidenceMonths"]);
  });

  it("합쳐 넣으면 비과세", async () => {
    const f = house({ residencePeriodMonthsAsset: "24" });
    expect(blockedFields(f)).toEqual([]);
    expect((await run(f)).tax).toBe(0);
  });
});

describe("겸용주택 — 남은 옛 재건축 값은 읽지 않는다", () => {
  const inherited = row("h2", {
    isInherited: true, inheritedDate: "2016-03-01", acquisitionDate: "2016-03-01", officialPrice: "500000000",
    decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false,
  });
  const mixed = (o: Obj) =>
    mkForm({
      transferDate: "2023-05-01", houses: [inherited], form: { isRegulatedArea: false },
      assets: [MIX({ acquisitionDate: "2018-01-01", landAcquisitionDate: "", mixedAcqLandPricePerSqmAtBuildingAcq: "1000000", residencePeriodMonthsAsset: "48", actualSalePrice: "1000000000", ...o })],
    });

  it.each([
    ["자가 재건축", { sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2008-01-01", selfRebuildDemolitionDate: "2016-06-01" }],
    ["원조합원", { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2008-01-01" }],
  ] as [string, Obj][])("%s 옛 값이 있어도 세액·질문·상속주택 판정이 같다", async (_l, stale) => {
    const clean = mixed({});
    const f = mixed(stale);
    expect(generalHouseRightAtInheritanceVisible(f)).toBe(generalHouseRightAtInheritanceVisible(clean));
    expect(generalHouseRightAtInheritanceVisible(f)).toBe(true);
    expect(blockedFields(f)).toEqual(blockedFields(clean));
    expect([...inheritedCountExcludedHouseIds(f)]).toEqual([...inheritedCountExcludedHouseIds(clean)]);
    const [a, b] = [await run(f), await run(clean)];
    expect(b.tax).toBeGreaterThan(0);
    expect(a.tax).toBe(b.tax);
  });
});

describe("갈래를 골랐는데 헐기 전 취득일이 빈 입력", () => {
  it("원조합원 토글 — 다른 주택이 없어도 ⑧이 막는다", () => {
    const f = mkForm({ n: 0, assets: [HOUSE({ sellingHouseRebuildKind: "original_member_house", actualSalePrice: "800000000" })] });
    expect(blockedFields(f)).toEqual(["sellingHouseExistingAcquisitionDate"]);
  });

  it("대조 — 겸용에 남은 갈래는 막지 않는다 · 다른 주택이 있으면 한 번만 막는다", () => {
    expect(selfRebuildIssue({ assetKind: "housing", isMixedUseHouse: true, sellingHouseRebuildKind: "self_rebuild" })).toBeNull();
    const withRoster = mkForm({ n: 1, assets: [HOUSE({ sellingHouseRebuildKind: "original_member_house", actualSalePrice: "800000000" })] });
    expect(blockedFields(withRoster).filter((x) => x === "sellingHouseExistingAcquisitionDate")).toHaveLength(1);
  });
});

/**
 * SR1225-04(결정 Q-3) — 권리로 완공된 신규 주택의 일시적 2주택 의제(영 §156의2④·§156의3③)로 중과를 배제할 때 「제156조의2(제156조의3)를 직접 인용하지
 * 않습니다(확인 필요)」 고지를 내는 호. 영 §167의10①15호·§167의3①13호는 「제155조 또는 「조세특례제한법」에 따라」라 고지하고,
 * §167의4③7호는 「제155조, 제156조의2, 제156조의3 또는 「조세특례제한법」에 따라」라 고지하지 않는다(시행 2026.12.3. 본문).
 */
import { describe, expect, it } from "vitest";
import { resolveDeemedSurchargeExclusion } from "@/lib/tax-engine/multi-house-surcharge-deemed-exclusion";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import type { MultiHouseSurchargeInput } from "@/lib/tax-engine/types/multi-house-surcharge.types";

const resolve = (source: string | undefined, count: number, rights: number) =>
  resolveDeemedSurchargeExclusion(
    {
      houses: [], sellingHouseId: "selling", transferDate: new Date("2026-06-15"), isOneHousehold: true, presaleRights: [],
      deemedOneHouseBy155: "temporary_two_house", deemedOneHouseSource: source,
    } as MultiHouseSurchargeInput,
    count, rights, false,
  );

const REDEV = "소득세법 시행령 §156의2 ④";
const PRESALE = "소득세법 시행령 §156의3 ③";

describe("SR1225-04 권리 취득 시기 의제 — 배제하는 호별 고지", () => {
  it.each<[string, string, number, number, string, string]>([
    ["주택 2 · 입주권으로 완공", REDEV, 2, 0, MULTI_HOUSE.RIGHT_TIMING_2HOUSE_BASIS, "제156조의2를"],
    ["주택 2 · 분양권으로 완공", PRESALE, 2, 0, MULTI_HOUSE.RIGHT_TIMING_2HOUSE_BASIS, "제156조의3을"],
    ["주택 3 · 입주권으로 완공", REDEV, 3, 0, MULTI_HOUSE.MERGE_3HOUSE_OVERLAP_BASIS, "제156조의2를"],
  ])("%s — 그 호와 조문을 적은 고지 1건", (_l, source, count, rights, basis, article) => {
    const r = resolve(source, count, rights);
    expect(r.reason?.detail).toContain(basis);
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0]).toContain(`${basis}는 제155조와 「조세특례제한법」을 인용하고 ${article} 직접 인용하지 않습니다(확인 필요)`);
  });

  it.each([REDEV, PRESALE])("주택 2 + 산입 권리 1(§167의4③7호) · %s — 배제하고 고지는 없다", (source) => {
    const r = resolve(source, 3, 1);
    expect(r.reason?.detail).toContain(MULTI_HOUSE.HOUSE_RIGHT_3PLUS_DEEMED_BASIS);
    expect(r.notices).toEqual([]);
  });

  it("권리 취득 시기로 선 의제가 아니면(§155①) 고지가 없다", () => {
    expect(resolve(undefined, 2, 0)).toMatchObject({ reason: { type: "temporary_two_house" }, notices: [] });
  });
});

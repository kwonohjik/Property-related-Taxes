/**
 * MHS2612-COINH — 양도 주택 자체가 공동상속주택 소수지분이면 법 §104⑦ 세율을 적용하지 않는다(영 §167의3②2호 ·
 * 기획재정부 재산세제과-1188). 계획서 `docs/00-pm/multi-house-surcharge-menu-review-fixes/coinh-minority-selling.plan.md` §7.1.
 *
 * | 행 | 주장 |
 * |---|---|
 * | E1~E4 | 체계 4종(2주택·3주택+·1+1·합 3+) 모두 배제 · 근거만 다르다 |
 * | E5·E11·E12 | 대조군(최대지분·수유자·공동상속 아님)은 중과 유지 |
 * | E6·E7 | 한시 유예 창 안·밖 모두 새 사유 |
 * | E8·E10·E18 | 비조정·유효 1은 바뀌지 않는다(reasons []) |
 * | E9 | 상속 5년 이내 소수지분도 새 사유 |
 * | E13 | 2009.3.16.~2012.12.31. 취득 — type none이 되어 부칙 제14조① 세율 배제 표시가 사라진다 |
 * | E15 | 상속개시일 뒤 매입 지분 고정 확인 필요 1건 |
 * | E16 | 값 없음=소수지분(기존 계약) · 「모름」 표지=산입·중과 + 확인 필요 1건 |
 * | E17 | 다른 주택 0 · 권리 2 — 형제 규약대로 §167의11③(V-12) |
 * | L1 | leaf `determineSurchargeExclusion` 직접 호출 — 유추 NOTICE 고정 |
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import type { HouseInfo } from "@/lib/tax-engine/multi-house-surcharge";
import { determineSurchargeExclusion } from "@/lib/tax-engine/multi-house-surcharge-exclusion";
import { HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE } from "@/lib/tax-engine/surcharge-exclusion-basis";
import { CO_INHERITED_SELF } from "@/lib/tax-engine/legal-codes";
import { CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE } from "@/lib/tax-engine/legal-codes";
import { CO_INHERITED_SHARE_STATUS_UNCONFIRMED_NOTICE } from "@/lib/tax-engine/legal-codes";
import { defaultRules, mockRegulatedHistory, suspensionActive, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const GANGNAM = "11680";
const SEOCHO = "11650";
const NEW_TYPE = "co_inherited_minor_share_house";

const presale = (id = "p1") => ({
  id,
  type: "presale_right" as const,
  acquisitionDate: new Date("2022-03-01"),
  region: "capital" as const,
  regionCriteria: "REGION" as const,
  rightValue: 500_000_000,
});
const sellMinor = (over: Partial<HouseInfo> = {}): HouseInfo =>
  makeHouse("sell", {
    regionCode: GANGNAM,
    acquisitionDate: new Date("2015-01-01"),
    officialPrice: 400_000_000,
    isInherited: true,
    inheritedDate: new Date("2010-01-01"),
    isCoInherited: true,
    isLargestCoInheritedShareholder: false,
    ...over,
  });
const other = (id: string, over: Partial<HouseInfo> = {}): HouseInfo =>
  makeHouse(id, { regionCode: SEOCHO, acquisitionDate: new Date("2018-01-01"), officialPrice: 500_000_000, ...over });

const run = (
  houses: HouseInfo[],
  over: Parameters<typeof makeInput>[1] = {},
  td = "2026-08-01",
  suspension = suspensionNone,
) =>
  determineMultiHouseSurcharge(
    makeInput(houses, { sellingHouseId: "sell", transferDate: new Date(td), ...over }),
    defaultRules,
    mockRegulatedHistory,
    suspension,
    true,
  );
const types = (r: { exclusionReasons: { type: string }[] }) => r.exclusionReasons.map((e) => e.type);
const detail = (r: { exclusionReasons: { detail: string }[] }) => r.exclusionReasons[0]?.detail ?? "";
const oneRight = { presaleRights: [presale()] };
const twoRights = { presaleRights: [presale("p1"), presale("p2")] };

describe("MHS2612-COINH — 양도 주택 자체가 공동상속 소수지분", () => {
  it("[E1] A+B+C 2주택 — 배제 · §167의10② 준용", () => {
    const r = run([sellMinor(), other("b"), other("c")]);
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeApplicable).toBe(false);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.TWO_HOUSE_BASIS);
    expect(detail(r)).toContain("재산세제과-1188");
  });
  it("[E2] A+B+C+D 3주택 이상 — 배제 · §167의3②2호 직접", () => {
    const r = run([sellMinor(), other("b"), other("c"), other("d")]);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.THREE_HOUSE_BASIS);
    expect(detail(r)).not.toContain("§167의10");
  });
  it("[E3] A+B+분양권1(1+1) — 배제 · §167의11③ 준용", () => {
    const r = run([sellMinor(), other("b")], oneRight);
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.HOUSE_RIGHT_ONE_EACH_BASIS);
  });
  it("[E4] A+B+분양권2(합 3) — 배제 · §167의4④ 준용", () => {
    const r = run([sellMinor(), other("b")], twoRights);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.HOUSE_RIGHT_3PLUS_BASIS);
  });
  it("[E5] 대조군 — 최대지분(소유자로 보는 상속인)은 산입·중과 유지", () => {
    const big = { isLargestCoInheritedShareholder: true };
    expect(run([sellMinor(big), other("b")]).surchargeType).toBe("multi_house_2");
    expect(run([sellMinor(big), other("b"), other("c")]).surchargeType).toBe("multi_house_3plus");
    expect(types(run([sellMinor(big), other("b"), other("c")]))).not.toContain(NEW_TYPE);
  });
  it("[E6] 한시 유예 창 안 — 새 사유가 유예보다 앞 · isSurchargeSuspended false", () => {
    const r = run([sellMinor(), other("b"), other("c")], {}, "2024-06-01", suspensionActive);
    expect(r.surchargeType).toBe("none");
    expect(r.isSurchargeSuspended).toBe(false);
    expect(types(r)).toEqual([NEW_TYPE]);
  });
  it("[E7] 유예 창 밖 — E1과 같다", () => {
    const r = run([sellMinor(), other("b"), other("c")], {}, "2026-08-01", suspensionActive);
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(r.surchargeType).toBe("none");
  });
  it("[E8] 비조정(강릉) — reasons [] 그대로", () => {
    const r = run([sellMinor({ regionCode: "51150" }), other("b"), other("c")]);
    expect(r.surchargeType).toBe("none");
    expect(r.exclusionReasons).toEqual([]);
  });
  it("[E9] 상속 5년 이내 소수지분 — 결론 같고 사유는 새 타입", () => {
    const r = run([sellMinor({ inheritedDate: new Date("2024-01-01") }), other("b"), other("c")]);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
  });
  it("[E10] A+B(유효 1) — reasons [] 그대로", () => {
    const r = run([sellMinor(), other("b")]);
    expect(r.effectiveHouseCount).toBe(1);
    expect(r.exclusionReasons).toEqual([]);
  });
  it("[E11] 수유자 + 소수지분 — 중과 유지 + 기존 확인 필요", () => {
    const r = run([sellMinor({ nonHeirBequest: true }), other("b"), other("c")]);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(types(r)).not.toContain(NEW_TYPE);
    expect(r.warnings.filter((w) => w.includes("유증·사인증여"))).toHaveLength(1);
  });
  it("[E12] 공동상속 아님 / 상속 아님+공동상속 — 중과 유지", () => {
    const a = run([sellMinor({ isCoInherited: false }), other("b"), other("c")]);
    expect(a.surchargeType).toBe("multi_house_3plus");
    const b = run([sellMinor({ isInherited: false }), other("b"), other("c")]);
    expect(b.surchargeType).toBe("multi_house_3plus");
    expect(types(a)).not.toContain(NEW_TYPE);
    expect(types(b)).not.toContain(NEW_TYPE);
  });
  it("[E13] 2010 취득 상속(부칙 제14조① 창) A+B+C — type none · 세율 배제 표시 없음", () => {
    const r = run([sellMinor({ acquisitionDate: new Date("2010-06-01") }), other("b"), other("c")]);
    expect(r.surchargeType).toBe("none");
    expect(r.surchargeApplicable).toBe(false);
    expect(r.rateSurchargeStatutoryExcluded).toBeUndefined();
  });
  it("[E15] 매입 지분 고정 확인 필요 — 정확히 1건", () => {
    const r = run([sellMinor(), other("b"), other("c")]);
    expect(r.warnings.filter((w) => w === CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE)).toHaveLength(1);
  });
  it("[E16a] isLargest 값 없음(API 직접 호출 기존 계약) — 소수지분으로 본다", () => {
    const r = run([sellMinor({ isLargestCoInheritedShareholder: undefined }), other("b"), other("c")]);
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(r.surchargeType).toBe("none");
  });
  it("[E16b] 「모름」 표지 — 산입·중과 + 확인 필요 1건 · 새 사유 없음", () => {
    const r = run([
      sellMinor({ isLargestCoInheritedShareholder: undefined, coInheritedShareStatusUnconfirmed: true }),
      other("b"),
      other("c"),
    ]);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(types(r)).not.toContain(NEW_TYPE);
    expect(r.warnings.filter((w) => w === CO_INHERITED_SHARE_STATUS_UNCONFIRMED_NOTICE)).toHaveLength(1);
    expect(r.warnings).not.toContain(CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE);
  });
  it("[E16c] 모름 표지가 있어도 지위를 답했으면(isLargest 명시) 그 답이 우선", () => {
    const r = run([sellMinor({ coInheritedShareStatusUnconfirmed: true }), other("b"), other("c")]);
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(r.warnings).not.toContain(CO_INHERITED_SHARE_STATUS_UNCONFIRMED_NOTICE);
  });
  it("[E17] A+분양권2(다른 주택 0) — 배제 · 근거는 형제 규약(§167의11③)", () => {
    const r = run([sellMinor()], twoRights);
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.HOUSE_RIGHT_ONE_EACH_BASIS);
  });
  it("[E18] A+분양권1(유효 1) — reasons [] 그대로", () => {
    const r = run([sellMinor()], oneRight);
    expect(r.effectiveHouseCount).toBe(1);
    expect(r.exclusionReasons).toEqual([]);
  });
});

describe("MHS2612-COINH L1 — leaf 직접 호출 (P-06-V3 유추 분기 고정)", () => {
  it("[L1] 양도 주택이 산입 제외된 1+1 · 다른 주택 소송 — 유추 NOTICE 그대로", () => {
    const sell = sellMinor();
    const lit = other("b", { isLitigationHousing: true, litigationPending: true });
    const input = makeInput([sell, lit], { sellingHouseId: "sell", transferDate: new Date("2026-08-01"), presaleRights: [presale()] });
    const r = determineSurchargeExclusion(input, 2, suspensionNone, null, new Set(["sell"]), false, 1, [presale()]);
    expect(r.warnings).toContain(HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE);
  });
});

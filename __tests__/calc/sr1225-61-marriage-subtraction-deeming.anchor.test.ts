/**
 * SR1225-61 · SR1225-129 — 영 §167의3⑨ 배우자 주택 차감과 §155⑤ 의제가 겹친 세대(계산기 폼 → ⑧ → ④ → ⑫ → route → 엔진 · 판정 메뉴 · 엔진 단위).
 *
 * 종전에는 배우자 주택을 차감했으면 혼인 의제를 통째로 버렸다(「3 → 2」면 §155⑤가 아니라는 전제). 상속주택·일시적 2주택과 겹치면 차감 전 3주택에서도 §155⑤ 의제가 선다
 * (서면-2026-부동산-4427 — 일반주택과 상속주택을 가진 사람이 1주택자와 혼인 후 일반주택 양도). 차감 뒤 주택 수와 양도일로 가른다:
 *   · 3 이상 — §167의3①13호  · 2 · 2023.2.28. 이후 — §167의10①15호  · 2 · 2021.2.17.~2023.2.27. · 상속주택 제외 위 — 구 §167의10①13호
 *   · 2 · 2021.2.17. 전 — 의제를 버린다(구 6호는 1주택 + 1주택 합가만 — MHS2612-MS-09)
 * 시료: X 강남 2005 취득 4억 → 15억 양도 · 거주 60개월. 금액은 결정세액이다.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { POST } from "@/app/api/calc/transfer/route";
import { POST as MENU } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { resolveDeemedSurchargeExclusion } from "@/lib/tax-engine/multi-house-surcharge-deemed-exclusion";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;
const GANGNAM = "1168010600";
const CHUNCHEON = "5111010100";
const gen = (id: string, over: J = {}): J => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2003-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM, ...over,
});
const ASSET: J = {
  assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2005-01-01", addressJibun: "서울특별시 강남구 역삼동 1", regionCode: GANGNAM,
  residenceInputMode: "direct", residencePeriodMonthsAsset: "60", standardPriceAtTransfer: "900000000",
};
const calcForm = (td: string, houses: J[], top: J = {}, asset: J = {}): J => ({
  ...createDefaultTransferFormData(), transferDate: td, contractTotalPrice: "1500000000", isOneHousehold: true, householdHousingCount: String(houses.length + 1),
  isRegulatedArea: true, isRegulatedAreaTouched: true, wasRegulatedAtAcquisition: true, wasRegulatedAtAcquisitionTouched: true,
  houses, householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: houses.length === 0, bundledSaleMode: "actual",
  assets: [{ ...makeDefaultAsset(1), ...ASSET, fixedAcquisitionPrice: "400000000", actualSalePrice: "1500000000", surchargeReliefHouse: td >= "2026-05-10" ? "no" : "", ...asset }],
  ...top,
});
const menuForm = (td: string, houses: J[], top: J = {}): J => {
  const b = createInitialOneHouseJudgmentForm();
  return { ...b, transferDate: td, contractTotalPrice: "1500000000", isOneHousehold: true, houses, householdNoPresaleRightsConfirmed: true, ...top, assets: [{ ...b.assets[0], ...ASSET }] };
};
const post = (route: (r: NextRequest) => Promise<Response>, body: unknown) =>
  route(new NextRequest("http://localhost/api/calc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
async function calc(td: string, houses: J[], top: J = {}, asset: J = {}): Promise<J> {
  const f = calcForm(td, houses, top, asset);
  expect([0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f)).filter((i: J) => i.severity === "error")).toEqual([]);
  const res = await post(POST, buildTransferTaxRequestBody(f));
  const j: J = await res.json();
  expect(res.status, JSON.stringify(j.error ?? null).slice(0, 300)).toBe(200);
  return j.data.result;
}
async function menu(td: string, houses: J[], top: J = {}): Promise<J> {
  const res = await post(MENU, buildMultiHouseSurchargeApiBody(menuForm(td, houses, top)));
  const j: J = await res.json();
  expect(res.status, JSON.stringify(j.error ?? null).slice(0, 300)).toBe(200);
  return j.data.headline.result;
}
const menuResult = async (td: string, houses: J[], top: J = {}): Promise<J> => ({ multiHouseSurchargeDetail: await menu(td, houses, top) });
const detail = (r: J): J => r.multiHouseSurchargeDetail;
const reasons = (r: J): string[] => detail(r).exclusionReasons.map((x: J) => x.detail);
const warnings = (r: J): string[] => [...new Set<string>([...(r.warnings ?? []), ...(detail(r).warnings ?? [])])];

const marriage = (d: string): J => ({ marriageDate: d, marriageNewAcquisition: "no", isFirstTransferredInMerge: true });
const care = (d: string): J => ({ parentalCareMergeDate: d, parentalCareParentAge: "over_60", isFirstTransferredInMerge: true });
/** 배우자가 양도일 현재 보유한 주택(영 §167의3⑨ 차감 대상) */
const Z = (over: J = {}) => gen("sp", { acquisitionDate: "2010-03-02", mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", ...over });
/** 별도세대 피상속인에게서 상속받은 주택 */
const W = () =>
  gen("w", {
    isInherited: true, inheritedDate: "2012-01-02", acquisitionDate: "2012-01-02", decedentHouseholdSeparate: true, decedentHousehold: "separate",
    isSelectedInheritedHouse: true, mergeOrigin: "seller_side", spouseHeldAtTransfer: "no",
  });
const Y = (acquisitionDate: string, over: J = {}) => gen("y", { acquisitionDate, mergeOrigin: "seller_side", spouseHeldAtTransfer: "no", ...over });
/** 동거봉양 합가로 들어온 부모 주택 */
const P = () => gen("pa", { acquisitionDate: "2008-03-02", mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "no" });

describe("SR1225-61 — 2023.2.28. 이후: 차감 뒤 2주택이어도 §155⑤ 의제를 그대로 본다(§167의10①15호)", () => {
  // 배제: 12억 초과분 차익 2.2억 × (1 − 60%) − 250만 = 85,500,000 × 24% − 5,760,000 = 14,760,000
  // 중과: 2.2억 − 250만 = 217,500,000 × 58% − 19,940,000 = 106,210,000
  it("C3-61a X + 상속 W + 혼인 2023-06 + 배우자 Z — 106,210,000 → 14,760,000(X + W 대조와 같다)", async () => {
    const r = await calc("2026-07-20", [W(), Z()], marriage("2023-06-01"));
    expect(detail(r).marriageSubtractionStatus).toBeDefined();
    expect(detail(r).effectiveHouseCount).toBe(2);
    expect(r.determinedTax).toBe(14_760_000);
    expect(reasons(r)[0]).toContain("§167의10①15호");
    expect((await calc("2026-07-20", [W()])).determinedTax).toBe(14_760_000);
  });

  it("C3-61b X + Y(2024-12) + 혼인 2025-06 + Z — 일시적 2주택 중첩도 같다", async () => {
    const r = await calc("2026-07-20", [Y("2024-12-02"), Z()], marriage("2025-06-01"));
    expect(r.determinedTax).toBe(14_760_000);
    expect(reasons(r)[0]).toContain("§167의10①15호");
  });

  it("판정 메뉴도 같은 결론(C3-61a·61b)", async () => {
    expect((await menu("2026-07-20", [W(), Z()], marriage("2023-06-01"))).surchargeType).toBe("none");
    expect((await menu("2026-07-20", [Y("2024-12-02"), Z()], marriage("2025-06-01"))).surchargeType).toBe("none");
  });

  it("C3-61c 짝 — 본인 2채(의제 없음) + 배우자 1채: 차감 뒤 2주택 중과 그대로", async () => {
    const r = await calc("2026-07-20", [Y("2008-03-02"), Z()], marriage("2023-06-01"));
    expect([r.determinedTax, reasons(r)]).toEqual([647_435_000, []]);
  });

  it("C3-61d 짝 — 동거봉양 → 혼인 이중 합가는 지금처럼 배제 + 역순 고지", async () => {
    const r = await calc("2026-07-20", [P(), Z({ mergeOrigin: "second_merge_side" })], { ...care("2022-03-02"), ...marriage("2024-03-02") });
    expect(r.determinedTax).toBe(14_760_000);
    expect(warnings(r).some((w) => w.includes("순서"))).toBe(true);
  });

  it("C3-61e 짝 — §154① 미충족(2018-01-10 조정 취득 · 거주 0)이면 의제가 서도 중과 그대로", async () => {
    const r = await calc("2026-07-20", [W(), Z()], marriage("2023-06-01"), { acquisitionDate: "2018-01-10", residencePeriodMonthsAsset: "0" });
    expect([r.determinedTax, reasons(r)]).toEqual([647_435_000, []]);
  });
});

describe("SR1225-61 — 2023.2.28. 전: 상속주택 제외 위에 선 의제만 구 §167의10①13호로 본다", () => {
  it.each([
    ["C3-61f", "2021-02-17", 46_530_000, 193_350_000],
    ["C3-61f", "2021-05-31", 46_530_000, 193_350_000],
    ["C3-61g", "2022-05-09", 15_300_000, 106_750_000],
  ])("%s X + 상속 W + 혼인 2018-06 + Z · %s — 결정세액 %i(고치기 전 %i)", async (_n, td, expected) => {
    const r = await calc(td, [W(), Z()], marriage("2018-06-01"));
    expect(r.determinedTax).toBe(expected);
    expect(reasons(r)).toHaveLength(1);
    expect(reasons(r)[0]).toContain("§167의10①13호(2023.2.28. 개정 전)");
    expect((await menu(td, [W(), Z()], marriage("2018-06-01"))).surchargeType).toBe("none");
  });

  it("C3-61h 짝 — 2021-02-10 양도는 구 13호 시행 전이라 중과 그대로", async () => {
    const r = await calc("2021-02-10", [W(), Z()], marriage("2018-06-01"));
    expect([r.determinedTax, reasons(r)]).toEqual([193_350_000, []]);
  });

  it("C3-61f 짝 — 구 13호에는 §154① 요건이 있다(거주요건 미충족이면 중과 그대로)", async () => {
    const r = await calc("2021-05-31", [W(), Z()], marriage("2018-06-01"), { acquisitionDate: "2018-01-10", residencePeriodMonthsAsset: "0" });
    expect(reasons(r)).toEqual([]);
    expect(r.surchargeType).toBe("multi_house_2");
  });
});

// 열린 질문의 기본안 (가) — 중과를 두고 (나) 차감 전 3주택 13호 · (다) 차감 뒤 구 8호 읽기를 확인 필요로 알린다. 결론이 바뀌면 이 블록만 고친다.
describe("SR1225-61 — 2021.2.17.~2023.2.27. 일시적 2주택 중첩: 지금 결론(중과) + 확인 필요", () => {
  const NEW_HOUSE = () => Y("2020-12-02", { region: "non_capital", regionCode: CHUNCHEON, officialPrice: "500000000", transferOfficialPrice: "500000000" });
  const notice = (r: J) => warnings(r).filter((w) => w.includes("이 구성은 읽기가 갈립니다"));
  const overlapText = (r: J) => warnings(r).filter((w) => w.startsWith("일시적 2주택(§155①)과 합가"));

  it.each([
    ["2021-05-31", 193_350_000],
    ["2022-05-09", 106_750_000],
  ])("C3-61i X + Y(비조정 2020-12) + 혼인 2021-01 + Z · %s — %i 그대로 + 두 읽기, 중과 배제 근거 문장 없음", async (td, tax) => {
    const r = await calc(td, [NEW_HOUSE(), Z()], marriage("2021-01-05"));
    expect([r.determinedTax, reasons(r)]).toEqual([tax, []]);
    expect(notice(r)).toHaveLength(1);
    expect(notice(r)[0]).toContain("§167의3①13호");
    expect(notice(r)[0]).toContain("§167의10①8호(2023.2.28. 개정 전)");
    expect(overlapText(r)).toHaveLength(1); // 비과세(12억 이하분) 근거는 남는다
    expect(overlapText(r)[0]).not.toContain("중과 배제");
    expect(notice(await menuResult(td, [NEW_HOUSE(), Z()], marriage("2021-01-05")))).toHaveLength(1);
  });

  it("짝 — 차감이 없으면 13호로 배제되고 중과 배제 근거 문장이 그대로 나간다", async () => {
    const r = await calc("2021-05-31", [NEW_HOUSE(), Z({ spouseHeldAtTransfer: "no" })], marriage("2021-01-05"));
    expect(reasons(r)[0]).toContain("§167의3①13호");
    expect(notice(r)).toEqual([]);
    expect(overlapText(r)[0]).toContain("사전-2021-법령해석재산-1719");
  });

  it("짝 — 2021-02-16 양도와 한시 유예 중(2022-05-10)에는 고지가 없다", async () => {
    expect(notice(await calc("2021-02-16", [NEW_HOUSE(), Z()], marriage("2021-01-05")))).toEqual([]);
    expect(notice(await calc("2022-05-10", [NEW_HOUSE(), Z()], marriage("2021-01-05")))).toEqual([]);
  });
});

describe("SR1225-61 — 겸용주택도 같은 표지를 받는다", () => {
  const MIXED: J = {
    isMixedUseHouse: true, acquisitionDate: "2005-03-15", residencePeriodMonthsAsset: "60", useEstimatedAcquisition: true, fixedAcquisitionPrice: "", actualSalePrice: "2000000000",
    residentialFloorArea: "200", nonResidentialFloorArea: "100", buildingFootprintArea: "150", mixedUseTotalLandArea: "380", mixedResidentialLandAreaOverride: "220",
    mixedCommercialLandAreaOverride: "160", mixedZoneType: "general_residential", mixedIsMetropolitanArea: true, mixedTransferHousingPrice: "800000000",
    mixedTransferCommercialBuildingPrice: "100000000", mixedTransferLandPricePerSqm: "2000000", mixedAcqHousingPrice: "400000000", mixedAcqCommercialBuildingPrice: "60000000",
    mixedAcqLandPricePerSqm: "1000000",
  };
  const mixed = async (td: string, houses: J[]) => {
    const f = withIdentityHousingBuildingStdOnForm(calcForm(td, houses, { ...marriage("2018-06-01"), contractTotalPrice: "2000000000" }, MIXED));
    const res = await post(POST, buildTransferTaxRequestBody(f));
    const j: J = await res.json();
    expect(res.status, JSON.stringify(j.error ?? null).slice(0, 300)).toBe(200);
    return j.data.result.multiHouseSurcharge;
  };
  it("X(겸용) + 상속 W + 혼인 2018-06 + Z · 2022-05-09 — 구 13호로 배제, 상속이 아닌 본인 주택이면 중과 그대로", async () => {
    const r = await mixed("2022-05-09", [W(), Z()]);
    expect(r.surchargeType).toBe("none");
    expect(r.exclusionReasons[0].detail).toContain("§167의10①13호(2023.2.28. 개정 전)");
    expect((await mixed("2022-05-09", [Y("2008-03-02"), Z()])).surchargeType).toBe("multi_house_2");
  });
});

describe("SR1225-61 · SR1225-129 — 엔진 단위(`resolveDeemedSurchargeExclusion`) · 차감이 일어난 세대", () => {
  const D = (x: string) => new Date(`${x}T00:00:00Z`);
  const input = (deemed: string, td: string, over: J = {}): J => ({
    houses: [], sellingHouseId: "x", transferDate: D(td), isOneHousehold: true, deemedOneHouseBy155: deemed, sellingHouseMeetsOneHouseRequirements: true,
    marriageMerge: { marriageDate: D("2020-03-02") }, parentalCareMerge: { mergeDate: D("2019-03-02"), parentAge: "over_60" }, ...over,
  });
  const rule = (deemed: string, td: string, count: number, over: J = {}, rights = 0) => resolveDeemedSurchargeExclusion(input(deemed, td, over), count, rights, true);

  it.each<[string, string, string, number, J, string | undefined]>([
    ["차감 뒤 3주택 · 2021-02-17 — 13호", "marriage_merge_overlap", "2021-02-17", 3, {}, "§167의3①13호"],
    ["차감 뒤 3주택 · 2021-02-16 — 13호 시행 전", "marriage_merge_overlap", "2021-02-16", 3, {}, undefined],
    ["차감 뒤 3주택 · §154① 미충족", "marriage_merge", "2024-06-01", 3, { sellingHouseMeetsOneHouseRequirements: false }, undefined],
    ["차감 뒤 2주택 · 2023-02-28 — 15호", "marriage_merge_overlap", "2023-02-28", 2, {}, "§167의10①15호"],
    ["차감 뒤 2주택 · 2023-02-28 · §154① 미충족", "marriage_merge", "2023-02-28", 2, { sellingHouseMeetsOneHouseRequirements: false }, undefined],
    ["차감 뒤 2주택 · 2023-02-27 · 상속 제외 위 — 구 13호", "marriage_merge", "2023-02-27", 2, { mergeRestsOnInheritedExclusion: true }, "§167의10①13호(2023.2.28. 개정 전)"],
    ["차감 뒤 2주택 · 2021-02-17 · 상속 제외 위 — 구 13호", "marriage_merge", "2021-02-17", 2, { mergeRestsOnInheritedExclusion: true }, "§167의10①13호(2023.2.28. 개정 전)"],
    ["차감 뒤 2주택 · 2021-02-16 · 상속 제외 위 — 시행 전", "marriage_merge", "2021-02-16", 2, { mergeRestsOnInheritedExclusion: true }, undefined],
    ["차감 뒤 2주택 · 2023-02-27 · 상속 제외 위 · §154① 미충족", "marriage_merge", "2023-02-27", 2, { mergeRestsOnInheritedExclusion: true, sellingHouseMeetsOneHouseRequirements: false }, undefined],
    ["차감 뒤 2주택 · 2023-02-27 · 그 밖의 의제는 구 6호로도 보내지 않는다(MS-09)", "marriage_merge", "2023-02-27", 2, {}, undefined],
    ["차감 뒤 2주택 · 2023-02-27 · 일시적 2주택 중첩", "marriage_merge_overlap", "2023-02-27", 2, {}, undefined],
  ])("%s", (_l, deemed, td, count, over, basis) => {
    const r = rule(deemed, td, count, over);
    if (basis === undefined) expect(r.reason).toBeUndefined();
    else expect(r.reason?.detail).toContain(basis);
  });

  it("SR1225-61 두 읽기 고지 — §154① 미충족이면 13호를, 일시적 2주택 중첩이 아니면 구 8호를 적지 않는다", () => {
    const n = (deemed: string, over: J = {}) => rule(deemed, "2021-05-31", 2, over).notices.join();
    expect(n("marriage_merge_overlap")).toMatch(/13호.*8호/);
    expect(n("marriage_merge_overlap", { sellingHouseMeetsOneHouseRequirements: false })).not.toContain("13호");
    expect(n("marriage_merge")).not.toContain("8호");
    expect(n("marriage_merge", { sellingHouseMeetsOneHouseRequirements: false })).toBe("");
    expect(n("marriage_merge", { mergeRestsOnInheritedExclusion: true })).toBe("");
    expect(rule("marriage_merge_overlap", "2021-02-16", 2).notices).toEqual([]);
  });

  it("차감 뒤 주택 1 + 권리 1은 혼인 의제를 받는 호가 없다(제155조를 인용하지 않는다)", () => {
    expect(rule("marriage_merge", "2022-06-01", 2, { mergeRestsOnInheritedExclusion: true }, 1).reason).toBeUndefined();
    expect(rule("marriage_merge", "2024-06-01", 2, {}, 1).reason).toBeUndefined();
  });

  it("SR1225-129 이중 합가 — 구 5호(60세 이상)와 13호 시행일로 고지가 갈린다", () => {
    const old = (td: string, over: J = {}) => rule("double_merge", td, 2, over);
    expect(old("2021-02-16").notices.join()).toMatch(/§167의10①5호\(2023\.2\.28\. 개정 전\)에 해당하는지 확인이 필요합니다/);
    expect(old("2021-02-17").notices.join()).toContain("§167의10①5호(2023.2.28. 개정 전) 또는 소득세법 시행령 §167의3①13호에 해당하는지");
    const care: J = { parentalCareMerge: { mergeDate: D("2019-03-02"), parentAge: "care_benefit" } };
    expect(old("2021-02-16", care).notices).toEqual([]);
    expect(old("2021-02-17", care).notices.join()).not.toContain("5호");
    expect(old("2021-02-17", { sellingHouseMeetsOneHouseRequirements: false }).notices.join()).not.toContain("13호"); // 13호는 §154① 요건이 있다
    expect(old("2023-02-28").notices).toEqual([]);
    expect(old("2023-02-28").reason?.detail).toContain("§167의10①15호");
  });
});

describe("SR1225-129 — 동거봉양 합가 → 혼인, 차감 뒤 본인 1 + 부모 1(2023.2.28. 전 양도): 중과를 두고 구 5호 해당 여부를 알린다", () => {
  const run = (td: string, over: J = {}) => calc(td, [P(), Z({ mergeOrigin: "second_merge_side", ...over })], { ...care("2018-03-02"), ...marriage("2019-03-02") });
  const notice = (r: J) => warnings(r).filter((w) => w.startsWith("동거봉양 합가와 혼인 합가가 겹친 세대입니다"));

  it.each([
    ["2020-12-31", 193_350_000],
    ["2021-05-31", 193_350_000],
    ["2022-05-09", 106_750_000],
  ])("C3-129 %s — %i 그대로 + 확인 필요", async (td, tax) => {
    const r = await run(td);
    expect(r.determinedTax).toBe(tax);
    expect(notice(r)).toHaveLength(1);
    expect(notice(r)[0]).toContain("§167의10①5호");
    expect(notice(r)[0].includes("§167의3①13호")).toBe(td >= "2021-02-17");
  });

  it("짝 — 차감이 없으면(배우자가 양도일 현재 보유하지 않음) 이 고지가 없다", async () => {
    expect(notice(await run("2021-05-31", { spouseHeldAtTransfer: "no" }))).toEqual([]);
  });

  it("짝 — 한시 유예 중(2022-05-10)이면 결론이 갈리지 않아 고지가 없다", async () => {
    expect(notice(await run("2022-05-10"))).toEqual([]);
  });
});

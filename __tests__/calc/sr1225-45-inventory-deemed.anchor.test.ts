/**
 * SR1225-45 — 재고주택을 뺀 주택 수로 선 1주택 의제(§155 · §156의2 · §156의3 · 조특법)를 중과 배제(영 §167의10①15호 · §167의3①13호 · §167의4③7호 ① 요소)에도 잇는다
 * (사용자 결정 Q-25 (가) · 추가 질문 1).
 *
 * 비과세(§89①3호)는 재고주택을 판정 주택 수에서 빼고(집행기준 89-154-5) §155①②③·⑳ 의제를 세운다. 15호의 문언은 「제155조 … 에 따라 …
 * 1세대 1주택으로 보아 제154조제1항이 적용되는 주택」이라 같은 제외 목록으로 판정한다. ⑳(거주주택) 의제도 같은 문언 안에 있어 같게 한다.
 * 중과 **주택 수**는 그대로다(재고주택은 영 §167의3②3호에 따라 센다). 정면으로 답한 해석이 없어 그 의제로 배제했으면 확인 필요를 단다.
 *
 * 시료: 강남 주택(2015-01-01 취득 · 5억 → 15억 · 거주 60개월) · 2026-06-01 양도. 금액은 지방소득세를 포함한 총액이다.
 * INV-1 · 2 · 6의 기대값은 재고주택이 없는 같은 세대(INV-3 · 4 · 7)의 값이다.
 */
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
import { card, calcErrors, mkCalc, mkMenu, reasonTypes, right, row, runCalc, runMenu, type A2Args, type J } from "./_helpers/sr1225-a2-forms";

const NOTICE = /재고주택을 뺀 주택 수로 .+의 1주택 의제를 적용했습니다/;
const T = { td: "2026-06-01", price: "1500000000" };
const A = { acquisitionDate: "2015-01-01", residencePeriodMonthsAsset: "60" };
const inv = row("a", { acquisitionDate: "2014-01-01", isInventoryHouse: true, inventoryBusinessKind: "real_estate_dealer" });
const tmp = row("b", { acquisitionDate: "2025-01-10" });
const inh = row("b", { isInherited: true, inheritedDate: "2020-01-01", acquisitionDate: "2020-01-01", decedentHouseholdSeparate: true });

async function calc(o: A2Args) {
  const f = mkCalc({ ...T, ...o, asset: { ...A, ...(o.asset ?? {}) } });
  expect(calcErrors(f)).toEqual([]);
  const c = await runCalc(f);
  expect(c.status).toBe(200);
  return { total: c.totalTax, n: c.detail.effectiveHouseCount, type: c.result.surchargeType, reasons: reasonTypes(c.detail), notice: c.warnings.some((w) => NOTICE.test(w)) };
}
/** 고지 문장 — 의제 근거 조문을 확인한다 */
async function noticeText(o: A2Args): Promise<string | undefined> {
  const c = await runCalc(mkCalc({ ...T, ...o, asset: { ...A, ...(o.asset ?? {}) } }));
  return c.warnings.find((w) => NOTICE.test(w));
}
async function menu(o: A2Args) {
  const m = await runMenu(mkMenu({ ...T, ...o, asset: { ...A, ...(o.asset ?? {}) } }));
  expect(m.status).toBe(200);
  return { type: m.result.surchargeType, reasons: reasonTypes(m.result) };
}

describe("SR1225-45 재고주택을 뺀 §155 의제 — 중과 배제에 잇는다 · 주택 수는 그대로", () => {
  it("INV-1 재고 1 + 일시적 2주택: 125,796,000 → 14,124,000 + 고지 · 주택 수 3 그대로", async () => {
    expect(await calc({ houses: [inv, tmp] })).toEqual({ total: 14_124_000, n: 3, type: undefined, reasons: ["temporary_two_house"], notice: true });
    expect(await menu({ houses: [inv, tmp] })).toEqual({ type: "none", reasons: ["temporary_two_house"] });
  });
  it("INV-2 재고 1 + 별도세대 상속주택: 125,796,000 → 14,124,000 + 고지", async () => {
    expect(await calc({ houses: [inv, inh] })).toEqual({ total: 14_124_000, n: 3, type: undefined, reasons: ["inherited_general_house"], notice: true });
    expect(await menu({ houses: [inv, inh] })).toEqual({ type: "none", reasons: ["inherited_general_house"] });
  });
  it("INV-3 · 4 재고주택이 없으면 그대로 · 고지 없음", async () => {
    expect(await calc({ houses: [tmp] })).toEqual({ total: 14_124_000, n: 2, type: undefined, reasons: ["temporary_two_house"], notice: false });
    expect(await calc({ houses: [inh] })).toEqual({ total: 14_124_000, n: 2, type: undefined, reasons: ["inherited_general_house"], notice: false });
  });
  it("INV-5 재고 1만 — 의제가 없어 2주택 중과 그대로(104,071,000)", async () => {
    expect(await calc({ houses: [inv] })).toEqual({ total: 104_071_000, n: 2, type: "multi_house_2", reasons: [], notice: false });
  });
  it("INV-6 재고 1 + §155⑳ 카드(시나리오 A): 125,796,000 → 14,124,000 + 고지 (추가 질문 1 — ⑳도 같게)", async () => {
    const o = { houses: [inv], asset: card() };
    expect(await calc(o)).toEqual({ total: 14_124_000, n: 3, type: undefined, reasons: ["long_term_rental_residence"], notice: true });
    expect(await menu(o)).toEqual({ type: "none", reasons: ["long_term_rental_residence"] });
  });
  it("INV-7 §155⑳ 카드만 — 그대로 · 고지 없음", async () => {
    expect(await calc({ asset: card() })).toEqual({ total: 14_124_000, n: 2, type: undefined, reasons: ["long_term_rental_residence"], notice: false });
  });
  it("INV-8 INV-6을 10억에 양도 — 비과세 0원 그대로", async () => {
    expect((await calc({ price: "1000000000", houses: [inv], asset: card() })).total).toBe(0);
  });
});

/** 중과 상세 고지가 다른 결론에서 새지 않는다 — 재고 1 + 일시적 2주택이지만 신규 주택 3년을 넘겨 의제가 서지 않으면 고지도 없다 */
describe("SR1225-45 고지 범위", () => {
  it("재고 1 + 3년을 넘긴 신규 주택(2021-01-10) — 의제가 서지 않아 3주택 중과 · 고지 없음", async () => {
    const r: J = await calc({ houses: [inv, row("b", { acquisitionDate: "2021-01-10" })] });
    expect(r.type).toBe("multi_house_3plus");
    expect(r.notice).toBe(false);
  });
});

/**
 * A2-V1 — 권리 의제(§156의2 · §156의3)도 재고주택을 뺀 두 번째 판정으로 선다(영 §167의4③7호 「제155조, 제156조의2, 제156조의3 또는 「조세특례제한법」에 따라
 * … 1세대 1주택으로 보아」 · §167의11①13호도 같은 문형 — Q-25 (가)의 같은 제외 목록). 배제 사유 type(`right_holding_one_house`)이 의제 basis와 달라
 * 종전 고지 조건(type === basis)이 늘 거짓이었다 — 결론은 바뀌는데 고지가 없었다. 두 번째 판정을 끄면 125,796,000 · 3주택 이상 중과(검증 실측).
 */
describe("SR1225-45 재고주택 + 권리 — 권리 의제도 같은 규칙 · 고지에 그 조문", () => {
  const inv1 = row("a", { acquisitionDate: "2014-01-01", isInventoryHouse: true, inventoryBusinessKind: "real_estate_dealer" });
  const r = right("r", { acquisitionDate: "2025-01-10" });
  const p = right("p", { type: "presale_right", memberOrigin: undefined, acquisitionDate: "2025-01-10" });
  it("INV-9 재고 1 + 승계 조합원입주권 1(2025-01-10): 14,124,000 · 주택 수 3 그대로 · 고지(§156의2)", async () => {
    expect(await calc({ houses: [inv1], rights: [r] })).toEqual({ total: 14_124_000, n: 3, type: undefined, reasons: ["right_holding_one_house"], notice: true });
    expect(await menu({ houses: [inv1], rights: [r] })).toEqual({ type: "none", reasons: ["right_holding_one_house"] });
    expect(await noticeText({ houses: [inv1], rights: [r] })).toMatch(/소득세법 시행령 §156의2/);
  });
  it("INV-10 재고 1 + 분양권 1(2025-01-10): 14,124,000 · 고지(§156의3)", async () => {
    expect(await calc({ houses: [inv1], rights: [p] })).toEqual({ total: 14_124_000, n: 3, type: undefined, reasons: ["right_holding_one_house"], notice: true });
    expect(await noticeText({ houses: [inv1], rights: [p] })).toMatch(/소득세법 시행령 §156의3/);
  });
  it("INV-11 재고 없는 같은 세대(권리 1만) — 같은 값 · 고지 없음", async () => {
    expect(await calc({ rights: [r] })).toEqual({ total: 14_124_000, n: 2, type: undefined, reasons: ["right_holding_one_house"], notice: false });
    expect(await calc({ rights: [p] })).toEqual({ total: 14_124_000, n: 2, type: undefined, reasons: ["right_holding_one_house"], notice: false });
  });
  it("§155 갈래의 고지는 §155를 적는다(INV-1)", async () => {
    expect(await noticeText({ houses: [inv, tmp] })).toMatch(/소득세법 시행령 §155의 1주택 의제/);
  });
});

/**
 * A2-V2 — 겸용주택 경로도 단건과 같은 두 번째 판정을 한다: §89② 게이트를 재고주택을 뺀 주택 수로 다시 판정하고 §156의2·§156의3 권리 의제를 잇는다.
 * 고치기 전에는 같은 사실이 단건(INV-9 — 배제)과 겸용(3주택 이상 중과 · 배제 사유 0 · 주택 부분 세율 104-7-3)으로 갈렸다(실측).
 * 이 시료는 주택 부분 과세 양도차익이 작아 총액으로는 갈림이 드러나지 않으므로 중과 판정과 주택 부분 세율 조항을 단언한다.
 */
describe("SR1225-45 겸용주택 × 재고주택 × 권리 — 단건과 같은 결론", () => {
  const MIXED = {
    isMixedUseHouse: true, mixedCommercialBaseArea: "99999", residentialFloorArea: "100", nonResidentialFloorArea: "60", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
    mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
    mixedAcqHousingPrice: "300000000", mixedAcqLandPricePerSqm: "2500000", mixedAcqCommercialBuildingPrice: "50000000",
    mixedAcqHousingBuildingStdPrice: "50000000", mixedTransferHousingBuildingStdPrice: "100000000", mixedIsMetropolitanArea: true,
  };
  const inv1 = row("a", { acquisitionDate: "2014-01-01", isInventoryHouse: true, inventoryBusinessKind: "real_estate_dealer" });
  const r = right("r", { acquisitionDate: "2025-01-10" });
  async function mixed(o: A2Args) {
    const f = mkCalc({ ...T, ...o, asset: { ...A, ...MIXED } });
    expect(calcErrors(f)).toEqual([]);
    const c = await runCalc(f);
    expect(c.status).toBe(200);
    const ms: J = c.result.multiHouseSurcharge;
    return {
      type: ms.surchargeType,
      n: ms.effectiveHouseCount,
      reasons: reasonTypes(ms),
      housingRate: (c.result.total.partRateClauses as J[]).find((x) => x.kind === "housing")?.rateClause,
      notice: ((ms.warnings ?? []) as string[]).some((w) => NOTICE.test(w)),
    };
  }
  it("재고 1 + 승계 조합원입주권 1 — 배제 · 주택 수 3 그대로 · 고지", async () => {
    expect(await mixed({ houses: [inv1], rights: [r] })).toEqual({ type: "none", n: 3, reasons: ["right_holding_one_house"], housingRate: "104-1-1", notice: true });
  });
  it("재고 없는 같은 세대(권리 1만) — 같은 결론 · 고지 없음", async () => {
    expect(await mixed({ rights: [r] })).toEqual({ type: "none", n: 2, reasons: ["right_holding_one_house"], housingRate: "104-1-1", notice: false });
  });
});

/**
 * A2-V8 — 두 번째 판정의 §89② 게이트. 재고주택을 빼도 주택과 권리를 함께 보유해 §89②로 비과세가 꺼진 세대는 의제가 서지 않는다
 * (재고 1 + 신규 주택 2025-01-10 + 승계 조합원입주권 2024-05-01 — 재고를 빼도 주택 2 + 권리 1).
 * 겸용 경로는 첫 판정이 막혀도 두 번째 판정으로 가므로 이 보호가 두 번째 판정의 게이트 한 줄뿐이다. 단건도 같은 시료로 묶어 두 경로의 게이트를 같이 고정한다.
 * 양도 주택은 2012-04-01 취득이라 세율 중과는 부칙(2008.12.26.) §14①로 빠지고 장기보유특별공제 배제만 남는다 — 중과 판정이 풀리면 공제가 살아 총액이 줄어든다.
 */
describe("SR1225-45 §89②로 막힌 세대 — 두 번째 판정도 의제를 세우지 않는다", () => {
  const MIXED = {
    isMixedUseHouse: true, mixedCommercialBaseArea: "99999", residentialFloorArea: "100", nonResidentialFloorArea: "60", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
    mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
    mixedAcqHousingPrice: "300000000", mixedAcqLandPricePerSqm: "2500000", mixedAcqCommercialBuildingPrice: "50000000",
    mixedAcqHousingBuildingStdPrice: "50000000", mixedTransferHousingBuildingStdPrice: "100000000", mixedIsMetropolitanArea: true,
  };
  const o: A2Args = {
    td: "2026-09-18", price: "2000000000",
    houses: [row("a", { acquisitionDate: "2014-01-01", isInventoryHouse: true, inventoryBusinessKind: "real_estate_dealer" }), row("b", { acquisitionDate: "2025-01-10" })],
    rights: [right("r", { acquisitionDate: "2024-05-01" })],
  };
  async function run(extra: J) {
    const f = mkCalc({ ...o, asset: { ...A, acquisitionDate: "2012-04-01", ...extra } });
    expect(calcErrors(f)).toEqual([]);
    const c = await runCalc(f);
    expect(c.status).toBe(200);
    return c;
  }
  it("겸용 — 3주택 이상 중과 판정 그대로 · 배제 사유 0 · 고지 없음", async () => {
    const c = await run(MIXED);
    const ms: J = c.result.multiHouseSurcharge;
    expect({
      total: c.result.total.totalPayable, type: ms.surchargeType, n: ms.effectiveHouseCount, reasons: reasonTypes(ms),
      notice: ((ms.warnings ?? []) as string[]).some((w) => NOTICE.test(w)),
    }).toEqual({ total: 576_865_709, type: "multi_house_3plus", n: 4, reasons: [], notice: false });
  });
  it("단건 — 같은 결론", async () => {
    const c = await run({});
    expect({
      total: c.totalTax, type: c.result.multiHouseSurchargeEvaluation.surchargeType, n: c.detail.effectiveHouseCount, reasons: reasonTypes(c.detail),
      notice: c.warnings.some((w) => NOTICE.test(w)),
    }).toEqual({ total: 668_728_500, type: "multi_house_3plus", n: 4, reasons: [], notice: false });
  });
});

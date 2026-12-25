/**
 * SR1225-45 — 재고주택을 뺀 주택 수로 선 §155 1주택 의제를 중과 배제(영 §167의10①15호 ① 요소)에도 잇는다(사용자 결정 Q-25 (가) · 추가 질문 1).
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
import { card, calcErrors, mkCalc, mkMenu, reasonTypes, row, runCalc, runMenu, type A2Args, type J } from "./_helpers/sr1225-a2-forms";

const NOTICE = /재고주택을 뺀 주택 수로 소득세법 시행령 §155의 1주택 의제를 적용했습니다/;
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

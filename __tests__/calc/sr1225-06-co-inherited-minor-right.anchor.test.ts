/**
 * SR1225-06 — 공동상속 소수지분 조합원입주권·분양권은 다주택 중과 주택 수에 넣지 않는다(계산기 · 다주택 중과 판정 메뉴 · 폼 → ⑧ → ④ → ⑫⑭ → 엔진).
 *
 * 「소득세법 시행령」 §167의4④ · §167의11③이 §167의3②~⑧·⑩을 준용하고, §167의3②2호는 공동상속주택을 「상속지분이 가장 큰 상속인의 소유로 하여
 * 주택수를 계산」한다. 기획재정부 재산세제과-1407은 공동상속주택이 재개발로 조합원입주권 2개가 된 사안에서 1주택 + 소수지분 입주권 2개 세대에
 * 중과세율을 적용하지 않는다고 회신했다. 분양권·피상속인이 권리 상태로 남긴 것을 공동상속한 경우는 그 회신이 직접 다루지 않아 준용 조문의 문언으로 같은 결론을 낸다.
 *
 * 권리 행의 답은 「소수지분」 · 「소유자로 봄」 둘이고(사용자 결정 Q-5), 고르지 않으면 ⑧ · ⑫가 막는다. 옛 저장분의 boolean은 답으로 보지 않는다.
 *
 * 시료: 강남 주택(2014-11-01 취득 · 3억 → 20억) · 2026-09-18 양도. 금액은 지방소득세를 포함한 총액이다.
 * 총액은 §89② 축의 지금 동작(소수지분 권리를 일반 권리로 읽는다 — 이 PR은 고치지 않는다)에 기댄다. 주택 수 · 중과 여부는 총액과 따로 단언한다.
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
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { GANGNAM, calcErrors, menuErrors, mkCalc, mkMenu, right, row, runCalc, runMenu, type A2Args, type J } from "./_helpers/sr1225-a2-forms";

const T = { td: "2026-09-18", price: "2000000000", asset: { acquisitionDate: "2014-11-01", fixedAcquisitionPrice: "300000000" } };
const inh = (o: J = {}): J => ({
  isInherited: true, inheritedDate: "2017-01-10", acquisitionDate: "2017-01-10", decedentHouseholdSeparate: true, regionCode: GANGNAM, isCoInherited: true, ...o,
});
const MINOR = { coInheritedShareAnswer: "minor" };
const OWNER = { coInheritedShareAnswer: "owner" };
const presale = (o: J): J => ({ ...inh(o), type: "presale_right", acquisitionDate: "2022-01-10", inheritedDate: undefined, memberOrigin: undefined });

/** 계산기 · 판정 메뉴 둘 다 ⑧ 통과 → 주택 수 · 중과 여부 · 총액 */
async function both(o: A2Args) {
  const f = mkCalc({ ...T, ...o }), m = mkMenu({ ...T, ...o });
  expect(calcErrors(f).filter((x) => x.startsWith("presaleRights"))).toEqual([]);
  expect(menuErrors(m).filter((x) => x.startsWith("presaleRights"))).toEqual([]);
  const c = await runCalc(f);
  expect(c.status, JSON.stringify(c.error ?? null).slice(0, 300)).toBe(200);
  const menu = await runMenu(m);
  expect(menu.status, JSON.stringify(menu.error ?? null).slice(0, 300)).toBe(200);
  return { calc: c, menu: menu.result };
}

describe("SR1225-06 공동상속 소수지분 권리 — 주택 수", () => {
  it.each([
    ["CI-0 권리 없음", {}, 1, false, 204_355_800],
    ["CI-1 입주권 소수지분 1", { rights: [right("a", inh(MINOR))] }, 1, false, 582_598_500],
    ["CI-2 입주권 소수지분 2(재산세제과-1407 구성)", { rights: [right("a", inh(MINOR)), right("b", inh(MINOR))] }, 1, false, 204_355_800],
    ["CI-3 입주권 소유자로 봄 2", { rights: [right("a", inh(OWNER)), right("b", inh(OWNER))] }, 3, true, 497_046_000],
    ["CI-5 분양권 소수지분 1", { rights: [right("a", presale(MINOR))] }, 1, false, 582_598_500],
    ["CI-6 수유자가 받은 공동 소수지분 1 — 상속인의 공동상속이 아니다", { rights: [right("a", inh({ ...MINOR, nonHeirBequest: true }))] }, 2, true, 1_141_178_500],
    ["CI-7 다른 주택 1 + 소수지분 1", { houses: [row("h1")], rights: [right("a", inh(MINOR))] }, 2, true, 1_141_178_500],
  ] as const)("%s", async (_n, o, count, surcharged, total) => {
    const { calc, menu } = await both(o as A2Args);
    // 다른 주택·권리가 없으면 중과 상세를 싣지 않는다 — 1로 읽는다
    expect(calc.detail.effectiveHouseCount ?? 1).toBe(count);
    expect(menu.effectiveHouseCount).toBe(count);
    expect(menu.surchargeApplicable === true).toBe(surcharged);
    expect(calc.totalTax).toBe(total);
  });

  it("CI-3 SR1225-40 — 양도 주택 말고 산입한 주택 없이 권리만 2개(합 3) → §167의4③4호 확인 필요 고지", async () => {
    const { calc } = await both({ rights: [right("a", inh(OWNER)), right("b", inh(OWNER))] });
    expect(calc.warnings.filter((w) => w.includes("조합원입주권·분양권만 2개입니다. 소득세법 시행령 §167의4③4호"))).toHaveLength(1);
  });

  it("CI-2 판정 메뉴 표 ③ — 두 권리 모두 「공동상속 소수지분」 사유로 불산입", async () => {
    const { menu } = await both({ rights: [right("a", inh(MINOR)), right("b", inh(MINOR))] });
    expect(menu.surchargeType).toBe("none");
  });
});

describe("SR1225-06 공동상속 권리의 지위 — 미선택은 ⑧ · ⑫ 차단, ④는 답만 싣는다", () => {
  const unanswered = { rights: [right("a", inh()), right("b", inh())] };

  it("CI-4 공동상속 2 · 미선택 — 계산기 ⑧ · 판정 메뉴 ⑧이 막는다", () => {
    expect(calcErrors(mkCalc({ ...T, ...unanswered }))).toEqual(["presaleRights.0.coInheritedShareAnswer", "presaleRights.1.coInheritedShareAnswer"]);
    expect(menuErrors(mkMenu({ ...T, ...unanswered })).filter((x) => x.startsWith("presaleRights"))).toEqual([
      "presaleRights.0.coInheritedShareAnswer", "presaleRights.1.coInheritedShareAnswer",
    ]);
  });

  it("CI-4 ⑫ — 지위 없이 보낸 본문은 계산기 · 판정 메뉴 route가 400", async () => {
    const c = await runCalc(mkCalc({ ...T, ...unanswered }));
    expect(c.status).toBe(400);
    expect(JSON.stringify(c.error)).toContain("presaleRights.0.isLargestCoInheritedShareholder");
    const m = await runMenu(mkMenu({ ...T, ...unanswered }));
    expect(m.status).toBe(400);
  });

  it("옛 저장분의 boolean(isLargestCoInheritedShareholder)은 답으로 보지 않는다 — ⑧이 다시 묻는다", () => {
    const f = mkCalc({ ...T, rights: [right("a", inh({ isLargestCoInheritedShareholder: true }))] });
    expect(calcErrors(f)).toEqual(["presaleRights.0.coInheritedShareAnswer"]);
  });

  it("④ — owner → true · minor → false · 범위 밖(상속 아님 · 수유자 · 공동상속 아님)은 키를 싣지 않는다", () => {
    const sent = (r: J) => (buildTransferTaxRequestBody(mkCalc({ ...T, rights: [r] })) as J).presaleRights[0];
    expect(sent(right("a", inh(OWNER))).isLargestCoInheritedShareholder).toBe(true);
    expect(sent(right("a", inh(MINOR))).isLargestCoInheritedShareholder).toBe(false);
    expect("isLargestCoInheritedShareholder" in sent(right("a", inh({ ...MINOR, nonHeirBequest: true })))).toBe(false);
    expect("isLargestCoInheritedShareholder" in sent(right("a", inh({ ...MINOR, isCoInherited: false })))).toBe(false);
    expect("isLargestCoInheritedShareholder" in sent(right("a", { ...MINOR, isCoInherited: true }))).toBe(false);
    // isCoInherited는 지금처럼 그대로 싣는다
    expect(sent(right("a", inh({ ...MINOR, nonHeirBequest: true }))).isCoInherited).toBe(true);
  });

  it("⑫ — 수유자 · 상속 아닌 행에 isCoInherited가 남아 있어도 막지 않는다", async () => {
    const c = await runCalc(mkCalc({ ...T, rights: [right("a", inh({ nonHeirBequest: true }))] }));
    expect(c.status).toBe(200);
    expect(calcErrors(mkCalc({ ...T, rights: [right("a", { isCoInherited: true })] }))).toEqual([]);
  });
});

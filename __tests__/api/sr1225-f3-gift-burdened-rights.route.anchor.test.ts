/**
 * SR1225-36(결정 Q-19) — 증여세 마법사 부담부증여에 「세대의 조합원입주권 · 분양권 수」 칸을 더해 엔진에 싣는다.
 *
 * 이 화면은 권리 취득일을 받지 않으므로 권리 목록(`presaleRights[]`) 행을 만들지 않고 개수만 `undatedRightCount`로 보낸다.
 * - 중과: 법 §104⑦2호(주택 1 + 권리 1) · 4호(합 3 이상) — 명부 없는 fallback이 주택 수에 더한다.
 * - §89②: 권리 취득일을 몰라 §156의2 · §156의3 예외를 적용하지 않는다(모름 = 혜택 불성립 + 확인 필요).
 *
 * 수정 전 관측(route 경유 · 시드 세율): 칸 없음 — 주택 1(권리 1) 0(비과세), 주택 2(권리 1) 157,626,667.
 * 기대값은 같은 세대를 권리 목록(취득일 2022-01-10)으로 보낸 값과 같다.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { giftBody, post, type Obj } from "./_gift-burdened-pr7-harness";
import { giftBurdenedSurchargeReliefInScope } from "@/lib/calc/gift-burdened-one-house";
import { UNDATED_RIGHT_89_2_NOTICE } from "@/lib/tax-engine/transfer-tax-89-2-exclusion";

const PNU = "1168010600100120034";
const GANGNAM = "1168010600";
const OPTS = { pnu: PNU, standardPrice: 900_000_000, debt: 400_000_000 };
const BASE = { acquisitionDate: new Date("2005-01-01"), standardPriceAtAcquisition: 200_000_000, isRegulatedArea: undefined };

async function send(count: number, rights: number | undefined, mut?: (b: Obj) => void) {
  const body = giftBody("2026-07-01", { ...BASE, householdHousingCount: count, householdRightCount: rights }, OPTS);
  mut?.(body);
  const res = await post(body);
  const json = (await res.json()) as { data?: { result: Obj } };
  const r = (json.data?.result ?? {}) as Obj;
  return { status: res.status, json, body, r, tax: r.calculatedTax as number, warnings: (r.warnings as string[] | undefined) ?? [] };
}

describe("SR1225-36 증여세 마법사 — 조합원입주권 · 분양권 수", () => {
  it("F3-36-1: 주택 1 + 권리 1 — 비과세가 아니라 2호 중과, §89② 확인 필요와 권리 고지가 나온다", async () => {
    const o = await send(1, 1);
    expect(o.status, JSON.stringify(o.json).slice(0, 400)).toBe(200);
    expect(o.body.undatedRightCount).toBe(1);
    expect(o.body.presaleRights).toBeUndefined();
    expect(o.r.isExempt).toBe(false);
    expect(o.tax).toBe(157_626_667);
    expect(o.r.surchargeRate).toBe(0.2);
    expect(o.warnings.some((w) => w.includes(UNDATED_RIGHT_89_2_NOTICE))).toBe(true);
    expect(o.warnings.some((w) => w.includes("조합원입주권·분양권 1개를 더한 2개"))).toBe(true);
  });

  it("F3-36-2: 주택 2 + 권리 1 — 합 3 이상(4호)", async () => {
    const o = await send(2, 1);
    expect(o.status).toBe(200);
    expect(o.tax).toBe(188_221_111);
    expect(o.r.surchargeRate).toBe(0.3);
  });

  it("F3-36-3: 권리 칸이 빈칸이면 지금과 같다(0 / 157,626,667 / 188,221,111) — 필드를 싣지 않는다", async () => {
    const taxes: number[] = [];
    for (const n of [1, 2, 3]) {
      const o = await send(n, undefined);
      expect(o.status).toBe(200);
      expect(o.body).not.toHaveProperty("undatedRightCount");
      taxes.push(o.tax);
    }
    expect(taxes).toEqual([0, 157_626_667, 188_221_111]);
    expect((await send(1, 0)).body).not.toHaveProperty("undatedRightCount");
  });

  it("⑫: 명부 · 권리 목록과 함께 오거나 정수가 아니면 400", async () => {
    const right = { id: "r1", type: "presale_right", acquisitionDate: "2022-01-10", region: "capital", regionCode: GANGNAM };
    expect((await send(1, 1, (b) => (b.presaleRights = [right]))).status).toBe(400);
    expect((await send(1, 1, (b) => (b.houses = [{ id: "h1", acquisitionDate: "2003-03-01", officialPrice: 900_000_000, region: "capital", regionCode: GANGNAM }]))).status).toBe(400);
    expect((await send(1, 1, (b) => (b.undatedRightCount = 1.5))).status).toBe(400);
    expect((await send(1, 1, (b) => (b.undatedRightCount = -1))).status).toBe(400);
  });

  it("⑤④: §104⑧ 완화 질문 범위는 주택과 권리의 합 2 이상이다", () => {
    const bgt = { isRegulatedArea: true, householdHousingCount: 1 };
    expect(giftBurdenedSurchargeReliefInScope(bgt, GANGNAM, "2026-07-01")).toBe(false);
    expect(giftBurdenedSurchargeReliefInScope({ ...bgt, householdRightCount: 1 }, GANGNAM, "2026-07-01")).toBe(true);
  });
});

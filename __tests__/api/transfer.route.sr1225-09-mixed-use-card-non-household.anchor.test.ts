/**
 * anchor — SR1225-09: 겸용주택 · 1세대가 아닌 양도자 · 장기임대주택(「소득세법 시행령」 §155⑳) 카드.
 *
 * 1세대가 아니면 §155⑳ 비과세는 성립하지 않는다. 그러나 카드의 임대 호는 양도자가 보유한 주택이라 다주택 중과 주택 수에 든다
 * (영 §167의3① 본문 — 주택 수에서 빼는 것은 1호 · 12호뿐). 일반 주택 단건 경로는 이미 그렇게 센다. 겸용 경로만 비과세 판정 앞에서 돌아가
 * 카드 호를 빠뜨렸다 — 명부 있는 구성은 명부 행만, 명부 없는 구성은 중과 판정 자체가 돌지 않았다.
 *
 * 카드 호는 2021년 등록 · 1주택 상태에서 조정대상지역 신규 취득(영 §167의3①2호 비해당)이다. 금액은 산출세액.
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

import { card, row, pathForm, blockedFields, run } from "./_helpers/sr1225-card-only-forms";
import type { Obj, PATHS } from "./_helpers/sr1225-card-only-forms";

interface Case {
  id: string;
  path: keyof typeof PATHS;
  cards: number;
  rows: number;
  tax: number;
  count: number;
}

const TWO = 705_060_744;
const THREE = 803_700_221;
const BG_TWO = 248_997_620;
const BG_THREE = 288_303_410;

/** 종전 — NH-1 · NH-2 445,935,000(중과 없음) · NH-3 2주택 · NH-4 · NH-5 155,460,001 · NH-6 2주택 */
const CASES: Case[] = [
  { id: "NH-1 겸용 · 카드 1", path: "mixed", cards: 1, rows: 0, tax: TWO, count: 2 },
  { id: "NH-2 겸용 · 카드 2", path: "mixed", cards: 2, rows: 0, tax: THREE, count: 3 },
  { id: "NH-3 겸용 · 카드 1 + 명부 1", path: "mixed", cards: 1, rows: 1, tax: THREE, count: 3 },
  { id: "NH-4 겸용 부담부증여 · 카드 1", path: "mixedBg", cards: 1, rows: 0, tax: BG_TWO, count: 2 },
  { id: "NH-5 겸용 부담부증여 · 카드 2", path: "mixedBg", cards: 2, rows: 0, tax: BG_THREE, count: 3 },
  { id: "NH-6 겸용 부담부증여 · 카드 1 + 명부 1", path: "mixedBg", cards: 1, rows: 1, tax: BG_THREE, count: 3 },
  // 같은 주택을 명부에 적은 구성 — 카드로 적은 것과 같은 세액이어야 한다(종전과 같음)
  { id: "대조 겸용 · 명부 1", path: "mixed", cards: 0, rows: 1, tax: TWO, count: 2 },
  { id: "대조 겸용 · 명부 2", path: "mixed", cards: 0, rows: 2, tax: THREE, count: 3 },
  { id: "대조 겸용 부담부증여 · 명부 1", path: "mixedBg", cards: 0, rows: 1, tax: BG_TWO, count: 2 },
  { id: "대조 겸용 부담부증여 · 명부 2", path: "mixedBg", cards: 0, rows: 2, tax: BG_THREE, count: 3 },
];

const formOf = (c: Pick<Case, "path" | "cards" | "rows">, form: Obj) =>
  pathForm(c.path, c.cards > 0 ? card(c.cards) : {}, { houses: Array.from({ length: c.rows }, (_, i) => row(`h${i}`)), form });

describe("SR1225-09 겸용 × 1세대 아님 × §155⑳ 카드 — 카드 호를 중과 주택 수에 넣는다", () => {
  it.each(CASES)("$id", async (c) => {
    const f = formOf(c, { isOneHousehold: false });
    expect(blockedFields(f)).toEqual([]);
    const r = await run(f);
    expect([r.calculatedTax, r.effectiveHouseCount]).toEqual([c.tax, c.count]);
  });

  it("카드도 명부도 없으면 중과하지 않는다", async () => {
    expect((await run(formOf({ path: "mixed", cards: 0, rows: 0 }, { isOneHousehold: false }))).calculatedTax).toBe(445_935_000);
  });

  it("미등기는 카드 호와 무관하다", async () => {
    const tax = async (cards: number) => (await run(formOf({ path: "mixed", cards, rows: 0 }, { isOneHousehold: false, isUnregistered: true }))).calculatedTax;
    expect(await tax(0)).toBeGreaterThan(445_935_000); // 70% 단일세율이 실렸다
    expect(await tax(2)).toBe(await tax(0));
  });
});

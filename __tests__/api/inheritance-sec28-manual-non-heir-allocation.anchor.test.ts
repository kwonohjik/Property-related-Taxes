/**
 * 상속인별 배부 × 수증자를 고르지 않은 비상속인 사전증여 행 — 사용자 결정 2026-12-17
 *
 * 법령(KoreanLaw MCP 현행 본문): 상증령 §3①2호 — 상속인별 비율의 분모는 상속세과세표준에서 「수유자가 아닌 자에게 증여한 재산에 대한
 *   과세표준을 차감한 가액」. 그 증여의 §28 공제는 상속인이 나눌 산출세액에서 뺀다(비납부 카드와 같은 산식).
 *
 * 종전(master 75012b34a 실측): 며느리 1억·증여세 2천만을 수동 행으로 넣으면 결정세액은 카드와 같았지만(638,260,000)
 *   배부표 Σ⑮ = 657,660,000(+19,400,000) — 간접배부·⑪ 분모에 9천만이 남고 §28 공제 2천만이 배부대상 산출세액에서 빠지지 않았다.
 *   증여세 0이면 경고 없이 상속인별만 어긋났다(자녀 카드 3억 동반 시 배우자 ⑮ +1,892,919 · 자녀 −1,892,919).
 * 기대값: 같은 사람을 1단계 카드(relation "other", 비납부)로 고른 결과의 상속인 열과 같다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as INH } from "@/app/api/calc/inheritance/route";
import type { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";

type R = ReturnType<typeof calcInheritanceTax>;
async function calc(heirs: Heir[], gifts: PriorGift[], estate = 3_000_000_000, deathDate = "2026-05-21"): Promise<R> {
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decedentType: "resident",
        deathDate,
        estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: estate }],
        preGiftsWithin10Years: gifts,
        heirs,
        deductionInput: { heirs, spouseActualAmount: 0 },
        creditInput: { isFiledOnTime: true, priorGifts: gifts },
      }),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.result as R;
}

const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1950-01-01", gender: "female" };
const CHILD: Heir = { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01", gender: "male" };
const DIL: Heir = { id: "d", name: "며느리", relation: "other", birthDate: "1977-01-01", gender: "female", isHeir: false };

const gift = (o: Partial<PriorGift>): PriorGift => ({
  giftDate: "2024-03-01", giftAmount: 100_000_000, giftTaxPaid: 20_000_000, isHeir: false, ...o,
});
const manual = (o: Partial<PriorGift> = {}) =>
  gift({ isHeir: false, beneficiaryType: "legatee", doneeRelation: "other_relative", manualDoneeName: "며느리", ...o });
const card = (o: Partial<PriorGift> = {}) =>
  gift({ doneeId: "d", isHeir: false, beneficiaryType: "legatee", doneeRelation: "other_relative", ...o });
const childCard3 = gift({
  giftDate: "2023-03-01", giftAmount: 300_000_000, giftTaxPaid: 0,
  doneeId: "c", isHeir: true, beneficiaryType: "heir", doneeRelation: "lineal_descendant",
});

const payerFinal = (r: R) =>
  Object.values(r.heirAllocationResult!.perHeir)
    .filter((h) => h.isTaxPayer !== false)
    .reduce((s, h) => s + h.finalTax, 0);
const heirCols = (r: R) =>
  ["s", "c"].map((id) => {
    const p = r.heirAllocationResult!.perHeir[id];
    return [p.taxBaseShare, p.computedTaxShare, p.preFilingCreditTax, p.filingCredit, p.finalTax];
  });
const gapWarning = (r: R) => (r.warnings ?? []).filter((w) => w.includes("배부표"));

describe("수동 비상속인 행 = 같은 사람을 비납부 카드로 고른 결과(상속인 열)", () => {
  it("며느리 1억·증여세 2천만 — Σ⑮ = 결정세액 638,260,000 · 경고 없음 · 상속인 열이 카드와 같다", async () => {
    const m = await calc([SPOUSE, CHILD], [manual()]);
    const c = await calc([SPOUSE, CHILD, DIL], [card()]);
    expect(m.finalTax).toBe(638_260_000);
    expect(c.finalTax).toBe(638_260_000);
    expect(payerFinal(m)).toBe(m.finalTax);
    expect(gapWarning(m)).toEqual([]);
    expect(heirCols(m)).toEqual(heirCols(c));
    const a = m.heirAllocationResult!;
    expect(a.distributableTax).toBe(658_000_000); // 678,000,000 − 20,000,000
    expect(a.computedTaxShareDenominator).toBe(2_005_000_000); // 2,095,000,000 − 90,000,000(상증령 §3①2호)
    expect(a.nonPayerNaturalGiftCredit).toBe(20_000_000);
    expect(a.manualNonHeirGifts).toEqual({
      count: 1, giftAmount: 100_000_000, giftTaxBase: 90_000_000, giftTax: 20_000_000,
      creditLimit: c.heirAllocationResult!.perHeir.d.nonHeirGiftCreditLimit, credit: 20_000_000,
    });
    expect(a.perHeir.s.taxBaseShare).toBe(1_203_000_000);
  });

  it("증여세 0 + 자녀 카드 3억 — 경고 없이 어긋나던 상속인별 ⑮가 카드와 같다", async () => {
    const m = await calc([SPOUSE, CHILD], [childCard3, manual({ giftTaxPaid: 0 })]);
    const c = await calc([SPOUSE, CHILD, DIL], [childCard3, card({ giftTaxPaid: 0 })]);
    expect(heirCols(m)).toEqual(heirCols(c));
    expect(m.heirAllocationResult!.perHeir.s.finalTax).toBe(414_063_332); // 종전 415,956,251
    expect(m.heirAllocationResult!.perHeir.c.finalTax).toBe(359_996_668); // 종전 358,103,749
  });

  it("같은 이름 2회는 한 사람으로 묶어 Min — 다른 이름은 사람별 Min(카드 2장과 같다)", async () => {
    // 갑: 증여세가 한도를 넘는다(1억·4천만) / 을: 한도 안(3억·100만)
    const gap = { giftAmount: 100_000_000, giftTaxPaid: 40_000_000 };
    const eul = { giftAmount: 300_000_000, giftTaxPaid: 1_000_000, giftDate: "2023-06-01" };
    const m = await calc([SPOUSE, CHILD], [manual({ ...gap, manualDoneeName: "갑" }), manual({ ...eul, manualDoneeName: "을" })]);
    const D2: Heir = { ...DIL, id: "d2", name: "을" };
    const c = await calc([SPOUSE, CHILD, { ...DIL, name: "갑" }, D2], [card(gap), card({ ...eul, doneeId: "d2" })]);
    const ph = c.heirAllocationResult!.perHeir;
    expect(m.heirAllocationResult!.manualNonHeirGifts!.credit).toBe(ph.d.nonHeirGiftCredit! + ph.d2.nonHeirGiftCredit!);
    expect(heirCols(m)).toEqual(heirCols(c));
  });
});

describe("§28① 단서 — 수동 행도 카드와 같은 기준", () => {
  it("과세가액 5억원 이하면 ⑩c 0 · 과세표준은 그대로 분모에서 뺀다", async () => {
    const m = await calc([SPOUSE, CHILD], [manual()], 300_000_000);
    const a = m.heirAllocationResult!;
    expect(a.giftCreditExcludedByThreshold).toBe(true);
    expect(a.manualNonHeirGifts!.credit).toBe(0);
    expect(a.manualNonHeirGifts!.giftTax).toBe(20_000_000);
    expect(payerFinal(m)).toBe(m.finalTax);
  });
});

describe("배부표·별지9호 표시 — 합계만 있는 별도 행(사용자 결정 2026-12-17)", () => {
  const total = (r: R, heirs: Heir[], rowId: string) => buildSummaryTable(r, heirs).rows.find((x) => x.rowId === rowId)?.total;

  it("⑥㉠·⑩a·⑩b·⑩c·⑮ 합계가 카드 경로와 같고, 수동 몫은 상속인 칸 없이 별도 행에 · 별지9호 ㉚ = 2천만(종전 0)", async () => {
    const m = await calc([SPOUSE, CHILD], [manual()]);
    const c = await calc([SPOUSE, CHILD, DIL], [card()]);
    for (const id of ["row-6a-direct", "row-6b-indirect", "row-10a-corpGiftTax", "row-10b-corpLimit", "row-10c-corpCredit", "row-15-finalTax"]) {
      expect([id, total(m, [SPOUSE, CHILD], id)]).toEqual([id, total(c, [SPOUSE, CHILD, DIL], id)]);
    }
    const rows = buildSummaryTable(m, [SPOUSE, CHILD]).rows;
    const r6 = rows.find((x) => x.rowId === "row-6a-manualNonHeir")!;
    expect(r6.total).toBe(90_000_000);
    expect(Object.values(r6.perHeir).every((v) => v === null)).toBe(true);
    const r10 = rows.find((x) => x.rowId === "row-10-manualNonHeir")!;
    expect(r10.total).toBe(20_000_000);
    expect(r10.label).toContain("a 20,000,000 · b ");
    expect(r10.label).not.toContain("제척기간");
    expect(total(m, [SPOUSE, CHILD], "row-15-finalTax")).toBe(m.finalTax);
    expect(buildFilingForm9Data(m, [SPOUSE, CHILD]).values["㉚"]).toBe(20_000_000);
    // §28① 단서 — 제척기간 만료 수동 행이면 c 라벨에 사유, 별도 행 a에 만료분(카드 경로와 같은 고지)
    const barred = await calc([SPOUSE, CHILD], [manual({ giftTaxTimeBarred: true }), manual({ giftAmount: 50_000_000, giftTaxPaid: 5_000_000 })]);
    const bRows = buildSummaryTable(barred, [SPOUSE, CHILD]).rows;
    expect(bRows.find((x) => x.rowId === "row-10c-corpCredit")!.label).toContain("제척기간 만료분은 공제 제외");
    expect(bRows.find((x) => x.rowId === "row-10-manualNonHeir")!.label).toContain("중 제척기간 만료 20,000,000 제외");
    expect(barred.heirAllocationResult!.manualNonHeirGifts).toMatchObject({ giftTax: 25_000_000, timeBarredTax: 20_000_000, credit: 5_000_000 });
    expect(barred.heirAllocationResult!.manualNonHeirGifts).not.toHaveProperty("timeBarredTaxBase");
    // 수동 행이 없으면 별도 행도 없다
    expect(buildSummaryTable(c, [SPOUSE, CHILD, DIL]).rows.some((x) => x.rowId.endsWith("manualNonHeir"))).toBe(false);
  });
});

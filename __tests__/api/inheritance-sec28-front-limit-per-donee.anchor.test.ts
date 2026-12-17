/**
 * §28② 전단(상속인·수유자 아닌 수증자) 증여세액공제 한도 — 수증자별 (사용자 결정 2026-12-17 「전부 수증자별」)
 *
 * 법령(KoreanLaw MCP 현행 본문): §28② 전단 「공제할 증여세액은 상속세산출세액에 상속재산 … 의 과세표준에 대하여 가산한 증여재산의
 *   과세표준이 차지하는 비율을 곱하여 계산한 금액을 한도로 한다」 — 「각자」는 후단(상속인·수유자)에만 있다. 수증자가 여럿이거나
 *   영리법인이 함께 있을 때 합산인지 수증자별인지 다룬 해석례·집행기준은 찾지 못했다(확인 필요). 영리법인 사전증여도 §28(상속증여세과-544).
 *
 * 종전(master 59068072a 실측, 상속재산 30억·배우자+자녀):
 *   - 요약 §28은 영리법인 행을 비상속인 한도 분자에 넣고, 영리법인 공제는 STEP 10이 따로 냈다 — 같은 과세표준을 두 번 썼다.
 *     C3(법인 7억·증여세 2.5억 + 며느리 1억·6천만): 공제 합 299,928,443 > 합산 한도 270,776,386 → 어느 해석으로도 과다.
 *   - 비상속인 자연인은 합산 Min, 배부표·영리법인(P-5)은 수증자별 Min → 배부표 Σ⑮ ≠ 결정세액 경고.
 * 이제 요약도 수증자별 — 결정세액이 배부표 Σ⑮와 같다.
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

type R = ReturnType<typeof calcInheritanceTax>;
const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1950-01-01", gender: "female" };
const CHILD: Heir = { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01", gender: "male" };
const DIL: Heir = { id: "d", name: "며느리", relation: "other", birthDate: "1977-01-01", gender: "female", isHeir: false };
const D2: Heir = { id: "d2", name: "을", relation: "other", birthDate: "1977-01-01", gender: "female", isHeir: false };
const CORP: Heir = { id: "k", name: "법인", relation: "corporate", isHeir: false };

const corp = (amt: number, tax: number): PriorGift => ({
  giftDate: "2023-03-01", giftAmount: amt, giftTaxPaid: 0, corporateGiftComputedTax: tax, doneeId: "k", isHeir: false, beneficiaryType: "corporate",
});
const nonHeir = (amt: number, tax: number, o: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2024-03-01", giftAmount: amt, giftTaxPaid: tax, doneeId: "d", isHeir: false, beneficiaryType: "legatee", doneeRelation: "other_relative", ...o,
});

async function calc(heirs: Heir[], gifts: PriorGift[]): Promise<R> {
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decedentType: "resident",
        deathDate: "2026-05-21",
        estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
        preGiftsWithin10Years: gifts,
        heirs,
        deductionInput: { heirs, spouseActualAmount: 0 },
        creditInput: { isFiledOnTime: true, priorGifts: gifts },
      }),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return json.result as R;
}
const payerFinal = (r: R) =>
  Object.values(r.heirAllocationResult!.perHeir)
    .filter((h) => h.isTaxPayer !== false)
    .reduce((s, h) => s + h.finalTax, 0);
const gapWarnings = (r: R) => (r.warnings ?? []).filter((w) => w.includes("배부표"));

describe("영리법인 + 비상속인 자연인 — 영리법인 과세표준을 비상속인 한도에 다시 쓰지 않는다", () => {
  it("C1 법인 7억(증여세 1.5억) + 며느리 1억(6천만): 며느리 공제 = 자기 한도 30,847,942 (종전 60,000,000)", async () => {
    const r = await calc([SPOUSE, CHILD, DIL, CORP], [corp(700_000_000, 150_000_000), nonHeir(100_000_000, 60_000_000)]);
    expect(r.creditDetail.giftTaxCredit).toBe(30_847_942); // floor(958,000,000 × 90,000,000 / 2,795,000,000)
    expect(r.corporateExemption?.amount).toBe(150_000_000);
    expect(r.finalTax).toBe(753_837_496); // 종전 725,560,000
    // 계산 내역의 안분 한도도 며느리 몫만(영리법인 과세표준 7억을 넣으면 270,776,386으로 부푼다)
    expect(r.breakdown.find((b) => b.label.includes("① 안분 한도"))?.amount).toBe(30_847_942);
    expect(payerFinal(r)).toBe(r.finalTax);
    expect(gapWarnings(r)).toEqual([]);
  });

  it("C3 법인 증여세 2.5억(법인 한도 239,928,443 초과) — 공제 합 270,776,385 ≤ 합산 한도 270,776,386 (종전 299,928,443)", async () => {
    const r = await calc([SPOUSE, CHILD, DIL, CORP], [corp(700_000_000, 250_000_000), nonHeir(100_000_000, 60_000_000)]);
    expect(r.corporateExemption?.amount).toBe(239_928_443);
    expect(r.creditDetail.giftTaxCredit).toBe(30_847_942);
    expect(r.finalTax).toBe(666_606_907); // 종전 638,329,410
    expect(payerFinal(r)).toBe(r.finalTax);
  });

  it("영리법인 + 상속인 수증분(후단)은 그대로 — 19,284,010 · 결정세액 765,054,510", async () => {
    const r = await calc([SPOUSE, CHILD, CORP], [
      corp(700_000_000, 150_000_000),
      nonHeir(100_000_000, 60_000_000, { doneeId: "c", isHeir: true, beneficiaryType: "heir", doneeRelation: "lineal_descendant" }),
    ]);
    expect(r.creditDetail.giftTaxCredit).toBe(19_284_010);
    expect(r.finalTax).toBe(765_054_510);
  });
});

describe("비상속인 자연인 2명 — 수증자별 Min의 합", () => {
  it("갑 1억(증여세 4천만 — 자기 한도 초과)·을 3억(100만): 30,987,473 (종전 합산 41,000,000) · 배부표 경고 없음", async () => {
    const r = await calc([SPOUSE, CHILD, DIL, D2], [
      nonHeir(100_000_000, 40_000_000),
      nonHeir(300_000_000, 1_000_000, { doneeId: "d2", giftDate: "2023-06-01" }),
    ]);
    const ph = r.heirAllocationResult!.perHeir;
    expect(r.creditDetail.giftTaxCredit).toBe(ph.d.nonHeirGiftCredit! + ph.d2.nonHeirGiftCredit!);
    expect(r.creditDetail.giftTaxCredit).toBe(30_987_473);
    expect(r.finalTax).toBe(744_002_151); // 종전 734,290,000
    expect(payerFinal(r)).toBe(r.finalTax);
    expect(gapWarnings(r)).toEqual([]);
    // 계산 내역에 수증자별 계산과 확인 필요를 밝힌다
    expect(r.breakdown.some((b) => (b.note ?? "").includes("수증자 2명 각자의 한도 합") && (b.note ?? "").includes("확인 필요"))).toBe(true);
  });

  it("같은 이름 수동 행 2회는 한 사람 — 카드 1장과 같은 공제", async () => {
    const manual = (o: Partial<PriorGift>) =>
      nonHeir(100_000_000, 40_000_000, { doneeId: undefined, manualDoneeName: "며느리", ...o });
    const m = await calc([SPOUSE, CHILD], [manual({}), manual({ giftDate: "2023-06-01", giftAmount: 50_000_000, giftTaxPaid: 5_000_000 })]);
    const c = await calc([SPOUSE, CHILD, DIL], [nonHeir(100_000_000, 40_000_000), nonHeir(50_000_000, 5_000_000, { giftDate: "2023-06-01" })]);
    expect(m.creditDetail.giftTaxCredit).toBe(c.creditDetail.giftTaxCredit);
    expect(payerFinal(m)).toBe(m.finalTax);
  });
});

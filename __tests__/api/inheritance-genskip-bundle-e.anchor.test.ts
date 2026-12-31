/**
 * 상속세 세대생략 할증(상증법 §27) — 별지 제9호 리뷰 묶음 E (N-03 · N-31 · N-33 · N-34 · N-35)
 *
 * 법령·회신(2026-12-25 KoreanLaw MCP 본문):
 *  - §27 「상속재산 … 중 그 상속인 또는 수유자가 받았거나 받을 재산이 차지하는 비율을 곱하여 계산한 금액의 100분의 30」 — 비율의 합은 1을 넘지 않는다.
 *  - 서일46014-10683(2003.5.28.) 「상속재산은 상속세 과세가액 상당액」 — 비과세·불산입 재산은 분자에도 없다.
 *  - 재산세과-149(2010.3.10.) 「손자가 상속받은 재산이 없는 때에는 상속세에 대하여 할증과세하지 않는 것」.
 *  - 재삼46014-1069(1999.6.4.) 「§27의 세대생략할증 상속세액은 추정상속재산을 포함하여 계산」. 「추정상속재산은 상속인이 법정상속분으로 상속받은 것으로 본다」는
 *    §3 상속인별 납부세액·연대납부의무 계산에 대한 답이다 — §27 분자에 누구 몫으로 넣는지는 직접 답이 없어 「확인 필요」로 알린다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGenerationSkipSurcharge } from "@/lib/tax-engine/inheritance-gift-common";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceResidualWarnings } from "@/lib/calc/inheritance-result-warnings";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

type Result = ReturnType<typeof calcInheritanceTax>;
type Alloc = Record<string, number>;

const KID = { id: "k", relation: "child", name: "딸", birthDate: "1970-05-05" } as Heir;
const KID_GAVE_UP = { ...KID, isHeir: false } as Heir;
const GRAND = { id: "g", relation: "legatee", name: "손녀", birthDate: "1998-07-07", isGenerationSkipBeneficiary: true } as Heir;
const GRAND2 = { ...GRAND, id: "g2", name: "손자", birthDate: "1996-07-07" } as Heir;
const MINOR = { ...GRAND, id: "m", name: "미성년 손자", birthDate: "2012-01-01" } as Heir;

const allocs = (to: Alloc) => Object.entries(to).map(([heirId, amount]) => ({ heirId, amount }));
const item = (id: string, category: string, marketValue: number, to?: Alloc, extra: object = {}) => ({
  id, category, name: id, marketValue, ...(to ? { heirAllocations: allocs(to) } : {}), ...extra,
});
const debt = (amount: number, to?: Alloc) => ({
  id: "d", category: "financial", name: "은행대출", amount, ...(to ? { heirAllocations: allocs(to) } : {}),
});
const forest = (amount: number, who: string) => ({
  ruleId: "inh_forest_burial", claimedAmount: amount, claimedAreaM2: 3000, heirAllocations: allocs({ [who]: amount }),
});
const presumed = (amountWithin1Y: number, to?: Alloc) => ({
  id: "p", category: "deposit", amountWithin1Y, amountWithin2Y: 0, verifiedUseAmount: 0, ...(to ? { heirAllocations: allocs(to) } : {}),
});
const giftTo = (doneeId: string, giftAmount: number, giftTaxPaid: number, giftDate: string) => ({
  giftDate, giftAmount, giftTaxPaid, doneeId, isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant",
});

function body(deathDate: string, heirs: Heir[], estateItems: unknown[], extra: Record<string, unknown> = {}) {
  const gifts = (extra.gifts as unknown[]) ?? [];
  const { gifts: _g, ...rest } = extra;
  void _g;
  return {
    decedentType: "resident", deathDate, heirs, estateItems, preGiftsWithin10Years: gifts,
    deductionInput: { heirs }, creditInput: { isFiledOnTime: true, priorGifts: gifts }, ...rest,
  };
}
async function post(b: unknown) {
  const res = await POST(new NextRequest("http://localhost/api/calc/inheritance", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b),
  }));
  return { status: res.status, json: (await res.json()) as { result: Result } };
}
async function calc(b: unknown): Promise<Result> {
  const { status, json } = await post(b);
  expect(status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.result;
}
/** ⑧·⑫가 막는 입력의 엔진 동작 — 상속인이 아닌 수유자의 추정상속재산 배분(Q-19 차단) */
async function calcBlocked(b: object): Promise<Result> {
  const { status, json } = await post(b);
  expect(status).toBe(400);
  expect(JSON.stringify(json)).toContain("(수유자)에게는 배분할 수 없습니다");
  return calcInheritanceTax({ funeralExpense: 0, funeralIncludesBongan: false, debts: 0, ...b } as never);
}
const fe8 = (b: object) => validateInheritanceTaxInput({ funeralExpense: 0, debts: 0, ...b } as never);
const D = "2025-09-10";

describe("N-03 — 비율의 합은 1을 넘지 않는다", () => {
  const whole = [item("현금", "cash", 800_000_000, { g: 800_000_000 }), item("토지", "real_estate_land", 400_000_000, { g: 400_000_000 })];

  it("손녀가 12억을 모두 받고 채무 5억을 나누지 않음 — ㉔ = ㉓의 30%", async () => {
    const r = await calc(body(D, [KID, GRAND], whole, { debtItems: [debt(500_000_000)] }));
    expect([r.computedTax, r.generationSkipSurcharge, r.finalTax]).toEqual([148_500_000, 44_550_000, 187_258_500]);
    expect(r.generationSkipDetail).toMatchObject({ denominator: 695_000_000, cappedDenominator: 1_200_000_000 });
    // 손녀가 맡은 채무가 없어 어느 해석으로도 비율이 1이다 — 「확인 필요」를 달지 않는다(상한은 산식 카드가 적는다)
    expect(inheritanceResidualWarnings(r).some((x) => x.includes("세대생략 할증"))).toBe(false);
  });

  it("채무가 없어도 장례비 최소 500만원만큼 넘던 것 — 95,400,000", async () => {
    const r = await calc(body(D, [KID, GRAND], whole));
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([318_000_000, 95_400_000]);
  });

  it("미성년 손자 30억 — 40% 상한 415,200,000", async () => {
    const r = await calc(body("2026-03-05", [KID, MINOR], [item("현금", "cash", 3_000_000_000, { m: 3_000_000_000 })]));
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([1_038_000_000, 415_200_000]);
  });

  it("손자녀 2명이 10억씩 · 채무 12억 — 사람마다가 아니라 합계로 막는다(각자 절반)", async () => {
    const b = body(D, [KID, GRAND, GRAND2], [item("현금", "cash", 2_000_000_000, { g: 1_000_000_000, g2: 1_000_000_000 })], { debtItems: [debt(1_200_000_000)] });
    const r = await calc(b);
    expect(r.computedTax).toBeGreaterThan(0);
    const half = Math.floor((r.computedTax * 3 * 1_000_000_000) / (2_000_000_000 * 10));
    expect(r.generationSkipDetail!.rows.map((x) => x.surcharge)).toEqual([half, half]);
    expect(r.generationSkipSurcharge).toBeLessThanOrEqual(Math.floor(r.computedTax * 0.3));
  });

  it("30%와 40%가 섞이면 받은 재산 비율로 나눈 뒤 각자의 율", async () => {
    const r = await calc(body(D, [KID, GRAND, MINOR], [item("현금", "cash", 4_000_000_000, { g: 1_500_000_000, m: 2_500_000_000 })], { debtItems: [debt(2_000_000_000)] }));
    const t = r.computedTax;
    expect(r.generationSkipDetail!.rows.map((x) => [x.rate, x.surcharge])).toEqual([
      [0.3, Math.floor((t * 3 * 15) / 400)], [0.4, Math.floor((t * 4 * 25) / 400)],
    ]);
  });

  it("비율이 1 이하면 종전 값 그대로 — 상한 표시·고지 없음", async () => {
    const r = await calc(body("2026-03-05", [KID, GRAND], [item("현금", "cash", 2_000_000_000, { k: 1_000_000_000, g: 1_000_000_000 })]));
    expect(r.generationSkipDetail!.cappedDenominator).toBeUndefined();
    expect(r.generationSkipSurcharge).toBe(65_864_661);
  });

  it("며느리 증여를 빼면 분모가 0 — 할증하지 않았다고 알린다", async () => {
    const DIL = { id: "dil", relation: "other", name: "며느리", birthDate: "1977-01-01", isHeir: false } as Heir;
    const dilGift = { giftDate: "2023-08-01", giftAmount: 1_000_000_000, giftTaxPaid: 240_000_000, doneeId: "dil", isHeir: false, beneficiaryType: "legatee", doneeRelation: "other_relative" };
    const r = await calc(body("2026-03-05", [KID, GRAND, DIL], [item("현금", "cash", 1_000_000_000, { g: 1_000_000_000 })],
      { debtItems: [debt(995_000_000, { k: 995_000_000 })], gifts: [dilGift] }));
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([240_000_000, 0]);
    expect(r.generationSkipDetail!.cappedDenominator).toBeUndefined();
    expect(inheritanceResidualWarnings(r).filter((x) => x.includes("할증을 계산하지 않았습니다") && x.includes("확인 필요"))).toHaveLength(1);
  });
});

describe("N-03 — 옛 전역 입력(API 전용)도 같은 상한", () => {
  it("세대생략 재산 12억 · 과세가액 6.95억 — 산출세액의 30%", () => {
    const r = calcGenerationSkipSurcharge(148_500_000, true, false, 695_000_000, "inheritance", 1_200_000_000, 695_000_000, 0, undefined, D);
    expect(r.surchargeAmount).toBe(44_550_000);
    const under = calcGenerationSkipSurcharge(148_500_000, true, false, 695_000_000, "inheritance", 100_000_000, 695_000_000, 0, undefined, D);
    // 분모가 0 이하면 0 — 종전에는 음수 할증이 결정세액을 깎았다
    expect(calcGenerationSkipSurcharge(558_000_000, true, false, 1_795_000_000, "inheritance", 1_000_000_000, 1_795_000_000, 2_000_000_000, undefined, "1999-06-10").surchargeAmount).toBe(0);
    expect(under.surchargeAmount).toBe(Math.floor((148_500_000 * 3 * 100_000_000) / (695_000_000 * 10)));
  });
});

describe("Q-5 — 손자녀가 맡은 공과금·장례비·채무를 분자에서 빼고, 빼서 할증이 달라지면 알린다(사용자 결정 2026-12-26)", () => {
  const burden = (r: Result) => inheritanceResidualWarnings(r).filter((x) => x.includes("맡은 공과금·장례비·채무"));
  const items = [item("현금", "cash", 3_000_000_000, { k: 2_000_000_000, g: 1_000_000_000 })];
  it("손녀가 채무 2억을 맡으면 분자는 8억 · 「확인 필요」 1건", async () => {
    const r = await calc(body(D, [KID, GRAND], items, { debtItems: [debt(200_000_000, { g: 200_000_000 })] }));
    expect(r.generationSkipDetail!.rows[0]).toMatchObject({ numerator: 800_000_000, burdenPart: 200_000_000 });
    expect(burden(r)).toEqual([expect.stringMatching(/채무 200,000,000원을.*확인 필요/)]);
  });
  it("장례비만 맡아도 알린다", async () => {
    const funeral = { ...debt(10_000_000, { g: 10_000_000 }), category: "funeral", name: "장례비" };
    expect(burden(await calc(body(D, [KID, GRAND], items, { debtItems: [funeral] })))).toEqual([expect.stringContaining("10,000,000원")]);
  });
  it("상한에 걸려도 채무를 빼면 비율이 1보다 작아지면 알린다(딸 3억 · 손녀 9억 · 손녀 채무 5억)", async () => {
    const r = await calc(body(D, [KID, GRAND], [item("현금", "cash", 1_200_000_000, { k: 300_000_000, g: 900_000_000 })], { debtItems: [debt(500_000_000, { g: 500_000_000 })] }));
    // 뺀 분자 4억은 과세가액보다 작아 상한에 걸리지 않는다
    expect(r.generationSkipDetail!.rows[0].numerator).toBe(400_000_000);
    expect(r.generationSkipDetail!.cappedDenominator).toBeUndefined();
    expect(burden(r)).toHaveLength(1);
  });
  it("손녀가 전부 받고 채무도 모두 맡으면 빼도 비율 1 — 알리지 않는다", async () => {
    const r = await calc(body(D, [KID, GRAND], [item("현금", "cash", 2_000_000_000, { g: 2_000_000_000 })], { debtItems: [debt(500_000_000, { g: 500_000_000 })] }));
    expect(r.generationSkipSurcharge).toBe(Math.floor(r.computedTax * 0.3));
    expect(burden(r)).toHaveLength(0);
  });
  it("미성년 손자 21억 · 채무 3억 — 뺀 18억은 20억 이하라 30% → 알린다", async () => {
    const r = await calc(body(D, [KID, MINOR], [item("현금", "cash", 2_100_000_000, { m: 2_100_000_000 })], { debtItems: [debt(300_000_000, { m: 300_000_000 })] }));
    expect(r.generationSkipDetail!.rows[0].rate).toBe(0.3);
    expect(burden(r)).toHaveLength(1);
  });
  it("딸이 맡으면 고지 없음", async () => {
    const r = await calc(body(D, [KID, GRAND], items, { debtItems: [debt(200_000_000, { k: 200_000_000 })] }));
    expect(inheritanceResidualWarnings(r).some((x) => x.includes("할증"))).toBe(false);
  });
});

describe("N-31 — 분자와 20억원 판정에서 비과세·불산입 재산을 뺀다", () => {
  it("비과세 금양임야 1.5억만 받은 손녀 — ㉔ 0", async () => {
    const r = await calc(body("2025-10-01", [KID, GRAND],
      [item("현금", "cash", 1_500_000_000, { k: 1_500_000_000 }), item("임야", "real_estate_land", 150_000_000, { g: 150_000_000 })],
      { exemptions: [forest(150_000_000, "g")] }));
    expect(r.generationSkipSurcharge).toBe(0);
    expect(r.generationSkipDetail!.rows[0]).toMatchObject({ numerator: 0, exemptPart: 150_000_000 });
  });

  it("비과세만 받은 손녀가 채무를 맡아도 알리지 않는다(할증이 어차피 0)", async () => {
    const r = await calc(body("2025-10-01", [KID, GRAND],
      [item("현금", "cash", 1_500_000_000, { k: 1_500_000_000 }), item("임야", "real_estate_land", 150_000_000, { g: 150_000_000 })],
      { exemptions: [forest(150_000_000, "g")], debtItems: [debt(50_000_000, { g: 50_000_000 })] }));
    expect(r.generationSkipSurcharge).toBe(0);
    expect(inheritanceResidualWarnings(r).some((x) => x.includes("세대생략 할증"))).toBe(false);
  });

  it("불산입 재산을 받은 사람을 고르지 않으면 분자에 남는다 — 고르라고 알린다", async () => {
    const donated = (to?: Alloc) => ({ exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 1_000_000_000, ...(to ? { heirAllocations: allocs(to) } : {}) }] });
    const items = (g: number) => [item("현금", "cash", 3_000_000_000, g ? { k: 3_000_000_000 - g, g } : { k: 3_000_000_000 })];
    const hint = (r: Result) => inheritanceResidualWarnings(r).filter((x) => x.includes("받는 사람을 고르지 않은 비과세·불산입 재산 1,000,000,000원"));
    const blank = await calc(body("2026-03-05", [KID, GRAND], items(1_000_000_000), donated()));
    expect(blank.generationSkipSurcharge).toBe(65_864_661);
    expect(hint(blank)).toHaveLength(1);
    expect(hint(await calc(body("2026-03-05", [KID, GRAND], items(1_000_000_000), donated({ g: 1_000_000_000 }))))).toHaveLength(0);
    expect(hint(await calc(body("2026-03-05", [KID, GRAND], items(0), donated())))).toHaveLength(0);
  });

  it("미성년 손녀 현금 19.9억 + 비과세 1.5억 — 30%, 192,133,626 (임야가 없는 경우와 같다)", async () => {
    const cash = item("현금", "cash", 3_990_000_000, { k: 2_000_000_000, m: 1_990_000_000 });
    const r = await calc(body("2025-10-01", [KID, MINOR], [cash, item("임야", "real_estate_land", 150_000_000, { m: 150_000_000 })], { exemptions: [forest(150_000_000, "m")] }));
    const without = await calc(body("2025-10-01", [KID, MINOR], [cash]));
    expect([r.generationSkipDetail!.rows[0].rate, r.generationSkipSurcharge]).toEqual([0.3, 192_133_626]);
    expect(without.generationSkipSurcharge).toBe(192_133_626);
  });

  it("현금 5억 + 금양임야 1억 — 분자는 5억, 31,503,957", async () => {
    const r = await calc(body("2026-03-05", [KID, GRAND],
      [item("현금", "cash", 1_900_000_000, { k: 1_400_000_000, g: 500_000_000 }), item("임야", "real_estate_land", 100_000_000, { g: 100_000_000 })],
      { exemptions: [forest(100_000_000, "g")] }));
    expect(r.generationSkipSurcharge).toBe(31_503_957);
  });

  it("2022.12.31. 이전 개시 국가지정문화재(구 §12 2호 비과세) 10억만 — ㉔ 0, 결정세액 412,114,200", async () => {
    const r = await calc(body("2022-06-01", [KID, GRAND],
      [item("현금", "cash", 2_000_000_000, { k: 2_000_000_000 }), item("문화재", "other", 1_000_000_000, { g: 1_000_000_000 }, { culturalHeritageType: "designated" })]));
    expect(r.generationSkipSurcharge).toBe(0);
  });

  it("공익법인에 모두 출연한 10억(불산입) — ㉔ 0", async () => {
    const r = await calc(body("2026-03-05", [KID, GRAND],
      [item("현금", "cash", 3_000_000_000, { k: 2_000_000_000, g: 1_000_000_000 })],
      { exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 1_000_000_000, heirAllocations: allocs({ g: 1_000_000_000 }) }] }));
    expect(r.generationSkipSurcharge).toBe(0);
  });
});

describe("N-34 — 상속받은 재산이 없으면 할증하지 않는다(재산세과-149)", () => {
  const items = [item("현금", "cash", 1_500_000_000, { k: 1_500_000_000 })];
  it("유증 0 + 사전증여 2억 — ㉔ 0 · 결정세액 289,060,000 (카드 없이 넣은 경우와 같다)", async () => {
    const r = await calc(body("2025-10-01", [KID, GRAND], items, { gifts: [giftTo("g", 200_000_000, 20_000_000, "2022-08-01")] }));
    expect([r.generationSkipSurcharge, r.finalTax]).toEqual([0, 289_060_000]);
    expect(r.generationSkipDetail!.rows[0]).toMatchObject({ surcharge: 0, noInheritedProperty: true, priorGiftPart: 200_000_000 });
    expect(r.breakdown.find((s) => s.label.includes("세대생략 할증"))?.note).toContain("상속받은 재산이 없어 할증 없음(재산세과-149)");
    // 서면4팀-1447 고지는 증여가 분자에 들어갈 때만
    expect(inheritanceResidualWarnings(r).some((x) => x.includes("1447"))).toBe(false);
  });
  it("유증 0 + 증여 3억(2023-03-01) — 결정세액 502,460,000", async () => {
    const r = await calc(body("2026-03-05", [KID, GRAND], [item("현금", "cash", 2_000_000_000, { k: 2_000_000_000 })], { gifts: [giftTo("g", 300_000_000, 40_000_000, "2023-03-01")] }));
    expect([r.generationSkipSurcharge, r.finalTax]).toEqual([0, 502_460_000]);
  });
  it("유증이 있어도 사전증여는 분자에서 빼고 알린다(서면4팀-1447 회신 2 · 사용자 결정 2026-12-29)", async () => {
    const r = await calc(body("2025-10-01", [KID, GRAND], [item("현금", "cash", 2_000_000_000, { k: 1_500_000_000, g: 500_000_000 })], { gifts: [giftTo("g", 200_000_000, 20_000_000, "2022-08-01")] }));
    expect(r.generationSkipDetail!.rows[0].numerator).toBe(500_000_000);
    expect(r.generationSkipDetail!.rows[0].priorGiftPart).toBe(200_000_000);
    expect(inheritanceResidualWarnings(r).filter((x) => x.includes("서면4팀-1447") && x.includes("확인 필요"))).toHaveLength(1);
  });
});

describe("N-33 — 자녀가 모두 포기해 상속인이 된 손자녀의 추정상속재산(재삼46014-1069)", () => {
  it("예금 10억 + 추정상속재산 — 손녀가 전부 받으므로 ㉔ = ㉓의 30%", async () => {
    const r = await calc(body("2025-10-01", [KID_GAVE_UP, GRAND], [item("예금", "cash", 1_000_000_000)], { presumedItems: [presumed(800_000_000)] }));
    const added = r.presumedInheritanceDetail!.total;
    expect(added).toBeGreaterThan(0);
    // 상속인이 된 손녀가 장례비 500만원을 맡는다(법정상속분) — 분자에서 뺀다(Q-5)
    expect(r.generationSkipDetail!.rows[0]).toMatchObject({ numerator: 995_000_000 + added, presumedPart: added, burdenPart: 5_000_000 });
    expect(r.generationSkipSurcharge).toBe(Math.floor(r.computedTax * 0.3));
    expect(inheritanceResidualWarnings(r).filter((x) => x.includes("재삼46014-1069") && x.includes("확인 필요"))).toHaveLength(1);
  });
  it("상속인이 아닌 수유자에게 배분한 추정상속재산 — 막고, 엔진도 분자에 넣지 않고 알린다", async () => {
    const r = await calcBlocked(body("2026-03-05", [KID, GRAND], [item("현금", "cash", 2_000_000_000, { k: 1_500_000_000, g: 500_000_000 })], { presumedItems: [presumed(600_000_000, { g: 480_000_000 })] }));
    expect(r.generationSkipDetail!.rows[0].numerator).toBe(500_000_000);
    expect(inheritanceResidualWarnings(r).filter((x) => x.includes("재삼46014-1069"))).toHaveLength(1);
  });
  it("추정상속재산만 배분받고 증여가 있는 수유자는 「상속받은 재산 없음」이 아니다", async () => {
    const r = await calcBlocked(body("2026-03-05", [KID, GRAND], [item("현금", "cash", 2_000_000_000, { k: 2_000_000_000 })], {
      presumedItems: [presumed(600_000_000, { g: 480_000_000 })], gifts: [giftTo("g", 200_000_000, 20_000_000, "2022-08-01")],
    }));
    expect(r.generationSkipDetail!.rows[0].noInheritedProperty).toBeUndefined();
    expect(r.generationSkipDetail!.rows[0]).toMatchObject({ numerator: 0, priorGiftPart: 200_000_000, surcharge: 0 });
  });
});

describe("N-35 — 상속인 없이 세대생략 수유자만 있고 추정상속재산을 나누지 않으면 막는다", () => {
  const only = body("2025-11-10", [GRAND], [], { presumedItems: [presumed(800_000_000)] });
  it("⑧ · ⑫ 같은 문구", async () => {
    const msg = fe8(only);
    expect(msg).toContain("추정상속재산");
    expect(msg).toContain("1단계");
    const { status, json } = await post(only);
    expect(status).toBe(400);
    expect(JSON.stringify(json)).toContain(msg!);
  });
  it.each([["0원", 0], ["전액", 640_000_000]])("손녀에게 %s을 배분해도 막는다 — 상속인이 없는 것은 같다", async (_l, amount) => {
    const b = body("2025-11-10", [GRAND], [], { presumedItems: [presumed(800_000_000, { g: amount })] });
    expect(fe8(b)).toContain("상속인이 없습니다");
    expect((await post(b)).status).toBe(400);
  });
  it("부모가 먼저 사망한 경우(대습상속)를 안내하고, 대습 카드가 있으면 맞는 문구를 가리지 않는다", () => {
    expect(fe8(only)).toContain("부모를 넣지 말고 손자녀 카드에서 「대습상속」을 켜세요");
    const SUB = { id: "s", relation: "other", name: "외손자", birthDate: "1999-01-01", substituteGroupId: "x", substituteRole: "descendant" } as Heir;
    expect(fe8({ ...only, heirs: [SUB, GRAND], deductionInput: { heirs: [SUB, GRAND] } })).toContain("대습상속인의 원래 상속순위");
    const OLD = { ...GRAND, isSubstituteInheritance: true } as Heir;
    expect(fe8({ ...only, heirs: [OLD], deductionInput: { heirs: [OLD] } })).toContain("대습상속인으로 바꾸세요");
  });
  it("상속을 포기한 딸을 넣으면 풀리고 손녀에게 할증이 붙는다", async () => {
    const b = body("2025-11-10", [KID_GAVE_UP, GRAND], [], { presumedItems: [presumed(800_000_000)] });
    expect(fe8(b)).toBeNull();
    const r = await calc(b);
    expect(r.computedTax).toBeGreaterThan(0);
    expect(r.generationSkipSurcharge).toBe(Math.floor(r.computedTax * 0.3));
  });
  it("추정 기준(1년 2억)에 못 미쳐 가산액이 0이면 막지 않는다", async () => {
    const b = body("2025-11-10", [GRAND], [item("현금", "cash", 1_200_000_000, { g: 1_200_000_000 })], { presumedItems: [presumed(100_000_000)] });
    expect(fe8(b)).toBeNull();
    expect((await post(b)).status).toBe(200);
  });
});

describe("서면4팀-1447 사례 — 상속 20억(손자A 유증 5억) · 상속인 증여 5억 · 손자A·B 증여 각 5억", () => {
  it("분모 = 과세가액 − 손자B 증여, 분자 = 손자A 유증 5억 (장례비 최소 500만원 반영)", async () => {
    const heirs = [KID, GRAND, { id: "b", name: "손자B", relation: "other", birthDate: "2000-01-01" } as Heir];
    const gifts = [
      { ...giftTo("k", 500_000_000, 0, "2020-01-01"), isHeir: true, beneficiaryType: "heir" },
      giftTo("g", 500_000_000, 0, "2023-01-01"),
      { ...giftTo("b", 500_000_000, 0, "2023-01-01"), beneficiaryType: undefined },
    ];
    const r = await calc(body("2026-07-01", heirs, [item("현금", "cash", 2_000_000_000, { k: 1_500_000_000, g: 500_000_000 })], { gifts }));
    expect(r.generationSkipDetail!.denominator).toBe(2_995_000_000);
    expect(r.generationSkipDetail!.rows[0]).toMatchObject({ numerator: 500_000_000, priorGiftPart: 500_000_000 });
    expect(r.generationSkipSurcharge).toBe(Math.floor((r.computedTax * 3 * 500_000_000) / (2_995_000_000 * 10)));
  });
});

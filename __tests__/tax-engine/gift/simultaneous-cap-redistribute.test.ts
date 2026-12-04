/**
 * 동시증여 §53 공제 — 캡 초과분 재배분 anchor (상증령 §46①2호, 2026-12-01 사용자 결정)
 *
 * 재현 예(한도 50M): 모친 금번 10M + 사전(부친) 20M (V=30M, U=0, D=20M, R=30M)
 *                    조모 금번 10M (V=10M, U=20M(부친분 공제), D=0, R=30M)
 * 손계산: 1차 분모 ΣV=40M — 모친 안분 floor(30M×30/40)=22.5M > 여유(V−D)=10M → 캡(실사용 10M, 초과 12.5M)
 *         모친 확정 → 조모 R'=30M−10M=20M, 분모 10M → 안분 20M > 여유 10M → 캡 → 조모 공제 10M, 과표 0
 * 종전(재배분 없음): 조모 안분 floor(30M×10/40)=7.5M → 과표 2.5M, 산출 250,000 + 세대생략 할증 75,000
 */
import { describe, it, expect } from "vitest";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { calcRelationDeduction } from "@/lib/tax-engine/deductions/gift-deductions";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const cash = (id: string, v: number) => ({ id, category: "cash", name: "현금", marketValue: v }) as const;

const gift = (
  donor: "mother" | "grandparent" | "father",
  amount: number,
  over: Partial<GiftTaxInput> & { U?: number; prior?: number } = {},
): GiftTaxInput => ({
  giftDate: "2026-03-01",
  donorRelation: "lineal_ascendant_adult",
  donor,
  giftItems: [cash(donor, amount)],
  priorGiftsWithin10Years: over.prior
    ? [{ giftDate: "2025-06-01", giftAmount: over.prior, donor: "father", giftTaxPaid: 0, isHeir: false }]
    : [],
  isGenerationSkip: donor === "grandparent",
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: over.U },
  creditInput: { isFiledOnTime: false },
});

describe("캡 초과분 재배분 — 재현 예", () => {
  const mother = gift("mother", 10_000_000, { prior: 20_000_000 });
  const grandmother = gift("grandparent", 10_000_000, { U: 20_000_000 });

  it("모친 공제 30,000,000(캡) · 조모 공제 10,000,000 · 조모 과표 0", () => {
    const [m, g] = calcSimultaneousGifts([mother, grandmother]);
    expect(m.aggregatedGiftValue).toBe(30_000_000);
    expect(m.totalDeduction).toBe(30_000_000);
    expect(m.taxBase).toBe(0);
    expect(g.aggregatedGiftValue).toBe(10_000_000);
    expect(g.totalDeduction).toBe(10_000_000);
    expect(g.taxBase).toBe(0);
    expect(g.computedTax + g.generationSkipSurcharge).toBe(0);
  });

  it("건 순서를 바꿔도 같은 값", () => {
    const [g, m] = calcSimultaneousGifts([grandmother, mother]);
    expect(m.totalDeduction).toBe(30_000_000);
    expect(g.totalDeduction).toBe(10_000_000);
  });

  it("조모 breakdown — 안분 7.5M + 재배분 12.5M + 캡 −10M = 적용액 10M", () => {
    const [, g] = calcSimultaneousGifts([mother, grandmother]);
    const rows = g.breakdown.filter((x) =>
      ["합산 사전증여 때 받은 공제 (순차 공제)", "동시증여 안분", "캡 초과분 재배분", "과세가액 한도 적용"].includes(x.label),
    );
    expect(rows.map((x) => [x.label, x.amount])).toEqual([
      ["동시증여 안분", 7_500_000],
      ["캡 초과분 재배분", 12_500_000],
      ["과세가액 한도 적용", -10_000_000],
    ]);
    expect(rows.reduce((s, x) => s + x.amount, 0)).toBe(g.deductionDetail?.relationDeduction);
  });

  it("모친 breakdown — 재배분 행 없음(캡만 걸린 건)", () => {
    const [m] = calcSimultaneousGifts([mother, grandmother]);
    expect(m.breakdown.some((x) => x.label === "캡 초과분 재배분")).toBe(false);
  });
});

describe("캡 초과분 재배분 — 반복(water-filling) 직접 경로 (한도 50M, R=30M 공통)", () => {
  // 구성원: V=합산 후 과세가액, net=금번 순 과세가액, U=기사용 공제. D=min(V−net, 50M−U), R=50M−U−D
  type M = { V: number; net: number; U: number };
  const A: M = { V: 21_000_000, net: 1_000_000, U: 0 }; //          D=20M · R=30M · 여유 1M
  const B: M = { V: 15_000_000, net: 5_000_000, U: 10_000_000 }; //  D=10M · R=30M · 여유 5M
  const C: M = { V: 64_000_000, net: 64_000_000, U: 20_000_000 }; // D=0   · R=30M · 여유 64M
  const peer = (m: M) => ({
    donorRelation: "lineal_ascendant_adult" as const,
    taxableValue: m.V,
    currentTaxableValue: m.net,
    priorUsedDeduction: m.U,
  });
  const calc = (self: M, others: M[]) =>
    calcRelationDeduction(
      { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: self.U, simultaneousGifts: others.map(peer) },
      self.V, "2024-06-01",
      self.net,
    );

  it("손계산: 1차 ΣV=100M 비율 .3 — A 6.3M>여유 1M 캡 · 2차 ΣV=79M R'=29M — B floor(29M×15/79)=5,506,329>여유 5M 캡 · 3차 C R'=24M ΣV=64M → 24M", () => {
    expect(calc(A, [B, C]).relationDeduction).toBe(21_000_000); // V 캡
    expect(calc(B, [A, C]).relationDeduction).toBe(15_000_000); // V 캡 (D 10M + 여유 5M)
    expect(calc(C, [A, B]).relationDeduction).toBe(24_000_000); // 종전 floor(30M×64/100)=19.2M
  });

  it("구성원 순서를 바꿔도 같은 값", () => {
    expect(calc(C, [B, A]).relationDeduction).toBe(24_000_000);
    expect(calc(B, [C, A]).relationDeduction).toBe(15_000_000);
  });

  it("C breakdown — 안분 19,200,000 + 재배분 4,800,000 = 적용액 24,000,000 (캡 행 없음)", () => {
    const { relationDeduction, breakdown, apportionment } = calc(C, [A, B]);
    expect(breakdown.find((x) => x.label === "동시증여 안분")?.amount).toBe(19_200_000);
    expect(breakdown.find((x) => x.label === "캡 초과분 재배분")?.amount).toBe(4_800_000);
    expect(breakdown.some((x) => x.label === "과세가액 한도 적용")).toBe(false);
    expect(apportionment?.apportionedAmount).toBe(19_200_000);
    expect(apportionment?.redistributedAmount).toBe(4_800_000);
    expect(apportionment?.binding).toBe(true); // 0 + 24M < 64M
    expect(relationDeduction).toBe(24_000_000);
  });

  it("B breakdown — D 10M + 안분 4.5M + 재배분 1,006,329 + 캡 −506,329 = 15,000,000", () => {
    const { relationDeduction, breakdown } = calc(B, [A, C]);
    const sum = breakdown
      .filter((x) =>
        ["합산 사전증여 때 받은 공제 (순차 공제)", "동시증여 안분", "캡 초과분 재배분", "과세가액 한도 적용"].includes(x.label),
      )
      .reduce((s, x) => s + x.amount, 0);
    expect(breakdown.find((x) => x.label === "캡 초과분 재배분")?.amount).toBe(1_006_329);
    expect(breakdown.find((x) => x.label === "과세가액 한도 적용")?.amount).toBe(-506_329);
    expect(sum).toBe(relationDeduction);
  });

  it("캡이 아무도 안 걸리는 풀은 재배분 없음 — 1차 안분 그대로(교재 모친 31,250,000)", () => {
    const mother: M = { V: 65_000_000, net: 50_000_000, U: 10_000_000 };
    const grandmother: M = { V: 35_000_000, net: 25_000_000, U: 15_000_000 };
    const r = calc(mother, [grandmother]);
    expect(r.relationDeduction).toBe(31_250_000);
    expect(r.apportionment?.redistributedAmount).toBeUndefined();
    expect(r.breakdown.some((x) => x.label === "캡 초과분 재배분")).toBe(false);
    expect(calc(grandmother, [mother]).relationDeduction).toBe(18_750_000);
  });
});

describe("캡 초과분 재배분 — R 불일치(U 입력 누락)", () => {
  it("조모 U를 빠뜨리면 경고만 — 각 건 자기 R 기준, 모친 30M·조모 10M(둘 다 캡)", () => {
    // 조모 R=50M: 1차 모친 floor(30M×30/40)=22.5M>여유 10M · 조모 floor(50M×10/40)=12.5M>여유 10M → 동시 캡
    const [m, g] = calcSimultaneousGifts([
      gift("mother", 10_000_000, { prior: 20_000_000 }),
      gift("grandparent", 10_000_000),
    ]);
    expect(m.totalDeduction).toBe(30_000_000);
    expect(g.totalDeduction).toBe(10_000_000);
    for (const r of [m, g]) expect(r.warnings.some((w) => w.includes("10년 내 기사용 증여재산공제 합계"))).toBe(true);
  });

  it("조모 U 과대 입력(R=5M) — 재배분은 음수가 되지 않고 1차 몫 이상(공제 1,250,000, 재배분 행 없음)", () => {
    const [m, g] = calcSimultaneousGifts([
      gift("mother", 10_000_000, { prior: 20_000_000 }),
      gift("grandparent", 10_000_000, { U: 45_000_000 }),
    ]);
    expect(m.totalDeduction).toBe(30_000_000);
    expect(g.totalDeduction).toBe(1_250_000);
    expect(g.breakdown.some((x) => x.label === "캡 초과분 재배분")).toBe(false);
    for (const r of [m, g]) expect(r.warnings.some((w) => w.includes("10년 내 기사용 증여재산공제 합계"))).toBe(true);
  });
});

/**
 * 교재(회계사 18 변형) 문제 09 「초과배당」 — 엔진 출력 ↔ 교재 해답 원단위 anchor.
 *
 * 사례: 비상장 영리 내국법인 ㈜갑 2026.3.2. 이익배당 총 200억.
 *   주주(지분 · 실제배당): A 40% 20억 · B(A의 아들) 10% 30억 · C(B의 딸, 18세) 5% 90억 · D 30% 30억 · E(D의 딸) 5% 20억 · ㈜F(영리법인) 10% 10억.
 *   A와 D는 특수관계가 아니다. 초과배당 소득세 상당액은 45%로 가정한다.
 * 해답: A·B·C 지분 합 55%이므로 A·B·C가 최대주주등. 납세의무자는 특수관계인 B·C(E는 D의 딸이라 제외 · ㈜F는 영리법인).
 *   초과배당금액 = 특수관계인 초과배당액 × (최대주주등 과소배당 60억 ÷ 총 과소배당 100억)
 *     B 10억 × 0.6 = 6억 → 소득세 상당액 2.7억 → 증여재산가액 330,000,000 → 공제 5천만 → 과세표준 280,000,000 → 산출세액 46,000,000
 *     C 80억 × 0.6 = 48억 → 소득세 상당액 21.6억 → 증여재산가액 2,640,000,000 → 미성년 공제 2천만 → 과세표준 2,620,000,000
 *       산출세액 (240,000,000 + 1,620,000,000 × 40%) = 888,000,000 × 140%(미성년 20억 초과 세대생략 할증) = 1,243,200,000
 * 화면 경로: e2e/gift-deemed-excess-dividend-textbook-q09.spec.ts
 */
import { describe, it, expect } from "vitest";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { ExcessDividendInput, ShareholderDividend } from "@/lib/tax-engine/gift-deemed/types";

const EOK = 100_000_000;
type Row = [id: string, role: ShareholderDividend["role"], pct: number, actualEok: number, corp?: boolean];
const ROWS: Row[] = [
  ["A", "major_shareholder", 40, 20],
  ["B", "related_party", 10, 30],
  ["C", "related_party", 5, 90],
  ["D", "other", 30, 30],
  ["E", "other", 5, 20],
  ["F", "other", 10, 10, true],
];

/** 소득세 상당액은 교재 가정(45%) — 분리과세 확정 모드로 실제 세액을 직접 입력한다. */
const input = (target: string, incomeTax: number): ExcessDividendInput => ({
  shareholders: ROWS.map(([id, role, pct, eok, corp]) => ({
    id,
    name: id,
    role,
    ownershipRatio: { numer: pct, denom: 100 },
    actualDividend: eok * EOK,
    ...(corp && { isForProfitCorp: true }),
  })),
  dividendDate: new Date("2026-03-02"),
  incomeTaxMode: "separate",
  separateIncomeTax: incomeTax,
  targetDoneeId: target,
});

const rB = calcExcessDividendGift(input("B", 270_000_000));
const rC = calcExcessDividendGift(input("C", 2_160_000_000));

describe("교재 문제09 초과배당 — 증여재산가액 (시행령 §31의2②)", () => {
  it("B: 초과배당금액 600,000,000 · 소득세 상당액 270,000,000 · 증여재산가액 330,000,000", () => {
    expect(rB.excessDividendDetail!.targetDoneeId).toBe("B");
    expect(rB.excessDividendDetail!.excessDividendAmount).toBe(600_000_000);
    expect(rB.excessDividendDetail!.incomeTaxEquivalent).toBe(270_000_000);
    expect(rB.deemedGiftValue).toBe(330_000_000);
  });

  it("C: 초과배당금액 4,800,000,000 · 소득세 상당액 2,160,000,000 · 증여재산가액 2,640,000,000", () => {
    expect(rC.excessDividendDetail!.targetDoneeId).toBe("C");
    expect(rC.excessDividendDetail!.excessDividendAmount).toBe(4_800_000_000);
    expect(rC.excessDividendDetail!.incomeTaxEquivalent).toBe(2_160_000_000);
    expect(rC.deemedGiftValue).toBe(2_640_000_000);
  });

  it("총과소배당 100억 · 최대주주등(A) 과소 60억 → 비율 60%, 수증자는 B·C 2명(E·㈜F 제외)", () => {
    const d = rB.excessDividendDetail!;
    expect(d.totalShortfall).toBe(10_000_000_000);
    expect(d.donees?.map((x) => x.id).sort()).toEqual(["B", "C"]);
  });
});

describe("교재 문제09 초과배당 — 증여세 산출세액", () => {
  const common = { giftDate: "2026-03-02", creditInput: { isFiledOnTime: false } } as const;

  it("B(성년 아들): 공제 5천만 → 과세표준 280,000,000 · 산출세액 10,000,000 + 180,000,000 × 20% = 46,000,000", () => {
    const g = calcGiftTax({
      ...common,
      donorRelation: "lineal_ascendant_adult",
      donor: "father",
      giftItems: [{ id: "b", category: "other", name: "초과배당", marketValue: rB.deemedGiftValue! }],
      priorGiftsWithin10Years: [],
      isGenerationSkip: false,
      isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_ascendant_adult" },
    });
    expect(g.totalDeduction).toBe(50_000_000);
    expect(g.taxBase).toBe(280_000_000);
    expect(g.computedTax).toBe(46_000_000);
    expect(g.generationSkipSurcharge).toBe(0);
  });

  it("C(18세 손녀): 미성년 공제 2천만 → 과세표준 2,620,000,000 · 산출세액 888,000,000 · 세대생략 할증 40% 355,200,000 → 1,243,200,000", () => {
    const g = calcGiftTax({
      ...common,
      donorRelation: "lineal_ascendant_minor",
      donor: "grandparent",
      giftItems: [{ id: "c", category: "other", name: "초과배당", marketValue: rC.deemedGiftValue! }],
      priorGiftsWithin10Years: [],
      isGenerationSkip: true,
      isMinorDonee: true,
      deductionInput: { donorRelation: "lineal_ascendant_minor" },
    });
    expect(g.totalDeduction).toBe(20_000_000);
    expect(g.taxBase).toBe(2_620_000_000);
    expect(g.computedTax).toBe(888_000_000);
    expect(g.generationSkipSurcharge).toBe(355_200_000);
    expect(g.computedTax + g.generationSkipSurcharge).toBe(1_243_200_000);
  });
});

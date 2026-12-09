/**
 * 상증법 §69 신고세액공제 — breakdown 라벨의 율 표시 anchor (RO2612 별건 3, 2026-12-10).
 *
 * 결함: `calcFilingCredit` 라벨이 `appliedRate * 100`을 그대로 찍어 2017년분(율 0.07)이
 *   「신고세액공제 (7.000000000000001%)」로 나왔다(0.07 × 100 = 7.000000000000001 — 부동소수).
 *   이 라벨은 상속·증여 결과 PDF 「계산 단계」 표와 증여세 합산배제 카드 내역 행에 그대로 그려진다.
 * 수정: 라벨에 `ratePercent(appliedRate)`(tax-utils — toFixed(2) 후 숫자) 사용. 공제액 산식은 그대로라 세액 불변.
 * 율 표(10%·7%·5%·3%) 자체는 이번 범위 밖 — 엔진 표(filing-credit.ts) 그대로.
 */
import { describe, it, expect } from "vitest";
import { calcFilingCredit } from "@/lib/tax-engine/credits/filing-credit";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const TAIL = /\d\.\d{6,}%/;

describe("calcFilingCredit 라벨 — 연도별 율이 정수 퍼센트로", () => {
  // [기준일, 라벨, 공제액(절사), 공제액(반올림)] — 공제액은 수정 전과 같다(라벨만 바뀐다)
  const cases: [string, string, number, number][] = [
    ["2016-06-01", "신고세액공제 (10%)", 12_345_678, 12_345_679],
    ["2017-06-01", "신고세액공제 (7%)", 8_641_975, 8_641_975],
    ["2018-06-01", "신고세액공제 (5%)", 6_172_839, 6_172_839],
    ["2025-06-01", "신고세액공제 (3%)", 3_703_703, 3_703_704],
  ];
  for (const [date, label, floorAmt, roundAmt] of cases) {
    it(`${date} → 「${label}」 · 공제 ${floorAmt.toLocaleString()} (반올림 경로 ${roundAmt.toLocaleString()})`, () => {
      for (const roundHalfUp of [false, true]) {
        const r = calcFilingCredit({ isFiledOnTime: true, taxBeforeFilingCredit: 123_456_789, referenceDate: date, roundHalfUp });
        expect(r.breakdown[1].label).toBe(label);
        expect(r.breakdown[1].label).toMatch(/^신고세액공제 \(\d+%\)$/);
        expect(r.creditAmount).toBe(roundHalfUp ? roundAmt : floorAmt);
      }
    });
  }
});

// 김남산 교재 입력(filing-credit-69-total-round.anchor.test.ts)에서 개시일만 2017-12-14로 옮긴 시료 — 율 7%.
//   사전증여 2017-06-26은 개시일 전이라 그대로 둔다. 금액은 수정 전 실측값(세액 불변 확인용).
const HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1951-01-01" },
  { id: "c1", relation: "child", name: "아들", birthDate: "1976-01-01" },
  { id: "c2", relation: "child", name: "딸", birthDate: "1979-01-01" },
] as Heir[];
const GIFTS = [
  { giftDate: "2017-06-26", isHeir: true, doneeId: "c1", doneeRelation: "lineal_descendant", giftAmount: 50_000_000, giftTaxPaid: 0 },
] as PriorGift[];
const DEATH = "2017-12-14";
// 수정 전 실측(d118759ef): 산출세액 291,360,000 × 7% = 20,395,200 · 결정세액 270,964,800 — 수정 후에도 같아야 한다.
const PRE_FILING = 20_395_200;
const PRE_FINAL = 270_964_800;
const INPUT_2017 = {
  decedentType: "resident",
  deathDate: DEATH,
  estateItems: [
    { id: "a", category: "real_estate_land", name: "토지A", marketValue: 500_000_000 },
    { id: "b", category: "real_estate_commercial", name: "상가A", marketValue: 200_000_000 },
    { id: "c", category: "real_estate_land", name: "토지B", marketValue: 1_380_000_000 },
  ],
  presumedItems: [{ id: "p", category: "real_estate", amountWithin1Y: 300_000_000, amountWithin2Y: 0, verifiedUseAmount: 220_000_000 }],
  funeralExpense: 25_000_000,
  funeralBonganExpense: 8_000_000,
  funeralIncludesBongan: false,
  debts: 6_600_000,
  preGiftsWithin10Years: GIFTS,
  heirs: HEIRS,
  deductionInput: { heirs: HEIRS, deathDate: DEATH, spouseActualAmount: 500_000_000 },
  creditInput: { priorGifts: GIFTS, isFiledOnTime: true },
} as unknown as InheritanceTaxInput;

describe("상속세 2017-12-14 개시 — result.breakdown 「신고세액공제 (7%)」", () => {
  const r = calcInheritanceTax(INPUT_2017);

  it("율 7% echo · 「신고세액공제 (7%)」 행 금액 = creditDetail.filingCredit", () => {
    expect(r.creditDetail.filingCreditRate).toBe(0.07);
    const row = r.breakdown.find((s) => s.label === "신고세액공제 (7%)");
    expect(row).toBeDefined();
    expect(row!.amount).toBe(r.creditDetail.filingCredit);
  });

  it("세액 불변 — 신고세액공제 20,395,200 · 결정세액 270,964,800(수정 전 실측)", () => {
    expect(r.creditDetail.filingCredit).toBe(PRE_FILING);
    expect(r.finalTax).toBe(PRE_FINAL);
  });

  it("어떤 breakdown 라벨에도 부동소수 꼬리(7.000000000000001%)가 없다", () => {
    expect(r.breakdown.filter((s) => TAIL.test(s.label)).map((s) => s.label)).toEqual([]);
  });
});

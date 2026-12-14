/**
 * 2026-12-14 사전증여 리뷰 4번 검증 중 찾은 별건 ①·④ — 특례 공제 묶음의 과세표준 명시 행 · §53의2 캡 순서.
 *
 *   ① 조특법 특례 공제 묶음(`specialDeductionByIndex`)도 과세표준 명시 행(직접 입력 모드)이 공제를 쓴다 — Min(남은 한도, 가액 − 과세표준).
 *      조특법 §30의5① 후단 「각각의 증여세 과세가액을 합산하여 적용」 — 같은 수증자의 창업자금 5억 공제는 회차를 합쳐 한 번이다.
 *   ④ §53의2③ 수증자별 합산 1억 캡을 증여일 순으로 채운다 — 같은 사실을 다른 입력 순서로 넣어도 회차별 값이 같다.
 *      상증법 §53의2③ 「제1항 및 제2항에 따라 증여세 과세가액에서 공제받았거나 받을 금액을 합한 금액이 1억원을 초과하는 경우
 *      그 초과하는 부분은 공제하지 아니한다」 — 먼저 받은 회차부터 한도를 쓴다.
 */
import { describe, it, expect } from "vitest";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { computePriorGiftDeductionForLimit } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { marriageBirthDeductionsByDate } from "@/lib/calc/prior-gift-marriage-birth-cap";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const CHILD: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1980-01-01" };
const CHILD2: Heir = { id: "c2", name: "자녀2", relation: "child", birthDate: "1982-01-01" };

const row = (giftDate: string, giftAmount: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid: 0,
  isHeir: true,
  doneeId: "c1",
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  ...over,
});

function inherit(heirs: Heir[], gifts: PriorGift[], cash: number, deathDate = "2026-06-01") {
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: cash }],
    heirs,
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    deductionInput: {
      heirs,
      deathDate,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: 0,
      farmingAssetValue: 0,
      familyBusinessValue: 0,
      legateeAmountNonHeir: 0,
    },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
}

describe("① 특례 공제 — 과세표준 명시 행도 5억 한도를 쓴다", () => {
  const startup = (date: string, amount: number, over: Partial<PriorGift> = {}) =>
    row(date, amount, { specialTreatmentType: "startup", ...over });

  it("앞 회차 4억(명시 과세표준 0 — 공제 4억 사용) → 뒤 회차 3억은 남은 1억만 공제(과세표준 2억) · 명시 행 값은 그대로", () => {
    const explicit = [startup("2020-01-01", 4 * E, { giftTaxBase: 0 }), startup("2021-01-01", 3 * E)];
    const auto = [startup("2020-01-01", 4 * E), startup("2021-01-01", 3 * E)];
    expect(derivePriorGiftTaxBase(explicit, [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, 2 * E]);
    expect(derivePriorGiftTaxBase(auto, [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, 2 * E]);
  });

  it("명시 행 공제가 규칙값보다 작으면 그만큼만 쓴다 — 4억 중 과세표준 3억(공제 1억) → 뒤 3억은 전액 공제(남은 4억)", () => {
    const gifts = [startup("2020-01-01", 4 * E, { giftTaxBase: 3 * E }), startup("2021-01-01", 3 * E)];
    expect(derivePriorGiftTaxBase(gifts, [CHILD]).map((g) => g.giftTaxBase)).toEqual([3 * E, 0]);
  });

  it("다른 수증자·다른 특례 종류의 명시 행은 한도를 쓰지 않는다", () => {
    const otherDonee = [startup("2020-01-01", 4 * E, { giftTaxBase: 0, doneeId: "c2" }), startup("2021-01-01", 3 * E)];
    expect(derivePriorGiftTaxBase(otherDonee, [CHILD, CHILD2])[1].giftTaxBase).toBe(0);
    const otherType = [
      row("2020-01-01", 4 * E, { specialTreatmentType: "family_business", giftTaxBase: 0 }),
      startup("2021-01-01", 3 * E),
    ];
    expect(derivePriorGiftTaxBase(otherType, [CHILD])[1].giftTaxBase).toBe(0);
  });

  it("상속인별 배부 — 앞 회차 이력값을 직접 입력한 경로와 두 회차 모두 자동인 경로가 같다(상속인 2명)", () => {
    const explicit = [startup("2020-01-01", 4 * E, { giftTaxBase: 0 }), startup("2021-01-01", 3 * E, { giftTaxPaid: 20_000_000 })];
    const auto = [startup("2020-01-01", 4 * E), startup("2021-01-01", 3 * E, { giftTaxPaid: 20_000_000 })];
    const a = inherit([CHILD, CHILD2], explicit, 30 * E);
    const b = inherit([CHILD, CHILD2], auto, 30 * E);
    expect(a.finalTax).toBe(b.finalTax);
    const shares = (r: ReturnType<typeof inherit>) =>
      Object.entries(r.heirAllocationResult?.perHeir ?? {}).map(([id, h]) => [id, h.taxBaseShare, h.finalTax]);
    expect(shares(a)).toHaveLength(2);
    expect(shares(a)).toEqual(shares(b));
    // 자녀1 몫 과세표준 = 특례 과세표준 2억이 직접 배부된 값 — 수정 전에는 0이 빠져 두 자녀 몫이 같았다
    expect(shares(a)[0][1]).not.toBe(shares(a)[1][1]);
  });
});

describe("① 같은 날 명시 특례 행 — 입력 순서와 무관하게 명시 행이 받은 공제를 먼저 뺀다", () => {
  it("특례: 같은 날 자동 4억이 먼저 입력돼도 명시 3억(공제 3억)을 먼저 빼 자동 행 과세표준 2억", () => {
    const X = row("2020-01-01", 3 * E, { specialTreatmentType: "startup", giftTaxBase: 0 });
    const Y = row("2020-01-01", 4 * E, { specialTreatmentType: "startup" });
    expect(derivePriorGiftTaxBase([Y, X], [CHILD]).map((g) => g.giftTaxBase)).toEqual([2 * E, 0]);
    expect(derivePriorGiftTaxBase([X, Y], [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, 2 * E]);
  });
});

describe("④ §53의2 합산 1억 캡 — 증여일 순", () => {
  const A = row("2024-03-01", 1.5 * E, { marriageBirthDeduction: 80_000_000, giftTaxPaid: 2_000_000 });
  const B = row("2025-03-01", 1.5 * E, { marriageBirthDeduction: 80_000_000, giftTaxPaid: 15_000_000 });

  it("헬퍼: 입력 순서와 무관하게 먼저 증여받은 회차가 8천만, 뒤 회차가 남은 2천만", () => {
    const applies = () => true;
    expect(marriageBirthDeductionsByDate([A, B], applies)).toEqual([80_000_000, 20_000_000]);
    expect(marriageBirthDeductionsByDate([B, A], applies)).toEqual([20_000_000, 80_000_000]);
  });

  it("엔진 행 과세표준: 2024분 2천만(1.5억 − 5천만 − 8천만) · 2025분 1.3억 — 순서를 바꿔 넣어도 같다", () => {
    expect(derivePriorGiftTaxBase([A, B], [CHILD]).map((g) => g.giftTaxBase)).toEqual([20_000_000, 130_000_000]);
    expect(derivePriorGiftTaxBase([B, A], [CHILD]).map((g) => g.giftTaxBase)).toEqual([130_000_000, 20_000_000]);
  });

  it("화면 자동 기납부: 2024분 2,000,000 · 2025분 18,000,000 — 순서를 바꿔 넣어도 같다(수정 전 역순 2024분 8,000,000)", () => {
    expect([0, 1].map((i) => autoComputePriorGiftTaxInList([A, B], i))).toEqual([2_000_000, 18_000_000]);
    expect([0, 1].map((i) => autoComputePriorGiftTaxInList([B, A], i))).toEqual([18_000_000, 2_000_000]);
  });

  it("§24 3호 공제 합계(단독 호출)도 순서와 무관 — §53 5천만 + §53의2 1억", () => {
    const strip = (g: PriorGift) => ({ ...g, giftTaxBase: undefined });
    expect(computePriorGiftDeductionForLimit([A, B].map(strip), "2026-06-01")).toBe(150_000_000);
    expect(computePriorGiftDeductionForLimit([B, A].map(strip), "2026-06-01")).toBe(150_000_000);
  });

  it("앞 회차 증여일이 2024.1.1. 전이면 한도를 쓰지 않는다 — 뒤 회차가 8천만 전부", () => {
    const pre = row("2023-06-01", 1.5 * E, { marriageBirthDeduction: 80_000_000 });
    expect(marriageBirthDeductionsByDate([B, pre], () => true)).toEqual([80_000_000, 0]);
  });
});

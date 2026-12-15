/**
 * 과세표준이 명시된 사전증여 행(이력에서 불러온 행·직접 입력 모드)도 같은 수증자의 §53 순차 공제를 소비한다
 * (2026-12-14 사전증여 리뷰 확정 4번).
 *
 * 상증법 §53 후단: 「수증자를 기준으로 그 증여를 받기 전 10년 이내에 공제받은 금액과 해당 증여가액에서 공제받을 금액을
 * 합친 금액이 … 초과하는 부분은 공제하지 아니한다」(KoreanLaw 본문 확인). 앞 회차가 공제를 다 썼으면 뒤 회차는 0이다.
 * 결함: 명시 행이 순차 공제 묶음에서 빠져 뒤 회차가 같은 공제를 한 번 더 받았다.
 *   ① 엔진 행 과세표준 `derivePriorGiftTaxBase` — STEP 0.5에서 모든 관계 있는 행의 과세표준을 채우므로 엔진 안의
 *      §28② 한도 분자·상속인별 배부·§24 3호·§19 배우자 과세표준이 이 값을 읽는다(②③의 엔진 경로).
 *   ② §24 3호 `computePriorGiftDeductionForLimit` — export 함수 단독 호출(도출 전 행)에서도 같은 규칙
 *   ③ §19 배우자 법정상속분에서 빼는 배우자 사전증여 과세표준 — 엔진 경로(①이 채운 값)
 * 기준: 같은 사실을 「앞 회차 이력 행 + 뒤 회차 직접 입력」과 「두 회차 모두 직접 입력」으로 넣은 결과가 같아야 한다.
 */
import { describe, it, expect } from "vitest";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { computePriorGiftDeductionForLimit } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const CHILD: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1980-01-01" };
const SPOUSE: Heir = { id: "sp", name: "배우자", relation: "spouse", birthDate: "1955-01-01" };

const childRow = (giftDate: string, giftAmount: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid: 0,
  isHeir: true,
  doneeId: "c1",
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  ...over,
});

// 2016-03-01 5천만(이력: 그 회차 과세표준 0 — 공제 5천만 사용) · 2019-03-01 1억(기납부 10,000,000)
const HIST = [childRow("2016-03-01", 50_000_000, { giftTaxBase: 0, sourceCalculationId: "h1" }), childRow("2019-03-01", E, { giftTaxPaid: 10_000_000 })];
const MANUAL = [childRow("2016-03-01", 50_000_000), childRow("2019-03-01", E, { giftTaxPaid: 10_000_000 })];

function inherit(heirs: Heir[], gifts: PriorGift[], cash: number, deathDate = "2024-06-01", spouseActualAmount?: number) {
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
      spouseActualAmount,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: 0,
      farmingAssetValue: 0,
      familyBusinessValue: 0,
      legateeAmountNonHeir: 0,
    },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
}

describe("① 엔진 행 과세표준 — 명시 행이 공제를 소비한다", () => {
  it("뒤 회차 과세표준 = 1억 (앞 회차가 5천만 공제를 다 씀) · 명시 행 값은 그대로", () => {
    expect(derivePriorGiftTaxBase(HIST, [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, E]);
    expect(derivePriorGiftTaxBase(MANUAL, [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, E]);
  });

  it("묶음 대표 관계는 도출할 건에서 — 앞 이력 행이 미성년(2천만)이어도 뒤 성년 회차 한도는 5천만(3천만 남음 → 7천만)", () => {
    const noBirth: Heir = { id: "c1", name: "자녀", relation: "child" };
    const gifts = [
      childRow("2015-03-01", 20_000_000, { giftTaxBase: 0, sourceCalculationId: "h1", doneeWasMinorAtGift: true }),
      childRow("2019-03-01", E),
    ];
    expect(derivePriorGiftTaxBase(gifts, [noBirth]).map((g) => g.giftTaxBase)).toEqual([0, 70_000_000]);
  });

  it("결정세액·증여세액공제가 두 입력 경로에서 같다 (리뷰 재현: 공제 8,550,725 → 10,000,000 · 결정 47,530,000)", () => {
    const h = inherit([CHILD], HIST, 7 * E);
    const m = inherit([CHILD], MANUAL, 7 * E);
    expect(h.heirAllocationResult!.perHeir.c1.priorGiftCredit).toBe(10_000_000);
    expect(h.finalTax).toBe(m.finalTax);
    expect(h.finalTax).toBe(47_530_000);
  });
});

describe("①' 명시 행은 규칙값이 아니라 실제로 받은 공제(가액 − 과세표준)만큼 소비 — 2026-12-14 검증 워크플로 반례", () => {
  const noBirth: Heir = { id: "c1", name: "자녀", relation: "child" };
  const bases = (gifts: PriorGift[], heirs: Heir[] = [CHILD]) => derivePriorGiftTaxBase(gifts, heirs).map((g) => g.giftTaxBase);

  it("당시 공제 0(과세표준 = 가액)인 이력 행은 한도를 쓰지 않는다 → 뒤 회차 공제 5천만 (규칙값 소비면 2천만 — 회귀)", () => {
    expect(bases([childRow("2019-03-01", 30_000_000, { giftTaxBase: 30_000_000 }), childRow("2022-03-01", E)])).toEqual([
      30_000_000,
      50_000_000,
    ]);
  });

  it("부분 공제(5천만 중 2천만) 이력 행 → 뒤 회차 공제 3천만 · 과세표준 7천만", () => {
    expect(bases([childRow("2016-03-01", 50_000_000, { giftTaxBase: 30_000_000 }), childRow("2019-03-01", E)])).toEqual([
      30_000_000,
      70_000_000,
    ]);
  });

  it("미성년 때 3천만 받고 2천만 공제받은 이력 행 → 뒤 성년 회차 공제 3천만 · 과세표준 7천만", () => {
    const gifts = [
      childRow("2015-03-01", 30_000_000, { giftTaxBase: 10_000_000, doneeWasMinorAtGift: true }),
      childRow("2019-03-01", E),
    ];
    expect(bases(gifts, [noBirth])).toEqual([10_000_000, 70_000_000]);
  });

  // 2차 검증 반례 — 「가액 − 과세표준」에는 §53 외 공제가 섞일 수 있어 그대로 쓰지 않고 규칙값과 작은 쪽(§53 후단 「§53의2 공제분 제외」)
  it("§53의2가 섞인 이력 행(§53 0 · 혼인 1억 → 과세표준 5천만)은 §53 한도를 쓰지 않는다 → 뒤 회차 과세표준 0", () => {
    expect(
      bases([
        childRow("2014-03-01", 50_000_000),
        childRow("2024-02-01", 150_000_000, { giftTaxBase: 50_000_000 }),
        childRow("2024-06-01", 50_000_000),
      ]),
    ).toEqual([0, 50_000_000, 0]);
  });

  it("감정평가 수수료(§55①)가 섞인 이력 행(§53 0 · 수수료 300만)은 §53 한도를 쓰지 않는다 → 뒤 회차 과세표준 0", () => {
    expect(
      bases([
        childRow("2014-03-01", 50_000_000),
        childRow("2020-02-01", 60_000_000, { giftTaxBase: 57_000_000 }),
        childRow("2024-06-01", 50_000_000),
      ]),
    ).toEqual([0, 57_000_000, 0]);
  });

  // 3차 검증 반례 — 풀린 공제 보정(합산기간 안만 다시 계산)에서 명시 행에 섞인 §53의2(1억)가 §53으로 되살아나면 안 된다.
  it.each([
    ["3천만", 30_000_000],
    ["2천만", 20_000_000],
  ])("풀린 공제 보정: §53의2가 섞인 이력 행 뒤 %s 회차는 §53 전액 공제 → 과세표준 0", (_, amount) => {
    expect(
      bases([
        childRow("2014-03-01", 50_000_000),
        childRow("2024-02-01", 150_000_000, { giftTaxBase: 50_000_000 }),
        childRow("2024-06-01", amount),
      ]),
    ).toEqual([0, 50_000_000, 0]);
  });

  // 별건 ③(2026-12-15): 그 행에 §53의2 1억을 적으면 기록된 §53 = 0이 입력된 2014분(2024-06 합산에서는 기간 밖)으로 설명된다 →
  //   자동 행과 같이 §53 5천만이 풀리고 재산세과-289 안분(앞 회차 과세표준 = 1.5억 − 5천만×1.5/1.8). 풀리는 몫은 §53 5천만뿐.
  //   위 케이스(§53의2 칸 공란)는 기록된 공제 1억이 입력과 맞지 않아(남은 한도 0) 종전대로 둔다.
  it.each([
    ["3천만", 30_000_000, 21_666_666],
    ["2천만", 20_000_000, 14_117_647],
  ])("별건 ③: 같은 이력 행에 §53의2 1억을 적으면 뒤 %s 회차 = 자동 행으로 넣은 값(재산세과-289 안분)", (_, amount, expected) => {
    const explicit = bases([
      childRow("2014-03-01", 50_000_000),
      childRow("2024-02-01", 150_000_000, { giftTaxBase: 50_000_000, marriageBirthDeduction: 100_000_000 }),
      childRow("2024-06-01", amount),
    ]);
    const auto = bases([
      childRow("2014-03-01", 50_000_000),
      childRow("2024-02-01", 150_000_000, { marriageBirthDeduction: 100_000_000 }),
      childRow("2024-06-01", amount),
    ]);
    expect(explicit).toEqual([0, 50_000_000, expected]);
    expect(auto).toEqual(explicit);
  });

  it("미성년 이력 행(§53 2천만 + 감정평가 수수료 300만)은 자기 관계(미성년)의 규칙값 2천만까지만 소비 → 뒤 성년 회차 7천만", () => {
    const gifts = [
      childRow("2015-03-01", 30_000_000, { giftTaxBase: 7_000_000, doneeWasMinorAtGift: true }),
      childRow("2019-03-01", E),
    ];
    expect(bases(gifts, [noBirth])).toEqual([7_000_000, 70_000_000]);
  });

  it("같은 날 명시 행(공제 0)과 자동 행 — 입력 순서와 관계없이 자동 행 공제 5천만", () => {
    const explicit = childRow("2020-03-01", 30_000_000, { giftTaxBase: 30_000_000 });
    const auto = childRow("2020-03-01", E);
    expect(bases([explicit, auto])).toEqual([30_000_000, 50_000_000]);
    expect(bases([auto, explicit])).toEqual([50_000_000, 30_000_000]);
  });
});

describe("② §24 3호 증여재산공제 합계", () => {
  it("단독 호출 — 공제 0 이력 행 + 뒤 회차 = 0 + 5천만", () => {
    expect(
      computePriorGiftDeductionForLimit([childRow("2019-03-01", 30_000_000, { giftTaxBase: 30_000_000 }), childRow("2022-03-01", E)], "2024-06-01"),
    ).toBe(50_000_000);
  });

  it("이력 행 5천만 + 뒤 회차 0 = 5천만 (종전 1억 — 공제 이중 계산)", () => {
    expect(computePriorGiftDeductionForLimit(HIST, "2024-06-01")).toBe(50_000_000);
    expect(computePriorGiftDeductionForLimit(MANUAL, "2024-06-01")).toBe(50_000_000);
  });

  it("상속재산 4억 — 상속세 과세표준이 두 경로에서 같다(1억)", () => {
    expect(inherit([CHILD], HIST, 4 * E).taxBase).toBe(inherit([CHILD], MANUAL, 4 * E).taxBase);
    expect(inherit([CHILD], HIST, 4 * E).taxBase).toBe(E);
  });
});

describe("③ §19 배우자 사전증여 과세표준", () => {
  // 2016-03-01 배우자 7억(이력: 공제 6억 → 과세표준 1억) · 2019-03-01 배우자 3억 → 공제 0 → 3억. 합 4억
  const sp = (giftDate: string, giftAmount: number, over: Partial<PriorGift> = {}): PriorGift => ({
    giftDate,
    giftAmount,
    giftTaxPaid: 0,
    isHeir: true,
    doneeId: "sp",
    beneficiaryType: "heir",
    doneeRelation: "spouse",
    ...over,
  });
  const spHist = [sp("2016-03-01", 7 * E, { giftTaxBase: E, sourceCalculationId: "h1" }), sp("2019-03-01", 3 * E)];
  const spManual = [sp("2016-03-01", 7 * E), sp("2019-03-01", 3 * E)];

  it("법정상속분에서 빼는 배우자 증여세 과세표준 = 4억 · 두 경로가 같다", () => {
    const h = inherit([SPOUSE, CHILD], spHist, 60 * E, "2024-06-01", 30 * E);
    const m = inherit([SPOUSE, CHILD], spManual, 60 * E, "2024-06-01", 30 * E);
    const ht = h.deductionDetail.spouseDeductionDetail?.legalShareTable;
    const mt = m.deductionDetail.spouseDeductionDetail?.legalShareTable;
    expect(mt?.spouseGiftTaxBaseDeducted).toBe(4 * E);
    expect(ht?.spouseGiftTaxBaseDeducted).toBe(4 * E);
    expect(h.deductionDetail.spouseDeduction).toBe(m.deductionDetail.spouseDeduction);
  });
});

/**
 * 과세표준 명시 행(이력 행·직접 입력)과 「풀린 공제」 — 2026-12-14 사전증여 리뷰 별건 ③ (2026-12-15).
 *
 * 명시 행의 §53 소비 = Min(규칙값, 가액 − 과세표준)(확정 4번)이라, 합산기간 밖으로 빠진 더 앞 증여 때문에 공제를 못 받은 명시
 * 행은 그 뒤 합산에서도 공제가 풀리지 않았다(재산세과-289 [갑]: 2001분을 명시하면 2009분 과세표준 0 — 자동 행이면 1천만).
 * 수정: 합산 창 안 명시 행의 상한 = 당시 받은 공제 + **입력된** 창 밖 앞 증여가 쓰던 몫(gain). 입력에 없는 증여가 쓴 몫은 풀지 않는다.
 * 같은 사실을 자동 행으로 넣은 결과와 명시 행(그 회차 실제 과세표준)으로 넣은 결과가 같아야 한다.
 *
 * 화면 자동 기납부(`autoComputePriorGiftTaxInList`)도 명시 행을 규칙값이 아니라 같은 상한으로 소비한다(③ 본문).
 */
import { describe, it, expect } from "vitest";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1960-01-01" };

const row = (giftDate: string, giftAmount: number, giftTaxPaid: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid,
  isHeir: true,
  doneeId: "c1",
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  ...over,
});
const bases = (gifts: PriorGift[]) => derivePriorGiftTaxBase(gifts, [CHILD]).map((g) => g.giftTaxBase);

// 재산세과-289 [갑] — 1997 4천만(공제 3천만) · 2001 4천만(공제 0 — 1997이 다 씀) · 2009 2천만 → 2009분 과세표준 1천만·세액 1,000,000
const AUTO = [row("1997-06-01", 40_000_000, 1_000_000), row("2001-06-01", 40_000_000, 4_000_000), row("2009-06-01", 20_000_000, 1_000_000)];
const EXPLICIT_2001 = [AUTO[0], { ...AUTO[1], giftTaxBase: 40_000_000 }, AUTO[2]];
const EXPLICIT_BOTH = [{ ...AUTO[0], giftTaxBase: 10_000_000 }, { ...AUTO[1], giftTaxBase: 40_000_000 }, AUTO[2]];

describe("엔진 — 명시 행도 입력된 창 밖 증여가 풀어 준 공제를 받는다", () => {
  it("모두 자동 행: 1천만 · 4천만 · 1천만 (기존 anchor와 같다)", () => {
    expect(bases(AUTO)).toEqual([10_000_000, 40_000_000, 10_000_000]);
  });
  it("2001분 명시(과세표준 4천만): 2009분 1천만", () => {
    expect(bases(EXPLICIT_2001)[2]).toBe(10_000_000);
  });
  it("1997·2001분 명시: 2009분 1천만", () => {
    expect(bases(EXPLICIT_BOTH)[2]).toBe(10_000_000);
  });
});

describe("화면 자동 기납부 — 명시 행과 자동 행이 같은 값", () => {
  it("모두 자동 행: 2009분 1,000,000", () => {
    expect(autoComputePriorGiftTaxInList(AUTO, 2)).toBe(1_000_000);
  });
  it("2001분 명시: 2009분 1,000,000", () => {
    expect(autoComputePriorGiftTaxInList(EXPLICIT_2001, 2)).toBe(1_000_000);
  });
  it("1997·2001분 명시: 2009분 1,000,000", () => {
    expect(autoComputePriorGiftTaxInList(EXPLICIT_BOTH, 2)).toBe(1_000_000);
  });
});

describe("입력으로 설명되지 않는 명시 행은 종전대로 — 2026-12-15 검증 반례", () => {
  it("D1: 입력보다 공제를 더 받았다고 적힌 명시 행(앞 자동 행이 숨은 증여 몫까지 씀)은 안분하지 않는다 → 뒤 회차 0", () => {
    const g = [
      row("2001-08-07", 200_000_000, 0),
      row("2010-05-04", 600_000_000, 0, { giftTaxBase: 590_000_000 }),
      row("2018-11-07", 2_000_000, 0),
    ];
    expect(bases(g)[2]).toBe(0);
  });

  it("D2: 숨은 증여가 한도를 쓴 명시 행(기록 §53 < 남은 한도)에는 풀린 몫을 주지 않는다 → 뒤 회차 2백만(이중으로 풀지 않음)", () => {
    const SPOUSE: Heir = { id: "sp", name: "배우자", relation: "spouse", birthDate: "1950-01-01" };
    const sp = (giftDate: string, giftAmount: number, over: Partial<PriorGift> = {}): PriorGift =>
      row(giftDate, giftAmount, 0, { doneeId: "sp", doneeRelation: "spouse", ...over });
    const g = [
      sp("1995-12-14", 2_000_000),
      sp("2000-09-11", 496_000_000, { giftTaxBase: 2_000_000 }),
      sp("2001-11-28", 2_000_000),
      sp("2006-07-18", 2_000_000),
    ];
    expect(derivePriorGiftTaxBase(g, [SPOUSE]).map((x) => x.giftTaxBase)[3]).toBe(2_000_000);
  });

  it("D3: 같은 날 증여가 있는 명시 행은 입력 순서와 관계없이 같은 값(종전대로 0)", () => {
    const A = row("2008-06-01", 30_000_000, 0);
    const H = row("2016-03-01", 60_000_000, 0, { giftTaxBase: 40_000_000 });
    const M = row("2016-03-01", 30_000_000, 0);
    const K = row("2025-06-01", 10_000_000, 0);
    expect(bases([A, H, M, K])[3]).toBe(0);
    expect(bases([A, M, H, K])[3]).toBe(0);
  });

  it("D3-2: 같은 날 명시 행 둘(공제 0 기록 · 2천만 기록) — 둘 다 설명돼도 상한을 지우지 않아 입력 순서와 관계없이 0", () => {
    const A = row("2008-06-01", 30_000_000, 0);
    const H0 = row("2016-03-01", 60_000_000, 0, { giftTaxBase: 60_000_000 });
    const M2 = row("2016-03-01", 30_000_000, 0, { giftTaxBase: 10_000_000 });
    const K = row("2025-06-01", 10_000_000, 0);
    expect(bases([A, H0, M2, K])[3]).toBe(0);
    expect(bases([A, M2, H0, K])[3]).toBe(0);
  });
});

describe("화면 — 기록이 정확한 명시 행은 자동 행·종전과 같다 (2026-12-15 2차 검증 반례)", () => {
  it("R1-A1: 같은 날 명시 행(공제 0 기록)도 §58② 「적용되지 아니한 경우」 안분 → 6,800,000 (자동 행과 같다)", () => {
    const ascendant = (amount: number, over: Partial<PriorGift> = {}) =>
      row("2011-04-18", amount, 1_000_000_000_000, { doneeRelation: "lineal_ascendant_adult", ...over });
    const auto = [ascendant(109_000_000), ascendant(24_000_000), ascendant(47_000_000)];
    const explicit = [ascendant(109_000_000), ascendant(24_000_000, { giftTaxBase: 24_000_000 }), ascendant(47_000_000)];
    expect(autoComputePriorGiftTaxInList(auto, 2)).toBe(6_800_000);
    expect(autoComputePriorGiftTaxInList(explicit, 2)).toBe(6_800_000);
  });

  it("R1-A2: 같은 날 명시 행이 앞 회차여도 자동 행과 같다 → 741,533", () => {
    const auto = [
      row("2011-09-08", 5_000_000, 1_000_000_000_000),
      row("2004-01-22", 117_000_000, 1_000_000_000_000),
      row("2004-01-22", 10_000_000, 1_000_000_000_000),
    ];
    const explicit = [auto[0], auto[1], { ...auto[2], giftTaxBase: 10_000_000 }];
    expect(autoComputePriorGiftTaxInList(auto, 0)).toBe(741_533);
    expect(autoComputePriorGiftTaxInList(explicit, 0)).toBe(741_533);
  });

  it("R2: 미성년 때 받은 명시 행(미성년 한도를 앞 증여가 다 씀 → 공제 0 기록)은 화면도 설명되는 행 → 2,500,000 (엔진 과세표준 2,500만과 맞다)", () => {
    const minorChild: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "2000-01-01" };
    const g = [
      row("2001-06-01", 15_000_000, 0),
      row("2008-06-01", 15_000_000, 1_500_000, { giftTaxBase: 15_000_000 }),
      row("2012-06-01", 40_000_000, 0),
    ];
    expect(derivePriorGiftTaxBase(g, [minorChild]).map((x) => x.giftTaxBase)[2]).toBe(25_000_000);
    expect(autoComputePriorGiftTaxInList(g, 2)).toBe(2_500_000);
  });
});

describe("③ 본문 — 입력이 설명하지 못하는 덜 받은 공제는 풀지 않는다(엔진과 같은 상한)", () => {
  // 2016 5천만을 과세표준 5천만(공제 0)으로 명시 — 입력에는 그 공제를 쓴 앞 증여가 없다(다른 직계존속 증여 등).
  const HIDDEN = [row("2016-03-01", 50_000_000, 5_000_000, { giftTaxBase: 50_000_000 }), row("2019-03-01", 100_000_000, 0)];
  it("엔진: 2019분 과세표준 5천만 (2016분이 공제를 쓰지 않았다)", () => {
    expect(bases(HIDDEN)).toEqual([50_000_000, 50_000_000]);
  });
  it("화면: 2019분 = 합산 1억 세액 1천만 − Min(5백만, 1천만 × 5천만/1억) = 5,000,000 (종전 규칙값 소비 10,000,000)", () => {
    expect(autoComputePriorGiftTaxInList(HIDDEN, 1)).toBe(5_000_000);
  });
});

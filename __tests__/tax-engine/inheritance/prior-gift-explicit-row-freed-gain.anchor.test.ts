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
import { resolveExplicitRows } from "@/lib/tax-engine/deductions/prior-gift-window-caps";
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

  it("D3-2: 같은 날 명시 행 둘(공제 0 · 2천만 기록)은 같은 날 묶음 단위로 설명된다 → 입력 순서와 관계없이 1천만(자동 행 [M,H] 순서 값)", () => {
    const A = row("2008-06-01", 30_000_000, 0);
    const H0 = row("2016-03-01", 60_000_000, 0, { giftTaxBase: 60_000_000 });
    const M2 = row("2016-03-01", 30_000_000, 0, { giftTaxBase: 10_000_000 });
    const K = row("2025-06-01", 10_000_000, 0);
    expect(bases([A, H0, M2, K])[3]).toBe(10_000_000);
    expect(bases([A, M2, H0, K])[3]).toBe(10_000_000);
    // 기록(H0 0 · M2 2천만)은 자동 행을 [M, H] 순서로 넣었을 때의 공제와 같다
    expect(bases([A, row("2016-03-01", 30_000_000, 0), row("2016-03-01", 60_000_000, 0), K])[3]).toBe(10_000_000);
  });

  it("F4: 같은 날 명시 행 둘이 모두 정확히 기록(앞 2004분이 한도를 다 써 0)되면 자동 행과 같다 → 엔진 6,666,666 · 화면 자동 행 값", () => {
    const g = (over: Partial<PriorGift> = {}) => row("2008-06-01", 10_000_000, 1_000_000_000_000, over);
    const auto = [row("2004-06-01", 30_000_000, 1_000_000_000_000), g(), g(), row("2015-06-01", 40_000_000, 0)];
    const explicit = [auto[0], g({ giftTaxBase: 10_000_000 }), g({ giftTaxBase: 10_000_000 }), auto[3]];
    expect(bases(auto)[3]).toBe(6_666_666);
    expect(bases(explicit)[3]).toBe(6_666_666);
    expect(autoComputePriorGiftTaxInList(explicit, 3)).toBe(autoComputePriorGiftTaxInList(auto, 3));
  });
});

describe("화면 — 기록이 정확한 명시 행은 자동 행·종전과 같다 (2026-12-15 2차 검증 반례)", () => {
  it("R1-A1: 같은 날 명시 행(공제 0 기록)도 자동 행과 같다 → 6,266,667", () => {
    // 풀린 공제 없음(합산기간 밖으로 빠진 증여 없음) → 공제 0인 앞 회차도 가액 그대로(2026-12-15 사용자 결정 — 종전 안분 6,800,000).
    //   합산 1.8억 − 3천만 = 1.5억 세액 2천만 − 2천만 × (7,900만 + 2,400만)/1.5억 = 6,266,667
    const ascendant = (amount: number, over: Partial<PriorGift> = {}) =>
      row("2011-04-18", amount, 1_000_000_000_000, { doneeRelation: "lineal_ascendant_adult", ...over });
    const auto = [ascendant(109_000_000), ascendant(24_000_000), ascendant(47_000_000)];
    const explicit = [ascendant(109_000_000), ascendant(24_000_000, { giftTaxBase: 24_000_000 }), ascendant(47_000_000)];
    expect(autoComputePriorGiftTaxInList(auto, 2)).toBe(6_266_667);
    expect(autoComputePriorGiftTaxInList(explicit, 2)).toBe(6_266_667);
  });

  it("R1-A2: 같은 날 명시 행이 앞 회차여도 자동 행과 같다 → 509,804", () => {
    // 풀린 공제 없음 → 안분 없음(종전 741,533). 합산 1.32억 − 3천만 = 1.02억 세액 1,040만 − 1,040만 × (8,700만 + 1천만)/1.02억
    const auto = [
      row("2011-09-08", 5_000_000, 1_000_000_000_000),
      row("2004-01-22", 117_000_000, 1_000_000_000_000),
      row("2004-01-22", 10_000_000, 1_000_000_000_000),
    ];
    const explicit = [auto[0], auto[1], { ...auto[2], giftTaxBase: 10_000_000 }];
    expect(autoComputePriorGiftTaxInList(auto, 0)).toBe(509_804);
    expect(autoComputePriorGiftTaxInList(explicit, 0)).toBe(509_804);
  });

  it("R2: 미성년 때 받은 명시 행(미성년 한도를 앞 증여가 다 씀 → 공제 0 기록)은 화면도 상속인 생년월일로 엔진과 같이 설명되는 행", () => {
    const minorChild: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "2000-01-01" };
    const g = [
      row("2001-06-01", 15_000_000, 0),
      row("2008-06-01", 15_000_000, 1_500_000, { giftTaxBase: 15_000_000 }),
      row("2012-06-01", 40_000_000, 0),
    ];
    expect(derivePriorGiftTaxBase(g, [minorChild]).map((x) => x.giftTaxBase)[2]).toBe(25_000_000);
    // 화면: 명시 행은 상속인 생년월일로 엔진과 같이 미성년 판정 → 설명되는 행(남은 미성년 한도 0 = 기록 0). 자동 행은 화면의 종전
    //   성년 추정이라, 창 공제 3천만(2008분 1,500만 + 2012분 성년 추정 1,500만) = 당시 받은 공제 합(2008분 0 + 2012분 성년 3천만)
    //   → 풀린 공제 없음 → 2008분은 가액 그대로 1,500만: 세액 250만 − Min(150만, 250만 × 1,500만/2,500만) = 1,000,000.
    //   (2026-12-15 사용자 결정 전 always-안분 값 1,818,182 · 그 전 규칙값 소비 2,500,000. 자동 행 성년 추정은 남은 한계.)
    expect(autoComputePriorGiftTaxInList(g, 2, [minorChild])).toBe(1_000_000);
    // 상속인을 넘기지 않으면(생년월일 모름) 성년 한도로 판정 → 기록 0 ≠ 남은 한도 1,500만 → 설명되지 않는 행(상한 유지)
    expect(autoComputePriorGiftTaxInList(g, 2)).toBe(1_000_000);
  });

  it("F1: 성년 수증자의 숨은 증여 기록(남은 한도 500만 ≠ 기록 0)은 미성년 한도로 맞춰 보지 않는다 → 1,000,000(종전과 같다)", () => {
    const g = [
      row("2011-03-03", 100_000_000, 1_000_000_000_000, { giftTaxBase: 75_000_000 }),
      row("2012-01-03", 10_000_000, 1_000_000_000_000, { giftTaxBase: 10_000_000 }),
    ];
    expect(autoComputePriorGiftTaxInList(g, 1, [CHILD])).toBe(1_000_000);
  });

  it("성년 수증자 기록 §53이 미성년 한도(2천만)와 우연히 같아도 설명되지 않는다 → 엔진과 같은 상한 → 7,000,000", () => {
    const g = [row("2016-03-01", 50_000_000, 3_000_000, { giftTaxBase: 30_000_000 }), row("2019-03-01", 100_000_000, 0)];
    expect(bases(g)).toEqual([30_000_000, 70_000_000]);
    expect(autoComputePriorGiftTaxInList(g, 1, [CHILD])).toBe(7_000_000);
  });

  it("F2: 같은 날 [3천만 자동 · 2백만 명시(공제 0) · 2백만 자동] — 입력 순서와 관계없이 같은 값", () => {
    const big = row("2018-03-05", 30_000_000, 1_000_000_000_000);
    const exp = row("2018-03-05", 2_000_000, 1_000_000_000_000, { giftTaxBase: 2_000_000 });
    const small = row("2018-03-05", 2_000_000, 1_000_000_000_000);
    const a = autoComputePriorGiftTaxInList([big, exp, small], 2, [CHILD]);
    const b = autoComputePriorGiftTaxInList([exp, big, small], 2, [CHILD]);
    expect(a).toBe(b);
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

describe("resolveExplicitRows — 같은 날 묶음 판정", () => {
  const adult = "lineal_ascendant_adult" as const;
  const minor = "lineal_ascendant_minor" as const;
  const first = { giftDate: "2001-06-01", giftAmount: 15_000_000, donorRelation: adult };

  it("명시 행만 있는 묶음은 기록 합이 남은 한도와 맞으면 설명된다 — 관계가 다르면(미성년·성년) 설명되지 않는다", () => {
    const same = [
      first,
      { giftDate: "2008-06-01", giftAmount: 15_000_000, donorRelation: adult, deductionCap: 15_000_000 },
      { giftDate: "2008-06-01", giftAmount: 15_000_000, donorRelation: adult, deductionCap: 0 },
    ];
    expect(resolveExplicitRows(same).explained).toEqual([true, true, true]);
    const mixedRel = [same[0], same[1], { ...same[2], donorRelation: minor }];
    expect(resolveExplicitRows(mixedRel).explained).toEqual([true, false, false]);
  });

  it("같은 날 자동 행이 섞인 묶음은 판정하지 않는다(자동 행이 숨은 증여 몫을 받아도 가릴 수 없다)", () => {
    const rows = [
      first,
      { giftDate: "2008-06-01", giftAmount: 15_000_000, donorRelation: adult },
      { giftDate: "2008-06-01", giftAmount: 15_000_000, donorRelation: adult, deductionCap: 0 },
    ];
    expect(resolveExplicitRows(rows).explained).toEqual([true, true, false]);
  });
});

describe("화면 — 같은 날 자동 행과 섞인 명시 행은 종전(규칙값 소비)과 같다 (2026-12-15 4차 검증 반례)", () => {
  const asAuto = (g: PriorGift[]) => g.map(({ giftTaxBase: _base, ...rest }) => rest as PriorGift);

  it("S1: 같은 날 [3천만 명시(공제 3천만) · 3천만 자동] 뒤 2020분 — 입력 순서와 관계없이 0(자동 행과 같다)", () => {
    // 2020분 1백만은 남은 한도(5천만 − 3천만) 안이라 공제로 다 빠진다. 풀린 공제 없음 → 안분 없음(종전 안분 1,524,591).
    const e = row("2013-09-25", 30_000_000, 1_000_000_000_000, { giftTaxBase: 0 });
    const a = row("2013-09-25", 30_000_000, 1_000_000_000_000);
    const t = row("2020-06-01", 1_000_000, 0);
    expect(autoComputePriorGiftTaxInList([e, a, t], 2, [CHILD])).toBe(0);
    expect(autoComputePriorGiftTaxInList([a, e, t], 2, [CHILD])).toBe(0);
    expect(autoComputePriorGiftTaxInList(asAuto([e, a, t]), 2, [CHILD])).toBe(0);
  });

  it("S2: 숨은 증여가 한도를 쓴 명시 행이 같은 날 자동 행과 섞여도 공제를 다시 풀지 않는다 → 2,500,000(종전과 같다)", () => {
    const g = [
      row("2014-05-22", 60_000_000, 1_000_000_000_000, { giftTaxBase: 40_000_000 }),
      row("2014-05-22", 25_000_000, 1_000_000_000_000, { giftTaxBase: 25_000_000 }),
      row("2014-05-22", 150_000_000, 1_000_000_000_000),
    ];
    expect(autoComputePriorGiftTaxInList(g, 1, [CHILD])).toBe(2_500_000);
  });

  it("M2: 같은 날 [3천만 명시(공제 2,900만) · 1백만 · 1백만] — 어느 순서든 자동 행과 같다", () => {
    const e = row("2006-06-03", 30_000_000, 1_000_000_000_000, { giftTaxBase: 1_000_000 });
    const a1 = row("2006-06-03", 1_000_000, 1_000_000_000_000);
    const a2 = row("2006-06-03", 1_000_000, 1_000_000_000_000);
    for (const [list, i] of [[[e, a1, a2], 1], [[a1, e, a2], 2], [[a1, a2, e], 1]] as const) {
      expect(autoComputePriorGiftTaxInList([...list], i, [CHILD])).toBe(autoComputePriorGiftTaxInList(asAuto([...list]), i, [CHILD]));
    }
  });
});

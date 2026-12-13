/**
 * Pre-Do anchor PD-2 — §45의3 별지 제10호의3서식 **본표** 직접·간접 행 파생.
 * 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` §1 F-5 · §2 Q-3 · 부록 A §B-3 · §C · §D-1 · §D-2.
 *
 * 기대값은 국세청 「2026년 일감몰아주기 증여세 신고안내」 제4장 작성사례 [1]·[2]의 본표 기재값이다(현행 칸 번호).
 * 파생 헬퍼는 `RcRelationRow`(엔진 결과)만 읽는다 — 엔진 산식·세액은 이 PR에서 바뀌지 않는다.
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { besshiPct2, rcBesshiMain } from "@/lib/calc/gift-deemed-rc-besshi";
import { exactNumberFrac } from "@/lib/tax-engine/gift-deemed/related-corp-form";
import type { RcRelationRow } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import type { RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";
import { bookCase1, bookCase2Write } from "./_fixtures/related-corp-per-relation-cases";

const recipientOf = (res: ReturnType<typeof calcRelatedCorpGift>, name: string) =>
  res.recipientBreakdown!.find((x) => x.recipientName === name)!;

describe("PD-2 본표 — 사례 2 (김납세·일반·㈜광주, 출자관계 3건)", () => {
  const main = rcBesshiMain(recipientOf(calcRelatedCorpGift(bookCase2Write()), "김납세"))!;

  it("직접 행: ⑱ 16,850,400,000 · ⑲ 48.78% · ⑳ 35% · ㉑ 283,444,137 · ㉒ 2,593,513,863", () => {
    expect(main.direct).toBeDefined();
    expect(main.direct!.profit).toBe(16_850_400_000);
    expect(main.direct!.tradeOver.pct2).toBe("48.78");
    expect(main.direct!.ownershipOver.pct2).toBe("35.00");
    expect(main.direct!.dividendDeduction).toBe(283_444_137);
    expect(main.direct!.value).toBe(2_593_513_863);
  });

  it("간접 행(군산·남원 평균): ⑱ 14,921,100,000 · ⑲ 42.80% · ⑳ 18%(합계) · ㉑ 79,598,887 · ㉒ 1,058,971,313", () => {
    expect(main.indirect).toBeDefined();
    expect(main.indirect!.profit).toBe(14_921_100_000); // (14,726,400,000 + 15,115,800,000) / 2
    expect(main.indirect!.tradeOver.pct2).toBe("42.80"); // 정확 분수 평균 42.7966… → 1회 반올림
    expect(main.indirect!.ownershipOver.pct2).toBe("18.00"); // 12% + 6% — 평균이 아니라 합계
    expect(main.indirect!.dividendDeduction).toBe(79_598_887);
    expect(main.indirect!.value).toBe(1_058_971_313);
    expect(main.indirect!.averagedOf).toBe(2);
  });

  it("계 3,652,485,176 = 직접 ㉒ + 간접 ㉒", () => {
    expect(main.total).toBe(3_652_485_176);
    expect(main.direct!.value + main.indirect!.value).toBe(main.total);
  });
});

describe("PD-2 본표 — 사례 1 (중소 ㈜서울, 김일감·정배우)", () => {
  const res = calcRelatedCorpGift(bookCase1());

  it("김일감: 직접 ⑱ 1,296,000,000 · ⑲ 8.33% · ⑳ 27% · ㉒ 29,160,000 / 간접 행 공란(간접 관계 초과 0)", () => {
    const main = rcBesshiMain(recipientOf(res, "김일감"))!;
    expect(main.direct!.profit).toBe(1_296_000_000);
    expect(main.direct!.tradeOver.pct2).toBe("8.33");
    expect(main.direct!.ownershipOver.pct2).toBe("27.00");
    expect(main.direct!.dividendDeduction).toBe(0);
    expect(main.direct!.value).toBe(29_160_000);
    expect(main.indirect).toBeUndefined();
    expect(main.total).toBe(29_160_000);
  });

  it("정배우: 직접 ⑱ 1,620,000,000 · ⑲ 16.67% · ⑳ 10% · ㉒ 27,000,000 / 간접 같은 ⑱⑲ · ⑳ 4% · ㉒ 10,800,000 / 계 37,800,000", () => {
    const main = rcBesshiMain(recipientOf(res, "정배우"))!;
    expect(main.direct!.profit).toBe(1_620_000_000);
    expect(main.direct!.tradeOver.pct2).toBe("16.67");
    expect(main.direct!.ownershipOver.pct2).toBe("10.00");
    expect(main.direct!.value).toBe(27_000_000);
    expect(main.indirect!.profit).toBe(1_620_000_000);
    expect(main.indirect!.tradeOver.pct2).toBe("16.67");
    expect(main.indirect!.ownershipOver.pct2).toBe("4.00");
    expect(main.indirect!.value).toBe(10_800_000);
    expect(main.total).toBe(37_800_000);
  });
});

describe("비율 표기 — 소수 둘째 자리 half-up (BigInt 정수 연산, 책자 제4장 §2)", () => {
  it("책자 확인값: 6.3567→6.36 · 40.3083→40.31 · 58.3333→58.33 · 8.3333→8.33 · 59.7070→59.71", () => {
    expect(besshiPct2({ numer: 63567, denom: 1_000_000 })).toBe("6.36");
    expect(besshiPct2({ numer: 403083, denom: 1_000_000 })).toBe("40.31");
    expect(besshiPct2({ numer: 7, denom: 12 })).toBe("58.33");
    expect(besshiPct2({ numer: 1, denom: 12 })).toBe("8.33");
    expect(besshiPct2({ numer: 59_707, denom: 100_000 })).toBe("59.71");
  });

  it("경계: 셋째 자리가 정확히 5면 올림(half-up) — 1.005%→1.01, 1.0049%→1.00, 부동소수 toFixed와 다른 경계 8.045%→8.05", () => {
    expect(besshiPct2({ numer: 1005, denom: 100_000 })).toBe("1.01");
    expect(besshiPct2({ numer: 10049, denom: 1_000_000 })).toBe("1.00");
    expect(besshiPct2({ numer: 8045, denom: 100_000 })).toBe("8.05");
    expect(besshiPct2({ numer: 1, denom: 8 })).toBe("12.50");
  });
});

// ── 합성 관계 행 — 책자 두 사례가 못 가르는 분기(계획서 §5 V-2 · §D-3 RB-5·RB-6) ──────────────────────────────
const rel = (o: Partial<RcRelationRow>): RcRelationRow => ({
  kind: "indirect",
  viaCorpNames: [],
  ownershipRaw: { numer: 1, denom: 10 },
  ownershipOver: { numer: 1, denom: 10 },
  commonExclusion: 0,
  sec14Exclusion: 0,
  totalExclusion: 0,
  taxableSalesRatio: { numer: 1, denom: 1 },
  tradeRatioForGain: { numer: 1, denom: 2 },
  tradeRatioOver: { numer: 10, denom: 100 },
  pretaxProfit: 100,
  gain: 0,
  dividendDeduction: 0,
  net: 0,
  sec14Items: [],
  ...o,
});
const recipientOfRels = (relations: RcRelationRow[]) =>
  ({ recipientName: "갑", subtotal: relations.reduce((a, x) => a + x.net, 0), relations }) as unknown as RcRecipientBreakdown;

describe("본표 간접 행 — 합성 관계 (Q-3 · V-2)", () => {
  it("⑱ 평균이 정수로 안 떨어지면 원 미만 절사(floor): (100+101+101)/3 = 100.67 → 100 (반올림이면 101)", () => {
    const m = rcBesshiMain(recipientOfRels([rel({ pretaxProfit: 100 }), rel({ pretaxProfit: 101 }), rel({ pretaxProfit: 101 })]))!;
    expect(m.indirect!.profit).toBe(100);
    expect(m.indirect!.averagedOf).toBe(3);
  });

  it("⑱ 평균이 음수(영업손실 관계)여도 floor — (−100−101−100)/3 = −100.33 → −101 (0 방향 절사면 −100)", () => {
    const m = rcBesshiMain(recipientOfRels([rel({ pretaxProfit: -100 }), rel({ pretaxProfit: -101 }), rel({ pretaxProfit: -100 })]))!;
    expect(m.indirect!.profit).toBe(-101);
  });

  it("모수: 초과분 0 관계는 평균에서 빠진다(⑱ 200이 아니라 100·⑲ 20%가 아니라 30%)", () => {
    const m = rcBesshiMain(
      recipientOfRels([
        rel({ pretaxProfit: 100, tradeRatioOver: { numer: 30, denom: 100 }, ownershipOver: { numer: 1, denom: 10 } }),
        rel({ pretaxProfit: 300, tradeRatioOver: { numer: 10, denom: 100 }, ownershipOver: { numer: 0, denom: 1 } }),
      ]),
    )!;
    expect(m.indirect!.averagedOf).toBe(1);
    expect(m.indirect!.profit).toBe(100);
    expect(m.indirect!.tradeOver.pct2).toBe("30.00");
  });

  it("모수: ⑬ 1/1000 미만 제외(sec13Excluded) 관계는 초과분이 있는 것처럼 보여도 평균에서 뺀다", () => {
    const m = rcBesshiMain(recipientOfRels([rel({ pretaxProfit: 100 }), rel({ pretaxProfit: 900, sec13Excluded: true })]))!;
    expect(m.indirect!.averagedOf).toBe(1);
    expect(m.indirect!.profit).toBe(100);
  });

  it("⑲는 정확 분수 평균 후 1회 반올림 — 10.004%와 10.005%: 평균 10.0045% → 10.00 (반올림값 10.00·10.01의 평균을 다시 반올림하면 10.01)", () => {
    const m = rcBesshiMain(
      recipientOfRels([rel({ tradeRatioOver: { numer: 10_004, denom: 100_000 } }), rel({ tradeRatioOver: { numer: 10_005, denom: 100_000 } })]),
    )!;
    expect(m.indirect!.tradeOver.pct2).toBe("10.00");
    expect(m.indirect!.tradeOver.frac).toEqual({ numer: 20_009, denom: 200_000 });
  });

  it("⑲는 단순평균(이익 가중 아님) — 이익 100·300, 비율 10%·30% → 단순 20.00 (이익 가중이면 25.00)", () => {
    const m = rcBesshiMain(
      recipientOfRels([
        rel({ pretaxProfit: 100, tradeRatioOver: { numer: 10, denom: 100 } }),
        rel({ pretaxProfit: 300, tradeRatioOver: { numer: 30, denom: 100 } }),
      ]),
    )!;
    expect(m.indirect!.tradeOver.pct2).toBe("20.00");
    expect(m.indirect!.profit).toBe(200);
  });

  it("⑳는 평균이 아니라 합계 — 서로 다른 분모(3/25 + 3/50 = 18%)", () => {
    const m = rcBesshiMain(
      recipientOfRels([rel({ ownershipOver: { numer: 3, denom: 25 } }), rel({ ownershipOver: { numer: 3, denom: 50 } })]),
    )!;
    expect(m.indirect!.ownershipOver.pct2).toBe("18.00");
  });

  it("직접 행도 초과분이 없으면 공란 · 관계가 아예 없으면 undefined(옛 결과)", () => {
    const none = rcBesshiMain(recipientOfRels([rel({ kind: "direct", ownershipOver: { numer: 0, denom: 1 } })]))!;
    expect(none.direct).toBeUndefined();
    expect(rcBesshiMain({ recipientName: "갑", subtotal: 5 } as unknown as RcRecipientBreakdown)).toBeUndefined();
  });

  it("거래비율 분모 0(전액 제외된 관계)도 throw하지 않는다", () => {
    expect(() => rcBesshiMain(recipientOfRels([rel({ tradeRatioOver: { numer: 0, denom: 0 } })]))).not.toThrow();
  });
});

describe("exactNumberFrac — ㉝ 경로합 echo는 근사 없이 «정확하거나 없거나»", () => {
  it("약분 후 안전정수면 그대로, 넘으면 undefined", () => {
    expect(exactNumberFrac({ numer: 6n, denom: 15n })).toEqual({ numer: 2, denom: 5 });
    expect(exactNumberFrac({ numer: 1n, denom: 10n ** 20n + 1n })).toBeUndefined();
  });
});

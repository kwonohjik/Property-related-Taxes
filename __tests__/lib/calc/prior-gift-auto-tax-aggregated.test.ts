/**
 * 상속세 사전증여 기납부 증여세 자동계산 — 같은 수증자 앞 증여 §47② 합산 anchor.
 *
 * 근거: 상증법 §28①(증여 당시 그 증여재산에 대한 증여세산출세액) · §58
 *   서면인터넷방문상담4팀-1833(2005.10.6.) — 2차분 세액 = 1·2차 합산 산출세액 − 1차분 기납부세액
 *   교재 「증여세액공제 계산사례」(서사-916, 2004.6.22. 인용) — 1998·2002 父 증여 → 2002분 37,000,000
 *   재산세과-289(2009.9.23.) — §58② 가산 과세표준: 당시 공제 미적용분은 이번 공제를 가액 비율로 안분
 *   재산세과-449(2012.12.12.) — 10년 지난 증여를 빼고 일부만 합산: 가산 과세표준 = 가액 − 그때 적용된 공제
 */
import { describe, it, expect } from "vitest";
import {
  autoComputePriorGiftTax,
  autoComputePriorGiftTaxInList,
  refreshAggregatedPriorGiftTaxes,
} from "@/lib/calc/prior-gift-auto-tax";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

function row(giftDate: string, giftAmount: number, giftTaxPaid: number, extra: Partial<PriorGift> = {}): PriorGift {
  return {
    giftDate,
    giftAmount,
    giftTaxPaid,
    isHeir: true,
    beneficiaryType: "heir",
    doneeId: "c1",
    doneeRelation: "lineal_descendant",
    ...extra,
  };
}

describe("autoComputePriorGiftTaxInList — §47② 합산 후 앞 회차 세액 차감", () => {
  it("교재 사례(서사-916): 1998 1억 → 7,000,000 / 2002 2억 → 44,000,000 − 7,000,000 = 37,000,000", () => {
    const gifts = [row("1998-07-01", 100_000_000, 7_000_000), row("2002-07-01", 200_000_000, 0)];
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(7_000_000);
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(37_000_000);
  });

  it("앞 증여가 없으면 단순 1건 값과 같다 (2002 2억 단독 → 24,000,000)", () => {
    const gifts = [row("2002-07-01", 200_000_000, 0)];
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(24_000_000);
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(
      autoComputePriorGiftTax(200_000_000, "lineal_descendant", "2002-07-01"),
    );
  });

  it("서면4팀-1833: 1차 산출세액 0 → 2차분 = 1·2차 합산 산출세액 137,058,824", () => {
    const gifts = [row("2000-02-24", 2_862_747, 0), row("2003-07-08", 684_000_000, 0)];
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(0);
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(137_058_824);
  });

  it("서면4팀-1833 3차: 합산 산출세액 156,843,811 − 앞 회차 137,058,824 = 19,784,987", () => {
    const gifts = [
      row("2000-02-24", 2_862_747, 0),
      row("2003-07-08", 684_000_000, 137_058_824),
      row("2004-07-16", 65_949_957, 0),
    ];
    expect(autoComputePriorGiftTaxInList(gifts, 2)).toBe(19_784_987);
  });

  it("앞 회차는 입력된 기납부 증여세 값을 쓴다 (신고서 값 존중)", () => {
    const gifts = [row("1998-07-01", 100_000_000, 5_000_000), row("2002-07-01", 200_000_000, 0)];
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(39_000_000);
  });

  it("§58② 한도: 앞 회차 세액이 한도를 넘으면 한도까지만 뺀다 — 44,000,000 × 7천만 ÷ 2억7천만 = 11,407,407", () => {
    const gifts = [row("1998-07-01", 100_000_000, 50_000_000), row("2002-07-01", 200_000_000, 0)];
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(44_000_000 - 11_407_407);
  });

  it("재산세과-289 [갑]: 1997 4천만·2001 4천만·2009 2천만 → 1,000,000 · 4,000,000 · 1,000,000", () => {
    // 원문 사실관계의 「2001년 천만원」은 계산(8천만·6천만·가산 가액 40,000)과 합계 1억으로 보아 4천만원의 오기.
    // 2009분: 1997분은 합산기간 밖 → 2001분은 당시 공제를 못 받았으므로(1997분이 다 씀)
    //   이번 공제 3천만을 가액 비율로 안분 → 가산 과세표준 = 4천만 − 3천만 × 4/6 = 2천만
    //   한도 = 3,000,000 × 2천만 ÷ 3천만 = 2,000,000 → 공제 Min(4,000,000, 2,000,000) → 3,000,000 − 2,000,000
    const gifts = [row("1997-06-01", 40_000_000, 0), row("2001-06-01", 40_000_000, 0), row("2009-06-01", 20_000_000, 0)];
    for (let i = 0; i < gifts.length; i++) gifts[i] = { ...gifts[i], giftTaxPaid: autoComputePriorGiftTaxInList(gifts, i) };
    expect(gifts.map((g) => g.giftTaxPaid)).toEqual([1_000_000, 4_000_000, 1_000_000]);
  });

  // 합산기간 밖으로 빠진 증여가 없으면(풀린 공제 없음) 당시 공제 0인 앞 회차도 안분하지 않는다 — 가액 − 당시 공제(0).
  // 엔진 `freedDeductionTaxBase`(풀린 공제가 있을 때만 안분)·증여세 엔진(같은 회차 산출 600만 − §58 500만)과 같은 값.
  // 이 경우를 정한 해석례는 없다(2026-12-15 조사 — 안분 회신은 사실관계가 전부 drop-out). 안분하면 A가 다 쓴 공제를 B에서
  // 한 번 더 빼 세 회차 합계(827만)가 1.1억 일괄 과세(600만)보다 커진다. 사용자 결정 2026-12-15.
  it.each([
    ["2015 5천만·2016 5천만·2017 1천만", [50_000_000, 50_000_000, 10_000_000], [0, 5_000_000, 1_000_000]],
    ["2015 5천만·2016 3억·2017 2억", [50_000_000, 300_000_000, 200_000_000], [0, 50_000_000, 40_000_000]],
  ])("풀린 공제 없음 — %s: 당시 공제 0인 앞 회차는 가액 그대로", (_, amounts, expected) => {
    const dates = ["2015-01-01", "2016-01-01", "2017-01-01"];
    const gifts = amounts.map((a, i) => row(dates[i], a, 0));
    for (let i = 0; i < gifts.length; i++) gifts[i] = { ...gifts[i], giftTaxPaid: autoComputePriorGiftTaxInList(gifts, i) };
    expect(gifts.map((g) => g.giftTaxPaid)).toEqual(expected);
  });

  it("재산세과-449(2012.12.12.): 10년 지난 1~3차를 빼고 4~7차만 합산 — 7차 1,167,482,000 − 66,612,800", () => {
    // 배우자 증여: 1~3차(2000~2002)가 공제 128,100천원을 쓰고, 4·5차는 남은 171,900천원, 6차(2008)는 3억 증가분.
    // 해석례 한도 분자 = 4~6차 (가액 − 그때 적용된 공제) = 383,064천원 → 공제 Min(66,612,800, 한도)
    const sp = (giftDate: string, giftAmount: number, giftTaxPaid: number) =>
      row(giftDate, giftAmount, giftTaxPaid, { doneeId: "sp", doneeRelation: "spouse" });
    const gifts = [
      sp("2000-01-19", 20_000_000, 0),
      sp("2000-01-27", 30_000_000, 0),
      sp("2002-05-27", 78_100_000, 0),
      sp("2003-05-12", 25_000_000, 0),
      sp("2003-11-13", 529_964_000, 66_612_800),
      sp("2008-03-04", 300_000_000, 0),
      sp("2012-12-20", 3_000_000_000, 0),
    ];
    expect(autoComputePriorGiftTaxInList(gifts, 4)).toBe(66_612_800);
    expect(autoComputePriorGiftTaxInList(gifts, 5)).toBe(0);
    expect(autoComputePriorGiftTaxInList(gifts, 6)).toBe(1_167_482_000 - 66_612_800);
  });

  it("재산세과-289 [을]: 1997 5천만·2009 5천만 → 합산 안 됨, 각 2,000,000", () => {
    const gifts = [row("1997-06-01", 50_000_000, 2_000_000), row("2009-06-01", 50_000_000, 0)];
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(2_000_000);
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(2_000_000);
  });

  it("1999.1.1. 전 증여는 5년만 합산: 1993 증여는 2002 증여에 합산하지 않는다", () => {
    const gifts = [row("1993-07-01", 100_000_000, 7_000_000), row("2002-07-01", 200_000_000, 0)];
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(24_000_000);
  });

  it("다른 수증자·영리법인·조특법 특례 행은 합산하지 않는다", () => {
    const base = row("2002-07-01", 200_000_000, 0);
    for (const other of [
      row("1998-07-01", 100_000_000, 7_000_000, { doneeId: "c2" }),
      row("1998-07-01", 100_000_000, 7_000_000, { beneficiaryType: "corporate" }),
      // 특례 표시만 보는 합산 제외 술어 검사 — 1998 창업자금 특례는 §30의5 신설 전이라 화면·API(⑧·⑫)로는 들어오지 않는다
      row("1998-07-01", 100_000_000, 7_000_000, { specialTreatmentType: "startup" }),
    ]) {
      expect(autoComputePriorGiftTaxInList([other, base], 1)).toBe(24_000_000);
    }
  });

  it("같은 날 증여는 입력 순서로 앞뒤를 정한다", () => {
    const gifts = [row("2002-07-01", 100_000_000, 0), row("2002-07-01", 200_000_000, 0)];
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(7_000_000);
    const withFirstPaid = [{ ...gifts[0], giftTaxPaid: 7_000_000 }, gifts[1]];
    expect(autoComputePriorGiftTaxInList(withFirstPaid, 1)).toBe(37_000_000);
  });
});

describe("refreshAggregatedPriorGiftTaxes — 앞 증여 변경 시 뒤 회차 자동값 갱신", () => {
  it("2002분(자동 24,000,000)만 있을 때 1998분을 추가하면 37,000,000으로 바뀐다", () => {
    const g02 = row("2002-07-01", 200_000_000, 24_000_000);
    const prev = [g02];
    const next = [g02, row("1998-07-01", 100_000_000, 7_000_000)];
    const out = refreshAggregatedPriorGiftTaxes(prev, next);
    expect(out[0].giftTaxPaid).toBe(37_000_000);
    expect(out[1].giftTaxPaid).toBe(7_000_000); // 추가·수정된 행(새 객체)은 그대로
  });

  it("1998분을 삭제하면 2002분이 단순 1건 값 24,000,000으로 돌아간다", () => {
    const g98 = row("1998-07-01", 100_000_000, 7_000_000);
    const g02 = row("2002-07-01", 200_000_000, 37_000_000);
    const out = refreshAggregatedPriorGiftTaxes([g98, g02], [g02]);
    expect(out[0].giftTaxPaid).toBe(24_000_000);
  });

  it("직접 입력한 값은 덮지 않는다", () => {
    const g02 = row("2002-07-01", 200_000_000, 30_000_000);
    const out = refreshAggregatedPriorGiftTaxes([g02], [g02, row("1998-07-01", 100_000_000, 7_000_000)]);
    expect(out[0].giftTaxPaid).toBe(30_000_000);
  });

  it("바뀐 것이 없으면 같은 배열을 돌려준다", () => {
    const g98 = row("1998-07-01", 100_000_000, 7_000_000);
    const g02 = row("2002-07-01", 200_000_000, 37_000_000);
    const next = [g98, g02];
    expect(refreshAggregatedPriorGiftTaxes(next, next)).toEqual(next);
  });
});

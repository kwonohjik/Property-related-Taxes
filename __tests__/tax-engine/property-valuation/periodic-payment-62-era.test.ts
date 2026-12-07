/**
 * 정기금을 받을 권리(상증령 §62) — 평가기준일 시기 구분·매월 수령 anchor.
 *
 * 법령 대조(KoreanLaw, 2026-12-06):
 *   상증칙 §19의2 — 2017.3.10. 3%(부칙 제605호 §2 시행 이후 상속개시·증여분) / 2016.3.21. 3.5%(부칙 제557호 §2)
 *     / 2015.3.13.본 ②는 고시 이자율(6.5%는 교재 개정연혁 표 — 고시 원문 법제처 DB 없음)
 *   상증령 부칙 제29533호(2019.2.12.) §10 — §62 단서(일시금)는 시행 이후 상속개시·증여분 평가부터
 *   상증령 부칙 제22579호(2010.12.30., 시행 2011.1.1.) §2 — 3호 기대여명은 2011.1.1. 이후분. 그 전은 75세까지
 *   상증령 부칙 제18177호(2003.12.30., 시행 2004.1.1.) §2 — 현행 1·3호 계산식은 2004.1.1. 이후분
 *   재산세과-313(2011.6.29.) 매월 수령 · 재산세과-274(2010.5.4.) 75세 이상 0원 — 교재 요지
 */
import { describe, it, expect } from "vitest";
import {
  evaluatePeriodicPayment,
  resolvePeriodicRate,
  resolvePeriodicYears,
  PERIODIC_RATE_UNVERIFIED_NOTICE,
} from "@/lib/tax-engine/property-valuation-periodic";
import { pvAt3pct, pvAtRate } from "@/lib/tax-engine/valuation-annuity-core";
import { injectPeriodicRemainingYears } from "@/lib/calc/estate-item-valuation";
import { validatePeriodicItem } from "@/lib/calc/estate-item-periodic-validate";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

function periodic(over: Partial<EstateItem>): EstateItem {
  return { id: "p1", category: "periodic_payment", name: "정기금", periodicAnnualAmount: 12_000_000, ...over } as EstateItem;
}

describe("이자율 시기 (상증칙 §19의2)", () => {
  it.each([
    ["2026-12-06", "3%"],
    ["2017-03-10", "3%"],
    ["2017-03-09", "3.5%"],
    ["2016-03-21", "3.5%"],
    ["2016-03-20", "6.5%"],
    ["2004-01-01", "6.5%"],
  ])("%s → %s", (date, label) => {
    expect(resolvePeriodicRate(date)?.label).toBe(label);
  });

  it("2003.12.31. 이전은 범위 밖(null) · 평가기준일 없으면 현행 3%", () => {
    expect(resolvePeriodicRate("2003-12-31")).toBeNull();
    expect(resolvePeriodicRate(undefined)?.label).toBe("3%");
  });

  it("pvAtRate(30/1000) = pvAt3pct — 신탁 코어와 같은 값", () => {
    for (const amt of [1, 999, 12_000_000, 987_654_321]) {
      for (let n = 0; n <= 40; n++) {
        expect(pvAtRate(amt, n, { numer: 30, denom: 1000 })).toBe(pvAt3pct(amt, n));
      }
    }
  });

  it.each([
    ["2017-03-10", 102_362_428],
    ["2016-12-01", 99_799_258],
    ["2010-06-30", 86_265_959],
  ])("유기 연 1,200만원 10년 — 평가기준일 %s = %d", (date, expected) => {
    const r = evaluatePeriodicPayment(
      periodic({ periodicAnnuityType: "finite", periodicRemainingYears: 10, periodicValuationDate: date }),
    );
    expect(r.valuatedAmount).toBe(expected);
  });

  it("평가기준일 없으면 종전과 같이 3%", () => {
    const r = evaluatePeriodicPayment(periodic({ periodicAnnuityType: "finite", periodicRemainingYears: 10 }));
    expect(r.valuatedAmount).toBe(102_362_428);
  });

  it("2003.12.31. 이전 평가기준일은 엔진이 차단", () => {
    expect(() =>
      evaluatePeriodicPayment(
        periodic({ periodicAnnuityType: "perpetual", periodicValuationDate: "2003-12-31" }),
      ),
    ).toThrow(/2003\.12\.31\. 이전/);
  });

  it.each([
    ["2016-03-20", "finite", true],
    ["2004-01-01", "lifetime", true],
    ["2010-06-30", "perpetual", false], // 무기정기금은 이자율 미사용
    ["2016-03-21", "finite", false], // 3.5% — 상증칙 원문 확인
    ["2017-03-10", "finite", false],
  ] as const)("6.5% 고시 원문 미대조 안내 — %s %s → %s", (date, type, shown) => {
    const r = evaluatePeriodicPayment(
      periodic({ periodicAnnuityType: type, periodicRemainingYears: 10, periodicValuationDate: date }),
    );
    expect(r.warnings.includes(PERIODIC_RATE_UNVERIFIED_NOTICE)).toBe(shown);
  });
});

describe("일시금 단서 시기 (상증령 부칙 제29533호 §10)", () => {
  const base = { periodicAnnuityType: "perpetual" as const, periodicSurrenderValue: 300_000_000 };

  it("2019.2.12. 이후 — 일시금이 크면 일시금", () => {
    const r = evaluatePeriodicPayment(periodic({ ...base, periodicValuationDate: "2019-02-12" }));
    expect(r.valuatedAmount).toBe(300_000_000);
  });

  it("2019.2.11. — 단서 미적용, 1년분×20 · 미적용 경고", () => {
    const r = evaluatePeriodicPayment(periodic({ ...base, periodicValuationDate: "2019-02-11" }));
    expect(r.valuatedAmount).toBe(240_000_000);
    expect(r.warnings.join()).toMatch(/2019\.2\.12\. 전/);
  });
});

describe("종신 연수 시기 (2011.1.1. 기대여명 / 그 전 75세까지)", () => {
  const life = { periodicAnnuityType: "lifetime" as const, periodicBeneficiaryAge: 60 };

  it("2010.12.31. — 75 − 60 = 15년 (성별 불요)", () => {
    expect(resolvePeriodicYears(periodic(life), "2010-12-31")).toBe(15);
  });

  it("2010.12.31. — 75세 이상이면 0년 → 0원 (재산세과-274)", () => {
    const item = injectPeriodicRemainingYears(periodic({ ...life, periodicBeneficiaryAge: 76 }), "2010-12-31");
    expect(item.periodicRemainingYears).toBe(0);
    expect(evaluatePeriodicPayment(item).valuatedAmount).toBe(0);
  });

  it("2011.1.1.부터는 기대여명 — 그 날 생명표가 데이터에 없으면 0(⑧·⑫가 직접 입력 요구) · 2017.1.1.은 2015년 표 남 60세 22.2 → 22", () => {
    const male = periodic({ ...life, periodicBeneficiaryGender: "male" });
    expect(resolvePeriodicYears(male, "2011-01-01")).toBe(0);
    expect(resolvePeriodicYears(male, "2017-01-01")).toBe(22);
  });

  it("override는 시기와 관계없이 우선", () => {
    expect(resolvePeriodicYears(periodic({ ...life, periodicRemainingYearsOverride: 9 }), "2010-12-31")).toBe(9);
  });

  it("주입은 평가기준일도 함께 싣는다(엔진 시기 판정용)", () => {
    const item = injectPeriodicRemainingYears(periodic(life), "2010-12-31");
    expect(item.periodicValuationDate).toBe("2010-12-31");
    expect(evaluatePeriodicPayment(item).valuatedAmount).toBe(
      (() => {
        let s = 0;
        for (let n = 1; n <= 15; n++) s += pvAtRate(12_000_000, n, { numer: 65, denom: 1000 });
        return s;
      })(),
    );
  });
});

describe("매월 수령 종신정기금 (재산세과-313)", () => {
  const life = { periodicAnnuityType: "lifetime" as const, periodicRemainingYears: 20, periodicValuationDate: "2026-12-06" };

  it("연 단위 — n=1..20 현가합 178,529,689", () => {
    expect(evaluatePeriodicPayment(periodic(life)).valuatedAmount).toBe(178_529_689);
  });

  it("매월 — 첫 1년분 단순합 + n=1..19 현가합 = 183,885,580", () => {
    const r = evaluatePeriodicPayment(periodic({ ...life, periodicPaymentFrequency: "monthly" }));
    expect(r.valuatedAmount).toBe(183_885_580);
    expect(r.breakdown.some((s) => s.label.includes("단순 합계"))).toBe(true);
  });

  it("유기정기금에는 매월 방식을 쓰지 않는다", () => {
    const fin = { periodicAnnuityType: "finite" as const, periodicRemainingYears: 10, periodicValuationDate: "2026-12-06" };
    expect(evaluatePeriodicPayment(periodic({ ...fin, periodicPaymentFrequency: "monthly" })).valuatedAmount).toBe(
      evaluatePeriodicPayment(periodic(fin)).valuatedAmount,
    );
  });

  it("2011.1.1. 전(75세까지 구간)에는 매월 방식을 쓰지 않는다 — 재산세과-313은 기대여명 기준", () => {
    const pre = { periodicAnnuityType: "lifetime" as const, periodicRemainingYears: 15, periodicValuationDate: "2010-12-31" };
    const r = evaluatePeriodicPayment(periodic({ ...pre, periodicPaymentFrequency: "monthly" }));
    expect(r.valuatedAmount).toBe(evaluatePeriodicPayment(periodic(pre)).valuatedAmount);
    expect(r.breakdown.some((s) => s.label.includes("단순 합계"))).toBe(false);
  });
});

describe("⑧ ↔ ⑫ 같은 판정", () => {
  const cases: [string, Partial<EstateItem>, string | undefined, RegExp | null][] = [
    ["2004 전 차단", { periodicAnnuityType: "perpetual" }, "2003-12-31", /2003\.12\.31\. 이전/],
    ["1년분 미입력", { periodicAnnualAmount: undefined }, "2026-12-06", /1년분 정기금액/],
    ["유기 만기일 미입력", { periodicAnnuityType: "finite" }, "2026-12-06", /만기일/],
    ["종신 2011 이후 성별 없음", { periodicAnnuityType: "lifetime", periodicBeneficiaryAge: 60 }, "2026-12-06", /성별·나이/],
    ["종신 2011 전 성별 없음 — 통과", { periodicAnnuityType: "lifetime", periodicBeneficiaryAge: 60 }, "2010-12-31", null],
    ["종신 2011 전 나이 없음", { periodicAnnuityType: "lifetime" }, "2010-12-31", /75세까지/],
    ["무기 — 통과", { periodicAnnuityType: "perpetual" }, "2026-12-06", null],
  ];

  it.each(cases)("%s", (_name, over, date, expected) => {
    const item = periodic(over);
    const fe8 = validatePeriodicItem(item, date);
    const zod = estateItemSchema.safeParse({ ...item, periodicValuationDate: date });
    if (expected) {
      expect(fe8).toMatch(expected);
      expect(zod.success).toBe(false);
      expect(zod.error?.issues.map((i) => i.message).join()).toMatch(expected);
    } else {
      expect(fe8).toBeNull();
      expect(zod.success).toBe(true);
    }
  });
});

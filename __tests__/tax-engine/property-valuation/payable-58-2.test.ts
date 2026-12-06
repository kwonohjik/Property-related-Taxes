/**
 * G-4 입회금·보증금 등 채무가액 현가할인 (상증령 §58② 2010.2.18.~ · 상증칙 §18의2②1호·§18의3)
 * 계획서: docs/02-design/features/liability-present-value-58-2.plan.md §5
 * 기대값은 분수 정확 계산 후 round-half-up(계획서 §5 두 번 독립 검산).
 */
import { describe, it, expect } from "vitest";
import {
  evaluatePayablePV,
  PAYABLE_DISCOUNT_START,
} from "@/lib/tax-engine/property-valuation-payable";
import {
  resolveEvaluationDelta,
  resolveBesshiEvaluationDelta,
  withResolvedEvaluationDelta,
  type EvaluationDeltaRow,
} from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { evaluateReceivable } from "@/lib/tax-engine/property-valuation-receivable";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const value = (spec: Parameters<typeof evaluatePayablePV>[0], date: string) => {
  const out = evaluatePayablePV(spec, date);
  if (out.status !== "computed") throw new Error(`not computed: ${out.status}`);
  return out;
};

describe("G-4 채무 현가할인 — 엔진 anchor", () => {
  it("AN-1 2022-12-20 · 8% · 입회금 1억 5년 간주 = 68,058,320 (채권 RC-d1과 같은 값)", () => {
    expect(value({ valuationMethod: "deemed_5y", payablePrincipal: 100_000_000 }, "2022-12-20").value).toBe(68_058_320);
    const rc = evaluateReceivable({
      id: "r",
      category: "receivable",
      name: "",
      receivableMode: "discounted",
      receivableTermUndetermined: true,
      receivablePrincipal: 100_000_000,
      receivableValuationDate: "2022-12-20",
    } as unknown as EstateItem);
    expect(rc.valuatedAmount).toBe(68_058_320);
  });

  it("AN-2 2010-06-01 · 6.5% · 입회금 2억 5년 간주 = 145,976,167", () => {
    const out = value({ valuationMethod: "deemed_5y", payablePrincipal: 200_000_000 }, "2010-06-01");
    expect(out.rate).toEqual({ numer: 65, denom: 1000 });
    expect(out.value).toBe(145_976_167);
  });

  it("AN-3 입회금 1억 5년 간주 — 2011-07-25(6.5%) 72,988,084 / 2011-07-26(8%) 68,058,320", () => {
    expect(value({ valuationMethod: "deemed_5y", payablePrincipal: 100_000_000 }, "2011-07-25").value).toBe(72_988_084);
    expect(value({ valuationMethod: "deemed_5y", payablePrincipal: 100_000_000 }, "2011-07-26").value).toBe(68_058_320);
  });

  it("AN-4 2022-12-20 · 보증금 3억 · 상환 2031-12-20 (n=9) = 150,074,690", () => {
    const out = value(
      { valuationMethod: "pv_schedule", payableSchedule: [{ repayDate: "2031-12-20", amount: 300_000_000 }] },
      "2022-12-20",
    );
    expect(out.lines[0].n).toBe(9);
    expect(out.value).toBe(150_074_690);
  });

  it("AN-5 같은 조건 · 상환 2031-12-21 (n=10, 올림 경계) = 138,958,046", () => {
    const out = value(
      { valuationMethod: "pv_schedule", payableSchedule: [{ repayDate: "2031-12-21", amount: 300_000_000 }] },
      "2022-12-20",
    );
    expect(out.lines[0].n).toBe(10);
    expect(out.value).toBe(138_958_046);
  });

  it("AN-6 3억 분할 — 1억 n=6 + 2억 n=8 (8%) = 63,016,963 + 108,053,777 = 171,070,740", () => {
    const out = value(
      {
        valuationMethod: "pv_schedule",
        payableSchedule: [
          { repayDate: "2028-12-20", amount: 100_000_000 },
          { repayDate: "2030-12-20", amount: 200_000_000 },
        ],
      },
      "2022-12-20",
    );
    expect(out.lines.map((l) => l.pv)).toEqual([63_016_963, 108_053_777]);
    expect(out.value).toBe(171_070_740);
  });

  it("AN-8 시행일 경계 — 2010-02-17 불가 / 2010-02-18 허용", () => {
    expect(PAYABLE_DISCOUNT_START).toBe("2010-02-18");
    const spec = { valuationMethod: "deemed_5y" as const, payablePrincipal: 100_000_000 };
    expect(evaluatePayablePV(spec, "2010-02-17").status).toBe("before_start");
    expect(evaluatePayablePV(spec, "2010-02-18").status).toBe("computed");
    expect(evaluatePayablePV(spec, undefined).status).toBe("no_date");
    expect(evaluatePayablePV({ payablePrincipal: 1 }, "2022-12-20").status).toBe("manual");
  });
});

const DEEMED_ROW: EvaluationDeltaRow = {
  rowId: "l1",
  category: "liability",
  accountName: "회원 입회금",
  evaluationAmount: 0, // 수기값은 무시된다
  bookAmount: 1_000_000_000,
  valuationMethod: "deemed_5y",
  payablePrincipal: 1_000_000_000,
};

describe("G-4 resolveEvaluationDelta — 부채 행 도출·반환 행 교체", () => {
  it("AN-7 장부 10억 · 5년 간주 · 8% → 평가액 680,583,197 · 부채 차액 −319,416,803 · 평가차액 +319,416,803", () => {
    const r = resolveEvaluationDelta({ liabilityDeltaRows: [DEEMED_ROW], valuationDate: "2022-12-20" });
    expect(r.liabilityRows[0].evaluationAmount).toBe(680_583_197);
    expect(r.liabilityRows[0].delta).toBe(-319_416_803);
    expect(r.liabilityDelta).toBe(-319_416_803);
    expect(r.evaluationDelta).toBe(319_416_803);
  });

  it("별지·PDF 헬퍼도 같은 날짜로 같은 값 — 표 칸은 수기 0원이 아니다", () => {
    const raw = { assetValuationDelta: 0, evaluationDeltaRows: [DEEMED_ROW] };
    const besshi = resolveBesshiEvaluationDelta(raw, undefined, "2022-12-20");
    expect(besshi.liabilityRows[0].evaluationAmount).toBe(680_583_197);
    expect(withResolvedEvaluationDelta(raw, undefined, "2022-12-20").assetValuationDelta).toBe(319_416_803);
  });

  it("표시 호출 — 평가기준일 없음·시행 전은 0(장부가로 대신 채우지 않음), strict는 throw", () => {
    expect(resolveEvaluationDelta({ liabilityDeltaRows: [DEEMED_ROW] }).liabilityRows[0].evaluationAmount).toBe(0);
    expect(
      resolveEvaluationDelta({ liabilityDeltaRows: [DEEMED_ROW], valuationDate: "2009-12-31" }).liabilityRows[0]
        .evaluationAmount,
    ).toBe(0);
    expect(() =>
      resolveEvaluationDelta({ liabilityDeltaRows: [DEEMED_ROW], valuationDate: "2009-12-31", strict: true }),
    ).toThrow(/2010\.2\.17\. 이전/);
  });

  it("직접 입력(manual·미지정) 행은 기존과 같다", () => {
    const manual: EvaluationDeltaRow = { ...DEEMED_ROW, valuationMethod: undefined, evaluationAmount: 900_000_000 };
    const r = resolveEvaluationDelta({ liabilityDeltaRows: [manual], valuationDate: "2022-12-20", strict: true });
    expect(r.liabilityDelta).toBe(-100_000_000);
  });
});

/** 장부 자산 30억 · 부채 10억(입회금) · 평가기준일 2022-12-20 */
const GOLF: UnlistedStockValuationInput = {
  corpName: "㈜골프장",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date("2022-12-20"),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2021", fiscalYearEndDate: new Date("2021-12-31"), taxableIncome: 100_000_000 },
    { fiscalYearLabel: "2020", fiscalYearEndDate: new Date("2020-12-31"), taxableIncome: 100_000_000 },
    { fiscalYearLabel: "2019", fiscalYearEndDate: new Date("2019-12-31"), taxableIncome: 100_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 3_000_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 1_000_000_000, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.10,
  isMaxShareholder: false,
  companySize: "large",
};

describe("G-4 엔진 통합 — evaluateUnlistedStockV2", () => {
  it("AN-7 순자산(영업권 전)이 +319,416,803 늘어난다", () => {
    const base = evaluateUnlistedStockV2({
      ...GOLF,
      netAssetValueRaw: { ...GOLF.netAssetValueRaw, evaluationDeltaRows: [{ ...DEEMED_ROW, valuationMethod: "manual", evaluationAmount: 1_000_000_000 }] },
    });
    const pv = evaluateUnlistedStockV2({
      ...GOLF,
      netAssetValueRaw: { ...GOLF.netAssetValueRaw, evaluationDeltaRows: [DEEMED_ROW] },
    });
    expect((pv.netAssetBeforeGoodwillRaw ?? NaN) - (base.netAssetBeforeGoodwillRaw ?? NaN)).toBe(319_416_803);
  });

  it("AN-8 평가기준일 2010-02-17이면 계산을 막는다", () => {
    expect(() =>
      evaluateUnlistedStockV2({
        ...GOLF,
        evaluationDate: new Date("2010-02-17"),
        netAssetValueRaw: { ...GOLF.netAssetValueRaw, evaluationDeltaRows: [DEEMED_ROW] },
      }),
    ).toThrow(/2010\.2\.17\. 이전/);
  });
});

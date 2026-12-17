/**
 * PR-0d anchor — 영업권 엔진 보완(계획 D-13 · D-16).
 *   GW-A  「아」 매입 무체재산권 공제(상증령 §59② 단서) — 종전에는 orchestrator가 넘기지 않아 늘 0(P-18)
 *   GW-P  §55③2호 단서 가·나목 — 2호여도 영업권 합산 · 연혁 2015.2.3.(부칙 <제26069호> 제2조)
 *   GW-S  §59② 괄호 개인사업 기간 칸 — 연혁 2020.2.11.(P-21) · 2020.2.11. 전 단서는 고지(⑧·⑫ 차단)
 * 숫자: __tests__/tax-engine/_helpers/unlisted-goodwill-pr0d.fixture.ts 머리말(손계산).
 */
import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { SECTION_55_3_2_PROVISO_NOTICE } from "@/lib/tax-engine/property-valuation/section-54-4-2-business-period";
import { PERSONAL_PERIOD_NOTICE } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { PRE2020_PROVISO_UNSUPPORTED_MESSAGE } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { goodwillBase } from "../_helpers/unlisted-goodwill-pr0d.fixture";

/** 2023-03-01 개시 · 2025-06-30 평가 → 3년 미만(2호) */
const LT3Y = { businessStartDate: "2023-03-01", evaluationDate: "2025-06-30" } as const;
/** 2010 개시 → 3년 이상(가중평균) */
const OLD = { businessStartDate: "2010-01-01", evaluationDate: "2025-06-30" } as const;

describe("GW-A 「아」 매입 무체재산권 공제 (§59② 단서 · P-18)", () => {
  it("GW-A1 가중평균 법인 — 아 84,309,007 → 자 200,000,000 · ③ 1,200,000,000 · ④ 120,000", () => {
    const r = evaluateUnlistedStockV2(goodwillBase({ ...OLD, goodwillInputs: { purchasedIntangibleNet: 84_309_007 } }));
    expect(r.goodwillCalculation.goodwillCalc).toBe(284_309_007);
    expect(r.goodwillCalculation.intangibleDeduction).toBe(84_309_007);
    expect(r.goodwillCalculation.goodwillFinal).toBe(200_000_000);
    expect(r.netAssetTotal).toBe(1_200_000_000);
    expect(r.netAssetPerShare).toBe(120_000);
  });

  it("GW-A2 아 > 사 → 자 0 (§59② 단서: 무체재산권 평가액이 크면 그 가액 — 장부가액은 이미 순자산에 있다)", () => {
    const r = evaluateUnlistedStockV2(goodwillBase({ ...OLD, goodwillInputs: { purchasedIntangibleNet: 300_000_000 } }));
    expect(r.goodwillCalculation.goodwillFinal).toBe(0);
    expect(r.netAssetTotal).toBe(1_000_000_000);
  });

  it("GW-A3 미입력 = 종전과 같다 (goodwillInputs 없음 · 빈 객체 · 아 0)", () => {
    const none = evaluateUnlistedStockV2(goodwillBase(OLD));
    for (const g of [{}, { purchasedIntangibleNet: 0 }]) {
      const r = evaluateUnlistedStockV2(goodwillBase({ ...OLD, goodwillInputs: g }));
      expect(r.netAssetTotal).toBe(none.netAssetTotal);
      expect(r.finalPerShareValue).toBe(none.finalPerShareValue);
    }
    expect(none.goodwillCalculation.goodwillFinal).toBe(284_309_007);
  });
});

describe("GW-P §55③2호 단서 가·나목 (2015.2.3.~)", () => {
  it("GW-P1 2호 + 단서 → 영업권 합산 · ④ 128,430 · 총 642,150,000 · 미반영 안내 없음", () => {
    const r = evaluateUnlistedStockV2(goodwillBase({ ...LT3Y, goodwillInputs: { section55_3_2Proviso: true } }));
    expect(r.goodwillCalculation.excludedByLaw).toBeUndefined();
    expect(r.goodwillCalculation.section55_3_2ProvisoApplied).toBe(true);
    expect(r.goodwillCalculation.goodwillFinal).toBe(284_309_007);
    expect(r.netAssetTotal).toBe(1_284_309_007);
    expect(r.netAssetPerShare).toBe(128_430);
    expect(r.finalPerShareValue).toBe(128_430); // 2호 → 순자산가치 단독(단서는 영업권만 바꾼다)
    expect(r.totalValuation).toBe(642_150_000);
    expect(r.warnings).not.toContain(SECTION_55_3_2_PROVISO_NOTICE);
  });

  it("GW-P2 단서 끔 → 종전대로 배제 · ④ 100,000 · 단서 안내", () => {
    const r = evaluateUnlistedStockV2(goodwillBase(LT3Y));
    expect(r.goodwillCalculation.excludedByLaw).toBe("lt3y");
    expect(r.netAssetPerShare).toBe(100_000);
    expect(r.warnings).toContain(SECTION_55_3_2_PROVISO_NOTICE);
  });

  it("GW-P3 연혁 — 2015-02-02 증여는 단서 없음(배제 · 안내 없음) · 2015-02-03부터 합산", () => {
    const before = evaluateUnlistedStockV2(
      goodwillBase({ businessStartDate: "2013-03-01", evaluationDate: "2015-02-02", goodwillInputs: { section55_3_2Proviso: true } }),
    );
    expect(before.goodwillCalculation.excludedByLaw).toBe("lt3y");
    expect(before.goodwillCalculation.section55_3_2ProvisoApplied).toBeUndefined();
    expect(before.warnings).not.toContain(SECTION_55_3_2_PROVISO_NOTICE);
    const on = evaluateUnlistedStockV2(
      goodwillBase({ businessStartDate: "2013-03-01", evaluationDate: "2015-02-03", goodwillInputs: { section55_3_2Proviso: true } }),
    );
    expect(on.goodwillCalculation.excludedByLaw).toBeUndefined();
    expect(on.goodwillCalculation.goodwillFinal).toBe(284_309_007);
  });

  it("GW-P4 단서 + 3호(3년 계속 결손) → 3호로 배제", () => {
    const r = evaluateUnlistedStockV2(
      goodwillBase({ ...LT3Y, continuousLoss: true, goodwillInputs: { section55_3_2Proviso: true } }),
    );
    expect(r.goodwillCalculation.excludedByLaw).toBe("continuous_loss_3y");
    expect(r.goodwillCalculation.goodwillFinal).toBe(0);
  });

  it("GW-P5 단서 + 1호(청산) → 1호로 배제 · 3년 이상 법인에 단서를 켜도 영향 없음", () => {
    const liq = evaluateUnlistedStockV2(
      goodwillBase({ ...LT3Y, reason: "liquidation", goodwillInputs: { section55_3_2Proviso: true } }),
    );
    expect(liq.goodwillCalculation.excludedByLaw).toBe("liquidation");
    const old = evaluateUnlistedStockV2(goodwillBase({ ...OLD, goodwillInputs: { section55_3_2Proviso: true } }));
    expect(old.goodwillCalculation.section55_3_2ProvisoApplied).toBeUndefined();
    expect(old.netAssetTotal).toBe(evaluateUnlistedStockV2(goodwillBase(OLD)).netAssetTotal);
  });

  it("GW-P6 단서 + 아 → 자 200,000,000 · ④ 120,000", () => {
    const r = evaluateUnlistedStockV2(
      goodwillBase({ ...LT3Y, goodwillInputs: { section55_3_2Proviso: true, purchasedIntangibleNet: 84_309_007 } }),
    );
    expect(r.goodwillCalculation.goodwillFinal).toBe(200_000_000);
    expect(r.netAssetPerShare).toBe(120_000);
  });
});

describe("GW-S §59② 괄호 개인사업 기간 칸 (2020.2.11.~ · D-16)", () => {
  /** 3년전 칸 = 개인사업 기간 1.2억 → 가 (15억 + 6억 + 1.2억) ÷ 6 = 370,000,000 · 초과이익 85,000,000
   *  사 = 77,272,727 + 70,247,933 + 63,861,758 + 58,056,143 + 52,778,312 = 322,216,873 */
  const slots = [null, null, { amount: 120_000_000 }] as [null, null, { amount: number }];

  it("GW-S1 2025-06-30 · 3년전 칸 1.2억 → 가 370,000,000 · 사 322,216,873 · 사용 칸 표시 · 확인 필요 고지", () => {
    const r = evaluateUnlistedStockV2(
      goodwillBase({ ...LT3Y, goodwillInputs: { section55_3_2Proviso: true, personalPeriodSlots: slots } }),
    );
    expect(r.goodwillCalculation.weightedAvg3y).toBe(370_000_000);
    expect(r.goodwillCalculation.goodwillCalc).toBe(322_216_873);
    expect(r.goodwillCalculation.personalPeriodSlotsUsed).toEqual([false, false, true]);
    expect(r.warnings).toContain(PERSONAL_PERIOD_NOTICE);
    // 1주당 순손익가치(⑤)는 법인 금액 그대로 — 개인 기간은 영업권 가.에만 들어간다
    const corp = evaluateUnlistedStockV2(goodwillBase({ ...LT3Y, goodwillInputs: { section55_3_2Proviso: true } }));
    expect(r.netIncomePerShare).toBe(corp.netIncomePerShare);
    expect(r.fiscalYearBreakdowns[2].finalNetIncome).toBe(0);
  });

  it("GW-S2 (P-21) 2020-02-10 증여 → 칸 무시(가 350,000,000) + 2020.2.11. 전 단서 고지 · 2020-02-11 → 칸 반영", () => {
    const at = (e: string) =>
      evaluateUnlistedStockV2(
        goodwillBase({
          businessStartDate: "2018-03-01",
          evaluationDate: e,
          goodwillInputs: { section55_3_2Proviso: true, personalPeriodSlots: slots },
        }),
      );
    const before = at("2020-02-10");
    expect(before.goodwillCalculation.weightedAvg3y).toBe(350_000_000);
    expect(before.goodwillCalculation.personalPeriodSlotsUsed).toBeUndefined();
    expect(before.warnings).toContain(PRE2020_PROVISO_UNSUPPORTED_MESSAGE);
    const after = at("2020-02-11");
    expect(after.goodwillCalculation.weightedAvg3y).toBe(370_000_000);
    expect(after.warnings).not.toContain(PRE2020_PROVISO_UNSUPPORTED_MESSAGE);
  });

  it("GW-S3 단서를 끄면 칸이 남아 있어도 무시 · 금액 없는 칸({})은 법인 금액(⑧·⑫가 막는다)", () => {
    const off = evaluateUnlistedStockV2(goodwillBase({ ...OLD, goodwillInputs: { personalPeriodSlots: slots } }));
    expect(off.goodwillCalculation.weightedAvg3y).toBe(350_000_000);
    const empty = evaluateUnlistedStockV2(
      goodwillBase({ ...LT3Y, goodwillInputs: { section55_3_2Proviso: true, personalPeriodSlots: [null, {}, null] } }),
    );
    expect(empty.goodwillCalculation.weightedAvg3y).toBe(350_000_000);
    expect(empty.goodwillCalculation.personalPeriodSlotsUsed).toBeUndefined();
  });

  it("GW-S4 음수 개인 기간(결손) — 1년전 칸 △6억 → 가 (−18억 + 6억 + 0) ÷ 6 < 0 → 0 · 영업권 0", () => {
    const r = evaluateUnlistedStockV2(
      goodwillBase({
        ...LT3Y,
        goodwillInputs: { section55_3_2Proviso: true, personalPeriodSlots: [{ amount: -600_000_000 }, null, null] },
      }),
    );
    expect(r.goodwillCalculation.weightedAvg3y).toBe(0);
    expect(r.goodwillCalculation.goodwillFinal).toBe(0);
  });
});

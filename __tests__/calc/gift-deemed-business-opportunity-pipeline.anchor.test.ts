/**
 * §45의4 사업기회 — 폼 → ④ API 변환 → ⑫ Zod → 엔진, 그리고 ⑧(화면 검증)·⑫(서버 검증)가 같은 입력을 같은 판정으로 막는가.
 */
import { describe, it, expect } from "vitest";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-prefill";

const FORM: DeemedFormState = {
  ...INITIAL_DEEMED,
  type: "business_opportunity",
  giftDate: "2024-12-31",
  boProviderRelated: true,
  boProvisionMethodMet: true,
  boDivisionProfit: "1000000000",
  boGroupRatioPct: "40",
  boDoneeRatioPct: "40",
  boCorpTaxComputed: "200000000",
  boCorpTaxCredits: "0",
  boCorpIncome: "2000000000",
};

/** ⑧ 결과와 ⑫ 결과를 함께 — 둘 다 통과하거나 둘 다 막아야 한다 */
function both(form: DeemedFormState) {
  const ui = validateDeemedInput(form);
  const z = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(form));
  return { ui, zOk: z.success };
}

describe("§45의4 파이프라인", () => {
  it("BP-1 폼 → API → Zod → 엔진 = 9억 (손계산 BO-1과 같은 값)", () => {
    expect(validateDeemedInput(FORM)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(FORM));
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.deemedGiftValue).toBe(900_000_000);
  });

  it("BP-2 ⑫가 증여시기를 strip하지 않는다 — appliedLawDate까지 도달", () => {
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(FORM));
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.appliedLawDate).toBe("2024-12-31");
  });

  it("BP-3 매출액 비율 모드 — 비율 입력이 엔진까지 간다", () => {
    const f = { ...FORM, boProfitMode: "sales_ratio" as const, boTotalOperatingProfit: "3000000000", boDivisionSales: "4000000000", boTotalSales: "12000000000" };
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(f));
    expect(calcDeemedGift(parsed.data as unknown as DeemedGiftInput).deemedGiftValue).toBe(900_000_000);
  });

  it("BP-4 배당 공제 토글을 끄면 남아 있던 배당값을 싣지 않는다", () => {
    const f = { ...FORM, boShowDividend: false, boDividendIncome: "50000000", boDistributableProfit: "1000000000" };
    expect(buildDeemedGiftInput(f)).not.toHaveProperty("dividendIncome");
  });
});

describe("§45의4 ⑧ ↔ ⑫ 같은 판정", () => {
  it.each([
    // 빈 날짜는 유형 분기 전 공통 검사가 먼저 막는다(모달 라벨이 「증여시기 — 개시사업연도 종료일」)
    ["날짜 없음", { giftDate: "" }, "증여일을 입력하세요"],
    ["시기 차단 2016.6.30.(2016.1.1. 전 시작)", { giftDate: "2016-06-30" }, "계산하지 않습니다"],
    ["매출액 비율 2017.3.10. 전", { giftDate: "2016-12-31", boProfitMode: "sales_ratio", boTotalOperatingProfit: "1", boDivisionSales: "5", boTotalSales: "10" }, "상증칙 §10의9②"],
    ["50% 보유 2017.2.7. 전", { giftDate: "2016-12-31", boProviderOwnedByBeneficiary50: true }, "확인이 필요합니다"],
    ["수증자 > 합계", { boDoneeRatioPct: "50" }, "합계 비율보다 클 수 없습니다"],
    ["합계 100% 초과", { boGroupRatioPct: "101", boDoneeRatioPct: "40" }, "100%를 넘을 수 없습니다"],
    ["간접 > 수증자 합계", { boDoneeIndirectRatioPct: "41" }, "간접보유비율이 수증자의 주식보유비율"],
    ["배당가능이익 없음", { boShowDividend: true, boDividendIncome: "50000000", boDistributableProfit: "" }, "배당가능이익"],
    [
      "부문 매출 > 전체",
      { boProfitMode: "sales_ratio", boTotalOperatingProfit: "1", boDivisionSales: "20", boTotalSales: "10" },
      "전체 매출액보다 클 수 없습니다",
    ],
  ] as const)("%s → 둘 다 막는다", (_n, patch, msg) => {
    const r = both({ ...FORM, ...(patch as Partial<DeemedFormState>) });
    expect(r.ui).toContain(msg);
    expect(r.zOk).toBe(false);
  });

  it("긍정 짝 — 기준 입력은 둘 다 통과", () => {
    expect(both(FORM)).toEqual({ ui: null, zOk: true });
  });
});

/** §45의4③ 정산 — BS-1과 같은 값(개시 2024 · 2025·2026 두 행 · 제공일 2024.3.1.) */
const yr = (endDate: string, profit: string, tax: string, income: string): DeemedFormState["boSettleYears"][number] => ({
  id: endDate,
  endDate,
  months: "12",
  divisionProfit: profit,
  totalOperatingProfit: "",
  divisionSales: "",
  totalSales: "",
  corpTaxComputed: tax,
  corpTaxCredits: "0",
  corpIncome: income,
  distributableProfit: "",
});
const SETTLE: DeemedFormState = {
  ...FORM,
  boCalcMode: "settlement",
  boProvisionDate: "2024-03-01",
  boSettleYears: [yr("2025-12-31", "800000000", "160000000", "1600000000"), yr("2026-12-31", "600000000", "120000000", "1200000000")],
  boInitialDeemedValue: "900000000",
  boInitialTaxPaid: "203700000",
  boSettleFiledOnTime: true,
};

describe("§45의4③ 정산 파이프라인", () => {
  it("BP-S1 폼 → API → Zod → 엔진 = 정산 7.2억 · 환급 52,380,000 (BS-1과 같은 값)", () => {
    expect(validateDeemedInput(SETTLE)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(SETTLE));
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.deemedGiftValue).toBe(720_000_000);
    expect(r.businessOpportunityDetail?.settlement?.refundTax).toBe(52_380_000);
  });

  it("BP-S2 당초 모드로 돌리면 남아 있던 정산 칸을 싣지 않는다", () => {
    expect(buildDeemedGiftInput({ ...SETTLE, boCalcMode: "initial" })).not.toHaveProperty("settlement");
  });

  it("BP-S4 §45의3 동시적용연도 이익 → Zod를 지나 엔진이 큰 금액(10억)으로 정산 — 추가 납부 29,100,000 (BS-7과 같은 값)", () => {
    const f = { ...SETTLE, boSettleShow453: true, boSettle453Profit: "1000000000" };
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(f));
    expect(parsed.success).toBe(true);
    const s = calcDeemedGift(parsed.data as unknown as DeemedGiftInput).businessOpportunityDetail?.settlement;
    expect(s?.appliedValue).toBe(1_000_000_000);
    expect(s?.additionalTax).toBe(29_100_000);
  });

  it("BP-S5 토글을 끄면 남아 있던 §45의3 이익을 싣지 않는다", () => {
    const body = buildDeemedGiftInput({ ...SETTLE, boSettleShow453: false, boSettle453Profit: "1000000000" }) as { settlement?: object };
    expect(body.settlement).not.toHaveProperty("concurrent45_3Profit");
  });

  it("BP-S3 정산 모드에서는 당초 배당(영 ⑤)을 싣지 않는다", () => {
    const f = { ...SETTLE, boShowDividend: true, boDividendIncome: "50000000", boDistributableProfit: "1000000000" };
    expect(buildDeemedGiftInput(f)).not.toHaveProperty("dividendIncome");
  });

  it.each([
    ["제공일 없음", { boProvisionDate: "" }, "사업기회제공일"],
    ["행 없음", { boSettleYears: [] }, "1행 이상"],
    ["정산사업연도 미달", { boSettleYears: [yr("2025-12-31", "1", "0", "0")] }, "정산사업연도는"],
    ["제공일이 개시사업연도 밖", { boProvisionDate: "2023-12-01" }, "개시사업연도"],
    ["배당가능이익 없음", { boSettleShowDividend: true, boSettleDividendIncome: "100", boDistributableProfit: "" }, "배당가능이익"],
  ] as const)("BP-S ⑧↔⑫ %s → 둘 다 막는다", (_n, patch, msg) => {
    const r = both({ ...SETTLE, ...(patch as unknown as Partial<DeemedFormState>) });
    expect(r.ui).toContain(msg);
    expect(r.zOk).toBe(false);
  });

  it("BP-S 당초 증여의제이익 — 빈칸은 ⑧만 막고(API가 0으로 보낸다) 0은 둘 다 통과한다 (재산세제과-354)", () => {
    const blank = both({ ...SETTLE, boInitialDeemedValue: "" });
    expect(blank.ui).toContain("당초 증여의제이익");
    expect(blank.zOk).toBe(true);
    expect(both({ ...SETTLE, boInitialDeemedValue: "0", boInitialTaxPaid: "0" })).toEqual({ ui: null, zOk: true });
  });

  it("BP-S 긍정 짝 — 정산 기준 입력은 둘 다 통과", () => {
    expect(both(SETTLE)).toEqual({ ui: null, zOk: true });
  });
});

describe("§45의4 → 증여세 마법사 이관 — 별지 제10호의4서식 표시용 echo", () => {
  it("BP-PF 이관 항목이 businessOpportunityDetail.form을 싣는다(증여세 결과 화면이 당초 신고 세액 칸을 채움)", () => {
    const r = calcDeemedGift(deemedGiftInputSchema.parse(buildDeemedGiftInput(FORM)) as unknown as DeemedGiftInput);
    const item = buildGiftWizardPrefill(FORM, r).giftItems?.[0];
    expect(item?.businessOpportunityDetail?.form?.fiscalYearEndDate).toBe("2024-12-31");
    expect(item?.businessOpportunityDetail?.form?.years[0].profit).toBe(1_000_000_000);
    expect(item?.aggregationExcludedClass).toBe("deemed_profit");
  });

  it("BP-DI 간접보유비율 → Zod를 지나 form echo까지(세액 계산은 합계 비율 그대로) · 빈칸이면 싣지 않는다", () => {
    const withInd = { ...FORM, boDoneeIndirectRatioPct: "4" };
    expect(both(withInd)).toEqual({ ui: null, zOk: true });
    const r = calcDeemedGift(deemedGiftInputSchema.parse(buildDeemedGiftInput(withInd)) as unknown as DeemedGiftInput);
    expect(r.businessOpportunityDetail?.form?.doneeIndirectRatio).toEqual({ numer: 400, denom: 10_000 });
    expect(r.deemedGiftValue).toBe(900_000_000);
    const item = buildGiftWizardPrefill(withInd, r).giftItems?.[0];
    expect(item?.businessOpportunityDetail?.form?.doneeIndirectRatio).toEqual({ numer: 400, denom: 10_000 });
    const blank = calcDeemedGift(deemedGiftInputSchema.parse(buildDeemedGiftInput(FORM)) as unknown as DeemedGiftInput);
    expect(blank.businessOpportunityDetail?.form?.doneeIndirectRatio).toBeUndefined();
  });
});

/** 손익 명세(부표4·부표3 ⑥⑦·⑬⑭) — 직접 입력(FORM·SETTLE)과 같은 이익이 되도록 만든 값 */
const ST = (divCost: string, divSga: string, plus = "0", minus = "0") => ({ totalCost: "1500000000", totalSga: "300000000", divisionCost: divCost, divisionSga: divSga, adjPlus: plus, adjMinus: minus });
const ST_FIELDS = {
  boProfitInputMode: "statement",
  boTotalSales: "3000000000",
  boDivisionSales: "2000000000",
  // 부문 2,000,000,000 − 800,000,000 − 180,000,000 = 1,020,000,000 · + 10,000,000 − 30,000,000 = 1,000,000,000
  boStatement: ST("800000000", "180000000", "10000000", "30000000"),
} satisfies Partial<DeemedFormState>;
const FORM_ST: DeemedFormState = { ...FORM, ...ST_FIELDS };

describe("§45의4 손익 명세 파이프라인", () => {
  it("BP-ST1 폼 → API → Zod → 엔진 = 9억(직접 입력 BP-1과 같은 값) · 남아 있던 직접 입력 이익은 싣지 않는다", () => {
    expect(validateDeemedInput(FORM_ST)).toBeNull();
    const body = buildDeemedGiftInput(FORM_ST);
    expect(body).not.toHaveProperty("divisionProfit");
    const parsed = deemedGiftInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.deemedGiftValue).toBe(900_000_000);
    expect(r.businessOpportunityDetail?.form?.years[0].statement?.adjustmentMinus).toBe(30_000_000);
  });

  it("BP-ST2 정산 행도 명세로 — 정산 7.2억 · 환급 52,380,000 (BP-S1과 같은 값)", () => {
    const row = (y: DeemedFormState["boSettleYears"][number], divSales: string, divCost: string) => ({
      ...y, divisionProfit: "", totalSales: "3000000000", divisionSales: divSales, statement: ST(divCost, "50000000"),
    });
    const form: DeemedFormState = {
      ...SETTLE,
      ...ST_FIELDS,
      boSettleYears: [row(SETTLE.boSettleYears[0], "1000000000", "150000000"), row(SETTLE.boSettleYears[1], "900000000", "250000000")],
    };
    expect(validateDeemedInput(form)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(form));
    expect(parsed.success).toBe(true);
    const r = calcDeemedGift(parsed.data as unknown as DeemedGiftInput);
    expect(r.deemedGiftValue).toBe(720_000_000);
    expect(r.businessOpportunityDetail?.settlement?.refundTax).toBe(52_380_000);
  });

  it.each([
    ["부문 매출 > 총매출", { boDivisionSales: "4000000000" }, "총매출액보다 클 수 없습니다"],
    ["총매출 0", { boTotalSales: "0", boDivisionSales: "0" }, "총매출액"],
  ] as const)("%s → ⑧·⑫ 둘 다 막는다", (_n, patch, msg) => {
    const r = both({ ...FORM_ST, ...(patch as Partial<DeemedFormState>) });
    expect(r.ui).toContain(msg);
    expect(r.zOk).toBe(false);
  });

  it("빈칸(부문 매출원가)은 ⑧만 막는다 — API는 빈칸을 0으로 보내 ⑫는 0원으로 읽는다(당초 납부세액 칸과 같은 규칙)", () => {
    const r = both({ ...FORM_ST, boStatement: ST("", "180000000") });
    expect(r.ui).toContain("부문 매출원가를 입력하세요");
    expect(r.zOk).toBe(true);
  });

  it("명세가 없는 옛 저장 정산 행 → ⑧이 막는다(빈칸으로 읽음)", () => {
    const { statement: _s, ...old } = { ...SETTLE.boSettleYears[0], statement: undefined };
    void _s;
    const form: DeemedFormState = { ...SETTLE, ...ST_FIELDS, boSettleYears: [old, SETTLE.boSettleYears[1]] };
    expect(validateDeemedInput(form)).toContain("정산 사업연도 1행의 총매출액을 입력하세요");
  });
});

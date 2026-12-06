/**
 * 과세받은 증여재산가액의 취득가액 가산·차감 — 소득세법 시행령 §163⑩1호 anchor.
 * 계획서: docs/01-plan/features/stock-163-10-taxed-gift-addback.plan.md §4·§5.1·§8
 *
 * 조건: 코스닥 대주주·비중소 · 증여 2021-07-01(1주 19,000) · 양도 2024-06-03(1주 230,000) · 10,000주.
 * 기준값(§8)은 «가감 후 취득가액을 직접 넣은» 현행 엔진 실측이다.
 */
import { describe, it, expect } from "vitest";

import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { taxedGiftBodyIssue } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { taxedGiftIssue } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { POST } from "@/app/api/calc/stock-transfer/route";

/** 직렬화 body(날짜 string) — ⑫·route와 엔진이 같은 원본을 쓴다 */
const BODY = {
  marketType: "kosdaq",
  isMajorShareholder: true,
  selfShareRatio: 0.05,
  selfMarketCap: 6_000_000_000,
  isLargestShareholderGroup: false,
  combinedShareRatio: 0.05,
  combinedMarketCap: 6_000_000_000,
  priorYearEndDate: "2023-12-31",
  isQualifyingBlockShareholder: false,
  isHeavyRealEstateForRate: false,
  isHeavyRealEstateForValuation: false,
  isSmallMediumEnterprise: false,
  isMidsizeEnterprise: false,
  isListedSmallShareholder: false,
  isVentureCompany: false,
  isKOTCTrading: false,
  isOnMarketTransaction: true,
  acquisitionDate: "2021-07-01",
  transferDate: "2024-06-03",
  shareCount: 10_000,
  totalIssuedShares: 200_000,
  acquisitionCause: "gift",
  transferPriceMode: "actual",
  transferActualInputMode: "per_share",
  perShareTransferPrice: 230_000,
  acquisitionMode: "actual",
  acquisitionActualInputMode: "per_share",
  perShareAcquisitionPrice: 19_000,
  acquiredBeforeListing: false,
  tradingHaltAtTransfer: false,
  bookLost: false,
  expenseMode: "actual",
  filingType: "preliminary",
  filingDate: "2024-08-31",
  isElectronicFiling: false,
  filingViolation: "none",
  isFraudulent: false,
  isInternationalTransaction: false,
  realEstateGroupBasicDeductionUsed: 0,
} as const;

type Body = Record<string, unknown>;
const body = (o: Body = {}): Body => ({ ...BODY, ...o });
const toInput = (b: Body): StockTransferInput =>
  coerceDates({ ...b }, [...STOCK_DATE_FIELDS, "acquisitionDate"]) as unknown as StockTransferInput;
const calc = (o: Body = {}) => calculateStockTransferTax(buildEngineInput(coerceDates(body(o), [...STOCK_DATE_FIELDS])));

const add = (amount: number, targetShares = 10_000, provision = "s41_3_5") => ({
  taxedGiftAdjustment: { provision, direction: "add", amount, targetShares },
});
const sub = (amount: number, targetShares = 10_000, provision = "s41_3_5") => ({
  taxedGiftAdjustment: { provision, direction: "subtract", amount, targetShares },
});

/** §35 저가양수 자동 가산(매매 · 장외 · 과세받음) — 시가 1,000,000,000, 대가 190,000,000 → 가산 510,000,000 */
const AUTO_S35 = {
  acquisitionCause: "purchase",
  rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes",
  rpAcqVenue: "otc",
  rpAcqMarketValue: 1_000_000_000,
  rpAcqGiftTaxed: "yes",
};

const parse = (b: Body) => addStockRefines(stockTransferInputSchema).safeParse(b);
const issuePaths = (b: Body): string[] => {
  const p = parse(b);
  return p.success ? [] : p.error.issues.map((i) => i.path.join("."));
};

async function post(payload: unknown) {
  const res = await POST(
    new Request("http://localhost/api/calc/stock-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.163.10.1" },
      body: JSON.stringify(payload),
    }) as never,
  );
  return { status: res.status, json: await res.json() };
}

describe("§163⑩1호 — 과세받은 증여재산가액 가산·차감 (계획서 §8)", () => {
  it("[A1] 칸 끔 — 종전 그대로", () => {
    const r = calc();
    expect(r.acquisitionPrice).toBe(190_000_000);
    expect(r.calculatedTax).toBe(511_875_000);
    expect(r.localIncomeTax).toBe(51_187_500);
    expect(r.taxedGiftAdjustmentDetail).toBeUndefined();
    expect(r.appliedRules).not.toContain("§163⑩1호증여재산가액가감");
  });

  it("[A2] 가산 1,510,000,000 · 대상 10,000 → 취득가액 1,700,000,000", () => {
    const r = calc(add(1_510_000_000));
    expect(r.taxedGiftAdjustmentDetail).toEqual({
      provision: "s41_3_5",
      direction: "add",
      amount: 1_510_000_000,
      targetShares: 10_000,
      soldShares: 10_000,
      signedDelta: 1_510_000_000,
      acquisitionBefore: 190_000_000,
      acquisitionAfter: 1_700_000_000,
    });
    expect(r.acquisitionPrice).toBe(1_700_000_000);
    expect(r.ownAcquisitionPrice).toBe(1_700_000_000);
    expect(r.calculatedTax).toBe(134_375_000);
    expect(r.localIncomeTax).toBe(13_437_500);
    expect(r.appliedRules).toContain("§163⑩1호증여재산가액가감");
  });

  it("[A3] 일부 양도 4,000주 → 취득가액 680,000,000", () => {
    expect(calc({ shareCount: 4_000 }).calculatedTax).toBe(195_375_000);
    const r = calc({ shareCount: 4_000, ...add(1_510_000_000) });
    expect(r.taxedGiftAdjustmentDetail?.signedDelta).toBe(604_000_000);
    expect(r.acquisitionPrice).toBe(680_000_000);
    expect(r.calculatedTax).toBe(47_500_000);
    expect(r.localIncomeTax).toBe(4_750_000);
  });

  it("[A4] 차감 50,000,000 → 140,000,000", () => {
    const r = calc(sub(50_000_000));
    expect(r.taxedGiftAdjustmentDetail?.signedDelta).toBe(-50_000_000);
    expect(r.acquisitionPrice).toBe(140_000_000);
    expect(r.calculatedTax).toBe(524_375_000);
    expect(r.localIncomeTax).toBe(52_437_500);
  });

  it("[A5] 원 미만 절사 — 100,000,000 × 10,000 ÷ 30,000 = 33,333,333", () => {
    const r = calc(add(100_000_000, 30_000));
    expect(r.taxedGiftAdjustmentDetail?.signedDelta).toBe(33_333_333);
    expect(r.acquisitionPrice).toBe(223_333_333);
    expect(r.calculatedTax).toBe(503_541_660);
    expect(r.localIncomeTax).toBe(50_354_160);
  });

  it("[A5-차감] 절사 후 부호 — 33,333,333을 뺀다", () => {
    const r = calc(sub(100_000_000, 30_000));
    expect(r.taxedGiftAdjustmentDetail?.signedDelta).toBe(-33_333_333);
    expect(r.acquisitionPrice).toBe(156_666_667);
  });

  it("[A6] 차감 190,000,000 → 취득가액 0 허용", () => {
    const r = calc(sub(190_000_000));
    expect(r.acquisitionPrice).toBe(0);
    expect(r.calculatedTax).toBe(559_375_000);
    expect(r.localIncomeTax).toBe(55_937_500);
  });

  it("[A7] 차감 200,000,000 → 차단 (0으로 자르지 않는다)", () => {
    expect(() => calc(sub(200_000_000))).toThrow(/0보다 작습니다/);
    expect(issuePaths(body(sub(200_000_000)))).toContain("taxedGiftAdjustment.amount");
  });

  it("[A8] 원인 매매 + 가산 → 1,700,000,000", () => {
    const r = calc({ acquisitionCause: "purchase", ...add(1_510_000_000) });
    expect(r.acquisitionPrice).toBe(1_700_000_000);
    expect(r.calculatedTax).toBe(134_375_000);
  });

  it("[A8-총액] 취득가액 합계 입력도 같은 가산", () => {
    const r = calc({ acquisitionActualInputMode: "total", perShareAcquisitionPrice: undefined, acquisitionTotalPrice: 190_000_000, ...add(1_510_000_000) });
    expect(r.acquisitionPrice).toBe(1_700_000_000);
  });

  it("[A8-유상증자] 폼 원인 rights_issue(엔진 매매)는 허용", () => {
    const b = body({ acquisitionCause: "purchase", acquisitionCauseDetail: "rights_issue", ...add(1_510_000_000) });
    expect(parse(b).success).toBe(true);
    expect(taxedGiftBodyIssue(b)).toBeNull();
  });
});

describe("§4.2 차단 — 조용히 무시하지 않는다 (엔진 throw + ⑫ 400)", () => {
  const G = add(1_000_000);
  const LOTS = {
    acquisitionCause: "purchase",
    acquisitionActualInputMode: "lots",
    costAllocationMethod: "fifo",
    acquisitionLots: [{ id: "a", acquisitionDate: "2021-07-01", shareCount: 10_000, perShareAcquisitionPrice: 19_000, acquisitionCause: "purchase" }],
    transferLots: [{ id: "t", transferDate: "2024-06-03", shareCount: 10_000, perShareTransferPrice: 230_000 }],
  };
  const CARRY_ELIGIBLE = {
    acquisitionCause: "carryover_gift",
    acquisitionDate: "2025-03-01",
    transferDate: "2025-09-01",
    priorYearEndDate: "2024-12-31",
    filingDate: "2026-02-28",
    donorAcquisitionDate: "2010-01-01",
    donorRelation: "lineal",
    donorAcquisitionPrice: 5_000,
  };
  const CARRY_INELIGIBLE = { ...CARRY_ELIGIBLE, acquisitionDate: "2021-07-01", transferDate: "2024-06-03", priorYearEndDate: "2023-12-31", filingDate: "2024-08-31" };

  const rows: Array<[string, Body, RegExp]> = [
    ["환산", { acquisitionMode: "estimated", expenseMode: "estimated", transferDatePriceAvg1Month: 200_000, acquisitionDatePriceAvg1Month: 19_000 }, /실지거래가액/],
    ["매매사례", { acquisitionCause: "purchase", acquisitionMode: "sale_case", expenseMode: "estimated", marketType: "unlisted", acquisitionMarketSamplePrice: 19_000, acquisitionMarketSampleDate: "2021-07-01", acquisitionYearNetIncomePerShare: 10_000, acquisitionYearNetAssetPerShare: 10_000 }, /실지거래가액/],
    // 액면가(`face_value`)는 ⑨ enum에 없어 API로는 오지 않는다 — 엔진 직접 호출 축(아래에서 따로 단언)
    ["액면가", { acquisitionCause: "purchase", acquisitionMode: "face_value", expenseMode: "estimated", marketType: "unlisted", bookLost: true, faceValuePerShare: 5_000, transferYearNetIncomePerShare: 10_000, transferYearNetAssetPerShare: 10_000 }, /실지거래가액/],
    ["의제취득일 전 매수", { marketType: "unlisted", acquisitionCause: "purchase", acquisitionDate: "1980-05-01", perShareAcquisitionPrice: 10_000 }, /의제취득일 전/],
    ["분할 매수·양도(lot)", LOTS, /일자별 다건/],
    ["이동평균", { ...LOTS, costAllocationMethod: "moving_avg" }, /일자별 다건/],
    ["lots-only", { ...LOTS, transferLots: undefined, costAllocationMethod: undefined }, /일자별 다건/],
    ["이월과세(적용 대상)", CARRY_ELIGIBLE, /이월과세/],
    ["이월과세(요건 미충족)", CARRY_INELIGIBLE, /이월과세/],
    ["가업상속공제 자산", { acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01", familyBusinessInheritance: { decedentAcquisitionPricePerShare: 5_000, fbRateBasis: { kind: "deduction_ratio", deductionAmount: 500_000_000, businessEstateValue: 1_000_000_000 } } }, /가업상속|상속·합병분할·무상주/],
    ["자본조정", { capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: "2022-01-03", ratio: 0.1 }] }, /무상증자·무상감자/],
    ["부담부증여 양도", { transferActualInputMode: "total", transferTotalPrice: 1_000_000_000, burdenedGiftValuationAmount: 2_300_000_000 }, /부담부증여/],
    ["상속", { acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01" }, /상속·합병분할·무상주/],
    ["합병·분할", { acquisitionCause: "merger_split", preMergerAcquisitionDate: "2015-01-01" }, /상속·합병분할·무상주/],
  ];

  it.each(rows)("[차단] %s", (_name, o, message) => {
    // 같은 입력이 가감 없이는 계산된다 — 차단 사유가 이 칸임을 못 박는다
    expect(() => calc(o)).not.toThrow();
    expect(() => calc({ ...o, ...G })).toThrow(message);
    const b = body({ ...o, ...G });
    expect(taxedGiftBodyIssue(b)?.path).toBe("taxedGiftAdjustment");
    if (o.acquisitionMode === "face_value") expect(parse(b).success).toBe(false);
    else expect(issuePaths(b)).toContain("taxedGiftAdjustment");
  });

  it("[차단] 과세 무상주 — 엔진은 매매로 받으므로 ⑫(acquisitionCauseDetail)가 막는다", () => {
    const b = body({ acquisitionCause: "purchase", acquisitionCauseDetail: "bonus_taxed", ...G });
    expect(issuePaths(b)).toContain("taxedGiftAdjustment");
    expect(taxedGiftBodyIssue(b)?.message).toMatch(/무상주/);
  });

  it("[차단] 대상 주식수 < 양도 주식수", () => {
    expect(() => calc(add(1_000_000, 9_999))).toThrow(/과세 대상 주식수보다 많습니다/);
    expect(issuePaths(body(add(1_000_000, 9_999)))).toContain("taxedGiftAdjustment.targetShares");
  });

  it("[차단] 값 — 조문 미선택·금액 0·대상 주식수 0 (자동으로 채우지 않는다)", () => {
    const f = {
      marketType: "kosdaq", acquisitionMode: "actual", acquisitionCause: "gift", hasLots: false, isPreDeemedPurchase: false,
      isFamilyBusiness: false, hasCapitalAdjustments: false, isBurdenedGift: false, shareCount: 10, autoS35Applied: false,
    };
    expect(taxedGiftIssue({ ...f, direction: "add", amount: 1, targetShares: 10 })?.path).toBe("taxedGiftAdjustment.provision");
    expect(taxedGiftIssue({ ...f, provision: "other", amount: 0, targetShares: 10 })?.path).toBe("taxedGiftAdjustment.amount");
    expect(taxedGiftIssue({ ...f, provision: "other", amount: 1 })?.path).toBe("taxedGiftAdjustment.targetShares");
    expect(taxedGiftIssue({ ...f, provision: "other", amount: 1, targetShares: 10 })).toBeNull();
    expect(taxedGiftIssue({ ...f, marketType: "foreign_stock", provision: "other", amount: 1, targetShares: 10 })?.code).toBe("market");
  });

  it("[차단] §35 자동 가산 + 조문 「§35」 → 중복", () => {
    const o = { ...AUTO_S35, ...add(1_000_000_000, 10_000, "s35") };
    expect(() => calc(o)).toThrow(/두 번/);
    expect(issuePaths(body(o))).toContain("taxedGiftAdjustment.provision");
  });

  it("[차단] §35 자동 가산이 없으면 조문 「§35」 직접 입력 허용", () => {
    expect(calc(add(1_510_000_000, 10_000, "s35")).acquisitionPrice).toBe(1_700_000_000);
  });
});

describe("합산 — §35 자동 · §45의3 증여의제이익과 함께", () => {
  it("[합산-§35] 자동 510,000,000 + §41의3 1,000,000,000 → 1,700,000,000", () => {
    const r = calc({ ...AUTO_S35, ...add(1_000_000_000) });
    expect(r.relatedPartyPriceAdjustment?.purchase?.applied).toBe(true);
    expect(r.taxedGiftAdjustmentDetail?.acquisitionBefore).toBe(700_000_000);
    expect(r.acquisitionPrice).toBe(1_700_000_000);
    expect(r.calculatedTax).toBe(134_375_000);
    expect(parse(body({ ...AUTO_S35, ...add(1_000_000_000) })).success).toBe(true);
  });

  it("[합산-453] 증여의제이익 100,000,000 + 본 가산 1,410,000,000 → 1,700,000,000", () => {
    const o = { acquisitionCause: "purchase", deemedProfit453: 100_000_000, deemedProfit453HeldShares: 10_000, ...add(1_410_000_000) };
    const r = calc(o);
    expect(r.taxedGiftAdjustmentDetail?.acquisitionBefore).toBe(290_000_000);
    expect(r.acquisitionPrice).toBe(1_700_000_000);
  });

  it("[합산-음수 판정] 최종 취득가액 기준 — 453 가산 후 290,000,000까지 차감 가능", () => {
    const o = { acquisitionCause: "purchase", deemedProfit453: 100_000_000, deemedProfit453HeldShares: 10_000 };
    expect(calc({ ...o, ...sub(290_000_000) }).acquisitionPrice).toBe(0);
    expect(parse(body({ ...o, ...sub(290_000_000) })).success).toBe(true);
    expect(() => calc({ ...o, ...sub(290_000_001) })).toThrow(/0보다 작습니다/);
    expect(issuePaths(body({ ...o, ...sub(290_000_001) }))).toContain("taxedGiftAdjustment.amount");
  });
});

describe("비과세", () => {
  it("[K-OTC] 조기반환은 반영하지 않았음을 고지", () => {
    const o = { marketType: "unlisted", isKOTCTrading: true, isVentureCompany: true, isMajorShareholder: false, selfShareRatio: 0, selfMarketCap: 0, combinedShareRatio: 0, combinedMarketCap: 0 };
    const r = calc({ ...o, ...add(1_000_000) });
    expect(r.exemptReason).toBe("kotc_venture");
    expect(r.finalTax).toBe(0);
    expect(r.taxedGiftAdjustmentDetail).toBeUndefined();
    expect(r.warnings.join(" ")).toMatch(/비과세 대상이라 과세받은 증여재산가액/);
  });

  it("[장내 비대주주] echo 유지 · 결정세액 0", () => {
    const r = calc({ isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 100_000_000, combinedShareRatio: 0.001, combinedMarketCap: 100_000_000, ...add(1_510_000_000) });
    expect(r.isExempt).toBe(true);
    expect(r.taxedGiftAdjustmentDetail?.acquisitionAfter).toBe(1_700_000_000);
    expect(r.finalTax).toBe(0);
  });
});

describe("파이프라인 ⑫ → ⑭ → 엔진", () => {
  it("[P1] ⑫ 통과 · direction 생략은 가산(3중 패턴 default)", () => {
    const parsed = parse(body({ taxedGiftAdjustment: { provision: "s41_3_5", amount: 1_510_000_000, targetShares: 10_000 } }));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const input = buildEngineInput(coerceDates(parsed.data as Body, [...STOCK_DATE_FIELDS]));
    expect(input.taxedGiftAdjustment).toEqual({ provision: "s41_3_5", direction: "add", amount: 1_510_000_000, targetShares: 10_000 });
    expect(calculateStockTransferTax(input).acquisitionPrice).toBe(1_700_000_000);
  });

  it("[P1-엔진 default] 엔진 직접 호출의 direction 생략도 가산", () => {
    const r = calculateStockTransferTax(
      toInput(body({ taxedGiftAdjustment: { provision: "s41_3_5", amount: 1_510_000_000, targetShares: 10_000 } })),
    );
    expect(r.acquisitionPrice).toBe(1_700_000_000);
  });

  it("[P2] 단건 route", async () => {
    const { status, json } = await post(body(add(1_510_000_000)));
    expect(status).toBe(200);
    expect(json.result.acquisitionPrice).toBe(1_700_000_000);
    expect(json.result.calculatedTax).toBe(134_375_000);
  });

  it("[P3] 다종목 합산 — 종목별 입력이 반영된다", async () => {
    const { status, json } = await post({ items: [body(add(1_510_000_000)), body()], deductionMode: "aggregate" });
    expect(status).toBe(200);
    expect(json.result.items[0].taxedGiftAdjustmentDetail.signedDelta).toBe(1_510_000_000);
    expect(json.result.items[0].acquisitionPrice).toBe(1_700_000_000);
    expect(json.result.items[1].taxedGiftAdjustmentDetail).toBeUndefined();
    expect(json.result.items[1].acquisitionPrice).toBe(190_000_000);
  });

  it("[P4] 국외주식·국외전출세 요청에 키가 오면 거부 (조용한 strip 금지)", async () => {
    for (const marketType of ["foreign_stock", "exit_tax"]) {
      const { status, json } = await post({ marketType, ...add(1_000_000) });
      expect(status).toBe(400);
      expect(json.issues[0].path).toEqual(["taxedGiftAdjustment"]);
      expect(json.issues[0].message).toMatch(/§163⑩1호.*국내 주식/);
    }
    const agg = await post({ items: [body(), { marketType: "foreign_stock", ...add(1_000_000) }] });
    expect(agg.status).toBe(400);
    expect(agg.json.issues[0].path).toEqual(["items", 1, "taxedGiftAdjustment"]);
  });
});

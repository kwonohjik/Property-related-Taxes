/**
 * SV-A5 (2026-12-08 주식 평가 후속 형제 리뷰) — 주식 감정가액을 §60② 시가로 쓰던 직접 API 경로.
 *
 * 상증령 §49①2호: 「해당 재산(법 제63조제1항제1호 및 제65조제2항에 따른 재산을 제외한다)에 대하여 … 감정가액」 —
 * 주식(상장·비상장, 법 §63①1호)의 감정가액은 시가로 보지 않는다(KoreanLaw 현행 본문 2026-12-09 실독).
 * 괄호는 대통령령 제15971호(1998.12.31.)로 들어왔고 부칙 §2 「이 영 시행후 최초로 상속이 개시되거나 증여하는 분부터」
 * (1999.1.1. 시행, MST 60446) — 1997·1998 상속개시분은 종전(감정가액 인정).
 *
 * 화면에는 주식 감정가액 칸이 없고 카테고리 변경 창에서 주식을 고를 수 없어 API 전용이다. ⑫에서 막는다.
 */
import { describe, expect, it } from "vitest";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { stockAppraisalNotMarketValue } from "@/lib/tax-engine/property-valuation/stock-market-value-premium";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
const listed = (extra: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "ls", category: "listed_stock", name: "상장전자",
    listedStockAvgPrice: 50_000, listedStockShares: 1_000, ...extra,
  }) as EstateItem;
const simpleUnlisted = (extra: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "us", category: "unlisted_stock", name: "비상장", unlistedValuationMode: "simple",
    unlistedStockData: {
      totalShares: 10_000, ownedShares: 1_000, netAssetValue: 1_000_000_000,
      weightedNetIncome: 100_000_000, capitalizationRate: 0.1,
    },
    ...extra,
  }) as unknown as EstateItem;
const inh = (item: EstateItem, deathDate: string) => ({
  decedentType: "resident", deathDate, estateItems: [item],
  debts: 0, preGiftsWithin10Years: [], heirs: [H], deductionInput: { heirs: [H] }, creditInput: { isFiledOnTime: true },
});
const appraisalIssue = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  !r.success && r.error!.issues.some((i) => i.path.at(-1) === "appraisedValue");

describe("SV-A5 기준선 — 엔진은 주식 감정가액을 시가로 쓴다(⑫가 막는 이유)", () => {
  it("상장주식 + 감정가액 80,000,000 → 평가액 80,000,000 (종가평균 × 주식수 50,000,000 대신)", () => {
    const [r] = evaluateAllEstateItems([listed({ appraisedValue: 80_000_000 })], "2025-03-01");
    expect(r.valuatedAmount).toBe(80_000_000);
    const [base] = evaluateAllEstateItems([listed()], "2025-03-01");
    expect(base.valuatedAmount).toBe(50_000_000);
  });
});

describe("SV-A5 술어 — 1999.1.1. 이후 상속개시·증여분 + 상장·간편 비상장 + 감정가액 > 0", () => {
  it("연혁 경계", () => {
    const it80 = listed({ appraisedValue: 80_000_000 });
    expect(stockAppraisalNotMarketValue(it80, "1998-12-31")).toBe(false);
    expect(stockAppraisalNotMarketValue(it80, "1999-01-01")).toBe(true);
    expect(stockAppraisalNotMarketValue(it80, "2025-03-01")).toBe(true);
  });
  it("감정가액 없음·0 · 주식 아님 → 해당 없음", () => {
    expect(stockAppraisalNotMarketValue(listed(), "2025-03-01")).toBe(false);
    expect(stockAppraisalNotMarketValue(listed({ appraisedValue: 0 }), "2025-03-01")).toBe(false);
    const land = { id: "l", category: "real_estate_land", name: "토지", appraisedValue: 1 } as EstateItem;
    expect(stockAppraisalNotMarketValue(land, "2025-03-01")).toBe(false);
  });
  it("간편평가 비상장도 대상", () => {
    expect(stockAppraisalNotMarketValue(simpleUnlisted({ appraisedValue: 1 }), "2025-03-01")).toBe(true);
  });
});

describe("SV-A5 ⑫ — 상속·증여 루트 스키마", () => {
  it("상속: 2025 상속개시 + 상장주식 감정가액 → 400(appraisedValue 경로)", () => {
    const r = inheritanceTaxInputSchema.safeParse(inh(listed({ appraisedValue: 80_000_000 }), "2025-03-01"));
    expect(appraisalIssue(r)).toBe(true);
  });
  // 1998은 상속 하한(2016.1.1.) 전이라 요청은 400 — 감정가액 사유로는 막지 않는 것만 본다
  it("상속: 1998 상속개시분은 종전 규정이라 감정가액 오류 없음(하한 오류만)", () => {
    const r = inheritanceTaxInputSchema.safeParse(inh(listed({ appraisedValue: 80_000_000 }), "1998-06-01"));
    expect(r.success ? [] : r.error.issues.map((i) => i.path.join("."))).toEqual(["deathDate"]);
  });
  it("상속: 감정가액 없는 상장주식 → 감정가액 오류 없음", () => {
    expect(appraisalIssue(inheritanceTaxInputSchema.safeParse(inh(listed(), "2025-03-01")))).toBe(false);
  });
  it("상속: 간편평가 비상장 + 감정가액 → 400", () => {
    const r = inheritanceTaxInputSchema.safeParse(inh(simpleUnlisted({ appraisedValue: 1_000 }), "2025-03-01"));
    expect(appraisalIssue(r)).toBe(true);
  });
  it("증여: 상장주식 감정가액 → 400 · 감정가액 없으면 통과(④ 변환 본문)", () => {
    const body = (item: EstateItem) =>
      JSON.parse(JSON.stringify(buildGiftTaxInput({ ...INITIAL_FORM, giftDate: "2025-03-01", donor: "father", stockItems: [item] })));
    expect(appraisalIssue(giftSimultaneousRequestSchema.safeParse(body(listed({ appraisedValue: 80_000_000 }))))).toBe(true);
    expect(giftSimultaneousRequestSchema.safeParse(body(listed())).success).toBe(true);
  });
});

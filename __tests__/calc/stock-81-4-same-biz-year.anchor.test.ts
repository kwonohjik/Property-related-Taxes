/**
 * 소칙 §81④1호 «동일한 사업연도 내에 취득하여 양도» — 보유월수 12개월 초과면 월할 가산 토글은 적용될 수 없다
 *
 * 리뷰 `docs/review/unlisted-stock-valuation-review-2026-11-28.md` 「U-16」 남은 한계(probe P2b).
 *
 * 소칙 §81④: 1호 「해당 법인의 동일한 사업연도 내에 취득하여 양도하는 경우」만 보정식, 2호 「제1호 외의 경우에는
 * 해당 양도자산의 기준시가」. 「1개월 미만의 월수는 1개월로 본다」. 법인세법 §6① 단서 「그 기간은 1년을 초과하지
 * 못한다」 ⇒ 같은 사업연도 안의 취득→양도는 보유월수(절상)가 12를 넘을 수 없다. 기준은 «직전사업연도 월수»가 아니라
 * 12다(짧은 최초 사업연도 뒤의 8개월 보유를 막지 않기 위해). 영 §165⑤ 후단은 §165⑨를 «준용»하므로 취득 후 상장
 * 경로의 보유월수는 취득일→상장일이다(엔진 `calcAccrualMonths(acquisitionDate, listingDate)`).
 *
 * 수정 전 실측(토글 ON · 전전연도 채움 · ⑧·⑫ 통과):
 *   주식양도 비상장  2015-03-02 → 2025-06-02 · 보유 123 · 170,000 → 887,500 · 취득가액 1,149,295,774 · 결정세액 1,193,651,050
 *   증여 부담부(GB-a′ 픽스처) 2015-03-02 → 2025-06-02 · 보유 123 · 170,000 → 887,500 · 취득가액 191,549,295 · 결정세액 160,510,140
 *   증여 부담부(probe P2b)   2015-03-02 → 2025-06-02 · 보유 123 · 200,000 → 712,500 · 취득가액 280,701,754 · 결정세액 142,559,640
 *   취득 후 상장     2022-01-10 → 상장 2023-05-02 · 보유 16 · 분모 4,000 → 6,133 · 1주당 13,044 · 취득가액 15,652,800 · 결정세액 2,343,350
 * 수정 후(= §81④2호): 6,000,000,000 · 0 / 1,000,000,000 · 0 / 1,000,000,000 · 0 / 20,000 · 24,000,000 · 660,000
 *
 *   B-0   isBeyondSameBizYear 경계 — 12 = 효력(정확히 12 · 절상으로 12) / 13 = 무효 / 날짜 공란 = 판정 안 함
 *   ST-a  주식양도 보유 123 → ⑤ 숨김 · ⑧ 0 · ④ false·미전송 · ⑫ 통과 · 엔진 보정 없음
 *   ST-b  경계 12(2024-06-02·06-03) → 종전대로 1호 보정 240,000 · 4,250,000,000 · 418,475,000
 *   ST-c  13(2024-06-01 — 12개월 + 1일 절상 · 2024-05-02 정확히 13) → 무효
 *   ST-d  직접 API 토글 true + 보유 123(전전연도 있음·없음) → ⑫ 통과 · 엔진 2호 + warning
 *   GB-a~d 증여 부담부(취득일·증여일) 같은 술어
 *   PL-a~d 취득 후 상장(취득일·상장일) 같은 술어 · 결산서 모드 ④도 토글 미전송
 */

import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep2Domestic } from "@/lib/calc/stock-transfer-tax-validate-step2";
import { stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { toDate } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { isBeyondSameBizYear } from "@/lib/tax-engine/stock-transfer/apply-81-4-accrual";
import { calcAccrualMonths } from "@/lib/tax-engine/stock-transfer/apply-81-4-accrual";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { isUnlistedSection165_9SameStdPrice } from "@/lib/calc/stock-transfer-81-4-accrual";
import { isPostListingAccrualToggleVisible } from "@/lib/calc/stock-transfer-81-4-accrual";
import { buildGiftStockBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { toUnlistedBlockForm } from "@/lib/calc/gift-burdened-stock-unlisted";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { BurdenedGiftStockTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";

const PRE_PRIOR = ["prePriorYearNetIncomePerShare", "prePriorYearNetAssetPerShare"];
const BEYOND_WARNING = "사업연도 상한 12개월(법인세법 §6① 단서)을 넘어";

function runBody(body: Record<string, unknown>) {
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(body);
  if (!parsed.success) return { issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const coerced = coerceDates(parsed.data as Record<string, unknown>, [...STOCK_DATE_FIELDS]);
  return { issues: [] as string[], r: calculateStockTransferTax(buildEngineInput(coerced)) };
}
function run(f: StockTransferFormData) {
  const step2 = validateStep2Domestic(f).filter((e) => e.severity === "error").map((e) => e.field);
  const body = buildStockTransferApiBody(f) as Record<string, unknown>;
  return { step2, body, ...runBody(body) };
}

describe("B-0: isBeyondSameBizYear — 보유월수(calcAccrualMonths 절상) > 12", () => {
  const d = (s: string) => toDate(s, "probe");
  it.each([
    ["2025-01-01", "2025-12-31", 12, false],
    ["2024-06-02", "2025-06-02", 12, false], // 정확히 12개월
    ["2024-06-03", "2025-06-02", 12, false], // 11개월 + 끝수 → 절상 12
    ["2024-06-01", "2025-06-02", 13, true], // 12개월 + 1일 → 절상 13
    ["2024-05-02", "2025-06-02", 13, true], // 정확히 13개월
    ["2015-03-02", "2025-06-02", 123, true],
  ])("%s → %s : 보유 %i개월 → 무효 %s", (a, b, months, beyond) => {
    expect(calcAccrualMonths(d(a), d(b))).toBe(months);
    expect(isBeyondSameBizYear(d(a), d(b))).toBe(beyond);
  });
  it("날짜가 하나라도 없으면 판정하지 않는다(종전 동작)", () => {
    expect(isBeyondSameBizYear(undefined, d("2025-06-02"))).toBe(false);
    expect(isBeyondSameBizYear(d("2015-03-02"), undefined)).toBe(false);
  });
});

// ── 주식양도 비상장 간이(영 §165⑨) — 양도·취득 150,000 / 200,000 → 170,000 · 전전연도 100,000 / 100,000 → 100,000
function unlisted(acquisitionDate: string, o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "동일사업연도법인",
    marketType: "unlisted",
    isMajorShareholder: true,
    selfShareRatio: "20",
    selfMarketCap: "0",
    combinedShareRatio: "0", combinedMarketCap: "0",
    totalIssuedShares: "40000",
    priorYearEndDate: "2024-12-31",
    acquisitionDate,
    transferDate: "2025-06-02",
    shareCount: "8000",
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: "6000000000",
    acquisitionMode: "estimated",
    unlistedValuationMode: "simple",
    transferYearNetIncomePerShare: "150000",
    transferYearNetAssetPerShare: "200000",
    acquisitionYearNetIncomePerShare: "150000",
    acquisitionYearNetAssetPerShare: "200000",
    unlistedSameBizYearToggle: true,
    prePriorYearNetIncomePerShare: "100000",
    prePriorYearNetAssetPerShare: "100000",
    filingType: "preliminary",
    filingDate: "2025-08-31",
    ...o,
  } as StockTransferFormData;
}

describe("ST: 주식양도 비상장 — 화면 폼 → ⑤ → ⑧ → ④ → ⑫ → 엔진", () => {
  it("ST-a 보유 123개월 + 토글 ON + 전전연도 공란 → 토글 숨김 · ⑧ 0 · ④ false·미전송 · ⑫ 통과 · 보정 없음", () => {
    const f = unlisted("2015-03-02", { prePriorYearNetIncomePerShare: "", prePriorYearNetAssetPerShare: "" });
    expect(f.unlistedSameBizYearToggle).toBe(true); // 저장값은 지우지 않는다 — 읽는 쪽이 무시
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(false);
    const out = run(f);
    expect(out.step2).toEqual([]); // 수정 전: 전전연도 2칸 error
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
  });

  it("ST-a′ 보유 123개월 + 전전연도 채움 → ④ 미전송 · 엔진 2호 6,000,000,000 · 0 (수정 전 887,500 · 1,149,295,774 · 1,193,651,050)", () => {
    const out = run(unlisted("2015-03-02"));
    expect(out.step2).toEqual([]);
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    for (const k of [...PRE_PRIOR, "priorBizYearMonths"]) expect(out.body).not.toHaveProperty(k);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
    expect(out.r?.acquisitionPrice).toBe(6_000_000_000);
    expect(out.r?.determinedTax).toBe(0);
  });

  it.each(["2024-06-02", "2024-06-03"])("ST-b 경계 12개월(취득 %s) → 토글 노출 · 1호 보정 240,000 · 4,250,000,000 · 418,475,000", (acq) => {
    const f = unlisted(acq);
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(true);
    const out = run(f);
    expect(out.step2).toEqual([]);
    expect(out.body).toMatchObject({ unlistedSameBizYearToggle: true, prePriorYearNetIncomePerShare: 100_000, prePriorYearNetAssetPerShare: 100_000 });
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toEqual({
      prior: 170_000,
      prePrior: 100_000,
      holdingMonths: 12,
      priorBizYearMonths: 12,
      adjusted: 240_000, // 170,000 + (170,000 − 100,000) × 12 / 12
    });
    expect(out.r?.acquisitionPrice).toBe(4_250_000_000); // 6,000,000,000 × 170,000 / 240,000
    expect(out.r?.determinedTax).toBe(418_475_000);
  });

  it("ST-b′ 경계 12개월 + 전전연도 공란 → ⑧ error 2 · ⑫ issue 2 (효력 있는 토글은 여전히 막는다)", () => {
    const out = run(unlisted("2024-06-02", { prePriorYearNetIncomePerShare: "", prePriorYearNetAssetPerShare: "" }));
    expect(out.step2).toEqual(PRE_PRIOR);
    expect(out.issues).toEqual(PRE_PRIOR);
  });

  it.each(["2024-06-01", "2024-05-02"])("ST-c 13개월(취득 %s) → 토글 숨김 · ④ 미전송 · 보정 없음", (acq) => {
    const f = unlisted(acq, { prePriorYearNetIncomePerShare: "", prePriorYearNetAssetPerShare: "" });
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(false);
    const out = run(f);
    expect(out.step2).toEqual([]);
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
    expect(out.r?.acquisitionPrice).toBe(6_000_000_000);
  });

  it("ST-d 직접 API — 토글 true + 보유 123 → ⑫ 통과(전전연도 없어도) · 엔진 2호 + warning", () => {
    const base = buildStockTransferApiBody(unlisted("2015-03-02")) as Record<string, unknown>;
    const withPre = runBody({ ...base, unlistedSameBizYearToggle: true, prePriorYearNetIncomePerShare: 100_000, prePriorYearNetAssetPerShare: 100_000 });
    expect(withPre.issues).toEqual([]);
    expect(withPre.r?.valuationDetail?.section1659Detail).toBeUndefined();
    expect(withPre.r?.acquisitionPrice).toBe(6_000_000_000);
    expect(withPre.r?.determinedTax).toBe(0);
    const w = withPre.r?.warnings ?? [];
    expect(w.some((x) => x.includes("양도일까지 보유월수가 123개월로") && x.includes(BEYOND_WARNING))).toBe(true);
    const noPre = runBody({ ...base, unlistedSameBizYearToggle: true });
    expect(noPre.issues).toEqual([]); // 수정 전: 전전연도 2칸 issue
  });
});

// ── 증여 부담부 비상장(probe P2b) — 채무 10억 · 보유 10,000주 · 양도(증여일)·취득 170,000
const GIFT_DATE = "2025-06-02";
const GIFT_DATE_FIELDS = ["transferDate", "acquisitionDate", "filingDate", "priorYearEndDate", "listingDate"];
function giftItem(acquisitionDate: string, over: Partial<BurdenedGiftStockTransferTaxInput> = {}): EstateItem {
  return {
    id: "u1",
    name: "비상장",
    category: "unlisted_stock",
    marketValue: 5_000_000_000,
    assumedDebtForGift: 1_000_000_000,
    unlistedStockData: { totalShares: 100_000, ownedShares: 10_000 },
    burdenedGiftStockTransferTax: {
      marketType: "unlisted",
      combinedShareRatioPercent: 0, combinedMarketCap: 0,
      acquisitionDate,
      acquisitionMode: "estimated",
      transferYearNetIncomePerShare: 150_000,
      transferYearNetAssetPerShare: 200_000,
      acquisitionYearNetIncomePerShare: 150_000,
      acquisitionYearNetAssetPerShare: 200_000,
      unlistedSameBizYearToggle: true,
      prePriorYearNetIncomePerShare: 100_000,
      prePriorYearNetAssetPerShare: 100_000,
      ...over,
    },
  } as unknown as EstateItem;
}
const giftVisible = (it: EstateItem) =>
  isUnlistedSection165_9SameStdPrice(
    toUnlistedBlockForm(it.burdenedGiftStockTransferTax!, { transferDate: GIFT_DATE, ownedShares: 10_000, assumedDebt: 1_000_000_000 }) as StockTransferFormData,
    "simple",
  );
function runGift(it: EstateItem) {
  const step = validateStep(1, { ...INITIAL_FORM, giftDate: GIFT_DATE, stockItems: [it] } as unknown as FormState);
  const body = buildGiftStockBurdenedTransferBody(it, { giftDate: GIFT_DATE } as unknown as FormState) as Record<string, unknown>;
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(body);
  if (!parsed.success) return { step, body, issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const r = calculateStockTransferTax(buildEngineInput(coerceDates(parsed.data as Record<string, unknown>, GIFT_DATE_FIELDS)));
  return { step, body, issues: [] as string[], r };
}

describe("GB: 증여 부담부 비상장 — 취득일→증여일 보유월수", () => {
  it("GB-a 보유 123(P2b) + 전전연도 공란 → 토글 숨김 · ⑧ 0 · ④ false·미전송 · ⑫ 통과", () => {
    const it = giftItem("2015-03-02", { prePriorYearNetIncomePerShare: undefined, prePriorYearNetAssetPerShare: undefined });
    expect(giftVisible(it)).toBe(false);
    const out = runGift(it);
    expect(out.step).toBeNull(); // 수정 전: 「전전사업연도 1주당 순손익가치」 누락
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.issues).toEqual([]);
  });

  it("GB-P2b 리뷰 probe 그대로(양도측 §165④3 사유 · 순자산 200,000 · 취득 200,000 / 200,000 · 전전연도 순자산 150,000) → 보정 없음", () => {
    // 수정 전: ⑧·⑫ 통과 · 보유월수 123 · 보정 712,500(= 200,000 + 50,000 × 123 / 12) · 취득가액 280,701,754 · 결정세액 142,559,640
    const out = runGift(
      giftItem("2015-03-02", {
        netAssetOnlyReason: "liquidation_or_owner_death",
        acquisitionNetAssetOnlyReason: null,
        transferYearNetIncomePerShare: undefined,
        transferYearNetAssetPerShare: 200_000,
        acquisitionYearNetIncomePerShare: 200_000,
        acquisitionYearNetAssetPerShare: 200_000,
        prePriorYearNetIncomePerShare: undefined,
        prePriorYearNetAssetPerShare: 150_000,
      }),
    );
    expect(out.step).toBeNull();
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
    expect(out.r?.acquisitionPrice).toBe(1_000_000_000); // 채무 10억 × 200,000 / 200,000
    expect(out.r?.determinedTax).toBe(0);
  });

  it("GB-a′ 보유 123 + 전전연도 채움 → 엔진 2호 1,000,000,000 · 0 (수정 전 887,500 · 191,549,295 · 160,510,140)", () => {
    const out = runGift(giftItem("2015-03-02"));
    expect(out.step).toBeNull();
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    for (const k of PRE_PRIOR) expect(out.body).not.toHaveProperty(k);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
    expect(out.r?.acquisitionPrice).toBe(1_000_000_000);
    expect(out.r?.determinedTax).toBe(0);
  });

  it.each(["2024-06-02", "2024-06-03"])("GB-b 경계 12개월(취득 %s) → 1호 보정 240,000 · 708,333,333 · 57,153,330", (acq) => {
    const it = giftItem(acq);
    expect(giftVisible(it)).toBe(true);
    const out = runGift(it);
    expect(out.step).toBeNull();
    expect(out.body.unlistedSameBizYearToggle).toBe(true);
    expect(out.r?.valuationDetail?.section1659Detail?.holdingMonths).toBe(12);
    expect(out.r?.valuationDetail?.section1659Detail?.adjusted).toBe(240_000);
    expect(out.r?.acquisitionPrice).toBe(708_333_333); // 1,000,000,000 × 170,000 / 240,000
    expect(out.r?.determinedTax).toBe(57_153_330);
  });

  it("GB-b′ 경계 12개월 + 전전연도 공란 → ⑧ 차단 · ⑫ issue 2", () => {
    const out = runGift(giftItem("2024-06-02", { prePriorYearNetIncomePerShare: undefined, prePriorYearNetAssetPerShare: undefined }));
    expect(out.step).toContain("전전사업연도 1주당 순손익가치");
    expect(out.issues).toEqual(PRE_PRIOR);
  });

  it("GB-c 13개월(취득 2024-06-01 — 절상) → 숨김 · ④ 미전송 · 보정 없음", () => {
    const it = giftItem("2024-06-01");
    expect(giftVisible(it)).toBe(false);
    const out = runGift(it);
    expect(out.step).toBeNull();
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.r?.acquisitionPrice).toBe(1_000_000_000);
  });

  it("GB-d 직접 API — 토글 true + 보유 123 → ⑫ 통과 · 엔진 2호 + warning", () => {
    const base = runGift(giftItem("2015-03-02")).body;
    const out = runBody({ ...base, unlistedSameBizYearToggle: true, prePriorYearNetIncomePerShare: 100_000, prePriorYearNetAssetPerShare: 100_000 });
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
    expect(out.r?.acquisitionPrice).toBe(1_000_000_000);
    const w = out.r?.warnings ?? [];
    expect(w.some((x) => x.includes("양도일까지 보유월수가 123개월로") && x.includes(BEYOND_WARNING))).toBe(true);
  });
});

// ── 취득 후 상장(영 §165⑤ 후단 → §165⑨ 준용) — U-16b anchor와 같은 값 · 상장일만 바꾼다
// 코스닥 · 2025-06-10 양도 · 1,000주 · 30,000,000 · 취득 2022-01-10 · 상장·취득 평가 4,000(80% 하한) · 전전연도 2,400
function postListing(listingDate: string, o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "취득후상장법인",
    marketType: "kosdaq",
    securityCode: "000000",
    isMajorShareholder: true,
    selfShareRatio: "20",
    selfMarketCap: "10000000000",
    totalIssuedShares: "40000",
    priorYearEndDate: "2024-12-31",
    acquisitionDate: "2022-01-10",
    transferDate: "2025-06-10",
    shareCount: "1000",
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: "30000000",
    acquisitionMode: "estimated",
    acquisitionStdMode: "post_listing",
    unlistedDetailMode: "simple",
    simpleValueInputMode: "direct",
    listingStdInputMode: "direct",
    listingDate,
    listingDatePriceAvg1Month: "20000",
    transferDatePriceAvg1Month: "25000",
    listingYearNetIncomePerShare: "0",
    listingYearNetAssetPerShare: "5000",
    acquisitionYearNetIncomePerShare: "0",
    acquisitionYearNetAssetPerShare: "5000",
    monthlyAccrualToggle: true,
    prePriorYearNetIncomePerShare: "0",
    prePriorYearNetAssetPerShare: "3000",
    filingType: "preliminary",
    filingDate: "2025-08-31",
    netAssetOnlyReason: "",
    acquisitionNetAssetOnlyReason: "",
    listingNetAssetOnlyReason: "",
    ...o,
  } as StockTransferFormData;
}

describe("PL: 취득 후 상장 — 보유월수 = 취득일→상장일", () => {
  it("PL-a 상장 2023-05-02(보유 16) + 전전연도 공란 → 토글 숨김 · ⑧ 0", () => {
    const f = postListing("2023-05-02", { prePriorYearNetIncomePerShare: "", prePriorYearNetAssetPerShare: "" });
    expect(isPostListingAccrualToggleVisible(f)).toBe(false);
    expect(run(f).step2).toEqual([]); // 수정 전: 전전연도 2칸 error
  });

  it("PL-a′ 보유 16 + 전전연도 채움 → ④ 미전송 · ⑫ 통과 · 엔진 2호 20,000 · 24,000,000 · 660,000 (수정 전 6,133 · 13,044 · 15,652,800 · 2,343,350)", () => {
    const out = run(postListing("2023-05-02"));
    expect(out.step2).toEqual([]);
    expect(out.body.postListingDetail).toBeUndefined();
    for (const k of [...PRE_PRIOR, "priorBizYearMonths"]) expect(out.body).not.toHaveProperty(k);
    expect(out.issues).toEqual([]);
    expect(out.r?.postListingDetail?.monthlyAccrualApplied).toBe(false);
    expect(out.r?.postListingDetail?.finalPerShareValue).toBe(20_000);
    expect(out.r?.acquisitionPrice).toBe(24_000_000);
    expect(out.r?.determinedTax).toBe(660_000);
  });

  it.each(["2023-01-10", "2023-01-09"])("PL-b 경계 12개월(상장 %s) → 1호 보정 분모 5,600 · 1주당 14,285 · 17,142,000 · 2,043,030", (listing) => {
    const f = postListing(listing);
    expect(isPostListingAccrualToggleVisible(f)).toBe(true);
    const out = run(f);
    expect(out.step2).toEqual([]);
    expect(out.body.postListingDetail).toEqual({ unlistedDetailMode: "simple", monthlyAccrualToggle: true });
    expect(out.issues).toEqual([]);
    expect(out.r?.postListingDetail?.monthlyAccrualDetail).toEqual({
      prePriorYearPerShareValue: 2_400,
      holdingMonths: 12,
      priorBizYearMonths: 12,
      adjustedListingYearPerShareValue: 5_600, // 4,000 + (4,000 − 2,400) × 12 / 12
    });
    expect(out.r?.postListingDetail?.finalPerShareValue).toBe(14_285); // floor(20,000 × 4,000 / 5,600)
    expect(out.r?.acquisitionPrice).toBe(17_142_000);
    expect(out.r?.determinedTax).toBe(2_043_030);
  });

  it("PL-c 13개월(상장 2023-01-11 — 절상) → 숨김 · ④ 미전송 · 보정 없음", () => {
    const f = postListing("2023-01-11");
    expect(isPostListingAccrualToggleVisible(f)).toBe(false);
    const out = run(f);
    expect(out.step2).toEqual([]);
    expect(out.body.postListingDetail).toBeUndefined();
    expect(out.r?.postListingDetail?.monthlyAccrualApplied).toBe(false);
    expect(out.r?.acquisitionPrice).toBe(24_000_000);
  });

  it("PL-c′ 결산서(full) 모드도 같은 술어 — 보유 16이면 ④ postListingDetail.monthlyAccrualToggle false, 12면 true", () => {
    const detail = (listing: string) =>
      (buildStockTransferApiBody(postListing(listing, { unlistedDetailMode: "full" })).postListingDetail as { monthlyAccrualToggle: boolean })
        .monthlyAccrualToggle;
    expect(isPostListingAccrualToggleVisible(postListing("2023-05-02", { unlistedDetailMode: "full" }))).toBe(false);
    expect(detail("2023-05-02")).toBe(false);
    expect(detail("2023-01-10")).toBe(true);
  });

  it("PL-d 직접 API — 토글 true + 보유 16 → ⑫ 통과 · 엔진 2호 + warning", () => {
    const base = buildStockTransferApiBody(postListing("2023-05-02")) as Record<string, unknown>;
    const out = runBody({
      ...base,
      postListingDetail: { unlistedDetailMode: "simple", monthlyAccrualToggle: true },
      prePriorYearNetIncomePerShare: 0,
      prePriorYearNetAssetPerShare: 3_000,
    });
    expect(out.issues).toEqual([]);
    const pl = out.r?.postListingDetail;
    expect(pl?.monthlyAccrualApplied).toBe(false);
    expect(pl?.finalPerShareValue).toBe(20_000);
    expect(out.r?.acquisitionPrice).toBe(24_000_000);
    expect(pl?.warnings.some((x) => x.includes("상장일까지 보유월수가 16개월로") && x.includes(BEYOND_WARNING))).toBe(true);
  });

  it("PL-e 상장일 공란이면 판정하지 않는다 — 종전대로 평가액 같음이면 노출", () => {
    expect(isPostListingAccrualToggleVisible(postListing(""))).toBe(true);
  });
});

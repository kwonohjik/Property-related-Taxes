/**
 * U-16 형제 — 증여 부담부 주식(비상장·환산)의 소칙 §81④1호 월할 가산 토글
 *
 * 리뷰 `docs/review/unlisted-stock-valuation-review-2026-11-28.md` 「U-16」 남은 한계.
 *
 * 부담부 화면(⑤)은 주식 마법사 블록(`EstimatedUnlistedBlock` simpleOnly)을 그대로 쓰고, 토글은 양도(증여일)·취득 당시
 * 평가액이 같을 때만 보인다(`isUnlistedSection165_9SameStdPrice`). 그런데 ⑧ `missingBurdenedUnlistedValuationInputs`·
 * ④ `buildBurdenedUnlistedValuationFields`는 `unlistedSameBizYearToggle === true`만 봐서, 켠 뒤 취득연도 값을 고쳐 토글이
 * 숨으면 ⑧이 화면에 없는 전전연도 칸을 누락으로 막았다(고칠 칸이 없는 막다른 길). ⑫는 주식양도 라우트
 * (`/api/calc/stock-transfer`)의 `isSection165_9TriggeredData`라 평가액이 다르면 이미 통과였다.
 * 수정 전 실측: 숨김 + 전전연도 공란 → ⑧ 누락 2 · ④ 토글 true / 숨김 + 월수 13 → ⑧ 누락 1 · ⑫ `priorBizYearMonths` 400.
 *
 *   GB16-1 숨김(170,000 ≠ 8,000) + 토글 ON + 전전연도 공란 → ⑧ 0 · ④ 미전송 · ⑫ 통과 · 보정 없음(결정세액 190,056,230)
 *   GB16-2 숨김 + 월수 13 잔존 → ⑧ 0 · ④ 미전송 · ⑫ 통과
 *   GB16-3 보임(평가액 같음) + 전전연도 공란 → ⑧ 차단 · ⑫ issue 2
 *   GB16-4 보임 + 월수 13 → ⑧ 차단 · ⑫ issue
 *   GB16-6 보임 + 토글 OFF + 전전연도 공란 → ⑧ 0 · ④ false · ⑫ 통과
 *   GB16-7 부동산과다(2:3)에서만 평가액이 같음(240,000) → 2:3이면 ⑧ 차단 · ⑫ issue 2 / 3:2면 숨김 · ⑧ 0 · ⑫ 통과
 *   GB16-5 보임 + 전전연도 채움 → §81④1호 보정(양도기준시가 170,000 → 193,333 · 취득가액 879,311,860 · 결정세액 22,957,620)
 *
 * 화면(폼 상태) → ⑧ `validateStep` → ④ `buildGiftStockBurdenedTransferBody` → ⑫ 주식 스키마 → ⑭ → 엔진.
 */
import { describe, it, expect } from "vitest";
import { buildGiftStockBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { coerceDates } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { BurdenedGiftStockTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { toUnlistedBlockForm } from "@/lib/calc/gift-burdened-stock-unlisted";
import { isUnlistedSection165_9SameStdPrice } from "@/lib/calc/stock-transfer-81-4-accrual";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

const GIFT_DATE = "2025-06-02";
const DATE_FIELDS = ["transferDate", "acquisitionDate", "filingDate", "priorYearEndDate", "listingDate"];
const PRE_PRIOR = ["prePriorYearNetIncomePerShare", "prePriorYearNetAssetPerShare"];

/** 평가액 50억 · 채무 10억 · 보유 10,000주 · 양도연도 150,000 / 200,000 → 170,000 · 토글 ON · 전전연도 공란 */
function item(over: Partial<BurdenedGiftStockTransferTaxInput>): EstateItem {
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
      acquisitionDate: "2015-03-02",
      acquisitionMode: "estimated",
      transferYearNetIncomePerShare: 150_000,
      transferYearNetAssetPerShare: 200_000,
      // 같은 값으로 넣고 토글을 켠 상태
      acquisitionYearNetIncomePerShare: 150_000,
      acquisitionYearNetAssetPerShare: 200_000,
      unlistedSameBizYearToggle: true,
      ...over,
    },
  } as unknown as EstateItem;
}
/** 취득연도를 6,000 / 10,000으로 고침 → 7,600 → 80% 하한 8,000 ≠ 170,000 */
const EDITED = { acquisitionYearNetIncomePerShare: 6_000, acquisitionYearNetAssetPerShare: 10_000 };
/**
 * 토글이 보이는 경로는 같은 사업연도 안 취득(2025-02-10 → 증여 2025-06-02, 보유 4개월). 기본 취득일 2015-03-02는
 * 보유 123개월이라 소칙 §81④1호가 성립할 수 없어 토글이 숨는다(법인세법 §6① 단서 · `stock-81-4-same-biz-year.anchor.test.ts`).
 */
const SAME_BIZ_YEAR = { acquisitionDate: "2025-02-10" };

/** ⑤ 블록의 토글 노출 조건 — 블록이 받는 폼과 같은 어댑터·같은 술어 */
function toggleVisible(it: EstateItem): boolean {
  const form = toUnlistedBlockForm(it.burdenedGiftStockTransferTax!, {
    transferDate: GIFT_DATE,
    ownedShares: 10_000,
    assumedDebt: it.assumedDebtForGift ?? 0,
  });
  return isUnlistedSection165_9SameStdPrice(form as StockTransferFormData, "simple");
}

function run(it: EstateItem) {
  const step = validateStep(1, { ...INITIAL_FORM, giftDate: GIFT_DATE, stockItems: [it] } as unknown as FormState);
  const body = buildGiftStockBurdenedTransferBody(it, { giftDate: GIFT_DATE } as unknown as FormState);
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(body);
  if (!parsed.success) return { step, body, issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const r = calculateStockTransferTax(buildEngineInput(coerceDates(parsed.data as Record<string, unknown>, DATE_FIELDS)));
  return { step, body, issues: [] as string[], r };
}

describe("GB16 — 증여 부담부 비상장 §81④1호 토글: 화면 → ⑧ → ④ → ⑫ → 엔진", () => {
  it("GB16-1 숨김(평가액 다름) + 토글 ON + 전전연도 공란 → ⑧ 0 · ④ 미전송 · ⑫ 통과 · 보정 없음", () => {
    const it = item(EDITED);
    expect(it.burdenedGiftStockTransferTax!.unlistedSameBizYearToggle).toBe(true); // 저장값은 지우지 않는다
    expect(toggleVisible(it)).toBe(false);
    const out = run(it);
    expect(out.step).toBeNull(); // 수정 전: 「전전사업연도 1주당 순손익가치를 입력하세요」
    expect(out.body.unlistedSameBizYearToggle).toBe(false); // 수정 전: true
    expect(out.body).not.toHaveProperty("prePriorYearNetIncomePerShare");
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
    // 환산취득가 = 채무 10억 × 8,000 / 170,000
    expect(out.r?.acquisitionPrice).toBe(47_058_823);
    expect(out.r?.determinedTax).toBe(190_056_230);
  });

  it("GB16-2 숨김 + 전전연도·월수 13 잔존 → ⑧ 0 · ④ 미전송 · ⑫ 통과(수정 전: ⑧ 월수 차단 · ⑫ 400)", () => {
    const out = run(
      item({ ...EDITED, prePriorYearNetIncomePerShare: 100_000, prePriorYearNetAssetPerShare: 100_000, priorBizYearMonths: 13 }),
    );
    expect(out.step).toBeNull();
    expect(out.body).not.toHaveProperty("priorBizYearMonths");
    expect(out.body).not.toHaveProperty("prePriorYearNetAssetPerShare");
    expect(out.issues).toEqual([]);
    expect(out.r?.determinedTax).toBe(190_056_230);
  });

  it("GB16-3 보임(평가액 같음) + 전전연도 공란 → ⑧ 차단 · ⑫ issue 2 (정상 경로는 여전히 막는다)", () => {
    const it = item(SAME_BIZ_YEAR);
    expect(toggleVisible(it)).toBe(true);
    const out = run(it);
    expect(out.step).toContain("전전사업연도 1주당 순손익가치");
    expect(out.body.unlistedSameBizYearToggle).toBe(true);
    expect(out.issues).toEqual(PRE_PRIOR);
  });

  it("GB16-4 보임 + 월수 13 → ⑧ 차단 · ⑫ issue 같은 칸", () => {
    const out = run(item({ ...SAME_BIZ_YEAR, prePriorYearNetIncomePerShare: 100_000, prePriorYearNetAssetPerShare: 100_000, priorBizYearMonths: 13 }));
    expect(out.step).toContain("월수");
    expect(out.issues).toEqual(["priorBizYearMonths"]);
  });

  it("GB16-6 보임 + 토글 OFF + 전전연도 공란 → ⑧ 0 · ④ false · ⑫ 통과 (토글을 켜지 않으면 전전연도를 묻지 않는다)", () => {
    const out = run(item({ unlistedSameBizYearToggle: undefined }));
    expect(out.step).toBeNull();
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
  });

  it("GB16-7 부동산과다(2:3) 가중치가 토글 효력 판정에 닿는다 — 2:3에서만 평가액이 같은 값", () => {
    // 양도 300,000 / 200,000 · 취득 150,000 / 300,000
    //   2:3 → 양도 (600,000 + 600,000) / 5 = 240,000 · 취득 (300,000 + 900,000) / 5 = 240,000 (같음)
    //   3:2 → 양도 (900,000 + 400,000) / 5 = 260,000 · 취득 max(210,000, 80% 하한 240,000) = 240,000 (다름)
    const values = {
      ...SAME_BIZ_YEAR,
      transferYearNetIncomePerShare: 300_000,
      transferYearNetAssetPerShare: 200_000,
      acquisitionYearNetIncomePerShare: 150_000,
      acquisitionYearNetAssetPerShare: 300_000,
    };
    const heavy = item({ ...values, isHeavyRealEstateForValuation: true });
    expect(toggleVisible(heavy)).toBe(true);
    const heavyOut = run(heavy);
    expect(heavyOut.step).toContain("전전사업연도 1주당 순손익가치");
    expect(heavyOut.body.unlistedSameBizYearToggle).toBe(true);
    expect(heavyOut.issues).toEqual(PRE_PRIOR);

    const plain = item(values);
    expect(toggleVisible(plain)).toBe(false);
    const plainOut = run(plain);
    expect(plainOut.step).toBeNull();
    expect(plainOut.body.unlistedSameBizYearToggle).toBe(false);
    expect(plainOut.issues).toEqual([]);
    expect(plainOut.r?.valuationDetail?.section1659Detail).toBeUndefined();
  });

  it("GB16-5 보임 + 전전연도 채움 → §81④1호 보정 적용", () => {
    // 2025-02-10 취득 · 2025-06-02 증여 — 같은 사업연도(양도·취득 모두 2024 사업연도 평가)
    const out = run(
      item({ acquisitionDate: "2025-02-10", prePriorYearNetIncomePerShare: 100_000, prePriorYearNetAssetPerShare: 100_000 }),
    );
    expect(out.step).toBeNull();
    expect(out.body).toMatchObject({
      unlistedSameBizYearToggle: true,
      prePriorYearNetIncomePerShare: 100_000,
      prePriorYearNetAssetPerShare: 100_000,
    });
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toEqual({
      prior: 170_000,
      prePrior: 100_000,
      holdingMonths: 4,
      priorBizYearMonths: 12,
      adjusted: 193_333, // 170,000 + (170,000 − 100,000) × 4 / 12
    });
    expect({ acq: out.r?.acquisitionPrice, tax: out.r?.determinedTax }).toEqual({ acq: 879_311_860, tax: 22_957_620 }); // 채무 10억 × 170,000 / 193,333
  });
});

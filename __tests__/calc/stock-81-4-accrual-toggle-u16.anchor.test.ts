/**
 * U-16 · U-16b — 소칙 §81④1호 월할 가산 토글
 *
 * 리뷰 `docs/review/unlisted-stock-valuation-review-2026-11-28.md` 「U-16」「U-16b」.
 *
 * U-16: 토글은 양도(상장)·취득 당시 평가액이 같을 때만 화면에 나온다(영 §165⑨ · §165⑤ 후단 준용). 켠 뒤 값을 고쳐
 *   평가액이 달라지면 토글 카드가 사라지지만 켜진 값이 남아 ⑧·⑫가 전전사업연도 칸(화면에 없음)을 error로 요구했다.
 *   평가액이 다르면 §165⑨ 자체가 적용되지 않으므로 막을 사유가 없다 — ⑤ 노출·⑧ 필수·④ 전송·⑫ 필수가 같은 술어를 본다.
 * U-16b: 취득 후 상장 간이 모드의 토글이 엔진에 닿지 않았다(④가 `postListingDetail`을 결산서 모드에서만 실음).
 *
 *   U16-1  비상장 간이 — 값 같음 + 토글 ON + 전전연도 없음 → ⑧ error 2 · ⑫ issue 2 (정상 경로는 여전히 막는다)
 *   U16-2  비상장 간이 — 취득연도를 6,000 / 10,000으로 고침(170,000 ≠ 8,000) → ⑧ 0 · ④ false · ⑫ 통과 · 보정 없음
 *   U16-3  ⑫ 직접 API — 토글 true + 평가액 다름 + 전전연도 없음 → 통과 / 평가액 같음 → 차단
 *   U16-4  상장 1개월 종가평균 갈래에 남은 토글(U-38 시나리오) → ⑧ 0 · ④ false · ⑫ 통과
 *   P16-1  취득 후 상장 간이 — 값 같음 + 토글 ON + 전전연도 없음 → ⑧ error 2
 *   P16-2  취득 후 상장 간이 — 값을 고쳐 토글이 사라짐 → ⑧ 0 · ④ 미전송 · C-7 경고 없음
 *   U16b-1 취득 후 상장 간이 + 토글 ON + 전전연도 → 보정 분모 4,533 · 1주당 17,648 · 취득가액 21,177,600 · 결정세액 1,229,180
 *   U16b-2 ⑫ — simple 표지가 실려도 간이 필수 칸 검사는 그대로
 *   U16b-3 실가 취득 모드에 남은 post_listing·토글 → postListingDetail 미전송
 *   M16-1~4 직전사업연도 월수(같은 섹션 셋째 칸) — 숨김 + 13 → ⑧ 0 · ④ 미전송 · ⑫ 통과 / 보임 + 13 → ⑧ error
 *   G16-1~3 술어 갈래 — 결산서(full) 모드 · 취득측 공란 · 취득 후 상장 양도일 공란
 */

import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep2Domestic } from "@/lib/calc/stock-transfer-tax-validate-step2";
import { stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { isUnlistedSection165_9SameStdPrice } from "@/lib/calc/stock-transfer-81-4-accrual";
import { isPostListingAccrualToggleVisible } from "@/lib/calc/stock-transfer-81-4-accrual";

const PRE_PRIOR = ["prePriorYearNetIncomePerShare", "prePriorYearNetAssetPerShare"];

function run(f: StockTransferFormData) {
  const step2 = validateStep2Domestic(f);
  const body = buildStockTransferApiBody(f) as Record<string, unknown>;
  return { step2, body, ...runBody(body) };
}
function runBody(body: Record<string, unknown>) {
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(body);
  if (!parsed.success) return { issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const coerced = coerceDates(parsed.data as Record<string, unknown>, [...STOCK_DATE_FIELDS]);
  return { issues: [] as string[], r: calculateStockTransferTax(buildEngineInput(coerced)) };
}
const errorFields = (errs: { field: string; severity: string }[]) =>
  errs.filter((e) => e.severity === "error").map((e) => e.field);

// ── 비상장 보충평가(영 §165④) — U-15 anchor와 같은 입력 ──
// 2022-06-01 양도 · 8,000주 · 양도가 6,000,000,000 · 양도연도 150,000 / 200,000 → 170,000
function unlisted(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "동일사업연도법인",
    marketType: "unlisted",
    isMajorShareholder: true,
    selfShareRatio: "20",
    selfMarketCap: "0",
    totalIssuedShares: "40000",
    priorYearEndDate: "2021-12-31",
    acquisitionDate: "2010-01-01",
    transferDate: "2022-06-01",
    shareCount: "8000",
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    transferActualInputMode: "total",
    transferTotalPrice: "6000000000",
    acquisitionMode: "estimated",
    unlistedValuationMode: "simple",
    transferYearNetIncomePerShare: "150000",
    transferYearNetAssetPerShare: "200000",
    // 같은 값으로 넣고 토글을 켠 상태 — 전전연도는 비어 있다
    acquisitionYearNetIncomePerShare: "150000",
    acquisitionYearNetAssetPerShare: "200000",
    unlistedSameBizYearToggle: true,
    prePriorYearNetIncomePerShare: "",
    prePriorYearNetAssetPerShare: "",
    filingType: "preliminary",
    filingDate: "2022-08-31",
    ...o,
  } as StockTransferFormData;
}
const EDITED = { acquisitionYearNetIncomePerShare: "6000", acquisitionYearNetAssetPerShare: "10000" };
/**
 * 토글이 효력 있는 경로는 같은 사업연도 안 취득 — 기본 취득일(2010-01-01)은 보유 150개월이라 소칙 §81④1호가
 * 성립할 수 없다(법인세법 §6① 단서 · `isBeyondSameBizYear` — anchor `stock-81-4-same-biz-year.anchor.test.ts`).
 */
const SAME_BIZ_YEAR = { acquisitionDate: "2022-01-03" };

describe("U16-1·2: 비상장 §165⑨ 토글 — 화면 폼 → ⑧ → ④ → ⑫ → 엔진", () => {
  it("U16-1 값 같음 + 토글 ON + 전전연도 없음 → 토글 노출 · ⑧ error 2 · ⑫ issue 2", () => {
    const f = unlisted(SAME_BIZ_YEAR);
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(true);
    const out = run(f);
    expect(errorFields(out.step2)).toEqual(PRE_PRIOR);
    expect(out.body.unlistedSameBizYearToggle).toBe(true);
    expect(out.issues).toEqual(PRE_PRIOR);
  });

  it("U16-2 취득연도 6,000 / 10,000으로 고침(170,000 ≠ 8,000) → 토글 숨김 · ⑧ 0 · ④ false · ⑫ 통과 · 보정 없음", () => {
    const f = unlisted(EDITED);
    expect(f.unlistedSameBizYearToggle).toBe(true); // 값은 지우지 않는다 — 읽는 쪽이 무시
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(false);
    const out = run(f);
    expect(out.step2).toEqual([]); // 「토글을 해제하세요」 경고도 없다(해제할 토글이 화면에 없다)
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.method).toBe("weighted_avg");
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
    expect(out.r?.acquisitionPrice).toBe(282_352_941);
    expect(out.r?.determinedTax).toBe(1_413_626_760);
  });

  it("U16-2b 전전연도를 채운 정상 경로 — 값 같음이면 보정된다(토글 효력 유지)", () => {
    const out = run(unlisted({ prePriorYearNetIncomePerShare: "100000", prePriorYearNetAssetPerShare: "100000", ...SAME_BIZ_YEAR }));
    expect(errorFields(out.step2)).toEqual([]);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeDefined();
  });

  it("U16-2c 취득시 장부분실(§99①4호 후단)이면 토글은 효력이 없다 — 블록이 토글을 그리지 않는다", () => {
    const f = unlisted({ acqFaceValueOnly: true, acqFaceValuePerShare: "5000" });
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(false);
    const out = run(f);
    expect(errorFields(out.step2)).toEqual([]);
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    // 직접 API가 토글 true를 실어도 엔진 액면가 분기는 §165⑨를 보지 않는다 — ⑫도 요구하지 않는다
    // (취득연도 값도 양도연도와 같게 실어 «평가액 같음»이어도 막지 않는지 본다)
    const forced = runBody({
      ...out.body,
      unlistedSameBizYearToggle: true,
      acquisitionYearNetIncomePerShare: 150_000,
      acquisitionYearNetAssetPerShare: 200_000,
    });
    expect(forced.issues).toEqual([]);
    expect(forced.r?.valuationDetail?.method).toBe("acq_face_value_only");
  });
});

describe("U16-3: ⑫ 직접 API — 평가액이 다르면 §165⑨가 없어 전전연도를 요구하지 않는다", () => {
  const direct = (o: Partial<StockTransferFormData>) => {
    const body = buildStockTransferApiBody(unlisted({ ...SAME_BIZ_YEAR, ...o })) as Record<string, unknown>;
    body.unlistedSameBizYearToggle = true; // 화면을 거치지 않은 호출
    return runBody(body);
  };
  it("토글 true + 평가액 다름 + 전전연도 없음 → 통과 · 엔진 보정 없음", () => {
    const out = direct(EDITED);
    expect(out.issues).toEqual([]);
    expect(out.r?.valuationDetail?.section1659Detail).toBeUndefined();
    expect(out.r?.acquisitionPrice).toBe(282_352_941);
  });
  it("토글 true + 평가액 같음 + 전전연도 없음 → 차단(엔진이 보정을 조용히 건너뛰는 입력)", () => {
    expect(direct({}).issues).toEqual(PRE_PRIOR);
  });
  it("양도일 거래정지 갈래(코스닥)도 같은 판정 — 평가액 같음이면 차단", () => {
    const body = buildStockTransferApiBody(unlisted(SAME_BIZ_YEAR)) as Record<string, unknown>;
    Object.assign(body, { marketType: "kosdaq", securityCode: "000000", tradingHaltAtTransfer: true, unlistedSameBizYearToggle: true });
    expect(runBody(body).issues).toEqual(expect.arrayContaining(PRE_PRIOR));
  });
});

describe("U16-4: 상장 1개월 종가평균 갈래에 남은 토글(토글 카드 없는 갈래)", () => {
  it("코스닥 monthly_avg → ⑧ 0 · ④ false · ⑫ 전전연도 요구 없음", () => {
    const f = unlisted({
      marketType: "kosdaq",
      securityCode: "000000",
      acquisitionStdMode: "monthly_avg",
      transferStdInputMode: "direct",
      transferDatePriceAvg1Month: "50000",
      acquisitionDatePriceAvg1Month: "20000",
    });
    const out = run(f);
    expect(errorFields(out.step2).filter((x) => PRE_PRIOR.includes(x))).toEqual([]);
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.issues.filter((x) => PRE_PRIOR.includes(x))).toEqual([]);
    // 직접 API가 토글 true를 실어도 엔진은 이 갈래에서 §165⑨를 보지 않는다 — ⑫도 요구하지 않는다
    const forced = runBody({ ...out.body, unlistedSameBizYearToggle: true });
    expect(forced.issues.filter((x) => PRE_PRIOR.includes(x))).toEqual([]);
  });
});

// ── 취득 후 상장(영 §165⑤) — U-14 anchor와 같은 입력 · 리뷰 U-16b 실패 시나리오 ──
// 코스닥 · 2025-06-10 양도 · 1,000주 · 양도가 30,000,000 · 취득 2022-01-10 · 상장 2022-05-02
// 상장일 이후 1개월 종가평균 20,000 · 양도일 이전 1개월 종가평균 25,000
// 상장·취득연도 순손익 0 / 순자산 5,000 → 가중평균 2,000 → 80% 하한 4,000 (양측 같음)
function postListing(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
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
    listingDate: "2022-05-02",
    listingDatePriceAvg1Month: "20000",
    transferDatePriceAvg1Month: "25000",
    listingYearNetIncomePerShare: "0",
    listingYearNetAssetPerShare: "5000",
    acquisitionYearNetIncomePerShare: "0",
    acquisitionYearNetAssetPerShare: "5000",
    monthlyAccrualToggle: true,
    prePriorYearNetIncomePerShare: "",
    prePriorYearNetAssetPerShare: "",
    filingType: "preliminary",
    filingDate: "2025-08-31",
    netAssetOnlyReason: "",
    acquisitionNetAssetOnlyReason: "",
    listingNetAssetOnlyReason: "",
    ...o,
  } as StockTransferFormData;
}
const PRE_PRIOR_FILLED = { prePriorYearNetIncomePerShare: "0", prePriorYearNetAssetPerShare: "3000" };

describe("P16: 취득 후 상장 간이 §81④ 토글 — U-16 막다른 길", () => {
  it("P16-1 값 같음 + 토글 ON + 전전연도 없음 → 토글 노출 · ⑧ error 2", () => {
    const f = postListing();
    expect(isPostListingAccrualToggleVisible(f)).toBe(true);
    expect(errorFields(run(f).step2)).toEqual(PRE_PRIOR);
  });

  it("P16-2 취득연도 순자산 4,000으로 고침(상장 4,000 ≠ 취득 3,200) → 토글 숨김 · ⑧ 0 · ④ 미전송 · ⑫ 통과 · C-7 경고 없음", () => {
    const f = postListing({ acquisitionYearNetAssetPerShare: "4000" });
    expect(isPostListingAccrualToggleVisible(f)).toBe(false);
    const out = run(f);
    expect(errorFields(out.step2)).toEqual([]);
    expect(out.step2.filter((e) => e.field === "monthlyAccrualToggle")).toEqual([]);
    expect(out.body.postListingDetail).toBeUndefined();
    expect(out.issues).toEqual([]);
    const pl = out.r?.postListingDetail;
    expect(pl?.monthlyAccrualApplied).toBe(false);
    expect(pl?.warnings.some((w) => w.includes("월할 가산이 적용되지 않습니다"))).toBe(false);
    expect(pl?.finalPerShareValue).toBe(Math.floor(20_000 * (3_200 / 4_000)));
  });

  it("P16-3 결산서 모드(full·listing_only)는 늘 노출 — 술어도 true", () => {
    expect(isPostListingAccrualToggleVisible(postListing({ unlistedDetailMode: "full", acquisitionYearNetAssetPerShare: "4000" }))).toBe(true);
    expect(isPostListingAccrualToggleVisible(postListing({ unlistedDetailMode: "listing_only", acquisitionYearNetAssetPerShare: "4000" }))).toBe(true);
  });
});

describe("U16b: 간이 모드 토글이 엔진에 닿는다 — 화면 폼 → ④ → ⑫ → 엔진", () => {
  it("U16b-1 보정 분모 4,533 · 1주당 17,648 · 취득가액 21,177,600 · 결정세액 1,229,180", () => {
    const out = run(postListing(PRE_PRIOR_FILLED));
    expect(errorFields(out.step2)).toEqual([]);
    expect(out.body.postListingDetail).toEqual({ unlistedDetailMode: "simple", monthlyAccrualToggle: true });
    expect(out.issues).toEqual([]);
    const pl = out.r?.postListingDetail;
    expect(pl?.monthlyAccrualApplied).toBe(true);
    expect(pl?.monthlyAccrualDetail).toEqual({
      prePriorYearPerShareValue: 2_400, // 0 × 3/5 + 3,000 × 2/5 = 1,200 → 80% 하한 2,400
      holdingMonths: 4,
      priorBizYearMonths: 12,
      adjustedListingYearPerShareValue: 4_533, // floor(4,000 + 1,600 × 4/12)
    });
    expect(pl?.finalPerShareValue).toBe(17_648); // floor(20,000 × 4,000 / 4,533)
    expect(pl?.detail?.mode).toBe("simple");
    expect(out.r?.acquisitionPrice).toBe(21_177_600); // 30,000,000 × 17,648 / 25,000
    expect(out.r?.determinedTax).toBe(1_229_180);
  });

  it("U16b-1′ 대조 — 종전 ④(postListingDetail 미전송)면 §81④2호 · 1주당 20,000 · 24,000,000 · 660,000", () => {
    const body = buildStockTransferApiBody(postListing(PRE_PRIOR_FILLED)) as Record<string, unknown>;
    delete body.postListingDetail;
    const out = runBody(body);
    expect(out.r?.postListingDetail?.monthlyAccrualApplied).toBe(false);
    expect(out.r?.postListingDetail?.finalPerShareValue).toBe(20_000);
    expect(out.r?.acquisitionPrice).toBe(24_000_000);
    expect(out.r?.determinedTax).toBe(660_000);
  });

  it("U16b-1″ 토글 OFF면 싣지 않는다 — 종전 body 그대로", () => {
    expect(buildStockTransferApiBody(postListing({ ...PRE_PRIOR_FILLED, monthlyAccrualToggle: false })).postListingDetail).toBeUndefined();
  });

  it("U16b-2 ⑫ — simple 표지가 실려도 간이 필수 칸(상장연도 순자산가치)은 그대로 요구", () => {
    const body = buildStockTransferApiBody(postListing(PRE_PRIOR_FILLED)) as Record<string, unknown>;
    expect(body.postListingDetail).toBeDefined();
    delete body.listingYearNetAssetPerShare;
    expect(runBody(body).issues).toContain("listingYearNetAssetPerShare");
  });

  it("U16b-3 실가 취득 모드에 남은 post_listing·토글 → postListingDetail 미전송(엔진이 읽지 않는 값)", () => {
    const body = buildStockTransferApiBody(
      postListing({ ...PRE_PRIOR_FILLED, acquisitionMode: "actual", acquisitionActualInputMode: "total", acquisitionTotalPrice: "10000000" }),
    );
    expect(body.postListingDetail).toBeUndefined();
  });
});

describe("M16: 직전사업연도 월수 — 토글 섹션 셋째 칸의 잔존값", () => {
  it("M16-1 비상장 간이 — 섹션 숨김(170,000 ≠ 8,000) + 월수 13·0 → ⑧ 0 · ④ 미전송 · ⑫ 통과", () => {
    for (const m of ["13", "0"]) {
      const f = unlisted({ ...EDITED, priorBizYearMonths: m, prePriorYearNetIncomePerShare: "100000", prePriorYearNetAssetPerShare: "100000" });
      expect(isUnlistedSection165_9SameStdPrice(f)).toBe(false);
      const out = run(f);
      expect(errorFields(out.step2)).toEqual([]);
      expect(out.body.priorBizYearMonths).toBeUndefined();
      expect(out.body.prePriorYearNetIncomePerShare).toBeUndefined();
      expect(out.issues).toEqual([]);
      expect(out.r?.acquisitionPrice).toBe(282_352_941);
    }
  });

  it("M16-2 비상장 간이 — 섹션 보임 + 전전연도 채움 + 월수 13 → ⑧ error (⑫ 범위와 같다)", () => {
    const out = run(unlisted({ ...SAME_BIZ_YEAR, priorBizYearMonths: "13", prePriorYearNetIncomePerShare: "100000", prePriorYearNetAssetPerShare: "100000" }));
    expect(errorFields(out.step2)).toEqual(["priorBizYearMonths"]);
    expect(out.issues).toEqual(["priorBizYearMonths"]);
  });

  it("M16-3 취득 후 상장 간이 — 섹션 숨김(상장 4,000 ≠ 취득 3,200) + 월수 13 → ⑧ 0 · ④ 미전송 · ⑫ 통과", () => {
    const f = postListing({ ...PRE_PRIOR_FILLED, acquisitionYearNetAssetPerShare: "4000", priorBizYearMonths: "13" });
    const out = run(f);
    expect(errorFields(out.step2)).toEqual([]);
    expect(out.body.priorBizYearMonths).toBeUndefined();
    expect(out.issues).toEqual([]);
  });

  it("M16-4 취득 후 상장 간이 — 섹션 보임 + 월수 13 → ⑧ error / 월수 6 → 통과 · 엔진에 6 도달", () => {
    expect(errorFields(run(postListing({ ...PRE_PRIOR_FILLED, priorBizYearMonths: "13" })).step2)).toEqual(["priorBizYearMonths"]);
    const ok = run(postListing({ ...PRE_PRIOR_FILLED, priorBizYearMonths: "6" }));
    expect(errorFields(ok.step2)).toEqual([]);
    expect(ok.issues).toEqual([]);
    expect(ok.r?.postListingDetail?.monthlyAccrualDetail?.priorBizYearMonths).toBe(6);
  });
});

describe("G16: 술어 갈래", () => {
  // 결산서(full) 모드 — 간이 칸 값(stale)이 아니라 결산서 집계로 판정한다
  const statement = (col: "EUTransfer" | "EUAcq", naAsset: string) => ({
    [`niAddRow1${col}`]: "1200000000",
    [`niShareCount${col}`]: "8000",
    [`naAssetTotalRow1${col}`]: naAsset,
    [`naShareCount${col}`]: "8000",
  });
  const full = (acqNaAsset: string, simpleStale: Partial<StockTransferFormData>) =>
    unlisted({
      unlistedValuationMode: "full",
      ...statement("EUTransfer", "1600000000"),
      ...statement("EUAcq", acqNaAsset),
      ...simpleStale,
    } as Partial<StockTransferFormData>);

  it("G16-1a full — 결산서 같음(간이 칸은 다른 stale 값) → 노출 · ⑧ error 2 · ④ true · ⑫ issue 2", () => {
    const f = full("1600000000", { ...EDITED, ...SAME_BIZ_YEAR });
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(true);
    const out = run(f);
    expect(errorFields(out.step2)).toEqual(PRE_PRIOR);
    expect(out.body.unlistedSameBizYearToggle).toBe(true);
    expect(out.issues).toEqual(PRE_PRIOR);
  });

  it("G16-1b full — 결산서 다름(간이 칸은 같은 stale 값) → 숨김 · ⑧ 0 · ④ false · ⑫ 통과", () => {
    const f = full("80000000", {});
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(false);
    const out = run(f);
    expect(errorFields(out.step2)).toEqual([]);
    expect(out.body.unlistedSameBizYearToggle).toBe(false);
    expect(out.issues).toEqual([]);
  });

  it("G16-2 간이 — 취득측 두 칸 공란이면 «같지 않다»(양도측 평가 0이어도 0 = 0으로 읽지 않는다)", () => {
    const f = unlisted({
      transferYearNetIncomePerShare: "0",
      transferYearNetAssetPerShare: "0",
      acquisitionYearNetIncomePerShare: "",
      acquisitionYearNetAssetPerShare: "",
    });
    expect(isUnlistedSection165_9SameStdPrice(f)).toBe(false);
    expect(errorFields(validateStep2Domestic(f)).filter((x) => PRE_PRIOR.includes(x))).toEqual([]);
  });

  it("G16-3 취득 후 상장 간이 — 양도일 공란이면 연혁을 못 재 토글을 노출한다(값이 달라도)", () => {
    expect(isPostListingAccrualToggleVisible(postListing({ transferDate: "", acquisitionYearNetAssetPerShare: "4000" }))).toBe(true);
  });
});

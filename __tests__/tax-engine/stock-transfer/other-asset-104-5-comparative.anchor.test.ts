/**
 * anchor: **기타자산(§94①4호) 다건 — §104⑤ 비교과세**
 *
 * 계획서: `docs/00-pm/stock-other-asset-104-5-and-104-1-9.plan.md` 결함 A
 *
 * ── 무엇을 고쳤는가 ────────────────────────────────────────────────────
 * `calculateStockTransferTaxAggregate`가 `totalCalculatedTax = Σ 단건 세액`을 냈다.
 * 그러면 **누진 구간이 자산마다 리셋**되어 §104⑤ 1호도 2호도 아닌 값이 나온다 —
 * 부동산 쪽 P11이 저질렀다 되돌린 오류와 **같은 성질**이다
 * (`aggregate-progressive-clause-104-5.anchor.test.ts` ❌재제안 금지 항목).
 *
 * [법령 — 전부 본문 확보]
 * - §104⑤ 본문: 「해당 과세기간에 §94①1호ㆍ2호 및 **제4호**에서 규정한 자산을 **둘 이상 양도**
 *   하는 경우 … 다음 각 호의 금액 중 **큰 것**」
 *     1호 = 양도소득과세표준 **합계액** × §55① / 2호 = **자산별** 산출세액 합계액
 * - 「기획재정부 재산-536」(2018.6.19.) · 국세청 「기준-2018-법령해석재산-0098」:
 *   「2호의 "자산별" = §104 **각 호별로 합산한 자산**」 ⇒ 같은 호 합산은 **본문·무조건**
 * - §104①1호가 「§94①1호ㆍ2호 및 **4호**에 따른 자산 — §55①」이라 **기타자산은 1호**다.
 *   단기세율(§104①2·3호)은 「§94①**1호 및 2호**」로 4호가 빠져 **기타자산에 적용되지 않는다**.
 *   ⇒ **9호에 해당하지 않는 한** 호가 하나뿐이라 1호 = 2호이고 MAX도 그 값이다.
 *
 * ⚠️ **주식(§94①3호 가·나목)은 §104⑤ 대상이 아니다** — 본문이 3호를 열거하지 않는다. A-3이 고정.
 *
 * 🔄 **2026-08-03 갱신 — 「호가 하나」 전제는 해제됐다.**
 *   §104①**9호**(비사업용 토지 과다소유법인 주식 — 시행령 §167의7, 기본세율 + 10%p)가 구현되어
 *   호가 **둘**이 됐다. `computeOtherAssetComparativeTax`는 이제 버킷 2개를 만들고 **MAX를 실제로
 *   취한다**(`clause1Tax`·`clause2Tax`·`applied` echo).
 *   ⇒ **이 파일의 케이스는 전부 9호 미해당**이라 1호 = 2호가 유지되고 값도 불변이다.
 *     9호가 섞이는 국면은 `nbl-heavy-corp-104-1-9.anchor.test.ts`가 다룬다
 *     (특히 **B-7 — 1호가 이기는 케이스**).
 */
import { describe, it, expect } from "vitest";
import {
  calculateStockTransferTaxAggregate,
  calculateStockTransferTax,
} from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

/** 기타자산(§94①4다 — 과점주주) 1건. `gain` = 양도차익(원) */
function otherAsset(gain: number, o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "other_asset",
    isMajorShareholder: false,
    selfShareRatio: 0,
    selfMarketCap: 0,
    isLargestShareholderGroup: false,
    combinedShareRatio: 0,
    combinedMarketCap: 0,
    priorYearEndDate: new Date("2023-12-31"),
    ...passingBlockShareholderGate(new Date("2024-06-01")),
    isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false,
    isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false,
    isListedSmallShareholder: false,
    isVentureCompany: false,
    isKOTCTrading: false,
    acquisitionDate: new Date("2020-01-01"),
    transferDate: new Date("2024-06-01"),
    shareCount: 100,
    totalIssuedShares: 1_000_000,
    acquisitionCause: "purchase",
    transferPriceMode: "actual",
    perShareTransferPrice: gain / 100 + 10_000,
    acquisitionMode: "actual",
    perShareAcquisitionPrice: 10_000,
    acquiredBeforeListing: false,
    tradingHaltAtTransfer: false,
    bookLost: false,
    expenseMode: "actual",
    actualExpenses: 0,
    filingType: "preliminary",
    filingDate: new Date("2024-08-31"),
    isElectronicFiling: false,
    filingViolation: "none",
    isFraudulent: false,
    isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...o,
  };
}

/** 상장 대주주 주식(§94①3가) — §104⑤ 대상 **아님** */
function listedMajor(gain: number): StockTransferInput {
  return otherAsset(gain, {
    marketType: "kospi",
    isMajorShareholder: true,
    selfShareRatio: 0.03,
    isQualifyingBlockShareholder: false,
  });
}

describe("§104⑤ — 기타자산 다건 비교과세", () => {
  it("A-1: 기타자산 2건 — 합산 과세표준에 누진 1회 (과소 27,840,000 해소)", () => {
    const r = calculateStockTransferTaxAggregate(
      [otherAsset(300_000_000), otherAsset(300_000_000)],
      "aggregate",
    );

    const c = r.otherAssetComparativeTax!;
    expect(c).toBeDefined();
    expect(c.itemCount).toBe(2);
    // 기본공제 250만원은 그룹 1회 → 첫 종목에서 소진
    expect(c.aggregatedTaxBase).toBe(597_500_000);
    // 종전 산출 — 자산별 누진(구간 리셋). §104⑤ 어느 호도 아니다.
    expect(c.itemSumTax).toBe(187_170_000); // 93,110,000 + 94,060,000
    // 정정 — 597,500,000 × 42% − 35,940,000 = 215,010,000
    expect(c.aggregatedTax).toBe(215_010_000);
    expect(c.aggregatedTax - c.itemSumTax).toBe(27_840_000);

    expect(r.totalCalculatedTax).toBe(215_010_000);
  });

  it("A-2: **엔진 자신이 확증** — 같은 과세표준의 단일 자산과 일치한다", () => {
    // 도출값이 추정이 아님을 엔진 스스로 보인다. 「2건이라는 이유만으로」 갈리던 것이었다.
    const single = calculateStockTransferTax(otherAsset(600_000_000));
    expect(single.taxBase).toBe(597_500_000);
    expect(single.calculatedTax).toBe(215_010_000);

    const multi = calculateStockTransferTaxAggregate(
      [otherAsset(300_000_000), otherAsset(300_000_000)],
      "aggregate",
    );
    expect(multi.totalCalculatedTax).toBe(single.calculatedTax);
    expect(multi.totalTaxBase).toBe(single.taxBase);
  });

  it("A-3: **주식(§94①3호)은 §104⑤ 대상이 아니다** — 비교과세 없음, 합산은 §104① 본문(가목 2) 3억원 구간)", () => {
    // §104⑤ 본문이 「§94①1호ㆍ2호 및 제4호」로 3호를 열거하지 않는다 — 이 사실은 그대로다.
    const r = calculateStockTransferTaxAggregate(
      [listedMajor(300_000_000), listedMajor(300_000_000)],
      "aggregate",
    );
    expect(r.otherAssetComparativeTax).toBeUndefined();
    // 🔴 2026-11-11 갱신(계획서 `stock-major-shareholder-bracket-unit.plan.md`): 종전 단언은 「합계 = 종목별 단순 합」이었다.
    //   그것이 **3억 구간을 종목마다 반복하는 결함**의 옛 동작이었다. 주식은 §104⑤가 아니라 **§104① 본문**
    //   (「해당 과세기간의 양도소득과세표준」)으로 가목 2) 대주주 종목의 과세표준을 합산해 구간을 1회 적용한다.
    //   「주식은 §104⑤ 비대상」(위)과 「주식은 합산 대상」(아래)은 **다른 조항의 이야기**라 둘 다 참이다.
    const g = r.majorProgressiveGroupTax;
    expect(g).toBeDefined();
    expect(g!.adjustment).toBeGreaterThan(0);
    expect(r.totalCalculatedTax).toBe(r.items.reduce((s, x) => s + x.calculatedTax, 0) + g!.adjustment);
  });

  it("A-4: 혼재 — 기타자산만 합산되고 주식분은 그대로 더해진다", () => {
    const r = calculateStockTransferTaxAggregate(
      [otherAsset(300_000_000), otherAsset(300_000_000), listedMajor(300_000_000)],
      "aggregate",
    );
    const c = r.otherAssetComparativeTax!;
    expect(c.itemCount).toBe(2); // 주식은 제외

    const stockTax = r.items
      .filter((x) => x.basicDeductionGroup === "stock")
      .reduce((s, x) => s + x.calculatedTax, 0);
    expect(stockTax).toBeGreaterThan(0);
    expect(r.totalCalculatedTax).toBe(c.aggregatedTax + stockTax);
  });

  it("A-5: 기타자산 **1건**은 §104⑤ 미해당 (「둘 이상 양도」 요건)", () => {
    const r = calculateStockTransferTaxAggregate(
      [otherAsset(300_000_000), listedMajor(300_000_000)],
      "aggregate",
    );
    expect(r.otherAssetComparativeTax).toBeUndefined();
    expect(r.totalCalculatedTax).toBe(r.items.reduce((s, x) => s + x.calculatedTax, 0));
  });

  it("A-6: `each_item` 모드는 종전 동작 유지 (기본공제 중복 허용 진단 모드)", () => {
    const r = calculateStockTransferTaxAggregate(
      [otherAsset(300_000_000), otherAsset(300_000_000)],
      "each_item",
    );
    expect(r.otherAssetComparativeTax).toBeUndefined();
    expect(r.totalCalculatedTax).toBe(r.items.reduce((s, x) => s + x.calculatedTax, 0));
  });

  it("A-7: 불변식 — 합산 누진은 자산별 합보다 **작을 수 없다**(누진의 볼록성)", () => {
    // §104⑤은 MAX인데 1호=2호라 단순 대체로 구현했다. 그 정당성이 이 불변식이다.
    // 구간이 갈리는 여러 조합에서 확인한다.
    for (const [g1, g2] of [
      [50_000_000, 50_000_000],
      [100_000_000, 900_000_000],
      [300_000_000, 300_000_000],
      [1_000_000_000, 1_000_000_000],
    ] as const) {
      const r = calculateStockTransferTaxAggregate(
        [otherAsset(g1), otherAsset(g2)],
        "aggregate",
      );
      const c = r.otherAssetComparativeTax!;
      expect(c.aggregatedTax).toBeGreaterThanOrEqual(c.itemSumTax);
      expect(r.totalCalculatedTax).toBe(Math.max(c.aggregatedTax, c.itemSumTax));
    }
  });

  it("A-8: 종목별 `items`는 **자산 단독 참고값**으로 남는다 (Σ ≠ 합계)", () => {
    // 부동산 정본 `PerPropertyBreakdown.refCalculatedTax`와 같은 규약 —
    // 「Σ ref ≠ 그룹 세액」은 비교과세의 본질이다. 신고서 양식이 두 값을 각각 쓴다.
    const r = calculateStockTransferTaxAggregate(
      [otherAsset(300_000_000), otherAsset(300_000_000)],
      "aggregate",
    );
    expect(r.items.reduce((s, x) => s + x.calculatedTax, 0)).toBe(187_170_000);
    expect(r.totalCalculatedTax).toBe(215_010_000);
    expect(r.totalCalculatedTax).not.toBe(r.items.reduce((s, x) => s + x.calculatedTax, 0));
  });
});

// ============================================================
// SS — §104①9호 카테고리 집합은 **한 벌**이다 (2026-09-01 단일화)
//
// 종전에는 `NBL_HEAVY_CORP_CATEGORIES`가 `stock-transfer-tax.ts`(단건 세율)와
// §104⑤ 계산 파일에 **두 벌** 있었다. 9호 카테고리를 늘릴 때 한쪽만 고치면
// **단건은 +10%p인데 §104⑤ 버킷은 1호로 묶이는** 어긋남이 조용히 난다.
// ⇒ `stock-rate-tables.ts`가 `NBL_HEAVY_CORP_BRACKETS`와 **한 쌍**으로 소유한다.
// ============================================================

import {
  NBL_HEAVY_CORP_CATEGORIES,
  NBL_HEAVY_CORP_BRACKETS,
  BASIC_PROGRESSIVE_BRACKETS,
} from "@/lib/tax-engine/stock-transfer/stock-rate-tables";
import { applyStockTaxRate } from "@/lib/tax-engine/stock-transfer/stock-transfer-rate-calc";

import { passingBlockShareholderGate } from "./_block-shareholder-fixture";
describe("SS §104①9호 집합 단일 소스", () => {
  it("SS-1: 집합은 다목·라목 두 카테고리다", () => {
    expect([...NBL_HEAVY_CORP_CATEGORIES].sort()).toEqual([
      "other_asset_block_shareholder_nbl",
      "other_asset_heavy_re_nbl",
    ]);
  });

  it("SS-2: 표와 짝이 맞는다 — 9호 표 = 기본표 + 10%p (구간 수·경계 동일)", () => {
    expect(NBL_HEAVY_CORP_BRACKETS).toHaveLength(BASIC_PROGRESSIVE_BRACKETS.length);
    NBL_HEAVY_CORP_BRACKETS.forEach((b, i) => {
      expect(b.max).toBe(BASIC_PROGRESSIVE_BRACKETS[i].max);
      // 부동소수 오염 없이 정확히 +0.1 (`0.06 + 0.1 !== 0.16`)
      expect(Math.round((b.rate - BASIC_PROGRESSIVE_BRACKETS[i].rate) * 100)).toBe(10);
    });
  });

  it("SS-3: 🔑 집합의 원소는 실제로 9호 세율을 탄다 — 같은 과세표준에서 비-9호보다 정확히 10%p 높다", () => {
    const BASE = 300_000_000;
    const plain = applyStockTaxRate(BASE, "other_asset_block_shareholder", false, false, new Date("2026-01-01"));
    for (const cat of NBL_HEAVY_CORP_CATEGORIES) {
      const nbl = applyStockTaxRate(BASE, cat, false, false, new Date("2026-01-01"));
      expect(Math.round((nbl.appliedRate - plain.appliedRate) * 100)).toBe(10);
      expect(nbl.calculatedTax).toBeGreaterThan(plain.calculatedTax);
    }
  });

  it("SS-4: 🔑 양성 대조군 — 집합에 없는 기타자산은 기본세율 그대로", () => {
    expect(NBL_HEAVY_CORP_CATEGORIES.has("other_asset_block_shareholder")).toBe(false);
    expect(NBL_HEAVY_CORP_CATEGORIES.has("other_asset_heavy_re")).toBe(false);
  });
});

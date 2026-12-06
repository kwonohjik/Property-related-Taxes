/**
 * U-26 (비상장주식 리뷰 2026-11-28) — 간편평가(V1)에도 상증법 §63③ 최대주주 할증.
 *
 * §63③: 「제1항제1호, 제2항 및 제60조제2항을 적용할 때 … 최대주주등의 주식등(… 중소기업, … 중견기업 및 …
 *   결손금이 있는 법인의 주식등 등 대통령령으로 정하는 주식등은 제외한다)에 대해서는 … 그 가액의 100분의 20을 가산한다」.
 * 간편평가도 제1항제1호나목 평가 → 할증 대상. V2와 같은 calcMaxShareholderPremium(item 수준 키)을 쓴다.
 *
 * 시료(리뷰 probe): 순자산 8억 · 10,000주 · 3년 순손익 각 8천만 · 보유 5,000주 → 1주당 80,000 · 총 400,000,000.
 *   최대주주 + 대기업: 96,000 · 총 480,000,000 (+80,000,000). 종전엔 item 값을 읽지 않아 400,000,000.
 */
import { describe, it, expect } from "vitest";
import { computeStockValuation } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { evaluateUnlistedSimpleStock } from "@/lib/tax-engine/property-valuation-stock";
import { SIMPLE_PREMIUM_CONTINUOUS_LOSS_CHECK_NOTICE } from "@/lib/tax-engine/property-valuation-stock";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedSimplePremiumError } from "@/lib/calc/inheritance-validate-unlisted";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import { refineStockPremiumEra } from "@/lib/validators/inheritance-gift-required-refines";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const item = (p: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "u26",
    category: "unlisted_stock",
    name: "비상장",
    unlistedValuationMode: "simple",
    unlistedStockData: {
      totalShares: 10_000,
      ownedShares: 5_000,
      weightedNetIncome: 0,
      netIncomeY1: 80_000_000,
      netIncomeY2: 80_000_000,
      netIncomeY3: 80_000_000,
      capitalizationRate: 0.1,
      netAssetValue: 800_000_000,
    },
    ...p,
  }) as unknown as EstateItem;

const D = "2026-06-01";
const zodPaths = (it: EstateItem) => {
  const r = estateItemSchema.safeParse(JSON.parse(JSON.stringify(it)));
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

/** 평가기준일이 필요한 연혁·규모 입력은 루트 refine(상속 deathDate·증여 giftDate)이 본다 — 경로 모음 */
const rootPaths = (it: EstateItem, date: string) => {
  const paths: string[] = [];
  refineStockPremiumEra([it], date, "estateItems", {
    addIssue: (i: { path?: (string | number)[] }) => paths.push((i.path ?? []).join(".")),
  } as never);
  return paths;
};

describe("U-26 — 간편평가 §63③ 최대주주 할증", () => {
  it("비최대주주: 400,000,000 (불변)", () => {
    expect(computeStockValuation(item(), D)).toBe(400_000_000);
  });

  it("최대주주 + 대기업: 1주당 96,000 · 총 480,000,000 (종전 400,000,000 · +80,000,000) — 세액 경로 evaluateAllEstateItems도 같다", () => {
    const it = item({ isMaxShareholder: true, companySize: "large" });
    const sv = evaluateUnlistedSimpleStock(it, new Date(D))!;
    expect(sv.perShare.perShareFinalValue).toBe(80_000);
    expect(sv.premium.premiumRate).toBe(0.2);
    expect(sv.perShareForReporting).toBe(96_000);
    expect(computeStockValuation(it, D)).toBe(480_000_000);
    expect(evaluateAllEstateItems([it], D)[0].valuatedAmount).toBe(480_000_000);
  });

  it("중소기업(§53⑧9호) 배제 → 400,000,000", () => {
    const it = item({ isMaxShareholder: true, companySize: "small" });
    expect(computeStockValuation(it, D)).toBe(400_000_000);
    expect(evaluateUnlistedSimpleStock(it, new Date(D))!.premium.exclusionReason).toBe("small_medium_enterprise");
  });

  it("중견기업: 평가기준일 2022-06-01은 할증 480,000,000 · 2026-06-01은 배제 400,000,000 (V2와 같은 연혁)", () => {
    const it = item({ isMaxShareholder: true, companySize: "medium" });
    expect(computeStockValuation(it, "2022-06-01")).toBe(480_000_000);
    expect(computeStockValuation(it, D)).toBe(400_000_000);
  });

  // §53⑧1호는 「법인세법」 §14② 결손금 기준 — 순손익액(§56④)으로 자동 배제하지 않는다. V2처럼 사용자 선언(배제 사유 1호)만 본다.
  //   (리뷰 후속: 종전엔 deriveContinuousLoss(순손익 ≤ 0)로 자동 배제해 「배제 사유 없음」을 골라도 할증이 빠졌다)
  it("3년 순손익 모두 0 이하 + 배제 사유 없음: 할증 적용 + 확인 필요 고지 (종전 자동 배제 320,000,000 → 384,000,000)", () => {
    const it = item({
      isMaxShareholder: true,
      companySize: "large",
      premiumExclusionReason: "none",
      unlistedStockData: { ...item().unlistedStockData!, netIncomeY1: -1, netIncomeY2: 0, netIncomeY3: -5 },
    });
    const sv = evaluateUnlistedSimpleStock(it, new Date(D))!;
    expect(sv.perShare.perShareFinalValue).toBe(64_000);
    expect(sv.premium.exclusionReason).toBeUndefined();
    expect(sv.premium.premiumRate).toBe(0.2);
    expect(sv.perShareForReporting).toBe(76_800);
    expect(computeStockValuation(it, D)).toBe(384_000_000);
    expect(sv.premiumNotices).toContain(SIMPLE_PREMIUM_CONTINUOUS_LOSS_CHECK_NOTICE);
  });

  it("리뷰 probe — 순자산 8억·10,000주 전부 보유·순손익 0·0·0: 640,000,000 → 768,000,000 (V2 토글 OFF와 같음)", () => {
    const it = item({
      isMaxShareholder: true,
      companySize: "large",
      premiumExclusionReason: "none",
      unlistedStockData: { ...item().unlistedStockData!, ownedShares: 10_000, netIncomeY1: 0, netIncomeY2: 0, netIncomeY3: 0 },
    });
    expect(computeStockValuation(it, D)).toBe(768_000_000);
    expect(evaluateAllEstateItems([it], D)[0].valuatedAmount).toBe(768_000_000);
  });

  it("배제 사유 「§53⑧1호」를 직접 고르면 배제 → 320,000,000 · 고지 없음", () => {
    const it = item({
      isMaxShareholder: true,
      companySize: "large",
      premiumExclusionReason: "continuous_loss_3y",
      unlistedStockData: { ...item().unlistedStockData!, netIncomeY1: -1, netIncomeY2: 0, netIncomeY3: -5 },
    });
    const sv = evaluateUnlistedSimpleStock(it, new Date(D))!;
    expect(sv.premium.exclusionReason).toBe("continuous_loss_3y");
    expect(sv.perShareForReporting).toBe(64_000);
    expect(computeStockValuation(it, D)).toBe(320_000_000);
    expect(sv.premiumNotices).not.toContain(SIMPLE_PREMIUM_CONTINUOUS_LOSS_CHECK_NOTICE);
  });

  it("순손익이 양수인 해는 고지하지 않는다 (기본 시료 480,000,000)", () => {
    const sv = evaluateUnlistedSimpleStock(item({ isMaxShareholder: true, companySize: "large" }), new Date(D))!;
    expect(sv.premiumNotices).not.toContain(SIMPLE_PREMIUM_CONTINUOUS_LOSS_CHECK_NOTICE);
  });

  it("§55③3호 영업권 판정은 종전대로 순손익 0 이하로 본다 (§53⑧1호와 별개)", () => {
    const it = item({ unlistedStockData: { ...item().unlistedStockData!, netIncomeY1: -1, netIncomeY2: 0, netIncomeY3: -5 } });
    expect(evaluateUnlistedSimpleStock(it, new Date(D))!.perShare.goodwill.excludedByLaw).toBe("continuous_loss_3y");
  });

  it("정식평가 모드의 item 수준 키는 ⑧·⑫가 보지 않는다(정식평가는 V2 안의 같은 키를 검사)", () => {
    const it = item({ isMaxShareholder: true, unlistedValuationMode: "formal" });
    expect(unlistedSimplePremiumError(it)).toBeNull();
    expect(zodPaths(it)).not.toContain("companySize");
  });

  it("⑧·⑫ parity — 최대주주 + 기업 규모 없음: ⑧ 차단 · ⑫ 루트 refine companySize 400 · 엔진은 할증 없음", () => {
    const it = item({ isMaxShareholder: true });
    expect(validateUnlistedStockV2(it)).toContain("기업 규모");
    expect(rootPaths(it, D)).toContain("estateItems.0.companySize");
    expect(computeStockValuation(it, D)).toBe(400_000_000);
  });

  it("⑧·⑫ parity — 「9호 + 대기업」: 둘 다 차단", () => {
    const it = item({ isMaxShareholder: true, companySize: "large", premiumExclusionReason: "small_medium_enterprise" });
    expect(validateUnlistedStockV2(it)).toContain("9호");
    expect(zodPaths(it)).toContain("premiumExclusionReason");
  });

  it("⑧ — §53⑧2호 선택 + 매매계약일 없음 차단 (V2 ⑧과 같은 규칙 · ⑫는 V2처럼 통과)", () => {
    const it = item({ isMaxShareholder: true, companySize: "large", premiumExclusionReason: "all_sold_within_6m" });
    expect(validateUnlistedStockV2(it)).toContain("매매계약일");
    expect(zodPaths(it)).toEqual([]);
  });

  it("정상 입력은 ⑧·⑫ 모두 통과 + ⑫가 item 수준 키를 strip하지 않는다", () => {
    const it = item({ isMaxShareholder: true, companySize: "large", premiumExclusionReason: "none" });
    expect(validateUnlistedStockV2(it)).toBeNull();
    const r = estateItemSchema.safeParse(JSON.parse(JSON.stringify(it)));
    expect(r.success).toBe(true);
    const parsed = r.success ? (r.data as unknown as EstateItem) : undefined;
    expect(parsed?.isMaxShareholder).toBe(true);
    expect(parsed?.companySize).toBe("large");
  });
});

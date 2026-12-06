/**
 * §63③ 최대주주 할증 평가기준일별 입력 — ⑧↔⑫ parity (2026-12-06).
 *
 * ⑧ validateListedStockBesshi·unlistedSimplePremiumError·validateUnlistedStockV2·buildStockValuationResult 와
 * ⑫ 루트 refine(refineStockPremiumEra)·V2 스키마가 같은 술어(premiumEraInputIssues)로 같은 입력을 막고 통과시킨다.
 */
import { describe, it, expect } from "vitest";
import { validateListedStockBesshi } from "@/lib/calc/inheritance-validate";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedSimplePremiumError } from "@/lib/calc/inheritance-validate-unlisted";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import { refineStockPremiumEra } from "@/lib/validators/inheritance-gift-required-refines";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import {
  MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE,
  PREMIUM_BEFORE_1997_MESSAGE,
  PREMIUM_REASON_UNAVAILABLE_2000_2002_MESSAGE,
  PREMIUM_REASON_UNAVAILABLE_BEFORE_2000_MESSAGE,
} from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const rootIssues = (it: EstateItem, date: string, key: "estateItems" | "giftItems" = "estateItems") => {
  const out: { path: string; message: string }[] = [];
  refineStockPremiumEra([it], date, key, {
    addIssue: (i: { path?: (string | number)[]; message?: string }) =>
      out.push({ path: (i.path ?? []).join("."), message: i.message ?? "" }),
  } as never);
  return out;
};

const listed = (over: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "l",
    name: "상장",
    category: "listed_stock",
    listedStockAvgPrice: 50_000,
    listedStockShares: 10_000,
    isMaxShareholder: true,
    companySize: "large",
    ...over,
  }) as EstateItem;

const simple = (over: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "u",
    name: "비상장",
    category: "unlisted_stock",
    unlistedValuationMode: "simple",
    unlistedStockData: {
      totalShares: 10_000, ownedShares: 5_000, weightedNetIncome: 0,
      netIncomeY1: 80_000_000, netIncomeY2: 80_000_000, netIncomeY3: 80_000_000,
      capitalizationRate: 0.1, netAssetValue: 800_000_000,
    },
    isMaxShareholder: true,
    companySize: "large",
    ...over,
  }) as unknown as EstateItem;

type Row = [string, string, Partial<EstateItem>, string | null]; // [설명, 평가기준일, 덮어쓰기, 기대 메시지(null=통과)]
const ROWS: Row[] = [
  ["1997 전 → 차단", "1996-12-31", {}, PREMIUM_BEFORE_1997_MESSAGE],
  ["1997.1.1. 규모 없이 통과(규모 무관)", "1997-01-01", { companySize: undefined }, null],
  ["1999 배제 사유 → 차단", "1999-12-31", { premiumExclusionReason: "liquidation_confirmed" }, PREMIUM_REASON_UNAVAILABLE_BEFORE_2000_MESSAGE],
  ["1999 결손 사유 → 차단(당시 없음)", "1999-12-31", { premiumExclusionReason: "continuous_loss_3y" }, PREMIUM_REASON_UNAVAILABLE_BEFORE_2000_MESSAGE],
  ["2000 결손 사유 → 통과", "2000-01-01", { premiumExclusionReason: "continuous_loss_3y", companySize: undefined }, null],
  ["2002 그 밖 사유 → 차단", "2002-12-31", { premiumExclusionReason: "liquidation_confirmed" }, PREMIUM_REASON_UNAVAILABLE_2000_2002_MESSAGE],
  ["2002 50% 초과 미입력 → 차단", "2002-12-31", { companySize: undefined }, MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE],
  ["2002 50% 초과 입력 → 통과(규모 없이)", "2002-12-31", { companySize: undefined, isMaxShareholderOver50: false }, null],
  ["2003 규모 없음 → 차단(규모 필수)", "2003-01-01", { companySize: undefined, isMaxShareholderOver50: false }, "기업 규모"],
  ["2010 대기업 50% 미입력 → 차단", "2010-06-30", {}, MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE],
  ["2010 대기업 50% 입력 → 통과", "2010-06-30", { isMaxShareholderOver50: true }, null],
  ["2010 중소 50% 미입력 → 통과(조특법 제외로 0)", "2010-06-30", { companySize: "small" }, null],
  ["2004 중소 50% 미입력 → 차단(10·15)", "2004-12-31", { companySize: "small" }, MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE],
  ["2010 0이 되는 사유 → 50% 불필요", "2010-06-30", { premiumExclusionReason: "liquidation_confirmed" }, null],
  ["2010 2호(전부매각) → 50% 필요", "2010-06-30", { premiumExclusionReason: "all_sold_within_6m" }, MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE],
  ["2020.1.1. 50% 미입력 → 통과", "2020-01-01", {}, null],
  ["최대주주 아님 → 1997 전도 통과", "1990-01-01", { isMaxShareholder: false }, null],
];

describe("상장 ⑧ validateListedStockBesshi ↔ ⑫ 루트 refine", () => {
  it.each(ROWS)("%s (%s)", (_n, date, over, msg) => {
    const item = listed(over);
    const e8 = validateListedStockBesshi(item, date);
    const e12 = rootIssues(item, date);
    if (msg === null) {
      expect(e8).toBeNull();
      expect(e12).toEqual([]);
    } else {
      expect(e8).toContain(msg);
      expect(e12.some((i) => i.message.includes(msg))).toBe(true);
    }
  });
});

describe("비상장 간편(V1) ⑧ unlistedSimplePremiumError ↔ ⑫ 루트 refine", () => {
  it.each(ROWS)("%s (%s)", (_n, date, over, msg) => {
    const item = simple(over);
    const e8 = unlistedSimplePremiumError(item, date);
    const e12 = rootIssues(item, date);
    if (msg === null) {
      expect(e8).toBeNull();
      expect(e12).toEqual([]);
    } else {
      expect(e8).toContain(msg);
      expect(e12.some((i) => i.message.includes(msg))).toBe(true);
    }
  });
  it("증여 giftItems 키도 같은 경로로 막는다", () => {
    const issues = rootIssues(simple(), "2010-06-30", "giftItems");
    expect(issues[0]?.path).toBe("giftItems.0.isMaxShareholderOver50");
  });
  it("1997 전은 isMaxShareholder 칸에 붙는다", () => {
    expect(rootIssues(listed(), "1996-12-31")[0]?.path).toBe("estateItems.0.isMaxShareholder");
  });
});

describe("비상장 정식(V2) ⑧ validateUnlistedStockV2 ↔ ⑫ V2 스키마", () => {
  const v2raw = (date: string, over: Record<string, unknown> = {}) => ({
    corpName: "주식회사",
    businessStartDate: "1990-01-01",
    evaluationDate: date,
    faceValuePerShare: 5_000,
    totalShares: 180_000,
    ownedShares: 180_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2021", fiscalYearEndDate: "1999-12-31", taxableIncome: 1 },
      { fiscalYearLabel: "2020", fiscalYearEndDate: "1998-12-31", taxableIncome: 1 },
      { fiscalYearLabel: "2019", fiscalYearEndDate: "1997-12-31", taxableIncome: 1 },
    ],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
      otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0,
      corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
      retirementProvision: 0, otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0,
      deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: true,
    companySize: "large",
    ...over,
  });
  const eraMsgs = (r: ReturnType<typeof unlistedStockValuationV2Schema.safeParse>) =>
    r.success ? [] : r.error.issues.map((i) => i.message);

  const cases: Array<[string, string, Record<string, unknown>, string | null]> = [
    ["1997 전", "1996-12-31", {}, PREMIUM_BEFORE_1997_MESSAGE],
    ["1999 결손 토글", "1999-12-31", { isContinuousLossLastThreeYears: true }, PREMIUM_REASON_UNAVAILABLE_BEFORE_2000_MESSAGE],
    ["2002 그 밖 사유", "2002-12-31", { premiumExclusionReason: "liquidation_confirmed" }, PREMIUM_REASON_UNAVAILABLE_2000_2002_MESSAGE],
    ["2010 50% 미입력", "2010-06-30", {}, MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE],
    ["2010 50% 입력", "2010-06-30", { isMaxShareholderOver50: false }, null],
    ["2010 결손 토글 → 0이라 50% 불필요", "2010-06-30", { isContinuousLossLastThreeYears: true }, null],
    ["2020.1.1. 50% 미입력", "2020-01-01", {}, null],
  ];
  it.each(cases)("%s (%s)", (_n, date, over, msg) => {
    const raw = v2raw(date, over);
    const parsed = unlistedStockValuationV2Schema.safeParse(raw);
    // ⑧은 Date 필드를 읽으므로 ⑫ 파싱 결과(Date 변환 후)를 그대로 쓴다 — 파싱이 다른 이유로 실패하면 era 메시지만 본다
    const item = {
      id: "u2", name: "비상장", category: "unlisted_stock",
      unlistedStockValuationV2: parsed.success
        ? parsed.data
        : { ...raw, evaluationDate: new Date(`${date}T00:00:00Z`), businessStartDate: new Date("1990-01-01T00:00:00Z") },
    } as unknown as EstateItem;
    const e8 = validateUnlistedStockV2(item, { evaluationDateFallback: date });
    const e12 = eraMsgs(parsed);
    if (msg === null) {
      expect(e12.some((m) => m === MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE || m === PREMIUM_BEFORE_1997_MESSAGE)).toBe(false);
      expect(e8 ?? "").not.toContain("할증");
    } else {
      expect(e12).toContain(msg);
      expect(e8).toContain(msg);
    }
  });
});

describe("주식 평가 도구 buildStockValuationResult — 상장 할증 검증 구멍 메움", () => {
  it("상장 최대주주 + 규모 미입력(2024) → 종전 조용히 0% 할증 → 이제 오류", () => {
    const r = buildStockValuationResult([listed({ companySize: undefined })], "2024-06-01");
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].message).toContain("기업 규모");
  });
  it("2010 평가기준일 + 50% 미입력 → 오류 · 입력하면 평가(30%)", () => {
    expect(buildStockValuationResult([listed()], "2010-06-30").errors[0]?.message).toContain(MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE);
    const ok = buildStockValuationResult([listed({ isMaxShareholderOver50: true })], "2010-06-30");
    expect(ok.errors).toEqual([]);
    expect(ok.totalValuationAmount).toBe(650_000_000);
  });
});

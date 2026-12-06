/**
 * §63③ 최대주주 할증률 평가기준일별 연혁 anchor (2026-12-06).
 *
 * 근거(KoreanLaw MCP 시행본 실독): 1997.1.1.본 MST 51688(10%) · 2000.1.1.본 MST 52170(20·30, 결손 제외) · 2003.1.1.본 MST 51829(중소 10·15)
 * · 2019.12.25.본 MST 206048 · 조특법 §100의2(66205)·§101(205929) · 법률 제16846호 부칙 §2(2020.1.1. 30% 단계 폐지).
 * 기댓값은 ⑥ 66,000원 × 100분의 (100+가산율) 정수 곱 — 10% 72,600 · 15% 75,900 · 20% 79,200 · 30% 85,800.
 * 부동소수 함정: ⑥ 100원 × `1 + 0.15` = 114(115가 맞다).
 */
import { describe, it, expect } from "vitest";
import { calcMaxShareholderPremium } from "@/lib/tax-engine/property-valuation/max-shareholder-premium";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation-stock";
import {
  applyPremiumPercent,
  isCompanySizeRelevant,
  isOver50InputRequired,
  isPremiumBeforeSupportedEra,
  isPremiumExclusionUnavailable,
  premiumEraInputIssue,
  MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE,
  PREMIUM_BEFORE_1997_MESSAGE,
} from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

const prem = (
  date: string,
  companySize: "small" | "medium" | "large",
  over50?: boolean,
  extra: Partial<Parameters<typeof calcMaxShareholderPremium>[0]> = {},
) =>
  calcMaxShareholderPremium({
    finalPerShareValue: 66_000,
    isMaxShareholder: true,
    companySize,
    valuationDate: d(date),
    isMaxShareholderOver50: over50,
    ...extra,
  });

describe("정수 곱 — 부동소수 함정", () => {
  it("⑥ 100원 × 115% = 115 (부동소수 `1 + 0.15` 곱은 114)", () => {
    expect(Math.floor(100 * (1 + 0.15))).toBe(114);
    expect(applyPremiumPercent(100, 15)).toBe(115);
    expect(applyPremiumPercent(100, 10)).toBe(110);
    expect(applyPremiumPercent(66_000, 10)).toBe(72_600);
    expect(applyPremiumPercent(66_000, 15)).toBe(75_900);
    expect(applyPremiumPercent(66_000, 20)).toBe(79_200);
    expect(applyPremiumPercent(66_000, 30)).toBe(85_800);
  });
});

describe("calcMaxShareholderPremium — 평가기준일 × 규모 × 50% 초과", () => {
  const cases: Array<[string, "small" | "medium" | "large", boolean | undefined, number, number]> = [
    // [평가기준일, 규모, 50% 초과, 퍼센트, ⑧]
    ["1997-01-01", "large", undefined, 10, 72_600],
    ["1999-12-31", "large", undefined, 10, 72_600],
    ["1999-12-31", "small", true, 10, 72_600], // 규모·50%는 이 구간 무관
    ["2000-01-01", "large", false, 20, 79_200],
    ["2000-01-01", "large", true, 30, 85_800],
    ["2002-12-31", "small", true, 30, 85_800], // 2003 전 중소기업 구분 없음
    ["2002-12-31", "medium", false, 20, 79_200],
    ["2003-01-01", "small", false, 10, 72_600],
    ["2003-01-01", "small", true, 15, 75_900],
    ["2003-01-01", "large", true, 30, 85_800],
    ["2003-01-01", "medium", false, 20, 79_200], // 중견 구분 없음(중소 외 전부 일반)
    ["2004-12-31", "small", true, 15, 75_900],
    ["2005-01-01", "small", true, 0, 66_000], // 조특법 §100의2·§101
    ["2019-12-31", "small", false, 0, 66_000],
    ["2019-12-31", "large", true, 30, 85_800],
    ["2019-12-31", "large", false, 20, 79_200],
    ["2020-01-01", "large", true, 20, 79_200], // 30% 단계 폐지 — 50% 입력 무시
    ["2020-01-01", "small", undefined, 0, 66_000], // §53⑧9호
    ["2022-12-31", "medium", undefined, 20, 79_200],
    ["2023-01-01", "medium", undefined, 0, 66_000],
  ];
  it.each(cases)("%s %s over50=%s → %s%% · ⑧ %s", (date, size, over50, pct, per) => {
    const r = prem(date, size, over50);
    expect(r.premiumPercent).toBe(pct);
    expect(r.premiumPerShare).toBe(per);
    expect(r.premiumRate).toBe(pct / 100);
  });

  it("규모 배제 근거 — 2005~2019 중소=조특법, 2020~ 중소=§53⑧9호", () => {
    expect(prem("2012-05-01", "small", false).smeExcludedBy).toBe("tax_special");
    expect(prem("2020-01-01", "small").smeExcludedBy).toBe("decree_53_8_9");
    expect(prem("2012-05-01", "small", false).exclusionReason).toBe("small_medium_enterprise");
  });

  it("50% 초과 미입력(2000~2019, 도달 불가 방어) → 낮은 가산율 + over50Missing", () => {
    const r = prem("2010-01-01", "large", undefined);
    expect(r.premiumPercent).toBe(20);
    expect(r.over50Missing).toBe(true);
    expect(prem("2003-06-01", "small", undefined).premiumPercent).toBe(10);
  });

  it("1997.1.1. 전(도달 불가 방어) — 1997.1.1. 시행본 10%로 계산하되 예외는 던지지 않는다", () => {
    expect(prem("1996-12-31", "large").premiumPercent).toBe(10);
  });
});

describe("당시 없던 배제 사유 — 엔진은 무시하고 고지", () => {
  it("1999.12.31. 이전 — 결손 토글·배제 사유 모두 무시 → 10%", () => {
    const loss = prem("1999-12-31", "large", undefined, { isContinuousLossLastThreeYears: true });
    expect(loss.premiumPercent).toBe(10);
    expect(loss.reasonIgnored).toBe(true);
    const reason = prem("1999-12-31", "large", undefined, { explicitExclusionReason: "liquidation_confirmed" });
    expect(reason.premiumPercent).toBe(10);
    expect(reason.reasonIgnored).toBe(true);
  });
  it("2000~2002 — 3년 계속 결손만 인정(법 §63③ 본문), 그 밖 사유는 무시", () => {
    expect(prem("2001-06-30", "large", false, { isContinuousLossLastThreeYears: true }).premiumPercent).toBe(0);
    const other = prem("2002-12-31", "large", false, { explicitExclusionReason: "liquidation_confirmed" });
    expect(other.premiumPercent).toBe(20);
    expect(other.reasonIgnored).toBe(true);
  });
  it("2003.1.1. 이후 — 령 §53⑤ 사유 인정", () => {
    const r = prem("2003-01-01", "large", true, { explicitExclusionReason: "liquidation_confirmed" });
    expect(r.premiumPercent).toBe(0);
    expect(r.exclusionReason).toBe("liquidation_confirmed");
  });
});

describe("술어 — ⑧·⑫·UI 단일 소스", () => {
  const max = { isMaxShareholder: true } as const;
  it("isOver50InputRequired — 2000.1.1.~2019.12.31. 경계", () => {
    expect(isOver50InputRequired({ ...max, companySize: "large" }, "1999-12-31")).toBe(false);
    expect(isOver50InputRequired({ ...max, companySize: "large" }, "2000-01-01")).toBe(true);
    expect(isOver50InputRequired({ ...max, companySize: "large" }, "2019-12-31")).toBe(true);
    expect(isOver50InputRequired({ ...max, companySize: "large" }, "2020-01-01")).toBe(false);
    expect(isOver50InputRequired({ ...max, companySize: "large" }, undefined)).toBe(false);
    expect(isOver50InputRequired({ isMaxShareholder: false }, "2010-01-01")).toBe(false);
  });
  it("isOver50InputRequired — 중소 2005~2019는 0이라 불필요 · 2003~2004는 필요", () => {
    expect(isOver50InputRequired({ ...max, companySize: "small" }, "2004-12-31")).toBe(true);
    expect(isOver50InputRequired({ ...max, companySize: "small" }, "2005-01-01")).toBe(false);
    expect(isOver50InputRequired({ ...max, companySize: "small" }, "2002-12-31")).toBe(true);
  });
  it("isOver50InputRequired — 0이 되는 사유가 있으면 불필요, 2호(전부매각)는 필요", () => {
    expect(isOver50InputRequired({ ...max, companySize: "large", premiumExclusionReason: "liquidation_confirmed" }, "2010-01-01")).toBe(false);
    expect(isOver50InputRequired({ ...max, companySize: "large", premiumExclusionReason: "all_sold_within_6m" }, "2010-01-01")).toBe(true);
    expect(isOver50InputRequired({ ...max, companySize: "large", isContinuousLossLastThreeYears: true }, "2010-01-01")).toBe(false);
    expect(isOver50InputRequired({ ...max, companySize: "large", premiumExclusionReason: "continuous_loss_3y" }, "2001-01-01")).toBe(false);
  });
  it("isCompanySizeRelevant — 2003.1.1. 경계 · 날짜 없음=true", () => {
    expect(isCompanySizeRelevant("2002-12-31")).toBe(false);
    expect(isCompanySizeRelevant("2003-01-01")).toBe(true);
    expect(isCompanySizeRelevant(undefined)).toBe(true);
  });
  it("isPremiumExclusionUnavailable — 1999 이전 전부 · 2000~2002 결손 외", () => {
    expect(isPremiumExclusionUnavailable({ ...max, premiumExclusionReason: "continuous_loss_3y" }, "1999-12-31")).toBe(true);
    expect(isPremiumExclusionUnavailable({ ...max, isContinuousLossLastThreeYears: true }, "1999-12-31")).toBe(true);
    expect(isPremiumExclusionUnavailable({ ...max, premiumExclusionReason: "none" }, "1999-12-31")).toBe(false);
    expect(isPremiumExclusionUnavailable({ ...max, premiumExclusionReason: "continuous_loss_3y" }, "2000-01-01")).toBe(false);
    expect(isPremiumExclusionUnavailable({ ...max, premiumExclusionReason: "all_sold_within_6m" }, "2002-12-31")).toBe(true);
    expect(isPremiumExclusionUnavailable({ ...max, premiumExclusionReason: "all_sold_within_6m" }, "2003-01-01")).toBe(false);
    expect(isPremiumExclusionUnavailable({ isMaxShareholder: false, premiumExclusionReason: "liquidation_confirmed" }, "1999-01-01")).toBe(false);
  });
  it("isPremiumBeforeSupportedEra — 1997.1.1. 경계", () => {
    expect(isPremiumBeforeSupportedEra("1996-12-31")).toBe(true);
    expect(isPremiumBeforeSupportedEra("1997-01-01")).toBe(false);
    expect(isPremiumBeforeSupportedEra(undefined)).toBe(false);
  });
  it("premiumEraInputIssue — 1997 전 → 당시 없던 사유 → 50% 미입력 순", () => {
    expect(premiumEraInputIssue({ ...max, companySize: "large" }, "1996-12-31")?.message).toBe(PREMIUM_BEFORE_1997_MESSAGE);
    expect(premiumEraInputIssue({ ...max, companySize: "large", premiumExclusionReason: "liquidation_confirmed" }, "1998-01-01")?.field).toBe("premiumExclusionReason");
    expect(premiumEraInputIssue({ ...max, companySize: "large" }, "2010-01-01")?.message).toBe(MAX_SHAREHOLDER_OVER_50_REQUIRED_MESSAGE);
    expect(premiumEraInputIssue({ ...max, companySize: "large", isMaxShareholderOver50: false }, "2010-01-01")).toBeNull();
    expect(premiumEraInputIssue({ ...max, companySize: "large" }, "2020-01-01")).toBeNull();
    expect(premiumEraInputIssue({ isMaxShareholder: false }, "1990-01-01")).toBeNull();
  });
});

describe("상장주식 evaluateListedStock — 50,000원 × 10,000주", () => {
  const listed = (over: Partial<EstateItem> = {}): EstateItem =>
    ({
      id: "l1",
      category: "listed_stock",
      name: "상장",
      listedStockAvgPrice: 50_000,
      listedStockShares: 10_000,
      isMaxShareholder: true,
      companySize: "large",
      ...over,
    }) as EstateItem;
  const ev = (date: string, over: Partial<EstateItem> = {}) =>
    evaluateListedStock(listed(over), { valuationDate: d(date) });

  it("1998-06-30 → 10% 55,000 × 10,000 = 550,000,000 + 평가기간 3개월 확인 필요", () => {
    const r = ev("1998-06-30", { companySize: undefined });
    expect(r.valuatedAmount).toBe(550_000_000);
    expect(r.besshiData?.page1Values.majorShareholderPercent).toBe(10);
    expect(r.warnings.some((w) => w.includes("평가기준일 전 3개월"))).toBe(true);
    expect(r.breakdown?.some((b) => b.label.includes("110%"))).toBe(true);
  });
  it("2010-06-30 + 50% 초과 → 30% 65,000 × 10,000 = 650,000,000", () => {
    const r = ev("2010-06-30", { isMaxShareholderOver50: true });
    expect(r.valuatedAmount).toBe(650_000_000);
    expect(r.besshiData?.page1Values.majorShareholderRate).toBe(0.3);
    expect(r.breakdown?.some((b) => b.label.includes("130%"))).toBe(true);
  });
  it("2010-06-30 + 50% 이하 → 20% 600,000,000", () => {
    expect(ev("2010-06-30", { isMaxShareholderOver50: false }).valuatedAmount).toBe(600_000_000);
  });
  it("2004-06-30 중소 + 50% 초과 → 15% 57,500 × 10,000 = 575,000,000", () => {
    expect(ev("2004-06-30", { companySize: "small", isMaxShareholderOver50: true }).valuatedAmount).toBe(575_000_000);
  });
  it("2012-06-30 중소 → 0 (조특법 §100의2·§101) 500,000,000", () => {
    const r = ev("2012-06-30", { companySize: "small", premiumExclusionReason: "small_medium_enterprise", isMaxShareholderOver50: false });
    expect(r.valuatedAmount).toBe(500_000_000);
    expect(r.warnings.some((w) => w.includes("구 조특법 §100의2·§101"))).toBe(true);
  });
  it("2020-01-01 → 20% 600,000,000 (50% 입력 무시) · 20% 회귀", () => {
    expect(ev("2020-01-01", { isMaxShareholderOver50: true }).valuatedAmount).toBe(600_000_000);
    expect(ev("2024-03-01").valuatedAmount).toBe(600_000_000);
  });
});

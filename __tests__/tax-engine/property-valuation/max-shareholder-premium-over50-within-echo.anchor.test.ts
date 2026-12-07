/**
 * §63③ 100분의 50 「이하」 입력도 결과 고지에 남긴다 (2026-12-07).
 *
 * 종전: 평가기준일 2000.1.1.~2019.12.31. 최대주주 — 「초과」는 「초과 보유(입력)해 100분의 30」, 「미입력」은 「확인 필요 … 20」을
 *   고지했지만 「이하」만 아무 고지가 없어 결과에서 20%가 어떤 입력으로 나왔는지 보이지 않았다(상장·간편·V2 공용 함수).
 * 계산은 바뀌지 않는다(가산율 20 · 2003~2004 중소기업 10).
 */
import { describe, it, expect } from "vitest";
import { maxShareholderPremiumEraNotices } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { createDefaultUnlistedStockV2 } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const d = (s: string) => toDate(s, "anchor");
const joined = (n: string[]) => n.join("\n");
const WITHIN = "100분의 50 이하를 보유(입력)해";

describe("공용 고지 함수", () => {
  it("2015 대기업 · 이하 → 100분의 20 가산 고지(초과면 30)", () => {
    const t = joined(maxShareholderPremiumEraNotices({ companySize: "large", premiumRate: 0.2, valuationDate: d("2015-06-02"), isOver50: false }));
    expect(t).toContain("최대주주등이 발행주식총수등의 100분의 50 이하를 보유(입력)해 100분의 20을 가산했습니다(100분의 50 초과면 100분의 30");
  });
  it("2018 대기업 · 이하 → 분모 「의결권 있는 발행주식총수 또는 출자총액」", () => {
    const t = joined(maxShareholderPremiumEraNotices({ companySize: "large", premiumRate: 0.2, valuationDate: d("2018-06-02"), isOver50: false }));
    expect(t).toContain("의결권 있는 발행주식총수 또는 출자총액(상증법 법률 제14388호 부칙 §2)의 100분의 50 이하를 보유(입력)해 100분의 20");
  });
  it("2003 중소기업 · 이하 → 100분의 10 (초과면 15)", () => {
    const t = joined(maxShareholderPremiumEraNotices({ companySize: "small", premiumRate: 0.1, valuationDate: d("2003-06-30"), isOver50: false }));
    expect(t).toContain(`${WITHIN} 100분의 10을 가산했습니다(100분의 50 초과면 100분의 15`);
  });
  it("2020 이후(단계 폐지)·할증 없음은 고지하지 않는다", () => {
    expect(joined(maxShareholderPremiumEraNotices({ companySize: "large", premiumRate: 0.2, valuationDate: d("2020-01-01"), isOver50: false }))).not.toContain(WITHIN);
    expect(joined(maxShareholderPremiumEraNotices({ companySize: "large", premiumRate: 0, valuationDate: d("2015-06-02"), isOver50: false }))).not.toContain(WITHIN);
  });
});

describe("결과 경로 — V2 정식평가 · 상장", () => {
  const def = createDefaultUnlistedStockV2();
  const fy = (y: string) => ({ fiscalYearLabel: y, fiscalYearEndDate: d(`${y}-12-31`), taxableIncome: 5_000_000_000 });
  const v2 = (isMaxShareholderOver50: boolean): UnlistedStockValuationInput => ({
    ...def,
    totalShares: 100_000,
    ownedShares: 10_000,
    evaluationDate: d("2015-06-02"),
    businessStartDate: d("2000-01-01"),
    fiscalYears: [fy("2014"), fy("2013"), fy("2012")],
    netAssetValueRaw: { ...def.netAssetValueRaw, bsTotalAssets: 50_000_000_000 },
    isMaxShareholder: true,
    companySize: "large",
    isMaxShareholderOver50,
  });
  it("V2 · 이하 → 20% + 결과 warnings(상속·증여 평가 결과까지)에 이하 고지", () => {
    const r = evaluateUnlistedStockV2(v2(false));
    expect(r.premiumPercent).toBe(20);
    expect(joined(r.warnings)).toContain(WITHIN);
    const item = { id: "u", category: "unlisted_stock", name: "비상장", unlistedValuationMode: "formal", unlistedStockValuationV2: v2(false) } as EstateItem;
    expect(joined(evaluateAllEstateItems([item], "2015-06-02")[0].warnings ?? [])).toContain(WITHIN);
  });
  it("V2 · 초과 → 30% · 이하 고지 없음", () => {
    const r = evaluateUnlistedStockV2(v2(true));
    expect(r.premiumPercent).toBe(30);
    expect(joined(r.warnings)).not.toContain(WITHIN);
  });
  it("상장 · 이하 → 결과 warnings에 이하 고지", () => {
    const item = {
      id: "l", category: "listed_stock", name: "상장", listedStockAvgPrice: 10_000, listedStockShares: 100,
      isMaxShareholder: true, companySize: "large", isMaxShareholderOver50: false,
    } as EstateItem;
    const r = evaluateAllEstateItems([item], "2015-06-02")[0];
    expect(r.valuatedAmount).toBe(1_200_000);
    expect(joined(r.warnings ?? [])).toContain(WITHIN);
  });
});

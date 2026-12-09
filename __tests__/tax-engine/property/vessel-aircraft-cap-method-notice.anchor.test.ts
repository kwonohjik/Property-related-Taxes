/**
 * RO2612 별건 5 — 선박·항공기 세부담상한(지방세법 §122) 직전 연도 세액 상당액 계산방법 「명문 없음」 고지.
 *
 * 법 §122 본문은 주택만 빼고 「해당 재산」에 150% 상한을 정한다. 계산방법을 위임받은 시행령 §118은
 * 1호 토지·2호 주택 및 건축물만 정하고 선박·항공기는 정하지 않는다(2026.12.3. 시행본 실독).
 * 결정(①): 계산은 유지(direct=직전 실제 과세 세액, recompute=직전 과세표준 × 직전 세율) + 상한이 걸릴 때만 고지 1줄.
 */

import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "../../../lib/tax-engine/property-tax";

type Input = Parameters<typeof calculatePropertyTax>[0];

const NOTICE = /선박·항공기 세부담상한.*시행령 §118에 명문이 없습니다/;
const hasNotice = (r: ReturnType<typeof calculatePropertyTax>) => r.warnings.some((w) => NOTICE.test(w));

describe("선박·항공기 — 상한이 걸리면 고지, 세액은 그대로", () => {
  it.each([
    // [이름, 입력, 결정세액, 총납부세액]
    ["C-5 일반선박 10억·recompute 직전 과세표준 1억", { objectType: "vessel", publishedPrice: 1_000_000_000, taxCapMode: "recompute", previousYearTaxBase: 100_000_000 }, 450_000, 1_712_300],
    ["V1 일반선박 1억·direct 직전 150,000", { objectType: "vessel", publishedPrice: 100_000_000, previousYearTax: 150_000 }, 225_000, 362_300],
    ["V5 고급선박 10억·direct 직전 3천만", { objectType: "vessel", vesselType: "luxury", publishedPrice: 1_000_000_000, previousYearTax: 30_000_000 }, 45_000_000, 55_172_300],
    ["A1 항공기 100억·direct 직전 1,800만", { objectType: "aircraft", publishedPrice: 10_000_000_000, previousYearTax: 18_000_000 }, 27_000_000, 32_400_000],
    ["A2 항공기 100억·recompute 직전 과세표준 50억", { objectType: "aircraft", publishedPrice: 10_000_000_000, taxCapMode: "recompute", previousYearTaxBase: 5_000_000_000 }, 22_500_000, 27_000_000],
  ] as [string, Partial<Input>, number, number][])("%s", (_, p, det, total) => {
    const r = calculatePropertyTax(p as Input);
    expect(r.determinedTax).toBe(det);
    expect(r.totalPayable).toBe(total);
    expect(hasNotice(r)).toBe(true);
    expect(r.warnings.filter((w) => NOTICE.test(w))).toHaveLength(1);
  });
});

describe("고지 없음 — 상한 미도달·미입력·건축물·토지", () => {
  it.each([
    ["V3 일반선박 1억·recompute 직전 9천만(재산정 270,000 × 150% > 산출)", { objectType: "vessel", publishedPrice: 100_000_000, taxCapMode: "recompute", previousYearTaxBase: 90_000_000 }, 300_000],
    ["V6 고급선박 10억·recompute 직전 7억(상한 미도달)", { objectType: "vessel", vesselType: "luxury", publishedPrice: 1_000_000_000, taxCapMode: "recompute", previousYearTaxBase: 700_000_000 }, 50_000_000],
    ["V0 일반선박 1억·직전 입력 없음", { objectType: "vessel", publishedPrice: 100_000_000 }, 300_000],
    ["C-1 건축물 direct 직전 300,000(상한 걸림)", { objectType: "building", publishedPrice: 1_000_000_000, previousYearTax: 300_000 }, 450_000],
    ["C-2 건축물 recompute 직전 1억(상한 걸림)", { objectType: "building", publishedPrice: 1_000_000_000, taxCapMode: "recompute", previousYearTaxBase: 100_000_000 }, 375_000],
    ["C-6 종합합산 recompute 직전 1억(상한 걸림)", { objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 1_000_000_000, taxCapMode: "recompute", previousYearTaxBase: 100_000_000 }, 375_000],
  ] as [string, Partial<Input>, number][])("%s", (_, p, det) => {
    const r = calculatePropertyTax(p as Input);
    expect(r.determinedTax).toBe(det);
    expect(hasNotice(r)).toBe(false);
  });

  it("V0 — 기존 「미입력」 경고는 그대로 남는다", () => {
    const r = calculatePropertyTax({ objectType: "vessel", publishedPrice: 100_000_000 } as Input);
    expect(r.warnings.some((w) => w.startsWith("전년도 납부세액 미입력으로 세부담상한"))).toBe(true);
  });
});

/**
 * ST-34 — 매매사례·감정가액의 「취득일 전후 각 3개월」은 역일로 센다 (소득세법 시행령 §176의2③ · 민법 §157·§160)
 * 종전 90일 계산은 2019-07-10/10-10(92일)에 경고를 내고 2019-01-31/05-01(90일)은 놓쳤다.
 */
import { describe, it, expect } from "vitest";
import { evaluateMarketSample } from "@/lib/tax-engine/stock-transfer/stock-valuation-market-sample";

const D = (s: string) => new Date(s);
const run = (base: string, sample: string) =>
  evaluateMarketSample({ shareCount: 10, acquisitionDate: D(base), acquisitionMarketSamplePrice: 1_000, acquisitionMarketSampleDate: D(sample) });

describe("전후 3개월 경계", () => {
  it.each([
    ["2019-07-10", "2019-10-10", 92, false],
    ["2019-07-10", "2019-10-11", 93, true],
    ["2019-11-30", "2020-02-29", 91, false],
    ["2019-01-31", "2019-04-30", 89, false],
    ["2019-01-31", "2019-05-01", 90, true],
    ["2019-04-30", "2019-07-31", 92, false],
    ["2019-04-30", "2019-08-01", 93, true],
    ["2019-07-10", "2019-04-10", 91, false],
    ["2019-07-10", "2019-04-09", 92, true],
    ["2019-05-31", "2019-02-28", 92, false],
  ])("기준일 %s · 사례일 %s (%i일) → 초과 %s", (base, sample, days, over) => {
    const r = run(base, sample);
    expect(r.acquisitionDeltaDays).toBe(days);
    expect(r.acquisitionOverThreeMonths).toBe(over);
    expect(r.warnings).toHaveLength(over ? 1 : 0);
    expect(r.acquisitionTotal).toBe(10_000); // 가액은 경고와 무관하다
  });
});

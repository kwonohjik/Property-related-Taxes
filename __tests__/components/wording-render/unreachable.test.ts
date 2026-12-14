/**
 * 문구 미확인 31건 중 «지금 코드로는 화면에 뜨지 않는» 문구를 근거와 함께 못 박는다.
 * (뜨지 않는다는 사실이 바뀌면 — 즉 문구가 살아나면 — 이 테스트가 울려 렌더 확인 대상으로 되돌린다)
 */
import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";
import { REDUCTION_METADATA } from "@/lib/tax-engine/transfer-reductions/metadata";
import { distributeCoOwnershipTax } from "@/lib/tax-engine/property-taxpayer";
import { calcGoodwill } from "@/lib/tax-engine/property-valuation/goodwill";

describe("화면에 안 뜨는 문구", () => {
  it("[29] 「📋 시한 통과 — 본격 구현 예정」 — 감면 전 조문이 구현 완료라 비활성 사유로 닿지 않는다", () => {
    const entries = Object.entries(REDUCTION_METADATA);
    expect(entries.length).toBeGreaterThan(0);
    const notImplemented = entries.filter(([, m]) => m.isFullyImplemented !== true).map(([id]) => id);
    expect(notImplemented).toEqual([]);
  });

  it("[14] 「안분 오차 N원이 마지막 공유자에게 흡수됩니다」 — 엔진은 마지막 공유자가 잔액을 받아 오차가 늘 0이다", () => {
    const cases: [number, number[]][] = [
      [1_000_003, [1 / 3, 1 / 3, 1 / 3]],
      [999_999, [0.17, 0.33, 0.5]],
      [12_345_678, [0.125, 0.375, 0.25, 0.25]],
      [1, [0.5, 0.5]],
    ];
    for (const [tax, ratios] of cases) {
      const d = distributeCoOwnershipTax(tax, ratios.map((r, i) => ({ ownerId: `o${i}`, shareRatio: r })));
      expect(d.roundingDiff).toBe(0);
    }
  });

  it("[4] 영업권 표 「양수이나 5년 PV 산식 적용 후 영업권 평가액이 0으로 산출」 — 오케스트레이터가 아(무체재산권 차감)를 안 넘겨 나−마가 양수면 영업권도 양수다", () => {
    // 나−마 = 1원(가장 작은 양수)이어도 사 = floor(1 × 3.79…) = 3 > 0 이므로 자 = 0 이 될 수 없다
    const gw = calcGoodwill({ weightedAvg3y: 2 * (100_000 + 1), selfCapital: 1_000_000 });
    expect(gw.weightedAvgHalf - gw.selfCapitalRate).toBe(1);
    expect(gw.goodwillFinal).toBeGreaterThan(0);
    // 배제 사유가 있으면 0이 되지만, 그때는 안내문 조건(!excludedByLaw)이 막는다
    const ex = calcGoodwill({ weightedAvg3y: 2 * (100_000 + 1), selfCapital: 1_000_000, isContinuousLossLastThreeYears: true });
    expect(ex.goodwillFinal).toBe(0);
    expect(ex.excludedByLaw).toBeDefined();
  });

  it("[25] 「국토부 공동주택가격 연동 예정」 — CurrencyInputWithLookup 자체를 어느 화면도 쓰지 않는다(정의 파일뿐)", () => {
    const hits = execSync("git grep -l CurrencyInputWithLookup -- components app lib || true", { encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
    expect(hits).toEqual(["components/calc/shared/CurrencyInputWithLookup.tsx"]);
  });
});

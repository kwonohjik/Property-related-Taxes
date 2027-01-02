/**
 * §103② 같은 날 동순위 후보 — 상한 안은 전체 순열(`pickFavorableTieRank`), 상한 밖은 「누가 공제를 받는가」 탐색(`searchSameDayOrders`).
 *
 * 묶음 크기의 계승만큼 순열을 먼저 만들면 11건부터 프로세스가 heap 고갈로 죽는다(계획서 axis-b-sidebar-nonland V-4).
 * 상한 밖의 종전 규칙(묶음마다 첫째만 바꾸고 나머지는 나열 순)은 후보 집합이 목록 순서를 따라, 순서만 바꿔도 세액이 갈렸다
 * (계획서 transfer-multi-order-invariance.plan.md 원인 2).
 */
import { describe, expect, it } from "vitest";
import { pickFavorableTieRank } from "@/lib/tax-engine/transfer-tax-aggregate-helpers";
import { searchSameDayOrders } from "@/lib/tax-engine/transfer-tax-aggregate-tie-search";
import type { TieCandidate } from "@/lib/tax-engine/transfer-tax-aggregate-helpers";

const asc = (a: number, b: number) => a - b;
const range = (n: number, from = 0) => Array.from({ length: n }, (_, i) => i + from);

/** 평가된 후보를 순위 순 자산 번호로 기록한다(세액 동일 → 첫 후보 유지). */
function run(groups: number[][], reducible: number[][] = []) {
  const seen: string[] = [];
  const key = (m?: ReadonlyMap<number, number>) => (m ? [...m.entries()].sort((a, b) => a[1] - b[1]).map(([k]) => k).join(",") : "-");
  const best = pickFavorableTieRank(
    groups,
    asc,
    (c: TieCandidate) => {
      seen.push(`${key(c.tieRank)}|${key(c.reducibleRank)}`);
      return { totalTax: 100, determinedTax: 100 };
    },
    reducible,
  );
  return { seen, best: `${key(best.tieRank)}|${key(best.reducibleRank)}` };
}

describe("후보 수가 상한 24 이하 — 전체 순열", () => {
  it("묶음 크기 4(24개) — 사전식 순열, 동액이면 order 순", () => {
    const { seen, best } = run([[3, 1, 0, 2]]);
    expect(seen).toHaveLength(24);
    expect(new Set(seen).size).toBe(24);
    expect(seen.slice(0, 3)).toEqual(["0,1,2,3|-", "0,1,3,2|-", "0,2,1,3|-"]);
    expect(seen[23]).toBe("3,2,1,0|-");
    expect(best).toBe("0,1,2,3|-");
  });

  it("묶음 2·2·2(8개)와 4·1(24개) — 곱이 상한 안이면 전체 순열", () => {
    expect(run([[0, 1], [2, 3], [4, 5]]).seen).toHaveLength(8);
    expect(run([[0, 1, 2, 3], [4]]).seen).toHaveLength(24);
  });
});

describe("후보 수가 상한 초과 — 공제를 받는 행의 조합만 본다", () => {
  const LIMIT = 2_500_000;
  /** 소득 `incomes[k]`인 행을 `listed` 순으로 나열하고, 평가된 공제 배분(행 번호=금액)을 기록한다. 세액은 `taxOf`. */
  function search(incomes: number[], listed: number[], taxOf: (got: Map<number, number>) => number = () => 100) {
    const rows = listed.map((k, idx) => ({ idx, income: incomes[k], transferDate: new Date("2026-12-30"), rate: 0.4 }));
    const seen: string[] = [];
    const byContent = (a: number, b: number) => listed[a] - listed[b];
    const evaluate = (c: TieCandidate) => {
      const order = [...c.tieRank!].sort((a, b) => a[1] - b[1]).map(([idx]) => idx);
      const got = new Map<number, number>();
      let left = LIMIT;
      for (const idx of order) {
        const take = Math.min(left, rows[idx].income);
        if (take > 0) got.set(listed[idx], take);
        left -= take;
      }
      seen.push([...got].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}=${v}`).join(","));
      return { totalTax: taxOf(got), determinedTax: 0 };
    };
    searchSameDayOrders({ rows, available: LIMIT, strategy: "EARLIEST_TRANSFER", withBlocks: false, contentOrder: byContent, displayOrder: (a, b) => a - b, evaluate });
    return seen;
  }

  it.each([11, 12, 200])("행 %i개 — 순열 없이 끝난다. 모두 250만원 이상이면 후보는 행 수만큼", (n) => {
    const seen = search(range(n).map(() => 10_000_000), range(n));
    expect(seen).toHaveLength(Math.min(n, 160));
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("거의 모든 행을 받아야 250만원이 차는 25행 — 후보가 안 나오는 조합은 훑지 않는다", () => {
    // 24행 합 2,409,600원 < 250만원 ≤ 25행 합 — 후보는 「남은 금액을 받는 행」 25개뿐인데, 부분집합을 다 훑으면 2^25개다.
    const started = performance.now();
    const seen = search(range(25).map(() => 100_400), range(25));
    expect(performance.now() - started).toBeLessThan(3_000);
    expect(seen).toHaveLength(25);
    expect(new Set(seen).size).toBe(25);
  }, 120_000);

  it("평가하는 배분 집합은 나열 순서와 무관하다", () => {
    const incomes = [2_400_000, 900_000, 700_000, 600_000, 500_000, 3_000_000, 200_000];
    const forward = search(incomes, range(incomes.length));
    const backward = search(incomes, range(incomes.length).reverse());
    expect([...backward].sort()).toEqual([...forward].sort());
  });

  it("작은 행이 많아 다 나열하지 못해도 나아지는 쪽으로 맞바꿔 찾는다", () => {
    // 30행 중 번호가 큰 행일수록 공제의 값어치가 크다 — 최선은 뒤에서부터 13행(20만 × 12 + 10만)
    const incomes = range(30).map(() => 200_000);
    const value = (got: Map<number, number>) => [...got].reduce((s, [k, v]) => s + k * v, 0);
    let best = Infinity;
    search(incomes, range(30), (got) => {
      const tax = -value(got);
      best = Math.min(best, tax);
      return tax;
    });
    const optimum = -(range(12, 18).reduce((s, k) => s + k * 200_000, 0) + 17 * 100_000);
    expect(best).toBe(optimum);
  });
});

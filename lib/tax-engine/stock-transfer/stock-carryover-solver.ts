/**
 * §97의2②3호 비교 — **2ⁿ 고정점 솔버** (국내·국외 종목 공용)
 *
 * `stock-carryover.ts`의 `resolveStockCarryover`에서 **동작 그대로** 떼어 냈다. 국내(가·나목)와
 * 국외(다목) 종목은 §102①2호 통산·§103①2호 기본공제 250만원이 **같은 그룹**이라 한 후보 집합으로
 * 함께 풀어야 한다. 솔버를 복제하면 dual-truth가 되므로 이 파일이 단일 소스다.
 *
 * 입력 타입을 모른다 — 단위 수와 「조합(비트마스크) → 종목 배열 → 전체 결정세액」만 안다.
 * 단위는 단건·국외 종목 1개 또는 매수 건 1개다(`stock-carryover-units.ts`).
 *
 * 조건(②3호) — 단위 *i* 는 `T(i=적용) < T(i=미적용)` 이면 배제된다. 최종 조합은 자기 자신을
 * 재생산해야 한다:
 *
 *   모든 i:  (i가 적용 상태인가)  ===  (T(i=적용) ≥ T(i=미적용))      ← 동률은 적용 유지
 */

export interface SolveCarryoverArgs<T> {
  /** 비교 단위 수 — 비트 *i* 가 켜지면 단위 *i* 에 §97의2①을 적용한다 */
  unitCount: number;
  /** 조합 하나를 종목 배열로 만든다 */
  materialize: (mask: number) => T[];
  /** 배열 전체의 **결정세액** 합계 (순환 방지를 위해 주입) */
  computeTotalTax: (list: T[], mask: number) => number;
}

export interface CarryoverSolution {
  /** 채택한 조합 */
  mask: number;
  /** 조합별 전체 결정세액 — 비교 echo가 한 단위만 토글한 값을 읽는다 */
  taxOf: (mask: number) => number;
}

export function solveCarryoverCombination<T>(args: SolveCarryoverArgs<T>): CarryoverSolution {
  const { unitCount: n, materialize, computeTotalTax } = args;
  const size = 1 << n;

  const tax: number[] = new Array(size);
  for (let mask = 0; mask < size; mask++) tax[mask] = computeTotalTax(materialize(mask), mask);

  const popcount = (m: number) => {
    let c = 0;
    for (let b = 0; b < n; b++) if ((m >> b) & 1) c++;
    return c;
  };

  // 자기 재생산 조합(고정점)을 찾는다. 복수해(Q-2b)는 **적용(A)이 가장 많은 것**.
  let best = -1;
  for (let mask = 0; mask < size; mask++) {
    let consistent = true;
    for (let bit = 0; bit < n; bit++) {
      const on = mask | (1 << bit);
      const off = mask & ~(1 << bit);
      const shouldApply = tax[on] >= tax[off]; // 동률은 적용 유지
      if (((mask >> bit) & 1) === 1 !== shouldApply) {
        consistent = false;
        break;
      }
    }
    if (!consistent) continue;
    if (best === -1 || popcount(mask) > popcount(best)) best = mask;
  }

  /**
   * 고정점은 **반드시 존재한다** — 「전체 세액 최대 조합 중 적용 최다」가 항상 조건을
   * 만족하기 때문이다(적용 자산은 토글해도 세액이 안 커지므로 `≥`, 미적용 자산은
   * 엄격히 작아지므로 `<`). 아래는 부동소수·절사로 인한 이론 밖 상황 대비 방어선이다.
   */
  if (best === -1) {
    const maxTax = Math.max(...tax);
    for (let mask = 0; mask < size; mask++) {
      if (tax[mask] !== maxTax) continue;
      if (best === -1 || popcount(mask) > popcount(best)) best = mask;
    }
  }

  return { mask: best, taxOf: (mask) => tax[mask] };
}

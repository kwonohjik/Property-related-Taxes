/**
 * 같은 날 9건 이상의 예정신고 순서 탐색(`pickPreliminaryOrder`) — 계산 횟수 상한이 20건(다건 상한)의 탐색을 중간에 끊지 않는다.
 * 상한 900에서는 20건 40사례 중 5건이 가산세가 더 적은 순서에 닿기 전에 멈췄다(최대 2,965,277원).
 */
import { describe, expect, it } from "vitest";
import { pickPreliminaryOrder } from "@/lib/tax-engine/transfer-tax-preliminary-order";

const COUNT = 20;
/** k번 건이 앞선 `position`건 뒤에 신고될 때의 가산세 — 자리마다 불규칙해 여러 번 옮겨야 멎는다 */
const penaltyAt = (k: number, position: number) => ((k + 1) * 7919 + (position + 1) * 104_729 + k * position * 311) % 1009;
const totalOf = (order: number[]) => order.reduce((sum, k, position) => sum + penaltyAt(k, position), 0);

describe("예정신고 순서 탐색 — 20건", () => {
  it("출발점을 모두 올라가 본다 — 첫 출발점에서 상한이 차면 3,960원에 멈춘다", () => {
    const units = Array.from({ length: COUNT }, (_, k) => ({ at: 0, content: String(k).padStart(2, "0") }));
    const order = pickPreliminaryOrder(units, 0, [], (k, _used, usage) => ({
      basicDeduction: 0,
      // 앞선 건의 조합마다 계산을 새로 하게 된다
      usage: [{ year: 2026, type: `unit-${k}`, amount: 1, earlierInSamePeriod: true }],
      penalty: penaltyAt(k, usage.length),
    }));
    const moves = order.flatMap((unit) => {
      const rest = order.filter((k) => k !== unit);
      return rest.concat(unit).map((_, to) => totalOf([...rest.slice(0, to), unit, ...rest.slice(to)]));
    });
    expect(totalOf(order)).toBe(3_294);
    // 돌려준 순서에서는 한 건을 어느 자리로 옮겨도 가산세가 줄지 않는다.
    expect(Math.min(...moves)).toBe(totalOf(order));
  });
});

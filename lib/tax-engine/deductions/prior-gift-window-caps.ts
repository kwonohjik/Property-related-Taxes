/**
 * 「풀린 공제」 합산 창 안에서 과세표준 명시 행(이력 행·직접 입력)의 §53 공제 상한 — 상속세 사전증여 엔진(`derivePriorGiftTaxBase`)과
 * 화면 자동 기납부(`autoComputePriorGiftTaxInList`)가 같이 쓴다(2026-12-14 사전증여 리뷰 별건 ③).
 *
 * 명시 행은 그 회차가 실제로 받은 공제(가액 − 과세표준)까지만 §53 한도를 쓴다(확정 4번). 그런데 그 회차가 공제를 덜 받은 이유가
 * **입력된** 더 앞 증여(합산기간 밖으로 빠지는 증여)라면, 그 증여가 빠진 뒤 합산에서는 자동 행과 같이 공제가 풀려야 한다
 * (재산세과-289, 2009.9.23. — 「적용되지 아니한 경우에는 이번 합산의 공제액을 가액 비율로 안분」).
 *
 * 입력으로 설명되는 명시 행(`isDeductionExplainedByInput`)만 자동 행과 같이 다룬다 — 기록된 §53(가액 − 과세표준 − 그 행 §53의2)이
 * 입력된 앞 증여만으로 계산한 남은 한도(가액까지)와 **정확히 같은** 행이다. 그 행의 창 안 상한은
 *
 *   당시 받은 §53 + (창 안에서 그 행 앞에 남는 한도 − 전체에서 그 행 앞에 남은 한도)
 *
 * 이다(둘째 항 = 입력된 창 밖 앞 증여가 쓰던 몫). 설명되지 않는 명시 행은 종전대로 둔다(풀지 않음·안분 안 함):
 *   - 기록된 §53 < 남은 한도: 입력에 없는 증여(다른 직계존속 등)가 한도를 썼다. 그 증여는 창 안 뒤 자동 행의 한도도 줄이는데
 *     자동 행은 그것을 보지 못해, 이 행에만 풀린 몫을 주면 공제가 이중으로 풀린다(2026-12-15 검증 퍼즈 반례 — 배우자 숨은 증여).
 *   - 기록된 §53 > 남은 한도: 입력보다 공제를 더 받았다고 적혀 있다(앞 자동 행이 숨은 증여 몫까지 썼거나 §55① 감정평가 수수료가
 *     섞였다) — 기록이 입력과 맞지 않는다.
 *   - 같은 날 다른 증여가 있다: 같은 날 순차 공제는 입력 순서에 따라 남은 한도가 갈려(상증령 §46①2호는 동시 증여를 안분)
 *     판정이 입력 순서에 따라 달라진다.
 *
 * Pure Engine — 입력 배열 불변.
 */

import { sequentialRelationDeductions, type SequentialDeductionRow } from "./gift-deductions";

/** 같은 수증자 행 — 명시 행이면 `deductionCap`(가액 − 과세표준)과 그 행에 적은 §53의2 공제(`marriageBirth`) */
export interface WindowCapRow extends SequentialDeductionRow {
  marriageBirth?: number;
}

/** 남은 한도를 재려고 그 행의 가액·상한을 지운다 — 순차 공제는 앞 행만 보므로 뒤 행 값은 바뀌지 않는다 */
const UNBOUNDED = Number.MAX_SAFE_INTEGER;

/** rows[k] 앞(증여일 순, 같은 날 배열 순)의 행들이 쓰고 남은 rows[k]의 §53 한도 — 가액·상한과 무관한 값 */
function remainingLimitBefore(rows: readonly SequentialDeductionRow[], k: number): number {
  const probe = rows.map((r, i) => (i === k ? { ...r, giftAmount: UNBOUNDED, deductionCap: undefined } : r));
  return sequentialRelationDeductions(probe)[k];
}

/**
 * 명시 행이 당시 받은 §53을 입력된 행만으로 설명할 수 있는가(자동 행은 항상 true). 설명되면 그 행은 자동 행과 같이 다룬다
 * (§58② 「적용되지 아니한 경우」 안분 포함).
 *
 * @param full 같은 수증자 전체 행(배열 순서 = 같은 날 앞뒤)
 */
export function isDeductionExplainedByInput(full: readonly WindowCapRow[], p: number): boolean {
  const row = full[p];
  if (row.deductionCap === undefined) return true;
  if (full.some((r, i) => i !== p && r.giftDate === row.giftDate)) return false;
  const recordedSec53 = Math.max(0, row.deductionCap - Math.max(0, row.marriageBirth ?? 0));
  return recordedSec53 === Math.min(row.giftAmount, remainingLimitBefore(full, p));
}

/**
 * 합산 창 안 행들 — 설명되는 명시 행은 상한을 「당시 §53 + 입력된 창 밖 앞 증여가 쓰던 몫」으로 바꾸고, 나머지는 그대로.
 *
 * @param full 같은 수증자 전체 행
 * @param windowPos 창 안 행의 full 위치 — **오름차순**(같은 날 앞뒤가 full과 같아야 한다)
 * @returns windowPos 순서의 행 — 그대로 `sequentialRelationDeductions`에 넣는다
 */
export function windowRowsWithExplicitCaps(
  full: readonly WindowCapRow[],
  windowPos: readonly number[],
): SequentialDeductionRow[] {
  const windowRows: SequentialDeductionRow[] = windowPos.map((p) => ({ ...full[p] }));
  // 증여일 순으로 정한다 — 앞 명시 행의 늘어난 상한이 뒤 명시 행의 창 안 남은 한도를 줄인다
  const explained = windowPos
    .map((_, w) => w)
    .filter((w) => full[windowPos[w]].deductionCap !== undefined && isDeductionExplainedByInput(full, windowPos[w]))
    .sort((a, b) => full[windowPos[a]].giftDate.localeCompare(full[windowPos[b]].giftDate) || a - b);
  for (const w of explained) {
    const p = windowPos[w];
    const received = Math.min(full[p].giftAmount, remainingLimitBefore(full, p)); // 설명되는 행 — 기록된 §53과 같다
    const gain = Math.max(0, remainingLimitBefore(windowRows, w) - remainingLimitBefore(full, p));
    windowRows[w] = { ...windowRows[w], deductionCap: received + gain };
  }
  return windowRows;
}

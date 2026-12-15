/**
 * 과세표준 명시 행(이력 행·직접 입력)을 「입력으로 설명되는 행」과 「설명되지 않는 행」으로 가른다 — 상속세 사전증여 엔진
 * (`derivePriorGiftTaxBase`의 「풀린 공제」 보정)과 화면 자동 기납부(`autoComputePriorGiftTaxInList`)가 같이 쓴다
 * (2026-12-14 사전증여 리뷰 별건 ③).
 *
 * 명시 행은 그 회차가 실제로 받은 공제(가액 − 과세표준)까지만 §53 한도를 쓴다(확정 4번). 그런데 그 회차가 공제를 덜 받은 이유가
 * **입력된** 더 앞 증여라면, 그 증여가 합산기간 밖으로 빠진 뒤 합산에서는 자동 행과 같이 공제가 풀려야 한다(재산세과-289,
 * 2009.9.23. — 「적용되지 아니한 경우에는 이번 합산의 공제액을 가액 비율로 안분」). 종전에는 상한에 묶여 풀리지 않았다
 * (재산세과-289 [갑]의 2001분을 명시하면 2009분 과세표준 0 — 자동 행이면 1천만).
 *
 * 판정은 같은 증여일 묶음 단위다(같은 날 증여는 입력 순서에 따라 남은 한도가 갈리므로 — 상증령 §46①2호는 동시 증여를 안분한다).
 * 묶음 앞에 남은 한도를 R, 명시 행의 기록된 §53을 「가액 − 과세표준 − 그 행에 적은 §53의2」라 할 때, 명시 행 상한을 기록된 §53으로
 * 두고 묶음 안을 순차 공제해
 *   ① 명시 행마다 받은 공제 = 기록된 §53   (기록이 입력보다 크지 않다 — 반례 D1: 앞 자동 행이 숨은 증여 몫까지 썼거나 수수료가 섞임)
 *   ② 묶음 공제 합계 = Min(묶음 가액 합, R) (기록이 입력보다 작지 않다 — 반례 D2: 입력에 없는 증여가 한도를 씀. 그 증여는 창 안
 *      뒤 자동 행의 한도도 줄이는데 자동 행은 그것을 보지 못해, 이 행만 풀면 공제가 이중으로 풀린다)
 * 이면 그 묶음의 명시 행은 **설명되는 행**이다. 1건 묶음에서는 「기록된 §53 = Min(가액, R)」과 같다. 명시 행만 있는 묶음에서는
 * 판정이 입력 순서와 무관하다(기록 합 ≤ R이면 어느 순서든 각자 기록만큼 받는다). 묶음 안 행의 관계가 다르면 한도가 달라 설명되지
 * 않는 것으로 둔다.
 *
 * **같은 날 자동 행이 섞인 묶음은 판정하지 않는다(종전 동작)** — 자동 행은 입력에 없는 증여가 쓴 한도까지 받아 ②를 채우고, 같은 날
 * 자동 행의 소비가 입력 순서에 따라 갈려, 기록이 입력으로 설명되는지 가릴 수 없다(2026-12-15 4차 검증 반례 — 화면에서 순서에 따라
 * 값이 갈리고 숨은 증여 몫이 다시 풀림). 화면은 그 명시 행을 종전처럼 규칙값으로 소비한다(`explicitRowsInMixedSameDateGroups`).
 *
 * 설명되는 행: 합산 창 안에서 상한을 지운다(입력된 창 밖 앞 증여가 쓰던 몫을 자동 행과 같이 받는다)·§58② 안분도 자동 행과 같다.
 * 전체 순차 공제는 상한 그대로 둔다 — 묶음 공제 합계가 같아(②) 뒤 행의 남은 한도가 바뀌지 않고, 묶음 안 배분은 기록대로다.
 * 설명되지 않는 행: 상한을 지키고 안분하지 않는다(종전).
 *
 * Pure Engine — 입력 배열 불변.
 */

import { sequentialRelationDeductionsWithRemaining, type SequentialDeductionRow } from "./gift-deductions";

/** 같은 수증자 행 — 명시 행이면 `deductionCap`(가액 − 과세표준)과 그 행에 적은 §53의2 공제(`marriageBirth`) */
export interface ExplicitAwareRow extends SequentialDeductionRow {
  marriageBirth?: number;
}

export interface ResolvedExplicitRows {
  /** 전체 순차 공제에 넣을 행 — 상한 그대로(종전과 같은 값) */
  rows: SequentialDeductionRow[];
  /** 합산 창 순차 공제에 넣을 행 — 설명되는 명시 행은 상한을 지웠다 */
  windowRows: SequentialDeductionRow[];
  /** 자동 행·설명되는 명시 행 = true — §58② 「적용되지 아니한 경우」 안분 대상이 될 수 있는 행 */
  explained: boolean[];
}

const recordedSec53 = (r: ExplicitAwareRow) => Math.max(0, (r.deductionCap ?? 0) - Math.max(0, r.marriageBirth ?? 0));

const toSequential = (r: ExplicitAwareRow): SequentialDeductionRow => ({
  giftDate: r.giftDate,
  giftAmount: r.giftAmount,
  donorRelation: r.donorRelation,
  ...(r.deductionCap !== undefined ? { deductionCap: r.deductionCap } : {}),
});

/**
 * 같은 증여일에 자동 행과 함께 있는 명시 행 — 판정하지 않는 묶음(위 주석). 화면은 이 행을 종전처럼 규칙값으로 소비한다.
 * @returns 행마다 true/false (자동 행·증여일 없는 행은 false)
 */
export function explicitRowsInMixedSameDateGroups(
  rows: readonly { giftDate: string; deductionCap?: number }[],
): boolean[] {
  return rows.map(
    (r, i) =>
      r.deductionCap !== undefined &&
      Boolean(r.giftDate) &&
      rows.some((x, j) => j !== i && x.giftDate === r.giftDate && x.deductionCap === undefined),
  );
}

/** 같은 증여일 묶음(입력 순서, 명시 행만)이 기록대로 설명되는가 — 위 ①② */
function isGroupExplained(full: readonly ExplicitAwareRow[], group: readonly number[], remainingBefore: number): boolean {
  if (group.some((i) => full[i].donorRelation !== full[group[0]].donorRelation)) return false;
  let available = remainingBefore;
  let total = 0;
  let amount = 0;
  for (const i of group) {
    const r = full[i];
    const cap = recordedSec53(r);
    const received = Math.max(0, Math.min(r.giftAmount, available, cap));
    if (received !== cap) return false; // ①
    available -= received;
    total += received;
    amount += r.giftAmount;
  }
  return total === Math.min(amount, remainingBefore); // ②
}

/**
 * @param full 같은 수증자 전체 행(배열 순서 = 같은 날 앞뒤)
 */
export function resolveExplicitRows(full: readonly ExplicitAwareRow[]): ResolvedExplicitRows {
  const rows = full.map(toSequential);
  const windowRows = rows.map((r) => ({ ...r }));
  const explained = full.map((r) => r.deductionCap === undefined);
  if (explained.every(Boolean)) return { rows, windowRows, explained };

  const { remaining } = sequentialRelationDeductionsWithRemaining(rows);
  const groups = new Map<string, number[]>();
  full.forEach((r, i) => {
    if (r.giftDate) groups.set(r.giftDate, [...(groups.get(r.giftDate) ?? []), i]);
  });
  for (const group of groups.values()) {
    if (group.every((i) => full[i].deductionCap === undefined)) continue;
    if (group.some((i) => full[i].deductionCap === undefined)) continue; // 자동 행이 섞인 같은 날 묶음 — 판정하지 않는다
    // 묶음 앞 남은 한도 = 묶음 첫 행(입력 순서)의 남은 한도 — 같은 날 앞 행이 없다
    if (!isGroupExplained(full, group, remaining[group[0]])) continue;
    for (const i of group) {
      if (full[i].deductionCap === undefined) continue;
      explained[i] = true;
      windowRows[i] = { giftDate: full[i].giftDate, giftAmount: full[i].giftAmount, donorRelation: full[i].donorRelation };
    }
  }
  return { rows, windowRows, explained };
}

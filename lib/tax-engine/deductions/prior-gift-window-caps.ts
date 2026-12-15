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
 * **설명되는 행**: 기록된 §53(가액 − 과세표준 − 그 행에 적은 §53의2)이 입력된 앞 증여만으로 계산한 남은 한도(가액까지)와 정확히 같은
 * 행. 그 행은 자동 행과 같이 다룬다 — 상한을 지운다(남은 한도를 전부 받았으므로 전체 순차 값은 그대로이고, 합산 창에서는 입력된
 * 창 밖 앞 증여가 쓰던 몫을 자동 행과 같이 받는다). §58② 「적용되지 아니한 경우」 안분도 자동 행과 같다.
 * 단 같은 날 다른 증여가 있으면 상한은 그대로 둔다 — 같은 날 순차 공제는 입력 순서에 따라 남은 한도가 갈려(상증령 §46①2호는
 * 동시 증여를 안분) 상한을 지우면 결과가 입력 순서에 따라 달라진다(2026-12-15 검증 반례 D3).
 *
 * **설명되지 않는 행**은 상한을 지키고 안분하지 않는다(종전 동작):
 *   - 기록된 §53 < 남은 한도: 입력에 없는 증여(다른 직계존속 등)가 한도를 썼다. 그 증여는 창 안 뒤 자동 행의 한도도 줄이는데 자동
 *     행은 그것을 보지 못해, 이 행에만 풀린 몫을 주면 공제가 이중으로 풀린다(반례 D2 — 배우자 숨은 증여).
 *   - 기록된 §53 > 남은 한도: 입력보다 공제를 더 받았다고 적혀 있다(앞 자동 행이 숨은 증여 몫까지 썼거나 §55① 감정평가 수수료가
 *     섞였다) — 기록이 입력과 맞지 않는다(반례 D1).
 *
 * Pure Engine — 입력 배열 불변.
 */

import { sequentialRelationDeductionsWithRemaining, type SequentialDeductionRow } from "./gift-deductions";
import type { DonorRelation } from "../types/inheritance-gift.types";

/** 같은 수증자 행 — 명시 행이면 `deductionCap`(가액 − 과세표준)과 그 행에 적은 §53의2 공제(`marriageBirth`) */
export interface ExplicitAwareRow extends SequentialDeductionRow {
  marriageBirth?: number;
  /**
   * 화면 전용 — 증여 당시 나이를 모르는 화면(성년 기준 추정)에서, 이 관계(미성년 한도)로 계산해도 기록이 설명되면 설명되는 행으로
   * 본다(설명되면 화면의 다른 자동 행과 같이 성년 기준으로 다룬다). 엔진은 행마다 실제 관계를 넣으므로 쓰지 않는다.
   */
  explainAlsoAs?: DonorRelation;
}

export interface ResolvedExplicitRows {
  /** 순차 공제에 넣을 행 — 설명되는 명시 행(같은 날 다른 증여 없음)은 상한을 지웠다 */
  rows: SequentialDeductionRow[];
  /** 자동 행·설명되는 명시 행 = true — §58② 「적용되지 아니한 경우」 안분 대상이 될 수 있는 행 */
  explained: boolean[];
}

const recordedSec53 = (r: ExplicitAwareRow) => Math.max(0, (r.deductionCap ?? 0) - Math.max(0, r.marriageBirth ?? 0));

/**
 * 명시 행을 증여일 순으로 판정한다. 앞 명시 행의 판정이 뒤 행의 남은 한도에 들어간다 — 화면에서 `explainAlsoAs`로 설명된 행은 상한을
 * 지우면 소비가 바뀌므로 남은 한도를 다시 잰다(실제 관계로 설명된 행은 상한을 지워도 소비가 같아 다시 잴 필요가 없다).
 *
 * @param full 같은 수증자 전체 행(배열 순서 = 같은 날 앞뒤)
 */
export function resolveExplicitRows(full: readonly ExplicitAwareRow[]): ResolvedExplicitRows {
  const rows: SequentialDeductionRow[] = full.map((r) => ({
    giftDate: r.giftDate,
    giftAmount: r.giftAmount,
    donorRelation: r.donorRelation,
    ...(r.deductionCap !== undefined ? { deductionCap: r.deductionCap } : {}),
  }));
  const explained = full.map((r) => r.deductionCap === undefined);
  const order = full
    .map((_, i) => i)
    .filter((i) => full[i].deductionCap !== undefined && full[i].giftDate)
    .sort((a, b) => full[a].giftDate.localeCompare(full[b].giftDate) || a - b);
  let remaining = sequentialRelationDeductionsWithRemaining(rows).remaining;
  for (const p of order) {
    const r = full[p];
    const recorded = recordedSec53(r);
    let ok = recorded === Math.min(r.giftAmount, remaining[p]);
    let changesConsumption = false;
    if (!ok && r.explainAlsoAs !== undefined && r.explainAlsoAs !== r.donorRelation) {
      const alt = rows.map((x, i) => (i === p ? { ...x, donorRelation: r.explainAlsoAs! } : x));
      ok = recorded === Math.min(r.giftAmount, sequentialRelationDeductionsWithRemaining(alt).remaining[p]);
      changesConsumption = ok;
    }
    if (!ok) continue;
    explained[p] = true;
    if (full.some((x, i) => i !== p && x.giftDate === r.giftDate)) continue; // 같은 날 — 상한 유지(D3)
    rows[p] = { giftDate: r.giftDate, giftAmount: r.giftAmount, donorRelation: r.donorRelation };
    if (changesConsumption) remaining = sequentialRelationDeductionsWithRemaining(rows).remaining;
  }
  return { rows, explained };
}

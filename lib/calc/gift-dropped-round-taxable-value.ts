/**
 * 증여세 R-6 탈락 회차 — 입력하지 않은 더 이른 증여를 「그 회차 증여세 과세가액」으로 찾는다(⑧·⑫ 단일 소스, 엔진 세액은 바꾸지 않음).
 *
 * 탈락 회차 ⑦에 입력하지 않은 더 이른 증여가 들어 있으면, 그 증여가 가장 최근 회차 합산기간 밖일 때 뺄셈(직전 ⑦ − 탈락 ⑦)이 그 몫만큼
 * 과대하다(겹쳐 쌓이지 않는 합산 — 재산세과-602 계산이 필요한 경우). 엔진은 탈락 회차 ⑤ > 그 회차 합산 행 가액 합일 때만 빠진 행을
 * 안다(`droppedRoundChainKind` "missing_rows"). 빠진 증여가 그 회차 증여재산공제 이하이면 ⑤가 합보다 커지지 않아 놓친다
 * (실측 2026-12-22: 2004 4,500만 미입력 → ⑭ 1,050만 · 입력 시 1,200만).
 *
 * 신호 = 역산 공제(그 회차 합산 행 가액 합 − ⑤)가 그 회차 증여일의 §53 한도보다 작다. 합산 회차는 매번 한도 전액을 공제받으므로
 * (법규과-2208 사실관계 표 — 2·3·4차 증여재산공제 3천만·5천만·5천만) 작으면 빠진 증여가 의심된다. 다만 미성년 한도·10년 안 합산하지
 * 않은 같은 호 증여(§53 후단)로도 작아지므로 막지 않고 그 회차 신고서의 「그 회차 증여세 과세가액」을 요구한다(사용자 결정 2026-12-22
 * 「1번으로 구현해」). 과세가액 > 합산 행 가액 합이면 빠진 증여를 행으로 입력하게 한다. 한도는 그 증여 때 미성년이었다는 표시가
 * 없으면 성년 직계존속(큰 쪽)으로 본다.
 * 과세가액은 행 가액과 같은 기준이다 — 증여자가 대신 낸 증여세(§36 재차증여 가산)는 과세가액과 행 가액 둘 다에 든다
 * (화면 hint · 이력 불러오기 2026-12-31). 그 회차 §47② 1천만 미달로 합산되지 않은 소액 행도 합에 넣는다 —
 * 그 행이 쓴 §53 후단 공제가 역산 공제를 줄인 만큼을 상쇄해 불필요한 요구를 막는다(2026-12-22 검토 실측 — 빼면 오히려 요구가 생김).
 */
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { droppedRoundAggregatedRows } from "@/lib/tax-engine/gift-prior-aggregation";
import { droppedRoundAggregatedSum } from "@/lib/tax-engine/gift-prior-aggregation";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface DroppedRoundTaxableValueCheck {
  /** 탈락 회차 증여일 — 「그 회차 증여세 과세가액」 칸을 여는 행 */
  droppedDate: string;
  /** 그 회차 합산 행 가액 합(`droppedRoundAggregatedSum` — 일반 회차의 앞 감면 농지는 ㉯) */
  rowsSum: number;
  /** 역산 공제 = rowsSum − 탈락 회차 ⑤ */
  derivedDeduction: number;
  /** 그 회차 증여일 §53 한도(직계존속은 미성년 표시가 없으면 성년 한도) */
  limit: number;
  /** needs_value: 과세가액 공란·같은 날 행끼리 다름 / missing_rows: 과세가액 > rowsSum / ok: 과세가액 ≤ rowsSum */
  status: "needs_value" | "missing_rows" | "ok";
  /** 입력된 과세가액(같은 날 행 일치) */
  taxableValue?: number;
}

/**
 * 탈락 회차 역산 공제가 한도보다 작으면 판정 결과, 아니면 undefined. 겹쳐 쌓이지 않는 합산(602 경로)·⑤ > 합(엔진 earlier_rows)·
 * 사망 안분 분기·탈락 회차 ⑤ 0은 대상이 아니다.
 */
export function droppedRoundTaxableValueCheck(
  giftDate: string,
  donor: GiftDonorRelation | "" | undefined,
  priorGifts: readonly PriorGift[] | undefined,
): DroppedRoundTaxableValueCheck | undefined {
  if (!giftDate || !donor || !priorGifts?.length) return undefined;
  const agg = aggregatePriorGiftsForGift([...priorGifts], giftDate, donor);
  const dropped = agg.droppedSubPrior;
  if (!dropped || agg.priorRoundHadDeceasedExclusion || agg.nestedChainRoundDates !== undefined) return undefined;
  if (agg.dropoutNeedsDirectInput === "earlier_rows") return undefined;
  const base = dropped.giftTaxBase ?? 0;
  if (base <= 0) return undefined;
  const rows = droppedRoundAggregatedRows(priorGifts, dropped, giftDate, donor);
  const rowsSum = droppedRoundAggregatedSum(priorGifts, dropped, giftDate, donor);
  const derivedDeduction = rowsSum - base;
  const limit = resolveGiftDeductionRule(dropped.giftDate).limits[deriveDonorRelation(donor, dropped.doneeWasMinorAtGift === true)];
  if (derivedDeduction >= limit) return undefined;
  const values = rows.filter((g) => g.giftDate === dropped.giftDate).map((g) => g.roundGiftTaxableValue);
  const taxableValue = values[0];
  const status =
    taxableValue === undefined || values.some((v) => v !== taxableValue)
      ? "needs_value"
      : taxableValue > rowsSum
        ? "missing_rows"
        : "ok";
  return {
    droppedDate: dropped.giftDate,
    rowsSum,
    derivedDeduction,
    limit,
    status,
    ...(status !== "needs_value" ? { taxableValue } : {}),
  };
}

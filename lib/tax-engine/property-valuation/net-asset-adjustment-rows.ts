/**
 * 순자산가액 ⑤·⑥·⑩~⑰ — 칸별 행 단위 입력 (docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.2)
 *
 * 근거: 상증령 §55② → 상증칙 §17의2 1~4호, 「평가심의위원회 운영 규정」 별지 제4호 서식 부표3 제2쪽 작성방법.
 * 칸 금액 = 그 칸 행들의 (금액 − 넣지 않는 금액) 합. 행이 하나라도 있는 칸은 총액 필드 대신 행 합을 쓴다
 * (③ `corpTaxReservedRows`와 같은 방식 — 총액으로 되돌아가지 않는다).
 * 행 형식(과목 공백·음수·초과)은 ⑧·⑫·평가 도구가 공용 leaf `net-asset-adjustment-validate`로 막는다.
 */

import { withResolvedCorpTaxReserved } from "./corp-tax-reserved";
import { withResolvedEvaluationDelta } from "./evaluation-delta";
import type { CrossHoldingDeltaSource } from "./evaluation-delta";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

export const NET_ASSET_ADJUSTMENT_CELLS = [
  "otherEarnedRights",
  "prepaidExpenses",
  "corporateTaxPayable",
  "farmingSurtax",
  "localIncomeTax",
  "dividendPayable",
  "retirementProvision",
  "otherProvision",
  "reserveExcluded",
  "allowanceExcluded",
] as const;

export type NetAssetAdjustmentCell = (typeof NET_ASSET_ADJUSTMENT_CELLS)[number];

export interface NetAssetAdjustmentRow {
  rowId: string;
  cell: NetAssetAdjustmentCell;
  accountName: string;
  /** 0 이상의 정수 원 */
  amount: number;
  /** 칸에 넣지 않는 부분 — 0 이상, 금액 이하 */
  excludedAmount?: number;
}

/** 화면·⑧·⑫ 공용 행 상한 (배열 전체 — 법령 상한 아님) */
export const NET_ASSET_ADJUSTMENT_ROWS_MAX = 100;

/** 칸 번호·이름과 행 입력 칸의 뜻 — 화면·검증 문구·별지 명세 공용. `excludedLabel`이 없는 칸은 빼는 금액을 받지 않는다 */
export const NET_ASSET_ADJUSTMENT_CELL_META: Record<
  NetAssetAdjustmentCell,
  { cellNum: string; name: string; amountLabel: string; excludedLabel?: string }
> = {
  otherEarnedRights: {
    cellNum: "⑤",
    name: "지급받을 권리",
    amountLabel: "확정된 권리 금액",
    excludedLabel: "재무상태표 자산(①)에 이미 있는 금액",
  },
  prepaidExpenses: {
    cellNum: "⑥",
    name: "선급비용·개발비",
    amountLabel: "선급비용 또는 개발비 장부가액",
    excludedLabel: "아직 비용으로 확정되지 않은 선급비용",
  },
  corporateTaxPayable: {
    cellNum: "⑩",
    name: "법인세",
    amountLabel: "평가기준일까지 발생한 소득에 대한 세액",
    excludedLabel: "재무상태표 부채(⑨)에 이미 있는 금액",
  },
  farmingSurtax: {
    cellNum: "⑪",
    name: "농어촌특별세",
    amountLabel: "평가기준일까지 발생한 소득에 대한 세액",
    excludedLabel: "재무상태표 부채(⑨)에 이미 있는 금액",
  },
  localIncomeTax: {
    cellNum: "⑫",
    name: "지방소득세",
    amountLabel: "평가기준일까지 발생한 소득에 대한 세액",
    excludedLabel: "재무상태표 부채(⑨)에 이미 있는 금액",
  },
  dividendPayable: {
    cellNum: "⑬",
    name: "배당금·상여금",
    amountLabel: "처분이 확정된 배당금·상여금",
    excludedLabel: "재무상태표 부채(⑨)에 이미 있는 금액",
  },
  retirementProvision: {
    cellNum: "⑭",
    name: "퇴직급여 추계액",
    amountLabel: "전원 퇴직 시 추계액",
  },
  otherProvision: {
    cellNum: "⑮",
    name: "기타 지급의무 확정액",
    amountLabel: "지급의무가 확정된 금액",
    excludedLabel: "재무상태표 부채(⑨)에 이미 있고 ⑰에서 빼지 않은 금액",
  },
  reserveExcluded: {
    cellNum: "⑯",
    name: "준비금",
    amountLabel: "재무상태표 부채(⑨)에 들어 있는 준비금",
    excludedLabel: "보험 책임준비금 등 부채에서 빼지 않는 금액",
  },
  allowanceExcluded: {
    cellNum: "⑰",
    name: "충당금",
    amountLabel: "충당금 잔액",
    excludedLabel: "비용으로 확정된 금액",
  },
};

/** 행 하나가 칸에 넣는 금액 */
export function netAssetAdjustmentRowAmount(row: NetAssetAdjustmentRow): number {
  return row.amount - (row.excludedAmount ?? 0);
}

/** 그 칸의 행 — 없으면 총액 입력이다 */
export function netAssetAdjustmentRowsOf(
  raw: Pick<UnlistedNetAssetCalculation, "adjustmentRows">,
  cell: NetAssetAdjustmentCell,
): NetAssetAdjustmentRow[] {
  return (raw.adjustmentRows ?? []).filter((r) => r.cell === cell);
}

/** 행이 있는 칸의 총액 필드를 행 합으로 바꾼 사본. 행이 없으면 같은 참조(useMemo 안정) */
export function withResolvedNetAssetAdjustments<T extends UnlistedNetAssetCalculation>(raw: T): T {
  const rows = raw.adjustmentRows ?? [];
  if (rows.length === 0) return raw;
  const totals: Partial<Record<NetAssetAdjustmentCell, number>> = {};
  for (const r of rows) totals[r.cell] = (totals[r.cell] ?? 0) + netAssetAdjustmentRowAmount(r);
  return { ...raw, ...totals };
}

/**
 * 표시용 — ② 평가차액 행 · ③ 유보금액 행 · ⑤~⑰ 행을 모두 칸 금액으로 바꾼 사본.
 * 입력표·별지 제2쪽 화면·PDF가 이 함수 하나를 쓴다(칸을 직접 읽어 생기는 이중 진실 차단).
 * 엔진 `calcNetAssetTotal`은 ②를 오케스트레이터에서 받고 ③·⑤~⑰만 같은 함수로 푼다.
 */
export function withResolvedNetAssetRows<T extends UnlistedNetAssetCalculation>(
  raw: T,
  crossHolding?: readonly CrossHoldingDeltaSource[],
  evaluationDate?: Date | string,
): T {
  return withResolvedNetAssetAdjustments(
    withResolvedCorpTaxReserved(withResolvedEvaluationDelta(raw, crossHolding, evaluationDate)),
  );
}

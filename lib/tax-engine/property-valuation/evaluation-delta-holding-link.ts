/**
 * 평가차액 자산 행 ↔ 「다른 비상장법인 주식 보유」 행 연결 — 상호출자·10% 초과 보유주식 이중 가산 차단
 *
 * 엔진(`unlisted-orchestrator` STEP 6)은 ② 평가차액 = 사용자 입력(행 합 또는 총액) + 주입액
 * Σ(Max(장부, 보충적) − 장부)(대상 = `selectCrossHoldingInjectionTargets`)이다. 같은 주식의 평가차액을
 * 평가차액 행에 또 넣으면 두 번 더해진다(상증령 §55① — 자산을 평가한 가액 − 부채, 한 자산은 한 번).
 * 행의 `linkedHoldingId`로 «그 주식 행»이 확정되면 화면(⑤)·⑧·⑫가 이 leaf의 같은 술어·문구로 막는다.
 *
 * - 연결 키 = `OtherUnlistedHolding.rowId`(행 추가 때 한 번 만들어져 삭제·재정렬에도 바뀌지 않음).
 * - 미입력·`""`·목록에 없는 id(삭제된 보유주식)·부채 행은 «연결 없음»으로 읽는다(저장값은 지우지 않는다).
 * - 주입 대상 판정은 금액이 아니라 엔진 술어 — 주입액 0(장부 ≥ 보충적)이어도 그 자산의 가액은
 *   엔진이 이미 Max(장부, 보충적)로 정했다.
 * - 엔진 세액 산식은 바꾸지 않는다(차단으로 이중 입력을 막는다).
 */
import { selectCrossHoldingInjectionTargets } from "./cross-holding-equations";
import type { EvaluationDeltaRow } from "./evaluation-delta";
import type { OtherUnlistedHolding } from "./other-unlisted-holdings";
import { VALUATION } from "@/lib/tax-engine/legal-codes/inheritance-gift";

/**
 * 보유주식 표시 이름 — 발행법인명, 비어 있으면 「발행법인 N」(N = 보유주식 전체 목록 순번).
 * rowId는 내부 식별자라 화면에 내보내지 않는다.
 */
export function otherHoldingDisplayName(
  holdings: readonly OtherUnlistedHolding[] | undefined,
  rowId: string,
): string {
  const list = holdings ?? [];
  const index = list.findIndex((h) => h.rowId === rowId);
  const name = index >= 0 ? list[index].issuerCorpName?.trim() : "";
  return name || `발행법인 ${index + 1}`;
}

/** 행이 실제로 연결한 보유주식 — 자산 행 + 연결 id 있음 + 같은 rowId가 목록에 있을 때만. */
export function resolveLinkedHolding(
  row: EvaluationDeltaRow,
  holdings: readonly OtherUnlistedHolding[] | undefined,
): OtherUnlistedHolding | undefined {
  if (row.category !== "asset" || !row.linkedHoldingId) return undefined;
  return (holdings ?? []).find((h) => h.rowId === row.linkedHoldingId);
}

export interface LinkedInjectionConflict {
  /** `evaluationDeltaRows` 전체 배열 안의 인덱스 — ⑫ issue path용 */
  rowIndex: number;
  /** 자산 행 안의 순번(1부터) — 계정과목이 비었을 때 문구용 */
  assetOrdinal: number;
  accountName: string;
  holdingName: string;
}

/** 주입 대상 보유주식에 연결된 자산 행 목록 (엔진과 같은 술어로 대상을 고른다). */
export function findLinkedInjectionConflicts(
  rows: readonly EvaluationDeltaRow[] | undefined,
  holdings: OtherUnlistedHolding[] | undefined,
): LinkedInjectionConflict[] {
  const targetIds = new Set(selectCrossHoldingInjectionTargets(holdings).map((h) => h.rowId));
  if (targetIds.size === 0) return [];
  const conflicts: LinkedInjectionConflict[] = [];
  let assetOrdinal = 0;
  (rows ?? []).forEach((row, rowIndex) => {
    if (row.category !== "asset") return;
    assetOrdinal += 1;
    const linked = resolveLinkedHolding(row, holdings);
    if (!linked || !targetIds.has(linked.rowId)) return;
    conflicts.push({
      rowIndex,
      assetOrdinal,
      accountName: row.accountName ?? "",
      holdingName: otherHoldingDisplayName(holdings, linked.rowId),
    });
  });
  return conflicts;
}

/** ⑤·⑧·⑫ 공용 문구 본문. */
export function linkedInjectionConflictMessage(c: LinkedInjectionConflict): string {
  const rowLabel = c.accountName.trim() || `자산 ${c.assetOrdinal}번째 행`;
  return (
    `평가차액 자산 행 「${rowLabel}」에 연결한 「${c.holdingName}」 주식은 「다른 비상장법인 주식 보유」에 ` +
    `상호출자·10% 초과 보유주식으로 입력되어, 그 평가차액(적용액 − 장부가액)이 ② 평가차액에 자동으로 더해집니다` +
    `(${VALUATION.UNLISTED_NET_ASSET_FORMULA} — 한 자산의 평가차액은 한 번만 넣습니다). 이 행을 지우세요. ` +
    `이 행이 그 주식의 평가차액이 아니면 연결을 「연결 안 함」으로 바꾸세요.`
  );
}

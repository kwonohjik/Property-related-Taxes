"use client";

/**
 * ValuationDeltaTable — 별지 부표3 3쪽 5.평가차액 (자산·부채 평가액 vs 재무상태표 금액)
 *
 * 법령: 상증령 §55② + 상증규 §17의2 — KoreanLaw 검증 2026-05-22
 *
 * Phase D (PR-N UI 통합) 확장: display-only → input-capable
 *   - 입력 모드 토글: 행 단위 입력 vs 총액 fallback
 *   - 자산·부채 통합 배열 (category 필드로 분리)
 *   - 행 추가/삭제 + 음수 차액 △ 표시
 *   - 합계 자동 계산 + 평가차액(자산 합 − 부채 합) 도출
 *   - 행 입력 시 onChange로 evaluationDeltaRows + assetValuationDelta 동시 갱신
 *   - 엔진 진입점 resolveEvaluationDelta가 자산 합−부채 합 차액을 assetValuationDelta로 처리
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-ui-integration.plan.md §2-1
 * Design: docs/02-design/features/inheritance-unlisted-stock-valuation-ui-integration.design.md §2-3
 */

import { useMemo, useState } from "react";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { resolveEvaluationDelta } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { isPayablePvMethod } from "@/lib/tax-engine/property-valuation-payable";
import { Button } from "@/components/ui/button";
import { PayablePvDialog } from "./PayablePvDialog";
import { PayablePvBreakdownCard } from "./PayablePvBreakdownCard";
import { BookFloorRowFields } from "./BookFloorRowFields";
import { accountCalcIssue } from "@/lib/calc/account-calc-validate";
import { AccountCalcDialog } from "./account-calc/AccountCalcDialog";
import { AccountCalcBreakdownCard } from "./account-calc/AccountCalcBreakdown";
import { AccountMethodGuide } from "./account-calc/AccountMethodGuide";
import { ACCOUNT_CALC_LABEL } from "./account-calc/account-calc-options";
import { parseISO } from "@/lib/tax-engine/utc-date";
import type { OtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { selectCrossHoldingInjectionTargets } from "@/lib/tax-engine/property-valuation/cross-holding-equations";
import { findLinkedInjectionConflicts } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import { linkedInjectionConflictMessage } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import { otherHoldingDisplayName } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import { resolveLinkedHolding } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";

// 행 max 제한 (계획서 §6 정책)
const MAX_ASSET_ROWS = 50;
const MAX_LIABILITY_ROWS = 30;

export interface ValuationDeltaTableProps {
  /** 통합 배열 (category 필드로 자산/부채 분리). 미입력 시 총액 fallback */
  evaluationDeltaRows: EvaluationDeltaRow[];
  /** 총액 fallback (행 미입력 시 사용) — 자산 평가차액 단일 총액 */
  fallbackAssetValuationDelta: number;
  /** 행 변경 콜백 (단일 통합 배열) */
  onRowsChange: (rows: EvaluationDeltaRow[]) => void;
  /** 총액 fallback 변경 콜백 (행 미입력 시만 사용) */
  onFallbackChange?: (next: number) => void;
  /**
   * 행 폐기 + 평가차액 총액 이월을 «한 번의 쓰기»로 — 부모가 행 비움과 총액을 한 객체로 쓴다.
   * ⚠️ onFallbackChange·onRowsChange를 연달아 부르면 부모 두 콜백이 같은 렌더의 input을
   *    각자 펼쳐 두 번째 쓰기(옛 총액)가 첫 번째(이월값)를 덮어썼다. (U-11)
   */
  onDiscardToTotal: (evaluationDelta: number) => void;
  /** 섹션 번호 (부모 UnlistedStockV2Card 단일 출처 — 다-섹션 카드 패턴) */
  sectionNum?: number;
  /**
   * ②평가차액에 엔진이 자동으로 더하는 보유주식(상호출자·10% 초과) 발행법인명.
   * 같은 주식의 차액을 행·총액에 다시 넣으면 두 번 더해진다 — 연결하지 않은 행·총액은 식별할 수 없어
   * 안내만 한다(연결된 행은 evaluation-delta-holding-link가 막는다).
   */
  crossHoldingInjectionNames?: string[];
  /**
   * 「다른 비상장법인 주식 보유」 행 — 자산 행의 「연결할 보유주식」 선택지.
   * 주입 대상에 연결된 행은 ⑧·⑫와 같은 문구로 막는다(evaluation-delta-holding-link.ts).
   */
  otherUnlistedHoldings?: OtherUnlistedHolding[];
  /**
   * 「다른 비상장법인 주식 보유」 섹션 DOM id — 보유주식 0건 안내의 「이동」 버튼이 스크롤할 대상.
   * 그 섹션은 이 표 아래에 있다(보유주식 반영이 ②·순자산가액을 입력으로 쓰는 계산 순서 — unlisted-orchestrator STEP 6).
   */
  holdingSectionId?: string;
  /** 평가기준일(입력 → 상속개시일·증여일) — 부채 현가 방식 행(상증령 §58②) 평가액 도출 */
  evaluationDate?: Date | string;
  /** 건물 기준시가 계산서 제목의 세목(상속·증여) */
  taxKind?: "inheritance" | "gift";
}

/** 계정 계산 행의 평가액 — 읽기 전용. 옆 칸(CurrencyInput)과 같은 라벨·상자 높이 */
function DerivedAmount({ amount, testId }: { amount: number; testId: string }) {
  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium">평가액</span>
      <div
        className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-mono tabular-nums text-right text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        data-testid={testId}
        aria-label="평가액 (자동 계산)"
      >
        {amount.toLocaleString("ko-KR")}
      </div>
    </div>
  );
}

const PAYABLE_METHOD_LABEL = {
  pv_schedule: "장기 현가할인",
  deemed_5y: "5년 간주 현가할인",
} as const;

function makeNewRow(category: "asset" | "liability"): EvaluationDeltaRow {
  return {
    rowId:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${category}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    category,
    accountName: "",
    evaluationAmount: 0,
    bookAmount: 0,
    // D-10 — 새 자산 행은 평가 방법(보충적 §60③·§66 / 시가 / 기타)을 골라야 계산된다(⑧·⑫). 미입력 속성 = 이전 저장 행
    ...(category === "asset" ? { assetValuationBasis: "unset" as const } : {}),
  };
}

export function ValuationDeltaTable({
  evaluationDeltaRows,
  fallbackAssetValuationDelta,
  onRowsChange,
  onFallbackChange,
  onDiscardToTotal,
  sectionNum = 4,
  crossHoldingInjectionNames = [],
  otherUnlistedHoldings = [],
  holdingSectionId,
  evaluationDate,
  taxKind = "inheritance",
}: ValuationDeltaTableProps) {
  const [calcDialogRowId, setCalcDialogRowId] = useState<string | null>(null);
  const [pvDialogRowId, setPvDialogRowId] = useState<string | null>(null);
  // 행 단위 입력 모드 — derived from rows.length > 0
  // 사용자가 명시적으로 OFF 시 행이 보존되어 있어도 fallback 모드로 (DM3 정정)
  const hasRows = evaluationDeltaRows.length > 0;
  const [inputModeUserPreference, setInputModeUserPreference] = useState<boolean>(hasRows);
  const [discardOpen, setDiscardOpen] = useState(false);
  /** 사용자가 실제로 넣은 값이 있는가 — 계정과목 또는 금액. 빈 행만 있으면 false. */
  const hasRowData = evaluationDeltaRows.some(
    (r) =>
      (r.accountName ?? "").trim() !== "" ||
      r.bookAmount > 0 ||
      r.evaluationAmount > 0 ||
      r.calc !== undefined ||
      isPayablePvMethod(r.valuationMethod),
  );
  const inputMode = inputModeUserPreference || hasRows;

  const assetRows = useMemo(
    () => evaluationDeltaRows.filter((r) => r.category === "asset"),
    [evaluationDeltaRows],
  );
  const liabilityRows = useMemo(
    () => evaluationDeltaRows.filter((r) => r.category === "liability"),
    [evaluationDeltaRows],
  );

  // 합계·부채 현가 방식 행 평가액 = 엔진 resolveEvaluationDelta 단일 출처(별지·PDF·엔진과 같은 값)
  const resolved = useMemo(
    () => resolveEvaluationDelta({ assetDeltaRows: assetRows, liabilityDeltaRows: liabilityRows, valuationDate: evaluationDate }),
    [assetRows, liabilityRows, evaluationDate],
  );
  const assetTotal = resolved.assetDelta;
  const liabilityTotal = resolved.liabilityDelta;
  const evaluationDelta = resolved.evaluationDelta;
  const derivedLiabilityAmount = new Map(resolved.liabilityRows.map((r) => [r.rowId, r.evaluationAmount]));
  // 자산 행 적용액(§55① 후단 장부가액 하한 반영) — 엔진 도출값. 입력 평가액 칸은 사용자 입력 그대로 둔다
  // 행 모드를 끌 때 총액 칸으로 옮길 금액 — 계정 계산이 끝나지 않은 행은 평가액이 임시 0이라 차액(−장부)을 옮기지 않는다.
  // 총액 모드는 ⑧·⑫의 계정 계산 검사를 거치지 않으므로 그대로 옮기면 틀린 차액이 막히지 않는다.
  const incompleteRows = [...resolved.assetRows, ...resolved.liabilityRows].filter((r) => r.calcIncomplete);
  const carriedDelta = incompleteRows.reduce((sum, r) => sum - (r.category === "asset" ? r.delta : -r.delta), resolved.evaluationDelta);
  const resolvedAssetRow = new Map(resolved.assetRows.map((r) => [r.rowId, r]));
  const calcDialogRow = evaluationDeltaRows.find((r) => r.rowId === calcDialogRowId);
  const evaluationDay = typeof evaluationDate === "string" && evaluationDate ? parseISO(evaluationDate) : evaluationDate;
  const evaluationISO =
    evaluationDay instanceof Date && !Number.isNaN(evaluationDay.getTime()) ? evaluationDay.toISOString().slice(0, 10) : undefined;
  /** 계정 계산 행의 미완성 안내 — ⑧·⑫와 같은 문구 */
  function calcError(row: EvaluationDeltaRow) {
    const issue = accountCalcIssue(row, evaluationISO);
    return issue ? (
      <ToneCard tone="rose" className="py-2">
        <p data-testid={`delta-calc-error-${row.rowId}`} role="alert" className="text-caption">
          {issue.message}
        </p>
      </ToneCard>
    ) : null;
  }
  const pvDialogRow = liabilityRows.find((r) => r.rowId === pvDialogRowId);

  // 보유주식 연결 — 렌더 중 계산(저장값은 지우지 않는다: 삭제된 보유주식 id는 「연결 안 함」으로 보일 뿐)
  const injectionTargetIds = new Set(selectCrossHoldingInjectionTargets(otherUnlistedHoldings).map((h) => h.rowId));
  const linkedConflicts = findLinkedInjectionConflicts(evaluationDeltaRows, otherUnlistedHoldings);
  const conflictMessageByRowId = new Map(
    linkedConflicts.map((c) => [evaluationDeltaRows[c.rowIndex].rowId, linkedInjectionConflictMessage(c)]),
  );

  function scrollToHoldingSection() {
    if (!holdingSectionId) return;
    const section = document.getElementById(holdingSectionId);
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    // 키보드 사용자도 바로 「+ 다른 비상장법인 주식 보유 추가」를 누를 수 있게 첫 버튼으로 초점을 옮긴다
    section?.querySelector("button")?.focus({ preventScroll: true });
  }

  function updateRow(rowId: string, patch: Partial<EvaluationDeltaRow>) {
    onRowsChange(
      evaluationDeltaRows.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)),
    );
  }

  function addRow(category: "asset" | "liability") {
    const currentCount = category === "asset" ? assetRows.length : liabilityRows.length;
    const max = category === "asset" ? MAX_ASSET_ROWS : MAX_LIABILITY_ROWS;
    if (currentCount >= max) return;
    onRowsChange([...evaluationDeltaRows, makeNewRow(category)]);
  }

  function removeRow(rowId: string) {
    onRowsChange(evaluationDeltaRows.filter((r) => r.rowId !== rowId));
  }

  /**
   * 행 모드 OFF — 자산 50행·부채 30행까지의 계정과목별 입력을 «되돌릴 수 없이» 파기한다.
   * 형제 토글 3개(PreIpoListing·EstimatedProfit·EvaluationCommittee)는 모두 확인 Dialog를
   * 거친다. 게다가 종전에는 `onFallbackChange`를 안 불러 ② 평가차액이 행 합계에서
   * **stale 총액(대개 0)** 으로 조용히 떨어져 순자산가액·1주당 평가액·세액이 바뀌었다. (IG-061)
   */
  function discardRows() {
    // 파기와 함께 «지금 계산된 평가차액»을 총액 모드로 이월한다 — 값이 0으로 증발하지 않게.
    onDiscardToTotal(carriedDelta);
  }

  function toggleInputMode(next: boolean) {
    if (!next && hasRowData) {
      // 확인 Dialog를 거친다 — preference는 확인 후에 내린다(취소 시 ON 유지).
      // ⚠️ 게이트는 `hasRows`가 아니라 «실제 입력이 있는가»다. ON 토글이 자동 생성한
      //    빈 행 2개에까지 확인을 물으면 «잃을 것이 없는» 상황에 마찰만 생긴다 —
      //    형제 토글 3개도 전부 hasData 축이다(G4 IG-131·138과 같은 기준).
      setDiscardOpen(true);
      return;
    }
    setInputModeUserPreference(next);
    if (next && evaluationDeltaRows.length === 0) {
      // ON 토글 시 자산·부채 빈 행 1개씩 자동 생성 → 바로 입력 가능
      onRowsChange([makeNewRow("asset"), makeNewRow("liability")]);
    } else if (!next && hasRows) {
      // 데이터 없는 빈 행은 확인 없이 즉시 정리한다 —
      // `inputMode = preference || hasRows`이므로 행을 남기면 모드가 꺼지지 않는다.
      // 빈 행이라 이월할 차액이 없다 — 행만 비워 행 모드 전에 넣은 총액을 그대로 둔다.
      onRowsChange([]);
    }
  }

  return (
    <ToneCard
      tone="emerald"
      sectionNum={sectionNum}
      bodyClassName="space-y-3"
      title="평가차액 (별지 3쪽 — 자산·부채 계정과목별)"
    >
      <p className="text-caption text-emerald-700 dark:text-emerald-300/80">
        상증법 §60·§66 평가액 vs 재무상태표 차액. ① 자산 합 − ② 부채 합 = 평가차액 →{" "}
        <strong>2쪽 4.가.② 기재</strong> (상증령 §55② + §17의2)
      </p>

      {crossHoldingInjectionNames.length > 0 && (
        <ToneCard tone="amber" className="py-2">
          <p data-testid="valuation-delta-cross-holding-notice" className="text-caption">
            {crossHoldingInjectionNames.map((n) => `「${n}」`).join("·")} 주식은 「다른 비상장법인 주식 보유」에
            상호출자·10% 초과 보유주식으로 입력되어, 적용액(장부가액과 보충적 평가액 중 큰 금액)이 장부가액보다
            크면 그 차액이 ② 평가차액에 자동으로 더해집니다. 같은 주식의 평가차액을 아래 행·총액 칸이나 순자산가액
            표의 ② 칸에 다시 넣으면 두 번 더해집니다. 행 단위 입력에서는 행의 「연결할 보유주식」에서 그 주식을
            고르면 중복을 알려 주고 계산을 막습니다.
          </p>
        </ToneCard>
      )}

      <ToggleCard
        lawLinks="상증법"
        tone="emerald"
        title="행 단위 입력 모드"
        description={
          inputMode
            ? "자산·부채 계정과목별 행 추가/삭제 가능"
            : "총액 직접 입력 모드 (행 단위 입력하려면 토글 ON)"
        }
        checked={inputMode}
        onCheckedChange={toggleInputMode}
        variant="card"
      >
        <div className="space-y-3">
          {/* 자산 평가차액 */}
          <div className="rounded border border-sky-200 bg-sky-50/60 p-2 space-y-1 dark:bg-sky-950/40">
            <div className="flex items-center justify-between">
              <p className="text-caption font-semibold text-sky-800 dark:text-sky-200">
                자산 평가차액 ({assetRows.length}/{MAX_ASSET_ROWS})
              </p>
              <button
                type="button"
                onClick={() => addRow("asset")}
                disabled={assetRows.length >= MAX_ASSET_ROWS}
                className="text-micro rounded bg-sky-700 text-white px-2 py-0.5 hover:bg-sky-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
              >
                + 자산 행 추가
              </button>
            </div>

            {otherUnlistedHoldings.length === 0 && (
              <ToneCard tone="sky" className="py-2">
                <p data-testid="valuation-delta-holding-link-hint" className="text-caption">
                  다른 비상장법인 주식의 평가차액을 행으로 넣는다면 그 주식을 아래 「다른 비상장법인 주식 보유」에 먼저
                  입력하세요. 입력하면 자산 행마다 「연결할 보유주식」을 고를 수 있고, 자동 반영 중인 주식에 연결하면
                  중복을 알려 주고 계산을 막습니다.
                </p>
                {holdingSectionId && (
                  <button
                    type="button"
                    data-testid="valuation-delta-holding-link-jump"
                    onClick={scrollToHoldingSection}
                    className="text-caption font-semibold text-sky-800 underline underline-offset-2 hover:text-sky-900 dark:text-sky-200 dark:hover:text-sky-100"
                  >
                    「다른 비상장법인 주식 보유」로 이동
                  </button>
                )}
              </ToneCard>
            )}

            {assetRows.length === 0 && (
              <p className="text-micro text-sky-700 py-2 text-center dark:text-sky-300/70">
                &quot;+ 자산 행 추가&quot; 버튼으로 계정과목을 입력하세요
              </p>
            )}

            {assetRows.map((row, assetIndex) => {
              const delta = resolvedAssetRow.get(row.rowId)?.delta ?? row.evaluationAmount - row.bookAmount;
              const conflictMessage = conflictMessageByRowId.get(row.rowId);
              return (
                <div key={row.rowId} className="space-y-1">
                  <div className="flex items-center justify-end gap-1.5">
                    {row.calc && (
                      <span className="text-micro text-amber-800 dark:text-amber-200">
                        {ACCOUNT_CALC_LABEL[row.calc.kind]} — 평가액 자동 계산
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="modalLauncher"
                      size="xs"
                      onClick={() => setCalcDialogRowId(row.rowId)}
                      data-testid={`delta-calc-open-${row.rowId}`}
                    >
                      평가액 계산
                    </Button>
                  </div>
                  <div className="grid grid-cols-[1fr_1fr_1fr_5rem_auto] items-center gap-1.5 py-0.5">
                    <input
                      type="text"
                      value={row.accountName}
                      onChange={(e) => updateRow(row.rowId, { accountName: e.target.value })}
                      placeholder="계정과목"
                      className="text-caption border border-sky-300 rounded px-1.5 py-0.5"
                    />
                    {row.calc ? (
                      <DerivedAmount
                        amount={resolvedAssetRow.get(row.rowId)?.enteredEvaluationAmount ?? resolvedAssetRow.get(row.rowId)?.evaluationAmount ?? 0}
                        testId={`delta-calc-derived-${row.rowId}`}
                      />
                    ) : (
                      <CurrencyInput
                        label="평가액"
                        value={String(row.evaluationAmount || "")}
                        onChange={(v) =>
                          updateRow(row.rowId, { evaluationAmount: Number(v.replace(/,/g, "")) || 0 })
                        }
                        placeholder="상증법"
                        hideUnit
                      />
                    )}
                    <CurrencyInput
                      label="장부"
                      value={String(row.bookAmount || "")}
                      onChange={(v) =>
                        updateRow(row.rowId, { bookAmount: Number(v.replace(/,/g, "")) || 0 })
                      }
                      placeholder="금액"
                      hideUnit
                    />
                    <div
                      data-testid={`valuation-delta-row-delta-${row.rowId}`}
                      className={`text-caption font-mono tabular-nums text-right ${
                        delta < 0 ? "text-rose-700 dark:text-rose-300" : "text-sky-900 dark:text-sky-200"
                      }`}
                    >
                      {delta < 0 ? `△${Math.abs(delta).toLocaleString("ko-KR")}` : delta.toLocaleString("ko-KR")}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRow(row.rowId)}
                      className="text-rose-700 hover:text-rose-800 px-1 text-xs dark:text-rose-400"
                      aria-label="행 삭제"
                    >
                      ×
                    </button>
                  </div>
                  {calcError(row)}
                  <BookFloorRowFields
                    row={row}
                    resolvedRow={resolvedAssetRow.get(row.rowId)}
                    evaluationDate={evaluationDate}
                    onPatch={(patch) => updateRow(row.rowId, patch)}
                  />
                  {otherUnlistedHoldings.length > 0 && (
                    <label className="flex items-center gap-1.5 text-caption text-sky-800 dark:text-sky-200">
                      <span className="shrink-0">연결할 보유주식</span>
                      <select
                        data-testid="valuation-delta-linked-holding"
                        aria-label={`자산 ${assetIndex + 1}번째 행 연결할 보유주식`}
                        value={resolveLinkedHolding(row, otherUnlistedHoldings)?.rowId ?? ""}
                        onChange={(e) => updateRow(row.rowId, { linkedHoldingId: e.target.value || undefined })}
                        className="min-w-0 flex-1 text-caption border border-sky-300 rounded px-1.5 py-0.5 bg-white dark:bg-gray-900"
                      >
                        <option value="">연결 안 함</option>
                        {otherUnlistedHoldings.map((h) => (
                          <option key={h.rowId} value={h.rowId}>
                            {`${otherHoldingDisplayName(otherUnlistedHoldings, h.rowId)}${
                              injectionTargetIds.has(h.rowId) ? " — 자동 반영 중" : ""
                            }`}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {conflictMessage && (
                    <ToneCard tone="rose" className="py-2">
                      <p data-testid="valuation-delta-linked-injection-error" role="alert" className="text-caption">
                        {conflictMessage}
                      </p>
                    </ToneCard>
                  )}
                </div>
              );
            })}

            <AccountMethodGuide category="asset" />

            <div className="border-t border-sky-300 pt-1 mt-1 flex justify-between text-caption font-bold text-sky-900 dark:text-sky-200">
              <span>① 자산 합계</span>
              <span className="font-mono tabular-nums" data-testid="valuation-delta-asset-total">
                {assetTotal < 0 ? `△${Math.abs(assetTotal).toLocaleString("ko-KR")}` : assetTotal.toLocaleString("ko-KR")}
              </span>
            </div>
          </div>

          {/* 부채 평가차액 */}
          <div className="rounded border border-rose-200 bg-rose-50/60 p-2 space-y-1 dark:bg-rose-950/40">
            <div className="flex items-center justify-between">
              <p className="text-caption font-semibold text-rose-800 dark:text-rose-200">
                부채 평가차액 ({liabilityRows.length}/{MAX_LIABILITY_ROWS})
              </p>
              <button
                type="button"
                onClick={() => addRow("liability")}
                disabled={liabilityRows.length >= MAX_LIABILITY_ROWS}
                className="text-micro rounded bg-rose-600 text-white px-2 py-0.5 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed"
              >
                + 부채 행 추가
              </button>
            </div>

            {liabilityRows.length === 0 && (
              <p className="text-micro text-rose-700 py-2 text-center dark:text-rose-300/70">
                &quot;+ 부채 행 추가&quot; 버튼으로 계정과목을 입력하세요
              </p>
            )}

            {liabilityRows.map((row) => {
              const isPv = isPayablePvMethod(row.valuationMethod);
              const evaluationAmount = derivedLiabilityAmount.get(row.rowId) ?? row.evaluationAmount;
              const delta = evaluationAmount - row.bookAmount;
              return (
                <div key={row.rowId} className="py-0.5 space-y-0.5">
                {/* 평가액 방식(상증령 §58②) — 평가액 칸 직전 */}
                <div className="flex items-center justify-end gap-1.5">
                  {isPv && (
                    <span className="text-micro text-amber-800 dark:text-amber-200">
                      {PAYABLE_METHOD_LABEL[row.valuationMethod as keyof typeof PAYABLE_METHOD_LABEL]} — 평가액 자동 계산
                    </span>
                  )}
                  {row.calc && (
                    <span className="text-micro text-amber-800 dark:text-amber-200">
                      {ACCOUNT_CALC_LABEL[row.calc.kind]} — 평가액 자동 계산
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="modalLauncher"
                    size="xs"
                    onClick={() => setCalcDialogRowId(row.rowId)}
                    disabled={isPv}
                    title={isPv ? "「현재가치 할인」을 「직접 입력」으로 바꾸면 쓸 수 있습니다" : undefined}
                    data-testid={`delta-calc-open-${row.rowId}`}
                  >
                    평가액 계산
                  </Button>
                  <Button
                    type="button"
                    variant="modalLauncher"
                    size="xs"
                    onClick={() => setPvDialogRowId(row.rowId)}
                    disabled={row.calc !== undefined && !isPv}
                    data-testid={`payable-pv-open-${row.rowId}`}
                    title={
                      row.calc && !isPv
                        ? "「평가액 계산」을 「직접 입력」으로 바꾸면 쓸 수 있습니다"
                        : "입회금·보증금 등 장기 채무의 현재가치 할인 (상증령 §58②)"
                    }
                  >
                    현재가치 할인
                  </Button>
                </div>
                <div
                  className="grid grid-cols-[1fr_1fr_1fr_5rem_auto] items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={row.accountName}
                    onChange={(e) => updateRow(row.rowId, { accountName: e.target.value })}
                    placeholder="계정과목"
                    className="text-caption border border-rose-300 rounded px-1.5 py-0.5"
                  />
                  {isPv || row.calc ? (
                    <DerivedAmount
                      amount={evaluationAmount}
                      testId={isPv ? `payable-derived-${row.rowId}` : `delta-calc-derived-${row.rowId}`}
                    />
                  ) : (
                  <CurrencyInput
                    label="평가액"
                    value={String(row.evaluationAmount || "")}
                    onChange={(v) =>
                      updateRow(row.rowId, { evaluationAmount: Number(v.replace(/,/g, "")) || 0 })
                    }
                    placeholder="상증법"
                    hideUnit
                  />
                  )}
                  <CurrencyInput
                    label="장부"
                    value={String(row.bookAmount || "")}
                    onChange={(v) =>
                      updateRow(row.rowId, { bookAmount: Number(v.replace(/,/g, "")) || 0 })
                    }
                    placeholder="금액"
                    hideUnit
                  />
                  <div
                    className={`text-caption font-mono tabular-nums text-right ${
                      delta < 0 ? "text-rose-700 dark:text-rose-300" : "text-rose-900 dark:text-rose-200"
                    }`}
                  >
                    {delta < 0 ? `△${Math.abs(delta).toLocaleString("ko-KR")}` : delta.toLocaleString("ko-KR")}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRow(row.rowId)}
                    className="text-rose-700 hover:text-rose-800 px-1 text-xs dark:text-rose-400"
                    aria-label="행 삭제"
                  >
                    ×
                  </button>
                </div>
                {calcError(row)}
                </div>
              );
            })}

            <AccountMethodGuide category="liability" />

            <div className="border-t border-rose-300 pt-1 mt-1 flex justify-between text-caption font-bold text-rose-900 dark:text-rose-200">
              <span>② 부채 합계</span>
              <span className="font-mono tabular-nums" data-testid="valuation-delta-liability-total">
                {liabilityTotal < 0 ? `△${Math.abs(liabilityTotal).toLocaleString("ko-KR")}` : liabilityTotal.toLocaleString("ko-KR")}
              </span>
            </div>
          </div>

          <PayablePvBreakdownCard liabilityRows={liabilityRows} evaluationDate={evaluationDate} />

          <AccountCalcBreakdownCard rows={evaluationDeltaRows} evaluationDate={evaluationDate} />

          {/* 평가차액 (자산 − 부채) */}
          <div className="rounded border-2 border-emerald-400 bg-emerald-100/80 p-3 flex justify-between items-center dark:bg-emerald-900/40">
            <div>
              <p className="text-caption font-bold text-emerald-900 dark:text-emerald-200">평가차액 (① − ②)</p>
              <p className="text-micro text-emerald-700 dark:text-emerald-300">
                → 2쪽 4.가.② &quot;평가차액&quot;으로 자동 흡수
              </p>
            </div>
            <span
              className={`font-mono text-sm font-bold ${
                evaluationDelta < 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-900 dark:text-emerald-200"
              }`}
            >
              {evaluationDelta < 0
                ? `△${Math.abs(evaluationDelta).toLocaleString("ko-KR")}`
                : evaluationDelta.toLocaleString("ko-KR")}
              원
            </span>
          </div>
        </div>
      </ToggleCard>

      {/* 총액 fallback 모드 */}
      {!inputMode && (
        <div className="rounded border border-emerald-300 bg-emerald-50/60 p-2 space-y-1 dark:bg-emerald-950/40">
          <p className="text-caption font-semibold text-emerald-800 dark:text-emerald-200">
            총액 직접 입력 (자산 평가차액 단일 값)
          </p>
          <p className="text-micro text-emerald-700 dark:text-emerald-300/80">
            ※ 행 단위 입력하려면 위 토글을 ON. 본 입력은 NetAssetCalculation의 ②(평가차액)에
            직접 반영됩니다.
          </p>
          {onFallbackChange && (
            // 🔴 IG-060: `assetValuationDelta`는 저장소 전체가 **부호 있는** 필드로 선언한다
            // (Zod `z.number()` · NetAssetCalculationTable의 SIGNED_NET_ASSET_KEYS 첫 줄 ·
            // 이 파일의 행 모드도 음수 차액을 △로 렌더). 총액 fallback만 `allowNegative`가
            // 없어 CurrencyInput이 `-`를 지웠고, 평가차손 "-91,548,350"이 +91,548,350으로
            // 저장돼 순자산가액이 차액의 2배만큼 과대 계상됐다.
            <CurrencyInput
              label="평가차액 총액"
              value={String(fallbackAssetValuationDelta || "")}
              onChange={(v) => onFallbackChange(parseAmount(v))}
              placeholder="평가차액 (자산 − 부채)"
              allowNegative
              hideUnit
            />
          )}
        </div>
      )}

      {calcDialogRow && (
        <AccountCalcDialog
          open
          onOpenChange={(o) => !o && setCalcDialogRowId(null)}
          row={calcDialogRow}
          evaluationDate={evaluationDate}
          taxKind={taxKind}
          onChange={(patch) => updateRow(calcDialogRow.rowId, patch)}
        />
      )}

      {pvDialogRow && (
        <PayablePvDialog
          open
          onOpenChange={(o) => !o && setPvDialogRowId(null)}
          row={pvDialogRow}
          evaluationDate={evaluationDate}
          onChange={(patch) => updateRow(pvDialogRow.rowId, patch)}
        />
      )}

      {/* 행 폐기 확인 — 형제 토글 3개와 동일 관례 (memory feedback_dialog_data_discard_confirm) */}
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="행 단위 입력을 폐기할까요?"
        description={`입력한 계정과목 ${evaluationDeltaRows.length}행이 모두 삭제되고 총액 직접 입력 모드로 돌아갑니다. 현재 계산된 평가차액은 총액 칸으로 이월됩니다 — 총액 칸이 ${
          carriedDelta < 0 ? `△${Math.abs(carriedDelta).toLocaleString("ko-KR")}` : carriedDelta.toLocaleString("ko-KR")
        }원으로 바뀝니다.${
          incompleteRows.length > 0
            ? ` 「평가액 계산」 입력이 끝나지 않은 ${incompleteRows.length}행의 차액은 이 금액에 들어 있지 않습니다.`
            : ""
        }${
          // 충돌 행의 차액도 총액으로 옮겨진다 — 총액 모드는 ⑧·⑫가 막지 않으므로 이중 가산을 알린다(조용히 빼지 않는다)
          linkedConflicts.length > 0
            ? ` ${[...conflictMessageByRowId.values()].join(" ")} 이 행의 차액까지 총액 칸으로 옮기면 총액 모드에서는 계산이 막히지 않아 그 차액이 두 번 더해집니다.`
            : ""
        }`}
        confirmLabel="삭제하고 총액 모드로"
        destructive
        onConfirm={() => {
          setInputModeUserPreference(false);
          discardRows();
        }}
      />
    </ToneCard>
  );
}

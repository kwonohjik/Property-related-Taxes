"use client";

/**
 * 통장 거래내역 불러오기 — 파일 → 읽은 결과·경고 → 입금 내역 구분 → 산식 → 적용 (상증령 §11①2호)
 * 계획: docs/00-pm/inheritance-passbook-withdrawal.plan.md
 */
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { STATEMENT_ACCEPT } from "@/lib/bank-statement/read-file";
import { passbookPeriod } from "@/lib/tax-engine/passbook-withdrawal";
import { addDays, format, parseISO } from "@/lib/tax-engine/utc-date";
import type { PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { PassbookColumnMapper } from "./PassbookColumnMapper";
import { PassbookDepositTable } from "./PassbookDepositTable";
import { PassbookFormula } from "./PassbookFormula";
import { PassbookScanList, downloadTable } from "./PassbookScanList";
import type { PassbookImportState } from "./usePassbookImport";

const UNIT_LABEL: Record<number, string> = { 1: "원", 1000: "천원", 1000000: "백만원" };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

function warningsOf(state: PassbookImportState): string[] {
  const { statement, result } = state;
  if (!result) return [];
  const out: string[] = state.tables.flatMap(({ table }) => (table.notes ?? []).map((n) => `${table.source}: ${n}`));
  for (const a of statement.accounts) {
    if (a.balanceMismatches.length > 0) {
      const m = a.balanceMismatches[0];
      out.push(`${a.name}: 잔액 검산이 ${a.balanceMismatches.length}건 맞지 않습니다(첫 번째 ${m.date} — 계산 ${won(m.expected)}, 파일 ${won(m.actual)}). 빠지거나 잘못 읽은 거래가 있는지 확인하세요.`);
    }
    if (!a.hasBalance) out.push(`${a.name}: 잔액 열이 없어 읽은 값을 검산하지 못했습니다.`);
    if (a.bothSidesCount > 0) {
      out.push(`${a.name}: 한 줄에 입금과 출금이 함께 있는 거래가 ${a.bothSidesCount}건입니다. 잔액을 입금·출금으로 잘못 읽지 않았는지 확인하세요.`);
    }
    if (a.firstDate > result.period.from2Y) {
      out.push(`${a.name}: ${a.firstDate}부터의 거래만 있습니다. 2년 이내 첫날은 ${result.period.from2Y}입니다 — 그 사이 거래가 있으면 함께 올리세요.`);
    }
    if (a.lastDate < format(addDays(parseISO(result.period.to), -31), "yyyy-MM-dd")) {
      out.push(`${a.name}: 마지막 거래가 ${a.lastDate}입니다. 그 뒤 상속개시일 전날(${result.period.to})까지 거래가 없었는지 확인하세요.`);
    }
  }
  for (const d of statement.duplicates) {
    const [a, b] = d.accounts;
    out.push(
      d.removed
        ? `「${a}」와 「${b}」는 겹치는 기간의 거래가 잔액까지 모두 같아 같은 통장으로 보고, 겹친 ${d.count}건을 한 번만 셌습니다.`
        : `「${a}」와 「${b}」에 날짜와 금액이 같은 거래가 ${d.count}건 있습니다(첫 번째 ${d.firstDate}). 같은 통장을 두 번 올렸다면 한 파일을 빼세요 — 지금은 둘 다 셌습니다.`,
    );
  }
  if (result.onOrAfterDeath.count > 0) {
    out.push(`상속개시일 당일 이후 거래 ${result.onOrAfterDeath.count}건(출금 ${won(result.onOrAfterDeath.withdrawal)})은 넣지 않았습니다. 당일 사망 전에 인출한 금액은 따로 확인하세요.`);
  }
  return out;
}

export function PassbookImportDialog({
  open,
  onOpenChange,
  state,
  item,
  deathDate,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: PassbookImportState;
  item: PresumedInheritanceItem;
  deathDate: string;
  onApply: (patch: Pick<PresumedInheritanceItem, "amountWithin1Y" | "amountWithin2Y" | "passbook">) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"add" | "replace" | "">("");
  const { tables, statement, result } = state;
  const period = passbookPeriod(deathDate);
  const warnings = warningsOf(state);

  // 이미 들어 있는 금액 — 전에 적용한 통장분은 새 결과로 바뀌고, 나머지(유가증권 처분액 등)만 남는다
  const prev = item.passbook;
  const prev1Y = prev?.within1Y.netWithdrawal ?? 0;
  const prev2Y = prev ? Math.max(0, prev.within2Y.netWithdrawal - prev1Y) : 0;
  const other1Y = Math.max(0, item.amountWithin1Y - prev1Y);
  const other2Y = Math.max(0, item.amountWithin2Y - prev2Y);
  const needsMode = !prev && other1Y + other2Y > 0;
  const keepOther = !needsMode || mode === "add";
  const canApply = !!result && !state.needsMapping && state.scans.length === 0 && state.confirmed && (!needsMode || mode !== "");

  const apply = () => {
    if (!result) return;
    onApply({
      amountWithin1Y: result.amountWithin1Y + (keepOther ? other1Y : 0),
      amountWithin2Y: result.amountWithin2Y + (keepOther ? other2Y : 0),
      passbook: result.breakdown,
    });
    setMode("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-4xl" overlayClassName="bg-black/80" forceOverlay>
        <DialogHeader>
          <DialogTitle>통장 거래내역 불러오기</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 overflow-y-auto" data-testid="passbook-dialog">
          <ToneCard tone="sky" sectionNum={1} title="거래내역 파일">
            <p className="text-xs text-muted-foreground">
              피상속인 명의의 모든 통장·증권계좌 거래내역을 함께 올리세요(엑셀·CSV·글자가 있는 PDF). 필요한 기간: {period.from2Y} ~ {period.to} (1년 이내는 {period.from1Y}부터).
              파일은 이 브라우저 안에서만 읽고 서버로 보내지 않습니다(스캔 PDF에서 「AI로 읽기」를 누를 때만 예외).
            </p>
            <Button type="button" variant="outline" size="sm" disabled={state.loading} onClick={() => inputRef.current?.click()} data-testid="passbook-pick">
              {state.loading ? "읽는 중…" : "파일 선택(여러 개)"}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept={STATEMENT_ACCEPT}
              multiple
              hidden
              data-testid="passbook-file-input"
              onChange={(e) => {
                void state.addFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
            {tables.length > 0 && (
              <ul className="divide-y divide-border rounded-md border border-border text-xs">
                {tables.map(({ table, fileName, map }) => (
                  <li key={table.key} className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <span className="truncate">{table.source === fileName.replace(/\.[^.]+$/, "") ? fileName : table.source}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      {map && <span className="text-muted-foreground">단위 {UNIT_LABEL[map.unit]}</span>}
                      {table.fromScan && (
                        <Button type="button" variant="outline" size="xs" onClick={() => void downloadTable(table)} data-testid="passbook-scan-download">엑셀로 받아 고치기</Button>
                      )}
                      {map && (
                        <Button type="button" variant="outline" size="xs" onClick={() => state.setMap(table.key, null)}>열 다시 지정</Button>
                      )}
                      <Button type="button" variant="outline" size="xs" aria-label={`${table.source} 빼기`} onClick={() => state.removeTable(table.key)}>빼기</Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <PassbookScanList state={state} />
            {tables.filter((t) => !t.map).map(({ table }) => (
              <PassbookColumnMapper key={table.key} table={table} onSubmit={(map) => state.setMap(table.key, map)} />
            ))}
          </ToneCard>

          {state.errors.length > 0 && (
            <div role="alert" data-testid="passbook-errors">
              <ToneCard tone="rose">
                {state.errors.map((m) => <p key={m} className="text-xs">{m}</p>)}
              </ToneCard>
            </div>
          )}
          {tables.some((t) => t.map) && statement.transactions.length === 0 && (
            <div role="alert">
              <ToneCard tone="rose"><p className="text-xs">입금·출금 거래를 한 건도 읽지 못했습니다. 「열 다시 지정」으로 열을 골라 주세요.</p></ToneCard>
            </div>
          )}

          {result && (
            <>
              <ToneCard tone="amber" sectionNum={2} title="읽은 결과">
                <ul className="space-y-0.5 text-xs" data-testid="passbook-accounts">
                  {statement.accounts.map((a, i) => (
                    <li key={`${a.source}-${a.name}-${i}`}>
                      {a.name} — {a.firstDate} ~ {a.lastDate}, 입출금 {a.transactionCount}건
                      {a.hasBalance && a.balanceMismatches.length === 0 && " · 잔액 검산 일치"}
                    </li>
                  ))}
                </ul>
                {(warnings.length > 0 || statement.unreadable.length > 0) && (
                  <div className="space-y-1 text-xs text-amber-800 dark:text-amber-300" data-testid="passbook-warnings">
                    {warnings.map((w) => <p key={w}>· {w}</p>)}
                    {statement.accounts.filter((a) => a.balanceMismatches.length > 1).map((a) => (
                      <details key={a.id}>
                        <summary>· {a.name}: 잔액이 맞지 않는 줄 {a.balanceMismatches.length}건 — 눌러서 확인하세요.</summary>
                        <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto pl-3">
                          {a.balanceMismatches.map((m, i) => (
                            <li key={i}>{m.date}: 계산한 잔액 {won(m.expected)}, 파일의 잔액 {won(m.actual)}</li>
                          ))}
                        </ul>
                      </details>
                    ))}
                    {statement.unreadable.length > 0 && (
                      <details>
                        <summary>· 읽지 못해 계산에서 빠진 행 {statement.unreadable.length}건 — 눌러서 확인하세요.</summary>
                        <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto pl-3">
                          {statement.unreadable.map((u) => (
                            <li key={`${u.source}-${u.row}-${u.reason}`}>{u.source} {u.row}행: {u.reason} — {u.text}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                )}
              </ToneCard>

              {result.deposits.length > 0 && (
                <ToneCard tone="violet" sectionNum={3} title="입금 내역 — 재입금과 별도 조성 구분">
                  <p className="text-xs text-muted-foreground">
                    먼저 출금한 돈이 다시 들어온 금액(재입금)은 출금액에서 빼고, 따로 마련한 돈(별도 조성)은 빼지 않습니다.
                    자동 판정은 앞선 출금액까지를 재입금으로 봅니다. 급여·임대료·전세금·재산 매각대금처럼 출처가 다른 입금은 「전액 별도 조성」으로 고치세요.
                    한 건을 고치면 뒤 입금의 자동 판정도 다시 계산됩니다.
                  </p>
                  <PassbookDepositTable deposits={result.deposits} overrides={state.overrides} onChange={state.setRedeposit} />
                </ToneCard>
              )}

              <ToneCard tone="emerald" sectionNum={result.deposits.length > 0 ? 4 : 3} title="소명대상 금액">
                <PassbookFormula breakdown={result.breakdown} />
              </ToneCard>

              {item.rows && (
                <p className="text-xs text-muted-foreground" data-testid="passbook-rows-kept">
                  유가증권 처분 명세 {item.rows.length}건은 바꾸지 않고 그대로 둡니다.
                </p>
              )}

              {needsMode && (
                <RadioCardGroup
                  name="passbook-apply-mode"
                  data-testid="passbook-apply-mode"
                  layout="inline"
                  tone="sky"
                  aria-label="이미 입력된 금액 처리"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "add", label: `이미 입력한 ${won(other1Y + other2Y)}에 더하기`, testId: "passbook-mode-add" },
                    { value: "replace", label: "합계 칸 금액을 지우고 통장 계산 결과로 바꾸기", testId: "passbook-mode-replace" },
                  ]}
                />
              )}
              <ToggleCard
                tone="amber"
                size="sm"
                data-testid="passbook-confirm"
                checked={state.confirmed}
                onCheckedChange={state.setConfirmed}
                title="읽은 거래와 재입금·별도 조성 구분을 확인했습니다"
                description="입금 시기·입금자·입금 경위에 따라 판단합니다(재산세과-690, 2009.11.9.)."
              />
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>닫기</Button>
          <Button type="button" disabled={!canApply} onClick={apply} data-testid="passbook-apply">계산 결과 적용</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

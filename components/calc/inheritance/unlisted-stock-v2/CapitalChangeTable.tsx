"use client";

/**
 * CapitalChangeTable — 자본금 변동 (유상증자·무상증자·감자) 입력
 *
 * 법령: 상증령 §56③ + 상증규 §17의3⑤ (환산주식수) + §56⑤ (순손익액 조정)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
 */

import { useState } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DateInput } from "@/components/ui/date-input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { UnlistedCapitalChange } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

function dateToStr(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function strToDate(s: string): Date | undefined {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  return new Date(s);
}

function isValidDate(d: Date | undefined): boolean {
  return !!d && d instanceof Date && !isNaN(d.getTime());
}

const CHANGE_TYPE_LABEL: Record<UnlistedCapitalChange["changeType"], string> = {
  paid_in: "유상증자",
  free_issue: "무상증자",
  capital_reduction: "유상감자",
  free_reduction: "무상감자",
};

const CHANGE_TYPE_TONE: Record<UnlistedCapitalChange["changeType"], string> = {
  paid_in: "bg-sky-100 text-sky-800 border-sky-300",
  free_issue: "bg-emerald-100 text-emerald-800 border-emerald-300",
  capital_reduction: "bg-rose-100 text-rose-800 border-rose-300",
  free_reduction: "bg-rose-50 text-rose-700 border-rose-200",
};

export interface CapitalChangeTableProps {
  capitalChanges: UnlistedCapitalChange[];
  onChange: (next: UnlistedCapitalChange[]) => void;
  /**
   * 섹션 번호 badge. 전달 시 헤더에 원형 번호를 표시하고, 미전달(임베드 모드) 시 번호 없이 제목만 표시.
   * 현재 유일 호출처(CorporateInfoSection)는 섹션 1 하위 요소로 임베드하므로 전달하지 않는다.
   */
  sectionNum?: number;
  /**
   * 1주당 납입·지급금액 필수 여부 (기본 true). 평가기준일이 2011.7.25. 전이면 false — §56⑤ 가산이 없어
   * 계산에 쓰지 않는다(부칙 <제23040호> 제5조). ⑧·⑫와 같은 hasSection56PaidInRule로 정한다.
   */
  paidPriceRequired?: boolean;
}

export function CapitalChangeTable({ capitalChanges, onChange, sectionNum, paidPriceRequired = true }: CapitalChangeTableProps) {
  const [deleteIdx, setDeleteIdx] = useState<number | null>(null);

  function addRow() {
    onChange([
      ...capitalChanges,
      {
        changeType: "paid_in",
        changeDate: undefined,
        sharesIssued: 0,
        pricePerShare: 0,
      },
    ]);
  }

  function updateRow(idx: number, patch: Partial<UnlistedCapitalChange>) {
    const next = [...capitalChanges];
    next[idx] = { ...next[idx], ...patch };
    onChange(next);
  }

  function deleteRow(idx: number) {
    onChange(capitalChanges.filter((_, i) => i !== idx));
    setDeleteIdx(null);
  }

  return (
    <ToneCard
      tone="amber"
      sectionNum={sectionNum}
      bodyClassName="space-y-3"
      title="자본금 변동사항 (§56③·⑤ + §17의3⑤)"
      titleExtra={
        <button
          type="button"
          onClick={addRow}
          className="ml-auto px-3 py-1 text-caption border border-amber-300 dark:border-amber-800 rounded-md bg-amber-100 dark:bg-amber-950/30 hover:bg-amber-200 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200"
        >
          + 변동 추가
        </button>
      }
    >
      <p className="text-caption text-amber-700 dark:text-amber-300/80">
        평가기준일 이전 3년 이내 유상증자·무상증자·감자. 유상증자는 §56⑤로 이전 사업연도 순손익액에 가산. 환산주식수는 §17의3⑤로 자동 산정.
      </p>

      {capitalChanges.length === 0 ? (
        <div className="rounded border border-dashed border-amber-300 bg-white/60 dark:bg-white/5 p-4 text-center text-caption text-amber-700 dark:text-amber-300">
          자본금 변동 없음 — 환산주식수 = 평가시점 발행주식수 (단순 케이스)
        </div>
      ) : (
        <div className="space-y-3">
          {capitalChanges.map((c, idx) => (
            <div key={idx} className="rounded border border-amber-300 bg-white dark:bg-gray-900 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <select
                  value={c.changeType}
                  onChange={(e) => updateRow(idx, { changeType: e.target.value as UnlistedCapitalChange["changeType"] })}
                  className={`px-2 py-1 text-caption border rounded font-semibold ${CHANGE_TYPE_TONE[c.changeType]}`}
                >
                  <option value="paid_in">유상증자</option>
                  <option value="free_issue">무상증자</option>
                  <option value="capital_reduction">유상감자</option>
                  <option value="free_reduction">무상감자</option>
                </select>
                <button
                  type="button"
                  onClick={() => setDeleteIdx(idx)}
                  className="text-caption text-rose-700 hover:text-rose-800 underline dark:text-rose-400"
                >
                  삭제
                </button>
              </div>

              <FieldCard
                label="변동일"
                required
                warning={!isValidDate(c.changeDate) ? "변동일을 입력해야 합니다." : undefined}
              >
                <DateInput
                  value={c.changeDate instanceof Date && isValidDate(c.changeDate) ? dateToStr(c.changeDate) : ""}
                  onChange={(s) => {
                    const d = strToDate(s);
                    if (d) updateRow(idx, { changeDate: d });
                  }}
                />
              </FieldCard>

              <FieldCard
                label="증가·감소 주식수"
                required
                unit="주"
                warning={(!c.sharesIssued || c.sharesIssued <= 0) ? "주식수를 1 이상 입력해야 합니다." : undefined}
              >
                <CurrencyInput
                  label="주식수"
                  hideLabel
                  value={String(c.sharesIssued || "")}
                  onChange={(v) => updateRow(idx, { sharesIssued: Number(v.replace(/,/g, "")) || 0 })}
                  placeholder="증가·감소 주식수"
                  hideUnit
                />
              </FieldCard>

              {(c.changeType === "paid_in" || c.changeType === "capital_reduction") && (
                <FieldCard
                  label={c.changeType === "paid_in" ? "1주당 납입금액" : "1주당 지급금액"}
                  required={paidPriceRequired}
                  unit="원"
                  hint={
                    paidPriceRequired
                      ? "§56⑤ — 액면가가 아닐 수 있음 (실제 납입·지급 금액)"
                      : "평가기준일이 2011.7.25. 전이라 §56⑤ 가산이 없어 계산에 쓰지 않습니다 — 비워 두어도 됩니다"
                  }
                  warning={paidPriceRequired && (!c.pricePerShare || c.pricePerShare <= 0) ? (c.changeType === "paid_in" ? "1주당 납입금액을 입력해야 합니다. (§56⑤)" : "1주당 지급금액을 입력해야 합니다. (§56⑤)") : undefined}
                >
                  <CurrencyInput
                    label="1주당 금액"
                    hideLabel
                    value={String(c.pricePerShare ?? "")}
                    onChange={(v) => updateRow(idx, { pricePerShare: Number(v.replace(/,/g, "")) || 0 })}
                    placeholder="1주당 납입·지급금액"
                    hideUnit
                  />
                </FieldCard>
              )}

              {c.changeType === "free_issue" && (
                <p className="text-micro text-emerald-700 italic dark:text-emerald-300/80">
                  ※ 무상증자는 §56⑤ 미적용 — 순손익액 조정 없음. 환산주식수만 영향 (§17의3⑤)
                </p>
              )}

              {c.changeType === "free_reduction" && (
                <p className="text-micro text-rose-700 italic dark:text-rose-300/80">
                  ※ 무상감자는 §56⑤ 미적용 — 순손익액 조정 없음. 환산주식수만 영향 (§17의3⑤ 2호, 유·무상 공통)
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 삭제 확인 다이얼로그 */}
      <Dialog open={deleteIdx !== null} onOpenChange={(open) => { if (!open) setDeleteIdx(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>자본금 변동 삭제 확인</DialogTitle>
            <DialogDescription>
              {deleteIdx !== null ? `${deleteIdx + 1}번째 변동(${CHANGE_TYPE_LABEL[capitalChanges[deleteIdx]?.changeType ?? "paid_in"]})을 삭제하시겠습니까? 입력값이 영구 손실됩니다.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setDeleteIdx(null)}
              className="px-4 py-2 text-sm border border-gray-300 rounded-md"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => deleteIdx !== null && deleteRow(deleteIdx)}
              className="px-4 py-2 text-sm bg-rose-600 text-white rounded-md hover:bg-rose-700"
            >
              삭제
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ToneCard>
  );
}

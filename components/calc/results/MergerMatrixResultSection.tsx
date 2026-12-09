"use client";

/** 합병 §38 주주 매트릭스 결과 — 수증자별 증여이익·증여자별 안분·이관 수증자 선택. DeemedGiftResultView에서 분리(800줄 정책). */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { MergerMatrix } from "@/lib/tax-engine/gift-deemed/types";
import { NOT_MAJOR_SHAREHOLDER_REASON } from "@/lib/tax-engine/gift-deemed/merger-valuation";
import { MERGER_DIVIDEND_ALL_TAXED_REASON } from "@/lib/tax-engine/gift-deemed/merger-valuation";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";

export function MergerMatrixResultSection({
  matrix,
  selectedDoneeIndex,
  onSelectDonee,
}: {
  matrix: MergerMatrix;
  selectedDoneeIndex: number;
  onSelectDonee?: (i: number) => void;
}) {
  const mergerTaxable = matrix.recipients.filter((r) => r.applied);
  const hasDividend = matrix.recipients.some((r) => r.deemedDividend);
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 dark:bg-emerald-950/40" data-testid="merger-matrix">
      <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">수증자별 증여이익 (§38 합병 — 주주 매트릭스)</p>
      <div className="mt-2 overflow-x-auto print:overflow-visible">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="text-left font-medium">수증자</th>
              <th className="text-right font-medium">차감전</th>
              <th className="text-right font-medium">자기증여</th>
              {hasDividend && <th className="text-right font-medium">의제배당</th>}
              <th className="text-right font-medium">순이익</th>
              <th className="text-right font-medium">과세</th>
            </tr>
          </thead>
          <tbody>
            {matrix.recipients.map((r, i) => (
              <tr key={i} className="border-t border-emerald-100">
                <td className="py-1.5 pr-2 text-emerald-700 dark:text-emerald-300">{r.name.trim() || "주주"}</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(r.grossGain)}</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{r.selfGift > 0 ? formatKRW(r.selfGift) : "-"}</td>
                {hasDividend && (
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{r.deemedDividend ? formatKRW(r.deemedDividend) : "-"}</td>
                )}
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(r.netGain)}</td>
                {/* 대주주등 아님(§38①·§28②)·영리법인(§2 9호·§4의2①·③) 제외는 기준금액 미달과 구별해 사유를 적는다 */}
                <td className="py-1.5 pl-2 text-right text-xs text-muted-foreground">
                  {r.applied
                    ? "과세"
                    : r.excludedReason === NOT_MAJOR_SHAREHOLDER_REASON
                      ? "제외 — 대주주등 아님"
                      : r.excludedReason === MERGER_DIVIDEND_ALL_TAXED_REASON
                        ? "제외 — 전액 의제배당"
                        : r.excludedReason
                          ? "제외 — 영리법인 수증자"
                        : "제외"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">증여자별 안분</p>
      {matrix.recipients.map((rec, i) => {
        const alloc = matrix.allocation[rec.id] ?? {};
        const entries = Object.entries(alloc).filter(([, v]) => v > 0);
        if (entries.length === 0) return null;
        return (
          <p key={i} className="text-xs text-muted-foreground">
            {rec.name.trim() || "주주"} ← {entries.map(([donor, v]) => `${donor.trim() || "주주"} ${formatKRW(v)}`).join(" · ")}
          </p>
        );
      })}
      {hasDividend && (
        <p className="mt-2 text-caption text-muted-foreground">
          의제배당 과세분 차감({GIFT.MERGER_DEEMED_DIVIDEND} · {GIFT.DONEE_INCOME_OR_CORP_TAXED}). 기준금액은 차감 전 이익으로 판정.
        </p>
      )}
      <p className="mt-2 text-caption text-muted-foreground">동일인 자기증여분 차감({GIFT.MERGER_SELF_GIFT}). 각 수증자 §28④ 기준금액(합병후평가 30%·3억 중 적은 금액) 개별 판정. 대주주등(§28② — 특수관계인 포함 지분 1% 이상 또는 액면가액 3억원 이상)만 과세.</p>
      {/* 수증자는 각자 독립 납세의무자 ⇒ 이관 대상 1명 선택. 목록 기준 = prefill과 같은 `applied` */}
      {mergerTaxable.length > 1 && (
        <div className="mt-3 rounded-md border border-emerald-200 bg-white/60 dark:bg-white/5 p-3" data-testid="mrg-donee-select">
          <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">증여세 계산 대상 수증자 선택</p>
          <select
            value={selectedDoneeIndex}
            onChange={(e) => onSelectDonee?.(Number(e.target.value))}
            data-testid="mrg-donee-selector"
            className="mt-2 w-full rounded-md border border-emerald-200 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm"
          >
            {mergerTaxable.map((r, i) => (
              <option key={`${r.id}-${i}`} value={i}>
                {r.name.trim() || "주주"} — 증여재산가액 {formatKRW(r.netGain)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            선택한 수증자의 건만 증여세 마법사로 이관됩니다. 나머지 수증자는 다시 선택해 각각 이관하세요.
          </p>
        </div>
      )}
    </div>
  );
}

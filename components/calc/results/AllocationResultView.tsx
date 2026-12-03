"use client";

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { DisclaimerBanner } from "@/components/calc/shared/DisclaimerBanner";
import type { CapitalIncreaseAllocationResult } from "@/lib/tax-engine/gift-deemed/types";
import { CapitalIncreaseAppliedLawDate } from "./CapitalIncreaseAppliedLawDate";
import { DupExclusionNote } from "./DupExclusionNote";

// ─────────────────────────────────────────────────────────────
// 증자 cap-table 결과 — 수증자별·증여자별 분할 + 검증내역(zero-sum)
// ─────────────────────────────────────────────────────────────

export function AllocationResultView({
  result,
  onToGiftTax,
  selectedDoneeIndex,
  onSelectDonee,
}: {
  result: CapitalIncreaseAllocationResult;
  onToGiftTax: () => void;
  selectedDoneeIndex: number;
  onSelectDonee: (i: number) => void;
}) {
  const [open, setOpen] = useState(true);
  const nameById = new Map(result.byShareholder.map((b) => [b.id, (b.name ?? "").trim() || "주주"]));
  const taxedBeneficiaries = result.perBeneficiary.filter((b) => b.total > 0);

  return (
    <div className="space-y-4" data-testid="deemed-result">
      {result.appliedLawDate && (
        <CapitalIncreaseAppliedLawDate appliedLawDate={result.appliedLawDate} eraNotice={result.eraNotice} />
      )}
      <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-4 dark:bg-rose-950/40">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-rose-800 dark:text-rose-200">증자에 따른 이익의 증여 (증자 후 1주당 평가 {formatKRW(result.perShareAfter)})</span>
          <ExpandToggleButton open={open} onClick={() => setOpen(!open)} tone="rose" />
        </div>
        <div className="mt-2 flex justify-end">
          <LawArticleModal legalBasis="상증법 §39" />
        </div>
        {result.thresholdPerPairNotice && (
          <p className="mt-2 text-xs text-rose-800 dark:text-rose-200" data-testid="ci-alloc-threshold-per-pair">
            {result.thresholdPerPairNotice}
          </p>
        )}
        <div className="mt-3 space-y-3">
          {result.perBeneficiary.map((b) => (
            <div key={b.beneficiaryId} className="rounded-md border border-rose-100 bg-white/60 dark:bg-white/5 p-3" data-testid={`ci-alloc-beneficiary-${b.beneficiaryId}`}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-rose-900 dark:text-rose-200">{nameById.get(b.beneficiaryId)}</span>
                <span className="text-right font-mono text-lg font-bold tabular-nums text-rose-900 dark:text-rose-200" data-testid={`ci-alloc-total-${b.beneficiaryId}`}>
                  {formatKRW(b.total)}
                </span>
              </div>
              <div className={open ? "mt-2 block" : "mt-2 hidden print:block"}>
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full text-sm">
                    <tbody>
                      {b.byDonor.map((d, i) => (
                        <tr key={i} className="border-t border-rose-50" data-testid={`ci-alloc-split-${b.beneficiaryId}-${d.donorId}`}>
                          <td className="py-1 pr-2 text-muted-foreground">
                            {/* 「상증법」§39② — 소액주주 2명 이상이면 「1명인 것으로 보고 이익을 계산한다」.
                                합계는 그대로이고 바뀌는 것은 §47② 동일인 합산 단위이므로, 합쳐졌다는
                                사실과 누가 합쳐졌는지를 함께 보여 준다. */}
                            {d.imputedSmallShareholderIds ? (
                              <>
                                증여자 소액주주 {d.imputedSmallShareholderIds.length}명
                                <span className="ml-1 text-xs text-violet-700 dark:text-violet-300">
                                  (§39② 1인 의제 — {d.imputedSmallShareholderIds.map((id) => nameById.get(id)).join("·")})
                                </span>
                              </>
                            ) : (
                              <>증여자 {nameById.get(d.donorId)}</>
                            )}
                            {d.excludedReason ? <span className="ml-1 text-xs text-gray-600 dark:text-gray-400">({d.excludedReason})</span> : null}
                          </td>
                          <td className="py-1 text-right font-mono tabular-nums whitespace-nowrap" data-testid={`ci-alloc-split-value-${b.beneficiaryId}-${d.donorId}`}>{formatKRW(d.value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={open ? "block" : "hidden print:block"}>
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/20 p-4" data-testid="ci-alloc-reconciliation">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">검증내역 (증감 합계 = {formatKRW(result.reconciliation.totalGain - result.reconciliation.totalLoss)})</p>
          <div className="mt-2 overflow-x-auto print:overflow-visible">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="py-1 pr-2 text-left font-medium">주주</th>
                  <th className="py-1 px-2 text-right font-medium">증자 전 평가</th>
                  <th className="py-1 px-2 text-right font-medium">납입대금</th>
                  <th className="py-1 px-2 text-right font-medium">증자 후 평가</th>
                  <th className="py-1 pl-2 text-right font-medium">증감</th>
                </tr>
              </thead>
              <tbody>
                {result.byShareholder.map((b) => (
                  <tr key={b.id} className="border-t border-slate-100">
                    <td className="py-1 pr-2">{(b.name ?? "").trim() || "주주"}</td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(b.preValuation)}</td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(b.paidIn)}</td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(b.postValuation)}</td>
                    <td className="py-1 pl-2 text-right font-mono tabular-nums whitespace-nowrap">{formatKRW(b.delta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 과세 수증자 선택 (2명 이상일 때) — 「상증법」§4의2①·§68①상 수증자별 독립 신고다.
          선례: 감자 §39의2 `cd-multi-donee-selector` · 특정법인 §45의5 · 일감몰아주기 §45의3. */}
      {taxedBeneficiaries.length > 1 && (
        <div className="rounded-lg border border-rose-200 bg-rose-50/40 p-4 dark:bg-rose-950/40" data-testid="ci-alloc-donee-select">
          <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">증여세 계산 대상 수증자 선택</p>
          <select
            value={Math.min(selectedDoneeIndex, taxedBeneficiaries.length - 1)}
            onChange={(e) => onSelectDonee(Number(e.target.value))}
            data-testid="ci-alloc-donee-selector"
            aria-label="증여세 계산 대상 수증자"
            className="mt-2 w-full rounded-md border border-rose-200 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm"
          >
            {taxedBeneficiaries.map((b, i) => (
              <option key={b.beneficiaryId} value={i}>
                {nameById.get(b.beneficiaryId)} — 증여재산가액 {formatKRW(b.total)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">수증자별로 각각 별도 증여세 신고가 필요합니다.</p>
        </div>
      )}

      {/* 「상증법」§4의2⑥ 단서 — 배제 열거의 「제35조부터 제39조까지」 등에 해당하면
          증여자에게 **연대납부의무가 성립하지 않는다**(조건부 괄호가 붙은 것은 제48조뿐).
          엔진이 세운 표지만 읽는다 — 화면이 유형을 다시 판단하면 두 개의 진실이 생기고,
          §33·§34·§43·§44·§45의2(열거 밖)에 잘못 붙으면 거짓 고지가 된다. */}
      {result.donorJointLiabilityExempt === true && (
        <div
          className="rounded-lg border border-sky-200 bg-sky-50/60 p-3 text-xs text-sky-800 dark:text-sky-200 dark:bg-sky-950/40"
          data-testid="deemed-joint-liability-exempt"
        >
          <b>증여자 연대납부의무 면제</b> (「상증법」§4의2⑥ 단서) — 이 유형은 배제 열거 조문에
          해당해, 같은 조 제1호~제3호 요건과 무관하게 증여자에게 연대납부의무가 성립하지 않습니다.
        </div>
      )}
      {result.dupExclusionApplies === true && <DupExclusionNote />}

      {taxedBeneficiaries.length > 0 && (
        <button
          type="button"
          onClick={onToGiftTax}
          data-testid="deemed-to-wizard"
          className="w-full rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"
        >
          이 금액으로 증여세 계산하기 →
        </button>
      )}

      <DisclaimerBanner />
    </div>
  );
}

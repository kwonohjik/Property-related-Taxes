"use client";

/**
 * §39의3 현물출자 — gross echo + 당사자별 안분 명세 (DeemedGiftResultView 800줄 정책 분리 — 순수 이동, 동작 불변).
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { FOR_PROFIT_DONEE_REASON } from "@/lib/tax-engine/gift-deemed/taxpayer-gate";

export function DeemedContributionGrossSection({
  result,
  selectedDoneeIndex,
  onSelectDonee,
}: {
  result: DeemedGiftResult;
  selectedDoneeIndex: number;
  onSelectDonee?: (i: number) => void;
}) {
  if (result.grossDeemedGiftValue === undefined) return null;
  // §39의3 고가인수 과세 수증자 — prefill 대상 선택지(가액 0 = 기준금액 미달, 신고 대상 아님).
  // 인덱스 기준을 prefill(`buildGiftWizardPrefill`)과 동일하게 **과세 행만**으로 맞춘다.
  const contribTaxableDonees = (result.contributionBreakdown ?? []).filter((r) => r.value > 0);
  return (
    <div
      className="rounded-lg border border-violet-200 bg-violet-50/40 p-4 dark:bg-violet-950/40"
      data-testid="deemed-contribution-gross"
    >
      <p className="text-sm font-semibold text-violet-800 dark:text-violet-200">
        §39의3 현물출자 — 이익 산출 근거
      </p>
      <table className="mt-2 w-full text-sm">
        <tbody>
          <tr className="border-t border-violet-100">
            <td className="py-1.5 pr-2 text-muted-foreground">
              gross 이익 (법문 §39의3① 1호·2호 산식 총액)
            </td>
            <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
              {formatKRW(result.grossDeemedGiftValue)}
            </td>
            <td className="py-1.5 pl-2">
              <LawArticleModal legalBasis={GIFT.CONTRIBUTION_TIMING} />
            </td>
          </tr>
          <tr className="border-t border-violet-100">
            <td className="py-1.5 pr-2 text-muted-foreground">
              인별 안분 후 증여재산가액 (위 최종값)
            </td>
            <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
              {formatKRW(result.deemedGiftValue)}
            </td>
            <td />
          </tr>
        </tbody>
      </table>

      {/* roster 無 — 비율 입력 경로 안내 (저가: 자기지분 미제외 gross 주의) */}
      {!result.contributionBreakdown && (
        <p
          className="mt-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 rounded px-2 py-1"
          data-testid="deemed-contribution-roster-warning"
        >
          {result.caseType === "high"
            ? "지분비율(%) 단일 경로로 산출된 값입니다. 수증자 명부를 입력하면 1인별로 분리 계산합니다."
            : "현물출자자 본인 지분이 제외되지 않은 법문상 총액입니다. 증여자 명부를 입력하면 자기지분 제외 후 인별 과세액으로 안분합니다."}
        </p>
      )}

      {/* roster 有 — 당사자별 안분 표 */}
      {result.contributionBreakdown && result.contributionBreakdown.length > 0 && (
        <div className="mt-3" data-testid="deemed-contribution-breakdown">
          <p className="text-xs font-semibold text-violet-700 mb-1 dark:text-violet-300">
            {result.caseType === "high" ? "수증자별" : "증여자별"} 안분 명세
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-violet-700 dark:text-violet-400">
                <th className="py-1 text-left font-medium">
                  {result.caseType === "high" ? "수증자" : "증여자"}
                </th>
                <th className="py-1 text-right font-medium">주식수</th>
                <th className="py-1 text-right font-medium">비율</th>
                <th className="py-1 text-right font-medium">증여이익</th>
              </tr>
            </thead>
            <tbody>
              {result.contributionBreakdown.map((row, i) => (
                <tr key={i} className="border-t border-violet-100">
                  <td className="py-1.5 pr-2 text-muted-foreground">{row.party}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {row.preShares.toLocaleString("ko-KR")}주
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap text-xs">
                    {row.ratioLabel}
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {row.excludedReason ? (
                      <span className="font-sans text-xs text-muted-foreground">제외 — 영리법인 수증자</span>
                    ) : (
                      formatKRW(row.value)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* 신고 안내는 과세되는 결과에만 — 저가 명부는 증여자 명부라, 현물출자자(수증자)가 영리법인이면
              표의 금액이 전부 「제외 전」이 된다(7-15). 고가 명부는 행마다 「제외」가 이미 적힌다(7-13). */}
          {result.applied ? (
            <p className="mt-2 text-xs text-muted-foreground">
              각 {result.caseType === "high" ? "수증자" : "증여자"}는 위 이익을 각자의 증여재산가액으로 별도 증여세를 신고합니다.
              &nbsp;<LawArticleModal legalBasis={GIFT.DUP_EXCLUSION_ANNUAL} />
            </p>
          ) : (
            result.caseType !== "high" &&
            result.exclusionReason === FOR_PROFIT_DONEE_REASON && (
              <p className="mt-2 text-xs text-muted-foreground">
                수증자(현물출자자)가 영리법인이라 과세에서 제외됩니다 — 위 금액은 제외 전 산출 이익이며 신고 대상이 아닙니다.
              </p>
            )
          )}

          {/* 고가 — 수증자는 각자 독립 납세의무자(동시증여 아님) ⇒ 이관 대상 1명 선택.
              선례: 감자 §39의2 `cd-multi-donee-select` · 특정법인 §45의5 */}
          {result.caseType === "high" && contribTaxableDonees.length > 1 && (
            <div
              className="mt-3 rounded-md border border-rose-200 bg-rose-50/40 p-3 dark:bg-rose-950/40"
              data-testid="con-high-donee-select"
            >
              <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">증여세 계산 대상 수증자 선택</p>
              <select
                value={selectedDoneeIndex}
                onChange={(e) => onSelectDonee?.(Number(e.target.value))}
                data-testid="con-high-donee-selector"
                className="mt-2 w-full rounded-md border border-rose-200 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm"
              >
                {contribTaxableDonees.map((d, i) => (
                  <option key={`${d.party}-${i}`} value={i}>
                    {d.party} — 증여재산가액 {formatKRW(d.value)}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                선택한 수증자의 건만 증여세 마법사로 이관됩니다. 나머지 수증자는 다시 선택해 각각 이관하세요.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

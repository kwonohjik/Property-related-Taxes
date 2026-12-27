/**
 * 신고불성실가산세 산출근거 카드 — 상속·증여 **공용** (🔴 G-07 B1)
 *
 * 「국세기본법」 §47의2(무신고)·§47의3(과소신고)·§48②1호(수정신고 감면)·2호(기한후신고 감면).
 *
 * 🔑 **「기준금액 × 세율」을 그대로 보인다** — 「결정세액 × 세율」로 오해하지 않도록.
 *    과소신고는 base 가 결정세액이 아니라 **결정세액 − 당초 신고세액**이다(§47의3①).
 *
 * 적용제외(§47의3④1호)로 0이 된 경우에는 **그 사유를 밝힌다** — 금액만 0으로 두면
 * 화면이 「가산세가 없다」고 말할 뿐 왜 없는지를 말하지 못한다.
 */
import {
  UNDER_REPORT_EXCLUSION_LABELS,
  type InheritanceGiftPenaltyResult,
} from "@/lib/tax-engine/inheritance-gift-penalty";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";

export function FilingPenaltyDetailCard({ detail }: { detail: InheritanceGiftPenaltyResult }) {
  return (
    <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50/60 px-4 py-3 text-sm dark:bg-rose-950/40">
      <p className="font-semibold text-rose-800 mb-1.5 dark:text-rose-200">신고불성실가산세</p>
      {detail.exclusionApplied ? (
        <p className="text-xs text-rose-700 dark:text-rose-300">
          과소신고가산세 적용제외 — {UNDER_REPORT_EXCLUSION_LABELS[detail.exclusionApplied]}{" "}
          (국세기본법 §47의3④1호)
        </p>
      ) : (
        <div className="space-y-1">
          {/*
            🔴 B2 — 적용제외 사유를 골랐는데 단서에 걸려 성립하지 않은 경우. 금액만 보이면
            입력이 무시된 것처럼 읽힌다 — 왜 제외가 안 됐는지를 말한다.
          */}
          {detail.exclusionOverriddenByFraud && (
            <p className="text-caption text-rose-700 dark:text-rose-300">
              {UNDER_REPORT_EXCLUSION_LABELS[detail.exclusionOverriddenByFraud]} — 부정행위에
              해당해 적용제외가 성립하지 않습니다 (국세기본법 §47의3④1호 단서)
            </p>
          )}
          {detail.partialExclusion && (
            <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="filing-penalty-partial-exclusion">
              적용제외 — {UNDER_REPORT_EXCLUSION_LABELS[detail.partialExclusion.exclusion]}: 과소신고한 납부세액{" "}
              {formatKRW(detail.partialExclusion.underReported)} 중 {formatKRW(detail.partialExclusion.amount)} 제외
              (국세기본법 §47의3④1호)
            </p>
          )}
          {detail.eraBasis && (
            <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="filing-penalty-era-basis">
              <FormulaText value={`기준금액 = ${detail.eraBasis.formula}`} />
            </p>
          )}
          {detail.fraudSplit ? (
            <>
              {/*
                🔴 B2 — §47의3①1호는 「가목 + 나목을 **합한** 금액」이다. 혼합이면 단일 세율이
                없으므로 실효세율을 정수 %로 적으면 **산식이 금액을 재현하지 못한다**
                (양도세 G-06이 정확히 그 결함이었다). 두 목으로 분해해 적는다.
              */}
              <div className="flex justify-between">
                <span className="text-rose-700 dark:text-rose-400">
                  가목 — 부정행위분 {formatKRW(detail.fraudSplit.fraudBase)} ×{" "}
                  {Math.round(detail.fraudSplit.fraudRate * 100)}%
                  <span className="block text-caption text-rose-700 dark:text-rose-400">
                    {detail.eraBasis?.ruleRef ?? "국세기본법 §47의3①1호 가목"}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-rose-900 dark:text-rose-200">
                  {formatKRW(Math.floor(detail.fraudSplit.fraudBase * detail.fraudSplit.fraudRate))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-700 dark:text-rose-400">
                  나목 — 그 밖의 과소신고분 {formatKRW(detail.fraudSplit.normalBase)} ×{" "}
                  {Math.round(detail.fraudSplit.normalRate * 100)}%
                  <span className="block text-caption text-rose-700 dark:text-rose-400">
                    {detail.eraBasis?.ruleRef ?? "국세기본법 §47의3①1호 나목"}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-rose-900 dark:text-rose-200">
                  {formatKRW(
                    Math.floor(detail.fraudSplit.normalBase * detail.fraudSplit.normalRate),
                  )}
                </span>
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              <span className="text-rose-700 dark:text-rose-400">
                기준금액 {formatKRW(detail.penaltyBase)} × {Math.round(detail.penaltyRate * 100)}%
                <span className="block text-caption text-rose-700 dark:text-rose-400">{detail.ruleRef}</span>
              </span>
              <span className="font-mono tabular-nums text-rose-900 dark:text-rose-200">
                {formatKRW(detail.grossPenalty)}
              </span>
            </div>
          )}
          {detail.reductionRate > 0 && (
            <div className="flex justify-between">
              <span className="text-emerald-700 dark:text-emerald-400">
                {detail.reductionKind === "amended" ? "수정신고" : "기한후신고"} 감면 (
                {Math.round(detail.reductionRate * 100)}%)
                <span className="block text-caption text-emerald-700 dark:text-emerald-400">
                  {detail.reductionKind === "amended" ? "국세기본법 §48②1호" : "국세기본법 §48②2호"}
                </span>
              </span>
              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                − {formatKRW(detail.reductionAmount)}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-rose-200 pt-1 font-semibold">
            <span className="text-rose-800 dark:text-rose-200">가산세 합계</span>
            <span className="font-mono tabular-nums text-rose-900 dark:text-rose-200">
              {formatKRW(detail.filingPenalty)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

/**
 * 증여세 「핵심 결과」 카드 — GiftTaxResultView에서 분리(800줄 정책, RO2612 C2).
 *
 * 하위 칸만으로 결정세액을 재구성할 수 있어야 한다(RO2612 view-gift-11):
 *   결정세액 = 산출세액 + 세대생략 할증 − 세액공제 − 농지 감면세액(조특법 §71) + 조특법 특례세액
 *            (+ 2-스트림 경로의 합산배제분 결정세액)
 *  - §71 농지 감면액은 세액공제 합계에 들어가지 않고 결정세액에서 따로 빠진다(gift-tax.ts STEP 9).
 *  - 2-스트림(조특법 §30의5·§30의6) 경로의 산출세액·할증·세액공제는 **일반 증여분**이고,
 *    결정세액은 특례세액(과 합산배제분 결정세액)을 더한 값이다(gift-tax-two-stream.ts).
 *  - 일반 경로의 산출세액·할증·세액공제는 합산배제분(§41의3·§41의5)을 더한 값이라 세액공제는
 *    일반·합산배제로 나눠 보인다 — 아래 세액공제 상세 카드는 일반 증여분만 그린다(view-gift-05).
 */
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";

function Cell({ label, value, tone, sub }: { label: string; value: string; tone: "plain" | "amber" | "blue" | "emerald"; sub?: string }) {
  const valueClass = {
    plain: "text-foreground",
    amber: "text-amber-700 dark:text-amber-400",
    blue: "text-blue-700 dark:text-blue-400",
    emerald: "text-emerald-700 dark:text-emerald-400",
  }[tone];
  return (
    <div>
      <span>{label}</span>
      <p className={`font-semibold text-base mt-0.5 ${valueClass}`}>{value}</p>
      {sub && <p className="text-caption mt-0.5">{sub}</p>}
    </div>
  );
}

export function GiftCoreResultCard({ result }: { result: GiftTaxResult }) {
  const isTwoStream = result.specialStreamTax != null;
  const aggExcl = result.aggregationExcludedDetail;
  const farmlandReduction = result.farmlandReductionDetail?.reductionAmount ?? 0;
  const specialStreamTax = result.specialStreamTax ?? 0;
  // 일반 경로: 세액공제 합계 = 일반 증여분 + 합산배제분 (gift-tax.ts partialResult.totalTaxCredit)
  const creditSplit =
    !isTwoStream && aggExcl && aggExcl.totalCredit > 0
      ? `일반 증여재산분 ${formatKRW(result.creditDetail.totalCredit)} + 합산배제분 ${formatKRW(aggExcl.totalCredit)}`
      : undefined;

  return (
    <div data-testid="gift-core-result-card" className="rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 p-5">
      {/**
       * 🔴 G-07 B1: 가산세가 있으면 **총 납부세액**을 보여준다.
       * `finalTax`는 결정세액(가산세 전)이라 그대로 두면 큰 숫자가 실제 부담을 밑돈다.
       *
       * 라벨이 값을 따라간다 (IG-068) — 종전에는 값만 총 납부세액으로 바꾸고 라벨은
       * 「증여세 결정세액」으로 남아, 헤드라인 숫자가 결정세액이 아닌데 결정세액으로 읽혔다.
       * 하위 칸에는 가산세 항목이 없어 가산세는 아래 보조 줄(결정세액 + 가산세)로 나눈다.
       * 형제 상속세 결과뷰는 「결정세액」/「총 납부세액 (결정세액 + 가산세)」 두 행으로 나눈다.
       */}
      <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400 mb-1">
        {result.totalPayableWithPenalty != null
          ? "증여세 총 납부세액 (결정세액 + 가산세)"
          : "증여세 결정세액"}
      </p>
      <p className="text-4xl font-bold tracking-tight">
        {formatKRW(result.totalPayableWithPenalty ?? result.finalTax)}
      </p>
      {result.totalPayableWithPenalty != null && (
        <p className="text-xs text-emerald-700 dark:text-emerald-400/80 mt-1">
          결정세액 {formatKRW(result.finalTax)} + 가산세{" "}
          {formatKRW(result.totalPayableWithPenalty - result.finalTax)}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
        <Cell
          label={isTwoStream ? "산출세액 (일반 증여분)" : "산출세액"}
          value={formatKRW(result.computedTax)}
          tone="plain"
        />
        {result.generationSkipSurcharge > 0 && (
          <Cell label="세대생략 할증" value={`+ ${formatKRW(result.generationSkipSurcharge)}`} tone="amber" />
        )}
        {result.totalTaxCredit > 0 && (
          <Cell label="세액공제" value={`- ${formatKRW(result.totalTaxCredit)}`} tone="blue" sub={creditSplit} />
        )}
        {farmlandReduction > 0 && (
          <Cell label="농지 감면세액 (조특법 §71)" value={`- ${formatKRW(farmlandReduction)}`} tone="blue" />
        )}
        {specialStreamTax > 0 && (
          <Cell label="조특법 특례세액 (§30의5·§30의6)" value={`+ ${formatKRW(specialStreamTax)}`} tone="emerald" />
        )}
        {isTwoStream && aggExcl && aggExcl.finalTax > 0 && (
          <Cell label="합산배제증여재산 결정세액" value={`+ ${formatKRW(aggExcl.finalTax)}`} tone="emerald" />
        )}
      </div>
    </div>
  );
}

"use client";

/**
 * 분할로 취득한 주식의 1주당 취득가액(소득세법 시행령 §163①5호 · 집행기준 97-163-9) 산식 세 줄 — ⑤ 입력 카드 미리보기와 ⑦ 결과 카드 공용.
 *
 * 값은 엔진 leaf(`buildSplitAcquisitionDetail`)가 만든 echo 그대로다 — 화면에서 다시 계산하지 않는다.
 * 금액은 오른쪽 정렬(font-mono tabular-nums), 산식은 한국어 풀어쓰기(나눗셈은 분수), 숫자 끝에 「원」을 붙이지 않는다.
 * 끝수 처리의 법령 근거는 확인되지 않았다 — `hasRemainder`가 참일 때만 그 사실을 밝힌다(계획서 Q-9).
 */
import type { ReactNode } from "react";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import type { SplitAcquisitionResult, SplitAcquisitionInput } from "@/lib/tax-engine/stock-transfer/types/stock-split-acquisition.types";

const fmt = (n: number): string => n.toLocaleString("ko-KR");

/** 산식 한 줄 요약 — 나눗셈은 분수(`Frac`)로 쓴다(리터럴 `÷` 금지 가드) */
function FormulaSummary() {
  return (
    <>
      1주당 취득가액 ={" "}
      <Frac
        top={
          <>
            분할 전 주식 취득비용 × <Frac top="분할로 감소한 주식수" bottom="분할 전 보유 주식수" /> + 과세된 의제배당액 − 수령한 교부금
          </>
        }
        bottom="분할로 교부받은 주식수"
      />
    </>
  );
}

export const SPLIT_ACQ_REMAINDER_NOTICE = "끝수 처리(원 미만 절사)는 법령 근거 확인 필요";

function AmountLine({ label, amount, children, testId }: { label: string; amount: number; children: ReactNode; testId: string }) {
  return (
    <div className="space-y-0.5" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{label}</span>
        <span className="text-right font-mono tabular-nums whitespace-nowrap">{fmt(amount)}</span>
      </div>
      <p className="font-mono tabular-nums text-xs text-muted-foreground">{children}</p>
    </div>
  );
}

interface Props {
  input: Required<SplitAcquisitionInput>;
  result: Pick<SplitAcquisitionResult, "reducedPartCost" | "totalCost" | "perShareCost" | "hasRemainder">;
  testIdPrefix: string;
}

export function SplitAcquisitionFormulaLines({ input, result, testIdPrefix }: Props) {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-caption text-muted-foreground" data-testid={`${testIdPrefix}-summary`}>
        <FormulaSummary />
      </p>
      <AmountLine label="감소분 취득비용" amount={result.reducedPartCost} testId={`${testIdPrefix}-reduced-cost`}>
        = 분할 전 주식 취득비용 {fmt(input.preSplitTotalCost)} ×{" "}
        <Frac top={`분할로 감소한 주식수 ${fmt(input.reducedShares)}`} bottom={`분할 전 보유 주식수 ${fmt(input.preSplitShares)}`} />
      </AmountLine>
      <AmountLine label="취득원가 총액" amount={result.totalCost} testId={`${testIdPrefix}-total-cost`}>
        = 감소분 취득비용 {fmt(result.reducedPartCost)} + 과세된 의제배당액 {fmt(input.deemedDividendAmount)} − 수령한 교부금{" "}
        {fmt(input.cashReceived)}
      </AmountLine>
      <AmountLine label="1주당 취득가액" amount={result.perShareCost} testId={`${testIdPrefix}-per-share`}>
        = <Frac top={`취득원가 총액 ${fmt(result.totalCost)}`} bottom={`분할로 교부받은 주식수 ${fmt(input.deliveredShares)}`} />
      </AmountLine>
      {result.hasRemainder && (
        <p className="text-caption text-amber-700 dark:text-amber-300" data-testid={`${testIdPrefix}-remainder`}>
          {SPLIT_ACQ_REMAINDER_NOTICE}
        </p>
      )}
    </div>
  );
}

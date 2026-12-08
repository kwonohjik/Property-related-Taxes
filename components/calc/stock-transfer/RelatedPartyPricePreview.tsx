"use client";

/**
 * RelatedPartyPricePreview — 특수관계인 가격 조정 «읽기 전용» 미리보기 (입력 카드 · 결과 카드 공용)
 *
 * 엔진 leaf(`adjustRelatedPartyPrice`)가 돌려준 `breakdown`(시가 / 거래대가 / 차액 / 공제 / 증여재산가액 / 조정 후 가액)을
 * 그대로 표로 보여 준다 — 산식을 화면에서 다시 계산하지 않는다(단일 소스). 금액 칸은 고정폭·우측정렬(amount-column-align).
 * 미적용·모름이면 사유 한 줄 + «확인 필요»를 보여 준다.
 */

import type { RelatedPartyPriceAdjustment } from "@/lib/tax-engine/related-party-price-adjustment";
import { TONE, type Tone } from "@/components/calc/shared/tones";

/** 숫자 끝 «원» 표기 금지 — 음수는 «−»로 */
/** 미적용 한 줄 — 엔진 사유 문구가 이미 「— 조정 없음」으로 끝나므로 접두와 겹치지 않게 뗀다 */
export function rpNotAppliedLine(sideLabel: string, message: string | undefined): string {
  const reason = (message ?? "").replace(/\s*—\s*조정 없음$/, "").trim();
  return reason ? `${sideLabel} 조정 없음 — ${reason}` : `${sideLabel} 조정 없음 — 조정 요건에 해당하지 않음`;
}

export function fmtRpAmount(n: number): string {
  return n < 0 ? `−${Math.abs(n).toLocaleString("ko-KR")}` : n.toLocaleString("ko-KR");
}

export function RelatedPartyPricePreview({
  echo,
  tone,
  testId = "rp-preview",
}: {
  echo: RelatedPartyPriceAdjustment;
  tone: Tone;
  testId?: string;
}) {
  const chip = TONE[tone].chip;
  const label = echo.side === "sale" ? "양도가액" : "취득가액";

  if (!echo.applied) {
    return (
      <div className={`rounded-md px-3 py-2 text-xs space-y-1 ${chip}`} data-testid={testId}>
        <p>
          {rpNotAppliedLine(label, echo.message)}
        </p>
        {echo.breakdown.length > 0 && <BreakdownRows echo={echo} />}
      </div>
    );
  }

  return (
    <div className={`rounded-md px-3 py-2 text-xs space-y-1 ${chip}`} data-testid={testId}>
      <p className="font-semibold">
        조정 후 {label} {echo.adjustedPrice.toLocaleString("ko-KR")}
      </p>
      <BreakdownRows echo={echo} />
      {echo.needsConfirmation && echo.message && <p data-testid={`${testId}-confirm`}>{echo.message}</p>}
    </div>
  );
}

function BreakdownRows({ echo }: { echo: RelatedPartyPriceAdjustment }) {
  return (
    <dl className="font-mono tabular-nums space-y-0.5">
      {echo.breakdown.map((step, i) => (
        <div key={i} className="flex justify-between gap-3">
          <dt className="font-sans">
            {step.label}
            {step.note ? ` — ${step.note}` : ""}
          </dt>
          <dd className="text-right">{fmtRpAmount(step.amount)}</dd>
        </div>
      ))}
    </dl>
  );
}

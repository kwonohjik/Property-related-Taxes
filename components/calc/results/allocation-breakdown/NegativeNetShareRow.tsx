"use client";

/**
 * 상속인별 산출근거 카드 공용 줄 — 채무 등 분담이 받은 재산(사전증여 제외)을 넘어 상증령 §3①1호 다목을 0원으로 본 사람.
 * 해당 없거나 옛 결과(echo 없음)면 아무것도 그리지 않는다. echo: heirAllocationResult.negativeNetShareByHeir
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { DetailRow } from "../deduction-breakdown/shared";

export function NegativeNetShareRow({ result, heirId }: { result: InheritanceTaxResult; heirId: string }) {
  const shortfall = result.heirAllocationResult?.negativeNetShareByHeir?.[heirId] ?? 0;
  if (shortfall <= 0) return null;
  return (
    <DetailRow
      label={`채무 등 분담이 받은 재산(사전증여 제외)보다 ${formatKRW(shortfall)} 커서 받은 순재산을 0원으로 봄 (확인 필요)`}
      value=""
      indent
      muted
    />
  );
}

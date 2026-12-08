"use client";

/**
 * 상증법 §45의3~§45의5 증여의제이익 취득가액 가산 (소득세법 시행령 §163⑩1호) — ⑤ 입력 카드.
 *
 * 노출·전송·검증 술어는 `lib/calc/stock-deemed-profit-45-3-form.ts` 하나다. 미리보기도 엔진과 같은 원 미만 절사.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";
import { isDeemedProfit453CardVisible } from "@/lib/calc/stock-deemed-profit-45-3-form";
import { previewDeemedProfit453Addition } from "@/lib/calc/stock-deemed-profit-45-3-form";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

const fmt = (n: number): string => n.toLocaleString("ko-KR");

export function DeemedProfit453Card({ form, onChange }: Props) {
  if (!isDeemedProfit453CardVisible(form)) return null;
  const addition = previewDeemedProfit453Addition(form);
  return (
    <ToggleCard
      tone="amber"
      checked={form.deemedProfit453On}
      onCheckedChange={(v) => onChange({ deemedProfit453On: v })}
      title="§45의3 증여의제이익 가산 (소득세법 시행령 §163⑩1호)"
      description="이 회사 주식으로 일감몰아주기(상증법 §45의3) 등 증여의제이익에 증여세를 과세받았으면 켜세요 — 양도한 주식에 해당하는 부분을 취득가액에 더합니다"
      data-testid="dp453-toggle"
    >
      <div className="space-y-3">
        <CurrencyInput
          label="증여의제이익"
          required
          hint="증여세를 과세받은 증여의제이익 금액입니다 (§45의4 사업기회 제공·§45의5 특정법인 거래도 같은 방법으로 더합니다)"
          value={form.deemedProfit453}
          onChange={(v) => onChange({ deemedProfit453: v })}
          data-testid="dp453-profit"
        />
        <FieldCard label="증여의제이익 계산 당시 보유 주식수" required hint="수혜법인 사업연도 말 현재 보유한 주식수입니다 — 양도분 안분의 분모">
          <DecimalInput
            value={form.deemedProfit453HeldShares}
            onChange={(v) => onChange({ deemedProfit453HeldShares: v })}
            thousandSeparator
            data-testid="dp453-held-shares"
          />
        </FieldCard>
        {addition !== null && (
          <p className="text-xs font-mono tabular-nums text-amber-800 dark:text-amber-200" data-testid="dp453-preview">
            취득가액 가산액 {fmt(addition)} = 증여의제이익 {fmt(Number(form.deemedProfit453.replace(/,/g, "")))} ×{" "}
            <Frac
              top={`양도 주식수 ${fmt(Number(form.shareCount.replace(/,/g, "")))}`}
              bottom={`보유 주식수 ${fmt(Number(form.deemedProfit453HeldShares.replace(/,/g, "")))}`}
            />
          </p>
        )}
      </div>
    </ToggleCard>
  );
}

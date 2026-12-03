"use client";

/**
 * 취득가액에 더하거나 빼는 입력 카드 묶음 (Step2 800줄 정책) — 소득세법 시행령 §163⑩1호.
 * 각 카드는 자기 노출 범위를 스스로 판정한다.
 */
import { DeemedProfit453Card } from "@/components/calc/stock-transfer/DeemedProfit453Card";
import { TaxedGiftAddBackCard } from "@/components/calc/stock-transfer/TaxedGiftAddBackCard";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

export function AcquisitionAddBackCards({ form, onChange }: Props) {
  return (
    <>
      {/* 상증법 §45의3~§45의5 증여의제이익 중 양도분 (실가·매매·단건 입력일 때만 보인다) */}
      <DeemedProfit453Card form={form} onChange={onChange} />
      {/* 그 밖의 1호 열거 조문으로 과세받은 증여재산가액 (실가·매매/증여·단건) */}
      <TaxedGiftAddBackCard form={form} onChange={onChange} />
    </>
  );
}

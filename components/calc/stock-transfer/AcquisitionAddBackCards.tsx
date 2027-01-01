"use client";

/**
 * 취득가액에 더하거나 빼는 입력 카드 묶음 (Step2 800줄 정책) — 소득세법 시행령 §163⑩1호. 끝에 취득가액 전체를 대체하는 §118의17⑤ 카드를 둔다.
 * 각 카드는 자기 노출 범위를 스스로 판정한다.
 */
import { DeemedProfit453Card } from "@/components/calc/stock-transfer/DeemedProfit453Card";
import { TaxedGiftAddBackCard } from "@/components/calc/stock-transfer/TaxedGiftAddBackCard";
import { ExitTaxReentryCard } from "@/components/calc/stock-transfer/ExitTaxReentryCard";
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
      {/* 국외전출세를 납부한 주식 — 요건을 채우면 위 취득가액·가감 전체를 출국 당시 양도가액으로 대체한다 (§118의17⑤) */}
      <ExitTaxReentryCard form={form} onChange={onChange} />
    </>
  );
}

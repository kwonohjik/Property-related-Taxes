"use client";

/**
 * 증여세 별지 제6호서식 재해손실 공제신고서 — 상속 결과와 같은 서식 컴포넌트를 증여 건별로 그린다.
 * `GiftTaxResultView.tsx` 800줄 정책 분리. 뺀 §54 공제액이 없으면 아무것도 그리지 않는다.
 */
import { useMemo } from "react";
import { BesshiCasualtyLossSection } from "@/components/calc/inheritance/besshi-6-casualty";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { buildGiftBesshi6Sheets } from "@/lib/calc/besshi-6-casualty-data";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

interface Props {
  result: GiftTaxResult;
  estateItems: EstateItem[];
  simultaneousResults?: GiftTaxResult[];
  simultaneousItems?: EstateItem[][];
  simultaneousLabels?: string[];
  giftDate?: string;
  selectedPrintIds: ReadonlySet<string>;
}

export function GiftCasualtyBesshiSections({ giftDate, selectedPrintIds, ...input }: Props) {
  const { result, estateItems, simultaneousResults, simultaneousItems, simultaneousLabels } = input;
  const sheets = useMemo(
    () =>
      buildGiftBesshi6Sheets({
        result,
        estateItems,
        simultaneousResults,
        simultaneousItems,
        simultaneousLabels,
      }),
    [result, estateItems, simultaneousResults, simultaneousItems, simultaneousLabels],
  );
  if (sheets.length === 0) return null;
  return (
    <PrintSection id="besshi-6-casualty" selectedIds={selectedPrintIds} className="space-y-4">
      {sheets.map((sheet, i) => (
        <div key={sheet.key} className={i > 0 ? "print:break-before-page" : undefined}>
          <BesshiCasualtyLossSection
            data={sheet.data}
            baseDate={giftDate}
            idPrefix={`gift-b6c-${sheet.key}`}
            caseLabel={sheet.caseLabel}
          />
        </div>
      ))}
    </PrintSection>
  );
}

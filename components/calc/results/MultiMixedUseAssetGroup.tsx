"use client";

/**
 * 연간 합산 결과 — **겸용주택 1건 = 자산 1행**, 펼치면 주택·상가 카드
 * (계획서 `docs/00-pm/multi-open-five-blocked-types.plan.md` PR-3). 일반건물 묶음(`MultiGbAssetGroup`)과 같은 모양이다.
 *
 * route가 겸용주택을 주택 토지·건물, 상가 토지·건물(+ 배율 초과 토지) 카드로 펼쳐 합산한다(`multi-mixed-use-expansion.ts`).
 * 부담부증여면 단건 겸용 결과와 같은 채무 귀속·증여세 명세를 그린다 — 연간 합산의 건은 각자 다른 증여라 증여세도 건마다 계산한다.
 */
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { expandToggleClass, expandToggleLabel } from "./shared/ExpandToggleButton";
import { PropertyBreakdownAccordion, basicDeductionStepFormula, formatKRW } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { MixedUseBgAcqRows, MixedUseBgApportionSection, mixedBgSideTransferred } from "@/components/calc/results/mixed-use/MixedUseBurdenedGiftSection";
import { MixedUseBurdenedGiftDetailCard } from "@/components/calc/results/mixed-use/MixedUseBurdenedGiftDetailCard";
import type { AggregateTransferResult, PerPropertyBreakdown } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";

export function MultiMixedUseAssetGroup({
  result,
  formPropertyId,
  cards,
  property,
}: {
  result: AggregateTransferResult;
  formPropertyId: string;
  cards: PerPropertyBreakdown[];
  property?: PropertyItem;
}) {
  const [open, setOpen] = useState(false);
  const [apportionOpen, setApportionOpen] = useState(true);
  const bg = result.mixedUseBgDetailsByAsset?.[formPropertyId];
  const taxBaseShare = cards.reduce((s, c) => s + (c.isExempt ? 0 : c.taxBaseShare), 0);

  return (
    <Card data-testid={`multi-mixed-group-${formPropertyId}`}>
      <div className="flex items-center justify-between p-4 cursor-pointer" onClick={() => setOpen((o) => !o)}>
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-medium">{property?.propertyLabel ?? formPropertyId}</span>
          <span className="text-xs text-muted-foreground">겸용주택 · 주택·상가 나눠 계산</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm font-medium font-mono tabular-nums whitespace-nowrap">{formatKRW(taxBaseShare)}</span>
          <span className={expandToggleClass("slate")}>{expandToggleLabel(open)}</span>
        </div>
      </div>
      {/* 인쇄 펼침은 CSS-only(skill `print-only-css-toggle`) — 접힌 채 인쇄해도 본문이 빠지지 않는다. */}
      <CardContent className={cn("pt-0 border-t space-y-2", open ? "block" : "hidden print:block")}>
        {bg && (
          // 단건 겸용 결과와 같은 순서 — 본문 ①②③ 다음에 증여세 명세(명세가 「위 ①」을 가리킨다)
          <div className="pt-3 space-y-2">
            <MixedUseBgApportionSection bg={bg} open={apportionOpen} onToggle={() => setApportionOpen((o) => !o)} />
            {/* 양도 없는 쪽(채무 0)은 ①이 이미 「양도 없음」으로 적는다 */}
            {(["housing", "commercial"] as const).map((side) =>
              mixedBgSideTransferred(bg, side) ? (
                <div key={side} className="rounded-lg border p-4 space-y-2">
                  <p className="text-sm font-semibold">{side === "housing" ? "② 주택" : "③ 상가"} — 취득가액·필요경비</p>
                  <MixedUseBgAcqRows bg={bg} side={side} />
                </div>
              ) : null,
            )}
            <MixedUseBurdenedGiftDetailCard bg={bg} valuationMode={property?.form?.assets?.[0]?.bgValuationMode} />
          </div>
        )}
        <div className="pt-3 space-y-2">
          {cards.map((c) => (
            <PropertyBreakdownAccordion key={c.propertyId} breakdown={c} property={property} aggregated={result} hideRefTax basicDeductionFormula={basicDeductionStepFormula(result)} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

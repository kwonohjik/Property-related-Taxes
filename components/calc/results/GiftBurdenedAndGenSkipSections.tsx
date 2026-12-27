/**
 * 증여세 결과뷰의 부담부증여 양도세·세부담 비교·세대생략 할증 구간 — GiftTaxResultView에서 순수 이동(800줄 정책).
 * 렌더 가드·PrintSection id·문구는 이동 전과 같다(인쇄 가용 id `gift-available-print-ids`와 1:1).
 */
import type { ComponentProps } from "react";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { BurdenedTransferTaxResultCard } from "@/components/calc/results/BurdenedTransferTaxResultCard";
import { BurdenedStockTransferTaxResultCard } from "@/components/calc/results/BurdenedStockTransferTaxResultCard";
import { BurdenedGiftComparisonCard } from "@/components/calc/results/BurdenedGiftComparisonCard";
import { GenerationSkipSurchargeBreakdownCard } from "@/components/calc/results/GenerationSkipSurchargeBreakdownCard";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { GiftTaxResult, EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

type NoticeList = ComponentProps<typeof BurdenedTransferTaxResultCard>["notices"];

export function GiftBurdenedAndGenSkipSections({
  result,
  estateItems,
  giftDate,
  selectedPrintIds,
  transferTaxResults,
  transferTaxError,
  stockTransferTaxResults,
  simpleGiftResult,
  burdenedTransferNotices,
}: {
  result: GiftTaxResult;
  estateItems: EstateItem[];
  giftDate?: string;
  selectedPrintIds: Set<string>;
  transferTaxResults: TransferTaxResult[];
  transferTaxError?: string;
  stockTransferTaxResults: StockTransferResult[];
  simpleGiftResult?: GiftTaxResult;
  burdenedTransferNotices: NoticeList;
}) {
  return (
    <>
      {/* 부담부증여 양도소득세 (소득세법 §88 · 소령 §159) — 계산 실패 배너도 같은 섹션(RO2612 print-wiring-04) */}
      {(transferTaxError || transferTaxResults.length > 0) && (
        <PrintSection id="burdened-transfer-tax" selectedIds={selectedPrintIds}>
          {transferTaxError && (
            <div className="border border-amber-300 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/20 rounded-xl px-4 py-3 text-sm text-amber-800 dark:text-amber-200 whitespace-pre-line">
              ⚠ {transferTaxError}
            </div>
          )}
          {transferTaxResults.length > 0 && (
            <BurdenedTransferTaxResultCard
              transferTaxResults={transferTaxResults}
              transferDate={giftDate}
              notices={burdenedTransferNotices}
            />
          )}
        </PrintSection>
      )}

      {/* 주식 부담부증여 양도소득세 (소득세법 §88 · 소령 §159) */}
      {stockTransferTaxResults.length > 0 && (
        <PrintSection id="burdened-stock-transfer-tax" selectedIds={selectedPrintIds}>
          <BurdenedStockTransferTaxResultCard
            stockTransferTaxResults={stockTransferTaxResults}
          />
        </PrintSection>
      )}

      {/* 세부담 비교 — 단순증여 vs 부담부증여 (증여세 + 양도세). 양도세 성공 시에만 */}
      {simpleGiftResult != null &&
        (transferTaxResults.length > 0 || stockTransferTaxResults.length > 0) &&
        !transferTaxError && (
          <PrintSection id="burdened-gift-comparison" selectedIds={selectedPrintIds}>
            <BurdenedGiftComparisonCard
              simpleGiftResult={simpleGiftResult}
              giftResult={result}
              transferTaxResults={transferTaxResults}
              stockTransferTaxResults={stockTransferTaxResults}
              hasUncoveredDebtAsset={
                estateItems.filter((it) => (it.assumedDebtForGift ?? 0) > 0)
                  .length > transferTaxResults.length + stockTransferTaxResults.length
              }
            />
          </PrintSection>
        )}

      {/* §57① 단서 적용 — 세대생략 할증 배제 안내 (donorGroup=B이지만 단서로 할증 0인 경우)
          선택 출력: 할증 산출근거와 같은 gen-skip-surcharge 섹션으로 편입 (availablePrintIds 가드 동기화) */}
      {result.generationSkipProvisoApplied === true && (
        <PrintSection id="gen-skip-surcharge" selectedIds={selectedPrintIds}>
          <div className="border border-rose-200 rounded-xl bg-rose-50/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 dark:bg-rose-950/40">
            세대생략 할증과세 배제 (상증법 §57① 단서) — 증여자의 최근친 직계비속(부·모) 사망으로 인해
            세대생략 할증(30%·40%)이 적용되지 않습니다.
          </div>
        </PrintSection>
      )}

      {/* §57 세대생략 할증과세 산출근거 — 그룹 B 조부모→손자녀 시만 활성.
          ⑦은 detail 자신의 ⑬ − ⑫(= 일반 증여재산 ⑦)이다. 결과의 computedTax는
          합산배제분(§41의3·§41의5)까지 더한 값이라 ⑧·⑬ 산식이 성립하지 않았다(RO2612 view-gift-03).
          §45의5② 한도가 걸리면 ⑦은 한도 후 산출세액이다. 2026-12-26 전에 저장한 이력은 한도 전 ⑦로 할증을 계산해
          핵심 결과 카드(한도 후)와 다르다 → 그때만 어긋남을 알린다. */}
      {result.generationSkipSurchargeDetail && (
        <PrintSection id="gen-skip-surcharge" selectedIds={selectedPrintIds}>
        {result.aggregationExcludedDetail && (
          <p className="mb-1 px-1 text-xs text-muted-foreground">
            아래 할증 산출근거는 일반 증여재산분입니다. 합산배제증여재산분 할증은 「합산배제증여재산 — 개별 건별 과세」 카드에 있습니다.
          </p>
        )}
        {result.appliedLaws.includes(GIFT.SPECIFIC_CORP_LIMIT) && (
          <p className="mb-1 px-1 text-xs text-muted-foreground">
            {result.generationSkipSurchargeDetail.additionalSurcharge === result.generationSkipSurcharge
              ? `아래 산출세액은 ${GIFT.SPECIFIC_CORP_LIMIT} 한도 적용 후 금액입니다.`
              : `아래 할증 산출근거는 ${GIFT.SPECIFIC_CORP_LIMIT} 한도 적용 전 금액입니다(할증까지 합쳐 한도를 걸던 때 저장한 결과). 다시 계산하면 한도를 먼저 적용한 뒤 할증을 더합니다.`}
          </p>
        )}
        <GenerationSkipSurchargeBreakdownCard
          detail={result.generationSkipSurchargeDetail}
          computedTax={
            result.generationSkipSurchargeDetail.totalComputedTaxWithSurcharge -
            result.generationSkipSurchargeDetail.additionalSurcharge
          }
          priorAddedTaxBase={result.priorGiftCreditDetail?.priorAddedTaxBase}
          aggregatedTaxBase={result.priorGiftCreditDetail?.aggregatedTaxBase}
        />
        </PrintSection>
      )}
    </>
  );
}

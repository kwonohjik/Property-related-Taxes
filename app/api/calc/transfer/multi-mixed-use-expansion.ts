/**
 * ⑭ 연간 합산 — 겸용주택 1건을 주택 토지·건물, 상가 토지·건물(+ 배율 초과 토지) 카드로 펼친다
 * (계획서 `docs/00-pm/multi-open-five-blocked-types.plan.md` PR-3 · Q-1 a).
 *
 * 단건 route는 겸용을 전용 엔진(`calcMixedUseTransferTax`)으로 계산하고, 함께 양도는 그 결과를 카드로 펼쳐 합산한다. 연간 합산도 같은 카드 함수
 * (`buildMixedUseCompanionItems`)를 쓰되 **독립 신고 건**(`standalone`)이라 겸용 엔진에는 단건과 같은 입력이 들어간다.
 * 가산세는 카드에 싣지 않는다 — `multi-gb-expansion.ts`가 첫 카드에만 싣고 예정신고 세액을 카드 묶음으로 구한다(일반건물과 같은 규칙).
 */
import type { MultiInputSchemaInput } from "@/lib/api/transfer-tax-schema";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type { MixedUseBurdenedGiftBreakdown } from "@/lib/tax-engine/types/mixed-use-burdened-gift.types";
import type { AggregateTransferResult, TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import type { PriorReductionRecord } from "@/lib/tax-engine/aggregate-reduction-limits";
import { buildMixedUseCompanionItems, mixedUseContextOf } from "./mixed-use-companion-items";
import { withMixedCardSellingStd } from "./mixed-use-roster-facts";

/** 카드로 펼치며 모은 결과 — 카드에는 실리지 않는 고지와 부담부증여 4부분 명세. */
export interface MultiMixedUseEchoes {
  notices: string[];
  bgDetailsByAsset: Record<string, MixedUseBurdenedGiftBreakdown>;
  /** 자산 id → 그 겸용주택만 단건 계산기에 넣었을 때의 감면세액(올해 기본공제 기사용액 · 감면 이력 반영) */
  standaloneReductionByAsset: Record<string, (annualBasicDeductionUsed: number, priorReductionUsage: readonly PriorReductionRecord[]) => number>;
}

export function multiMixedUseCards(
  p: MultiInputSchemaInput["properties"][number],
  item: TransferTaxItemInput,
  rates: TaxRatesMap,
  echoes: MultiMixedUseEchoes,
): TransferTaxItemInput[] {
  if (!p.mixedUse) return [item]; // ⑫가 겸용인데 서브객체가 없는 본문을 거부한다
  const engineInput = item as unknown as TransferTaxInput;
  const sellingStd: Record<string, number> = {};
  const push = (ns: string[]) => void echoes.notices.push(...ns);
  const cards = buildMixedUseCompanionItems(
    p.mixedUse,
    { ...item, filingPenaltyDetails: undefined, delayedPaymentDetails: undefined },
    { transferDate: item.transferDate, mixedUseCtx: mixedUseContextOf(engineInput, p, rates), primaryEngineInput: engineInput },
    {
      ownershipRatio: p.ownershipRatio,
      isUnregistered: p.isUnregistered,
      totalPropertyTransferPrice: p.totalPropertyTransferPrice,
      assetId: p.propertyId,
      assetLabel: p.propertyLabel,
      allocatedSalePrice: p.transferPrice,
      onMixedBgDetail: (assetId, breakdown) => {
        echoes.bgDetailsByAsset[assetId] = breakdown;
      },
      onNblNotices: push,
      onMixedSkippedDeduction: (_assetId, notice) => push([notice]),
      onMixedSellingStd: (assetId, price) => {
        sellingStd[assetId] = price;
      },
      rentalResidence: { input: engineInput, onNotices: () => {} }, // 고지는 아래 `onWarnings`에 함께 온다
      standalone: {
        onWarnings: (ws) => push(ws.map((w) => `[${p.propertyLabel}] ${w}`)),
        onMixedAsset: (mixedAsset) => {
          echoes.standaloneReductionByAsset[p.propertyId] = (annualBasicDeductionUsed, priorReductionUsage) =>
            calcMixedUseTransferTax(p.transferPrice, item.transferDate, { ...mixedAsset, annualBasicDeductionUsed, priorReductionUsage: [...priorReductionUsage] }, rates).total.reductionAmount;
        },
      },
    },
  );
  return cards.map((c) => withMixedCardSellingStd(c, sellingStd));
}

/** 모은 고지·명세를 합산 결과에 싣는다 — 카드의 단건 엔진이 이미 낸 문장은 겹쳐 싣지 않는다. */
export function attachMultiMixedUseEchoes(result: AggregateTransferResult, echoes: MultiMixedUseEchoes): void {
  for (const n of echoes.notices) {
    const text = n.replace(/^\[.*?\] /, "");
    if (!result.warnings.some((w) => w.includes(n) || w === text)) result.warnings = [...result.warnings, n];
  }
  if (Object.keys(echoes.bgDetailsByAsset).length > 0) result.mixedUseBgDetailsByAsset = echoes.bgDetailsByAsset;
}

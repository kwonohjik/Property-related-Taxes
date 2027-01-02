/**
 * ⑭ 다건 합산 — 「건별 배분」 표의 「건별 단독감면」(표시 전용 `standaloneReduction`).
 *
 * 뜻은 **그 물건 하나만 단건 계산기에 넣었을 때의 감면세액**이다: 올해 기본공제 기사용액·감면 이력(신고 단위)을 반영하고,
 * 겹치는 감면(조특법 §127⑦)·이월과세(§97의2②3호)는 그 물건만으로 다시 고른다. 가산세·수정신고 입력은 뺀다.
 * 집계의 `reductionAmount`(기본공제 전 · 신고 전체 선택 · 카드별)와 다른 값이고, 세액 경로는 이 필드를 읽지 않는다.
 *
 * 계산 조립은 예정신고 단위와 같다 — 일반건물 토지·건물(지분) 카드는 물건 1건(`gbPreliminaryUnits`),
 * 채무 인수분 이월과세는 카드 1장짜리 집계(`carryoverDebtPreliminaryUnits`), 그 밖은 단건 엔진.
 * 겸용주택 감면세액은 카드별 절사 합이 아니라 겸용 엔진 값이다(`multi-mixed-use-expansion.ts`).
 */
import { gbPreliminaryUnits } from "./multi-gb-expansion";
import type { MultiMixedUseEchoes } from "./multi-mixed-use-expansion";
import { carryoverDebtPreliminaryUnits } from "./multi-carryover-debt-units";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import type { AggregateTransferResult, ExternalCarryoverUnit, TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { ratesForTransferDate, type RatesByTransferDate } from "@/lib/tax-engine/transfer-tax-item-rates";
import { cardSuffixOf, purchasedPartParentIdOf } from "@/lib/tax-engine/general-building-share-id";
import type { PriorReductionRecord } from "@/lib/tax-engine/aggregate-reduction-limits";
import type { TaxRatesMap } from "@/lib/db/tax-rates";

interface Args {
  /** 펼친 엔진 항목(감면 선택을 고정하기 전) */
  items: readonly TransferTaxItemInput[];
  cardUnits: readonly number[][];
  carryoverUnits: readonly ExternalCarryoverUnit[];
  mixedReductionByAsset: MultiMixedUseEchoes["standaloneReductionByAsset"];
  taxYear: number;
  annualBasicDeductionUsed: number;
  priorReductionUsage: readonly PriorReductionRecord[];
  rates: TaxRatesMap;
  ratesByTransferDate: RatesByTransferDate;
}

/** 결과 행·엔진 항목 id → 폼 항목(물건) id — 화면 `multiFormPropertyIdOf`와 같은 규칙. */
const formIdOf = (id: string) => cardSuffixOf(id) ?? purchasedPartParentIdOf(id);

/** 감면 표에 오르는 물건에만 `standaloneReduction`을 싣는다. 카드가 여러 장인 물건은 모든 카드에 같은 물건 합계다. */
export function withStandaloneReductions(result: AggregateTransferResult, args: Args): AggregateTransferResult {
  const { items, cardUnits, carryoverUnits, mixedReductionByAsset, taxYear, annualBasicDeductionUsed, priorReductionUsage, rates, ratesByTransferDate } = args;
  const shown = new Set(result.properties.filter((p) => p.reductionType).map((p) => formIdOf(p.propertyId)));
  const byForm = new Map(
    [...shown].map((formId) => {
      const indices = items.flatMap((p, i) => (formIdOf(p.propertyId) === formId ? [i] : []));
      // 가산세·정정 입력은 단독 감면과 무관하다.
      const cards = indices.map(
        (i) => ({ ...items[i], amendment: undefined, filingPenaltyDetails: undefined, delayedPaymentDetails: undefined }) as unknown as TransferTaxInput,
      );
      // 단건 route처럼 그 물건의 양도일 세율 하나로 계산한다.
      const itemRates = ratesForTransferDate(cards[0].transferDate, rates, ratesByTransferDate);
      const unit = [
        ...gbPreliminaryUnits(cardUnits, taxYear, itemRates, undefined, carryoverUnits),
        ...carryoverDebtPreliminaryUnits(items as unknown as TransferTaxInput[], taxYear, itemRates, undefined, new Set(cardUnits.flat())),
      ].find((u) => u.indices[0] === indices[0]);
      if (unit) {
        const r = unit.calculate(cards, annualBasicDeductionUsed, priorReductionUsage);
        const amount = mixedReductionByAsset[formId]?.(annualBasicDeductionUsed, priorReductionUsage) ?? r.reductionAmount;
        const types = amount > 0 ? r.reductionByType.filter((t) => t.amount > 0).map((t) => t.type) : [];
        return [formId, { amount, types }] as const;
      }
      const r = calculateTransferTax(
        { ...cards[0], annualBasicDeductionUsed, priorReductionUsage: [...priorReductionUsage], skipBasicDeduction: false },
        itemRates,
      );
      const types = r.reductionAmount > 0 && r.reductionTypeApplied ? [r.reductionTypeApplied] : [];
      return [formId, { amount: r.reductionAmount, types }] as const;
    }),
  );
  return {
    ...result,
    properties: result.properties.map((p) => {
      const standaloneReduction = byForm.get(formIdOf(p.propertyId));
      return standaloneReduction ? { ...p, standaloneReduction } : p;
    }),
  };
}

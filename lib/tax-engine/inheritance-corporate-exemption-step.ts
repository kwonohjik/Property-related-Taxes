/**
 * STEP 10: 영리법인 §3의2② 면제 (Phase B). inheritance-tax.ts에서 800줄 정책 분리 (2026-06-09).
 *
 * §3의2② + 집행기준 28-0-1 — "§13에 따라 가산된" 영리법인 증여재산만 면제 대상.
 * §13 cutoff 도과 행은 priorGiftAggregated에서 제외되므로 면제 발동도 차단해야 함.
 * isWithin13Cutoff 헬퍼로 aggregatePriorGiftsForInheritance와 단일 진실 유지.
 * perCorporateInputs(부표 5) 매핑 — doneeId로 corporate Heir shareholders 조회.
 */

import {
  calcCorporateExemption,
  buildPerCorporateDetail,
} from "./inheritance-corporate-exemption";
import { isWithin13Cutoff } from "./inheritance-gift-common";
import { INH } from "./legal-codes";
import type {
  PriorGift,
  Heir,
  CalculationStep,
  HeirAllocationResult,
  CorporateExemptionResult,
} from "./types/inheritance-gift.types";

export interface CorporateExemptionStepResult {
  corporateExemption: ReturnType<typeof calcCorporateExemption> | undefined;
  corporateGiftTaxBase: number;
  breakdown: CalculationStep[];
  appliedLaws: string[];
}

export function computeCorporateExemptionStep(
  preGifts: PriorGift[],
  deathDate: string,
  heirs: Heir[],
  computedTax: number,
  taxBase: number,
): CorporateExemptionStepResult {
  const breakdown: CalculationStep[] = [];
  const appliedLaws: string[] = [];

  const corporateGifts = (preGifts ?? []).filter(
    (g) => g.beneficiaryType === "corporate" && isWithin13Cutoff(g, deathDate),
  );
  const corporateGiftTaxBase = corporateGifts.reduce(
    (s, g) => s + (g.giftTaxBase ?? g.giftAmount),
    0,
  );
  const corporateGiftComputedTax = corporateGifts.reduce(
    (s, g) => s + (g.corporateGiftComputedTax ?? 0),
    0,
  );

  let corporateExemption:
    | ReturnType<typeof calcCorporateExemption>
    | undefined;
  if (corporateGifts.length > 0 && corporateGiftComputedTax > 0) {
    // PR 2 (2026-05-22) — 영리법인 별 분배 명세 (부표 5) 매핑.
    // doneeId 로 corporate Heir 의 shareholders 조회. doneeId 누락 시 빈 주주 배열.
    const perCorporateInputs = (() => {
      // doneeId 별 corporate 사전증여 합산
      const byCorporateId = new Map<
        string,
        { inheritedAmount: number; taxBase: number; computedTax: number }
      >();
      let unassignedAmount = 0;
      let unassignedBase = 0;
      let unassignedTax = 0;
      for (const g of corporateGifts) {
        const base = g.giftTaxBase ?? g.giftAmount;
        const tax = g.corporateGiftComputedTax ?? 0;
        if (g.doneeId) {
          const prev = byCorporateId.get(g.doneeId) ?? {
            inheritedAmount: 0,
            taxBase: 0,
            computedTax: 0,
          };
          byCorporateId.set(g.doneeId, {
            inheritedAmount: prev.inheritedAmount + g.giftAmount,
            taxBase: prev.taxBase + base,
            computedTax: prev.computedTax + tax,
          });
        } else {
          unassignedAmount += g.giftAmount;
          unassignedBase += base;
          unassignedTax += tax;
        }
      }
      const items: Parameters<typeof calcCorporateExemption>[1] = {
        perCorporateInputs: [],
      };
      for (const [corporateId, agg] of byCorporateId.entries()) {
        const corporateHeir = heirs.find(
          (h) => h.id === corporateId && h.relation === "corporate",
        );
        items.perCorporateInputs!.push({
          corporateId,
          inheritedAmount: agg.inheritedAmount,
          taxBase: agg.taxBase,
          computedTax: agg.computedTax,
          shareholders: corporateHeir?.shareholders ?? [],
        });
      }
      // doneeId 미설정 사전증여 — 부표 5 행 미생성 (Heir 매핑 없으면 표시 불가).
      // 합계는 corporateGiftTaxBase·corporateGiftComputedTax 에 이미 포함되어 기본 면제 발동.
      void unassignedAmount;
      void unassignedBase;
      void unassignedTax;
      return items.perCorporateInputs!.length > 0 ? items : {};
    })();

    corporateExemption = calcCorporateExemption(
      {
        corporateGiftComputedTax,
        corporateGiftTaxBase,
        totalComputedTax: computedTax, // 할증 미포함 — PDF 책 1866
        totalTaxBase: taxBase,
      },
      perCorporateInputs,
    );
    breakdown.push(...corporateExemption.breakdown);
    appliedLaws.push(INH.TAXPAYER);
  }

  return { corporateExemption, corporateGiftTaxBase, breakdown, appliedLaws };
}

// ────────────────────────────────────────────────────
// STEP 13.2: 영리법인 유증분 §3의2② 면제 합산 (계획서 inheritance-corporate-bequest-exemption.plan.md)
// ────────────────────────────────────────────────────

export interface CorporateBequestMergeResult {
  /** 사전증여분(현행) + 유증분 합산 결과. 유증분이 없으면 입력 그대로. */
  corporateExemption: CorporateExemptionResult | undefined;
  /** 유증분 면제세액 합 (0이면 변경 없음) */
  bequestExemptionTotal: number;
  breakdown: CalculationStep[];
  warnings: string[];
}

/**
 * 배부 엔진이 산정한 영리법인 유증분 면제(perHeir.corporateBequestExemption)를 사전증여분 면제와 법인별로 합산한다.
 *   부표 5는 영리법인별 1장(작성방법 1) — ④ = 사전증여 + 유증 재산가액, ⑤ = 사전증여 면제 + 유증 면제 (Q-3 분리 계산 후 합산).
 *   ⑪은 합산 ⑤·④로 다시 계산한다(buildPerCorporateDetail 단일 소스).
 */
export function mergeCorporateBequestExemption(
  prior: CorporateExemptionResult | undefined,
  allocation: HeirAllocationResult,
  heirs: Heir[],
): CorporateBequestMergeResult {
  const rows = heirs
    .filter((h) => h.relation === "corporate")
    .map((h) => ({ heir: h, row: allocation.perHeir[h.id] }))
    .filter((x) => (x.row?.corporateBequestExemption ?? 0) > 0);
  if (rows.length === 0) {
    return { corporateExemption: prior, bequestExemptionTotal: 0, breakdown: [], warnings: [] };
  }

  const perCorporate = [...(prior?.perCorporateBreakdown ?? [])];
  let bequestExemptionTotal = 0;
  const warnings: string[] = [];
  for (const { heir, row } of rows) {
    const bequestTax = row.corporateBequestExemption ?? 0;
    const bequestValue = row.directEstateAmount + row.presumedAmount;
    bequestExemptionTotal += bequestTax;
    const idx = perCorporate.findIndex((d) => d.corporateId === heir.id);
    const prev = idx >= 0 ? perCorporate[idx] : undefined;
    const detail = buildPerCorporateDetail(
      heir.id,
      (prev?.inheritedAmount ?? 0) + bequestValue,
      (prev?.exemptionAmount ?? 0) + bequestTax,
      heir.shareholders ?? [],
    );
    if (idx >= 0) perCorporate[idx] = detail;
    else perCorporate.push(detail);
    if (row.debtShare > 0) {
      warnings.push(
        `영리법인 ${heir.name ?? heir.id}이(가) 채무·공과금·장례비를 분담했습니다. 부담부 유증의 「유증 등 재산가액」(부표 5 ④)을 총액과 순액 중 무엇으로 볼지는 확인 필요 — 총액 ${bequestValue.toLocaleString()}원으로 계산했습니다.`,
      );
    }
  }

  const amount = (prior?.amount ?? 0) + bequestExemptionTotal;
  const paymentTotal = perCorporate.reduce(
    (s, d) => s + d.shareholderPayments.reduce((t, p) => t + p.paymentAmount, 0),
    0,
  );
  const breakdown: CalculationStep[] = [
    {
      label: "영리법인 유증분 면제세액 — 유증 재산 기준 상증령 §3① 비율 세액",
      amount: bequestExemptionTotal,
      lawRef: INH.TAXPAYER,
    },
    { label: "영리법인 면제세액 합계 (사전증여분 + 유증분)", amount, lawRef: INH.TAXPAYER },
  ];
  if (paymentTotal > 0) {
    warnings.push(
      `영리법인 주주인 상속인 등의 면제분 납부세액(지분상당액) 합계 ${paymentTotal.toLocaleString()}원은 결정세액과 별도로 납부하며 신고세액공제를 적용하지 않습니다 — 상증법 §69①의 공제 대상은 상속세산출세액이고, 별지 제9호서식(2026.3.20. 개정) ㊲은 세액공제 계(㉘)를 뺀 뒤 면제분 납부세액(㊱)을 더합니다.`,
    );
  }
  if ((allocation.corporateBequestOverflowCapped ?? 0) > 0) {
    warnings.push(
      `상속인의 과세가액 상당액이 음수(장례비·채무 부담이 받은 재산보다 큼)여서 영리법인 유증 몫을 ${allocation.corporateBequestOverflowCapped!.toLocaleString()}원 줄여 산출세액 안으로 맞췄습니다(영리법인 비율 상한 100%). 이 처리의 해석례는 확인 필요입니다.`,
    );
  }

  return {
    corporateExemption: {
      amount,
      limit: prior?.limit ?? 0,
      breakdown: [...(prior?.breakdown ?? []), ...breakdown],
      perCorporateBreakdown: perCorporate,
    },
    bequestExemptionTotal,
    breakdown,
    warnings,
  };
}

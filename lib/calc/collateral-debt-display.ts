/**
 * §14 담보채무 자동공제분의 **표시 전용** 행 — 부표 3 「가. 채무」와 협의분할표 (3)이 함께 쓴다.
 *
 * 자산 1건의 담보채무를 저당과 임대보증금으로 나눠 채무종류(부표 3 작성방법 2)를 적는다.
 * 금액 합·상속인별 합은 `result.collateralDebtDetail`과 같다. 세액 계산은 엔진의 `toCollateralDebtItems`를 쓴다
 * (category "personal" 고정 — §22 중복 차감 방지). 이 함수의 category를 계산에 넣지 말 것.
 *
 * 설계: docs/00-pm/inheritance-buppyo-2-3-display-fix.plan.md §2-A
 */

import { scaleAllocations } from "@/lib/tax-engine/inheritance-collateral-debt";
import type { DebtItem, DerivedCollateralDebt } from "@/lib/tax-engine/types/inheritance-gift.types";

export type CollateralDebtDisplayRow = DebtItem & { creditorName?: string };

export function collateralDebtDisplayRows(derived: DerivedCollateralDebt[]): CollateralDebtDisplayRow[] {
  return derived.flatMap((d): CollateralDebtDisplayRow[] => {
    const id = `collateral_${d.estateItemId}`;
    const mortgage = d.mortgageAmount;
    const lease = d.leaseAmount;
    // echo가 없는 옛 저장 결과 — 종전 표시 그대로
    if (mortgage === undefined || lease === undefined) {
      return [{ id, category: "personal", name: d.creditorName, amount: d.amount, heirAllocations: d.heirAllocations }];
    }
    const isFinancial = d.financialDebtAmount > 0;
    const suffix = d.assetName ? ` (${d.assetName})` : "";
    const mortgageShares = scaleAllocations(d.heirAllocations, mortgage);
    // 임대보증금은 저당을 뺀 나머지 — 따로 내림하면 상속인별 합이 엔진 배부액과 어긋난다
    const leaseShares = d.heirAllocations?.map((a, i) => ({
      heirId: a.heirId,
      amount: a.amount - (mortgageShares?.[i].amount ?? 0),
    }));
    const rows: CollateralDebtDisplayRow[] = [];
    if (mortgage > 0) {
      rows.push({
        id,
        category: isFinancial ? "financial" : "personal",
        name: `${isFinancial ? "금융채무" : "담보채무"}${suffix}`,
        creditorName: d.enteredCreditorName,
        amount: mortgage,
        heirAllocations: mortgageShares,
      });
    }
    if (lease > 0) {
      rows.push({
        id: `${id}_lease`,
        category: "personal",
        name: `임대보증금${suffix}`,
        // 입력한 채권자명은 저당이 있으면 저당의 것이다
        creditorName: mortgage > 0 ? undefined : d.enteredCreditorName,
        amount: lease,
        heirAllocations: leaseShares,
      });
    }
    return rows;
  });
}

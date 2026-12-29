/**
 * 상속인별 배부의 계산 단계(PDF 「계산 단계」 표) — inheritance-allocation.ts 13-4 ~ 13-12의 중간값을 적는다.
 * 라벨의 산식에는 실제로 뺀 항만 적는다. 과세표준 0원이면 분자·분모를 0으로 두므로 산식을 적지 않는다.
 */
import { INH } from "./legal-codes";
import type { CalculationStep } from "./types/inheritance-gift.types";

export function buildAllocationBreakdown(v: {
  taxBase: number;
  distributableTax: number;
  /** 배부대상에서 뺀 영리법인 사전증여 §28 공제 */
  corporateExemption: number;
  nonPayerNaturalGiftCredit: number;
  totalHeirDirectTaxBase: number;
  corporateGiftTaxBase: number;
  nonPayerNaturalGiftTaxBase: number;
  indirectNumerator: number;
  netEstateBase: number;
  shortfallTotal: number;
  computedTaxShareDenominator: number;
}): CalculationStep[] {
  const subtracted = [
    v.corporateExemption > 0 ? " − 영리법인 사전증여 증여세액공제" : "",
    v.nonPayerNaturalGiftCredit > 0 ? " − 상속인·수유자 외 자 증여세액공제" : "",
  ].join("");
  const fromTaxBase = (...terms: [amount: number, name: string][]) =>
    v.taxBase > 0
      ? ["과세표준", ...terms.filter(([amount]) => amount > 0).map(([, name]) => name)].join(" − ")
      : "과세표준 0원";
  const heirDirect: [number, string] = [v.totalHeirDirectTaxBase, "상속인·수유자 직접배부 과세표준 합계"];
  const corporate: [number, string] = [v.corporateGiftTaxBase, "수유자가 아닌 영리법인 사전증여 과세표준"];
  const nonPayer: [number, string] = [v.nonPayerNaturalGiftTaxBase, "상속인·수유자 외 자 사전증여 과세표준"];

  return [
    {
      label: subtracted
        ? `배부대상 산출세액 (산출세액${subtracted}, 할증 미포함)`
        : "배부대상 산출세액 (할증 미포함)",
      amount: v.distributableTax,
      lawRef: INH.TAXPAYER,
    },
    {
      label: `간접배부 분자 (${fromTaxBase(heirDirect, corporate, nonPayer)})`,
      amount: v.indirectNumerator,
      lawRef: INH.TAXPAYER,
    },
    {
      label: "간접배부 분모 (상속세 과세가액 − 사전증여재산가액 합계)",
      amount: v.netEstateBase,
      lawRef: INH.TAXPAYER,
    },
    ...(v.shortfallTotal > 0
      ? [{
          label: "간접배부 분모에 더한 금액 (분담이 받은 재산을 넘어 0원으로 본 사람의 넘는 금액)",
          amount: v.shortfallTotal, // 더하도록 정한 규정이 없어 lawRef를 두지 않는다
        }]
      : []),
    {
      label: `산출세액상당액 분모 (${fromTaxBase(corporate, nonPayer)})`,
      amount: v.computedTaxShareDenominator,
      lawRef: INH.TAXPAYER,
    },
  ];
}

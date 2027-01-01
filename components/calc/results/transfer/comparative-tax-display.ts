/**
 * §104⑤ 비교과세 표시 — 5단계 산출세액·요약 카드가 **같은 판정**을 쓰는 단일 소스.
 *
 * 채택된 쪽이 감면 전 금액으로 항상 큰 것은 아니다: 감면이 있으면 §104⑤ 괄호에 따라
 * 「감면세액을 뺀 세액이 더 큰 쪽」을 고르므로 작은 금액이 채택될 수 있다. 그래서
 * 「큰 금액을 결정」은 채택액이 실제로 최대일 때만 말한다(`reason`).
 */
import type { AggregateTransferResult } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { GroupTaxResult } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { applyRate } from "@/lib/tax-engine/tax-utils";

export interface ComparativeTaxView {
  /** 방법 A — 전체 과세표준에 누진세율 */
  methodA: number;
  /** 방법 B — 세율군별 분리 산출 합 */
  methodB: number;
  applied: "groups" | "general";
  /** 채택된 방법의 감면 전 금액 */
  chosenAmount: number;
  /** `larger` = 채택액이 두 금액 중 큰 쪽 · `after_reduction` = 감면세액을 뺀 세액이 더 커서 채택 · `lower_burden` = 그 세액이 같아 총 납부세액이 적은 쪽 */
  reason: "larger" | "after_reduction" | "lower_burden";
}

/** 비교과세가 적용되지 않은 합산(`none`)이거나 두 금액이 없으면 `null`. */
export function comparativeTaxView(
  r: Pick<AggregateTransferResult, "calculatedTaxByGeneral" | "calculatedTaxByGroups" | "comparedTaxApplied" | "comparedTaxByTotalBurden">,
): ComparativeTaxView | null {
  const applied = r.comparedTaxApplied;
  const methodA = r.calculatedTaxByGeneral;
  const methodB = r.calculatedTaxByGroups;
  // 옛 저장 결과·부분 객체엔 두 금액이 없을 수 있다 — NaN 문구를 만들지 않는다.
  if (applied !== "groups" && applied !== "general") return null;
  if (!Number.isFinite(methodA) || !Number.isFinite(methodB)) return null;
  const chosenAmount = applied === "groups" ? methodB : methodA;
  return {
    methodA,
    methodB,
    applied,
    chosenAmount,
    reason: chosenAmount >= Math.max(methodA, methodB) ? "larger" : r.comparedTaxByTotalBurden ? "lower_burden" : "after_reduction",
  };
}

const METHOD_LABEL = { general: "전체 누진세율", groups: "세율군별" } as const;

/** 결정 사유 한 문장 — 5단계 산출세액 행과 세율군 카드가 같이 쓴다. */
export function describeComparativeDecision(v: ComparativeTaxView): string {
  const chosen = `${METHOD_LABEL[v.applied]} ${v.chosenAmount.toLocaleString("ko-KR")}을(를) 산출세액으로 결정했습니다`;
  if (v.reason === "larger") return `두 금액 중 큰 금액인 ${chosen}`;
  return v.reason === "lower_burden"
    ? `감면세액을 뺀 세액이 같아 총 납부세액이 적은 ${chosen}(§104⑤ 확인 필요)`
    : `감면세액을 뺀 세액이 더 큰 ${chosen}(§104⑤ 괄호)`;
}

/** 5단계 산출세액 행의 산식 문구 — A·B 두 금액과 결정 사유. */
export function describeComparativeTax(v: ComparativeTaxView): string {
  return `전체 누진세율 적용(방법 A) ${v.methodA.toLocaleString("ko-KR")} ↔ 세율군별 분리 산출(방법 B) ${v.methodB.toLocaleString("ko-KR")} — ${describeComparativeDecision(v)}. 소득세법 §104⑤ 비교과세`;
}

/**
 * 세율군 카드의 세율 문구. 단일 세율이 **군 산출세액을 재현할 때만** 적는다.
 *
 * 대리 지표(「표시용 최고세율」) 대신 주장하는 항등식 자체를 검산한다 — 한 군에 과세표준 > 0인
 * 호가 둘 이상이고 세율이 다르면 `과세표준 × 최고세율`이 거짓이다. 과세표준 0원 군은 세액이 0이라
 * 어떤 세율이든 성립하므로 자기 세율을 그대로 보여준다.
 */
export function groupRateText(
  g: Pick<
    GroupTaxResult,
    "groupTaxBase" | "groupCalculatedTax" | "appliedRate" | "surchargeRate" | "progressiveDeduction"
  >,
): string {
  if (!groupRateReproduces(g)) return "(호별 합계)";
  // `appliedRate`는 이미 중과 포함 실효세율이다 — «+N%p»로 적으면 더하는 것으로 읽힌다(O-22).
  const surcharge = g.surchargeRate ? `, 중과 ${(g.surchargeRate * 100).toFixed(0)}%p 포함` : "";
  return `(${(g.appliedRate * 100).toFixed(1)}%${surcharge})`;
}

/** 군 메타 세율·누진공제가 군 산출세액을 재현하는가 — `groupRateText`와 일괄 「합산 과세 내역」 세율 행의 단일 소스(R-c01-02 형제). */
export function groupRateReproduces(
  g: Pick<GroupTaxResult, "groupTaxBase" | "groupCalculatedTax" | "appliedRate" | "progressiveDeduction">,
): boolean {
  return (
    g.groupTaxBase === 0 ||
    // 세액과 같은 `applyRate`로 검산한다 — double 곱 floor는 1원 낮게 떨어져 재현되는 군을 「(호별 합계)」로 오판한다(R-c05-02).
    applyRate(g.groupTaxBase, g.appliedRate) - g.progressiveDeduction === g.groupCalculatedTax
  );
}

/** 「과세표준 × 세율 − 누진공제」가 산출세액을 재현하는가 — 세액과 같은 `applyRate`로 검산한다(R-c05-02). 상세명세서 산식과 신고서 합계 세율의 단일 소스. */
export function closedFormReproduces(taxBase: number, rate: number, progressiveDeduction: number, calculatedTax: number): boolean {
  return Math.max(0, applyRate(taxBase, rate) - progressiveDeduction) === calculatedTax;
}

/**
 * 중과는 「과세표준 × 기본세율」과 「과세표준 × 가산율」을 따로 절사한다(`transfer-tax-rate-calc.ts`) — 합친 세율 한 번의 곱은 1원 클 수 있다.
 * 닫힌 산식이 산출세액을 재현하지 못하고 두 항이 재현하면 그 기본세율을 돌려준다(산식을 두 항으로 적는 신호).
 */
export function splitSurchargeBaseRate(
  taxBase: number,
  appliedRate: number,
  surchargeRate: number | undefined,
  progressiveDeduction: number,
  calculatedTax: number,
): number | undefined {
  if (!surchargeRate || closedFormReproduces(taxBase, appliedRate, progressiveDeduction, calculatedTax)) return undefined;
  const baseRate = appliedRate - surchargeRate;
  return applyRate(taxBase, baseRate) - progressiveDeduction + applyRate(taxBase, surchargeRate) === calculatedTax ? baseRate : undefined;
}

/**
 * 합산 신고서 합계 열 ⑨ 세율 — 세율군이 하나이고 그 세율이 산출세액을 재현할 때만 값이 있다.
 * 자산별 **단독** 세율(`PerPropertyBreakdown.appliedRate`)은 쓰지 않는다 — 단독 35%·35%인 두 자산의 합산 세율은 38%일 수 있다.
 */
export function aggregateSingleRate(
  a: { calculatedTax: number; groupTaxes?: ReadonlyArray<Pick<GroupTaxResult, "groupTaxBase" | "appliedRate" | "progressiveDeduction">> },
): number | undefined {
  const g = a.groupTaxes?.length === 1 ? a.groupTaxes[0] : undefined;
  if (!g || !(g.appliedRate > 0)) return undefined;
  return closedFormReproduces(g.groupTaxBase, g.appliedRate, g.progressiveDeduction, a.calculatedTax) ? g.appliedRate : undefined;
}

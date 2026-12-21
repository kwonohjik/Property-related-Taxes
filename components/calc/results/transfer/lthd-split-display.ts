/**
 * 장기보유특별공제 **보유분·거주분 분리**의 표시 단일 소스.
 *
 * ## 왜 필요한가
 *
 * 엔진은 표2(1세대1주택 고가주택)·§95⑤(용도변경)에서 정식 sub-step을 emit한다
 * (`transfer-tax-lthd-steps.ts` — 「보유 기간분 장특」·「거주 기간분 장특」).
 * 상세명세서는 그것을 우선 읽었지만 **신고서 양식은 한 번도 읽지 않고** UI에서 표2 4%/년으로
 * 다시 안분했다(`splitLtDeduction`). 그래서 같은 화면의 두 카드가 같은 항목을 다른 금액으로
 * 표시했다 — 실측 보유분 **448,000,000(신고서) vs 224,000,000(엔진·명세서)**.
 *
 * §95⑤ 용도변경은 보유분이 「비주택 기간 표1 + 주택 기간 표2」의 **혼합**이라 UI의 균일
 * 4%/년 재안분으로는 애초에 재현할 수 없다(결과탭 코드리뷰 #015 #067 #068 #085).
 *
 * ⇒ 엔진 sub-step이 있으면 **그것이 정본**이고, 없을 때만 UI 계산으로 떨어진다.
 */
import type { CalculationStep } from "@/lib/tax-engine/types/transfer.types";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { splitLtDeduction } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import {
  LTHD_HOLDING_STEP_LABEL,
  LTHD_RESIDENCE_STEP_LABEL,
} from "@/lib/tax-engine/transfer-tax-lthd-steps";

// 라벨 단일 소스는 엔진이다 — 여기서 리터럴을 복제하면 한쪽만 바뀔 때 조용히 표1로 떨어진다.
const HOLDING_LABEL = LTHD_HOLDING_STEP_LABEL;
const RESIDENCE_LABEL = LTHD_RESIDENCE_STEP_LABEL;

export interface LthdSplit {
  holdingAmount: number;
  residenceAmount: number;
  /** 엔진 sub-step에서 왔는가 — 표시 문구·법령 근거 분기에 쓴다. */
  fromEngine: boolean;
}

function findStep(steps: CalculationStep[] | undefined, label: string) {
  return steps?.find((s) => s.label === label);
}

/**
 * 표2 적용 여부 — **엔진 신호 우선**.
 *
 * 종전에는 세 곳이 각각 `residenceMs >= 24` 휴리스틱으로 재판정해, 표1로 계산된 자산에도
 * 「거주 기간분」을 만들어내고 「표2 적용」이라 적었다. 엔진이 거주분 sub-step을 냈는지가
 * 가장 직접적인 신호다.
 */
export function isTable2Applied(
  steps: CalculationStep[] | undefined,
  fallbackUseTable2: boolean,
): boolean {
  // 2020.12.31. 이전 양도분 표2 — 거주 기간분이 0이어도 표2로 계산된 결과다(엔진이 보유 sub-step에 표지를 단다).
  if (findStep(steps, HOLDING_LABEL)?.lthdTable2HoldingOnly === true) return true;
  const res = findStep(steps, RESIDENCE_LABEL);
  // 엔진의 거주분 sub-step은 표2(§95⑤ 포함) 경로에서만 나온다(`transfer-tax-lthd-steps.ts` — 모두 legalBasis를 단다) — 금액이 0이어도 표2다.
  //   표2 대상은 동일세대 상속 통산 거주로 정하고 공제율의 거주분은 상속 뒤 본인 거주(0)로 매기는 경우(재산세제과-720 ·
  //   사전-2025-법규재산-0506) 「거주분 > 0」으로만 보면 보유 4%로 계산한 결과를 「표1 적용」·⑯ 02로 적었다.
  //   집계 echo로 얹은 sub-step(`withLthdPartSteps` — legalBasis 없음)은 표1 자산에도 거주분 0을 싣으므로 종전대로 금액으로 본다.
  if (res) return res.amount > 0 || res.legalBasis !== undefined;
  return findStep(steps, HOLDING_LABEL) ? false : fallbackUseTable2;
}

/**
 * `isTable2Applied`의 **대체 판정**(엔진 sub-step이 없을 때) — 호출부 3곳이 같은 인자로 부른다.
 *
 * 엔진은 표2(1세대1주택 특례)로 공제했으면 반드시 「보유 기간분 장특」·「거주 기간분 장특」 sub-step을 낸다
 * (`transfer-tax-lthd-steps.ts` `isOneHouseSpecial`). 그러니 sub-step이 없는 결과는 표1이다 — 종전 `거주 ≥ 24개월`
 * 추정은 2주택(표1)에 오래 거주한 자산을 표2로 오판해 거주 기간분을 만들어냈다(계획서
 * `owner-split-phd-gate-and-lthd-table1-display.plan.md` D-2).
 *
 * 옛 결과는 이 성질을 믿을 수 없어 추정을 남긴다. 표지는 `lthdTable2OneHouseAxis`다 — 2026-10-11부터 일반 반환이
 * 늘 싣고, sub-step(2026-05-12~)보다 늦게 생겼으므로 표지가 있으면 sub-step 규약을 따르는 엔진의 결과다.
 */
export function table2Fallback(result: { lthdTable2OneHouseAxis?: boolean }, residenceMonths: number): boolean {
  return result.lthdTable2OneHouseAxis === undefined ? residenceMonths >= 24 : false;
}

/**
 * 보유분·거주분을 구한다.
 *
 * @param fallback 엔진 sub-step이 없을 때 쓰는 UI 계산 인자. 인자가 갈리면 단일 소스가
 *   아니게 되므로(memory `feedback_shared_predicate_argument_parity`) 호출부는 같은 값을 넘긴다.
 */
export function resolveLthdSplit(
  steps: CalculationStep[] | undefined,
  fallback: {
    total: number;
    holdingMs: number;
    residenceMs: number;
    useTable2: boolean;
    /** 양도일 — 2020.12.31. 이전 표2는 보유 기간분 전액(`splitLtDeduction`). */
    transferDate?: string | Date;
  },
): LthdSplit {
  const h = findStep(steps, HOLDING_LABEL);
  if (h) {
    const res = findStep(steps, RESIDENCE_LABEL);
    return { holdingAmount: h.amount, residenceAmount: res?.amount ?? 0, fromEngine: true };
  }
  const split = splitLtDeduction(
    fallback.total,
    fallback.holdingMs,
    fallback.residenceMs,
    fallback.useTable2,
    fallback.transferDate,
  );
  return { ...split, fromEngine: false };
}

/**
 * 건별 신고서가 읽는 `steps` — 엔진 sub-step(「보유 기간분 장특」·「거주 기간분 장특」)이 없는데 집계 echo
 * (`filingDisplay.lthdHoldingPart`·`lthdResidencePart`)만 있는 자산에는 그 echo를 sub-step으로 얹는다.
 *
 * 표2 특례가 아닌 자산이 배율 초과 부수토지(표1 보유분 단독)를 분리하면 sub-step이 없어 신고서가 거주 개월수 휴리스틱으로 총액을
 * 다시 나눴다(합산 신고서·명세서는 echo를 읽어 정확했다 — 같은 자산이 두 표에서 달랐다). 엔진이 낸 sub-step이 있으면 손대지 않는다.
 */
export function withLthdPartSteps(b: PerPropertyBreakdown): PerPropertyBreakdown["steps"] {
  const h = b.filingDisplay?.lthdHoldingPart;
  const r = b.filingDisplay?.lthdResidencePart;
  const has = (label: string) => b.steps.some((s) => s.label === label);
  if ((h === undefined && r === undefined) || has(LTHD_HOLDING_STEP_LABEL) || has(LTHD_RESIDENCE_STEP_LABEL)) return b.steps;
  return [
    ...b.steps,
    { label: LTHD_HOLDING_STEP_LABEL, formula: "", amount: h ?? b.longTermHoldingDeduction, sub: true },
    { label: LTHD_RESIDENCE_STEP_LABEL, formula: "", amount: r ?? 0, sub: true },
  ];
}

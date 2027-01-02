/**
 * 다건 감면의 **자산별 배분**(②)과 세액감면형 **농어촌특별세**(③) — `transfer-tax-aggregate-reduction-step.ts` 800줄 정책 분리.
 * 원 미만 잔액을 받는 자산의 순서(`absorberLast`)도 여기서 정한다.
 */
import { applyRate } from "./tax-utils";
import { TRANSFER } from "./legal-codes";
import { RURAL_SURTAX_RATE, resolveTaxCreditRuralSurtax } from "./transfer-tax-rural-surtax";
import { HYBRID_ARTICLE } from "./transfer-tax-rural-surtax";
import { isHybridRuralSurtaxExempt } from "./transfer-tax-rural-surtax";
import { ruralSurtaxUnknownStep } from "./transfer-tax-rural-surtax";
import { hybridDetailById } from "./income-deduction-hybrid-pick";
import { reducibleIncomeOfRecord, type AggregateAssetRecord } from "./transfer-tax-aggregate-reduction-per-clause";
import { sortIdOf } from "./transfer-tax-aggregate-helpers";
import type { CalculationStep } from "./transfer-tax";
import type { ReductionBreakdownEntry } from "./types/transfer-aggregate.types";

/**
 * 자산별 배분 가중치 — 호별 산정(F-9)이면 그 자산의 **호별 원시 감면**, 아니면 감면율 반영 소득.
 *
 * 호가 다른 자산을 소득 비율로 나누면 높은 세율 호의 감면이 낮은 호 자산으로 옮겨 간다
 * (F9-5: 16,485,000 / 12,570,000이 14,527,500씩으로 뭉개졌다). 자산별 표시와 농특세 판정이
 * 이 배분을 쓰므로 합계만 맞아서는 안 된다.
 */
export function allocationWeightOf(
  entry: ReductionBreakdownEntry,
  assetRecords: AggregateAssetRecord[],
): (idx: number) => { own: number; total: number } {
  const weights = entry.assetWeights;
  if (weights && weights.length === entry.assetIds.length) {
    const total = weights.reduce((t, w) => t + w, 0);
    return (idx) => {
      const k = entry.assetIds.indexOf(assetRecords[idx].item.propertyId);
      return { own: k >= 0 ? weights[k] : 0, total };
    };
  }
  return (idx) => ({
    own: reducibleIncomeOfRecord(assetRecords[idx]),
    total: entry.totalReducibleIncome,
  });
}

/**
 * ② 감면 배분 — 자산 인덱스 → 배분된 감면세액.
 * 표시(자산별 감면)와 농특세 판정이 이 값을 쓴다.
 */
export function allocateAggregateReductions(
  assetRecords: AggregateAssetRecord[],
  reductionBreakdown: ReductionBreakdownEntry[],
): Map<number, number> {
  // ── 감면 배분 선계산 — floor 잔액 말단 흡수 ────────────────────────────
  //
  // 2026-07-29 정정(#591 감사 R7 — 표시 자기일관성, 세액 불변): 같은 감면 유형의 자산들이
  // 각각 독립 floor되어 **Σ배분액이 cappedAggregateReduction과 최대 (n−1)원 어긋났다**.
  // 화면에는 "감면 합계"와 "자산별 감면"이 나란히 나오므로 1원 차이도 자기모순으로 보인다.
  //
  // 정책: 안분은 마지막 항목이 잔액을 흡수해 `Σ = 전체` 불변식을 지킨다
  // (memory `feedback_floor_residual_absorption`). 총 감면액(capped) 자체는 불변이다.
  //
  // 「마지막」은 화면 경로에서는 **자산 내용**이 정한다(`absorberLast`) — 잔액 1원이 농특세 비과세 자산(§77 직접 경작 토지)과
  // 과세 자산 사이를 넘나들면 농특세가 1원 갈린다. 옵션 없는 호출은 propertyId 순(`sortIdOf`)이다.
  // 어느 쪽도 목록 순서와 무관하다(계획서 `transfer-multi-order-invariance.plan.md`).
  const reductionAllocations = new Map<number, number>();
  const idOf = (idx: number) => sortIdOf(assetRecords[idx]);
  {
    /** 감면유형 → 그 유형에 속하는 자산 인덱스(아래에서 자산 순서 키 순으로 정렬한다) */
    const groupIdx = new Map<string, number[]>();
    assetRecords.forEach((r, idx) => {
      const type = r.result.reductionTypeApplied;
      // B′가 0인 자산(받은 차손이 감면소득을 다 덮음)은 배분 대상이 아니다 — 말단 잔액을 받으면 안 된다.
      const reducible = reducibleIncomeOfRecord(r);
      if (!type || reducible <= 0) return;
      const entry = reductionBreakdown.find((b) => b.type === type);
      if (!entry || entry.totalReducibleIncome <= 0) return;
      const list = groupIdx.get(type);
      if (list) list.push(idx);
      else groupIdx.set(type, [idx]);
    });

    for (const [type, inputOrder] of groupIdx) {
      const entry = reductionBreakdown.find((b) => b.type === type)!;
      const weightOf = allocationWeightOf(entry, assetRecords);
      const byId = (a: number, b: number) => (idOf(a) < idOf(b) ? -1 : idOf(a) > idOf(b) ? 1 : a - b);
      const idxList = [...inputOrder].sort(absorberLast(assetRecords, inputOrder, (i) => weightOf(i).own, byId));
      let allocated = 0;
      idxList.forEach((idx, i) => {
        const isLast = i === idxList.length - 1;
        if (isLast) {
          // 말단 흡수 — 나머지 전액. floor 누적 오차가 여기로 모인다.
          reductionAllocations.set(idx, entry.cappedAggregateReduction - allocated);
          return;
        }
        const w = weightOf(idx);
        const share = w.total > 0
          ? Math.floor(entry.cappedAggregateReduction * (w.own / w.total))
          : 0;
        reductionAllocations.set(idx, share);
        allocated += share;
      });
    }
  }
  return reductionAllocations;
}

/** 배분액이 농어촌특별세 과세 대상인 자산인가 — ③의 판정과 같다. */
function isRuralSurtaxBase(record: AggregateAssetRecord, allocated: number): boolean {
  const type = record.result.reductionTypeApplied;
  /**
   * 🔴 하이브리드(§98의3·§98의5·§98의6·§98의7·§99의2·§98의4) 5년 이내 세액감면은 `RURAL_SURTAX_TABLE`에 없다 —
   *    단건은 STEP 8.7(`mergeHybridTaxDetail`)이 따로 계산하기 때문이다. 집계가 이 표로만 판정하면 「미판정 → 0」이 되어
   *    §98의6·§98의7 등 과세 조문의 농특세가 통째로 빠졌다(2026-11-09 실측: §98의7 100% 단건 농특세 16,342,000 → 집계 0).
   *    단건과 같은 술어 — evaluator의 `ruralSurtaxExempt`(농특세령 §4⑦1호 §98의3·§98의5)만 비과세, 그 밖은 과세.
   */
  if (type !== undefined && HYBRID_ARTICLE[type] !== undefined) return !isHybridRuralSurtaxExempt(hybridDetailById(record.result, type));
  return ruralVerdictOf(record, allocated).verdict === "taxable";
}

const ruralVerdictOf = (record: AggregateAssetRecord, allocated: number) =>
  resolveTaxCreditRuralSurtax({
    reductionTypeApplied: record.result.reductionTypeApplied,
    reductionAmount: allocated,
    isSelfCultivatedExpropriatedLand: (record.item as { isSelfCultivatedExpropriatedLand?: boolean }).isSelfCultivatedExpropriatedLand,
  });

/**
 * 원 미만 잔액을 받는 자산이 **마지막**에 오는 비교자 — 화면 경로(`sortId`)만: 농특세가 늘지 않는 자산 → 배분 가중치가 큰 자산 →
 * 자산 내용 순(`sortId`). 한 물건의 카드(`orderGroup`)는 묶음으로 견주고 그 안은 propertyId 순이다(단건 계산기와 같다).
 */
function absorberLast(
  records: AggregateAssetRecord[],
  members: readonly number[],
  weightOf: (idx: number) => number,
  byId: (a: number, b: number) => number,
): (a: number, b: number) => number {
  if (records[members[0]]?.sortId === undefined) return byId;
  const groupOf = (i: number) => records[i].item.orderGroup ?? i;
  const groups = new Map<string | number, { taxable: boolean; weight: number }>();
  for (const i of members) {
    const g = groups.get(groupOf(i)) ?? { taxable: false, weight: 0 };
    groups.set(groupOf(i), { taxable: g.taxable || isRuralSurtaxBase(records[i], 1), weight: g.weight + weightOf(i) });
  }
  return (a, b) => {
    const x = groups.get(groupOf(a))!;
    const y = groups.get(groupOf(b))!;
    return Number(y.taxable) - Number(x.taxable) || x.weight - y.weight || byId(a, b);
  };
}

/** ③ 세액감면형 감면의 농어촌특별세 — 과세 판정은 자산별 배분액, 세액은 과세 대상 합계에 한 번. */
export function computeAggregateTaxCreditRuralSurtax(
  assetRecords: AggregateAssetRecord[],
  reductionAllocations: Map<number, number>,
  /** 부수효과 대상 — 농특세가 붙으면 근거 step을 남긴다(침묵 금지). */
  steps: CalculationStep[],
): { surtax: number; taxableReduction: number } {
  /**
   * 세액감면형 감면의 **농어촌특별세** — 단건 경로(STEP 8.8)와 **같은 판정표**를 쓴다.
   *
   * 위 `ruralSurtax`는 **소득금액 차감형**(§99의3 등) 전용이라 §77·§77의2·§77의3·§97 시리즈에는
   * 한 원도 붙지 않았다. 「농어촌특별세법」 §5①1호는 조특법 감면세액 × 20%를 정하고, 비과세는
   * 시행령 §4가 **열거**한 것뿐이다(§69는 비과세 · §77은 **직접 경작한 토지**만 비과세).
   *
   * 🔑 **과세 여부는 자산별 배분액으로 판정한다** — 「직접 경작」 여부는 자산마다 다르므로 유형 합계로는
   *    가를 수 없다. 그래서 `reductionAllocations`(§133 한도까지 반영된 자산별 몫)를 쓴다.
   * 🔑 **세액은 과세 대상 감면세액의 합계에 한 번** 곱한다 — 과세표준은 「감면을 받는 소득세의 감면세액」(§5①1호)이고
   *    신고서(「소득세법 시행규칙」 별지 제84호서식 「농어촌특별세 납부계산서」)도 감면세액 한 줄이다. 종전처럼 자산마다
   *    절사해 더하면 합계보다 최대 (자산 수 − 1)원 작고, 잔액이 붙는 자산에 따라 1원씩 갈렸다.
   */
  let taxableReduction = 0;
  for (const [idx, allocated] of reductionAllocations) {
    if (allocated <= 0) continue;
    const rec = assetRecords[idx];
    if (isRuralSurtaxBase(rec, allocated)) {
      taxableReduction += allocated;
      continue;
    }
    // 판정표에 없는 유형 — 단건(STEP 8.8)과 같은 단일 소스 step으로 「미판정」을 남긴다(세액 0 · 계산 불변). 자산마다 한 번씩 남는다.
    const type = rec.result.reductionTypeApplied;
    if (type !== undefined && HYBRID_ARTICLE[type] !== undefined) continue;
    const verdict = ruralVerdictOf(rec, allocated);
    if (verdict.verdict === "unknown") steps.push(ruralSurtaxUnknownStep(verdict));
  }
  const ruralSurtaxCredit = applyRate(taxableReduction, RURAL_SURTAX_RATE);
  if (ruralSurtaxCredit > 0) {
    steps.push({
      label: "농어촌특별세 (감면세액 × 20%)",
      formula: `과세 대상 감면세액 ${taxableReduction.toLocaleString("ko-KR")} × 20% = ${ruralSurtaxCredit.toLocaleString("ko-KR")} (농어촌특별세법 §5①1호 · 시행령 §4 비과세 열거 제외분)`,
      amount: ruralSurtaxCredit,
      legalBasis: TRANSFER.RURAL_SURTAX_REDUCTION,
    });
  }
  return { surtax: ruralSurtaxCredit, taxableReduction };
}

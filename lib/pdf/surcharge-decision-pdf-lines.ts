/**
 * SR1225-130 — 결과 PDF 「계산 상세 주석」의 다주택 중과 판정 근거 줄(한 자산에 한 줄).
 *
 * 화면 판정 카드가 보인 결론(중과 · 한시 유예 · 배제 사유 · 위기 취득 세율 배제)을 인쇄물에도 남긴다.
 * 판정은 하지 않는다 — 결과에 이미 있는 `multiHouseSurchargeEvaluation` · `lthdExclusionReason` · `isExempt` · `surchargeRate`만 읽는다.
 * 싣는 자산은 엔진의 `surchargeJudgmentShown`(화면 판정 카드 · 유예 근거와 같은 술어 `showsSurchargeJudgment`)으로 거른다 — 원본 echo는 권리 양도에도 남는다(SR1225-37).
 * 전액 비과세이거나 판정이 없으면(중과 없음 · 배제 사유 없음) 줄을 싣지 않는다. 경고 목록은 PDF에 싣지 않는 기존 설계를 그대로 둔다.
 */
import { EXCLUSION_REASON_LABEL } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { SURCHARGE_TYPE_LABEL } from "@/components/calc/results/surcharge/surcharge-labels";
import { CRISIS_ACQ_SOURCES, SURCHARGE_TRANSITION, transitionItemCitation } from "@/lib/tax-engine/legal-codes/surcharge-transition";
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";

export interface SurchargeDecisionSource {
  surchargeJudgmentShown?: boolean;
  multiHouseSurchargeEvaluation?: MultiHouseSurchargeResult;
  lthdExclusionReason?: string;
  isExempt?: boolean;
  /** 엔진이 실제로 더한 가산율(단기세율이 이겼으면 없다) */
  surchargeRate?: number;
  /**
   * 저장된 옛 이력 전용 — 합산 자산 행의 `surchargeRate`가 단건 값이던 때 재계산 가산율(단기세율이 이겼으면 0)을 따로 실었다(검증 지적 B3-V7).
   * 지금 엔진은 싣지 않고 `surchargeRate`가 곧 재계산 값이다. 있으면 앞선다.
   */
  recomputedSurchargeRate?: number;
}

const HEAD = "다주택 중과 판정 — ";

/** 한시 유예 근거 — 화면 `SurchargeSuspendedNotice`와 같은 규칙(가목은 2026-02-27 이후 양도에만 목을 적는다) */
function suspensionCitation(e: MultiHouseSurchargeResult, transferYmd: string | undefined): string | undefined {
  const clause = e.surchargeSuspensionClause;
  const basis = e.surchargeSuspensionBasis ?? (clause ? "a" : undefined);
  if (basis === "a") return clause ? transitionItemCitation(clause, "가목", transferYmd) : SURCHARGE_TRANSITION.BASIS_A;
  if (basis === "na") return clause ? `${clause} 나목` : SURCHARGE_TRANSITION.BASIS;
  if (basis === "da") return clause ? `${clause} 다목` : SURCHARGE_TRANSITION.BASIS;
  return undefined;
}

/** @param transferYmd 양도일(YYYY-MM-DD) — 가목 표기를 가른다. 모르면 목을 붙인다(화면과 같다). */
export function surchargeDecisionPdfLines(src: SurchargeDecisionSource, transferYmd: string | undefined): string[] {
  const e = src.multiHouseSurchargeEvaluation;
  if (src.isExempt || !e || !src.surchargeJudgmentShown) return [];
  const lthd = src.lthdExclusionReason === "multi_house_surcharge" ? " · 장기보유특별공제 배제" : "";
  if (e.surchargeType === "none") {
    if (e.exclusionReasons.length === 0) return [];
    return [`${HEAD}배제: ${e.exclusionReasons.map((r) => `${EXCLUSION_REASON_LABEL[r.type] ?? r.type} — ${r.detail}`).join(" / ")}`];
  }
  const type = SURCHARGE_TYPE_LABEL[e.surchargeType];
  if (e.isSurchargeSuspended) {
    const cite = suspensionCitation(e, transferYmd);
    return [`${HEAD}${type} — 한시 유예${cite ? `(${cite})` : ""}`];
  }
  if (e.rateSurchargeStatutoryExcluded) {
    return [`${HEAD}세율 가산 없음(${CRISIS_ACQ_SOURCES.ADDENDUM} · ${CRISIS_ACQ_SOURCES.RULING})${lthd}`];
  }
  const added = src.recomputedSurchargeRate ?? src.surchargeRate;
  const rate = added ? `(기본세율+${Math.round(added * 100)}%p)` : "";
  return [`${HEAD}${type}${rate}${lthd}`];
}

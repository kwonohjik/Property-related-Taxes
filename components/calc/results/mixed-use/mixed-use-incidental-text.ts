/**
 * 겸용주택 주택분·상가분 취득가액에 들어 있는 상속·증여 취득세 등 부대비용(영 §89①3호) 각주 — 계산명세(산식)·신고서가 같은 문장을 쓴다.
 * 엔진 echo `inheritedAcquisitionDetail.incidentalCost`만 읽는다(재도출 금지). 계획서 inheritance-incidental-remaining-closed.plan.md C-2.
 */
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

export function mixedIncidentalNote(d: { incidentalCost?: number } | undefined, part: "housing" | "commercial"): string | undefined {
  const v = d?.incidentalCost ?? 0;
  if (!(v > 0)) return undefined;
  return `${part === "housing" ? "주택분" : "상가분"} 취득가액(토지·건물 합계)에 취득세 등 부대비용 ${v.toLocaleString("ko-KR")} 포함 (${TRANSFER.INHERITED_INCIDENTAL_COST})`;
}

/** 산식 끝에 각주를 붙인다 — 문자열 산식만(노드 산식은 상속·증여 경로에서 쓰이지 않는다). */
export function withMixedIncidentalNote<T>(formula: T, d: { incidentalCost?: number } | undefined, part: "housing" | "commercial"): T | string {
  const note = mixedIncidentalNote(d, part);
  return note && typeof formula === "string" ? `${formula} ※ ${note}` : formula;
}

/** 신고서 4열(주택 토지·건물 · 상가 토지·건물) — 토지 열에 「토지·건물 합계」 각주 한 번. */
export function mixedIncidentalFilingNotes(mu: MixedUseGainBreakdown | undefined): Partial<Record<"housingLand" | "commercialLand", string>> {
  const h = mixedIncidentalNote(mu?.housingPart.inheritedAcquisitionDetail, "housing");
  const c = mixedIncidentalNote(mu?.commercialPart.inheritedAcquisitionDetail, "commercial");
  return { ...(h ? { housingLand: h } : {}), ...(c ? { commercialLand: c } : {}) };
}

/** 행 라벨 꼬리 — 「평가액」 라벨 옆 값에 부대비용이 들어 있으면 「 + 취득세 등 부대비용 N」(PR-E 리뷰 M-2 · PR-D UF3-2와 같은 방식). */
export function incidentalLabel(d: { incidentalCost?: number } | undefined): string {
  const v = d?.incidentalCost ?? 0;
  return v > 0 ? ` + 취득세 등 부대비용 ${v.toLocaleString("ko-KR")}` : "";
}

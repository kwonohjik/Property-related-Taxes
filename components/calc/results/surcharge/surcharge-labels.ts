/**
 * 다주택 중과 판정 결과 화면 표기 — 표·상세·세율 카드가 같은 라벨을 쓴다(계획서 §5.5 · P7).
 * 판정은 하지 않는다 — 응답 값을 글로 옮길 뿐이다(T5).
 */
import type { SurchargeRightRow } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload";
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { RATE_SURCHARGE_EXCLUDED_SUFFIX } from "@/lib/tax-engine/multi-house-surcharge-narrative-steps";
import type { Tone } from "@/components/calc/shared/tones";
import { SURCHARGE_TRANSITION, transitionItemCitation } from "@/lib/tax-engine/legal-codes/surcharge-transition";

export const SURCHARGE_TYPE_LABEL: Record<MultiHouseSurchargeResult["surchargeType"], string> = {
  none: "중과 없음",
  multi_house_2: "2주택 중과",
  multi_house_3plus: "3주택 이상 중과",
};

export const RIGHT_COUNT_REASON_LABEL: Record<SurchargeRightRow["countReason"], string> = {
  counted: "산입",
  presale_before_start: "2021.1.1. 전 취득 분양권 — 불산입",
  co_inherited_minor_share: "공동상속 소수지분 — 불산입", // SR1225-06
  low_value_local: "가액기준 지역 3억 이하 — 불산입",
};

export const RIGHT_TYPE_LABEL: Record<SurchargeRightRow["type"], string> = {
  presale_right: "분양권",
  redevelopment_right: "조합원입주권",
};

/**
 * 한시 유예 근거 — 화면 `SurchargeSuspendedNotice`와 같은 규칙(가목은 2026-02-27 이후 양도에만 목을 적는다).
 * 합산·함께 양도의 결론 줄과 PDF 판정 줄이 같이 쓴다.
 * @param transferYmd 양도일(YYYY-MM-DD) — 모르면 목을 붙인다.
 */
export function suspensionCitation(
  e: Pick<MultiHouseSurchargeResult, "surchargeSuspensionClause" | "surchargeSuspensionBasis">,
  transferYmd: string | undefined,
): string | undefined {
  const clause = e.surchargeSuspensionClause;
  const basis = e.surchargeSuspensionBasis ?? (clause ? "a" : undefined);
  if (basis === "a") return clause ? transitionItemCitation(clause, "가목", transferYmd) : SURCHARGE_TRANSITION.BASIS_A;
  if (basis === "na") return clause ? `${clause} 나목` : SURCHARGE_TRANSITION.BASIS;
  if (basis === "da") return clause ? `${clause} 다목` : SURCHARGE_TRANSITION.BASIS;
  return undefined;
}

type ConclusionFields = Pick<MultiHouseSurchargeResult, "surchargeType" | "isSurchargeSuspended" | "rateSurchargeStatutoryExcluded">;

/**
 * 행 결론 한 줄 — 중과 유형 + 유예 · 위기 취득(MHS2612-MS-30). 판정을 다시 하지 않고 결과 필드만 읽는다.
 * 분기 순서: 중과 없음 → 한시 유예 → 위기 취득(세율 가산 없음) → 유형만.
 */
export function rowConclusionLabel(r: ConclusionFields): string {
  const base = SURCHARGE_TYPE_LABEL[r.surchargeType];
  if (r.surchargeType === "none") return base;
  if (r.isSurchargeSuspended) return `${base} — 한시 유예`;
  return r.rateSurchargeStatutoryExcluded === true ? `${base} ${RATE_SURCHARGE_EXCLUDED_SUFFIX}` : base;
}

/**
 * MHS2612-MS-30 (O-25) — 결론 카드 톤. 중과 없음·한시 유예 emerald, 위기 취득(세율 가산은 없지만 장기보유특별공제 배제는 남는다) amber, 그 밖 rose.
 */
export function surchargeCardTone(r: ConclusionFields): Tone {
  if (r.surchargeType === "none" || r.isSurchargeSuspended) return "emerald";
  return r.rateSurchargeStatutoryExcluded === true ? "amber" : "rose";
}

/** 금액 칸 — 「원」 없이 천 단위 구분. 미입력·0은 「—」 */
export function priceCell(v: string | number | undefined | null): string {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n.toLocaleString("ko-KR") : "—";
}

/**
 * 함께 살지 못한 사유(§23의2②)의 이름과 효과 표시 — 입력 화면·결과 카드 공용. 효과 판정은 엔진 `cohabitReasonEffect`.
 */
import { INH } from "@/lib/tax-engine/legal-codes";
import type { CohabitReasonBreakdown } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { CohabitReasonType } from "@/lib/tax-engine/types/inheritance-gift.types";

export const COHABIT_REASON_NAME: Record<CohabitReasonType, string> = {
  conscription: "징집",
  mobilization: "소집 (사회복무요원 등)",
  schooling: "취학 (고교·국내 대학·국내 대학원)",
  work: "근무상 형편",
  medical: "질병 치료·요양",
  reconstruction_lease: "재건축 기간 전세",
  overseas_grad: "국외 학교 취학 (국외 대학원 등)",
};

/** 입력 목록에서 이름 뒤에 붙이는 근거 */
export const COHABIT_REASON_BASIS: Record<CohabitReasonType, string> = {
  conscription: INH.COHABIT_REASON_CONSCRIPTION,
  mobilization: "확인 필요",
  schooling: `${INH.COHABIT_REASON_RULE} 1호`,
  work: `${INH.COHABIT_REASON_RULE} 2호`,
  medical: `${INH.COHABIT_REASON_RULE} 3호`,
  reconstruction_lease: "동거기간에 산입 · 재산세과-248",
  overseas_grad: "인정 안 됨 · 사전-2024-법규재산-0419",
};

export const COHABIT_EFFECT_LABEL: Record<CohabitReasonBreakdown["effect"], string> = {
  excluded: "제외(−)",
  included: "산입(+)",
  not_recognized: "동거 단절",
};

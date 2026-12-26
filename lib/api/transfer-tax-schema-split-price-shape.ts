/**
 * ⑫ 양도세 Zod — 단건 기본 필드 중 **토지·건물 가액 분리**(소득세법 시행령 §166⑥ — 파트별 취득 방식 · 양도가액 안분 · 감정가액 · 구분 기재) 묶음.
 * `transfer-tax-schema-base-shape.ts`가 760줄로 착지 목표(≤700)를 넘어 그 자리에서 spread하도록 옮겼다(분리만 — 키 · 순서 · 검사 그대로).
 * ⚠️ 여기서 키를 빠뜨리면 Zod가 조용히 strip한다(⑫).
 */
import { z } from "zod";

export const splitPriceBaseShape = {
  /** 분리 입력 방식 (@deprecated — landAcqMode/buildingAcqMode + saleSplitMode로 대체. 하위호환용 유지, 엔진 미소비) */
  landSplitMode: z.enum(["apportioned", "actual"]).optional(),
  /**
   * 토지 파트 취득 방식 — 4-way 독립(소득령 §166⑥). ⑫ 침묵 stripping 방지 — 명시 선언 필수.
   */
  landAcqMode: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  /** 건물 파트 취득 방식 — landAcqMode와 독립 */
  buildingAcqMode: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  /**
   * 별개 취득(토지·건물 취득시점 상이) — 취득가액 축 파트별 완결 게이트. ⑫ 침묵 stripping 방지.
   * 클라이언트가 `isSeparateAcquisition()`(lib/calc/transfer-tax-split-acq-mode.ts)으로 파생해 전송.
   */
  isSeparateAcquisition: z.boolean().optional(),
  /**
   * 공유지분율 (0<r≤1) — 필요경비 개산공제(§163⑥) base 축소 전용. ⑫ 침묵 stripping 방지.
   * 기준시가는 물건 전체 값을 유지하고 개산공제만 「지분 기준시가 × 3%」가 된다.
   */
  ownershipRatio: z.number().positive().max(1).optional(),
  /**
   * 건물분 취득시 기준시가(§99①1호 나목) — `building` + 별개 취득 전용. ⑫ 침묵 stripping 방지.
   */
  buildingStandardPriceAtAcquisition: z.number().int().positive().optional(),
  /** 취득 당시 계약서 토지·건물 구분금액(#17-6) — 같은 날 취득 주택의 배율 초과분 분리 전용. 둘 다 있어야 하고 합은 취득가액과 같다(엔진이 재검증). ⑫ 침묵 stripping 방지 */
  acqContractLandPrice: z.number().int().nonnegative().optional(),
  acqContractBuildingPrice: z.number().int().nonnegative().optional(),
  /** 영 §166⑧1호 단서 신고 — 양도일 2025.1.1. 이후에만 효력(엔진이 연혁으로 무시) */
  acqContractOtherLaw: z.boolean().optional(),
  /**
   * 양도가액 결정 방식 — 자산 내 토지·건물 분리 축(엔진 명시 입력, §9 M2).
   * "apportioned"(양도시 기준시가 비율 안분, 기본) | "actual"(구분양도 직접입력).
   */
  // "appraisal" = 감정평가액으로 안분 (2026-08-07 3-way 통합 — 엔진은 값의 유무로 판단한다)
  saleSplitMode: z.enum(["apportioned", "actual", "appraisal"]).optional(),
  /** 토지 파트 매매사례가액(추계, §176의2③1호) — landAcqMode==="salesCase" 시 직접입력 */
  landSalesCaseValue: z.number().int().nonnegative().optional(),
  /** 건물 파트 매매사례가액 — buildingAcqMode==="salesCase" 시 직접입력 */
  buildingSalesCaseValue: z.number().int().nonnegative().optional(),
  /** 토지 양도가액 (원) */
  landTransferPrice: z.number().int().positive().optional(),
  /** 건물 양도가액 (원) */
  buildingTransferPrice: z.number().int().positive().optional(),
  /** 공유지분 — 지분 몫으로 줄이기 전 계약서 구분 기재(100%). §100③ 판정 전용(`sale-split-contract-judgment.ts`). */
  contractLandTransferPrice: z.number().int().positive().optional(),
  contractBuildingTransferPrice: z.number().int().positive().optional(),
  /**
   * 양도시 감정평가가액 — 안분 basis 서열 1순위(부가령 §64①1호 단서 · 소령 §166⑥ 차용).
   * `positive()`가 아니라 `nonnegative()`다: 0은 「그 파트를 평가하지 않았다」는 뜻이고,
   * 그 상태를 엔진이 `incomplete`로 **배제 사유에 기록**해야 화면이 이유를 말할 수 있다.
   * 정상 경로에서는 ⑫ refine이 한쪽만 입력(`partialAppraisal`)을 먼저 400으로 막는다 — 이 기록은 직접 엔진 호출의 안전망이다.
   */
  landAppraisalAtTransfer: z.number().int().nonnegative().optional(),
  /** 양도시 감정평가가액 (건물분) */
  buildingAppraisalAtTransfer: z.number().int().nonnegative().optional(),
  /** 감정일자 — 유효 창 [(양도연도−1)-01-01, 양도연도-12-31] 판정에 필수 */
  appraisalDateAtTransfer: z.string().optional(),
  /** 취득 당시 감정평가가액(토지·건물) — 비-별개 취득의 취득가액 총액 안분 basis(소득세법 §100② → 소령 §166⑥ → 부가령 §64①1호 단서). 쌍 규칙은 ⑫ refine. */
  landAppraisalAtAcquisition: z.number().int().nonnegative().optional(),
  buildingAppraisalAtAcquisition: z.number().int().nonnegative().optional(),
  /**
   * 「소득세법 시행령」 제166조 제8항 예외 — 선택 시 §100③ 30% 의제가 발동하지 않는다.
   * 근거 텍스트(`saleSplitExemptionNote`)는 계산에 쓰이지 않아 **전송하지 않는다**(UI 전용).
   */
  saleSplitExemption: z.enum(["other_law", "demolished_land_only"]).optional(),
  /** 토지 취득가액 (원) */
  landAcquisitionPrice: z.number().int().nonnegative().optional(),
  /** 건물 취득가액 (원) */
  buildingAcquisitionPrice: z.number().int().nonnegative().optional(),
  /** D2 건물 상속·증여 취득세 등 부대비용(영 §89①3호) — 건물 파트 취득가액에 더한다 */
  buildingIncidentalCost: z.number().int().nonnegative().optional(),
  /** 토지 자본적지출·필요경비 (원) */
  landDirectExpenses: z.number().int().nonnegative().optional(),
  /** 건물 자본적지출·필요경비 (원) */
  buildingDirectExpenses: z.number().int().nonnegative().optional(),
  /** 토지 양도시 기준시가 — 환산취득가 분리 계산용 */
  landStandardPriceAtTransfer: z.number().int().positive().optional(),
  /** 건물 양도시 기준시가 — 환산취득가 분리 계산용 */
  buildingStandardPriceAtTransfer: z.number().int().positive().optional(),
  /** 취득시 토지 단위 기준시가 (원/㎡) — 안분 비율 산출용 */
  standardPricePerSqmAtAcquisition: z.number().positive().optional(),
  /** 취득 면적 (㎡) — 토지 기준시가 = standardPricePerSqmAtAcquisition × acquisitionArea */
  acquisitionArea: z.number().positive().optional(),
};

/**
 * ⑫ 양도세 Zod — 단건·다건 기본 필드 중 **토지·건물 분리취득 축** (800줄 분리).
 *
 * `transfer-tax-schema-base-shape.ts`의 `propertyBaseShape`가 종전 자리에서 그대로 편다 — 키와 순서는 같다.
 * 컴패니언은 `transfer-tax-schema-split.ts`의 `splitAcquisitionShape`를 쓴다. **키를 더하면 두 곳에 모두 둔다**(빠진 쪽은 Zod가 조용히 strip한다).
 */
import { z } from "zod";
import { splitCarryoverShape } from "./transfer-tax-schema-split-carryover";
import { landRebuildShape } from "./transfer-tax-schema-land-rebuild";
import { relatedPartyPriceShape } from "./transfer-tax-schema-related-party-price";
import { buyerPaidTaxShape } from "./transfer-tax-schema-buyer-paid-tax";
import { landSameHouseholdShape } from "./transfer-tax-schema-land-household";

export const baseSplitAcquisitionShape = {
  // ─── 토지/건물 취득일 분리 (소득령 §166⑥) ────────────────
  /** 토지 취득일 (건물 acquisitionDate와 다를 때) */
  landAcquisitionDate: z.string().date().optional(),
  /** 토지 파트 취득원인 — 「소득세법」 제104조 제2항 단서를 토지 파트에 적용(G-4) */
  landAcquisitionCause: z.enum(["purchase", "inheritance", "gift", "carryover_gift"]).optional(),
  /** 토지 파트 피상속인 취득일 (§104②1호) */
  landDecedentAcquisitionDate: z.string().date().optional(),
  /** 토지 파트 영 §164④ 가액(②, 총액·지분 스케일 후) — 1990.8.30. 전 상속·증여 토지(영 §163⑨ 단서 1호)에서 필수, 엔진이 평가액과 max */
  landSec164Value: z.number().int().positive().optional(),
  /** ②의 지분 반영 전 총액 — 1985.1.1. 전 상속·증여 토지 파트에서 필수(③ 환산취득가액 분자 · 계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §13) */
  landSec164ValueWhole: z.number().int().positive().optional(),
  /** 면적 입력 방식 「일부 양도」 — 단서 구간 차단 사실(D1-4). 그 밖은 무영향 */
  isPartialAreaTransfer: z.boolean().optional(),
  /** 건물 파트 영 §164⑦ 가액(②, 건물 몫 총액·지분 스케일 후) — 2005.4.30. 전 상속·증여 건물(영 §163⑨ 단서 2호, 단독·다가구주택)에서 필수, 엔진이 평가액과 max */
  buildingSec164Value: z.number().int().positive().optional(),
  /** 주택 구분 — 단독·다가구(house_individual)만 단서 2호 ②가 열린다(D2-4). 생략 = 단독이 아님 */
  buildingHouseKind: z.enum(["house_individual", "house_apart"]).optional(),
  /** 비주택 건물 2001.1.1.~2005.4.29. 상속·증여(D2) — 국세청 일괄 고시 오피스텔·상업용 건물인가. "no"만 단서 2호 구간 밖으로 계산한다 */
  buildingBundledStdPrice: z.enum(["yes", "no"]).optional(),
  /** D1-H — 토지를 받을 당시 지금의 주택이 그 위에 있었는가(토지 상속·증여 + 건물 매매). "yes"만 주택 부수토지 단서 2호 비교를 연다 */
  landHouseExisted: z.enum(["yes", "no", "unknown"]).optional(),
  /** D1-H — 토지 몫 영 §164⑦ 가액(②, 총액·지분 스케일 후) — 1990.8.30.~2005.4.29. 상속·증여 주택 부수토지(영 §163⑨ 단서 2호, 받을 당시 주택 있음·단독·다가구)에서 필수 */
  landHouseSec164Value: z.number().int().positive().optional(),
  /** 이 주택의 개별주택가격 최초공시일 — 단독·다가구에서 2005-04-30보다 뒤면 영 §163⑨ 단서 2호 구간의 끝(자산 단위·D2-4·D1-H 공용). 범위는 refine */
  houseFirstDisclosureDate: z.string().date().optional(),
  /** 토지 파트 증여자 취득일 (§104②2호) */
  landDonorAcquisitionDate: z.string().date().optional(),
  /**
   * 4289 — 건물만 증여받고 토지는 매수한 주택(D2 증여)에서 건물 증여자와 증여일부터 양도일까지 계속 같은 세대인가 + 건물 증여 전 같은 세대 거주 개월 수.
   * 게이트·상한·필수 짝은 refine이 `transfer-split-land-residence.ts` leaf로 막는다(엔진·⑧과 같은 규칙). 컴패니언은 키를 받아서 명시 거부한다(strip하면 조용히 버려진다).
   */
  landPartDonorSameHousehold: z.boolean().optional(),
  landPartPriorHouseholdResidenceMonths: z.number().int().nonnegative().optional(),
  /**
   * 역방향 — 토지를 건물보다 나중에 취득한 분리취득 주택(본인이 둘 다 소유)에서 구간 입력의 **토지 보유기간 중 거주 개월**(④가 [토지 취득일, 양도일]과의 겹침을 합해 싣는다).
   * 게이트(토지가 나중 취득)·정수·거주 합계 이하는 refine이 `transfer-land-holding-residence.ts` leaf로 막는다(엔진·⑧과 같은 규칙) — 컴패니언도 받는다(strip하면 직접 입력 상한이 대신 걸려 값이 갈린다).
   */
  landHoldingResidenceMonths: z.number().int().nonnegative().optional(),
  /** 토지(카드) 취득일 기준 조정대상지역 여부 — 나중 취득 부수토지의 거주요건(④가 그 자산 소재지로 판정 · 법정동코드가 있으면 엔진이 코드로 판정한다). */
  landWasRegulatedAtAcquisition: z.boolean().optional(),
  ...landSameHouseholdShape,
  /**
   * 주택 split 파트 이월과세(소득세법 §97의2①) — 증여 사건 1벌 + 파트 N벌. 단건·컴패니언·다건이 같은 shape를 spread한다
   * (단건은 `splitAcquisitionShape`를 spread하지 않고 이 복사본을 가진다 — 키를 여기에도 둬야 단건이 strip하지 않는다).
   * 설계: transfer-split-part-carryover.engine.design.md §1
   */
  ...splitCarryoverShape,
  /** ⑫ 특수관계인 등 고가양도·저가양수 가격 조정(소득세법 §96③·영 §163⑩) — 10키. 누락 시 침묵 strip. 다건은 거부 규칙 */
  ...relatedPartyPriceShape,
  ...buyerPaidTaxShape, // ⑫ 매수자 부담 양도소득세 합산 — 다건은 거부 규칙
  /** 부동산 전용 — 면적 「일부 양도」 사실(④가 §35 경로 취득 상대방일 때만 싣는다). 취득측 가격 조정 구조 차단(`acq_partial_area`) — 키가 없으면 ⑫가 strip해 ⑧만 막는다 */
  rpAcqPartialArea: z.literal(true).optional(),
  /** 구주택 멸실·신축 통산(해석 (5)) — 주택 split + 건물 신축 호스트 전용. 컴패니언은 `splitAcquisitionShape`가 받아서 명시 거부한다 */
  ...landRebuildShape,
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
  /** 사용자가 토지 취득일을 따로 넣었고 건물 취득일과 같은 날이다 — 헐고 다시 지은 주택의 나중 취득 토지 판정만 읽는다. */
  landSameDayDeclared: z.boolean().optional(),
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
} as const;

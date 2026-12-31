/**
 * ⑫ 토지·건물 **분리취득** 축의 Zod 필드 shape — 단건(주 자산)과 컴패니언 **공용**.
 *
 * ## 왜 shape을 따로 뽑았나 (N-6(A), 2026-08-23)
 *
 * 이 축은 ④에 이미 **자산 종류를 가리지 않는 공용 빌더**가 있다
 * (`lib/calc/transfer-tax-api-split.ts` `buildSplitPayload(asset, …)` — 인자가 `AssetForm`이다).
 * ⑤ UI도 자산 카드 공용이라 **컴패니언 카드에도 「토지·건물 취득일 다름」 토글이 렌더된다**
 * (`CompanionAcqPurchaseBlock.tsx` `isSplitable = assetKind === "housing" | "building"` —
 * 자산 인덱스를 보지 않는다).
 *
 * 그런데 ⑫ `companionAssetSchema`에 **필드가 하나도 없었다**. Zod는 모르는 키를 **조용히
 * 떼어내므로**(TypeScript가 못 잡는 층) 컴패니언에서 토글을 켜고 파트 값을 채워도
 * 세액이 1원도 움직이지 않았다 — 「④가 보내는데 ⑫가 버린다」의 전형이다.
 *
 * ⇒ 필드 목록을 **한 벌만** 두고 양쪽이 spread한다. 두 벌이면 단건에 필드가 늘 때 컴패니언만
 *   빠져 같은 결함이 재발한다(같은 실패가 `preHousingDisclosure`에서 이미 한 번 났다 — N-6 (B)).
 *
 * ⚠️ **선언 순서** — 이 shape은 leaf다(다른 스키마를 import하지 않는다). `transfer-tax-schema-sub.ts`
 *    안에 두면 `companionAssetSchema`(:287)가 그 아래 정의된 스키마를 참조하는 TDZ 위험이
 *    생긴다(N-7이 기록한 `preHousingDisclosureSchema` 사례). 그래서 별도 파일이다.
 */
import { z } from "zod";
import { splitCarryoverShape } from "./transfer-tax-schema-split-carryover";
import { landRebuildShape } from "./transfer-tax-schema-land-rebuild";
import { landSameHouseholdShape } from "./transfer-tax-schema-land-household";

export const splitAcquisitionShape = {
  // ─── 취득일 분리 (소득령 §166⑥) ────────────────────────────
  /** 토지 취득일 (건물 `acquisitionDate`와 다를 때) — `calcSplitGain` **진입 게이트**다. */
  landAcquisitionDate: z.string().date().optional(),
  /** 토지 파트 취득원인 — 「소득세법」 §104② 단서를 토지 파트에 적용 */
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
  /** 토지 파트 증여자 취득일 (§104②2호 — 이월과세 자산만. 분리 계산의 토지 이월과세는 미지원으로 차단 — D0 G-1) */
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
   * 주택 split 파트 이월과세(§97의2①) 와이어 — 컴패니언은 이 키를 **받아서** 명시 거부한다(leaf S0·S2′). 받지 않으면 Zod가 조용히 strip해
   * 이월과세 없이 단순 증여로 계산한다(anchor SPCO-0o). 설계: transfer-split-part-carryover.engine.design.md §1.3
   */
  ...splitCarryoverShape,
  /** 구주택 멸실·신축 통산 — 컴패니언은 키를 받아서 명시 거부한다(`refineLandRebuild`의 `host.supported: false`). 받지 않으면 Zod가 조용히 strip한다 */
  ...landRebuildShape,
  /** 토지·건물 소유자 분리 (§166⑥) */
  selfOwns: z.enum(["both", "building_only", "land_only"]).optional(),
  /** V-3′ 토지만 본인 주택 — 건물(주택) 소유자가 양도일 현재 본인과 같은 세대인가(예·아니오). 필수 여부는 `landOnlyHouseholdIssue` */
  buildingOwnerSameHousehold: z.boolean().optional(),
  /** SR1225-140 토지만 양도 주택 — 건물도 이번 계약으로 함께 양도되는가(예·아니오). 필수 여부는 `landOnlyBuildingSoldIssue` */
  landOnlyBuildingSoldTogether: z.boolean().optional(),
  /** 토지만 본인 × 같은 세대 — 중간에 세대를 합쳤는가(`true` 합가함 · `false` 처음부터). 필수 여부는 `landOnlyHouseholdMergeIssue` */
  buildingOwnerHouseholdMerged: z.boolean().optional(),
  /** 세대를 합친 날 — `buildingOwnerHouseholdMerged === true`일 때 필수 */
  buildingOwnerHouseholdMergeDate: z.string().date().optional(),

  // ─── 파트별 취득 방식 (4-way 독립) ────────────────────────────────
  landAcqMode: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  buildingAcqMode: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  /** 별개 취득 — 취득가액 축 **파트별 완결** 게이트. ④가 `isSeparateAcquisition()`으로 파생한다. */
  isSeparateAcquisition: z.boolean().optional(),
  /** 사용자가 토지 취득일을 따로 넣었고 건물 취득일과 같은 날이다 — 헐고 다시 지은 주택의 나중 취득 토지 판정만 읽는다. */
  landSameDayDeclared: z.boolean().optional(),

  // ─── 파트별 금액 ──────────────────────────────────────────────────
  landAcquisitionPrice: z.number().int().nonnegative().optional(),
  buildingAcquisitionPrice: z.number().int().nonnegative().optional(),
  /** D2 건물 상속·증여 취득세 등 부대비용(영 §89①3호) — 건물 파트 취득가액에 더한다 */
  buildingIncidentalCost: z.number().int().nonnegative().optional(),
  landDirectExpenses: z.number().int().nonnegative().optional(),
  buildingDirectExpenses: z.number().int().nonnegative().optional(),
  /** 토지 파트 매매사례가액(§176의2③1호) — `landAcqMode === "salesCase"` 시 */
  landSalesCaseValue: z.number().int().nonnegative().optional(),
  buildingSalesCaseValue: z.number().int().nonnegative().optional(),

  // ─── 양도가액 분리 ────────────────────────────────────────────────
  /** "apportioned"(기준시가 비율 안분) | "actual"(구분양도) | "appraisal"(감정가 안분) */
  saleSplitMode: z.enum(["apportioned", "actual", "appraisal"]).optional(),
  landTransferPrice: z.number().int().positive().optional(),
  buildingTransferPrice: z.number().int().positive().optional(),
  /** 공유지분 — 지분 몫으로 줄이기 전 계약서 구분 기재(100%). §100③ 판정 전용(`sale-split-contract-judgment.ts`). */
  contractLandTransferPrice: z.number().int().positive().optional(),
  contractBuildingTransferPrice: z.number().int().positive().optional(),
  /**
   * 양도시 감정평가가액 — 안분 basis 1순위(부가령 §64①1호 단서 · 소령 §166⑥ 차용).
   * `nonnegative()`인 이유: 0은 「그 파트를 평가하지 않았다」는 뜻이고 엔진이 그것을
   * 배제 사유로 **기록**해야 화면이 이유를 말할 수 있다.
   * 정상 경로에서는 ⑫ refine이 한쪽만 입력(`partialAppraisal`)을 먼저 400으로 막는다 — 이 기록은 직접 엔진 호출의 안전망이다.
   */
  landAppraisalAtTransfer: z.number().int().nonnegative().optional(),
  buildingAppraisalAtTransfer: z.number().int().nonnegative().optional(),
  appraisalDateAtTransfer: z.string().optional(),
  /** 취득 당시 감정평가가액(토지·건물) — 비-별개 취득의 취득가액 총액 안분 basis(소득세법 §100② → 소령 §166⑥ → 부가령 §64①1호 단서). 쌍 규칙은 ⑫ refine. */
  landAppraisalAtAcquisition: z.number().int().nonnegative().optional(),
  buildingAppraisalAtAcquisition: z.number().int().nonnegative().optional(),
  /** 「소득세법 시행령」 §166⑧ 예외 — 선택 시 §100③ 30% 의제가 발동하지 않는다. */
  saleSplitExemption: z.enum(["other_law", "demolished_land_only"]).optional(),

  // ─── 파트별 기준시가 (환산·안분 분모) ─────────────────────────────
  landStandardPriceAtTransfer: z.number().int().positive().optional(),
  buildingStandardPriceAtTransfer: z.number().int().positive().optional(),
  /** 건물분 취득시 기준시가(§99①1호 나목) — **별개 취득 전용** */
  buildingStandardPriceAtAcquisition: z.number().int().positive().optional(),
  /** 취득 당시 계약서 토지·건물 구분금액(#17-6) — 같은 날 취득 주택의 배율 초과분 분리 전용. 둘 다 있어야 하고 합은 취득가액과 같다(엔진이 재검증). ⑫ 침묵 stripping 방지 */
  acqContractLandPrice: z.number().int().nonnegative().optional(),
  acqContractBuildingPrice: z.number().int().nonnegative().optional(),
  /** 영 §166⑧1호 단서 신고 — 양도일 2025.1.1. 이후에만 효력(엔진이 연혁으로 무시) */
  acqContractOtherLaw: z.boolean().optional(),
} as const;

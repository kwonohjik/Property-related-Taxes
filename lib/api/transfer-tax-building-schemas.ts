/**
 * 상업용건물·일반건물 환산취득가 Zod 서브스키마.
 * transfer-tax-schema.ts 800줄 정책 준수를 위해 분리 (2026-05-12).
 *
 * - generalBuildingValuationSchema: 토지+건물 일괄 환산 (소령 §176조의2②, §163⑥)
 * - commercialBuildingValuationSchema: 상업용건물·오피스텔 환산 (소령 §164⑥, §176조의2②2호)
 *
 * 14개 동기화 지점 ⑫ — 침묵 stripping 방지.
 */

import { z } from "zod";
import { LOCAL_TAX_ZONE_INPUT_KEYS } from "@/lib/tax-engine/local-tax-zone-multiplier";
import { judgeAppurtenantLandExcess } from "@/lib/tax-engine/appurtenant-land-excess";
import { refineGbValuationRequired } from "./transfer-tax-schema-required-refines-gb";
import { preDeemedPurchaseSchema } from "./transfer-tax-schema-pre-deemed-purchase";
import { partNeedsOwnAcqStd } from "@/lib/calc/transfer-tax-split-acq-mode";
import { carryoverExclusionShape, carryoverExpropriationShape, carryoverGiftEventShape, carryoverHouseholdStartIssues } from "./transfer-tax-schema-split-carryover";
import {
  donorBuiltRejectedKey,
  donorBuiltShape,
  gbDonorBuiltPartShape,
  refineDonorBuiltInCarryover,
  refineGbBuildingDonorBuilt,
  rejectDonorBuiltHousingRefine,
  rejectDonorBuiltRefine,
} from "./transfer-tax-schema-donor-built";

// 이월과세 적용배제 선언 shape(`carryoverExclusionShape`)과 증여 사건 shape(`carryoverGiftEventShape`)는
// 주택 split 파트 이월과세(P1)와 공유하는 leaf(`transfer-tax-schema-split-carryover.ts`)가 정본이다.

/**
 * 결정 #38 — 이월과세 「증여자와 계속 같은 세대」가 「예」면 세대 보유 시작일(증여자 취득일 ≤ 시작일 < 증여 등기접수일)이 필수다.
 * 비우면 엔진이 미확인으로 읽어 「같다고 답했는데 효과가 없는」 상태가 된다. 일반 증여 refine(`transfer-tax-schema-refines.ts`)·
 * ⑧(`transfer-tax-validate-acquisition.ts`)과 같은 조건이다. 단건 인라인 shape(`transfer-tax-schema-base-shape.ts`)과
 * 아래 엔진 shape(컴패니언·GB 파트)이 함께 쓴다.
 */
export function refineCarryoverHouseholdStart(
  ct: Parameters<typeof carryoverHouseholdStartIssues>[0],
  ctx: z.RefinementCtx,
): void {
  carryoverHouseholdStartIssues(ct, (path, message) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message }));
}

/**
 * **엔진이 읽는 모양**의 이월과세 서브객체 — 파트마다 완결돼 있다.
 * 토지(`landCarryoverTaxation`)·건물(`buildingCarryoverTaxation`)이 같은 모양을 쓴다.
 *
 * 🔑 **컴패니언 자산(`companionAssetSchema`)도 이 shape을 쓴다**(A-1/A-2).
 *    단건 `transfer-tax-schema.ts`의 인라인 shape과 필드·타입이 **11개 전부 일치**함을
 *    기계 대조로 확인했다(V-5). ⚠️ 아래 `giftTaxAmount` 주석의 「이미 안분된 값」은
 *    **GB 파트 축 한정 서술**이다 — 컴패니언·단건에서는 사용자가 영 §163의2②로 직접
 *    산정해 넣은 **자산 전체분**이다(소비자별 의미 차이, 타입 차이는 없다).
 */
export const carryoverTaxationEngineShape = z.object({
  giftRegistryDate: z.string().date(),
  donorAcquisitionDate: z.string().date(),
  donorAcquisitionPrice: z.number().int().nonnegative().optional(),
  useEstimatedAcquisition: z.boolean(),
  /** 그 파트에 귀속되는 **증여세 상당액**(이미 안분된 값). */
  giftTaxAmount: z.number().int().nonnegative(),
  donorCapitalExpenditure: z.number().int().nonnegative().optional(),
  giftDateValuation: z.number().int().nonnegative(),
  /**
   * 당초 증여 때 이 자산에 담보된 채무로서 수증자가 인수한 금액 — 컴패니언·단건의 시나리오 A 조각 규칙 입력(단건 인라인 shape과 parity).
   * 이 shape를 재사용하는 일반건물 파트(`landCarryoverTaxation`·`buildingCarryoverTaxation`)·일반건물 지분은 받지 않는다 — 아래 `rejectDebtPiecesKeyRefine`.
   */
  giftAssumedDebt: z.number().int().nonnegative().optional(),
  /** §97의2① 관계요건 — 증여 **사건** 정보라 토지·건물 두 파트에 같은 값이 실린다. */
  donorRelation: z.enum(["spouse", "lineal", "other"]).optional(),
  donorDeceased: z.boolean().optional(),
  /** D45 배우자 예외 사실 — 단건 인라인 shape과 parity(컴패니언이 이 shape을 쓴다) */
  spouseGiftOneHouseAtGiftDate: z.boolean().optional(),
  /** 결정 #33·#34 — 증여일부터 양도일까지 증여자와 계속 같은 세대 (단건 인라인 shape과 parity) */
  donorSameHouseholdContinuous: z.boolean().optional(),
  donorHouseholdHoldingStartDate: z.string().date().optional(),
  /** 결정 #38-7 — 증여 전 동일세대 거주 개월(단건 인라인 shape과 parity) */
  donorPriorHouseholdResidenceMonths: z.number().int().nonnegative().optional(),
  /** 지분 분할 — 위 개월은 첫 카드의 거주 구간에서 센 일부이고 칸은 비어 있다(④ `sharePriorResidenceMonths`). 미답으로 고지한다(단건 인라인 shape과 parity) */
  donorPriorHouseholdResidencePartial: z.boolean().optional(),
  /** 결정 #38-6 — 증여 뒤 이혼했다가 같은 배우자와 재결합(단건 인라인 shape과 parity) */
  donorRejoinedAfterDivorce: z.boolean().optional(),
  /**
   * 환산 모드 분자 — **증여자 취득 당시** 그 파트의 기준시가 (설계 D9-8).
   *
   * 🔴 이 필드가 없던 동안 ④(`buildEngineShaped`)가 「이 경로에서도 실어야 취득가액 0을
   *    피한다」는 주석과 함께 싣던 값이 여기서 **조용히 strip**됐다 — 400이 아니라 200 +
   *    환산취득가액 **0**이었다(단건 GB 실측 204,930,000 vs 정상 161,460,000).
   *    ⑧(`transfer-tax-validate-gb-carryover.ts`)이 환산 모드에서 이 칸을 **필수로 요구**하는데
   *    ⑫가 버리고 있었다. 아래 `carryoverPartShape`(신규 경로)에는 처음부터 있었다.
   *
   * 분모(양도 당시)는 받지 않는다 — 일반건물이 이미 안다.
   */
  donorStandardPriceAtAcquisition: z.number().int().nonnegative().optional(),
  /** 증여자가 신축·증축한 건물(§114조의2) — 단건 인라인 shape과 parity. 컴패니언이 쓰고, GB 건물 파트(`buildingCarryoverTaxation`)도 받는다(PR-5a). GB 토지 파트(`landCarryoverTaxation`)는 아래에서 거부한다 */
  donorBuilt: donorBuiltShape.optional(),
  expropriation: carryoverExpropriationShape.optional(),
  exclusionDeclared: carryoverExclusionShape.optional(),
}).superRefine(refineCarryoverHouseholdStart).superRefine(refineDonorBuiltInCarryover);

/** 일반건물 엔진 모양 서브객체(`landCarryoverTaxation` 등)는 채무 키를 받지 않는다 — 받아 놓고 무시하면 침묵 strip이라 거부. 채무는 파트 shape(`landCarryoverPart`/`buildingCarryoverPart`)의 `giftAssumedDebt`로만 들어오고, 거기서는 시나리오 A 조각(PR-2)으로 계산한다. */
export function rejectDebtPiecesKeyRefine(ct: { giftAssumedDebt?: number }, ctx: z.RefinementCtx): void {
  if (ct.giftAssumedDebt !== undefined)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["giftAssumedDebt"], message: "일반건물 이월과세의 당초 증여 때 인수한 채무는 엔진 모양 서브객체로 받지 않습니다 — 파트 입력(landCarryoverPart/buildingCarryoverPart)의 giftAssumedDebt를 쓰세요" });
}

/**
 * **UI가 만드는 모양**의 파트별 이월과세 입력 (설계 D9-10).
 * `giftTaxAmount`가 없다 — route가 영 §163의2②로 산정한다.
 */
const carryoverPartShape = z.object({
  donorAcquisitionDate: z.string().date(),
  donorAcquisitionPrice: z.number().int().nonnegative().optional(),
  donorCapitalExpenditure: z.number().int().nonnegative().optional(),
  /** 증여 당시 평가액 — 비교과세 시나리오 B 취득가액. 영 §163의2②2호 분자는 여기서 `giftAssumedDebt`를 뺀 값이다. */
  giftDateAssetValue: z.number().int().nonnegative(),
  /**
   * 당초 증여 때 이 파트에 담보된 채무로서 인수한 금액(「상속세 및 증여세법」 제47조 제1항) — 분자만 줄이고 B 취득가액은 그대로다.
   * 평가액 이하(`refineGbCarryover…`). 미전송 = 0(옛 본문 호환). 계획서 `carryover-gift-tax-numerator-net.plan.md` §4.2.
   */
  giftAssumedDebt: z.number().int().nonnegative().optional(),
  useEstimatedAcquisition: z.boolean(),
  /**
   * 환산 모드 분자 — **증여자 취득 당시** 그 파트의 기준시가 (설계 D9-8).
   * 분모(양도 당시)는 받지 않는다 — 일반건물이 이미 안다.
   */
  donorStandardPriceAtAcquisition: z.number().int().nonnegative().optional(),
  /** 증여자 신축·증축 가산세는 이 경로(토지 파트)를 지원하지 않는다 — 받아 놓고 무시하지 않고 거부. 건물 파트는 아래 `buildingCarryoverPartShape` */
  donorBuilt: donorBuiltRejectedKey,
});

/** 건물 파트의 신규 파트 모양 — 증여자 신축·증축 가산세(§114조의2, PR-5a)를 받는다. 토지 파트와 달리 건물분 그 자체라 일체 주택 안분 입력이 없다. */
const buildingCarryoverPartShape = carryoverPartShape.extend({ donorBuilt: gbDonorBuiltPartShape.optional() });

/**
 * ⑨⑫ 일반건물(토지+건물 일괄) 환산취득가 계산 입력 스키마.
 *
 * totalTransferPrice / transferDate / acquisitionDate 3개 필드는 최상위 필드에서 받아
 * route handler가 서브객체에 주입한다 (Zod 스키마 단순 유지, 침묵 stripping 방지).
 *
 * propertyType === "general_building" 시 필수.
 */
const gbPreDeemedClauseASchema = z.object({
  reported: z.number().int().nonnegative(),
  sec164: z.number().int().nonnegative(),
});

/** §163⑨ 상속·증여 파트 취득가액의 근거 — 표시 전용 echo(`GbSec1639Basis`). */
const gbSec1639BasisSchema = z.object({
  cause: z.enum(["inheritance", "gift"]),
  adopted: z.enum(["reported", "sec164"]),
});

export const generalBuildingValuationSchema = z.object({
  /** 토지 부수면적 (㎡). 양도시 기준시가와 함께 안분 분모 계산. */
  landArea: z.number().positive(),
  /**
   * 계약서에 **구분 기재**된 토지·건물 양도가액 (원) — Phase 2.
   *
   * 「소득세법」 제100조 제2항은 「각각 구분하여 기장」이 원칙이고 안분은 예외다. 다만 같은 조
   * 제3항이 안분계산한 가액과 **100분의 30 이상** 차이나면 「불분명한 때로 본다」고 하므로,
   * 엔진이 판정을 거쳐 발동 시 안분값으로 되돌린다.
   *
   * 한쪽만 와도 된다 — 반대쪽은 `총액 − 입력값`으로 도출되고 **그 파트도 판정 대상**이다.
   */
  landTransferPrice: z.number().int().positive().optional(),
  buildingTransferPrice: z.number().int().positive().optional(),
  /** 「소득세법 시행령」 제166조 제8항 예외 — 선택 시 30% 의제가 발동하지 않는다 */
  saleSplitExemption: z.enum(["other_law", "demolished_land_only"]).optional(),
  /**
   * 양도시 **감정평가가액** — 안분 basis 서열 1순위(부가령 §64①1호 단서).
   * `positive()`가 아니라 `nonnegative()`다: 0은 「그 파트를 평가하지 않았다」는 뜻이고,
   * 그 상태를 엔진이 `incomplete`로 **배제 사유에 기록**해야 화면이 이유를 말할 수 있다.
   * 정상 경로에서는 ⑫ refine이 한쪽만 입력(`partialAppraisal`)을 먼저 400으로 막는다 — 이 기록은 직접 엔진 호출의 안전망이다.
   */
  landAppraisalAtTransfer: z.number().int().nonnegative().optional(),
  buildingAppraisalAtTransfer: z.number().int().nonnegative().optional(),
  /** 감정일자 — 유효 창 [(양도연도−1)-01-01, 양도연도-12-31] 판정에 필수 */
  appraisalDateAtTransfer: z.string().optional(),
  /** 건물 연면적 (㎡). 환산취득가 모드만 필수. */
  buildingArea: z.number().positive().optional(),
  /**
   * 건축물 바닥면적 (㎡, 건축물 외 시설은 수평투영면적) — 비사업용토지 판정 기준.
   * 「지방세법 시행령」 §101①2호(바닥면적 × §101② 적용배율).
   */
  buildingFootprintArea: z.number().positive(),
  /** 용도지역 (「지방세법 시행령」 §101② 적용배율 결정). validate에서 필수 보장. 키 집합은 배율표 단일 소스(Z3). */
  zoneType: z.enum(LOCAL_TAX_ZONE_INPUT_KEYS).optional(),
  /** 수도권 소재 여부 */
  isMetropolitan: z.boolean().optional(),
  /**
   * 「지방세법 시행령」 §101① **단서** 해당 여부 — true 시 배율과 무관하게 부속토지 전량 비사업용.
   *
   * 범위는 **허가·사용승인 미이행 전반**이다. 법제처 법령해석례 25-0823(2026.02.03)은 단서의
   * "허가 등"·"사용승인"이 「건축법」 §11·§22로 한정되지 않으며 **§19②1호 용도변경 허가
   * 미이행**·**§19⑤·§22 사용승인 미이행**도 포함된다고 회답했다.
   *
   * ⚠️ **§104③ 미등기양도자산(아래 `unregisteredLand`·`unregisteredBuilding`)과 무관하다.**
   */
  unapprovedBuilding: z.boolean().optional(),
  /**
   * 「소득세법」 §104의2② **지정지역** 선언 — 양도일 2009.3.16.~2015.12.31.의 배율초과 토지 카드(`land_nbl`)에만 쓰인다
   * (§104⑥ · 법률 제12169호 부칙 제20조 8호 중과 유예). 미입력 = 지정지역으로 보고 중과 유지 + 확인 필요.
   */
  isDesignatedArea: z.boolean().optional(),
  /**
   * 「소득세법」 §104③ **미등기양도자산** — 토지 축 / 건물 축.
   *
   * ⚠️ 바로 위 `isUnregistered`와 **전혀 다른 축**이다. 그쪽은 「지방세법 시행령」 §101① 단서의
   *    허가·사용승인 미이행(비사업용 판정)이고, 이름만 닮았다. 같은 키를 재사용하면 NBL 판정이
   *    조용히 오염된다.
   *
   * 일반건물은 토지·건물이 **별개 부동산이고 등기부도 별도**라 축을 둘로 나눈다. 건물만
   * 미등기(무허가 신축)이고 토지는 등기된 조합이 실무에서 흔하다. 증축분(건물2)은 건물 축을
   * 따른다(민법 §256 부합 — 표시변경등기이지 별도 소유권보존등기가 아니다).
   *
   * 엔진이 이 둘에서 개산공제율(§163⑥1호 단서)을 파생하므로 **율 필드는 보내지 않는다**.
   */
  unregisteredLand: z.boolean().optional(),
  unregisteredBuilding: z.boolean().optional(),
  /** 양도시 개별공시지가 (원/㎡). 환산 분모 + §166⑥ 안분 비율. 모드 무관 필수. */
  transferLandPricePerSqm: z.number().int().positive(),
  /** 양도시 건물기준시가 총액 (원). 환산 분모 + §166⑥ 안분 비율. 모드 무관 필수. */
  transferBuildingStdPrice: z.number().int().positive(),
  /** 취득시 개별공시지가 (원/㎡). 환산취득가 모드만 필수. */
  /**
   * ⚠️ `nonnegative` — **0을 허용한다**(2026-08-05 P7). 파트별 모드에서 그 파트가 실가면
   * 취득시 기준시가가 계산 어디에도 쓰이지 않아 사용자가 비워두고, API는 0을 싣는다.
   * `positive`로 두면 그 조합이 **400으로 떨어져 혼합 모드가 통째로 불능**이 된다.
   * 환산 파트의 미입력은 validate V-5와 API 변환이 앞에서 막는다.
   */
  acquisitionLandPricePerSqm: z.number().int().nonnegative().optional(),
  /** 취득시 건물기준시가 총액 (원). 환산취득가 모드만 필수. */
  /** 위와 같은 이유로 `nonnegative` — 실가 파트는 0이 실린다. */
  acquisitionBuildingStdPrice: z.number().int().nonnegative().optional(),
  // 개산공제율 필드는 폐지됐다(2026-08-11) — 율은 미등기 여부의 함수이므로 엔진이
  // `unregisteredLand`·`unregisteredBuilding`에서 파생한다. 율을 따로 실어 보내면
  // 두 소스가 갈라져 한쪽만 갱신되는 사고가 난다(2026-07-28 15곳 정정이 그 형태였다).
  /** 실거래가/감정가 모드 플래그. true 시 route helper가 실거래가 안분 경로 사용. */
  actualPriceMode: z.boolean().optional(),
  /**
   * 건물 취득일 — 소득세법 시행령 §162①4호 빠른 날
   * (사용승인서 교부일·사실상 사용일·임시사용승인일 중).
   * buildingAcquisitionCause === "newConstruction" 시 5년 이내 양도 여부 판단에 사용.
   * validate⑧에서 newConstruction 시 필수 강제.
   */
  buildingAcquisitionDate: z.string().date().optional(),
  /**
   * 토지 취득일 (M-1a, 2026-08-05). 자산-수준 `acquisitionDate`는 **건물** 취득일이므로
   * 토지 파트의 보유기간·세율 기산일은 이 값이 정본이다. 미주입 시 건물 취득일과 동일 가정
   * (= 분리 OFF). ⚠️ 여기 없으면 Zod가 **조용히 strip**해 토지 카드가 건물 날짜로 계산된다.
   */
  landAcquisitionDate: z.string().date().optional(),
  /** 의제취득일 전 매수 일괄취득 영 §176조의2④ — 실제 취득일·1965.01. 전 배율(실가 모드 · ⑧ `preDeemedPurchaseInputError`와 같은 규칙). 누락 = 침묵 strip */
  preDeemedPurchase: preDeemedPurchaseSchema.optional(),
  /**
   * 파트별 취득 방식 (2026-08-05 P3). 한 파트라도 `estimated`면 환산 경로로 라우팅되고,
   * 비-환산 파트는 그 파트의 실지거래가액을 쓰며 개산공제(§163⑥)가 배제된다.
   * ⚠️ 여기 없으면 Zod가 조용히 strip해 **혼합 모드가 통째로 무시**된다.
   */
  landAcqMode: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  buildingAcqMode: z.enum(["actual", "estimated", "appraisal", "salesCase"]).optional(),
  /** 파트별 실지거래가액(§97①1호) — 비-환산 파트 필수 */
  landAcquisitionPrice: z.number().int().nonnegative().optional(),
  buildingAcquisitionPrice: z.number().int().nonnegative().optional(),
  /**
   * 파트별 **매매사례가액**(영 §176의2③1호) — `salesCase` 파트의 취득가액 (2026-10-06 A1 F-1).
   * ⚠️ 여기 없으면 Zod가 **조용히 strip**해 매매사례 파트 값이 엔진에 도달하지 못한다(감정은 위 슬롯을 공유).
   * 지분 스케일 목록(`applyShareScale`)에도 함께 넣는다 — 빠지면 지분 100%로 새어 과소과세.
   */
  landSalesCaseValue: z.number().int().nonnegative().optional(),
  buildingSalesCaseValue: z.number().int().nonnegative().optional(),
  /** 파트별 자본적지출(§97①2호) — 직접 귀속분. 「소득세법」 §100② 후문상 안분 대상이 아니다. */
  landDirectExpenses: z.number().int().nonnegative().optional(),
  buildingDirectExpenses: z.number().int().nonnegative().optional(),
  /** 건물 파트 자본적지출 중 증축 전 지출액 — 증축분에 배분하지 않는다(`gb-extension-capex-timing.plan.md`). */
  buildingDirectExpensesBeforeExtension: z.number().int().nonnegative().optional(),
  /**
   * ⑫ 건물 취득원인 (required — .optional() 없음).
   * "newConstruction"일 때 라우트 헬퍼에서 isSelfBuilt=true 도출 → §114조의2 ① 가산세 판정.
   * 3중 차단: Zod(필수) + normalizeAsset M-2 + validate⑧.
   */
  buildingAcquisitionCause: z.enum([
    "purchase",
    "inheritance",
    "gift",
    "carryover_gift",
    "newConstruction",
  ]),
  /**
   * #4-a: 토지 취득원인 (optional — 미입력 시 default purchase).
   * "inheritance"·"gift"·"carryover_gift" 시 단건/aggregate 엔진의
   * 단기보유 기산점이 decedent/donorAcquisitionDate로 변경됨 (법 §104②1·2호).
   * 토지에는 newConstruction 미존재(자가신축은 건물 한정).
   */
  landAcquisitionCause: z
    .enum(["purchase", "inheritance", "gift", "carryover_gift"])
    .optional(),
  /** #4-a: 토지 상속 시 피상속인 취득일 (법 §104②1호). */
  decedentAcquisitionDate: z.string().date().optional(),
  /** 상속인이 아닌 수유자(유증·사인증여) — 상속 카드의 §104②1호 통산 미적용 */
  nonHeirBequest: z.boolean().optional(),
  /** #4-a: 토지 증여 시 증여자 취득일 (법 §104②2호 — 이월과세 자산). */
  donorAcquisitionDate: z.string().date().optional(),
  /**
   * 다른 피상속인 분리: 건물 전용 피상속인 취득일.
   * 미입력 시 `decedentAcquisitionDate` fallback (#6 호환).
   */
  buildingDecedentAcquisitionDate: z.string().date().optional(),
  /**
   * 다른 증여자 분리: 건물 전용 증여자 취득일.
   * 미입력 시 `donorAcquisitionDate` fallback (#7-a 호환).
   */
  buildingDonorAcquisitionDate: z.string().date().optional(),
  /**
   * ⑨⑫ 사례 33: 증축 정보 서브객체 (§114조의2 + §166⑥ 증축 안분).
   * gbHasExtension=true 시 필수. 미입력 시 기존 단일 건물 동작 보존 (사례 31·32 회귀 위험 0).
   * 침묵 stripping 방지를 위해 명시 선언 필수.
   */
  extensionInfo: z
    .object({
      /** 증축일 (=건물2 취득일, 영 §162①4호 빠른 날) */
      extensionDate: z.coerce.date(),
      /** 증축 연면적 (㎡) — 선택. 산식 미사용, 정보용. */
      extensionArea: z.number().nonnegative().optional(),
      /**
       * 증축분 취득가액 산정 방식.
       * "estimated": 환산취득가 — transferExtensionBuildingStdPrice + acquisitionExtensionBuildingStdPrice 필수.
       * "actual":    실거래가 — actualAcquisitionPrice 필수.
       * default "estimated" (사례 33 호환).
       */
      acquisitionMode: z.enum(["actual", "estimated"]).default("estimated"),
      /** 양도시 건물2 기준시가 총액 (원) — ㎡당 단가 아닌 총액. 환산 모드 필수. */
      transferExtensionBuildingStdPrice: z.number().int().positive().optional(),
      /** 취득시(증축시) 건물2 기준시가 총액 (원) — 환산 분자. 환산 모드 필수. */
      acquisitionExtensionBuildingStdPrice: z.number().int().positive().optional(),
      /** 건물2 취득원인: "purchase"(매수) | "newConstruction"(자가증축, default) */
      extensionAcquisitionCause: z.enum(["purchase", "newConstruction"]),
      /**
       * 증축 실거래가 (원). 실가 모드(acquisitionMode === "actual") 시 필수.
       * superRefine에서 조건부 강제.
       */
      actualAcquisitionPrice: z.number().int().positive().optional(),
      /**
       * 증축 필요경비 (원). 실가 모드 시 입력 가능. 0 허용(미입력 = 0으로 처리).
       */
      actualExpenses: z.number().int().nonnegative().optional(),
      /**
       * §114조의2① 85㎡ 초과 게이트 전용 증축부분 바닥면적 합계 (㎡).
       * extensionAcquisitionCause==="newConstruction" 시 전달. 미전달 시 0으로 처리 → 가산세 미발동.
       */
      extensionFloorArea85: z.number().nonnegative().optional(),
    })
    .superRefine((ext, ctx) => {
      if (ext.acquisitionMode === "estimated") {
        if (!ext.transferExtensionBuildingStdPrice) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["transferExtensionBuildingStdPrice"],
            message: "환산취득가 모드: 양도시 건물2 기준시가 총액(원)을 입력하세요.",
          });
        }
        if (!ext.acquisitionExtensionBuildingStdPrice) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["acquisitionExtensionBuildingStdPrice"],
            message: "환산취득가 모드: 취득시(증축시) 건물2 기준시가 총액(원)을 입력하세요.",
          });
        }
      } else if (ext.acquisitionMode === "actual") {
        /**
         * 🔴 **양도시 건물2 기준시가는 실가 모드에서도 필수다** (2026-08-12 D-1).
         *
         * 취득가액을 실지거래가액으로 정해도 **양도가액 안분**(「소득세법」 제100조 제2항 ·
         * 같은 법 시행령 제166조 제6항)의 3-way 분모는 세 기준시가로 구성된다. 없으면
         * 엔진 `extStdTotal`이 0이 되어 **건물2 양도가액이 0**이 된다.
         *
         * 🔑 ④ `buildExtensionInfo`·⑧ `validateGeneralBuildingAsset`과 **같은 축**이어야 한다.
         */
        if (!ext.transferExtensionBuildingStdPrice) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["transferExtensionBuildingStdPrice"],
            message:
              "실거래가 모드: 양도시 건물2 기준시가 총액(원)을 입력하세요 — §166⑥ 양도가액 안분 분모입니다.",
          });
        }
        if (!ext.actualAcquisitionPrice) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["actualAcquisitionPrice"],
            message: "실거래가 모드: 증축 실거래가(원)를 입력하세요.",
          });
        }
      }
    })
    .optional(),
  /**
   * #7-b: 토지 배우자등 이월과세 (§97조의2) — landAcquisitionCause === "carryover_gift" 시 필수.
   * 단건 엔진의 비교과세(이월 vs 통상 max) 로직이 토지 카드에 적용됨.
   *
   * 🔴 **없애지 말 것** — API 직접 호출 경로와 기존 테스트
   * (`general-building-case-7b-carryover.test.ts` 16건 · 지분 anchor GBF-27)가 이 모양을 쓴다.
   * 신규 `carryoverGiftEvent` + `*CarryoverPart`는 **추가**이지 대체가 아니다(설계 D9-10).
   */
  landCarryoverTaxation: carryoverTaxationEngineShape.superRefine(rejectDonorBuiltRefine).superRefine(rejectDebtPiecesKeyRefine).optional(),
  /**
   * ⑫ 건물 파트 이월과세 (§97의2) — `buildingAcquisitionCause === "carryover_gift"` 시.
   * 토지의 `landCarryoverTaxation`과 **같은 모양**이다(엔진이 카드별로 같은 규칙을 쓴다).
   */
  buildingCarryoverTaxation: carryoverTaxationEngineShape.superRefine(rejectDonorBuiltHousingRefine).superRefine(rejectDebtPiecesKeyRefine).optional(),
  /**
   * ⑫ **증여 사건** (파트로 나뉘지 않는 사실) — 영 §163의2②1호·3호.
   *
   * 이것이 있으면 route가 파트별 증여세 상당액을 **직접 산정**한다
   * (`apportionGiftTax`). 없으면 `*CarryoverTaxation.giftTaxAmount`를 그대로 쓴다(하위 호환).
   */
  carryoverGiftEvent: carryoverGiftEventShape.optional(),
  /**
   * ⑫ **파트별** 이월과세 입력 — `carryoverGiftEvent`와 짝을 이룬다(설계 D9-10).
   *
   * 🔑 `giftTaxAmount`가 **없다** — 사용자가 안분하지 않기 때문이다.
   *    route가 `apportionGiftTax(event, giftDateAssetValue)`로 산정해 엔진 모양으로 조립한다.
   */
  landCarryoverPart: carryoverPartShape.optional(),
  buildingCarryoverPart: buildingCarryoverPartShape.optional(),
  /**
   * ⑫ 사례 33 증축: 토지+건물1 일괄 취득가액 (원).
   * 환산취득가 모드에서 body.acquisitionPrice=0이므로 여기서 명시 전달.
   * route handler에서 extensionInfo.actualBundledAcquisitionPrice로 주입.
   * gbHasExtension=true(extensionInfo 포함) 시만 의미 있음.
   */
  bundledAcquisitionPrice: z.number().int().nonnegative().optional(),
  /**
   * ⑫ 사례 33 증축: 토지+건물1 일괄 필요경비 (원).
   */
  bundledExpenses: z.number().int().nonnegative().optional(),
  /**
   * `bundledExpenses`에 담긴 값의 **성질** — 안분 시점을 가른다(2026-08-07 W-1a).
   * `capital`=취득시 · `transfer`=**양도시** · `mixed`=취득시 유지(legacy 덩어리).
   */
  bundledExpenseNature: z.enum(["capital", "transfer", "mixed"]).optional(),
  // ── ⑫ §97②2호 단서 swap (자산총액) — 비-증축 전체환산(G2). 침묵 strip 방지 명시. ──
  /** 자본적지출 (원, 자산총액 — §97①2호). */
  capitalExpenditure: z.number().int().nonnegative().optional(),
  /** 자본적지출 중 증축 전 지출액 (원, 자산총액 · 토지분 포함) — 증축분에 배분하지 않는다. 침묵 strip 방지 명시. */
  capitalExpenditureBeforeExtension: z.number().int().nonnegative().optional(),
  /** 양도비 (원, 자산총액 — §97①3호). */
  transferExpense: z.number().int().nonnegative().optional(),
  /** 감가상각비 (원, §97③) — **건물분**에 귀속, 원건물 카드의 취득가액에서 공제. 침묵 strip 방지 명시. */
  depreciationAmount: z.number().int().nonnegative().optional(),
  // ── ⑫ §163⑨ 상속 취득가액 직접 산정 (Phase 1 = C1). 침묵 stripping 방지 명시 선언. ──
  /** 토지 상속 취득 게이트 (acquisitionCause==="inheritance" && 취득일>=1985-01-01). */
  acquisitionByInheritance: z.boolean().optional(),
  /** 건물 상속 취득 게이트. */
  buildingAcquisitionByInheritance: z.boolean().optional(),
  /** 상속개시일 토지 평가액 (원) — §163⑨ 취득당시 실지거래가액 의제. */
  inheritedLandValue: z.number().int().positive().optional(),
  /** 상속개시일 건물 평가액 (원). */
  inheritedBuildingValue: z.number().int().positive().optional(),
  /** 의제취득일(1985.1.1.) 전 상속·증여 파트의 ① 평가액·② 영 §164 가액 — 엔진이 ③과 비교한다(PR-4). 침묵 strip 방지. */
  landPreDeemedClauseA: gbPreDeemedClauseASchema.optional(),
  buildingPreDeemedClauseA: gbPreDeemedClauseASchema.optional(),
  /** 부담부증여 K-4 × §163⑨ 단서(의제취득일 이후) 파트 표시 — 엔진이 그 파트 A를 max(실지, 취득시 기준시가)로 한다(Q-43 a). 침묵 strip 방지. */
  landSec163_9Proviso: z.literal(true).optional(),
  buildingSec163_9Proviso: z.literal(true).optional(),
  /** §163⑨ 상속·증여 파트 취득가액의 근거(본문 평가액 / 단서 영 §164 가액) — 결과 산식 문구 전용 echo. 침묵 strip 방지. */
  landSec1639Basis: gbSec1639BasisSchema.optional(),
  buildingSec1639Basis: gbSec1639BasisSchema.optional(),
  /** 파트 취득가액(위 평가액·파트 슬롯)에 이미 들어간 상속·증여 취득세 등 부대비용(영 §89①3호) — 결과 카드 각주 echo(3차 C-1 · 세액 무관). 침묵 strip 방지. */
  // nonnegative — 지분 축소(`applyShareScale` floor)로 0이 될 수 있는 표시 전용 echo다(리뷰 L-3).
  landInheritanceIncidentalCost: z.number().int().nonnegative().optional(),
  buildingInheritanceIncidentalCost: z.number().int().nonnegative().optional(),
  /**
   * ⑫ 사례 35: 주택→상가 용도변경 토글.
   * true 시 conversionDate·wasMultiHouseAtConversion 의미 있음. superRefine에서 필수 강제.
   * 침묵 stripping 방지를 위해 명시 선언.
   */
  houseToCommercialConversion: z.boolean().optional(),
  /** ⑫ 사례 35: 용도변경일 (YYYY-MM-DD). houseToCommercialConversion=true 시 필수. */
  conversionDate: z.string().date().optional(),
  /**
   * ⑫ 사례 35: 변경 당시 다주택자 여부.
   * houseToCommercialConversion=true 시 boolean 필수 (.superRefine). 그 외 undefined 가능.
   * null은 UI 레이어에서만 사용 — API 도달 전 validate⑧에서 차단.
   */
  wasMultiHouseAtConversion: z.boolean().optional(),
  // ── 사례 35 후속-1: §99-164-10 환산주택가격 4필드 ──
  hasFirstDisclosure: z.boolean().optional(),
  firstDisclosurePrice: z.number().int().nonnegative().optional(),
  firstDisclosureLandStdPrice: z.number().int().nonnegative().optional(),
  firstDisclosureBuildingStdPrice: z.number().int().nonnegative().optional(),
}).superRefine((val, ctx) => {
  // 용도지역 — 무허가 건물(§101① 단서)이 아니면 부수토지 배율 판정에 필수(엔진 `appurtenant-land-excess.ts`가
  // 없으면 던져 500이 났다 · 부담부증여 GB는 ⑧도 막지 않아 화면에서 닿았다 — 2026-09-30).
  // 상업용 건물 부수토지(`commercialAppurtenantLandSchema`)와 같은 규칙.
  if (val.unapprovedBuilding !== true && !val.zoneType) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["zoneType"],
      message: "용도지역(zoneType)이 필요합니다 — 비사업용토지 판정 배율 결정 (무허가 건물은 제외)",
    });
  }
  // 증축 × 자본적지출 — 그중 증축 전 지출액은 필수이고(⑧ `gbCapexBeforeExtensionIssue`와 같은 규칙 · 비움을 「전부 증축 후」로
  // 읽지 않는다) 총액을 넘을 수 없다. ④는 칸이 화면에 있을 때만 총액을 싣는다(`gb-extension-capex-residuals.plan.md` L2).
  for (const [pre, total, label] of [
    ["capitalExpenditureBeforeExtension", "capitalExpenditure", "자본적지출"],
    ["buildingDirectExpensesBeforeExtension", "buildingDirectExpenses", "건물 자본적지출"],
  ] as const) {
    if (val.extensionInfo !== undefined && (val[total] ?? 0) > 0 && val[pre] === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [pre],
        message: `증축 자산의 ${label} 중 증축 전에 지출한 금액이 필요합니다(없으면 0).`,
      });
    }
    if ((val[pre] ?? 0) > (val[total] ?? 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [pre],
        message: `증축 전에 지출한 금액이 ${label}보다 큽니다.`,
      });
    }
  }
  if (val.houseToCommercialConversion === true) {
    if (!val.conversionDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["conversionDate"],
        message: "주택→상가 용도변경 시 용도변경일을 입력하세요.",
      });
    }
    if (typeof val.wasMultiHouseAtConversion !== "boolean") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["wasMultiHouseAtConversion"],
        message: "용도변경 당시 그 주택이 장기보유특별공제에서 제외되는 중과 주택이었는지 선택하세요.",
      });
    }
  }
  if (val.hasFirstDisclosure === true) {
    if (!val.firstDisclosurePrice) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["firstDisclosurePrice"], message: "최초공시주택가격을 입력하세요." });
    }
    if (!val.firstDisclosureLandStdPrice) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["firstDisclosureLandStdPrice"], message: "최초공시 당시 토지 기준시가를 입력하세요." });
    }
    if (!val.firstDisclosureBuildingStdPrice) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["firstDisclosureBuildingStdPrice"], message: "최초공시 당시 건물 기준시가를 입력하세요." });
    }
  }
  /**
   * 🔴 **환산 경로(`actualPriceMode` 아님)의 취득시 기준시가 — 환산 파트는 필수** (2026-09-29 E-14l).
   *
   * 두 필드는 위에서 `optional`이지만 엔진 타입(`GeneralBuildingInput`)은 필수 `number`다.
   * 비워 보내면 Zod를 통과해 엔진에 `undefined`가 도달했다:
   *   · 건물 — `general-building-converted-acquisition.ts`의 환산취득가 분자·개산공제 base가
   *     NaN → 건물 카드 전 필드 NaN. 응답은 200이었다(JSON 직렬화로 NaN이 null이 된다).
   *   · 토지 — `floorProduct`(`area-utils.ts`)가 비정상 인자를 0으로 돌려 환산취득가가 0.
   *
   * 요구 조건은 ④ `buildGeneralBuildingValuation`(`transfer-tax-api-gb.ts`)·⑧ V-5
   * (`transfer-tax-validate-gb.ts`)와 **같은 축**이다 — 파트 모드가 환산이거나 증축이 있으면
   * 그 파트의 값이 필요하고, 실가 파트는 요구하지 않는다(④는 그 파트에 0을 싣는다).
   * 모드 미지정의 기본값 `"estimated"`는 엔진(`general-building-part-acq.ts`)과 같다.
   */
  if (val.actualPriceMode !== true) {
    const hasExtension = val.extensionInfo !== undefined;
    // 비-actual 파트(환산·감정·매매사례)는 자기 취득시 기준시가가 개산공제·환산 base다(`partNeedsOwnAcqStd` — ④·⑧과 같은 leaf).
    // §99-164-10 환산(hasFirstDisclosure)이 실리면 분자가 토지·건물 두 항이라 실가 파트 값도 필요하다 — ④·⑧과 같은 축.
    const fdApplies = val.hasFirstDisclosure === true;
    const needLandStd = partNeedsOwnAcqStd(val.landAcqMode ?? "estimated") || hasExtension || fdApplies;
    const needBuildingStd = partNeedsOwnAcqStd(val.buildingAcqMode ?? "estimated") || hasExtension || fdApplies;
    if (needLandStd && !val.acquisitionLandPricePerSqm) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["acquisitionLandPricePerSqm"], message: "취득시 토지 공시지가를 입력하세요." });
    }
    if (needBuildingStd && !val.acquisitionBuildingStdPrice) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["acquisitionBuildingStdPrice"], message: "취득시 건물기준시가 총액을 입력하세요." });
    }
  }
  refineGbValuationRequired(val, ctx); // D1·D3·I2 (2026-09-30 2차 — `transfer-tax-schema-required-refines-gb.ts`)
  refineGbBuildingDonorBuilt(val, ctx); // 건물 파트 × 증여자 신축·증축 §114조의2 (PR-5a)
});

export type GeneralBuildingValuationSchemaInput = z.infer<typeof generalBuildingValuationSchema>;


/**
 * ⑫ 상업용건물·오피스텔 환산취득가 서브객체 Zod 스키마 (소령 §164⑥, §176조의2②2호).
 * 미정의 시 침묵 stripping 방지. era 무관 필수 필드는 addPropertyRefines(⑩)에서 검증.
 */
export const commercialBuildingValuationSchema = z.object({
  /** 호별고시 전 취득 여부 (true: ~2004.12, false: 2005.1~) */
  isPreDisclosure: z.boolean(),
  /** 전용면적 (㎡) */
  exclusiveArea: z.number().positive(),
  /** 공유면적 (㎡) — 연면적 = exclusiveArea + commonArea */
  commonArea: z.number().nonnegative(),
  /** 대지면적 (㎡) */
  landArea: z.number().positive(),
  /** 양도시 ㎡당 호별고시가 (원/㎡) */
  unitPriceAtTransfer: z.number().int().positive(),
  /**
   * 최초고시(2005) ㎡당 호별고시가 (원/㎡).
   * isPreDisclosure === true 일 때 의미 있음.
   */
  unitPriceAtFirstDisclosure: z.number().int().positive().optional(),
  /**
   * 취득시 ㎡당 호별고시가 (원/㎡).
   * isPreDisclosure === false (post_disclosure) 일 때 사용.
   */
  unitPriceAtAcquisition: z.number().int().positive().optional(),
  /** 양도시 개별공시지가 (원/㎡) — pre/post 공통 필수 (refine에서 강제) */
  landPriceAtTransfer: z.number().int().positive(),
  /** 취득시 개별공시지가 (원/㎡) — era 무관 필수 (refine에서 강제). base는 optional */
  landPriceAtAcquisition: z.number().int().positive().optional(),
  // ── pre_disclosure 전용 (era === true 시 필수 — refine 강제) ──
  buildingStdPriceAtAcquisition: z.number().int().positive().optional(),
  buildingStdPriceAtFirstDisclosure: z.number().int().positive().optional(),
  buildingStdPriceAtTransfer: z.number().int().positive().optional(),
  /** 최초고시시(2005) 개별공시지가 (원/㎡) — pre_disclosure 시 필수 */
  landPriceAtFirstDisclosure: z.number().int().positive().optional(),
  // ── §164⑥ 산식 괄호 단서(§164⑧ 준용) — 취득당시 합계액 == 최초고시당시 합계액일 때만 사용 ──
  /** B — 전기의 토지 및 건물의 기준시가 합계액 (원) */
  prevStdPriceSum: z.number().int().positive().optional(),
  /** D — 토지 및 건물 기준시가 조정월수 (미지정 시 엔진이 12 적용) */
  stdPriceAdjustMonths: z.number().int().positive().optional(),
  /**
   * 이 자산의 기준시가 최초 고시일 (YYYY-MM-DD) — 영 §164⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한」(리뷰 2026-11 G-12 (b)).
   * pre_disclosure의 §164⑧ 준용 보유월수 C(취득일~최초고시일)의 끝. optional인 이유: 옛 API 호출자·이 필드 신설 전 저장분은 날짜가 없고, 없음 = 종전 의미 2005-01-01.
   * 범위(2005-01-01 ≤ 날짜 ≤ 양도일)와 취득일 < 날짜는 ⑩ `refineCommercialFirstDisclosureDate`(⑧과 같은 leaf 판정).
   * ⚠️ 정의를 빠뜨리면 z.object 기본 strip으로 날짜가 조용히 사라져 C가 2005 기준으로 계산된다.
   */
  firstDisclosureDate: z.string().date().optional(),
});

/**
 * ⑫ 상업용건물·오피스텔 부수토지 기준면적 판정 입력 Zod 스키마.
 *
 * 「소득세법」 §104의3①4호나목 → 「지방세법」 §106①2호 → 「지방세법 시행령」 §101①2호·§101②.
 *
 * ⚠️ 환산 전용인 `commercialBuildingValuationSchema`와 **별개**다 — 부수토지 초과분 중과는
 * 취득방법(환산·실거래가·상속)과 무관하게 적용된다.
 *
 * ⚠️ 두 면적은 **집합건물 전체 값**이다. 해당 호의 대지권 지분면적(§164⑥ 3축 중 대지,
 * `commercialBuildingValuation.landArea`)과 혼동하지 말 것 — 구분소유 판정에서 지분율은
 * 약분되므로 전체 값만으로 초과 비율이 확정된다(`types/commercial-appurtenant.types.ts` 헤더).
 */
export const commercialAppurtenantLandSchema = z
  .object({
    /** 집합건물 **전체** 대지면적 (㎡) */
    totalLandArea: z.number().positive(),
    /** 집합건물 **전체** 건축물 바닥면적 (㎡, 각 층 중 최대) */
    totalBuildingFootprintArea: z.number().positive(),
    /** 용도지역 — 「지방세법 시행령」 §101② 적용배율 결정. §101① 단서 해당 시에만 생략 가능. */
    zoneType: z.string().optional(),
    /** 「지방세법 시행령」 §101① 단서 — 허가·사용승인 미이행(불법 용도변경 포함, 해석례 25-0823) */
    unapprovedBuilding: z.boolean().optional(),
    /**
     * 해당 호의 토지·건물 기준시가(원, 총액) — 취득 당시 · 양도 당시. 초과분이 있으면 필수(NBL2611-V5-BX01).
     * 초과 비율은 토지분 양도차익에만 곱하므로 가액을 토지·건물로 나눠야 한다(소득세법 §100②, 영 §166⑥).
     */
    partBasis: z
      .object({
        acquisitionLandStd: z.number().int().nonnegative(),
        acquisitionBuildingStd: z.number().int().nonnegative(),
        transferLandStd: z.number().int().nonnegative(),
        transferBuildingStd: z.number().int().nonnegative(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    // 엔진(`appurtenant-land-excess.ts`)이 용도지역 없이는 배율을 결정하지 못하고 throw한다.
    // §101① 단서 해당 시에는 배율 자체가 불필요하므로 면제한다.
    if (!data.unapprovedBuilding && !data.zoneType) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["zoneType"],
        message:
          "상업용건물 부수토지 판정: 용도지역을 선택하세요 (「지방세법 시행령」 §101② 적용배율 결정).",
      });
      return;
    }
    // 초과분(또는 §101① 단서)이 있으면 토지·건물 구분 기준시가가 필수다 — 엔진 판정과 **같은 함수**로 초과 여부를 본다(3중 패턴).
    // 자동 안분 fallback 금지: 없으면 400으로 막는다(엔진도 같은 이유로 거부한다).
    let hasExcess = false;
    try {
      hasExcess =
        judgeAppurtenantLandExcess({
          landArea: data.totalLandArea,
          buildingFootprintArea: data.totalBuildingFootprintArea,
          zoneType: data.zoneType,
          unapprovedBuilding: data.unapprovedBuilding,
          context: "상업용건물",
        }).nonBusinessArea > 0;
    } catch {
      return; // 용도지역 미등재 등은 엔진이 별도 메시지로 거부한다
    }
    if (!hasExcess) return;
    const b = data.partBasis;
    if (!b) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["partBasis"],
        message:
          "상업용건물 부수토지 초과분: 취득 당시·양도 당시 토지·건물 기준시가(partBasis)가 필요합니다 — 초과 비율은 토지분 양도차익에만 적용합니다(소득세법 §100②, 영 §166⑥).",
      });
      return;
    }
    if (!(b.acquisitionLandStd + b.acquisitionBuildingStd > 0) || !(b.transferLandStd + b.transferBuildingStd > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["partBasis"],
        message: "상업용건물 부수토지 초과분: 토지·건물 기준시가는 취득 당시·양도 당시 각각 합이 0보다 커야 합니다.",
      });
    }
  });

/**
 * ⑫ 상속 상가 §164⑥ 취득당시 기준시가 보조 입력 Zod 스키마 (소령 §163⑨2호, §164⑥).
 * 상속개시일 < 2005-01-01 상가의 취득당시 기준시가(P_A) 산정용. opt-in — API가 8필드 all-or-nothing 빌드.
 * 미정의 시 침묵 stripping 방지. (환산 payload와 별개 — P_A max 전용, 양도시 값 불요.)
 */
export const commercialInheritanceValuationSchema = z.object({
  /** 전용면적 (㎡) */
  exclusiveArea: z.number().positive(),
  /** 공유면적 (㎡) */
  commonArea: z.number().positive(),
  /** 대지면적 (㎡) */
  landArea: z.number().positive(),
  /** 최초고시(2005) ㎡당 호별고시가 (원/㎡) */
  unitPriceAtFirstDisclosure: z.number().int().positive(),
  /** 취득시(상속개시일) 개별공시지가 (원/㎡) */
  landPriceAtAcquisition: z.number().int().positive(),
  /** 최초고시시(2005) 개별공시지가 (원/㎡) */
  landPriceAtFirstDisclosure: z.number().int().positive(),
  /** 취득시(상속개시일) 건물 기준시가 (원, 총액) */
  buildingStdPriceAtAcquisition: z.number().int().positive(),
  /** 최초고시시(2005) 건물 기준시가 (원, 총액) */
  buildingStdPriceAtFirstDisclosure: z.number().int().positive(),
  /**
   * 이 자산의 기준시가 최초 고시일 (YYYY-MM-DD) — §163⑨2호 구간의 끝(이 날 전 상속·증여가 §164⑥ max 대상, 엄격 `<`). optional — 없음 = 종전 경계 2005-01-01.
   * 범위(2005-01-01 ≤ 날짜 ≤ 양도일)는 ⑩ `refineCommercialInheritanceFirstDisclosureDate`. ⚠️ 정의를 빠뜨리면 strip으로 경계가 조용히 2005로 돌아간다.
   */
  firstDisclosureDate: z.string().date().optional(),
});

/**
 * 다주택 중과(§104⑦) **적용 여부 술어** — 세율·장특공제·재개발 분기 **공용 단일 소스**.
 *
 * ## 왜 뽑았나 (2026-08-25)
 *
 * 같은 판정이 **두 곳에 복제**돼 있었고 재개발 분기가 세 번째를 요구했다:
 *
 * | 위치 | 쓰임 |
 * |---|---|
 * | `transfer-tax.ts` STEP 4 앞 | `calcLongTermHoldingDeduction`의 `isSurcharge`(§95② 배제) |
 * | `transfer-tax-rate-calc.ts` `calcTax` | 세율 가산(§104⑦) |
 * | `transfer-tax-redevelopment.ts` (신규) | 재개발 분기의 §95② 배제 |
 *
 * 복제본마다 `propertyType` 열거가 따로 있어 **`redevelopment_apt`가 두 곳 모두에서 빠져 있었다**
 * — 재개발 신축주택에 중과가 통째로 미적용됐다(실측 Δ 59,823,642원 과소).
 * 셋으로 늘리면 다음 자산 종류에서 같은 일이 반복된다
 * (memory `feedback_shared_predicate_argument_parity` — 술어 공유 ≠ 단일 소스).
 *
 * ## 대상 자산 (법령)
 *
 * 「소득세법」 §104⑦은 「다음 각 호의 어느 하나에 해당하는 **주택**(이에 딸린 토지를 포함한다)을
 * 양도하는 경우」로 정하고 **취득 경위를 묻지 않는다**. 위임된 요건 조항 양쪽이
 * 재개발 신축주택을 **판정 대상으로 전제**한다:
 *
 * > 「소득세법 시행령」 §167의3①12의2 · §167의10①12의2 —
 * > 「법 제95조제4항에 따른 보유기간이 2년(**재개발사업, 재건축사업 또는 소규모재건축사업등을
 * > 시행하는 정비사업조합의 조합원이 해당 조합에 기존건물과 그 부수토지를 제공하고
 * > 관리처분계획등에 따라 취득한 신축주택 및 그 부수토지를 양도하는 경우의 보유기간은
 * > 기존건물과 그 부수토지의 취득일부터 기산한다**) 이상인 주택으로서 …」
 *
 * 배제 대상이라면 그 기산 규칙을 둘 이유가 없다. §167의3① 1~13호의 배제 열거에
 * 「재개발로 취득한 주택」은 **없다**.
 *
 * ## 축이 **둘**이다 — 「양도 대상인가」와 「원시 플래그로 추정할 것인가」 (2026-08-25)
 *
 * 계획서 `docs/00-pm/transfer-right-to-move-in-surcharge-scope.plan.md`.
 *
 * | 집합 | 원소 | 걸리는 곳 |
 * |---|---|---|
 * | `SURCHARGE_SUBJECT_PROPERTY_TYPES` | housing · redevelopment_apt · mixed-use-house | **정밀·fallback 공통 전제** |
 * | `SURCHARGE_FALLBACK_PROPERTY_TYPES`(module-private) | housing · redevelopment_apt | 정밀 판정이 없을 때만 |
 *
 * 🔑 **둘을 합치면 안 된다.** 겸용주택은 ④가 `assetKind === "housing"` 기준으로 `houses[]`를
 *    보내므로(`lib/calc/transfer-tax-api.ts:78,240`) **정밀 경로에 도달한다** — 대상 집합에서 빼면
 *    현행 중과가 사라진다. 반대로 fallback 집합에 넣으면 원시 플래그만으로 중과가 **새로** 걸린다.
 *    ⇒ 대상에는 넣고 fallback에는 넣지 않는다(겸용 fallback 미포함은 **별건**).
 */

import { isSurchargeSuspended } from "./tax-utils";
import { meetsSurchargeSuspensionHolding } from "./tax-utils";
import type { MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";
import { MULTI_HOUSE } from "./legal-codes";
import { judgeCrisisAcquisitionOfInput } from "./multi-house-surcharge-crisis-origin";
import { redevSurchargeDates } from "./one-house/redev-apt-judgment-input";
import { isLandContributedReceiveOnly } from "./transfer-tax-redevelopment-settlement";
import { appurtenantCardHouseSurcharge } from "./appurtenant-card-surcharge";
import { landOnlyBuildingOwnerOtherHousehold } from "./land-only-owner-household";
import type { TransferTaxInput } from "./types/transfer.types";
import { presaleRightCountReason } from "./multi-house-surcharge-count";
import { INHERITED_HOUSE_SURCHARGE_YEARS } from "./multi-house-surcharge-count";
import { isWithinDeadline } from "./civil-period";
import { selfExclusionBasis } from "./surcharge-exclusion-basis";
import { HOUSE_COUNT_EXCLUSION_RULES } from "./data/transfer-rate-seed";
import { resolveSurchargeReliefAnswer, resolveSurchargeReliefRate, type SurchargeReliefAnswer } from "./data/multi-house-surcharge-rate-history";

/**
 * `tax-utils.ts`의 `SurchargeSpecialRules`는 **미export**다 — 새 export를 만들어
 * 표면을 넓히는 대신 시그니처에서 파생한다(정의가 바뀌면 여기도 자동으로 따라온다).
 */
type SurchargeSpecialRulesArg = Parameters<typeof isSurchargeSuspended>[0];

/**
 * §104⑦의 **양도 대상**이 되는 자산 종류 — 「다음 각 호의 어느 하나에 해당하는 **주택**
 * (이에 딸린 토지를 포함한다)을 **양도하는 경우**」.
 *
 * 조합원입주권(§94①2호**가**목)·분양권(§94①2호**나**목)은 **여기 없다**. ⑦ 각 호에서 둘은
 * 「1세대가 1주택과 **조합원입주권 또는 분양권**을 1개 보유한 경우의 **해당 주택**」처럼
 * **주택 수를 세는 요소**로만 등장하고, 세율을 더할 대상은 언제나 「해당 **주택**」이다.
 *
 * ⚠️ 이 집합은 **`lib/calc/housing-like-asset.ts`의 `HOUSING_LIKE_ASSET_KINDS`와 다르다.**
 *    그쪽은 ④⑤ **주택 수 입력 경로**의 축이라 입주권·분양권을 포함해야 한다 — 입주권 양도자도
 *    세대 주택 수를 센다. 두 집합을 합치면 이 정정이 입력 경로를 끊는다(anchor HL-06).
 */
export const SURCHARGE_SUBJECT_PROPERTY_TYPES: ReadonlySet<string> = new Set([
  "housing",
  "redevelopment_apt",
  "mixed-use-house",
]);

/** 이 양도가 §104⑦의 「주택의 양도」인가 — 토지만 출자한 원조합원의 청산금 단독신고는 종전 토지의 양도라 뺀다(SR1225-34). */
function isSurchargeSubjectAsset(input: Pick<SurchargeApplicationInput, "propertyType" | "redevelopment">): boolean {
  return SURCHARGE_SUBJECT_PROPERTY_TYPES.has(input.propertyType) && !isLandContributedReceiveOnly(input);
}

/**
 * 결과에 중과 판정 상세 · 한시 유예 근거 · 기산일 근거를 싣는 자산인가(SR1225-37) — §104⑦의 양도 대상과, 짝 주택의 판정을 따르는 부수토지 카드.
 * 조합원입주권 · 분양권을 양도하거나 토지만 출자한 원조합원이 청산금만 신고하면 세대 주택 수 판정(`multiHouseSurchargeEvaluation`)은 다건 재계산이 읽으므로 남기지만, 이 자산에 걸 중과도 유예도 없어 근거를 싣지 않는다.
 */
export function showsSurchargeJudgment(input: Pick<TransferTaxInput, "propertyType" | "redevelopment" | "oneHouseUnitRole" | "appurtenantHouseVerdict" | "transferDate">): boolean {
  return isSurchargeSubjectAsset(input) || appurtenantCardHouseSurcharge(input) !== undefined;
}

/**
 * `houses[]` 정밀 판정이 **없을 때만** 원시 플래그(조정지역·주택수)로 중과를 추정할 자산 종류.
 *
 * `SURCHARGE_SUBJECT_PROPERTY_TYPES`의 부분집합이며 `mixed-use-house`가 빠져 있다 — 겸용주택은
 * 자체 분기가 주택분·상가분을 나눠 계산하므로 세대 주택수 플래그만으로 중과를 걸지 않는다.
 * **현행 동작 보존**이고 판단을 바꾸지 않는다(별건).
 *
 * ⚠️ 이 집합을 넓히면 **세율과 장특공제가 동시에** 움직인다 — §95②이 §104⑦ 각 호 자산을
 *    장특공제에서 제외하므로 한쪽만 열면 「세율은 중과인데 장특은 그대로」라는 위법 상태가 된다.
 */
const SURCHARGE_FALLBACK_PROPERTY_TYPES: ReadonlySet<string> = new Set([
  "housing",
  "redevelopment_apt",
]);

/** 원시 플래그 fallback이 중과를 거는 자산 종류인가 — 명부 없는 권리 보유 세대의 양도 행 구성(`noRosterRightHolderHouses`)이 같은 집합을 본다. */
export function isSurchargeFallbackPropertyType(propertyType: string): boolean {
  return SURCHARGE_FALLBACK_PROPERTY_TYPES.has(propertyType);
}

/**
 * 명부(`houses[]`) 없는 fallback이 주택 수에 더하는 조합원입주권·분양권 수 — 정밀 경로(`countEffectiveHouses`)와 같은 술어
 * (`presaleRightCountReason` — 2021.1.1. 전 취득 분양권 · 지방 3억 이하 권리 불산입, 영 §167의4②1호·§167의11②1호).
 *
 * 🔴 종전에는 fallback이 `householdHousingCount`만 봐 함께 보낸 권리가 빠졌다 — 세대 주택 2 + 입주권 1(강남 · 2026-06-01 양도)이
 *    2주택 중과 1,427,435,000이었다(같은 세대를 명부로 보내면 주택과 권리의 합 3 · 법 §104⑦4호 1,657,185,000).
 *    다른 주택이 1호(지방 저가) 등이라 수에서 빠지는지는 모른다 — 모르는 사실은 불리하게 둔다(사용자 결정 2026-10-04 · 2026-11-23).
 * 분양권 산입 시작일은 법률 제17477호 부칙 제4조의 취득일 게이트(시드와 같은 값 — 양도일 연혁과 무관)다.
 */
export function noRosterCountedRightCount(presaleRights: TransferTaxInput["presaleRights"], undatedRightCount?: number): number {
  // SR1225-36 — 취득일 없이 개수만 받은 권리는 모두 센다(2021.1.1. 전 분양권 · 지방 3억 이하인지 모른다 — 모름 = 불리 + 화면 안내).
  const undated = Math.max(0, undatedRightCount ?? 0);
  if (!presaleRights || presaleRights.length === 0) return undated;
  const start = new Date(HOUSE_COUNT_EXCLUSION_RULES.presaleRightStartDate);
  return presaleRights.filter((r) => presaleRightCountReason(r, start) === "counted").length + undated;
}

/** 중과 유형의 세대 구분 라벨 — 계산 단계 · 확인 필요 고지가 함께 쓴다(내부 값을 화면에 내보내지 않는다 — SR1225-95). */
export const SURCHARGE_HOUSEHOLD_LABEL = {
  multi_house_2: "1세대 2주택",
  multi_house_3plus: "1세대 3주택 이상",
} as const;

export interface SurchargeApplicationInput {
  propertyType: string;
  isRegulatedArea?: boolean;
  householdHousingCount: number;
  /** 세대 보유 조합원입주권·분양권 — **fallback 전용**(`noRosterCountedRightCount`). 정밀 판정이 있으면 읽지 않는다. */
  presaleRights?: TransferTaxInput["presaleRights"];
  /** SR1225-36 — 개수만 받은 권리(fallback 전용 · `noRosterCountedRightCount`) */
  undatedRightCount?: number;
  transferDate: Date;
  /** 반사실 시뮬레이션 — 참이면 정밀·fallback과 무관하게 중과를 닫는다(`TransferTaxInput.forceNoMultiHouseSurcharge`) */
  forceNoMultiHouseSurcharge?: boolean;
  /** 토지만 본인 × 건물(주택) 소유자 다른 세대(V-3′) — 아래 최상단 게이트가 읽는다 */
  selfOwns?: TransferTaxInput["selfOwns"];
  buildingOwnerSameHousehold?: boolean;
  /** 부수토지 카드 — 짝 주택이 푼 중과 판정을 그대로 따른다(`appurtenant-card-surcharge.ts`) */
  oneHouseUnitRole?: TransferTaxInput["oneHouseUnitRole"];
  appurtenantHouseVerdict?: TransferTaxInput["appurtenantHouseVerdict"];
  /**
   * 양도 자산 취득일 — **fallback 전용**. 부칙 제9270호 §14① 위기취득(2009.3.16~2012.12.31) 세율 배제를 정밀 경로
   * (`multi-house-surcharge.ts` — 양도 주택 행 취득일)와 같게 판정한다(리뷰 US-08). 정밀 판정이 있으면 읽지 않는다.
   * 12의2 한시배제의 보유 2년 요건(§95④ 기산 — 이월과세 시나리오 A는 증여자 취득일)도 이 날짜로 본다.
   */
  acquisitionDate?: Date;
  /**
   * 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10) 사실 — **fallback 전용**. 정밀 경로는 양도 주택 행(`HouseInfo`)이 같은 사실을 싣는다.
   * 전체 입력을 넘기는 호출부는 자동으로 닿고, 리터럴 호출부(`transfer-tax.ts` surchargeArgs)는 네 칸을 함께 싣는다(빠지면 경위가 없는 것으로 읽혀 특례가 남는다).
   */
  acquisitionCause?: TransferTaxInput["acquisitionCause"];
  decedentSameHouseholdBeforeInheritance?: boolean;
  giftHouseholdBasis?: TransferTaxInput["giftHouseholdBasis"];
  giftDonorHouseholdAtGift?: TransferTaxInput["giftDonorHouseholdAtGift"];
  /**
   * STEP 0.45 감면주택 중과 배제(영 §167의3①5호·3호 · §167의10①2호)가 적격 — **fallback 전용**(리뷰 US-38).
   * 정밀 경로는 양도 주택 행에 `isTaxSpecialExemption`을 주입해 같은 결론을 낸다(`transfer-tax-judgment-steps.ts`).
   */
  surchargeExcludedByReduction?: boolean;
  /**
   * MHS2612-MS-20 — **fallback 전용**. 재개발 완공APT(승계조합원·토지 출자 원조합원)의 12의2·구 12호 보유 기산(Q-2 · O-39)과 위기 취득 판정일(O-37)이
   * `redevSurchargeDates`로 갈려 한 칸으로 못 넘긴다 — 전체 입력을 넘기는 호출부는 자동으로 닿고, 리터럴 호출부는 두 칸을 함께 싣는다(빠지면 본문 취득일로 센다).
   */
  redevelopment?: TransferTaxInput["redevelopment"];
  /** MHS2612-MS-20 — **fallback 전용**. 이월과세 시나리오 A의 증여자 취득일 — 있으면 재개발 날짜보다 이월과세가 먼저다(`redevSurchargeDates`). */
  carryoverHoldingStartDate?: Date;
  /** 중과 가산율 완화 대상 주택인가(§104⑧ · 자산별 답). 정밀 · fallback 공통. 리터럴 호출부가 함께 싣는다(빠지면 «모름»으로 읽혀 완화되지 않는다). */
  surchargeReliefHouse?: SurchargeReliefAnswer;
  /** 2027.1.1. 이후 예정신고 · 확정신고하는가(부칙 §14②) — 2026.5.10.~12.31. 양도에서만 읽는다. 리터럴 호출부는 위 답과 함께 싣는다. */
  filedFrom2027?: SurchargeReliefAnswer;
}

export interface SurchargeApplication {
  /** 중과 대상 케이스인가 (유예 여부와 무관) — **§95② 장특공제 배제 축** */
  isSurchargeCase: boolean;
  /** 한시배제(유예) 중인가 — 영 §167의3①12의2 가목 등 */
  isSuspended: boolean;
  /** 실제로 중과가 걸리는가 = `isSurchargeCase && !isSuspended` */
  isSurchargeApplied: boolean;
  /**
   * **세율 가산 축** — `isSurchargeApplied`와 다르다.
   *
   * 위기취득 배제(`rateSurchargeStatutoryExcluded`)는 **세율만** 빼고 `surchargeType`은 남긴다
   * (`multi-house-surcharge.ts:320` — 「세율만 배제: surchargeType은 유지 → §95② 장기보유
   * 특별공제 배제 판정 보존」). 그래서 두 축을 각각 노출한다. 종전에는 `calcTax`가 이 값을
   * **자기 안에서 따로 만들어** leaf를 우회했고, 자산 게이트가 세율 축에 닿지 못했다.
   */
  isRateSurchargeApplied: boolean;
  /**
   * 부칙 제9270호 §14① 위기취득 세율 배제 — 정밀 판정의 같은 이름 필드와 같은 뜻(세율만 배제 · 장특 배제 유지).
   * fallback에서도 싣는다 — 다건 §104⑤ 그룹 분류(`transfer-tax-aggregate-helpers.ts`)가 읽는다.
   */
  rateSurchargeStatutoryExcluded?: boolean;
  /** 취득 경위가 위기취득 세율 배제를 막았다 — 정밀 판정의 같은 이름 필드와 같은 뜻(집행기준 104-0-9·10 · 세액 불변 echo, 판정은 `isRateSurchargeApplied`가 한다). */
  crisisOriginBar?: MultiHouseSurchargeResult["crisisOriginBar"];
  /** SR1225-55 — fallback 전용: 승계조합원이 같은 세대원에게서 입주권을 받은 주택에 특례를 적용했다(확인 필요 · 정밀 경로는 판정 `warnings`가 싣는다) */
  crisisSuccessorRightOrigin?: boolean;
  /** 세율 가산에 쓸 중과 유형. 양도 대상 자산이 아니면 `"none"`. */
  effectiveSurchargeType: "none" | "multi_house_2" | "multi_house_3plus";
  effectiveHouseCount: number;
  surchargeTypeKey: "multi_house_2" | "multi_house_3plus";
  /**
   * [echo] 정밀 판정의 산입 조합원입주권·분양권 수(`MultiHouseSurchargeResult.countedRightCount`) 그대로 — 짝 부수토지 카드가 이 판정을 받으므로 함께 실린다.
   * 신고서 ③ 코드 표시 전용(R-c10-04). fallback(명부 없음)은 함께 보낸 권리의 산입 수(`noRosterCountedRightCount`)를 싣는다.
   */
  countedRightCount?: number;
  /**
   * §104⑧ 완화 여부(2026년 양도분은 부칙 §14② 신고 요건까지 합친 답) — **완화 기간의 양도이고 세율 가산이 실제로 걸린 주택에만** 있다(답이 없으면 `"unknown"`).
   * 세율만 바꾼다: 장특 배제 축(`isSurchargeCase` · `isSurchargeApplied`)은 그대로다. 짝 부수토지 카드는 이 판정을 통째로 받아 함께 완화된다.
   */
  reliefHouse?: SurchargeReliefAnswer;
}

/**
 * fallback(명부 없음)이 원시 플래그로 중과를 **걸 수 있는** 입력인가 — 감면주택 배제·위기취득 판정 전의 후보 축.
 * STEP 0.45 배제 단계를 fallback에서도 남길지 가르는 데 쓴다(정밀 경로는 `houseSet`이 있을 때 남긴다 — 리뷰 US-38).
 */
export function isFallbackSurchargeCandidate(
  input: Pick<SurchargeApplicationInput, "propertyType" | "isRegulatedArea" | "householdHousingCount" | "presaleRights" | "undatedRightCount">,
): boolean {
  return (
    SURCHARGE_FALLBACK_PROPERTY_TYPES.has(input.propertyType) &&
    input.isRegulatedArea === true &&
    input.householdHousingCount + noRosterCountedRightCount(input.presaleRights, input.undatedRightCount) >= 2
  );
}

/**
 * 정밀 판정(`houses[]` 기반 `determineMultiHouseSurcharge`)이 있으면 **그대로 쓰고**,
 * 없으면 원시 플래그(자산종류·조정지역·주택수)로 fallback한다.
 *
 * 🔑 fallback은 **근사**다 — 유예·배제·주택수 제외를 전부 반영하지 못한다.
 *    그래서 정밀 판정이 있으면 재판정하지 않는다.
 */
export function resolveSurchargeApplication(
  input: SurchargeApplicationInput,
  multiHouseSurchargeResult: MultiHouseSurchargeResult | undefined,
  surchargeSpecialRules: SurchargeSpecialRulesArg,
): SurchargeApplication {
  /**
   * 🔑 **자산 게이트는 함수 최상단의 단일 전제다.**
   *
   * 정밀 판정(`multiHouseSurchargeResult`)은 `houses[]`만 보고 「세대에 중과 대상이 있는가」를
   * 답할 뿐 **양도 대상이 무엇인지 모른다** — ④는 입주권 양도에도 `houses[]`를 싣는다
   * (`transfer-tax-api-houses.ts:30`). 그래서 게이트를 fallback 분기 안에만 두면 정밀 경로가
   * 그대로 뚫린다(실측: 입주권 정밀 경로 세율 0.68).
   *
   * 아래 네 값이 **함께** 닫혀야 한다. 지점마다 `&&`를 붙이는 방식은 이 파일이 고치고 있는
   * 결함의 발생 기전 그 자체다.
   */
  /**
   * 부수토지 카드(`land`)는 «주택(이에 딸린 토지를 포함한다)»(§104⑦)이라 짝 주택의 판정을 **그대로** 따른다 — 아래 자산 게이트·다른 세대 게이트는 짝 주택이 이미 지났다
   * (재판정하면 이중 진실이다 · 다른 세대 토지만 본인은 짝 주택이 «중과 없음»이라 자동으로 빠진다).
   */
  const cardOfHouse = appurtenantCardHouseSurcharge(input);
  if (cardOfHouse) return cardOfHouse;
  const isSubjectAsset = isSurchargeSubjectAsset(input);

  /**
   * 🔑 반사실 플래그도 **최상단**에서 닫는다(계획서 F-1). 정밀 결과를 `undefined`로 지우는 방식은 아래 fallback(원시 플래그
   *    `isRegulatedArea && householdHousingCount >= 2`)으로 떨어져 다시 중과가 된다. 장특 축(`isSurchargeCase`)과 세율 축
   *    (`isRateSurchargeApplied`)을 함께 닫는다.
   */
  /**
   * 토지만 본인이고 건물(주택) 소유자가 다른 세대면 이 토지는 양도자 세대의 주택이 아니다 — 주택 수는 건물 소유자 기준이다
   * (재산세과-3172 「주택부수토지만을 소유한 부모세대가 당해 토지를 양도할 경우 1세대 2주택 중과 대상에 해당하지 아니」 ·
   * 서면5팀-695). 반사실 플래그와 같은 이유로 최상단에서 세율 축·장특 축을 함께 닫는다. 같은 세대는 종전대로 중과한다.
   */
  if (input.forceNoMultiHouseSurcharge || landOnlyBuildingOwnerOtherHousehold(input)) {
    const effectiveHouseCount = multiHouseSurchargeResult?.effectiveHouseCount ?? input.householdHousingCount;
    return {
      isSurchargeCase: false,
      isSuspended: false,
      isSurchargeApplied: false,
      isRateSurchargeApplied: false,
      effectiveSurchargeType: "none",
      effectiveHouseCount,
      surchargeTypeKey: effectiveHouseCount >= 3 ? "multi_house_3plus" : "multi_house_2",
    };
  }

  // fallback도 정밀 경로가 반영하는 양도 주택 자신의 사실 둘은 본다(리뷰 US-38 · US-08) — 다른 주택의 각 호 해당 여부(모름 = 불리)와 달리
  //   양도 자산의 입력(감면 판정·취득일)만으로 정해진다(사용자 결정 2026-10-04의 「모르는 사실」 대상이 아니다).
  // fallback 주택 수 = 세대 주택 수 + 함께 보낸 산입 권리 수(법 §104⑦2호·4호 「주택과 조합원입주권 또는 분양권」 — `noRosterCountedRightCount`).
  // MHS2612-MS-20 — 재개발 완공APT면 준공일(#12는 건물 취득일) 기산 · 위기 취득 판정일 준공일(명부 있는 정밀 경로 STEP 0.5와 같은 leaf).
  const redevDates = redevSurchargeDates({
    propertyType: input.propertyType as TransferTaxInput["propertyType"],
    redevelopment: input.redevelopment,
    carryoverHoldingStartDate: input.carryoverHoldingStartDate,
  });
  const fallbackRightCount = multiHouseSurchargeResult ? 0 : noRosterCountedRightCount(input.presaleRights, input.undatedRightCount);
  const fallbackHouseCount = input.householdHousingCount + fallbackRightCount;
  const isSurchargeCase =
    isSubjectAsset &&
    (multiHouseSurchargeResult
      ? multiHouseSurchargeResult.surchargeType !== "none"
      : SURCHARGE_FALLBACK_PROPERTY_TYPES.has(input.propertyType) &&
        input.isRegulatedArea === true &&
        fallbackHouseCount >= 2 &&
        // 감면주택(영 §167의3①5호·3호)은 §104⑦ 각 호 주택이 아니다 — 세율 축·장특 축이 함께 닫힌다(정밀 경로 `tax_special_exemption`과 같다).
        input.surchargeExcludedByReduction !== true);
  // 부칙 제9270호 §14① — 세율만 기본세율(§104①1호). `isSurchargeCase`(§95② 장특 배제)는 유지한다(정밀 경로 `multi-house-surcharge.ts`와 같다).
  // 취득 경위(같은 세대원 증여·상속)가 막으면 세율 배제를 하지 않고 `crisisOriginBar`로 알린다(집행기준 104-0-10 — 정밀 경로와 같은 leaf `judgeCrisisAcquisitionOfInput`).
  const fallbackCrisis =
    !multiHouseSurchargeResult && isSurchargeCase && input.isRegulatedArea === true
      ? judgeCrisisAcquisitionOfInput(input, redevDates?.crisis.date ?? input.acquisitionDate, redevDates?.crisis.kind) // SR1225-54 · 55 — 판정일 종류
      : undefined;
  const fallbackRateStatutoryExcluded = fallbackCrisis?.excluded === true;

  const effectiveHouseCount = multiHouseSurchargeResult
    ? multiHouseSurchargeResult.effectiveHouseCount
    : fallbackHouseCount;

  const surchargeTypeKey = effectiveHouseCount >= 3 ? "multi_house_3plus" : "multi_house_2";

  // SR1225-37 — 정밀 갈래에도 자산 게이트를 건다. 권리 양도는 유예할 중과가 없어 「한시 유예」 결과가 되면 안 된다.
  const isSuspended = multiHouseSurchargeResult
    ? isSubjectAsset && multiHouseSurchargeResult.isSurchargeSuspended
    : isSurchargeCase
      ? // 12의2 본문 「법 제95조제4항에 따른 보유기간이 2년 이상인 주택」 — 정밀 경로(`multi-house-surcharge-exclusion.ts`)와 같은 요건.
        //   종전 fallback은 양도일 창만 봐 보유 1~2년 양도도 한시배제해 §104⑦ 비교과세가 빠졌다. 취득일이 없는 호출(겸용 자산별 fallback)은 종전 그대로다.
        (!input.acquisitionDate || meetsSurchargeSuspensionHolding(redevDates?.holdingStart.date ?? input.acquisitionDate, input.transferDate)) &&
        isSurchargeSuspended(surchargeSpecialRules, input.transferDate, surchargeTypeKey)
      : false;

  const isRateSurchargeApplied =
    isSubjectAsset &&
    (multiHouseSurchargeResult
      ? multiHouseSurchargeResult.surchargeApplicable
      : isSurchargeCase && !isSuspended && !fallbackRateStatutoryExcluded);

  return {
    isSurchargeCase,
    isSuspended,
    isSurchargeApplied: isSurchargeCase && !isSuspended,
    isRateSurchargeApplied,
    ...(isRateSurchargeApplied && resolveSurchargeReliefRate(input.transferDate, surchargeTypeKey) !== null
      ? { reliefHouse: resolveSurchargeReliefAnswer(input.transferDate, input.surchargeReliefHouse, input.filedFrom2027) }
      : {}),
    ...(multiHouseSurchargeResult
      ? isSubjectAsset && multiHouseSurchargeResult.rateSurchargeStatutoryExcluded
        ? { rateSurchargeStatutoryExcluded: true }
        : {}
      : fallbackRateStatutoryExcluded
        ? { rateSurchargeStatutoryExcluded: true }
        : {}),
    ...(multiHouseSurchargeResult
      ? isSubjectAsset && multiHouseSurchargeResult.crisisOriginBar
        ? { crisisOriginBar: multiHouseSurchargeResult.crisisOriginBar }
        : {}
      : fallbackCrisis?.bar
        ? { crisisOriginBar: fallbackCrisis.bar }
        : {}),
    ...(fallbackCrisis?.successorRightOrigin && !isSuspended ? { crisisSuccessorRightOrigin: true } : {}),
    // fallback은 **원시 주택수 + 산입 권리 수**(`fallbackHouseCount`)를 쓴다 — 각 호 제외는 모른다(종전 `calcTax` 동작 + 권리).
    effectiveSurchargeType: !isSubjectAsset
      ? "none"
      : (multiHouseSurchargeResult?.surchargeType ??
        (fallbackHouseCount >= 3 ? "multi_house_3plus" : "multi_house_2")),
    effectiveHouseCount,
    surchargeTypeKey,
    ...(isSubjectAsset && multiHouseSurchargeResult?.countedRightCount ? { countedRightCount: multiHouseSurchargeResult.countedRightCount } : {}),
    ...(isSubjectAsset && fallbackRightCount > 0 ? { countedRightCount: fallbackRightCount } : {}),
  };
}

/** 영 §167의3①1호·§167의10①1호 공통 문언 — 주택의 수에 산입하지 않는 지방 저가주택 */
const LOW_VALUE_REGIONAL_HOUSE =
  "수도권 및 광역시ㆍ특별자치시(…) 외의 지역에 소재하는 주택으로서 해당 주택 및 이에 부수되는 토지의 " +
  "기준시가의 합계액이 해당 주택 또는 그 밖의 주택의 양도 당시 3억원을 초과하지 않는 주택";

/**
 * 세대 보유 주택 목록(`houses[]`) 없이 **원시 플래그로 중과를 실제로 건** 경우의 「확인 필요」 고지.
 *
 * 명부가 없으면 정밀 판정(`determineMultiHouseSurcharge`)이 돌지 않아(예외 — 의제 사실로 행을 구성하는 §155⑳ 거주주택
 * `noRosterRentalResidenceHouses` · §155①⑦ 의제·조특법 제외만의 1주택 의제(확인된 조특법 제외 주택 포함) `noRosterTwoHouseDeemingHouses`) 다른 주택이 각 호(1호 지방 저가주택 불산입 · 2호 장기임대주택 · 10호 ·
 * 15호(13호) 등)에 해당하는지 알 수 없다. 모르는 사실은 불리하게 둔다(중과 유지) — 결론을 가를 수 있으므로
 * 그때만 알린다(사용자 결정 2026-10-04 · 선례 #1935·#1939·#1945·#1947·#1949).
 *
 * - 정밀 판정이 있거나(`multiHouseSurchargeResult`) 명부가 입력됐으면(세율 데이터 미로드로 정밀 판정이 빠진 경우)
 *   이 고지의 전제(「목록이 입력되지 않아」)가 아니다.
 * - `isSurchargeApplied`(유예 아님)일 때만 — 유예 중에는 중과가 걸리지 않았다(`transfer-tax-mixed-use.ts`와 같은 술어).
 * - 세액이 0인 경로(비과세 조기반환·차손)는 호출하지 않는다(호출부 책임).
 *
 * 문언: 소득세법 시행령 §167의10①·§167의3① 각 호(MST 290841 실독).
 */
/** 영 §167의4②1호·§167의11②1호 공통 문언 — 수에 산입하지 않는 지방 저가 주택·조합원입주권·분양권(MST 290841 실독 2026-11-23) */
const LOW_VALUE_REGIONAL_HOUSE_OR_RIGHT =
  "수도권 및 광역시ㆍ특별자치시(…) 외의 지역에 소재하는 주택, 조합원입주권 또는 분양권으로서 해당 주택의 기준시가, " +
  "조합원입주권의 가액(…) 또는 분양권의 가액[…]이 해당 주택 또는 그 밖의 주택의 양도 당시 3억원을 초과하지 않는 주택, 조합원입주권 또는 분양권";

/** 권리를 더한 fallback의 각 호 문안 — 합 3 이상은 영 §167의4(법 §104⑦4호), 각각 1개씩은 영 §167의11(법 §104⑦2호). */
function rightClauses(total: number): string {
  return total >= 3
    ? `${MULTI_HOUSE.HOUSE_RIGHT_3PLUS_RULE}②은 1호(${LOW_VALUE_REGIONAL_HOUSE_OR_RIGHT})·2호에 해당하는 주택·조합원입주권·분양권을 수에 산입하지 않고, ` +
        `③은 2호(제167조의3제1항제2호 내지 제8호 및 제8호의2 중 어느 하나에 해당하는 주택)·` +
        `4호(1세대가 제1호 및 제2호에 해당하는 주택을 제외하고 1개의 주택만을 소유하고 있는 경우의 당해 주택)·` +
        `7호(제155조, 제156조의2, 제156조의3 또는 「조세특례제한법」에 따라 1세대가 국내에 1개의 주택을 소유하고 있는 것으로 보거나 ` +
        `1세대 1주택으로 보아 제154조제1항이 적용되는 주택으로서 같은 항의 요건을 모두 충족하는 주택) 등에 해당하는 주택을 중과 대상에서 제외합니다`
    : `${MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_RULE}②은 1호(${LOW_VALUE_REGIONAL_HOUSE_OR_RIGHT})·2호에 해당하는 주택·조합원입주권·분양권을 수에 산입하지 않고, ` +
        `①은 2호(제167조의3제1항제2호부터 제8호까지 및 제8호의2 중 어느 하나에 해당하는 주택)·` +
        `13호(제156조의2, 제156조의3 또는 「조세특례제한법」에 따라 1세대가 국내에 1개의 주택을 소유하고 있는 것으로 보거나 ` +
        `1세대 1주택으로 보아 제154조제1항이 적용되는 주택으로서 같은 항의 요건을 모두 충족하는 주택) 등에 해당하는 주택을 중과 대상에서 제외합니다`;
}

export function noRosterSurchargeFallbackNotice(args: {
  /**
   * 이 입력을 보내는 화면에 세대 보유 주택 목록 입력 칸이 **없다**(증여세 마법사 — `burdenedGiftInfo.houseRosterInputUnavailable`).
   * 「목록에 입력하면 판정합니다」는 막다른 안내라, 입력 칸이 있는 양도소득세 계산기(부담부증여)로 안내한다(1h-G1-11 · 결정 #25).
   */
  rosterInputUnavailable?: boolean;
  /** SR1225-79 — 함께 양도 컴패니언: 주 자산에 목록이 있다. 「목록이 입력되지 않아」 대신 「목록은 첫 자산에만 적용되어」로 적는다. */
  rosterOnPrimaryAsset?: boolean;
  houses?: readonly unknown[];
  householdHousingCount: number;
  /** 세대 보유 조합원입주권·분양권 — fallback이 주택 수에 더한 산입 권리(`noRosterCountedRightCount`)를 문안에 밝힌다 */
  presaleRights?: TransferTaxInput["presaleRights"];
  /** SR1225-36 — 개수만 받은 권리 */
  undatedRightCount?: number;
  multiHouseSurchargeResult: MultiHouseSurchargeResult | undefined;
  isSurchargeApplied: boolean;
  /** SR1225-88 — 양도 주택의 취득 원인 · 취득일(상속이면 상속개시일) · 양도일. 증여세 마법사에서 상속 5년 이내면 7호를 짚는다. */
  acquisitionCause?: TransferTaxInput["acquisitionCause"];
  acquisitionDate?: Date;
  transferDate?: Date;
}): string | undefined {
  const notice = noRosterSurchargeFallbackNoticeBody(args);
  const inherited = notice && inheritedWithin5yNotice(args);
  return inherited ? `${notice} ${inherited}` : notice;
}

/**
 * SR1225-88 — 증여세 마법사(목록 입력 칸 없음)에서 증여하는 주택을 상속받은 날부터 5년이 지나지 않았으면 7호를 짚는다. 세액은 그대로다 —
 * 7호는 「제155조제2항에 해당하는 상속받은 주택」이라 피상속인의 주택 수 등 이 화면이 받지 않는 사실로 갈린다(「~이면」 조건문).
 * 호는 세대 구성으로 고른다 — 정밀 경로(`multi-house-surcharge-exclusion.ts`의 `selfBasis`)와 같은 `selfExclusionBasis`.
 */
function inheritedWithin5yNotice(args: Parameters<typeof noRosterSurchargeFallbackNotice>[0]): string | undefined {
  if (!args.rosterInputUnavailable || args.acquisitionCause !== "inheritance" || !args.acquisitionDate || !args.transferDate) return undefined;
  if (!isWithinDeadline(args.acquisitionDate, INHERITED_HOUSE_SURCHARGE_YEARS, args.transferDate)) return undefined;
  const r = noRosterCountedRightCount(args.presaleRights, args.undatedRightCount);
  const seven = MULTI_HOUSE.INHERITED_5Y_EXCLUSION_BASIS;
  const basis = selfExclusionBasis(seven, { countedRightCount: r, effectiveHouseCount: args.householdHousingCount + r });
  const cite = basis.startsWith(seven) ? basis : `${seven} · ${basis}`;
  return (
    `증여하는 주택은 상속받은 날부터 5년이 지나지 않았습니다. 상속받은 주택(${cite})이면 중과 대상이 아닙니다 — ` +
    "양도소득세 계산기(부담부증여)에서 확인하세요(확인 필요)."
  );
}

function noRosterSurchargeFallbackNoticeBody(args: Parameters<typeof noRosterSurchargeFallbackNotice>[0]): string | undefined {
  if (args.multiHouseSurchargeResult || (args.houses?.length ?? 0) > 0 || !args.isSurchargeApplied) return undefined;
  const n = args.householdHousingCount;
  const r = noRosterCountedRightCount(args.presaleRights, args.undatedRightCount);
  const tail = args.rosterInputUnavailable
    ? `보유 주택이 이에 해당하면 중과가 배제될 수 있으나, 증여세 계산 화면에는 다른 보유 주택 목록 입력 칸이 없어 판정하지 않았습니다. ` +
      `양도소득세 계산기(부담부증여)에서 다른 보유 주택 목록을 입력해 확인하세요(확인 필요)`
    : args.rosterOnPrimaryAsset
      ? `보유 주택이 이에 해당하면 중과가 배제될 수 있으니, 주택마다 따로 계산해 확인하세요(확인 필요)`
      : `보유 주택이 이에 해당하면 중과가 배제될 수 있으니, 다른 보유 주택 목록에 주택을 입력하면 판정합니다(확인 필요)`;
  const lead = args.rosterOnPrimaryAsset ? "다른 보유 주택 목록은 첫 자산에만 적용되어, 이 자산은 " : "다른 보유 주택 목록이 입력되지 않아 ";
  if (r > 0) {
    const total = n + r;
    return (
      `${lead}「세대 보유 주택 수」(${n}채)에 함께 입력한 조합원입주권·분양권 ${r}개를 더한 ${total}개와 ` +
      `조정대상지역 여부만으로 ` +
      (total >= 3 ? "주택과 조합원입주권·분양권 수의 합이 3 이상인 1세대" : "주택과 조합원입주권·분양권을 각각 1개씩 소유한 1세대") +
      ` 중과를 적용했습니다. ${rightClauses(total)} — ${tail}`
    );
  }
  const clauses =
    n >= 3
      ? `${MULTI_HOUSE.HOUSE_COUNT_RULE}①은 1호(${LOW_VALUE_REGIONAL_HOUSE})·12호에 해당하는 주택을 주택의 수에 산입하지 않고, ` +
        `2호(… 민간임대주택으로 등록하여 임대하는 다음 각 목의 어느 하나에 해당하는 주택 — "장기임대주택")·` +
        `10호(1세대가 제1호부터 제8호까지 및 제8호의2에 해당하는 주택을 제외하고 1개의 주택만을 소유하고 있는 경우의 해당 주택)·` +
        `13호(제155조 또는 「조세특례제한법」에 따라 1세대가 국내에 1개의 주택을 소유하고 있는 것으로 보거나 1세대 1주택으로 보아 ` +
        `제154조제1항이 적용되는 주택으로서 같은 항의 요건을 모두 충족하는 주택) 등에 해당하는 주택을 중과 대상에서 제외합니다`
      : `${MULTI_HOUSE.TWO_HOUSE_EXCLUSION}①은 1호(${LOW_VALUE_REGIONAL_HOUSE})·12호에 해당하는 주택을 주택의 수에 산입하지 않고, ` +
        `2호(제167조의3제1항제2호부터 제8호까지 및 제8호의2 중 어느 하나에 해당하는 주택 — 같은 항 2호 "장기임대주택" 등)·` +
        `10호(1세대가 제1호부터 제7호까지의 규정에 해당하는 주택을 제외하고 1개의 주택만을 소유하고 있는 경우 그 해당 주택)·` +
        `15호(제155조 또는 「조세특례제한법」에 따라 1세대가 국내에 1개의 주택을 소유하고 있는 것으로 보거나 1세대 1주택으로 보아 ` +
        `제154조제1항이 적용되는 주택으로서 같은 항의 요건을 모두 충족하는 주택) 등에 해당하는 주택을 중과 대상에서 제외합니다`;
  return (
    `${lead}「세대 보유 주택 수」(${n}채)와 조정대상지역 여부만으로 ` +
    `${SURCHARGE_HOUSEHOLD_LABEL[n >= 3 ? "multi_house_3plus" : "multi_house_2"]} 중과를 적용했습니다. ${clauses} — ${tail}`
  );
}

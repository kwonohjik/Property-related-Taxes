/**
 * 양도소득세 **세율 결정** 헬퍼 (순수 함수) — 「소득세법」 §104 축.
 *
 *   H-7:  calcTax             — 세액 결정 (T-1 ~ T-4, + T-1.5 부수토지 일체과세)
 *   H-7a: compareWithClause1  — §104① **후단**(둘 이상 호에 해당하면 큰 산출세액)
 *
 * 인접 축은 각각 별 파일이다 — 아래는 **기존 import 경로 유지를 위한 재수출**뿐이다:
 *   · §114조의2 가산세  → transfer-tax-building-penalty.ts  (재수출 O)
 *   · 감면(조특법 §127⑦) → transfer-tax-reductions-calc.ts   (재수출 O)
 *   · §104 각 호 분류·버킷 키 → transfer-tax-rate-clause.ts   (재수출 O)
 *   · 부수토지 일체과세 세율  → appurtenant-land-rate.ts       (재수출 O)
 *   · 다필지 분리(영 §166)   → transfer-tax-multi-parcel-branch.ts
 *     ⚠️ **재수출하지 않는다** — 그쪽이 `calcTax`를 쓰므로 되받으면 순환이 된다.
 */

import {
  applyRate,
  calculateProgressiveTax,
  calculateHoldingPeriod,
} from "./tax-utils";
import {
  appurtenantCardFollowsSurchargeRate,
  appurtenantCardSurchargeRateInput,
} from "./appurtenant-card-surcharge";
import { resolveSurchargeApplication } from "./transfer-tax-surcharge-predicate";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
// ⚠️ 타입만 가져온다 — `transfer-tax-helpers`는 DB 조회 코드(`lib/db/tax-rates`)를 불러오고, 이 파일은 결과 화면(클라이언트)도 쓴다.
import type { ParsedRates } from "./transfer-tax-helpers";
import { resolveCompanionLandRate } from "./appurtenant-land-rate";
import { APPURTENANT_LAND_HOUSING_RATE_FROM } from "./appurtenant-land-rate";
import { appurtenantCardHouseHoldingMonths } from "./land-only-owner-household";
import { rateHoldingBasis } from "./rate-holding-months";
import { resolveSurchargeAddonRate, resolveSurchargeReliefRate } from "./data/multi-house-surcharge-rate-history";
import { LOCAL_NON_BUSINESS_ADDON_RATE, resolveLocalSurchargeAddonRate } from "./data/local-surcharge-rate-history";
import { resolveShortTermRate, type ShortTermAssetClass } from "./data/short-term-rate-history";
import type { ShortTermRateResolution } from "./data/short-term-rate-history";
// re-export — 기존 import 경로 하위 호환 유지
export {
  resolveCompanionLandRate,
  type CompanionLandRateInput,
  type PrimaryContextForCompanionRate,
  type CompanionLandRateResolution,
} from "./appurtenant-land-rate";
import type { TransferTaxInput } from "./types/transfer.types";
import {
  type RateClause,
  type SpecialRateBasis,
  shortTermClause,
  unifiedShortTermClause,
  surchargeClause,
  clauseSet,
} from "./transfer-tax-rate-clause";
// 종전 import 경로 하위 호환 — 호 축 심볼은 이 모듈에서 계속 가져올 수 있다.
export {
  type RateClause,
  PROGRESSIVE_RATE_CLAUSES,
  clauseBucketKey,
} from "./transfer-tax-rate-clause";
import { isCrisisAcqExempt, TRANSFER, TRANSFER_REDUCTION_ARTICLE } from "./legal-codes";
import { REDEVELOPMENT } from "./legal-codes";
import { UNSOLD_98_FLAT_RATE, UNSOLD_98_FLAT_RATE_LABEL } from "./transfer-reductions/unsold-98-constants";
import { judgeNblRateDeferral } from "./data/nbl-rate-deferral-era";
import type { NblSurchargeExclusionReason } from "./types/transfer-result.types";
import { shortTermWinsOverSurchargeNote, surchargeWinsShortTermNote } from "./transfer-tax-surcharge-short-term-note";
// re-export — §114조의2 가산세 축은 별 파일로 옮겼으나 기존 import 경로를 유지한다.
export { calculateBuildingPenalty, resolveExtensionPenaltyBase } from "./transfer-tax-building-penalty";

// ============================================================
// H-7: calcTax — 세액 결정 (T-1 ~ T-4)
// ============================================================


export interface CalcTaxResult {
  calculatedTax: number;
  surchargeType?: string;
  surchargeRate?: number;
  appliedRate: number;
  progressiveDeduction: number;
  surchargeSuspended: boolean;
  shortTermNote?: string;
  /** 비사업용 토지 +10%p 중과배제(기본세율) — 사유는 `nblSurchargeExcludedBy`. 장특은 표1 유지. */
  nblSurchargeExcluded?: boolean;
  /** `nblSurchargeExcluded`의 사유 — 취득일 기준 부칙 제9270호 §14① 또는 양도일 기준 §104⑥·제12169호 부칙 제20조 */
  nblSurchargeExcludedBy?: NblSurchargeExclusionReason;
  /** 적용된 §104 호 — §104⑤2호 단서(동일 호 합산) 판정용. 조특법 특칙 등 §104 밖이면 undefined. */
  rateClause?: RateClause;
  /** §104 밖 세율 특례 표지(조특법 §98 20%) — 신고서 ③ 코드 표시 전용. 그룹핑·세액에는 쓰지 않는다. */
  specialRateBasis?: SpecialRateBasis;
  /**
   * 비사업용 토지(§104①8호)인데 §104① 후단 비교에서 **단기세율(2·3호)이 채택**된 경우 — 신고서 ③ 세율구분 코드 표시 전용 표지(NBL2611-V9-RI05).
   * `rateClause`가 단기 호(`104-1-2`·`104-1-3`)라 호만으로는 비사업용 토지인지 알 수 없다. 별지 제84호서식은 이 경우를
   * ⑩ 1-35(1~2년)·⑪ 1-36(1년 미만) «비사업용토지»로 적는다(② 1-15·③ 1-20은 비사업용이 아닌 자산). 세액·그룹핑에는 쓰지 않는다.
   * 중과배제(`nblSurchargeExcluded`)로 가산이 0인 경우에는 싣지 않는다 — 그때는 비사업용토지로 중과하지 않는 해석이라 코드 분류를 단정하지 않는다.
   */
  nonBusinessLandShortTerm?: boolean;
  /**
   * 이 자산이 **해당**하는 §104 호 **전부**(문자열 오름차순 정렬).
   *
   * `rateClause`는 §104① 후단·§104⑦ 후단이 고른 **승자**라 「해당 호 집합」을 표현하지 못한다.
   * 그런데 §104⑤2호 **단서**는 「동일한 호의 세율이 적용되고, 그 **적용세율이 둘 이상**인 경우
   * … **각 해당 호별** 세율을 적용하여 산출한 세액 중 **큰** 산출세액」이라 그 집합을 요구한다.
   * ⇒ 다건 그룹핑 키는 이 배열을 써야 승패에 오염되지 않는다
   *   (계획서 `docs/02-design/features/transfer-rate-clause-candidates.plan.md`).
   *
   * ⚠️ **정렬은 결정적이어야 한다** — 순서가 흔들리면 키가 갈려 입력 순서 의존이 재발한다(R-3).
   * `undefined`는 「해당 호를 단정할 수 없음」이다(조특법 특칙 등) — **묶지 않는 것이 안전측**.
   */
  candidateClauses?: RateClause[];
  /**
   * §104⑤2호 **버킷 키 전용** 단일세율 — 1호와 특례 단일세율 호(2·3·10호·일체과세)에 함께
   * 해당하는 자산은 승패와 무관하게 이 값으로 키를 만든다(`clauseBucketKey`). 결과 화면에는 쓰지 않는다.
   */
  bucketFlatRate?: number;
  /**
   * §104⑦이 후보인 주택의 **완화 가산율**(§104⑧) — 완화 대상일 때만 있고, 단기세율이 이겨도 싣는다.
   * 같은 호라도 이 값이 다르면 합산 · 차손 통산의 단위가 다르다(계획서 Q-9 · 영 §167의2①).
   */
  surchargeReliefRate?: number;
}


/**
 * 누진세율 산출세액 + 적용구간(표시용 baseRate·deduction)을 일괄 계산.
 *
 * brackets는 max 오름차순 정렬 전제 (progressiveRateSchema transform이 보장).
 * calcTax의 T-1.5·T-2·T-2.5·T-3·T-4 5개 분기가 공유 — 중복 제거 + 정렬 가정 단일화.
 */
export function computeBracketBreakdown(
  taxBase: number,
  brackets: ParsedRates["brackets"],
): { progressiveTax: number; baseRate: number; deduction: number } {
  const progressiveTax = calculateProgressiveTax(taxBase, brackets);
  const bracket = brackets.find((b) => taxBase <= (b.max ?? Infinity));
  return {
    progressiveTax,
    baseRate: bracket?.rate ?? brackets[brackets.length - 1].rate,
    deduction: bracket?.deduction ?? 0,
  };
}

/**
 * §104① **후단** — 「하나의 자산이 다음 각 호에 따른 세율 중 둘 이상에 해당할 때에는
 * 해당 세율을 적용하여 계산한 양도소득 산출세액 중 **큰 것**을 그 세액으로 한다」
 *
 * 1호는 「제94조제1항제1호·제2호 및 제4호에 따른 자산」으로 **자산 종류만** 특정한다 —
 * 보유기간·등기·용도 한정이 **없다**. 그래서 특례 호에 해당하는 자산도 **1호에 함께 해당**하고,
 * 두 산출세액 중 큰 것이 그 자산의 산출세액이 된다.
 * (계획서 `docs/02-design/features/transfer-104-1-latter-short-term.plan.md` §6-B)
 *
 * ### 어디에 적용하는가 — 「독립 세율」 호에만
 *
 * | 호 | 세율 구조 | 1호가 이길 수 있나 |
 * |---|---|---|
 * | 8호(비사토)·§104⑦(다주택 중과) | **§55① 누진 + 가산** | **불가** — 가산 ≥ 0이라 항등식으로 1호 이상 |
 * | 2·3호(단기)·10호(미등기)·영§167의5(부수토지 일체과세) | **독립 단일세율** | **가능** — 세율표에 종속 |
 *
 * ⇒ 전자는 호출하지 않는다(순수 no-op). 후자는 **항상** 호출한다 — 「40%는 누진 45%보다
 * 낮으니 …」 같은 **세율값 가정을 코드에 심지 않기 위해서**다. 세율은 DB(`tax_rates`)에서
 * 오므로 누진 최고세율이 오르면 그 가정이 조용히 깨진다.
 *
 * 🔑 **1호는 승패와 무관하게 후보에 싣고, 버킷 키에는 특례 단일세율(`bucketFlatRate`)을 남긴다**
 *   (2026-10-16 Q-F1 α — 계획서 `transfer-104-5-split-nonhouse-followups.plan.md` §1).
 *   종전에는 1호가 **이길 때만** 실었다. 그러면 1~2년 40% 자산이 과세표준 1,318,800,000을 넘는
 *   순간 버킷이 바뀌어, 경계 아래 40% 자산과의 §104⑤2호 단서 합산이 1원 차이로 켜졌다 꺼졌다
 *   (1원 절벽 — Q3가 없앤 「해당 호는 같은데 승자만 갈림」 E-2ⓐ와 같은 결함). 세율을 함께 싣는
 *   이유는 종전과 같다 — 세율 없이 1호만 실으면 `clauseBucketKey`가 누진 호 포함으로 판정해
 *   40% 비주택과 60% 주택 단기가 같은 버킷이 된다(`presale-clause-1-bucket-guard.anchor.test.ts`).
 *   ⚠️ 이 함수를 부르는 **모든** 경로가 같이 실어야 한다 — 하나라도 빠지면 일체과세 70%와 일반
 *   1년 미만 주택 70%처럼 같은 호·같은 세율이 다른 버킷으로 갈린다(사례 28 1원).
 *
 * @param specialTax     특례 호로 계산한 산출세액
 * @param specialClauses 그 특례 호(들) — 1호가 이겨도 「해당 호」로 함께 싣는다
 * @param bucketFlatRate 특례 단일세율 — 1호 결과에도 버킷 키 세율로 싣는다(생략하면 싣지 않음)
 * @returns 1호가 **더 크면** 1호 결과, 아니면 `null`(호출부가 특례 결과를 그대로 반환)
 */
/**
 * §104①4호(조정대상지역 주택분양권 50%)가 적용됐을 때, 단서(영 §167의6)가 **왜** 성립하지
 * 않았는지 결과 화면에 덧붙인다 — 「불성립 사유」가 안 보이면 사용자가 50%를 결함으로 오인한다
 * (DoD "결과 화면에 단서 적용/불성립 사유가 보이는지 확인").
 */
/** US-81 고지의 조문 — 배제한 특칙 조문만 밝힌다. 주입 조문을 모르면(직접 호출 등) 세 조문을 함께 적는다. */
function suppressedShortTermArticle(by: TransferTaxInput["suppressShortTermRateBy"]): string {
  if (by === "unsold_98_3") return TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_3;
  if (by === "unsold_98_5") return TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_5;
  if (by === "unsold_98_6") return TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_6;
  return `${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_3}·${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_5}·${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_6}`;
}

function presaleRightClause4UnmetNote(input: TransferTaxInput): string {
  if (input.propertyType !== "presale_right") return "";
  const unmet: string[] = [];
  if (input.householdHousingCount !== 0) unmet.push("무주택");
  if (input.presaleRightNoOtherRight !== true) unmet.push("다른 분양권 미보유(영 §167의6 1호)");
  if (input.presaleRightAgeOrSpouseMet !== true) unmet.push("30세 이상 또는 배우자 있음(영 §167의6 2호)");
  if (unmet.length > 0) return ` — 단서 미확인: ${unmet.join("·")}`;
  // 세 요건이 모두 확인됐는데도 4호가 적용됐다면 영 §167의6 시행 전(2018.2.13 전) 양도분이다.
  return " — 해당 양도일에는 영 제167조의6이 아직 시행되지 않아(2018.2.13 시행) 단서를 적용할 수 없습니다";
}

/** §104①3호·4호 동률(조정대상지역 주택분양권 1년 미만, 2018.1.1.~2021.5.31. 양도) — 호·세액은 3호 그대로, 4호에도 해당함만 밝힌다. */
function presaleRightClause4TiedNote(resolution: ShortTermRateResolution | null): string {
  if (!resolution?.clause4Tied) return "";
  return ` — 조정대상지역 주택분양권 세율(${TRANSFER.TAX_RATE_REGULATED_PRESALE_RIGHT})에도 해당하나 세율이 같아(${Math.round((resolution.rate ?? 0) * 100)}%) 보유기간 세율(${TRANSFER.TAX_RATE_SHORT_UNDER_1Y})로 적용`;
}

export function compareWithClause1(
  taxBase: number,
  brackets: ParsedRates["brackets"],
  specialTax: number,
  specialClauses: readonly (RateClause | undefined)[] | undefined,
  specialLabel: string,
  bucketFlatRate?: number,
): CalcTaxResult | null {
  const { progressiveTax, baseRate, deduction } = computeBracketBreakdown(taxBase, brackets);
  // 「큰 것」이므로 **동률에서는 바뀌지 않는다** — 특례 호가 그대로 적용 호로 남는다.
  if (progressiveTax <= specialTax) return null;
  return {
    calculatedTax: progressiveTax,
    appliedRate: baseRate,
    progressiveDeduction: deduction,
    surchargeSuspended: false,
    shortTermNote: `§104① 후단: ${specialLabel} 산출세액보다 §55① 누진세액이 커 1호를 적용`,
    rateClause: "104-1-1",
    candidateClauses: clauseSet("104-1-1", ...(specialClauses ?? [])),
    ...(bucketFlatRate !== undefined ? { bucketFlatRate } : {}),
  };
}

/**
 * 특례 단일세율이 **이긴** 쪽 반환의 후보 — 1호를 함께 싣고 그 세율을 버킷 키로 남긴다.
 * `compareWithClause1`의 1호 결과와 **같은 키**가 되어야 승패에 따라 버킷이 갈리지 않는다(Q-F1 α).
 */
function withClause1Candidate(
  specialClause: RateClause,
  flatRate: number,
): Pick<CalcTaxResult, "candidateClauses" | "bucketFlatRate"> {
  return { candidateClauses: clauseSet("104-1-1", specialClause), bucketFlatRate: flatRate };
}

export function calcTax(
  taxBase: number,
  parsedRates: ParsedRates,
  rawInput: TransferTaxInput,
  multiHouseSurchargeResult?: MultiHouseSurchargeResult,
): CalcTaxResult {
  // 중과 대상 짝 주택의 부수토지 카드는 §104⑦ 후단 비교의 보유기간을 짝 주택 취득일로 본다(`appurtenant-card-surcharge.ts`).
  const input = appurtenantCardSurchargeRateInput(rawInput);
  const { brackets, surchargeRates, surchargeSpecialRules } = parsedRates;
  // 가산율 **값**만 기준(국세 · 지방)에 따라 다르다 — 중과 대상 · 배제 판정과 세율 비교 순서는 같다.
  const isLocal = parsedRates.surchargeBasis === "local";
  const multiHouseAddonRate: typeof resolveSurchargeAddonRate = isLocal ? resolveLocalSurchargeAddonRate : resolveSurchargeAddonRate;

  // T-1: 미등기 70% 단일세율 (§104①10호)
  if (input.isUnregistered && surchargeRates.unregistered) {
    const flatRate = surchargeRates.unregistered.flatRate;
    const unregisteredTax = applyRate(taxBase, flatRate);
    // §104① 후단 — 10호는 §55①과 무관한 **독립 세율**이라 비교한다(현행 70% > 45%로 늘 10호 승).
    // ※ §104⑦ 중과와의 우열은 별개 축이고 **비교하지 않는 것이 맞다** — ④·⑦ 후단이 비교 대상을
    //   「제1항제2호 또는 제3호」로 한정 열거해 10호를 뺐다(계획서 C-6d ·
    //   `unregistered-104-7-precedence.anchor.test.ts`).
    const clause1 = compareWithClause1(taxBase, brackets, unregisteredTax, ["104-1-10"], "미등기 70%", flatRate);
    if (clause1) return clause1;
    return {
      calculatedTax: unregisteredTax,
      appliedRate: flatRate,
      progressiveDeduction: 0,
      surchargeSuspended: false,
      rateClause: "104-1-10",
      ...withClause1Candidate("104-1-10", flatRate),
    };
  }

  // T-1.5: 부수토지 일체과세 세율 분기 (영 §167의5, landNature 명시 입력 기반)
  // companion 토지 자산에 manualHoldingPeriodOverride 또는 landNature/primaryContext가 있으면
  // resolveCompanionLandRate로 세율을 결정하고 조기 반환.
  // [법령 근거] §104①2호 괄호("주택…이에 딸린 토지…포함…이하 이 항에서 같다")·영§167의5
  //            — 주택과 일체과세. §104①후단 — 큰 산출세액 세율.
  //            기재부 재산세제과-1354(2022.10.27) / 조심 2024인3140(2024.9.3. 기각)
  //            ※ 영 §154⑦은 §89①3호가 위임한 비과세 축 — 세율 축과 구분한다(배율은 동일).
  if (
    input.propertyType === "land" &&
    (input.manualHoldingPeriodOverride !== undefined ||
      input.landNature === "appurtenant_to_housing" ||
      input.primaryContextForCompanionRate !== undefined)
  ) {
    const ctx = input.primaryContextForCompanionRate;
    const companionArea =
      // companion의 면적 정보는 acquisitionArea 또는 nonBusinessLandDetails?.landArea에서 추출
      input.acquisitionArea ??
      input.nonBusinessLandDetails?.landArea;

    const resolution = resolveCompanionLandRate(
      {
        assetKind: "land",
        area: companionArea,
        manualHoldingPeriodOverride: input.manualHoldingPeriodOverride,
        // 다른 세대 토지만 본인 주택의 부수토지 카드는 일반 토지다 — 자동 일체과세만 끈다(수동 오버라이드는 위 입력이라 그대로 먼저 처리된다).
        // 중과 대상 짝 주택의 카드도 일체과세 분기(주택 단기 70/60·누진 조기 반환)를 끈다 — §104⑦ 경로가 큰 세액을 정한다. 수동 지정은 그대로 먼저 처리된다.
        // 2014.1.1. 전 양도분은 §104① 주택 괄호에 «이에 딸린 토지»가 없다 — 토지 자신의 보유기간 세율(아래 일반 경로)이다(`APPURTENANT_LAND_HOUSING_RATE_FROM`).
        landNature:
          input.appurtenantHouseVerdict?.houseLandOnlyOtherHousehold === true ||
          appurtenantCardFollowsSurchargeRate(input) ||
          input.transferDate < new Date(APPURTENANT_LAND_HOUSING_RATE_FROM)
            ? undefined
            : input.landNature,
      },
      ctx
        ? {
            propertyType: ctx.propertyType,
            holdingMonths: appurtenantCardHouseHoldingMonths(input.appurtenantHouseVerdict, input.transferDate, ctx.holdingMonths, input.acquisitionDate),
            buildingFootprintArea: ctx.buildingFootprintArea,
            isUrbanArea: ctx.isUrbanArea,
            appurtenantLandZone: ctx.appurtenantLandZone,
            bundledSaleMode: ctx.bundledSaleMode,
          }
        : {
            // manualHoldingPeriodOverride만 있고 primaryContext 없는 경우:
            // 조건 판정 없이 수동 오버라이드만 적용 (자동 분기 조건 충족 의미 없음)
            propertyType: "land",
            holdingMonths: 999, // landNature 체크 전에 applied=false → 수동 오버라이드만 동작
          },
      // 영 §167의5 배율 경과조치(2022.1.1.) — 양도일 미전달 시 과거 양도분에 3배 오적용.
      input.transferDate,
    );

    if (resolution.applied) {
      if (resolution.manualProgressive) {
        // 누진세율 강제 (수동 또는 주택 2년 이상 보유 포괄적 일체과세)
        const { progressiveTax, baseRate, deduction } = computeBracketBreakdown(taxBase, brackets);
        return {
          calculatedTax: progressiveTax,
          appliedRate: baseRate,
          progressiveDeduction: deduction,
          surchargeSuspended: false,
          shortTermNote: resolution.appliedReason
            ? `부수토지 일체과세(§104①2호·영§167의5): 누진세율`
            : "수동 지정: 누진세율",
          rateClause: "104-1-1",
          candidateClauses: clauseSet("104-1-1"),
        };
      }
      if (resolution.manualRate !== undefined) {
        // 단일세율 강제 (수동 또는 주택 단기보유 70%/60%)
        const isManualOverride = input.manualHoldingPeriodOverride !== undefined;
        // §104① 후단 — **자동 분기(주택 단기 §104①2·3호)일 때만** 비교한다.
        // 수동 오버라이드는 사용자가 세율을 강제한 것이라 해당 호를 단정할 수 없고
        // (그래서 아래 반환도 `rateClause`를 싣지 않는다) 후단의 전제가 성립하지 않는다.
        const manualClause = unifiedShortTermClause(resolution.manualRate);
        if (!isManualOverride) {
          const manualClause1 = compareWithClause1(
            taxBase,
            brackets,
            applyRate(taxBase, resolution.manualRate),
            [manualClause],
            `부수토지 일체과세 ${Math.round(resolution.manualRate * 100)}%`,
            manualClause ? resolution.manualRate : undefined,
          );
          if (manualClause1) return manualClause1;
        }
        return {
          calculatedTax: applyRate(taxBase, resolution.manualRate),
          appliedRate: resolution.manualRate,
          progressiveDeduction: 0,
          surchargeSuspended: false,
          shortTermNote: isManualOverride
            ? `수동 지정: ${Math.round(resolution.manualRate * 100)}%`
            : `부수토지 일체과세(§104①2호·영§167의5): ${Math.round(resolution.manualRate * 100)}%`,
          // 수동 오버라이드는 사용자가 세율을 강제한 것이라 적용 호를 알 수 없다 → undefined(묶지 않음).
          ...(isManualOverride
            ? {}
            : {
                rateClause: manualClause,
                ...(manualClause
                  ? withClause1Candidate(manualClause, resolution.manualRate)
                  : { candidateClauses: clauseSet(manualClause) }),
              }),
        };
      }
      if (resolution.unifiedRate !== undefined) {
        // 자동 분기: 부수토지 일체과세 (70% 또는 60%)
        // 한도 초과분(excessArea > 0)이 있어도 단건 엔진에서는 전체 taxBase에 단일세율 적용.
        // 초과분 분리는 aggregate/route 레이어에서 companion을 별도 자산으로 분리하여 처리.
        //
        // §104① 후단 — 여기서 강제되는 것은 주택 단기세율(§104①2·3호)이라 **독립 세율**이다.
        // 그 토지도 §94①1호 자산이므로 1호에 함께 해당한다 ⇒ 비교한다.
        const unifiedClause = unifiedShortTermClause(resolution.unifiedRate);
        const unifiedClause1 = compareWithClause1(
          taxBase,
          brackets,
          applyRate(taxBase, resolution.unifiedRate),
          [unifiedClause],
          `부수토지 일체과세 ${Math.round(resolution.unifiedRate * 100)}%`,
          unifiedClause ? resolution.unifiedRate : undefined,
        );
        if (unifiedClause1) return unifiedClause1;
        return {
          calculatedTax: applyRate(taxBase, resolution.unifiedRate),
          appliedRate: resolution.unifiedRate,
          progressiveDeduction: 0,
          surchargeSuspended: false,
          shortTermNote: `부수토지 일체과세(§104①2호·영§167의5): ${Math.round(resolution.unifiedRate * 100)}%`,
          rateClause: unifiedClause,
          ...(unifiedClause
            ? withClause1Candidate(unifiedClause, resolution.unifiedRate)
            : { candidateClauses: clauseSet(unifiedClause) }),
        };
      }
    }
    // applied=false → 기존 경로(본래 보유기간 기준) 계속 진행
  }

  // 술어는 `transfer-tax-surcharge-predicate.ts` **단일 소스**다 (2026-08-25).
  // 종전에는 이 자리와 `transfer-tax.ts` STEP 4 앞에 같은 판정이 복제돼 있었고,
  // 두 복제본 모두 `redevelopment_apt`를 빠뜨렸다 — 같은 파일 `isHousingLikeProp`(:434)이
  // 「신축APT는 주택」으로 단기세율을 매기는 것과 정면으로 모순이었다.
  // ⚠️ **세율 축(`isRateSurchargeApplied`)도 leaf에서 받는다** — 종전에는 이 아래에서
  //   `multiHouseSurchargeResult.surchargeApplicable`을 **직접** 읽어 leaf를 우회했고,
  //   그래서 자산 게이트(§104⑦ 「주택」)가 세율에 닿지 못했다(실측: 입주권 정밀 경로 0.68).
  const application = resolveSurchargeApplication(input, multiHouseSurchargeResult, surchargeSpecialRules);
  const { isSuspended: suspended, effectiveSurchargeType, reliefHouse } = application;
  // SR1225-58 — 지방 기준 병기 계산(`transfer-tax-local-crisis-notice.ts`)만 다주택 중과의 위기 취득 세율 배제를 무시한다(지방세법 §103의3⑩ — Q-35).
  const surchargeApplicable =
    application.isRateSurchargeApplied || (isLocal && input.assumeLocalCrisisSurcharge === true && application.rateSurchargeStatutoryExcluded === true && !suspended);
  // §104⑧ 완화 가산율 — 소득세에만 있다(지방세법 §103의3은 그대로).
  const reliefRate =
    !isLocal && reliefHouse === "yes" && effectiveSurchargeType !== "none"
      ? (resolveSurchargeReliefRate(input.transferDate, effectiveSurchargeType) ?? undefined)
      : undefined;
  const reliefEcho = reliefRate === undefined ? {} : { surchargeReliefRate: reliefRate };

  const roundRate = (r: number) => Math.round(r * 10000) / 10000;

  // P5 특례 (조특법 §98①1호): 세율 20% 단일 — 「같은 법 **제104조제1항**에도 불구하고」 누진·단기세율을 대체한다.
  // STEP 7에서 eligible 시 forceFlatRate20 주입 (엔진 내부 플래그).
  // 🔑 중과(§104⑦)는 대체하지 않는다 — Q-11 (b) 사용자 결정 2026-11-08. §104⑦은 「제1항에도 불구하고」로 시작하지 않는 별개 항이고,
  //   소령 §167의3①3호가 §98 주택 중 「5년 이상 임대한」 것만 중과에서 빼는 것은 20%가 중과를 덮지 않는다는 구조적 근거다.
  //   임대 확인(3호)이 있으면 `surchargeApplicable`이 이미 false다. 정면 해석례는 없다 — 결과에 확인 필요를 고지한다
  //   (`transfer-tax-unsold98-rate-notice.ts`).
  if (input.forceFlatRate20 && !surchargeApplicable) {
    return {
      calculatedTax: applyRate(taxBase, UNSOLD_98_FLAT_RATE),
      appliedRate: UNSOLD_98_FLAT_RATE,
      progressiveDeduction: 0,
      surchargeSuspended: false,
      shortTermNote: `조특법 §98①1호 — 양도소득세 세율 ${UNSOLD_98_FLAT_RATE_LABEL} (§104① 불구)`,
      specialRateBasis: "unsold_98",
    };
  }

  // 보유기간 기산 (§104② — 상속은 피상속인·**이월과세**는 증여자 취득일, 사례 48 승계조합원은 준공일).
  // 판정은 `transfer-rate-holding-basis.ts` 단일 소스. **단순 증여(`gift`)는 통산하지 않는다** —
  // §104②2호의 대상은 「§97의2①에 **해당하는 자산**」뿐이고 단서는 3개 호 한정 열거다.
  // T-2 비사업용 토지 §104①후단 비교와 T-2.5 단기 특례세율이 공유.
  // MHS2612-MS-28 — 세율 보유기간·재개발 준공일 기산은 leaf 단일 소스(`rateHoldingBasis`, MS-20 O-38 포함).
  const { months: holdingMonthsTotal, redevBasisUsed } = rateHoldingBasis(input);

  // T-2: 비사업용 토지 누진 + 10%p (§104①8호)
  if (input.isNonBusinessLand && surchargeRates.non_business_land) {
    // 부칙 §9270호 §14① — 2009.3.16~2012.12.31 취득 토지는 +10%p 중과 배제(→§104①1호 기본누진). 장특은 표1 유지.
    const nblAcqExcluded = isCrisisAcqExempt(input.landAcquisitionDate ?? input.acquisitionDate);
    // 양도일 기준 한시 유예 — 2009.3.16.~2015.12.31. 양도 + 지정지역 아님(§104⑥ · 제12169호 부칙 제20조). 모름은 중과 유지 + 확인 필요.
    const nblDeferralVerdict = judgeNblRateDeferral({ transferDate: input.transferDate, isDesignatedArea: input.isDesignatedArea });
    const nblTransferDeferred = nblDeferralVerdict === "deferred";
    // 두 사유는 효과가 같다(가산 0 · 해당 호 = §104①1호). 사유가 겹치면 영구 배제인 취득일 기준을 먼저 적는다.
    const nblCrisisExcluded = nblAcqExcluded || nblTransferDeferred;
    const nblExcludedBy: NblSurchargeExclusionReason | undefined = nblAcqExcluded
      ? "crisis_acquisition"
      : nblTransferDeferred
        ? "transfer_deferral"
        : undefined;
    const additionalRate = nblCrisisExcluded ? 0 : isLocal ? LOCAL_NON_BUSINESS_ADDON_RATE : surchargeRates.non_business_land.additionalRate;
    // 단일 필지 기준면적 초과분 부분 면적안분(목장 §168의10③·기타토지 §168의11①) — 중과분(+10%p)만 비사업용 면적비율로 안분(누진 기본세액은 전체 taxBase). 연접 다필지(§168의11⑤)·복합용도(§168의11⑥) 미구현
    const ratio = input.nonBusinessLandAreaRatio ?? 1;
    const { progressiveTax, baseRate, deduction } = computeBracketBreakdown(taxBase, brackets);
    const surchargedBase = applyRate(taxBase, ratio); // ratio=1이면 surchargedBase=taxBase (회귀)
    const surchargeAmount = applyRate(surchargedBase, additionalRate);
    const nblTax = progressiveTax + surchargeAmount;

    // §104① 후단 — 하나의 자산이 둘 이상의 호에 해당하면 큰 산출세액을 적용.
    // 비사업용 토지(§104①8호)를 단기보유하면 토지 단기세율(1년 미만 50%·1~2년 40%, §104①3·2호)과
    // 비교하여 큰 세액. 토지이므로 주택 단기세율(70%/60%)이 아닌 50%/40% 사용.
    const nblShortTermRate =
      holdingMonthsTotal < 12 ? 0.50 :
      holdingMonthsTotal < 24 ? 0.40 :
      null;
    // 부칙 §9270호 §14①로 가산이 배제되면 **해당 호 자체가 §104①1호**다 — 정본
    // `legal-codes/surcharge-transition.ts:42`가 「중과세율 배제(→**§104①1호 기본세율**,
    // 보유 2년 미만이면 §104①2·3호 단기)」로 확정한 해석이다(「기획재정부 재산세제과-1422」
    // 2023.12.26. · 서울행정법원 2024구단72950).
    //
    // 2026-08-02 Q2 — 종전에는 가산이 0인데도 호 표기가 `"104-1-8"`이라 **일반 비사업용 토지와
    //   같은 버킷**에 들어갔다. 합산 대표가 위기취득이면 가산이 통째로 사라지고 아니면
    //   위기취득분에까지 가산이 붙어 **순서 의존 36,600,000**이었다(계획서 §9).
    const nblBaseClause: RateClause = nblCrisisExcluded ? "104-1-1" : "104-1-8";
    // §104① 후단 비교 대상이 되는 **해당 호 집합** — 승자와 무관하게 아래 두 반환이 **공유**한다.
    // 2년 이상이면 단기 호에 해당하지 않아 하나뿐이다.
    //
    // ※ 8호 ↔ **1호**는 비교하지 않는다 — 8호 세액은 「§55① 누진 + 가산(≥0)」이라 **항등식으로**
    //   1호 이상이다(`compareWithClause1` 표). 위기취득 배제로 가산이 0이면 동률인데, 그때는
    //   `nblBaseClause` 자체가 `"104-1-1"`이라 이미 1호다. 단기 호는 독립 세율이라 아래에서 비교한다.
    const nblCandidates = clauseSet(
      nblBaseClause,
      nblShortTermRate !== null ? shortTermClause(holdingMonthsTotal) : undefined,
    );
    if (nblShortTermRate !== null) {
      const nblShortTermTax = applyRate(taxBase, nblShortTermRate);
      if (nblShortTermTax > nblTax) {
        return {
          calculatedTax: nblShortTermTax,
          appliedRate: nblShortTermRate,
          progressiveDeduction: 0,
          surchargeSuspended: false,
          shortTermNote: `보유기간 ${holdingMonthsTotal < 12 ? "1년" : "2년"} 미만 단기세율 적용 (§104①후단: 비사업용 누진세액과 비교한 큰 세액)`,
          ...(nblCrisisExcluded ? { nblSurchargeExcluded: true, nblSurchargeExcludedBy: nblExcludedBy } : {}),
          // NBL2611-V9-RI05 — 신고서 ③ 코드가 «비사업용토지 단기»(1-35·1-36)로 적도록 표지를 싣는다(세액 무영향).
          ...(nblCrisisExcluded ? {} : { nonBusinessLandShortTerm: true }),
          // 8호가 아니라 단기세율(2·3호)이 채택됐다 — **적용** 호는 그쪽이다.
          // 다만 **해당** 호는 둘 다이므로 `candidateClauses`는 아래 8호 반환과 같다.
          rateClause: shortTermClause(holdingMonthsTotal),
          candidateClauses: nblCandidates,
        };
      }
    }
    return {
      calculatedTax: nblTax,
      surchargeType: nblCrisisExcluded ? undefined : "non_business_land",
      surchargeRate: nblCrisisExcluded ? undefined : roundRate(additionalRate),
      appliedRate: roundRate(baseRate + additionalRate * ratio), // 실효 가산율(면적비율 반영); 부칙배제 시 additionalRate=0 → baseRate
      progressiveDeduction: deduction,
      surchargeSuspended: false,
      ...(nblCrisisExcluded ? { nblSurchargeExcluded: true, nblSurchargeExcludedBy: nblExcludedBy } : {}),
      rateClause: nblBaseClause,
      candidateClauses: nblCandidates,
    };
  }

  // T-2.5: 단기보유 특례세율 (소득세법 §104①2~3호, 7~8호)
  // 사례 48 — 승계조합원 신축APT 양도 시 기산일 = 준공일 (사전-2019-법령해석재산-0649).
  // 보유기간 기산(`rateHoldingBasis`·holdingMonthsTotal)은 T-2 앞에서 계산됨 (§104② 공유).
  // 겸용 컴패니언 상가 카드(§154③ 본문 주택 의제)는 비과세만 주택이고 세율은 비주택이다(`nonHousingForRate`).
  const isHousingLikeProp =
    !input.nonHousingForRate &&
    (input.propertyType === "housing" ||
      input.propertyType === "right_to_move_in" ||
      input.propertyType === "presale_right" ||
      input.propertyType === "redevelopment_apt"); // 신축APT는 주택 — §104①2/3호 60%/70%
  // P3 특칙 (§98의3④·§98의5③·§98의6③): 세율 = §104①1호 강제 — 단기세율(§104①2·3호) 배제.
  // "§104①3호 불구" 법문이나 "세율은 1호" 강제이므로 2호(1년 미만)도 배제됨 (설계 검토 #4).
  /**
   * 🔴 **양도일(시행일) 축 도입 (2026-08-25 — S1-01).**
   *
   * 종전 식은 `input.transferDate`를 **한 번도 읽지 않고** 현행(2021-06-01 시행) 세율만 적용했다.
   * 그런데 「1년 미만 70% / 1~2년 60% / 2년 이상 분양권 60%」는 전부 **2021-06-01 시행분**이다
   * (법률 제17477호, 2020-08-18 공포). 그 전에는 §104①이 이렇게 달랐다(법제처 DRF 실독):
   *   · 1호 = §55① 누진 — **분양권 괄호 없음**
   *   · 2호 = 40%[주택·조합원입주권 **제외** ⇒ 누진]
   *   · 3호 = 50%(주택·조합원입주권 **40%**)
   *   · 4호 = **조정대상지역 주택분양권 50%** (2018-01-01 신설 → 2020-08-18 삭제)
   *
   * 같은 저장소가 §104⑦ 가산율은 `resolveSurchargeAddonRate`로, §55① 누진표는
   * `loadFallbackTransferRates(targetDate)`로 **이미 양도일 축을 타는데** 이 식만 빠져 있었다.
   * 수정신고·경정청구 화면과 다건 `taxYear`(min 2000)가 과거 양도일을 정면으로 지원하므로
   * 도달 가능한 결함이었다(실측: 2020-06-01 양도 분양권 5년 보유 — 60% 178,500,000 vs
   * 법정 누진 93,650,000 = **84,850,000원 과대**).
   *
   * 시행일별 표·근거는 `data/short-term-rate-history.ts` 주석 참조.
   */
  // 중과 대상 짝 주택의 부수토지 카드는 §104⑦ 후단 비교의 «제104조제1항제2호 또는 제3호» 세율이 **주택**(이에 딸린 토지를 포함한다) 세율이다 —
  // 토지 40%/50%로 비교하면 카드 줄이 «중과»로 남고, 카드가 대표 단위인 합산 버킷(역방향)은 단기 60%가 중과보다 큰데도 중과로 계산돼 순·역 합계가 갈린다
  // (계획서 `bundled-appurtenant-card-unit-share-and-rate-display.plan.md` O-10 · Q-2′ a).
  const cardAsHousingForShortRate = appurtenantCardFollowsSurchargeRate(input);
  const shortTermAssetClass: ShortTermAssetClass =
    input.propertyType === "presale_right"
      ? "presale_right"
      : isHousingLikeProp || cardAsHousingForShortRate
        ? "housing_or_right"
        : "other";
  const shortTermOpts = {
    isRegulatedArea: input.isRegulatedArea,
    // §104①4호 단서(영 §167의6) — 무주택 + 1호(다른 분양권 미보유) + 2호(연령·배우자)가
    // 모두 명시적으로 확인될 때만 단서가 성립한다(모름 = 혜택 불성립, Q-18 계획서 §4-4 별건 5).
    householdHasNoHouse: input.householdHousingCount === 0,
    presaleRightNoOtherRight: input.presaleRightNoOtherRight,
    presaleRightAgeOrSpouseMet: input.presaleRightAgeOrSpouseMet,
  };
  const shortTermResolution = input.suppressShortTermRate
    ? null
    : resolveShortTermRate(input.transferDate, holdingMonthsTotal, shortTermAssetClass, shortTermOpts);
  const shortTermFlatRate = shortTermResolution?.rate ?? null;
  // US-81 — §98의3④2호·§98의5③2호·§98의6③2호(세율 특칙)가 단기보유 세율을 배제한 경우, 배제하지 않았다면 단기세율이 걸렸을 때만 그 사실을 밝힌다.
  const suppressedShortTermNote =
    input.suppressShortTermRate &&
    resolveShortTermRate(input.transferDate, holdingMonthsTotal, shortTermAssetClass, shortTermOpts)?.rate != null
      ? `${suppressedShortTermArticle(input.suppressShortTermRateBy)} 세율 특칙 — 단기보유 세율 대신 기본세율 적용 (${TRANSFER.TAX_RATE})`
      : undefined;
  /**
   * 수유자(상속인 아닌 유증·사인증여) — §104②1호 통산을 하지 않아 단기세율이 갈렸을 때만 밝힌다
   * (계획서 `docs/00-pm/non-heir-bequest-followups.plan.md` §4-3 B). 사인증여는 서면4팀-3304가 직접 근거, 유증은 확인 필요.
   */
  const nonHeirRateNote = (() => {
    if (shortTermFlatRate === null || redevBasisUsed) return "";
    if (input.acquisitionCause !== "inheritance" || input.nonHeirBequest !== true || !input.decedentAcquisitionDate) return "";
    const heir = calculateHoldingPeriod(input.decedentAcquisitionDate, input.transferDate);
    const heirRate = resolveShortTermRate(input.transferDate, heir.years * 12 + heir.months, shortTermAssetClass, shortTermOpts)?.rate ?? null;
    if (heirRate === shortTermFlatRate) return "";
    return (
      " — 상속인이 아닌 사람이 유증·사인증여로 받은 자산이라 피상속인 취득일부터 통산하지 않았습니다" +
      "(소득세법 §104②1호 · 사인증여는 서면인터넷방문상담4팀-3304, 유증은 직접 해석이 없어 확인 필요)"
    );
  })();
  // MHS2612-MS-20 (O-38) — 준공일 기산으로 단기세율이 선 경우만 밝힌다. 토지 출자는 장특이 따로 센다는 것도 한 결과에 함께 보인다.
  const redevRateBasisNote = redevBasisUsed
    ? ` — 신축주택 취득시기(사용승인서 교부일 · ${TRANSFER.SELF_BUILT_ACQUISITION_DATE})부터 보유기간을 셌습니다` +
      (input.redevelopment?.isSuccessorMember === true ? "" : `(장기보유특별공제 보유기간은 이와 따로 ${REDEVELOPMENT.LTHD_PERIOD} 구분대로 셉니다)`)
    : "";
  const shortTermNote =
    shortTermFlatRate === null
      ? undefined
      : (shortTermResolution?.clause === "104-1-4"
        ? `조정대상지역 주택분양권 50% 세율(${TRANSFER.TAX_RATE_REGULATED_PRESALE_RIGHT} — 2018.1.1~2021.5.31 양도분)${presaleRightClause4UnmetNote(input)}`
        : shortTermResolution?.clause4Excluded
          ? `단서(${TRANSFER.PRESALE_RIGHT_NO_HOUSE_PROVISO}) 요건 충족으로 ${TRANSFER.TAX_RATE_REGULATED_PRESALE_RIGHT}(조정대상지역 주택분양권 50%)가 배제되어 보유기간별 특례세율만 적용`
          : shortTermResolution?.clause === "104-1-1"
            ? `분양권 60% 세율(${TRANSFER.TAX_RATE_BASIC_CLAUSE})`
            : holdingMonthsTotal < 12
              ? "보유기간 1년 미만 특례세율 적용"
              : "보유기간 2년 미만 특례세율 적용") + presaleRightClause4TiedNote(shortTermResolution) + nonHeirRateNote + redevRateBasisNote;

  if (shortTermFlatRate !== null) {
    const shortTermTax = applyRate(taxBase, shortTermFlatRate);
    // 호는 시행일별 표가 함께 돌려준다 — 분양권 2년 이상 60%는 §104①**1호**(2·3호가 아니다),
    // 2018~2021.5 조정대상지역 분양권은 **4호**다.
    const stClause: RateClause =
      shortTermResolution?.clause ??
      (holdingMonthsTotal < 24 ? shortTermClause(holdingMonthsTotal) : "104-1-1");
    // §104③: 다주택 중과세율과 비교하여 더 높은 세율 적용.
    // 중과 정보·가산율은 **후보 판정에도 필요**하므로 비교 블록 밖에서 구한다
    // (종전에는 `if` 안에 있어 「해당 호 집합」을 만들 수 없었다).
    // 종전 `if (surchargeApplicable && effectiveSurchargeType !== "none")` 블록이 하던
    // 타입 narrowing을 변수로 옮긴다("none" 제외).
    const stSurchargeType =
      surchargeApplicable && effectiveSurchargeType !== "none" ? effectiveSurchargeType : undefined;
    const stSurchargeInfo = stSurchargeType
      ? stSurchargeType === "multi_house_3plus"
        ? surchargeRates.multi_house_3plus
        : surchargeRates.multi_house_2
      : undefined;
    // 양도일 기준 중과 가산율 (§104⑦ 시행일별). null = 2018.4.1 이전 → 중과 미적용.
    const stHistoricalRate = stSurchargeType
      ? multiHouseAddonRate(input.transferDate, stSurchargeType, reliefHouse)
      : null;
    // §104⑦ 후단 비교 대상이 되는 **해당 호 집합** — 승자와 무관하게 아래 두 반환이 **공유**한다.
    const stSurchargeActive = stSurchargeInfo !== undefined && stHistoricalRate !== null;
    const stCandidates = clauseSet(
      stClause,
      stSurchargeActive ? surchargeClause(effectiveSurchargeType) : undefined,
    );
    let shortTermCompareNote = ""; // SR1225-134 — 단기세율이 중과세율과의 비교에서 이겼다는 설명
    if (stSurchargeInfo && stHistoricalRate !== null) {
      const additionalRateST = stHistoricalRate;
      const { progressiveTax: progressiveTaxST, baseRate: baseRateST, deduction: deductionST } = computeBracketBreakdown(taxBase, brackets);
      const surchargeTaxST = progressiveTaxST + applyRate(taxBase, additionalRateST);
      if (surchargeTaxST > shortTermTax) {
        return {
          calculatedTax: surchargeTaxST,
          surchargeType: effectiveSurchargeType,
          surchargeRate: roundRate(additionalRateST),
          appliedRate: roundRate(baseRateST + additionalRateST),
          progressiveDeduction: deductionST,
          surchargeSuspended: false,
          // MHS2612-MS-20 — 중과가 이기면 준공일 기산 단기세율이 선 것이 아니다. 재개발 기산 고지(「셌습니다」·「따로 … 셉니다」)를 싣지 않는다.
          // SR1225-131 — 단기 문구 대신 비교 결과를 적는다(재개발 기산에서도 이 문구는 싣는다).
          shortTermNote: surchargeWinsShortTermNote(shortTermFlatRate, input.transferDate),
          rateClause: surchargeClause(effectiveSurchargeType),
          candidateClauses: stCandidates,
          ...reliefEcho,
        };
      }
      shortTermCompareNote = shortTermWinsOverSurchargeNote(additionalRateST, surchargeTaxST === shortTermTax, input.transferDate);
    }
    // §104① 후단 — 단기 자산도 §94①1호·2호 자산이라 **1호에 함께 해당**한다(2·3호는 독립 세율).
    // 종전에는 이 비교가 없어 40% 단기세율이 그대로 나갔다(과소 33,935,000 @ 과세표준 19.975억).
    // 분양권 2년 이상(60%)은 `stClause`가 이미 `"104-1-1"`이라 비교 대상이 없다.
    // ⚠️ ⑦ 중과가 발동 중이어도 안전하다 — ⑦ 세율은 누진 + 가산이라 항상 1호 이상이고,
    //   여기 도달했다는 것은 그 ⑦조차 단기에 졌다는 뜻이므로 1호도 진다.
    if (stClause !== "104-1-1") {
      const clause1 = compareWithClause1(
        taxBase,
        brackets,
        shortTermTax,
        stCandidates,
        `단기세율 ${Math.round(shortTermFlatRate * 100)}%`,
        stSurchargeActive ? undefined : shortTermFlatRate,
      );
      if (clause1) return clause1;
    }

    return {
      calculatedTax: shortTermTax,
      appliedRate: shortTermFlatRate,
      progressiveDeduction: 0,
      surchargeSuspended: false,
      shortTermNote: shortTermNote + shortTermCompareNote,
      rateClause: stClause,
      // ⑦ 중과가 후보에 있으면 1호는 이길 수 없고(위 ⚠️) 키는 누진 호 조인이라 세율을 싣지 않는다.
      ...(stClause !== "104-1-1" && !stSurchargeActive
        ? withClause1Candidate(stClause, shortTermFlatRate)
        : { candidateClauses: stCandidates }),
      ...(stSurchargeActive ? reliefEcho : {}),
    };
  }

  // T-3: 다주택 중과세
  if (surchargeApplicable && effectiveSurchargeType !== "none") {
    const surchargeInfo = effectiveSurchargeType === "multi_house_3plus"
      ? surchargeRates.multi_house_3plus
      : surchargeRates.multi_house_2;

    // 양도일 기준 중과 가산율 (§104⑦ 시행일별: 2018.4.1~ +10/+20, 2021.6.1~ +20/+30).
    // null = 2018.4.1 이전 양도 → 중과 미적용(아래 일반 누진세율로 fall through).
    const historicalRate = multiHouseAddonRate(input.transferDate, effectiveSurchargeType, reliefHouse);
    if (surchargeInfo && historicalRate !== null) {
      const additionalRate = historicalRate;
      const { progressiveTax, baseRate, deduction } = computeBracketBreakdown(taxBase, brackets);
      const surchargeAmount = applyRate(taxBase, additionalRate);
      return {
        calculatedTax: progressiveTax + surchargeAmount,
        surchargeType: effectiveSurchargeType,
        surchargeRate: roundRate(additionalRate),
        appliedRate: roundRate(baseRate + additionalRate),
        progressiveDeduction: deduction,
        surchargeSuspended: false,
        rateClause: surchargeClause(effectiveSurchargeType),
        shortTermNote: suppressedShortTermNote,
        // 2년 이상이라 §104⑦ 후단(단기 비교)이 없다 — 해당 호가 하나뿐이다.
        // ※ **1호**와도 비교하지 않는다 — ⑦ 세액은 「§55① 누진 + 가산(≥0)」이라 항등식으로 1호 이상이다.
        candidateClauses: clauseSet(surchargeClause(effectiveSurchargeType)),
        ...reliefEcho,
      };
    }
  }

  // T-4: 일반 누진세율
  const { progressiveTax, baseRate, deduction } = computeBracketBreakdown(taxBase, brackets);

  return {
    calculatedTax: progressiveTax,
    appliedRate: baseRate,
    progressiveDeduction: deduction,
    surchargeSuspended: suspended,
    rateClause: "104-1-1",
    shortTermNote: suppressedShortTermNote,
    candidateClauses: clauseSet("104-1-1"),
  };
}

/** 지방소득세용 세율 — 누진표 · 단기세율은 국세의 1/10이라 국세 눈금에서 같고, 중과 가산율만 지방세법 값을 쓴다. */
export const toLocalRates = (parsed: ParsedRates): ParsedRates => ({ ...parsed, surchargeBasis: "local" });

/**
 * 소득세 산출세액과, 같은 과세표준에 「지방세법」 §103의3 가산율을 적용한 결과(`local` — 국세 눈금 ×10).
 * 결정세액 이후 단계는 이 타입을 받는다 — `local`이 필수라 지방소득세를 「소득세의 10%」로 되돌리는 누락을 컴파일러가 잡는다.
 */
export type WithLocalTax<T> = T & { local: T };

/** 자산 단위 세율(`calcTax`)만 쓰는 경로용 — 국세와 지방을 각각 판정한다(단기세율 · 1호와의 비교에서 서로 다른 쪽을 채택할 수 있다). */
export function calcTaxWithLocal(
  taxBase: number,
  parsedRates: ParsedRates,
  rawInput: TransferTaxInput,
  multiHouseSurchargeResult?: MultiHouseSurchargeResult,
): WithLocalTax<CalcTaxResult> {
  return {
    ...calcTax(taxBase, parsedRates, rawInput, multiHouseSurchargeResult),
    local: calcTax(taxBase, toLocalRates(parsedRates), rawInput, multiHouseSurchargeResult),
  };
}

// ============================================================
// H-8: calcReductions — transfer-tax-reductions-calc.ts로 분리 (800줄 정책, 2026-06-11)
// 외부 import 호환 re-export.
// ============================================================

export { calcReductions, type ReductionsResult } from "./transfer-tax-reductions-calc";

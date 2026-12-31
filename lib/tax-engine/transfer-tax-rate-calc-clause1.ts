/**
 * 세율 결정 결과 타입 · 누진 구간 분해 · §104① **후단** 비교(1호와 특례 호 중 큰 산출세액) · 4호 단서 안내 — `calcTax`의 leaf.
 * `transfer-tax-rate-calc.ts`에서 분리(800줄 정책). 그 파일이 재수출하므로 기존 import 경로는 그대로다.
 */

import { calculateProgressiveTax } from "./tax-utils";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { ShortTermRateResolution } from "./data/short-term-rate-history";
import type { TransferTaxInput } from "./types/transfer.types";
import { type RateClause, type SpecialRateBasis, clauseSet } from "./transfer-tax-rate-clause";
import { TRANSFER, TRANSFER_REDUCTION_ARTICLE } from "./legal-codes";
import type { NblSurchargeExclusionReason } from "./types/transfer-result.types";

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
export function suppressedShortTermArticle(by: TransferTaxInput["suppressShortTermRateBy"]): string {
  if (by === "unsold_98_3") return TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_3;
  if (by === "unsold_98_5") return TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_5;
  if (by === "unsold_98_6") return TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_6;
  return `${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_3}·${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_5}·${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_6}`;
}

export function presaleRightClause4UnmetNote(input: TransferTaxInput): string {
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
export function presaleRightClause4TiedNote(resolution: ShortTermRateResolution | null): string {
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
export function withClause1Candidate(
  specialClause: RateClause,
  flatRate: number,
): Pick<CalcTaxResult, "candidateClauses" | "bucketFlatRate"> {
  return { candidateClauses: clauseSet("104-1-1", specialClause), bucketFlatRate: flatRate };
}

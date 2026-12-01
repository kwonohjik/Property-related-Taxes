/**
 * 동일조정기간 내 취득·양도 시 「양도당시 기준시가」 환산 — 순수 leaf
 *
 * ## 법령 (KoreanLaw MCP 실측)
 *
 * **소득세법 시행령 §164⑧** — *"보유기간중 새로운 기준시가가 고시되지 아니함으로써 …
 * 양도당시의 기준시가와 취득당시의 기준시가가 동일한 경우에는 … 재정경제부령이 정하는
 * 방법에 의하여 계산한 가액을 양도당시의 기준시가로 한다."*
 *
 * **소득세법 시행규칙 §80①** — 그 "재정경제부령이 정하는 방법":
 *  - 1호: 취득일이 속하는 연도의 **다음 연도 말일 이전**에 양도하는 경우
 *    - 가목: 양도일까지 새 기준시가 미고시
 *      `양도당시 = 취득당시 + (취득당시 − 전기) × [보유월수 / 조정월수(100분의 100 한도)]`
 *    - 나목: 양도일부터 2월이 되는 날이 속하는 월의 말일까지 새 기준시가가 고시된 경우로서
 *      **거주자가 이 산식을 적용해 확정신고를 하는 경우**(납세자 선택)
 *      `양도당시 = 취득당시 + (새로운 − 취득당시) × (보유월수 / 조정월수)`
 *    - **단서(본문)**: 각 목 산식으로 계산한 값이 취득당시보다 적으면 → 취득당시
 *  - 2호: 1호 외의 경우 → **취득당시의 기준시가**
 *
 * ## 이 저장소에 이미 있는 것과의 관계
 *
 * `building-standard-price.ts:426`이 §164⑧을 구현하고 있으나 트리거가
 * `transferYear === acquisitionYear`(연도 동일)로 **법문보다 좁다** — 법정 요건은
 * "취득 연도의 다음 연도 말일 이전"이라 연도가 달라도 성립한다.
 * 또 그 구현은 §99①1호나목 **건물**에만 닿아 토지·주택·공동주택·오피스텔·상가에는 없다.
 * 본 모듈은 자산 종류를 모르는 **도메인 무관 leaf**로, 호출부가 사실(fact)만 넘긴다.
 *
 * 계획: docs/00-pm/transfer-same-adjustment-period-std-price.plan.md
 */

import { applyRateFraction, safeMultiplyThenDivide } from "./tax-utils";
import { TRANSFER } from "./legal-codes/transfer";
import { STRUCTURE_INDEX_MIN_YEAR } from "./data/building-standard-price";

/** §80①1호 각 목 — 가목(전기 대비) | 나목(새 고시 대비) */
export type SameAdjustmentPeriodFormula = "prev" | "new";

/** §80① 적용 구분 */
export type SameAdjustmentPeriodClass =
  /** §80①1호 — 가·나목 산식 대상 */
  | "clause_1"
  /** §80①2호 — 취득당시의 기준시가를 그대로 양도당시 기준시가로 */
  | "clause_2"
  /** §164⑧ 미해당 — 두 기준시가가 다르다. 입력값을 건드리지 않는다 */
  | "not_applicable";

/**
 * §164⑧ 동일조정기간 환산의 **연도 축** 판정 — 엔진·④변환·⑧검증·UI 의 **단일 술어**.
 *
 * 「소득세법 시행규칙」 제80조 제1항 제1호 본문은 "취득일이 속하는 연도의 **다음 연도 말일이전**에
 * 양도하는 경우"라 연도가 달라도 성립한다. 그런데 종전에는 이 넓은 축이 엔진의 §164⑧ 진입 조건
 * 한 곳에만 있고, 그보다 위의 단일시점 우회 가드 3곳(엔진·toEngineInput·validate)과 UI 게이트는
 * 「연도 동일」만 예외로 둬서, 연도교차 opt-in 을 켜고 값을 채워도 그 필드가 조용히 버려졌다.
 *
 * ⚠️ 인자는 **사실만** 받는다. `optIn` 은 「연도교차 §164⑧ 환산을 적용하기로 했는가」이며
 *    폼은 `crossYearSameAdjust`, 엔진은 `holdingMonths !== undefined`(폼이 opt-in 일 때만 싣는다)로
 *    같은 사실을 전달한다 — 호출부마다 다른 뜻을 넣으면 「술어 공유 ≠ 단일 소스」가 된다.
 *
 * 동일연도는 연 1회 고시 전제상 같은 고시분이 사실상 확정되므로 opt-in 없이 자동 적용된다.
 *
 * `excluded` 는 **이 환산을 적용하지 않는 모드**다 — 복합구조(층·구역별 구조·용도 상이, 별도 반환 경로라
 * §164⑧ 을 지원하지 않는다)와 둘째 시점이 양도가 아닌 「최초고시·최초공시」인 PHD 2시점(소령 §164⑦ 괄호
 * 단서는 취득당시 합계액 = 최초공시당시 합계액일 때만 ⑧ 을 준용하므로, 건물분만 따로 ⑧ 환산할 근거가 없다).
 * 모드는 네 층(폼·④·⑧·엔진)이 **같은 값**을 넘겨야 한다 — 한 층만 빠지면 「보이지 않는 칸을 요구하는 차단」
 * 또는 「입력이 조용히 버려짐」이 된다. 폼 상태에서의 판정은 `lib/calc/building-std-price-sec1648.ts`.
 */
export function isSameAdjustmentPeriodConversion(
  acquisitionYear: number | undefined,
  transferYear: number | undefined,
  optIn: boolean,
  excluded = false,
): boolean {
  if (excluded) return false;
  if (acquisitionYear === undefined || transferYear === undefined) return false;
  if (acquisitionYear === transferYear) return true;
  return optIn && isCrossYearSameAdjustmentWindow(acquisitionYear, transferYear);
}

/**
 * 연도교차 §164⑧ **opt-in 이 열리는 창** — 취득연도 다음 연도 말일 이전 양도(시행규칙 §80①1호 본문) 이면서
 * 취득이 최초 고시(`STRUCTURE_INDEX_MIN_YEAR`=2001) 이후일 때만이다.
 *
 * 취득 ≤2000 이면 최초 고시(2001.1.1.)가 보유기간 중에 있어(취득 2000 · 양도 2001 이 창에 든다) §164⑧ 의
 * 요건(「보유기간중 새로운 기준시가가 고시되지 아니함으로써 …동일한 경우」)이 성립하지 않는다 — 엔진이 취득당시(산정기준율
 * 환산값)와 양도당시(2001 고시분)를 서로 다른 값으로 산출한다. 그 조합에서 토글이 열리면 §80③2호 대체산정이
 * 이미 기준율이 곱해진 취득값에 기준율을 한 번 더 곱했다(리뷰 2026-11 F-29).
 *
 * 하한(양도 ≥ 취득)도 함께 본다 — 상한만 보던 종전 축은 역순 연도(양도 < 취득)를 통과시켰다.
 * UI 토글 렌더 조건도 이 함수를 쓴다(⑧·④·엔진과 같은 창).
 */
export function isCrossYearSameAdjustmentWindow(
  acquisitionYear: number | undefined,
  transferYear: number | undefined,
): boolean {
  if (acquisitionYear === undefined || transferYear === undefined) return false;
  if (acquisitionYear < STRUCTURE_INDEX_MIN_YEAR) return false;
  return transferYear > acquisitionYear && transferYear <= acquisitionYear + 1;
}

/**
 * 나목(§80①1호나목, 제2산식) **요건 위반** 판정 — 보유월수 > 조정월수.
 *
 * 나목은 *"양도일부터 2월이 되는 날이 속하는 월의 말일까지 새로운 기준시가가 고시된 경우"*가 전제라
 * 조정월수(취득 결정일 ~ 새 결정일 전일)가 보유월수를 덮는다. 이를 넘는 조합은 요건이 성립하지 않아
 * 그대로 계산하면 양도당시 기준시가가 새 기준시가를 넘어선다. 가목은 법문의 100분의 100 한도(cap)로
 * 처리되므로 이 판정 대상이 아니다. 법문에 없는 clamp 는 넣지 않고 **계산 대상에서 뺀다**(A-9 폐기·M-3).
 *
 * 양도세 경로(`transfer-tax-same-period-step` · `transfer-tax-validate-sec164`)와 기준시가 계산기
 * (`building-std-price-validate` · `building-standard-price`)가 **같은 술어**를 쓴다.
 */
export function isSecondFormulaRequirementViolated(
  formula: SameAdjustmentPeriodFormula,
  holdingMonths: number,
  adjustmentMonths: number,
): boolean {
  return formula === "new" && holdingMonths > adjustmentMonths;
}

/**
 * 「기준시가 조정월수·보유기간 월수」 — 시행규칙 §80⑤ + 예규(재산 46014-205, 2002.12.18.).
 *
 * §80⑤ *"1월미만의 일수는 1월로 한다"* → 끝수를 **절상**한다.
 * 예규가 **초일을 산입**하도록 하므로 만료일 기준을 하루 뒤로 밀어 계산한다.
 *
 * 🔴 **「보유기간 월수」는 이 저장소에 두 축이 있다 — 혼용 금지**
 *  - **§80⑤ 축(절상)** = 본 함수. 기준시가 조정월수·§80① 보유월수 전용
 *  - **§95·§104 축(내림)** = `transfer-tax-aggregate-helpers.ts` `monthsBetween`
 *    (장기보유특별공제·세율 판정의 보유기간). **손대지 않는다**
 *  - 상증 사업연도 환산 = `property-valuation/fiscal-year-annualize.ts`. 무관
 *
 * 이름을 `monthsBetween`으로 짓지 않은 이유가 이것이다.
 */
export function calcStdPriceMonths(from: Date, to: Date): number {
  if (!(from instanceof Date) || Number.isNaN(from.getTime())) return 0;
  if (!(to instanceof Date) || Number.isNaN(to.getTime())) return 0;
  if (to.getTime() <= from.getTime()) return 0;

  // ⚠️ **UTC 컴포넌트로만 계산한다.** 프로덕션이 넘기는 Date 는 UTC 자정이다
  //    (`lib/api/date-coerce.ts` → `new Date("2005-07-01")` — date-only ISO 는 UTC 로 파싱된다).
  //    로컬 컴포넌트로 만료일을 만들면 그 인스턴트가 오프셋만큼 어긋나, 잔여 일수가 0인 만월 구간에도
  //    §80⑤ 절상이 발동해 N개월이 N+1 로 나온다(TZ=Asia/Seoul 실측: 6→7 · 12→13 · 1→2).
  //    시행규칙 §80⑤의 절상 대상은 「1월미만의 **일수**」이므로 잔여 0에는 발동할 수 없다.
  //    선례: `comprehensive-tax-helpers.ts`의 `fullYearsUTC`.
  const fromDay = from.getUTCDate();

  // 만 `m`개월이 되는 날 = 초일산입 기산일의 응당일 **전일**(민법 §160②).
  // 최종 월에 해당일이 없으면 그 월의 **말일**로 만료한다(§160③) — 1/31 + 1월 = 2/28.
  const expiryOf = (m: number): number => {
    const index = from.getUTCMonth() + m;
    const year = from.getUTCFullYear() + Math.floor(index / 12);
    const month = ((index % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return fromDay > lastDay
      ? Date.UTC(year, month, lastDay) // §160③ 해당일 없음 → 말일이 만료일
      : Date.UTC(year, month, fromDay - 1); // §160② 응당일 전일
  };

  // 비교 기준도 UTC 달력 날짜로 맞춘다 — 시각이 섞이면 다시 오프셋만큼 어긋난다.
  const toDay = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());

  // 완전히 경과한 개월 수 = expiry(m) ≤ 양도일을 만족하는 최대 m.
  // expiry(0) = 취득일 전일이라 항상 성립하므로 루프는 반드시 종료한다.
  let months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth()) +
    1;
  while (months > 0 && expiryOf(months) > toDay) months -= 1;

  // 만료일을 넘겨 남은 일수가 있으면 §80⑤로 1월 절상. 전체가 1월 미만이어도 1월.
  const hasRemainder = toDay > expiryOf(months);
  return Math.max(months + (hasRemainder ? 1 : 0), 1);
}

/** `classifySameAdjustmentPeriod` 입력 — 자산 종류에 의존하지 않는 사실만 받는다 */
export interface SameAdjustmentPeriodFacts {
  /** 취득당시의 기준시가 (원) */
  standardPriceAtAcquisition: number;
  /**
   * 양도당시의 기준시가 (원) — **§164③(새 기준시가 고시 전이면 직전 고시분) 적용 후** 값.
   * 두 값이 같아지는 것 자체가 §164③의 귀결이다.
   */
  standardPriceAtTransfer: number;
  acquisitionDate: Date;
  transferDate: Date;
}

/**
 * §164⑧ + §80①1호 — 적용 요건 **2단** 판정.
 *
 * 🔑 **트리거 정본은 「두 기준시가 값이 같은가」다** — 고시일자 일치가 아니다.
 *    §164⑧ 문언이 *"양도당시의 기준시가와 취득당시의 기준시가가 동일한 경우"*이기 때문이다.
 *    자동 조회 경로에서 고시일자가 같다는 사실은 **UI 사전 안내에만** 쓰고 판정에는 쓰지
 *    않는다 — 판정축을 둘로 만들면 수동 입력 경로와 dual-truth가 된다.
 *
 * 기간 요건(§80①1호 본문)은 *"취득일이 속하는 연도의 **다음 연도 말일** 이전 양도"*이므로
 * `양도연도 ≤ 취득연도 + 1`과 동치다(말일 = 그 해 12월 31일).
 */
export function classifySameAdjustmentPeriod(
  facts: SameAdjustmentPeriodFacts,
): SameAdjustmentPeriodClass {
  const { standardPriceAtAcquisition: acq, standardPriceAtTransfer: tsf } = facts;

  // 방어 — 기준시가가 없으면 판정 대상이 아니다.
  if (!(acq > 0) || !(tsf > 0)) return "not_applicable";

  // ① §164⑧ — 양도당시 기준시가 == 취득당시 기준시가
  if (acq !== tsf) return "not_applicable";

  const { acquisitionDate, transferDate } = facts;
  if (
    !(acquisitionDate instanceof Date) || Number.isNaN(acquisitionDate.getTime()) ||
    !(transferDate instanceof Date) || Number.isNaN(transferDate.getTime())
  ) {
    return "not_applicable";
  }

  // ② §80①1호 본문 — 취득일이 속하는 연도의 다음 연도 말일 이전 양도
  return transferDate.getUTCFullYear() <= acquisitionDate.getUTCFullYear() + 1
    ? "clause_1"
    : "clause_2";
}

/**
 * §80③ — 「전기의 기준시가」가 없는 경우의 **대체 산정**.
 *
 * 실측 본문:
 *  - 1호 **토지**: 해당 토지와 지목·이용상황 등이 유사한 **인근토지의 전기 기준시가**
 *  - 2호 **§99①1호나목 건물**: `국세청장이 해당 건물에 최초로 고시한 기준시가 × 국세청장 고시 기준율`
 *  - 3호 **다목(오피스텔·상업용건물)·라목(주택)**:
 *    `전기 = 취득당시 기준시가 × (전기의 가목+나목 합계액 ÷ 취득당시의 가목+나목 합계액)`
 *  - §80④: 3호 적용 시 취득당시 또는 전기의 **나목 가액이 없으면 2호를 준용**한다.
 *
 * ⚠️ 1호(인근토지)는 **산정이 아니라 조사**다 — 유사 토지를 고르는 것은 엔진이 할 수 없다.
 *    호출부가 조사한 값을 그대로 `priorStandardPrice`로 넣고 `priorBasis: "nearby_land"`로
 *    출처만 표기한다. 여기 함수는 2호·3호만 계산한다.
 */
export interface PriorStdPriceSubstituteArgs {
  /** 2호 — 국세청장이 최초로 고시한 기준시가 */
  firstNoticeStdPrice?: number;
  /** 2호 — 취득연도·신축연도·구조·내용연수를 고려해 국세청장이 고시한 기준율(1.0 = 100%) */
  noticeBaseRate?: number;
  /** 3호 — 취득당시의 기준시가 */
  standardPriceAtAcquisition?: number;
  /** 3호 — 전기의 (가목 + 나목) 합계액 */
  priorLandBuildingSum?: number;
  /** 3호 — 취득당시의 (가목 + 나목) 합계액 */
  acquisitionLandBuildingSum?: number;
}

export interface PriorStdPriceSubstituteResult {
  value: number;
  basis: "first_notice_rate" | "ratio_conversion";
  legalBasis: string;
}

/**
 * §80③2호·3호 + §80④ 준용 — 전기 기준시가 대체 산정.
 *
 * 3호(비율환산)를 우선 시도하고, 합계액이 없으면(=§80④의 「나목 가액이 없는 경우」)
 * 2호를 준용한다. 둘 다 불가하면 `null` — **추정하지 않는다**.
 */
/**
 * §164⑧ 제1산식에서 **전기 기준시가를 대체산정해야 하는가**(소득세법 시행규칙 §80③2호).
 *
 * 전기(취득연도 − 1)가 국세청 최초 고시(2001) 이전이면 지수표가 아예 없어 재계산이 불가능하다.
 * 이때는 「최초로 고시한 기준시가 × 국세청장이 고시한 기준율」로 갈음하므로
 * **「취득전기 ㎡당 공시지가」 입력이 불요**해진다.
 *
 * 🔑 엔진·validate·UI 가 **같은 술어에 같은 인자**로 물어야 한다 — 한쪽만 바뀌면
 *    「화면엔 있는데 계산은 무시」 또는 「입력했는데 차단」이 된다.
 */
export function usesPriorStdPriceSubstitute(acquisitionYear: number | undefined): boolean {
  return acquisitionYear !== undefined && acquisitionYear - 1 < STRUCTURE_INDEX_MIN_YEAR;
}

export function calcPriorStdPriceSubstitute(
  args: PriorStdPriceSubstituteArgs,
): PriorStdPriceSubstituteResult | null {
  const { standardPriceAtAcquisition: acq, priorLandBuildingSum: priorSum,
          acquisitionLandBuildingSum: acqSum } = args;

  // 3호 — 다목·라목 비율환산
  if (acq !== undefined && acq > 0 && priorSum !== undefined && priorSum > 0 &&
      acqSum !== undefined && acqSum > 0) {
    return {
      value: safeMultiplyThenDivide(acq, priorSum, acqSum),
      basis: "ratio_conversion",
      legalBasis: TRANSFER.SAME_ADJ_PERIOD_PRIOR_SUBSTITUTE_3,
    };
  }

  // 2호 (§80④ 준용 포함) — 최초고시 기준시가 × 기준율
  const { firstNoticeStdPrice: first, noticeBaseRate: rate } = args;
  if (first !== undefined && first > 0 && rate !== undefined && rate > 0) {
    return {
      // ⚠️ `Math.floor(first * rate)`는 부동소수 곱이라 **1원 적게** 나올 수 있다.
      //    실측: 15,000,000 × 50.03% → float 7,504,499 / 정확 7,504,500.
      //    기준율을 정수 분수로 되돌려 분수 연산한다(memory
      //    `feedback_applyrate_fractional_rate_one_won_error`).
      //    분모는 1e8 — 화면 입력(`DecimalInput`)이 소수 자릿수를 제한하지 않으므로
      //    1e4로 잡으면 `12.345%` 같은 입력이 **조용히 반올림**된다.
      value: applyRateFraction(first, Math.round(rate * 100_000_000), 100_000_000),
      basis: "first_notice_rate",
      legalBasis: TRANSFER.SAME_ADJ_PERIOD_PRIOR_SUBSTITUTE_2,
    };
  }

  return null;
}

export interface SameAdjustmentPeriodArgs {
  formula: SameAdjustmentPeriodFormula;
  /** 취득당시의 기준시가 (원) */
  standardPriceAtAcquisition: number;
  /** 가목 — 전기의 기준시가 (§80②2호). §80③ 대체 산정값도 여기로 넣는다 */
  priorStandardPrice?: number;
  /** 나목 — 새로운 기준시가 */
  newStandardPrice?: number;
  /** 양도자산의 보유기간 월수 (§80⑤ 적용 후) */
  holdingMonths: number;
  /** 기준시가 조정월수 (§80②1호) */
  adjustmentMonths: number;
  /**
   * §80①1호 본문 단서(하한) 적용 여부. **기본 true**(§164⑧ 본체).
   *
   * `false`는 §164⑥ 준용(`commercial-building-valuation.ts`) 전용이다 — 그 경로가 구하는
   * 값은 「양도당시」가 아니라 「**취득**당시 기준시가의 분모」라 단서의 대상이 아니고,
   * 2026-07-28에 **미적용으로 결정**됐다(명문 없는 불리 적용 금지).
   */
  applyFloor?: boolean;
}

export interface SameAdjustmentPeriodResult {
  /** 양도당시의 기준시가 (원, 정수) */
  value: number;
  /** 100분의 100 한도가 실제로 발동했는가 (가목 전용) */
  capApplied: boolean;
  /** §80①1호 단서로 취득당시 기준시가가 채택됐는가 */
  flooredToAcquisition: boolean;
  legalBasis: string;
}

/**
 * §80①1호 가목·나목 산식 + 본문 단서(하한).
 *
 * ## 정수 연산 (프로젝트 원칙 + 실측 근거)
 *
 * 1. **`delta ≤ 0`이면 곱셈 없이 취득당시를 반환**한다(`applyFloor` 시).
 *    delta < 0(하락장)이면 결과가 반드시 취득당시보다 작아 어차피 단서로 취득당시가 된다.
 *    이 단락은 결과를 바꾸지 않으면서 **음수 경로를 통째로 제거**한다 —
 *    `safeMultiplyThenDivide`는 분자가 `MAX_SAFE_INTEGER`를 넘으면 BigInt 나눗셈
 *    (**0 방향 절사**)으로 빠지는데 그 아래에서는 `Math.floor`(**아래 방향**)라
 *    음수에서 두 경로가 1원 갈린다.
 * 2. **`applyRate(x, hold/adj)` 금지.** `hold/adj`는 이진 표현 불가 소수라 floor 직전
 *    ulp 아래로 떨어져 1원이 부족해진다. ⇒ 분수 정수 연산 `floor(delta × hold ÷ adj)`.
 * 3. cap(**가목 한정**)은 비율이 아니라 **월수**에 건다 — `min(hold, adj)`를 먼저 구한다.
 *    `min(hold/adj, 1)`을 먼저 계산하면 소수를 다시 만들어 2번의 취지가 무너진다.
 *
 * ## 파생 불변식 — 하한 발동 ⟺ `delta ≤ 0`
 * `delta > 0`이고 §80⑤로 `hold ≥ 1`이므로 결과는 **항상** 취득당시 이상이다.
 * 즉 단서가 발동하는 경우는 `delta ≤ 0`뿐이고 1번의 단락과 동치다.
 *
 * ## cap을 나목에 걸지 않는 이유
 * 법문상 100분의 100 한도는 **가목 산식 괄호 안에만** 있다. 나목 요건
 * (취득결정일 ≤ 취득일 · 양도일 < 새 결정일 ≤ 양도일+2월 속월 말일) 아래에서는
 * `보유월수 ≤ 조정월수`가 구조적으로 보장된다 — 20,199,325 조합 전수 실측 **위반 0건**.
 * 따라서 나목 cap 분기는 두지 않는다(법문 준수 + 도달 불가).
 */
export function calcSameAdjustmentPeriodStdPrice(
  args: SameAdjustmentPeriodArgs,
): SameAdjustmentPeriodResult {
  const {
    formula,
    standardPriceAtAcquisition: acq,
    holdingMonths,
    adjustmentMonths,
  } = args;
  const applyFloor = args.applyFloor ?? true;

  const clauseBasis =
    formula === "prev" ? TRANSFER.SAME_ADJ_PERIOD_CLAUSE_A : TRANSFER.SAME_ADJ_PERIOD_CLAUSE_B;
  const legalBasis = `${TRANSFER.SAME_ADJ_PERIOD_BASE} · ${clauseBasis}`;

  if (!(adjustmentMonths > 0)) {
    throw new Error("기준시가 조정월수가 0 이하입니다 (소득세법 시행규칙 §80②1호)");
  }

  const counterpart = formula === "prev" ? args.priorStandardPrice : args.newStandardPrice;
  if (counterpart === undefined || !(counterpart >= 0)) {
    throw new Error(
      formula === "prev"
        ? "가목 산식에는 전기의 기준시가가 필요합니다 (소득세법 시행규칙 §80②2호)"
        : "나목 산식에는 새로운 기준시가가 필요합니다 (소득세법 시행규칙 §80①1호나목)",
    );
  }

  // 가목: 취득당시 − 전기 / 나목: 새로운 − 취득당시
  const delta = formula === "prev" ? acq - counterpart : counterpart - acq;

  // 1. delta ≤ 0 단락 — 단서와 동치. 음수 곱셈 경로를 만들지 않는다.
  if (applyFloor && delta <= 0) {
    return {
      value: acq,
      capApplied: false,
      flooredToAcquisition: true,
      legalBasis: `${legalBasis} · ${TRANSFER.SAME_ADJ_PERIOD_FLOOR}`,
    };
  }

  // 3. cap은 가목 전용 · 월수에 건다
  const capEligible = formula === "prev";
  const capApplied = capEligible && holdingMonths > adjustmentMonths;
  const effectiveMonths = capApplied ? adjustmentMonths : holdingMonths;

  // 2. 분수 정수 연산 — **양수 delta 전용**.
  //
  // 🔴 음수 delta는 `applyFloor: false`(§164⑥ 준용)에서만 도달한다. 그 경로에서 크기를 먼저
  //    floor하고 부호를 되붙이면 **0 방향 절사**가 되어, 종전 구현
  //    `Math.floor(A + (A−B) × ratio)`의 **아래 방향 절사**와 1원 갈린다
  //    (실측 A=100·B=111·C=5·D=12 → 종전 95 / 부호분리 96).
  //    §164⑥ 준용은 기존 결과를 보존해야 하므로 **종전 산식을 그대로 쓴다**.
  //
  //    `applyFloor: true`(§164⑧ 본체)에서는 위 1번 단락이 음수를 이미 걸러내므로 이 분기에
  //    delta ≤ 0으로 들어올 수 없다 — 정수 연산의 이점은 §164⑧ 경로에서 온전히 유지된다.
  const value =
    delta >= 0
      ? Math.floor(acq + safeMultiplyThenDivide(delta, effectiveMonths, adjustmentMonths))
      : Math.floor(acq + (delta * effectiveMonths) / adjustmentMonths);

  return {
    value,
    capApplied,
    flooredToAcquisition: false,
    legalBasis,
  };
}

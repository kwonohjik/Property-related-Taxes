/**
 * 공통 기간기준 엔진 (소득세법 시행령 §168조의6)
 *
 * §168조의6은 토지 소유기간을 3개 버킷으로 나누고, 각 버킷별로 "비사업용 기간 =
 * 가·나·다(또는 가·나) 모두에 해당하는 기간"의 AND 구조로 비사업용을 판정한다.
 * 하나라도 미충족이면 사업용. 즉 `isBusiness = NOT(가 AND 나 AND 다)`.
 * 기간의 계산은 일수로 한다(법문 명시). "초과" = strict `>`.
 *
 * 1호 (소유기간 5년 이상): 가·나·다 모두
 *   가. 양도일 직전 5년 중 2년(730일)을 초과하는 비사업용
 *   나. 양도일 직전 3년 중 1년(365일)을 초과하는 비사업용
 *   다. 소유기간 100분의 40에 상당하는 기간을 초과하는 비사업용
 * 2호 (소유기간 3년 이상 5년 미만): 가·나·다 모두
 *   가. 소유기간에서 3년을 차감한 기간을 초과하는 비사업용
 *   나. (1호 나목과 동일) 직전 3년 중 1년 초과
 *   다. (1호 다목과 동일) 소유기간 40% 초과
 * 3호 (소유기간 3년 미만): 가·나 모두. 단, 소유 2년 미만이면 가목 미적용.
 *   가. 소유기간에서 2년을 차감한 기간을 초과하는 비사업용
 *   나. 소유기간 100분의 40에 상당하는 기간을 초과하는 비사업용
 *
 * 비사업용 비율 임계(다목/3호 나목)는 100분의 40. 단, 2015.2.3. **전** 양도분은
 * 지목을 가리지 않고 비사업용 100분의 20(=사업용 80%) 레거시 — getThresholdRatio의
 * 사업용 비율 임계(0.6/0.8)를 정수 백분율로 환산해 적용한다.
 *
 * 레거시 호환: 결과 타입 `criteria`의 3 boolean은 "사업용으로 인정하는 lens"
 * (De Morgan: 사업용 = 각 목 미충족의 OR)로 재정의하되 필드명·개수는 불변.
 */

import { addYears, differenceInDays } from "../utc-date";
import type {
  DateInterval,
  GracePeriod,
  LandCategoryGroup,
  NonBusinessLandInput,
  NonBusinessLandJudgmentRules,
} from "./types";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "./types";
import {
  getOwnershipStart,
  mergeOverlappingPeriods,
  sumDaysInWindow,
} from "./utils/period-math";
import { extendThroughTransfer } from "./utils/period-math";
import { getPeriodEnd } from "./utils/period-math";

export type PeriodCriteriaUsed = "3y-2y" | "5y-3y" | "ratio" | "none";

export interface PeriodCriteriaResult {
  /** 사업용 판정 통과 여부 */
  meets: boolean;
  /** 통과된 기준 ID (none = 3기준 모두 미충족) */
  criteriaUsed: PeriodCriteriaUsed;
  /** 3기준 플래그 — 결과 구조 호환용 */
  criteria: {
    rule2of3Years: boolean;
    rule5Years: boolean;
    rule80Percent: boolean;
  };
  /** 전체 보유기간 중 사업용 비율 */
  ratio: number;
  /** 직전 3년 창 내 사업용 일수 */
  bizInLast3: number;
  /** 직전 5년 창 내 사업용 일수 */
  bizInLast5: number;
  /** 기준 ③ 적용된 임계비율 (0.6 또는 0.8) */
  thresholdRatio: number;
  /** 전체 소유일수 */
  totalOwnershipDays: number;
  /** 유효 사업용 일수 (전체 보유기간 클립, 유예기간 가산 포함) */
  effectiveBusinessDays: number;
  /**
   * 유예기간 가산 일수 (전체 보유기간 window 내, §168조의14①).
   * 사업용 사용기간과의 **합집합 증가분** — 이미 사업용인 날과 겹치는 유예기간은 0으로 잡힌다.
   */
  gracePeriodDays: number;
  /** §168조의6 소유기간 버킷 (1=5년이상·2=3~5년·3=3년미만). 디버깅·테스트용 echo */
  ownershipBucket?: 1 | 2 | 3;
  /** 사람이 읽을 수 있는 설명 */
  detail: string;
  /**
   * 영 §168의6 가·나·다목 구조화 수치(NBL-STATE-HISTORY-E2 · 표시 전용 — 판정은 이 값으로 바뀌지 않는다). 0일 보유 조기 반환에는 없다.
   * 가목 충족 ⇔ 비사업용 일수 > `limitGa`(소유 5년 이상은 `nonBizInWindow5`, 그 밖은 `nonBizTotal`) · 나목 ⇔ `nonBizInWindow3` > `limitNa` · 다목 ⇔ `nonBizTotal` > `limitDa`.
   * `null` = 그 목 없음(3호 나목 · 소유 2년 미만의 가목).
   */
  window5Days?: number;
  nonBizInWindow5?: number;
  window3Days?: number;
  nonBizInWindow3?: number;
  nonBizTotal?: number;
  limitGa?: number | null;
  limitNa?: number | null;
  limitDa?: number;
}

// §168조의6 일수 환산 상수 (법문 "기간의 계산은 일수로 한다").
const ONE_YEAR_DAYS = 365; // 1년
const TWO_YEARS_DAYS = 2 * 365; // 730 — 직전5년 중 2년·소유기간 차감 2년
const THREE_YEARS_DAYS = 3 * 365; // 1095 — 소유기간 차감 3년·버킷2 경계
const FIVE_YEARS_DAYS = 5 * 365; // 1825 — 버킷1 경계
// 주의: 버킷 경계(5.0년/3.0년)·"소유기간 차감 N년"의 윤년 ±1일 환산은 달력연(addYears)
// 대안과 갈릴 수 있다 → 확인 필요(집행기준 1건). 현행 실증 divergence는 모두 버킷 내부라 무영향.

/**
 * §168조의14② 양도일 의제 — 경매·공매·신문공고로 양도가 지연된 경우 의제일을
 * 양도일로 보아 §168조의6(기간기준)만 재판정한다. 지목·도시지역·편입유예·무조건의제는
 * 실제 양도일 유지(호출자가 이 헬퍼를 §168조의6 판정 경로에만 적용).
 */
export function getPeriodJudgmentDate(
  input: Pick<NonBusinessLandInput, "deemedTransferReason" | "deemedTransferDate" | "transferDate">,
): Date {
  if (
    input.deemedTransferReason &&
    input.deemedTransferReason !== "none" &&
    input.deemedTransferDate
  ) {
    return input.deemedTransferDate;
  }
  return input.transferDate;
}

/**
 * 기준 ③ 임계비율 결정.
 * 현행법은 0.6. 2015.2.3. **전** 양도분은 0.8 레거시(구법 「100분의 20」).
 *
 * 🔴 **지목으로 나누지 않는다** — 종전의 「농·임·목 한정」을 2026-09-14에 정정했다.
 *    §168의6은 법 §104의3① **각 호 외의 부분**의 「대통령령으로 정하는 기간」을 정의하는
 *    조문이라 지목별 분기 자체가 없다. 개정 전후 본문 실측(법제처 `target=eflaw`):
 *    - [시행 2015.01.01. 대통령령 제24356호] 각 호 다목(3호는 나목) 「소유기간의 100분의 **20**」
 *    - [시행 2015.02.03. 대통령령 제26067호] 같은 자리 「소유기간의 100분의 **40**」
 *    둘 다 지목을 구분하지 않는다. 제26067호 **부칙 전문(제1조~제23조)** 실측에도 §168의6
 *    개별 적용례·경과조치가 없어 **제2조②**(「이 영 중 양도소득에 관한 개정규정은 이 영 시행
 *    이후 최초로 양도하는 분부터 적용한다」)가 지배한다 ⇒ 경계는 시행일 **2015-02-03** 하나뿐.
 *
 *    종전 구현은 기타토지·별장의 2015.2.3. 전 양도분에 0.6을 적용해 사업용 인정 문턱을
 *    낮췄다 — **비사업용 과소판정**(+10%p 중과 누락) 방향이었다.
 */
export function getThresholdRatio(
  transferDate: Date,
  rules: NonBusinessLandJudgmentRules,
): number {
  const t = rules.periodCriteriaThresholds;
  if (!t) return 0.6;

  if (transferDate < new Date(t.oldThresholdDate)) {
    return t.oldThresholdRatio;
  }
  return t.currentThresholdRatio;
}

/**
 * 3가지 기간기준 중 하나라도 충족하면 사업용 인정 (OR 판정).
 * PASS 즉시 반환하여 최소 비용으로 판정.
 *
 * @param gracePeriods - 유예기간 목록 (§168조의14 ①). 제공 시 사업용 사용기간과 **합집합**으로 묶인다.
 */
export function meetsPeriodCriteria(
  effectivePeriods: DateInterval[],
  acquisitionDate: Date,
  transferDate: Date,
  categoryGroup: LandCategoryGroup,
  rules: NonBusinessLandJudgmentRules = DEFAULT_NON_BUSINESS_LAND_RULES,
  gracePeriods?: GracePeriod[],
): PeriodCriteriaResult {
  // 초일불산입·말일산입(집행기준 104의3-168의6-2 · 국기법 §4 → 민법 §157) — 소유기간 = (취득일, 양도일].
  // 반열린 구간의 끝을 양도일 **다음날**로 두고, 「양도일까지」(end === 양도일) 사용한 구간은 양도일 당일까지 늘린다.
  // 양도일 이전에 끝난 구간의 end는 종전과 같이 배타로 읽는다(사용 종료일 해석은 이 규칙의 범위 밖).
  const ownershipStart = getOwnershipStart(acquisitionDate);
  const periodEnd = getPeriodEnd(transferDate);
  const periods = extendThroughTransfer(effectivePeriods, transferDate);
  const totalOwnershipDays = Math.max(0, differenceInDays(periodEnd, ownershipStart));
  const businessOnlyMerged = mergeOverlappingPeriods(periods);

  // 유예기간(§168조의14①)은 "사업용에 사용한 기간으로 본다"는 **의제**다 — 별도의 일수를
  // 덧붙이는 것이 아니라 그 날을 사업용 사용일로 보는 것이므로 사업용 사용기간과 **합집합**
  // 이어야 한다. 산술 합산하면 겹치는 날이 두 번 계산된다(§168조의14①5·6호는 기산일이
  // 취득일이라 구조적으로 겹친다 — grace-reason-period.ts). 합집합이므로 각 창의 일수는
  // 창 길이를 넘을 수 없고, "창을 꽉 채운 것처럼 보이는" min-clip 인공물도 생기지 않는다.
  const graceIntervals: DateInterval[] =
    gracePeriods && gracePeriods.length > 0
      ? extendThroughTransfer(gracePeriods.map((p) => ({ start: p.startDate, end: p.endDate })), transferDate)
      : [];
  const merged =
    graceIntervals.length > 0
      ? mergeOverlappingPeriods([...periods, ...graceIntervals])
      : businessOnlyMerged;

  // 직전 3년 창 — 양도일 말일 산입 N년의 시작 = (양도일+1) − N년(민법 §160② 역 계산)
  const threeYearsAgo = addYears(periodEnd, -3);
  const windowStart3 = threeYearsAgo > ownershipStart ? threeYearsAgo : ownershipStart;
  const window3Years: DateInterval = { start: windowStart3, end: periodEnd };

  // 직전 5년 창
  const fiveYearsAgo = addYears(periodEnd, -5);
  const windowStart5 = fiveYearsAgo > ownershipStart ? fiveYearsAgo : ownershipStart;
  const window5Years: DateInterval = { start: windowStart5, end: periodEnd };

  // 전체 보유기간 창
  const windowFull: DateInterval = { start: ownershipStart, end: periodEnd };

  // 사업용 사용 일수 (각 창) — merged 는 이미 유예기간과의 합집합
  const effectiveBusinessDays3y = sumDaysInWindow(merged, window3Years.start, window3Years.end);
  const effectiveBusinessDays5y = sumDaysInWindow(merged, window5Years.start, window5Years.end);
  const totalEffectiveBusinessDays = sumDaysInWindow(merged, windowFull.start, windowFull.end);

  // 유예기간 가산 일수 echo (§168조의14①) = 합집합 증가분. 사업용 사용기간과 완전히 겹치는
  // 유예기간은 사업용 일수를 늘리지 않으므로 0이다(결과 카드 "유예기간 가산"의 의미와 일치).
  const gracePeriodDaysApplied =
    graceIntervals.length > 0
      ? totalEffectiveBusinessDays - sumDaysInWindow(businessOnlyMerged, windowFull.start, windowFull.end)
      : 0;

  // 전체 보유기간 초과 클리핑
  const effectiveBusinessDays = Math.min(totalEffectiveBusinessDays, totalOwnershipDays);
  const bizInLast3 = Math.min(effectiveBusinessDays3y, differenceInDays(window3Years.end, window3Years.start));
  const bizInLast5 = Math.min(effectiveBusinessDays5y, differenceInDays(window5Years.end, window5Years.start));

  const ratio = totalOwnershipDays > 0 ? effectiveBusinessDays / totalOwnershipDays : 0;

  const thresholdRatio = getThresholdRatio(transferDate, rules);

  // ── §168조의6 비사업용 기간 판정 (버킷별 가·나·다 AND) ──────────────
  // 각 창의 비사업용 일수 = 창 길이 − 사업용 일수. 창 길이는 clip 반영(짧은 보유 시
  // 직전 N년 창이 소유기간으로 축소). bizInLast3/5 는 이미 win 길이로 min-clip됨.
  const win5len = differenceInDays(window5Years.end, window5Years.start);
  const win3len = differenceInDays(window3Years.end, window3Years.start);
  const nonBizInWindow5 = Math.max(0, win5len - bizInLast5);
  const nonBizInWindow3 = Math.max(0, win3len - bizInLast3);
  const nonBizTotal = Math.max(0, totalOwnershipDays - effectiveBusinessDays);

  /**
   * 다목/3호 나목: 「100분의 40(레거시 농·임·목 20)에 상당하는 기간을 **초과**」 — 비사업용 임계.
   *
   * 🔴 `1 - thresholdRatio`를 쓰지 않는다 (E1-01, 2026-09-02 코드리뷰).
   *    레거시 임계 `1 - 0.8`은 IEEE754에서 `0.19999999999999996`이 되어 임계 일수가 1일 낮게
   *    잡혔고, 사업용이 **정확히 80%**인 2015.2.2. 이전 양도 농·임·목이 비사업용으로 뒤집혔다.
   *    법문이 정하는 것은 「100분의 N」이라는 **정수 분수**이므로 정수로 계산한다.
   */
  const nonBizPercent = Math.round((1 - thresholdRatio) * 100); // 40 (레거시 20)
  const overRatio = nonBizTotal > Math.floor((totalOwnershipDays * nonBizPercent) / 100);

  // 소유기간 버킷 ("이상"=`>=`, "미만"=`<`).
  const ownershipBucket: 1 | 2 | 3 =
    totalOwnershipDays >= FIVE_YEARS_DAYS ? 1 : totalOwnershipDays >= THREE_YEARS_DAYS ? 2 : 3;

  // 0일 보유(취득일=양도일) — 사업용 사용 기간 자체가 없음 → 비사업용(보수적 안전 처리).
  // floor(0×0.4)=0 의 0>0=false 인공물로 사업용 오판되는 것을 차단.
  if (totalOwnershipDays === 0) {
    return buildResult(
      false,
      "none",
      { rule2of3Years: false, rule5Years: false, rule80Percent: false },
      {
        ratio, bizInLast3, bizInLast5, thresholdRatio,
        totalOwnershipDays, effectiveBusinessDays, gracePeriodDays: gracePeriodDaysApplied,
        ownershipBucket,
      },
      "0일 보유(취득일=양도일) — 사업용 기간 없음 → 비사업용",
    );
  }

  // 각 목 비사업용 충족 여부 (법문 "초과" = strict `>`).
  // 가목(장기/직전5년 lens) — 버킷별 정의 상이.
  let nbA: boolean;
  // 나목(직전 3년 중 1년 초과) — 버킷1·2만. 버킷3은 직전3년 목 없음.
  let nbB3y: boolean;
  let isNonBusiness: boolean;
  let bucketDetail: string;
  let applyBucket3A = false;
  let limitGa: number | null; // 가목 임계 일수(없으면 null) — echo 전용

  if (ownershipBucket === 1) {
    limitGa = TWO_YEARS_DAYS;
    nbA = nonBizInWindow5 > TWO_YEARS_DAYS; // 가. 직전 5년 중 2년(730일) 초과
    nbB3y = nonBizInWindow3 > ONE_YEAR_DAYS; // 나. 직전 3년 중 1년(365일) 초과
    isNonBusiness = nbA && nbB3y && overRatio; // 다. 40% 초과
    bucketDetail =
      `1호(소유 5년 이상): 직전5년 비사업 ${nonBizInWindow5}일(가 ${nbA ? "충족" : "미충족"}), ` +
      `직전3년 비사업 ${nonBizInWindow3}일(나 ${nbB3y ? "충족" : "미충족"}), ` +
      `전체 비사업 ${nonBizTotal}일(다 ${overRatio ? "충족" : "미충족"})`;
  } else if (ownershipBucket === 2) {
    limitGa = totalOwnershipDays - THREE_YEARS_DAYS;
    nbA = nonBizTotal > totalOwnershipDays - THREE_YEARS_DAYS; // 가. 소유기간−3년 초과
    nbB3y = nonBizInWindow3 > ONE_YEAR_DAYS; // 나. 직전 3년 중 1년 초과
    isNonBusiness = nbA && nbB3y && overRatio; // 다. 40% 초과
    bucketDetail =
      `2호(소유 3~5년): 전체 비사업 ${nonBizTotal}일 > 소유−3년 ${totalOwnershipDays - THREE_YEARS_DAYS}일(가 ${nbA ? "충족" : "미충족"}), ` +
      `직전3년 비사업 ${nonBizInWindow3}일(나 ${nbB3y ? "충족" : "미충족"}), ` +
      `전체 비사업 ${nonBizTotal}일(다 ${overRatio ? "충족" : "미충족"})`;
  } else {
    // 3호(소유 3년 미만): 가(소유−2년) · 나(40%). 단서: 소유 2년 미만이면 가목 미적용.
    applyBucket3A = totalOwnershipDays >= TWO_YEARS_DAYS;
    limitGa = applyBucket3A ? totalOwnershipDays - TWO_YEARS_DAYS : null;
    nbA = applyBucket3A && nonBizTotal > totalOwnershipDays - TWO_YEARS_DAYS;
    nbB3y = false; // 버킷3엔 직전3년 1년초과 목 없음
    isNonBusiness = applyBucket3A ? nbA && overRatio : overRatio;
    bucketDetail = applyBucket3A
      ? `3호(소유 2~3년): 전체 비사업 ${nonBizTotal}일 > 소유−2년 ${totalOwnershipDays - TWO_YEARS_DAYS}일(가 ${nbA ? "충족" : "미충족"}), ` +
        `전체 비사업 ${nonBizTotal}일(나 ${overRatio ? "충족" : "미충족"})`
      : `3호 단서(소유 2년 미만, 가목 미적용): 전체 비사업 ${nonBizTotal}일(나 ${overRatio ? "충족" : "미충족"})`;
  }

  const isBusiness = !isNonBusiness;

  // 레거시 호환 boolean — "사업용으로 인정하는 lens" (각 활성 목 미충족 = 사업용).
  // De Morgan: isBusiness = rule5Years || rule2of3Years || rule80Percent.
  const rule5Years = ownershipBucket === 3 ? applyBucket3A && !nbA : !nbA; // 가목 lens
  const rule2of3Years = ownershipBucket === 3 ? false : !nbB3y; // 직전3년 나목 lens
  const rule80Percent = !overRatio; // 비율 다목/나목 lens

  const flags = { rule2of3Years, rule5Years, rule80Percent };
  const metrics = {
    ratio, bizInLast3, bizInLast5, thresholdRatio,
    totalOwnershipDays, effectiveBusinessDays, gracePeriodDays: gracePeriodDaysApplied,
    ownershipBucket,
    window5Days: win5len, nonBizInWindow5, window3Days: win3len, nonBizInWindow3, nonBizTotal,
    limitGa, limitNa: ownershipBucket === 3 ? null : ONE_YEAR_DAYS, limitDa: Math.floor((totalOwnershipDays * nonBizPercent) / 100),
  };

  // criteriaUsed: 사업용 결정 lens. 우선순위 직전3년 > 가목(장기) > 비율 (기존 순서 유지).
  let criteriaUsed: PeriodCriteriaUsed = "none";
  if (isBusiness) {
    criteriaUsed = rule2of3Years ? "3y-2y" : rule5Years ? "5y-3y" : "ratio";
  }
  const detail = isBusiness
    ? `사업용 — ${bucketDetail} → 가·나·다 중 일부 미충족(사업용)`
    : `비사업용 — ${bucketDetail} → 모두 충족(비사업용)`;

  return buildResult(isBusiness, criteriaUsed, flags, metrics, detail);
}

function buildResult(
  meets: boolean,
  criteriaUsed: PeriodCriteriaUsed,
  criteria: PeriodCriteriaResult["criteria"],
  metrics: Pick<PeriodCriteriaResult, "ratio" | "bizInLast3" | "bizInLast5" | "thresholdRatio" | "totalOwnershipDays" | "effectiveBusinessDays" | "gracePeriodDays" | "ownershipBucket"> &
    Partial<Pick<PeriodCriteriaResult, "window5Days" | "nonBizInWindow5" | "window3Days" | "nonBizInWindow3" | "nonBizTotal" | "limitGa" | "limitNa" | "limitDa">>,
  detail: string,
): PeriodCriteriaResult {
  return { meets, criteriaUsed, criteria, ...metrics, detail };
}

// ============================================================
// 도시지역 편입유예 판정
// ============================================================

export interface IncorporationGraceResult {
  isApplied: boolean;
  graceYears: 2 | 3;
  graceEndDate: Date;
  detail: string;
}

/**
 * 도시지역 편입유예 — **세 지목 공용**.
 *
 * 근거 조문은 지목마다 다르지만 **기간과 창(窓)의 의미가 같아** 한 함수로 묶는다:
 *   · 농지 「소득세법 시행령」 §168의8⑥  — 법 §104의3①1호나목 단서의 「대통령령으로 정하는 기간」
 *   · 목장 같은 영 §168의10⑤            — 법 같은 항 3호가목 괄호의 같은 기간
 *   · **임야** 같은 영 §168의9①2호 **단서** — 「도시지역으로 편입된 날부터 3년이 경과한 임야를 제외」
 *
 * 임야가 이 함수를 쓰는 것이 종전 주석에 없어 농지·목장 전용으로 읽혔다. 실측으로 확인한 근거:
 *   · 2014.03.11. 시행본 — §168의8⑥ 「**2년**」 / §168의9①2호 단서 「편입된 날부터 **2년**이 경과한」
 *   · 제26067호 [시행 **2015.02.03**] — 셋 다 **3년**으로 함께 개정
 *   ⇒ 아래 2년/3년 연혁은 임야에도 그대로 맞다.
 *
 * ⚠️ **문언 방향은 반대인데 귀결이 같다.** 농지·목장은 「N년이 **지나지 아니한**」 것을 제외(사업용)로
 * 적고, 임야는 「N년이 **경과한**」 것을 제외(비사업용)로 적는다. 둘 다 「N년 이내 → 사업용」이므로
 * `isApplied`(= 편입일 + N년 이내)를 사업용으로 해석하는 것은 세 지목 모두 옳다.
 *
 * ⚠️ **다만 편입일이 미상일 때의 기본값은 지목마다 논리가 다르다** — 임야는
 * `checkForestIncorporationGrace`를 거치게 해 그 선택을 명시했다(V5-d).
 */
export function checkIncorporationGrace(
  urbanIncorporationDate: Date | undefined,
  transferDate: Date,
  rules: NonBusinessLandJudgmentRules = DEFAULT_NON_BUSINESS_LAND_RULES,
): IncorporationGraceResult {
  if (!urbanIncorporationDate) {
    return {
      isApplied: false,
      graceYears: 3,
      graceEndDate: transferDate,
      detail: "도시지역 편입일 미제공",
    };
  }
  const graceConf = rules.urbanIncorporationGrace;
  const changeDate = graceConf ? new Date(graceConf.changeDate) : new Date("2015-02-03");
  const graceYears: 2 | 3 =
    transferDate < changeDate
      ? ((graceConf?.graceYearsOld ?? 2) as 2)
      : ((graceConf?.graceYearsNew ?? 3) as 3);
  const graceEndDate = addYears(urbanIncorporationDate, graceYears);
  const isApplied = transferDate <= graceEndDate;
  return {
    isApplied,
    graceYears,
    graceEndDate,
    detail: isApplied
      ? `편입일 ${urbanIncorporationDate.toISOString().slice(0, 10)}부터 ${graceYears}년 유예 적용`
      : `편입일 ${urbanIncorporationDate.toISOString().slice(0, 10)}부터 ${graceYears}년 유예 경과`,
  };
}

/**
 * 임야 전용 편입유예 — 「소득세법 시행령」 §168의9①2호 **단서**.
 *
 * 기간·창은 농지·목장과 같으므로 계산은 `checkIncorporationGrace`에 위임한다(위 주석의 실측 근거).
 * 이 래퍼가 존재하는 이유는 **편입일이 미상일 때의 기본값이 지목마다 논리가 다르기 때문**이다.
 *
 * ## 무엇이 다른가 (V5-d)
 *
 * 날짜 사실이 어느 쪽에 유리한지가 반대다:
 *   · 농지·목장 — 「N년 **미경과**」가 **납세자에게 유리한 예외**다(법 §104의3①1호나목 단서·3호가목
 *     괄호). 미입증이면 예외를 세울 수 없으니 유예 미적용 = 비사업용이 자연스럽다.
 *   · 임야 — 법 §104의3①2호 본문이 「임야 = 비사업용」이고 가목이 그 예외(공익·보호육성)를 열며,
 *     이 영 §168의9①2호가 그 예외의 내용을 정한다. 그 **단서**의 「N년 **경과**」는 열린 예외를
 *     다시 닫는, 즉 **과세를 되살리는 적극적 사실**이다.
 *
 * ⇒ 문리로는 「경과」가 입증되지 않으면 단서를 적용할 수 없다고 읽을 여지가 있다.
 *   반대로 §168의9①2호 자체가 납세자에게 유리한 예외 규정이므로 「단서에 걸리지 않음」까지
 *   납세자가 소명해야 한다는 독법도 성립한다.
 *
 * ## ✅ 확정 — 미상이면 유예 미적용(비사업용) (2026-09-14)
 *
 * **후자를 채택한다.** 근거는 조문의 **원칙/예외 구조**다:
 *   · 법 §104의3①2호 **본문**이 「임야」를 비사업용으로 정하고(원칙),
 *   · 가목이 그 예외를 열며, 이 영 §168의9①2호가 예외의 내용을,
 *   · 그 **단서**가 예외의 한계를 정한다.
 *
 * ⇒ 사업용(= 예외)을 주장하는 쪽이 그 요건사실을 뒷받침할 책임을 진다. 편입일은 그 예외가
 *   유효하게 유지되는지를 정하는 요건사실이므로, **미상이면 예외를 세울 수 없어** 원칙인
 *   비사업용으로 확정한다. 농지·목장과 결과적으로 같은 기본값이지만 **경로가 다르다** —
 *   농지·목장은 「유리한 예외 미입증」, 임야는 「원칙 복귀」다.
 *
 * 실무 실증: **조심 2022서8116**(2023.9.12., 양도) — 쟁점이 「비사업용 토지에 해당하지 않는다는
 * **청구주장**의 당부」로 구성되고, 청구인이 산림경영계획인가서·산림청 회신·임대차계약서를
 * 대어 §168의9①2호가목 예외를 세웠다. 예외는 **주장하는 쪽이 자료로 세운다**.
 * ⚠️ 다만 이 재결례는 **단서(N년 경과)의 입증책임을 직접 다루지 않는다** — 구조와 실무를
 *    보여줄 뿐이므로 그 이상으로 인용하지 말 것.
 *
 * 실무 노출도 좁다 — ⑧ 검증(`transfer-tax-validate-nbl.ts:208`)이 도시지역 임야(시업중·특수지구)에
 * 편입일을 **필수 입력으로 차단**하므로, 미상 조합은 API 직접 호출·구 이력 복원처럼 검증을
 * 우회하는 경로에서만 생긴다.
 *
 * ⛔ **재검토 금지.** 「입증책임 판례·예규가 없어 보류」였던 상태는 2026-09-14에 닫혔다.
 *    뒤집으려면 단서의 입증책임을 **정면으로** 다룬 판례·예규가 필요하다(방향은 과소과세).
 */
export function checkForestIncorporationGrace(
  urbanIncorporationDate: Date | undefined,
  transferDate: Date,
  rules: NonBusinessLandJudgmentRules = DEFAULT_NON_BUSINESS_LAND_RULES,
): IncorporationGraceResult {
  return checkIncorporationGrace(urbanIncorporationDate, transferDate, rules);
}

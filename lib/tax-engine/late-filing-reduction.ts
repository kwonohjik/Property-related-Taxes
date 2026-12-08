/**
 * 기한 후 신고 무신고가산세 감면 — 「국세기본법」 §48②2호 · §48②3호라목 (🔴 G-05)
 *
 * ## 왜 별도 파일인가
 *
 * 이 감면은 **세목 중립**이다. `calculateFilingPenalty`(부동산·주식 정본)와
 * `calcInheritanceGiftFilingPenalty`(상속·증여)가 **같은 규칙**을 쓰므로, 감면율 결정을
 * 세목 파일 안에 두면 조문 개정 때 한쪽만 고쳐져 조용히 갈린다. 이 저장소가 반복해서
 * 잡은 결함 유형이다(가산세 코드리뷰 뿌리 R-1 「같은 규칙의 복수 구현」).
 *
 * ## 두 조문의 우열 — 라목이 지배한다
 *
 * §48②3호라목은 「**제2호에도 불구하고**」로 시작한다. 예정신고기한까지 예정신고를 하지
 * 않았고 **확정신고기한까지** 기한 후 신고를 했다면 경과기간과 무관하게 **일률 50%**이고,
 * 2호의 체감표(50/30/20)는 배제된다. 그래서 확정신고기한을 넘긴 뒤에야 2호로 내려온다.
 *
 * ## 대상 가산세
 *
 * 두 조문 모두 「**제47조의2에 따른 가산세만** 해당」이다 — 무신고가산세 전용이다.
 * 과소신고(§47의3)는 §48②**1호**(수정신고)가, 납부지연(§47의4)은 어느 쪽도 담당하지 않는다.
 * 호출부가 `filingType === "none"` 으로 게이트한다.
 *
 * ## 배제 단서
 *
 * 두 조문 모두 「과세표준과 세액을 결정(경정)할 것을 **미리 알고** 기한 후 신고를 한 경우는
 * 제외」한다. 이것이 `priorAssessmentNotified` 다 — §48②1호(수정신고) 경로가 이미 같은
 * 이름으로 모델링하고 있고(`transfer-tax-amendment.ts`), 그 계약을 그대로 따른다.
 * **입력 없이 감면율을 무조건 곱하면 반대 방향(과소산정) 결함이 된다.**
 *
 * @see docs/reviews/penalty-code-review-2026-09.md §G-05
 */

import { isAfter, parseISO } from "./utc-date";
import { nationalTaxDeadlineEnd, reductionPeriodEnd } from "./civil-period";
import {
  LATE_FILING_45_3,
  LATE_FILING_REDUCTION_48_2_2,
  LATE_FILING_REDUCTION_48_2_2_TABLE,
  LATE_FILING_REDUCTION_48_2_2_TABLE_2007,
  LATE_FILING_REDUCTION_48_2_2_TABLE_2012,
  LATE_FILING_REDUCTION_48_2_3_RA,
  LATE_FILING_REDUCTION_48_2_3_RA_RATE,
  NATIONAL_TAX_DEADLINE_SPECIAL_5,
} from "./legal-codes/common";

/** 기한 후 신고 감면 판정 입력 */
export interface LateFilingReductionInput {
  /**
   * 법정신고기한. 양도소득세는 **예정신고기한**(소득세법 §105①)이고,
   * 상속은 §67①·§67④, 증여는 §68① 이다. 호출부가 파생해 넘긴다.
   */
  statutoryDeadline?: Date | string;
  /** 실제 기한 후 신고일 (「국세기본법」 §45의3) */
  actualFilingDate?: Date | string;
  /**
   * 확정신고기한. **있으면 §48②3호라목 판정에 쓴다** — 양도소득세 §110①(다음 해 5월 31일).
   *
   * ⚠️ 예정신고 제도가 없는 세목(상속·증여)은 **넘기지 않는다**. 넘기면 라목이 성립하지
   *    않는 국면에 일률 50%가 붙어 과소산정이 된다.
   */
  finalReturnDeadline?: Date | string;
  /** 「결정·경정할 것을 미리 알고」 제출 — 두 조문 공통 배제 단서 */
  priorAssessmentNotified?: boolean;
}

/** 감면 판정 결과 */
export interface LateFilingReduction {
  /** 감면율 (0 · 0.2 · 0.3 · 0.5) */
  rate: number;
  /** 적용 조문 — 감면이 없으면 빈 문자열 */
  ruleRef: string;
}

const NONE: LateFilingReduction = { rate: 0, ruleRef: "" };

function toDateOrNull(v: Date | string | undefined): Date | null {
  if (!v) return null;
  const d = typeof v === "string" ? parseISO(v) : v;
  return isNaN(d.getTime()) ? null : d;
}

/**
 * 기한 후 신고 감면율 결정 — 라목 우선, 그다음 2호 체감표.
 *
 * 기한·신고일이 없으면 0을 돌려준다(방어적 — 입력이 없으면 감면을 만들지 않는다).
 *
 * 🔑 호출부는 세법의 **역상** 기한을 넘긴다. 국세기본법 §5①(토·일·공휴일·대체공휴일·근로자의 날이면
 *    다음날)은 여기서 적용한다 — 「법정신고기한」 자체가 그 다음날이 되므로 기한 내 판정과 「지난 후 N개월」
 *    기산이 모두 연장된 기한을 쓴다. 「N개월 이내」의 끝은 기한 다음날부터 역으로 센 만료일(민법 §157·§160,
 *    기한이 말일이면 만료 월의 말일)이다 — `addMonths`는 4.30 + 1개월 = 5.30으로 하루 짧다. 그 만료일이
 *    토요일·공휴일이면 익일(민법 §161 — 기간이라 §5①이 아니라 국세기본법 §4로 민법을 따른다).
 */
export function resolveLateFilingReduction(
  input: LateFilingReductionInput,
): LateFilingReduction {
  if (input.priorAssessmentNotified) return NONE;

  const calendarDeadline = toDateOrNull(input.statutoryDeadline);
  const filingDate = toDateOrNull(input.actualFilingDate);
  if (!calendarDeadline || !filingDate) return NONE;
  const deadline = nationalTaxDeadlineEnd(calendarDeadline).end;

  // 기한 내 신고면 애초에 기한 후 신고가 아니다.
  if (!isAfter(filingDate, deadline)) return NONE;

  // ── §48②3호라목 — 「제2호에도 불구하고」 확정신고기한 이내면 일률 50% ──
  const calendarFinal = toDateOrNull(input.finalReturnDeadline);
  const finalDeadline = calendarFinal ? nationalTaxDeadlineEnd(calendarFinal).end : null;
  // 라목은 2017.12.19. 개정 부칙 §5 — 2018.1.1. 이후 도래하는 확정신고기한분부터(2017 시행본엔 다·라목이 없다).
  if (finalDeadline && finalDeadline.getTime() >= RA_FROM && !isAfter(filingDate, finalDeadline)) {
    return {
      rate: LATE_FILING_REDUCTION_48_2_3_RA_RATE,
      ruleRef: `${LATE_FILING_REDUCTION_48_2_3_RA} (${LATE_FILING_45_3})`,
    };
  }

  // ── §48②2호 — 기한 후 신고일 시기별 표(오름차순 순차 매칭) ──
  for (const { maxMonths, rate } of lateFilingReductionTable(deadline, filingDate)) {
    if (!isAfter(filingDate, reductionPeriodEnd(deadline, maxMonths))) {
      return { rate, ruleRef: `${LATE_FILING_REDUCTION_48_2_2} (${LATE_FILING_45_3})` };
    }
  }

  return NONE; // 6개월 초과 — 감면 없음
}

const RA_FROM = Date.UTC(2018, 0, 1);
const TABLE_2020_FROM = Date.UTC(2020, 0, 1);
const TABLE_2012_FROM = Date.UTC(2012, 0, 1);
const TABLE_2007_FROM = Date.UTC(2007, 0, 1);

/**
 * §48②2호 감면표 — **기한 후 신고일** 시기별(각 시행본 본문 · 부칙은 `legal-codes/common.ts` 표 주석).
 * 2020.1.1. 이후 50/30/20 · 2012.1.1.~2019.12.31. 50/20 · 2007~2011 1개월 50% ·
 * 법정신고기한이 2007.1.1. 전이면 감면 조문 없음(2006.12.30. 개정 부칙 §8①).
 * 기한이 2020 전이어도 2020.1.1. 이후 처음 기한 후 신고하면 현행 표다(2019.12.31. 개정 부칙 §8).
 */
export function lateFilingReductionTable(
  deadline: Date,
  filingDate: Date,
): readonly { readonly maxMonths: number; readonly rate: number }[] {
  if (deadline.getTime() < TABLE_2007_FROM) return [];
  const t = filingDate.getTime();
  if (t >= TABLE_2020_FROM) return LATE_FILING_REDUCTION_48_2_2_TABLE;
  return t >= TABLE_2012_FROM ? LATE_FILING_REDUCTION_48_2_2_TABLE_2012 : LATE_FILING_REDUCTION_48_2_2_TABLE_2007;
}

/**
 * 「기한후신고」로 고른 신고일이 사실은 법정신고기한(국세기본법 §5① 연장 반영) **이내**인가.
 * 그렇다면 기한 후 신고가 아니다 — 무신고가산세를 감면 없이 매기면 안 되므로 ⑧·⑫가 이 술어로 막는다.
 * (토요일 기한 다음 월요일 신고처럼 역상 기한만 보면 늦어 보이는 경우가 주로 걸린다.)
 */
export function isLateFilingWithinDeadline(
  statutoryDeadline: Date | string | undefined,
  actualFilingDate: Date | string | undefined,
): boolean {
  const calendarDeadline = toDateOrNull(statutoryDeadline);
  const filingDate = toDateOrNull(actualFilingDate);
  if (!calendarDeadline || !filingDate) return false;
  return !isAfter(filingDate, nationalTaxDeadlineEnd(calendarDeadline).end);
}

/**
 * `isLateFilingWithinDeadline`이 참일 때의 안내 — ⑧·⑫ 공통 문구.
 * `choice`는 화면의 기한 내 선택지 이름(상속·증여 「기한 내 신고」 · 양도 「정상신고」(과소·초과환급신고 포함)).
 */
export function lateFilingWithinDeadlineMessage(
  statutoryDeadline: Date | string,
  choice: string = "「기한 내 신고」",
): string {
  const cal = toDateOrNull(statutoryDeadline);
  const ext = cal ? nationalTaxDeadlineEnd(cal) : undefined;
  const until = ext ? ext.end.toISOString().slice(0, 10) : String(statutoryDeadline);
  const why = ext?.extended ? ` — 기한이 토요일·일요일·공휴일이라 그 다음날까지 늘어납니다(${NATIONAL_TAX_DEADLINE_SPECIAL_5})` : "";
  return `기한후신고일이 법정신고기한(${until}) 이내입니다${why}. ${choice}를 선택하세요.`;
}

/** 양도소득세 화면의 기한 내 선택지 — ⑧(`transfer-tax-validate.ts`)·⑫(`filingPenaltyDetailsSchema`) 공통 */
export const TRANSFER_WITHIN_DEADLINE_CHOICE = "「정상신고」(또는 과소·초과환급신고)";

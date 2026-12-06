/**
 * KRX 거래일 캘린더 헬퍼.
 *
 * 1차 판정: 평일(월~금) + KRX_HOLIDAYS_2020_2026 정적 fixture 미포함.
 * 2차 판정(범위 밖 또는 임시휴장 갱신): 키움 ka10081 응답 자체가 거래일만 반환 — 호출 측 책임.
 *
 * 정책: 자동 fallback 채움 금지 (`feedback_no_silent_apportion_fallback`).
 *      여기서는 단순 판정만 제공하며, "잘 모르겠음" 일자는 calendar.ts가 임의로 거래일로 처리하지 않는다.
 */

import { KRX_HOLIDAYS_2020_2026, KRX_HOLIDAY_FIXTURE_RANGE } from "./data/krx-holidays-2020-2026";
import { isYearEndNonTrading } from "./year-end-holiday";

/**
 * "YYYY-MM-DD" → Date (UTC). 잘못된 포맷은 Invalid Date.
 */
function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}

/**
 * Date → "YYYY-MM-DD" (UTC).
 */
export function formatIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0=일, 6=토

export function dayOfWeek(iso: string): DayOfWeek {
  return parseIsoDate(iso).getUTCDay() as DayOfWeek;
}

export function isWeekend(iso: string): boolean {
  const dow = dayOfWeek(iso);
  return dow === 0 || dow === 6;
}

export function isKrxHolidayInFixture(iso: string): boolean {
  return KRX_HOLIDAYS_2020_2026.has(iso);
}

/**
 * iso 일자가 KRX 거래일인가?
 *
 * - 주말 → false
 * - fixture 범위 내 휴장일 → false
 * - 납회기간 (12-29 / 12-30 / 12-31, year-agnostic) → false
 * - fixture 범위 밖 → 주말·납회만 false (휴장일 판단 보류 — 호출 측이 키움 응답으로 보정)
 */
export function isKrxTradingDay(iso: string): boolean {
  if (isWeekend(iso)) return false;
  if (isKrxHolidayInFixture(iso)) return false;
  if (isYearEndNonTrading(iso)) return false;
  return true;
}

/**
 * iso 일자의 비거래일 사유 라벨.
 * 거래일이면 빈 문자열.
 */
export function nonTradingLabel(iso: string): string {
  const dow = dayOfWeek(iso);
  if (dow === 6) return "토요일 · 거래일 제외";
  if (dow === 0) return "일요일 · 거래일 제외";
  if (isKrxHolidayInFixture(iso)) return "휴장일 · 거래일 제외";
  if (isYearEndNonTrading(iso)) return "납회기간 · 거래일 제외";
  return "";
}

/**
 * 평가기준일을 거래일 anchor로 보정 — 상증령 §52의2.
 *
 * 1) 사용자 명시 (2026-05-28): MM-DD ∈ {12-29, 12-30, 12-31} 납회기간 → 12-28로 jump
 * 2) cursor가 비거래일(토·일·KRX 휴장)이면 -1일씩 거꾸로 search
 *
 * 이미지 13 사례:
 *   ㉮ 2022-12-03(토) → 2022-12-02(금)
 *   ㉯ 2022-12-15(목, 거래일) → 그대로
 *   ㉰ 2001-12-31(납회) → 12.28(금)
 *   AS-07: 2024-12-30(납회) → jump 12.28(토) → search 12.27(금)
 *   AS-08: 2025-12-31(납회) → jump 12.28(일) → search 12.27(토) → 12.26(금)
 *
 * 무한 루프 가드: 최대 30일 이전까지 search (정상 경로 6일 이내 종료).
 */
export function resolveValuationAnchor(valuationDateIso: string): string {
  if (!valuationDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(valuationDateIso)) {
    return valuationDateIso;
  }
  const [y, m, d] = valuationDateIso.split("-").map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));

  // Step 1: 납회기간이면 12-28로 jump
  if (isYearEndNonTrading(valuationDateIso)) {
    cursor.setUTCFullYear(y, 11, 28); // month=11 (Dec, 0-indexed), day=28
  }

  // Step 2: cursor가 비거래일이면 -1일씩 거꾸로 search (최대 30 iteration)
  for (let i = 0; i < 30; i++) {
    if (isKrxTradingDay(formatIsoDate(cursor))) {
      return formatIsoDate(cursor);
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  // 30일 안에 거래일 못 찾음 — 이론상 불가. fallback: 마지막 cursor.
  return formatIsoDate(cursor);
}

/**
 * anchor 전후 2개월 슬롯 — 상증법 §63①1가목 평가구간 (교재 방식).
 *
 * 시작 = anchor − 2개월 + 1일   (anchor를 첫째 날로 거꾸로 센 2개월)
 * 종료 = anchor + 2개월 − 1일   (anchor를 첫째 날로 센 2개월 — 민법 §160②·③)
 * anchor(평가기준일)는 이전·이후 양쪽에 든다.
 *
 * ⚠️ **사용자 결정 2026-12-06: 2개월 창만 교재 방식.** 2026-09-01에 조문 문언(상증령 §52의2②2호
 *    「이전 2월이 되는 날부터」)을 근거로 경계일 포함으로 바꿨으나, 교재 사례(이미지 13 3건·
 *    「상장주식의 평가사례」 H사 2022-07-06 → 05-07~09-05)가 모두 경계일을 뺀다.
 *    양도일 이전 1개월(`buildOneMonthBeforeSlots`)·상장 후 1개월(§165⑤)은 경계일 포함 그대로다.
 *
 * 말일 처리: 종료 쪽 해당일이 없는 달이면 그 달 말일에 끝난다(민법 §160③) — 2023-12-31 → 2024-02-29.
 *           시작 쪽은 소급 2개월을 말일로 맞춘 뒤 다음날 — 2023-04-30 → 2023-03-01.
 *
 * 이미지 13 사례:
 *   anchor=2022-12-02 → [2022-10-03, 2023-02-01]
 *   anchor=2022-12-15 → [2022-10-16, 2023-02-14]
 *   anchor=2001-12-28 → [2001-10-29, 2002-02-27]
 * 교재 H사: anchor=2022-07-06 → [2022-05-07, 2022-09-05]
 */
export function buildSurroundingSlotsFromAnchor(anchorIso: string): string[] {
  if (!anchorIso || !/^\d{4}-\d{2}-\d{2}$/.test(anchorIso)) return [];
  const [y, m, d] = anchorIso.split("-").map(Number);
  const anchor = new Date(Date.UTC(y, m - 1, d));

  const start = twoMonthWindowStart(anchor);
  const end = twoMonthWindowEnd(anchor);

  const slots: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime()) {
    slots.push(formatIsoDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return slots;
}

/**
 * §99①3·§165③ "양도일 이전 1개월" 슬롯 기간 — **양쪽 경계일 모두 포함**.
 *
 * 법률 용어 정의 (사용자 검증, 2026-05-19):
 *   - "이전·이후" = 양도일 포함
 *   - "전·후" = 양도일 미포함
 *
 * ⚠️ **종전 판정 정정 (2026-09-01)**
 *
 * 종전에는 분모를 `[transferDate − 1개월 + 1일, transferDate]`로 잡았다. 위 「이전 = 양도일
 * 포함」에서 **끝점 포함**만 읽고, 시작점은 1개월 어치 일수를 맞추려고 하루 밀었던 것이다.
 * 그 둘은 별개 문제였다 — 끝을 포함한다고 시작을 빼야 할 이유가 없다.
 *
 * 정본은 상증령 §52의2②2호다:
 *   「평가기준일 **이전 2월이 되는 날부터** 동 사유가 발생한 날의 전일까지의 기간」
 * 같은 항 1호·3호는 경계를 뺄 때 「사유가 발생한 날의 **다음날**부터」라고 **명시**한다.
 * ⇒ 조문이 뺄 때는 그렇게 적는데 정상 구간의 시작은 「~되는 날**부터**」이므로 **포함**이다.
 * §165③이 「"평가기준일 전후 2개월"은 "양도일·취득일 이전 1개월"로 한다」로 치환하므로
 * 1개월 창에도 그대로 적용된다.
 * (2개월 창 `buildSurroundingSlotsFromAnchor`는 2026-12-06 사용자 결정으로 교재 방식 — 경계일 제외.
 *  1개월 창은 이 결정 범위 밖이라 경계일 포함 그대로다.)
 *
 * 따라서 본 평균 분모 = **[transferDate − 1개월, transferDate]** (양쪽 포함).
 *
 * anchor 시프트: 양도일이 비거래일이면 직전 거래일로 anchor 이동 후 동일 산식.
 *   (양도일이 거래일 아니면 종가 부재 → 직전 거래일을 분모 마지막 일자로)
 *
 * - 제보 케이스: 2026-02-26 (목) → [2026-01-26 ~ 2026-02-26] (32일).
 * - 윤년 처리: 2024-03-01 (삼일절) → anchor=2024-02-29 → [2024-01-29 ~ 2024-02-29] (32일).
 * - 일반: 2024-06-03 (월) → anchor=6/3 → [2024-05-03 ~ 2024-06-03] (32일).
 * - 토요일: 2025-06-21 (토) → anchor=6/20 (금) → [2025-05-20 ~ 2025-06-20] (32일).
 *
 * ⚠️ 「1개월 = 31일」이 아니다. 말일 클램프 때문에 달마다 29~32일로 달라진다.
 */
/**
 * 기준일의 **소급 1개월** 시점 (민법 §160② 역산 — 해당일이 없는 달이면 그 달의 말일).
 *
 *   2023-03-31 → 2023-02-28   (2월에 31일이 없다)
 *   2023-05-31 → 2023-04-30   (4월에 31일이 없다)
 *   2024-03-29 → 2024-02-29   (윤년 — 해당일이 실재하므로 그대로)
 *   2023-01-31 → 2022-12-31   (12월은 31일 — 그대로)
 */
function monthBeforeClamped(anchor: Date): Date {
  return addMonthsClamped(anchor, -1);
}

/**
 * `monthBeforeClamped`의 일반형 — 임의 개월 수 가감 + 민법 §160② 말일 클램프.
 *
 * 2개월 창(상증법 §63①1가목)과 1개월 창(소득세법 §99①3)이 **같은 클램프 규칙**을 써야
 * 하는데 종전에는 2개월 쪽만 맨 `setUTCMonth`를 써서 월말에 달을 넘겼다.
 *
 *   addMonthsClamped(2023-04-30, -2) → 2023-02-28  (2월에 30일이 없다)
 *   addMonthsClamped(2023-03-31, -1) → 2023-02-28
 *   addMonthsClamped(2024-01-29, +1) → 2024-02-29  (윤년 — 해당일이 실재하므로 그대로)
 */
function addMonthsClamped(anchor: Date, deltaMonths: number): Date {
  const y = anchor.getUTCFullYear();
  const mIdx = anchor.getUTCMonth(); // 0-based
  const d = anchor.getUTCDate();
  const moved = new Date(Date.UTC(y, mIdx + deltaMonths, d));
  // 오버플로 감지 — 기대한 달이 아니면 짧은 달을 넘어간 것이다.
  const expected = ((mIdx + deltaMonths) % 12 + 12) % 12;
  if (moved.getUTCMonth() !== expected) {
    moved.setUTCDate(0); // 넘어간 달의 **직전** 달 말일로 되돌린다
  }
  return moved;
}

/** 2개월 창 시작 = (anchor 소급 2개월, 말일 클램프) + 1일. */
function twoMonthWindowStart(anchor: Date): Date {
  const start = addMonthsClamped(anchor, -2);
  start.setUTCDate(start.getUTCDate() + 1);
  return start;
}

/**
 * 2개월 창 종료 = anchor + 2개월의 전날. 그 달에 해당일이 없으면(클램프됨) 그 달 말일 그대로.
 * 클램프되면 일자가 anchor보다 작아지므로 일자 비교로 판별한다.
 */
function twoMonthWindowEnd(anchor: Date): Date {
  const end = addMonthsClamped(anchor, 2);
  if (end.getUTCDate() === anchor.getUTCDate()) end.setUTCDate(end.getUTCDate() - 1);
  return end;
}

export function buildOneMonthBeforeSlots(transferDateIso: string): string[] {
  if (!transferDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(transferDateIso)) return [];

  // anchor 시프트 — 양도일이 **매매가 없는 날**이면 직전 거래일로 옮긴다.
  //
  // 근거: 상증법 §63①1가목 괄호 「평가기준일이 **공휴일 등 대통령령으로 정하는 매매가 없는 날**인
  //       경우에는 **그 전일을 기준으로 한다**」 + 상증령 §52의2④(공휴일·대체공휴일·토요일).
  //       소득세법 §99①3이 이 가목을 준용하므로 양도세에도 그대로 적용된다.
  //
  // 종전에는 **토·일만** 보아 삼일절·현충일 같은 평일 공휴일과 납회기간(12/29~31)에는
  // 시프트가 일어나지 않았다. 같은 조문에서 나온 상증세 평가용 `resolveValuationAnchor`는
  // 이미 공휴일·납회를 처리하고 있어 **두 세목이 갈려 있었다** — 그 헬퍼를 재사용해 합친다.
  const anchorIso = resolveValuationAnchor(transferDateIso);
  const [y, m, d] = anchorIso.split("-").map(Number);
  const anchor = new Date(Date.UTC(y, m - 1, d));

  // start = (anchor 소급 1개월)의 다음날.
  //
  // ⚠️ `setUTCMonth(-1)` 만으로는 **월말에서 기간이 잘린다** — 짧은 달로 넘어갈 때 JS가
  //    오버플로를 다음 달로 밀기 때문이다. 2023-03-31이면 (2023,2월,31일) → 2023-03-03이 되어
  //    윈도우가 [03-04 ~ 03-31] **28일**로 줄었다(정상 31일).
  //    민법 §160②은 「월로 정한 기간은 역에 의해 계산하고, 최후의 월에 해당일이 없으면
  //    그 월의 말일로 기간이 만료한다」고 한다 ⇒ 2023-03-31의 소급 1개월은 **2023-02-28**이다.
  //    그래서 오버플로가 감지되면 `setUTCDate(0)`으로 **직전 달의 말일**까지 되돌린다.
  const start = monthBeforeClamped(anchor);

  // end = anchor (포함)
  const slots: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= anchor.getTime()) {
    slots.push(formatIsoDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return slots;
}

/**
 * §165⑤ 상장일 이후 1개월 슬롯 (사례 48 취득 후 상장 환산) — **양쪽 경계일 포함**.
 *
 * - 시작: 상장일 (포함)
 * - 종료: **상장일 + 1개월이 되는 날 (포함)**
 *
 * ⚠️ **종전 판정 정정 (2026-09-01)** — 종료를 `+1개월 − 1일`로 잡고 있었다.
 *
 * 사례 48 PDF의 평가기간은 **2009-08-21 ~ 2009-09-21**이다(사용자 확인 2026-09-01).
 * 코드는 09-20으로 하루 짧게 잡고 있었고, 같은 날 고친 「이전 1개월·전후 2개월」의
 * 경계일 처리와도 방향이 어긋나 있었다.
 *
 * 🔑 종전 구현은 **자기 자신과도 모순**이었다: 오버플로 분기(2023-01-31 → 2023-02-28)는
 *    말일을 **포함**해 돌려주면서 정상 분기만 하루를 뺐다. 「1개월이 만료하는 날」이
 *    종료일이라는 같은 규칙을 두 분기가 다르게 구현한 것이다. 이제 둘 다 포함이다
 *    ⇒ 그래서 오버플로 케이스(PL-CLAMP-1~3)는 이 변경으로 **값이 바뀌지 않는다**.
 *
 * 예: 2009-08-21 → [2009-08-21 ~ 2009-09-21] 32일  (사례 48 PDF)
 *     2009-02-01 → [2009-02-01 ~ 2009-03-01] 29일
 *     2023-01-31 → [2023-01-31 ~ 2023-02-28] 29일  (말일 클램프 — 종전과 동일)
 *
 * 양도일 직전 1개월과 달리 anchor 시프트 없음 (상장일은 거래소 정상 거래일 가정).
 */
export function buildOneMonthAfterListingSlots(listingDateIso: string): string[] {
  if (!listingDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(listingDateIso)) return [];
  const [y, m, d] = listingDateIso.split("-").map(Number);

  // start = 상장일
  const start = new Date(Date.UTC(y, m - 1, d));

  // end = 상장일 + 1개월이 **되는 날** (포함).
  //
  // ⚠️ **JS는 자동 보정하지 않는다** — `Date.UTC(2023, 1, 31)`은 2월에 31일이 없으니
  //    **3월 3일로 밀린다**. 그대로 두면 **2월 말일을 넘어선 종가**가 §165⑤ 1개월 평균의
  //    분자·분모에 섞인다. 민법 §160③ 「최종의 월에 **해당일이 없는 때에는 그 월의 말일로**
  //    기간이 만료한다」 ⇒ 2023-01-31의 1개월 후는 2023-02-28이고 **그날이 종료일**이다.
  //    `addMonthsClamped`가 이 클램프를 담당한다(1개월·2개월 창과 같은 소스).
  const end = addMonthsClamped(new Date(Date.UTC(y, m - 1, d)), 1);

  const slots: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime()) {
    slots.push(formatIsoDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return slots;
}

/**
 * §63①1가목 평가기준일 전후 2개월 슬롯 (상속·증여 평가) — anchor 보정 없이 입력일 그대로.
 * 구간 규칙은 `buildSurroundingSlotsFromAnchor`와 같다(교재 방식, 2026-12-06 사용자 결정).
 *
 * 예: 2022-07-06 → [2022-05-07 ~ 2022-09-05]
 */
export function buildTwoMonthSurroundingSlots(valuationDateIso: string): string[] {
  return buildSurroundingSlotsFromAnchor(valuationDateIso);
}

/**
 * §52의2 ② partial 슬롯 — 증자·합병 신주(미상장) 평가구간 단축.
 *
 * `startIso` ~ 2개월 창 종료일(`buildSurroundingSlotsFromAnchor`와 같은 끝) 의 모든 캘린더 날짜 (ISO 정순).
 * `startIso > 종료일` 또는 형식 불일치 → []
 *
 * 사용처: `/api/kiwoom/valuation-2month` route, capitalIncreaseDate/mergerDate가
 *  D−2월 이내일 때 클라이언트가 startOverrideDate 로 전달.
 */
export function buildPartialSurroundingSlots(
  startIso: string,
  valuationDateIso: string,
): string[] {
  if (
    !startIso || !valuationDateIso ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startIso) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(valuationDateIso)
  ) {
    return [];
  }
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const start = new Date(Date.UTC(sy, sm - 1, sd));

  const [vy, vm, vd] = valuationDateIso.split("-").map(Number);
  const end = twoMonthWindowEnd(new Date(Date.UTC(vy, vm - 1, vd)));

  if (start.getTime() > end.getTime()) return [];

  const slots: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime()) {
    slots.push(formatIsoDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return slots;
}

export { KRX_HOLIDAY_FIXTURE_RANGE };

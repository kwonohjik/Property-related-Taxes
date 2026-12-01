/**
 * 상가·오피스텔 자산별 「최초고시일」(영 §164⑥) — 엔진·⑫ Zod·⑧ validate·④ 변환·화면이 같이 읽는 단일 소스 leaf.
 *
 * 근거 「소득세법 시행령」 제164조 제6항 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」 — 최초고시일은 자산마다 다르다.
 * 2005-01-01은 이 저장소 데이터셋(data/stdprice)의 최초 고시분일 뿐이며, 그 전에 국세청 고시가 없었다는 법령상 직접 근거는 확인하지 못했다(확인 필요).
 * 그래서 하한 2005-01-01은 「이 계산기가 가진 고시 자료의 최초 고시일」이라는 **설계 사유**이고 법 해석 주장이 아니다.
 *
 * 주택 선례(`phdFirstDisclosureDate` · `isPhdEligible` · `houseFirstDisclosureDateInRange`)와 같은 모양이다 — 문자열(YYYY-MM-DD) 비교, 새 `new Date(x)` 없음.
 * client-safe(엔진·Zod·화면 모두 import) — 의존 없음.
 */

/** 이 계산기가 가진 고시 자료의 최초 고시일 — 날짜 칸의 하한이자, 날짜가 없는 종전 입력·옛 API 호출의 의미(종전 2005-01-01 고정). */
export const COMMERCIAL_FIRST_DISCLOSURE_FLOOR = "2005-01-01";

/** 범위 오류 문구 — ⑧·⑫ 공용(같은 문자열). 양도일 상한은 설계 제한이다(영 §164⑥은 양도일 상한을 두지 않는다 — KoreanLaw MCP 확인 2026-12-01). */
export const COMMERCIAL_FIRST_DISCLOSURE_RANGE_MESSAGE =
  "이 자산의 기준시가 최초 고시일은 2005.1.1.(이 계산기가 가진 고시 자료의 최초 고시일)부터 양도일까지의 날짜여야 합니다 — "
  + "이 계산기는 양도일 뒤에 처음 고시된 자산을 계산하지 않습니다(양도 당시 알 수 없는 날짜이므로 두는 설계상 제한이며, 「소득세법 시행령」 제164조 제6항이 직접 정한 제한은 아닙니다)";

/** 취득일 이후 오류 문구 — 취득 당시 이미 고시된 자산은 §164⑥ 대상이 아니다. */
export const COMMERCIAL_FIRST_DISCLOSURE_AFTER_ACQUISITION_MESSAGE =
  "취득일이 최초 고시일과 같거나 그 뒤입니다 — 취득 당시 이 자산의 기준시가가 이미 고시되어 있으므로 「소득세법 시행령」 제164조 제6항 대상이 아닙니다. "
  + "호별 고시 시점 구분을 「호별 고시 후 취득」으로 바꾸세요";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 달력상 존재하는 YYYY-MM-DD인가 — 1993-02-30 같은 값 차단. UTC 달력 왕복 비교(문자열 파싱 `new Date(x)` 없음). */
export function isCommercialFirstDisclosureIsoDate(value: string | undefined): boolean {
  const m = value ? ISO.exec(value) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() + 1 === Number(m[2]) && d.getUTCDate() === Number(m[3]);
}

/**
 * 엔진 전용 레거시 해석 — 유효하고 하한 이상이면 그 날짜, 아니면 하한(2005-01-01).
 * 화면·⑧에는 쓰지 않는다(그쪽은 미입력을 「입력 필요」로 둔다 — 자동 채움 fallback 금지).
 * 엔진에서 날짜가 없는 입력은 옛 API 호출·이 필드 신설 전 저장분이며, 그 종전 의미가 2005-01-01이다.
 */
export function commercialFirstDisclosureBoundary(value: string | undefined): string {
  const d = value?.slice(0, 10);
  return d && isCommercialFirstDisclosureIsoDate(d) && d >= COMMERCIAL_FIRST_DISCLOSURE_FLOOR ? d : COMMERCIAL_FIRST_DISCLOSURE_FLOOR;
}

/** 범위 — 하한 ≤ 날짜 ≤ 양도일. 생략(빈 값)은 통과(생략 규칙은 호출부). ⑧·⑫가 같은 판정을 쓴다. */
export function commercialFirstDisclosureDateInRange(value: string | undefined, transferDate: string | undefined): boolean {
  const d = value?.slice(0, 10);
  if (!d) return true;
  if (!isCommercialFirstDisclosureIsoDate(d) || d < COMMERCIAL_FIRST_DISCLOSURE_FLOOR) return false;
  const t = transferDate?.slice(0, 10);
  return !t || d <= t;
}

/**
 * 「최초고시 이전 취득」인가 — 엄격 `취득일 < 최초고시일`. 당일 취득은 고시 후(§164③ 직전 고시분)다(`isPhdEligible`과 같다).
 * 어느 한쪽이 비면 판정 불능 → true(미입력은 별도 규칙이 막는다).
 */
export function isCommercialPreFirstDisclosure(acquisitionDate: string | undefined, firstDisclosureDate: string | undefined): boolean {
  const a = acquisitionDate?.slice(0, 10);
  const d = firstDisclosureDate?.slice(0, 10);
  if (!a || !d) return true;
  return a < d;
}

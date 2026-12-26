/**
 * 종합부동산세법 §8의 항 번호 — 2027 귀속부터 ②가 신설(부득이한 비거주의 거주 의제)되어 종전 ②~⑤가 하나씩 밀렸다
 * (법률 제22153호, 2027.1.1. 이후 납세의무 성립분부터).
 *
 * | 내용 | ~2026 | 2027~ |
 * |---|---|---|
 * | 합산배제 주택 | ② | ③ |
 * | 보유현황 신고 | ③ | ④ |
 * | 1세대 1주택자 의제 | ④ | ⑤ |
 * | 의제 신청 | ⑤ | ⑥ |
 *
 * 코드의 식별자·주석(section8para4 등)과 법령 상수는 종전 번호를 그대로 쓰고, **화면에 나가는 글자만** 여기서 바꾼다.
 */
import type { AggregationExclusionResult } from "./types/comprehensive.types";

const RENUMBERED_FROM_YEAR = 2027;
const NEXT = { "②": "③", "③": "④", "④": "⑤", "⑤": "⑥" } as const;

export type OldSection8Para = keyof typeof NEXT;

/** 종전 번호로 쓴 문장의 「§8②~⑤」를 귀속연도의 번호로 바꾼다. 새 번호로 쓴 문장에는 쓰지 않는다 */
export function renumberSection8(text: string, assessmentYear: number): string {
  if (!(assessmentYear >= RENUMBERED_FROM_YEAR)) return text;
  return text.replace(/§8([②③④⑤])/g, (_, p: OldSection8Para) => `§8${NEXT[p]}`);
}

/** 종전 항 번호 → 귀속연도의 「§8n」 */
export function section8Ref(assessmentYear: number, oldPara: OldSection8Para): string {
  return renumberSection8(`§8${oldPara}`, assessmentYear);
}

/**
 * 조문 배지의 label — 팝업은 «조회하는 날»의 시행본을 열고 label의 항 마커를 강조한다.
 * 귀속연도의 번호 체계와 그날 시행본의 번호 체계가 다르면 그 항은 다른 규정이므로 항을 떼고 «§8»만 낸다.
 */
export function section8BadgeLabel(ref: string, assessmentYear: number, today: Date): string {
  const sameNumbering =
    assessmentYear >= RENUMBERED_FROM_YEAR === today.getUTCFullYear() >= RENUMBERED_FROM_YEAR;
  return sameNumbering ? ref : "§8";
}

/** 합산배제 판정의 사유·경고 문장 — 판정 함수는 연도와 무관한 상수를 쓰므로 결과에 실을 때 바꾼다 */
export function renumberExclusionTexts(
  result: AggregationExclusionResult,
  assessmentYear: number,
): AggregationExclusionResult {
  if (!(assessmentYear >= RENUMBERED_FROM_YEAR)) return result;
  const f = (s: string) => renumberSection8(s, assessmentYear);
  return {
    ...result,
    propertyResults: result.propertyResults.map((r) => ({
      ...r,
      reason: f(r.reason),
      ...(r.failReasons && { failReasons: r.failReasons.map(f) }),
      ...(r.warnings && { warnings: r.warnings.map(f) }),
    })),
  };
}

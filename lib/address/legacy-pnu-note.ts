/**
 * 옛 PNU로 조회된 공시가격의 화면 안내 — 문구 단일 소스.
 *
 * `standard-price` 라우트가 현행 PNU로 못 찾아 개편 전 PNU로 찾으면 응답에 `legacyLdCodeNm`을 싣는다
 * (계획서 docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §5.2).
 * 대응표 JSON을 화면 번들에 넣지 않으려고 `legacy-pnu.ts`와 분리했다.
 */

/** 응답에서 옛 법정동명을 꺼낸다 — 없거나 문자열이 아니면 undefined */
export function legacyLdCodeNmOf(data: unknown): string | undefined {
  const v = (data as { legacyLdCodeNm?: unknown } | null)?.legacyLdCodeNm;
  return typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ") : undefined;
}

export function legacyLookupNote(legacyLdCodeNm: string): string {
  return `개편 전 행정구역(${legacyLdCodeNm})의 자료로 조회했습니다.`;
}

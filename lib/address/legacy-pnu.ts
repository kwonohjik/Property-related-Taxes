/**
 * 행정구역 개편 지역의 **옛 PNU 후보** — 공시가격 조회가 현행 PNU로 못 찾았을 때 쓴다.
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §5.1
 *
 * 주소검색은 현행 PNU를 주는데, 공시가격 제공처(Vworld NED)는 2024년 이후 개편 지역
 * (인천 제물포·영종·검단·서해구 · 전남광주통합특별시 · 전북특별자치도 · 부천·화성 일반구)의
 * 과거 연도를 **옛 PNU로만** 갖고 있다(2026-12-18 실측).
 *
 * 🔴 시·군·구 5자리만 바꾸면 **다른 필지**가 나오는 지역이 있다 — 검단구 마전동(`28290 10300`)을
 * 서구(`28260`)로만 바꾸면 「서구 검암동」이 조회된다. 그래서 동 코드가 재부여된 곳은 법정동 단위
 * 대응표를 쓰고, 조회 결과의 `ldCodeNm`이 기대한 옛 이름과 맞을 때만 받아들인다(`legacyHitMatches`).
 *
 * 대응표는 `scripts/build-bjdong-legacy-map.ts`가 행안부 「법정동코드 전체자료」로 만든다.
 * 판정용 시·군·구 별칭(`lib/geo/sigungu-code-alias.ts`)과 **일부러 분리**했다 — 그 표는
 * 조정대상지역 매칭에 쓰여, 여기 대응을 넣으면 판정 결과가 바뀐다.
 */
import legacyMap from "@/lib/geo/bjdong-legacy-map.json";

export interface LegacyPnuCandidate {
  /** 옛 PNU 19자리 */
  pnu: string;
  /**
   * 조회 결과 `ldCodeNm` 검증 기준.
   * - `exact`: 옛 법정동 전체 이름과 같아야 한다(동 코드 재부여 지역)
   * - `prefix`: 옛 시·군·구 이름으로 시작해야 한다(시·도 코드만 바뀐 지역 — 동 코드는 생성 시 전수 대조)
   */
  expectedLdCodeNm: string;
  match: "exact" | "prefix";
}

const BJDONG = new Map(legacyMap.bjdong.map((e) => [e.current, e]));
const SIGUNGU = new Map(legacyMap.sigungu.map((e) => [e.current, e]));
const EXCLUDE = new Set<string>(legacyMap.exclude);

/** 현행 PNU → 옛 PNU 후보. 개편과 무관한 지역·형식이 틀린 PNU는 빈 배열. */
export function legacyPnuCandidates(pnu: string): LegacyPnuCandidate[] {
  if (!/^\d{19}$/.test(pnu)) return [];
  const bjd = pnu.slice(0, 10);
  const lot = pnu.slice(10); // 대지구분 1 + 본번 4 + 부번 4

  const exact = BJDONG.get(bjd);
  if (exact) return [{ pnu: exact.legacy + lot, expectedLdCodeNm: exact.legacyName, match: "exact" }];
  if (EXCLUDE.has(bjd)) return [];

  const sgg = SIGUNGU.get(pnu.slice(0, 5));
  if (sgg) return [{ pnu: sgg.legacy + pnu.slice(5), expectedLdCodeNm: sgg.legacyName, match: "prefix" }];
  return [];
}

/** NED `ldCodeNm`은 「세종특별자치시  조치원읍 원리」처럼 공백이 겹쳐 올 때가 있다. */
const normalize = (s: string) => s.trim().replace(/\s+/g, " ");

/** 옛 PNU 조회 결과가 기대한 법정동인가 — 아니면 그 결과를 버린다(다른 필지 방지). */
export function legacyHitMatches(c: LegacyPnuCandidate, ldCodeNm: string | undefined): boolean {
  if (!ldCodeNm) return false;
  const got = normalize(ldCodeNm);
  const want = normalize(c.expectedLdCodeNm);
  return c.match === "exact" ? got === want : got.startsWith(`${want} `);
}

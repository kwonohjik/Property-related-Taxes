/**
 * 조정대상지역 **판정 헬퍼** — 순수 함수 (Layer 2 data).
 *
 * 데이터·타입은 `regulated-areas-data.ts`에 있다(2026-08-01 분리 — 800줄 정책).
 * 외부 import 경로는 **이 파일 하나**로 유지한다 — 아래에서 타입·데이터를 전부 re-export하므로
 * 기존 `import { REGULATED_REGIONS, isRegulatedByBjdCode } from ".../regulated-areas"`가 그대로 동작한다.
 *
 * 단일 진실(single source) 정책: 엔진(multi-house-surcharge)·클라이언트 판별이 이 모듈의
 * 데이터·헬퍼를 **공유**한다. 별도 매칭/판정 함수 재정의 금지(dual-truth 회피).
 */

import { addDays, format, parseISO, subDays } from "../utc-date";

import { expandSigunguAliases } from "@/lib/geo/sigungu-code-alias";

import type {
  RegulatedAreaDesignation,
  RegulatedAreaHistory,
} from "../types/multi-house-surcharge.types";

import { REGULATED_REGIONS } from "./regulated-areas-data";
import type { RegulatedRegion, RegulatedAreaJudgment } from "./regulated-areas-data";

// 분리 전 경로 호환 — 타입·데이터를 그대로 다시 내보낸다.
export { REGULATED_REGIONS } from "./regulated-areas-data";
export type {
  ExcludedSubArea,
  IncludedSubArea,
  RegulatedRegion,
  RegulatedAreaJudgment,
} from "./regulated-areas-data";

// ============================================================
// 판정 헬퍼 (순수 — 데이터 주입형)
// ============================================================

/** 특정 날짜에 활성(지정 유지 중)인 designation 반환. 없으면 null. */
function findActiveDesignation(
  designations: RegulatedAreaDesignation[],
  date: string,
): RegulatedAreaDesignation | null {
  for (const d of designations) {
    // 폐구간 포함 비교 — releasedDate = 마지막 규제일(효력발생일 −1). `<=` 유지(데이터 헤더 규약 참조).
    const active = d.designatedDate <= date && (d.releasedDate === null || date <= d.releasedDate);
    if (active) return d;
  }
  return null;
}

/** 날짜에 활성인 하위규칙(포함/제외)만 필터. */
function activeSubRules<T extends { appliesFrom?: string; appliesTo?: string }>(
  rules: T[] | undefined,
  date: string,
): T[] {
  return (rules ?? []).filter(
    (r) => (!r.appliesFrom || r.appliesFrom <= date) && (!r.appliesTo || date <= r.appliesTo),
  );
}

/**
 * 하위 규칙(`codePrefix`) 접두 비교 — 시·군·구 5자리를 **별칭(구·신)으로 바꾼 코드 전부**와 비교한다.
 *
 * 시·군·구 엔트리는 별칭으로 찾으면서(`expandSigunguAliases`) 하위 규칙 접두는 원 입력과만 비교하면,
 * 데이터가 구 코드(46130250 …)로 적힌 지역에 현행 통합 코드(1213025000)가 들어올 때 지역은 찾고
 * 읍면 제외·지구 포함은 놓친다(G7-3 — 제외 읍면이 「지정」으로 판정). 포함·제외·지구 질문 세 곳이 이 한 함수를 쓴다.
 */
function matchesSubRulePrefix(bjdCode: string, codePrefix: string): boolean {
  const tail = bjdCode.slice(5);
  return expandSigunguAliases(bjdCode).some((c) => `${c}${tail}`.startsWith(codePrefix));
}

/**
 * SR1225-108 — 조정대상지역으로 **지정된 적이 없는** 시·도. 「데이터 미수록 — 직접 확인 필요」가 아니라 미지정(high)으로 답한다.
 * 근거: 국토교통부공고 제2017-1305호 ~ 제2026-882호(2026.7.1.)의 대상지역·현황표에 강원·제주가 없다(제2021-1309호 현황표는 당시 전국 지정 현황 전체).
 * 새 공고가 이 시·도를 지정하면 데이터에 엔트리가 생기므로 엔트리 매칭이 먼저 답한다. `42`는 강원의 옛 코드다.
 */
const NEVER_DESIGNATED_SIDO_CODES: ReadonlySet<string> = new Set(["42", "50", "51"]);
const NEVER_DESIGNATED_SIDO_NAMES: ReadonlySet<string> = new Set(["강원특별자치도", "제주특별자치도"]);

/** 전남광주통합특별시(2026.7.1. 설치)의 시·도 코드와 옛 시·도 코드(광주 29 · 전남 46) — 별칭 없는 시·군(목포·나주·무안)도 수록된 시·도로 본다. */
const INTEGRATED_SIDO_CODE = "12";
const INTEGRATED_SIDO_LEGACY_CODES = ["29", "46"];

/**
 * 법정동코드 + 날짜 → 조정대상지역 판정 (순수, 데이터 주입).
 *
 * @param regions 조정대상지역 이력 데이터 (REGULATED_REGIONS 또는 테스트 fixture)
 * @param bjdCode 법정동코드. 10자리(시군구5+동5)면 읍면/지구 예외까지 정밀, 5자리면 시군구 단위만.
 * @param date    YYYY-MM-DD (양도일 또는 취득일)
 * @param inDistrict 그 주택이 **지정 지구 안**인가(사용자 선언) — 코드가 「동 안 일부 지구만 지정」된 동(`district`)에
 *   걸렸을 때만 쓴다. 날짜와 무관한 위치 사실이라 취득·양도·신규 취득 판정이 같은 값을 쓴다. 미선언이면 지정(모름=불리)
 *   + `districtOnly`.
 */
export function isRegulatedByBjdCodeIn(
  regions: RegulatedRegion[],
  bjdCode: string,
  date: string,
  inDistrict?: boolean,
): RegulatedAreaJudgment {
  if (!bjdCode || !date) {
    return { isRegulated: false, confidence: "low", basis: "법정동코드 또는 날짜 누락" };
  }

  // 이 데이터는 지정 당시 기준이라 **구 코드**로 남아 있는 지역이 있다(광주 29·전남 46).
  //   주소검색 PNU는 현행(전남광주통합 12)을 주므로 구·신 코드를 모두 후보로 둔다 —
  //   행정구역 개편으로 코드만 바뀌었을 뿐 지정 이력이 붙은 지역 실체는 같다
  //   (계획서 sigungu-code-system-drift D-1 — 실측 −337,386,500 과소과세).
  const sigunguCandidates = expandSigunguAliases(bjdCode);
  const sigunguCode = bjdCode.slice(0, 5);
  const sidoCode = bjdCode.slice(0, 2);
  // 시군구(5자리) 매칭 우선 → 없으면 시도 전역(2자리) 폴백.
  // 시도 전역 지정은 서울(코드 "11")만 해당. 전역 해제기간에도 개별 지정으로 남는 구
  // (강남3구·용산)는 시군구 엔트리가 우선 매칭되어 정확히 처리된다.
  const region =
    regions.find((r) => sigunguCandidates.includes(r.code)) ??
    regions.find((r) => r.code === sidoCode);
  if (!region) {
    // 데이터 수록 시도 내 미매칭 = 진짜 미지정(high). 미수록 시도(데이터 범위 밖)는
    // "미지정"으로 단정하지 않고 low(직접 확인) — 주소 경로(isRegulatedByAddressIn)와 대칭.
    // 별칭 후보의 시도(구 코드 29·46 포함)까지 훑는다 — 그러지 않으면 통합 코드(12)가
    //   「데이터 미수록 시도」로 떨어져 confidence가 low가 된다(판정은 같아도 안내가 틀린다).
    const sidoCandidates = new Set(sigunguCandidates.map((c) => c.slice(0, 2)));
    if (sidoCode === INTEGRATED_SIDO_CODE) INTEGRATED_SIDO_LEGACY_CODES.forEach((c) => sidoCandidates.add(c));
    const sidoCovered = NEVER_DESIGNATED_SIDO_CODES.has(sidoCode) || regions.some((r) => sidoCandidates.has(r.code.slice(0, 2)));
    return sidoCovered
      ? { isRegulated: false, confidence: "high", basis: `${date} 기준 미지정 지역(${sigunguCode})` }
      : { isRegulated: false, confidence: "low", basis: `데이터 미수록 시도(${sidoCode}) — 직접 확인 필요` };
  }

  const active = findActiveDesignation(region.designations, date);
  if (!active) {
    return {
      isRegulated: false,
      confidence: "high",
      basis: `${region.name} — ${date} 기준 미지정(지정 이력 없음 또는 해제됨)`,
    };
  }

  // 10자리 코드: 포함 지구(includedSubCodes) / 읍면 예외(excludedSubCodes) 정밀 판정
  if (bjdCode.length >= 10) {
    // (1) 포함 목록: 해당 날짜에 활성인 "지구만 지정" 규칙이 있으면 그 안에서만 지정
    const included = activeSubRules(region.includedSubCodes, date);
    if (included.length > 0) {
      const hit = included.find((inc) => matchesSubRulePrefix(bjdCode, inc.codePrefix));
      if (hit?.district && inDistrict !== undefined) {
        return inDistrict
          ? {
              isRegulated: true,
              confidence: "high",
              basis: `${active.designatedDate} 고시 — ${region.name} ${hit.name}: ${hit.district} 안(사용자 선언) 지정`,
            }
          : {
              isRegulated: false,
              confidence: "high",
              basis: `${active.designatedDate} 고시 — ${region.name} ${hit.name}: ${hit.district} 밖(사용자 선언) — 지정 지구 외 지역`,
            };
      }
      return hit
        ? hit.district
          ? {
              // 동 안 일부 지구만 지정 — 코드로는 지구 안·밖을 못 가른다(모름=불리 기본값 + 호출부가 선언 반영).
              isRegulated: true,
              confidence: "medium",
              basis: `${active.designatedDate} 고시 — ${region.name} ${hit.name}: ${hit.district}만 지정(지구 안인지 확인 필요)`,
              districtOnly: {
                district: hit.district,
                area: `${region.name} ${hit.name}`,
                ...(hit.scopeUnverified ? { scopeUnverified: true } : {}),
              },
            }
          : {
              isRegulated: true,
              confidence: "high",
              basis: `${active.designatedDate} 고시 — ${region.name} ${hit.name} 지정`,
            }
        : {
            isRegulated: false,
            confidence: "high",
            basis: `${active.designatedDate} 고시 — ${region.name} 지정 지구 외 지역`,
          };
    }
    // (2) 제외 목록: 읍·면 제외
    const excluded = activeSubRules(region.excludedSubCodes, date).find((ex) =>
      matchesSubRulePrefix(bjdCode, ex.codePrefix),
    );
    if (excluded) {
      return {
        isRegulated: false,
        confidence: "high",
        basis: `${active.designatedDate} 고시 — ${region.name} 중 ${excluded.name} 제외`,
      };
    }
    // coarseNote(예: 세종 예정지역 한함) — 전역 코드화이나 일부만 지정 → medium 강등
    return {
      isRegulated: true,
      confidence: region.coarseNote ? "medium" : "high",
      basis:
        `${active.designatedDate} 고시 — ${region.name} 지정` +
        (region.coarseNote ? ` (${region.coarseNote})` : ""),
    };
  }

  // 5자리만: 동·지구 단위 하위규칙이 있거나 coarseNote가 있으면 정밀 판정 불가 → confidence medium
  const hasSubRules =
    (region.excludedSubCodes?.length ?? 0) > 0 || (region.includedSubCodes?.length ?? 0) > 0;
  return {
    isRegulated: true,
    confidence: hasSubRules || region.coarseNote ? "medium" : "high",
    basis:
      `${active.designatedDate} 고시 — ${region.name} 지정` +
      (region.coarseNote
        ? ` (${region.coarseNote})`
        : hasSubRules
          ? " (동·지구 단위 지정/제외 — 10자리 코드 확인 필요)"
          : ""),
  };
}

/** REGULATED_REGIONS(모듈 데이터) 기준 판정 편의 래퍼. */
export function isRegulatedByBjdCode(bjdCode: string, date: string, inDistrict?: boolean): RegulatedAreaJudgment {
  return isRegulatedByBjdCodeIn(REGULATED_REGIONS, bjdCode, date, inDistrict);
}

/**
 * 법정동코드 + 날짜 → 그 날짜가 속한 **연속 지정 구간의 시작 효력일**(YYYY-MM-DD). 그 날 미지정이면 null.
 *
 * 용도: 영 §167의10①11호 등 「조정대상지역의 공고가 있은 날 이전에 … 매매계약」의 **그 공고** 식별
 * (계획서 `docs/00-pm/regulated-area-region-code-match.plan.md` §5.1 M-C — Q-1: 재지정·동 단위 편입 지역은
 * 양도일에 효력이 있는 지정 구간을 연 공고). 공고일 변환은 legal-codes `PRE_DESIGNATION_CONTRACT_EXCLUSION`.
 *
 * 🔑 지역 해석은 **`isRegulatedByBjdCodeIn`을 그대로 부른다**(별칭 → 5자리 → 서울 "11" 폴백 → 10자리 하위 규칙) —
 *    두 번째 매처를 두지 않는다. 종전 `getFirstDesignatedDate`는 `r.code === regionCode` 정확 일치라 10자리
 *    법정동코드가 명부(5자리·"11")와 한 번도 맞지 않았고 최초 지정일 하나만 봤다(결함 D-1·D-4).
 *
 * 미지정 → 지정으로 바뀔 수 있는 날은 명부의 경계일뿐이다 — 지정일 · 하위 규칙 시작일 · 하위 규칙 종료일 다음 날
 * (해제일 다음 날은 지정 → 미지정 쪽이라 구간 시작이 될 수 없고, 그 뒤 재지정은 위 경계로 다시 잡힌다).
 * 양도일 이하의 경계일을 늦은 순으로 훑어 **전날이 미지정인 첫 경계일**이 구간 시작이다 — 두 경계 사이에
 * 끊김이 있으려면 그 사이에 다시 지정되는 경계가 있어야 하므로 건너뛴 구간은 전부 지정 상태다.
 * 2018-12-31(팔달 등 광교택지 한정 규칙의 종료 다음 날)처럼 `designatedDate`에 없는 편입일도 이렇게 나온다.
 */
export function governingDesignationStartIn(
  regions: RegulatedRegion[],
  bjdCode: string,
  date: string,
  inDistrict?: boolean,
): string | null {
  if (!isRegulatedByBjdCodeIn(regions, bjdCode, date, inDistrict).isRegulated) return null;
  const nextDay = (d: string) => format(addDays(parseISO(d), 1), "yyyy-MM-dd");
  const boundaries = new Set<string>();
  for (const r of regions) {
    for (const d of r.designations) boundaries.add(d.designatedDate);
    for (const s of [...(r.excludedSubCodes ?? []), ...(r.includedSubCodes ?? [])]) {
      if (s.appliesFrom) boundaries.add(s.appliesFrom);
      if (s.appliesTo) boundaries.add(nextDay(s.appliesTo));
    }
  }
  const candidates = [...boundaries].filter((b) => b <= date).sort().reverse();
  for (const b of candidates) {
    const dayBefore = format(subDays(parseISO(b), 1), "yyyy-MM-dd");
    if (!isRegulatedByBjdCodeIn(regions, bjdCode, dayBefore, inDistrict).isRegulated) return b;
  }
  return null;
}

/** REGULATED_REGIONS(모듈 데이터) 기준 편의 래퍼. */
export function governingDesignationStart(bjdCode: string, date: string, inDistrict?: boolean): string | null {
  return governingDesignationStartIn(REGULATED_REGIONS, bjdCode, date, inDistrict);
}

/**
 * 시·도 이름 → 데이터가 쓰는 이름 — 약칭(「서울」「서울시」「경기」「충북」…)·명칭 변경(「전북특별자치도」 2024.1.18. ↔ 데이터 「전라북도」)을
 * 맞춘다. 주소 문자열을 사람이 직접 쓰면(주소검색의 「입력한 주소를 그대로 사용」) 첫 어절이 정식 명칭이 아닌 경우가 많은데, 정확 일치만
 * 보던 종전에는 수록 시도도 「데이터 미수록 → 아님」으로 떨어져 비과세·중과 누락이 났다(계획서 regulated-area-abbrev-address).
 * 「광주시」는 경기도 광주시와 겹쳐 넣지 않는다(「광주」만 광주광역시).
 */
const SIDO_CANONICAL: Record<string, string> = {
  서울특별시: "서울특별시", 서울: "서울특별시", 서울시: "서울특별시",
  부산광역시: "부산광역시", 부산: "부산광역시", 부산시: "부산광역시",
  대구광역시: "대구광역시", 대구: "대구광역시", 대구시: "대구광역시",
  인천광역시: "인천광역시", 인천: "인천광역시", 인천시: "인천광역시",
  광주광역시: "광주광역시", 광주: "광주광역시",
  대전광역시: "대전광역시", 대전: "대전광역시", 대전시: "대전광역시",
  울산광역시: "울산광역시", 울산: "울산광역시", 울산시: "울산광역시",
  세종특별자치시: "세종특별자치시", 세종: "세종특별자치시", 세종시: "세종특별자치시",
  경기도: "경기도", 경기: "경기도",
  강원특별자치도: "강원특별자치도", 강원도: "강원특별자치도", 강원: "강원특별자치도",
  충청북도: "충청북도", 충북: "충청북도",
  충청남도: "충청남도", 충남: "충청남도",
  전라북도: "전라북도", 전북특별자치도: "전라북도", 전북: "전라북도",
  전라남도: "전라남도", 전남: "전라남도",
  경상북도: "경상북도", 경북: "경상북도",
  경상남도: "경상남도", 경남: "경상남도",
  제주특별자치도: "제주특별자치도", 제주도: "제주특별자치도", 제주: "제주특별자치도",
};

/**
 * SR1225-107 — 「전남광주통합특별시」는 `SIDO_CANONICAL`에 넣지 않는다. 데이터 이름이 둘(광주광역시·전라남도)이라 시·군·구를 봐야 정해지고,
 * `parseAddressRegion`이 돌려주는 시·도 이름은 소재지 시·군·구 칸(`lib/utils/derive-sigungu.ts`)도 쓰므로 바꾸지 않는다.
 */
const INTEGRATED_SIDO_NAME = "전남광주통합특별시";
const INTEGRATED_GWANGJU_GU: ReadonlySet<string> = new Set(["동구", "서구", "남구", "북구", "광산구"]);

/**
 * 통합특별시 주소를 지정 당시의 시·도·시군구로 — 자치구는 광주광역시, 시·군은 전라남도. 그 밖(동·도로명이나 「광주시 ○○」)은 구를 알 수 없어
 * 시·군·구를 비운 광주광역시로 본다: 광주의 지정 기간(2020-12-18~2022-09-25)이 여수·순천·광양의 기간(2020-12-18~2022-07-04)을 덮는다.
 */
function designationRegionNames(sido: string, sigungu: string): { sido: string; sigungu: string } {
  if (sido !== INTEGRATED_SIDO_NAME) return { sido, sigungu };
  if (INTEGRATED_GWANGJU_GU.has(sigungu)) return { sido: "광주광역시", sigungu };
  return /^(?!광주).+[시군]$/.test(sigungu) ? { sido: "전라남도", sigungu } : { sido: "광주광역시", sigungu: "" };
}

/** 시·도 어절을 데이터 이름으로 — 모르는 어절이면 `null`. */
export function canonicalSidoName(token: string): string | null {
  return SIDO_CANONICAL[token] ?? null;
}

/** 어절 앞부분이 시·도 정식 명칭이면 그 명칭(붙여 쓴 「서울특별시강남구」용 — 정식 명칭만, 약칭은 오탐이 커서 보지 않는다). */
export function leadingSidoFullName(token: string): string | null {
  const full = [...new Set(Object.values(SIDO_CANONICAL))].concat(["강원도", "전북특별자치도", "제주도", INTEGRATED_SIDO_NAME]);
  return full.filter((n) => token.startsWith(n) && token.length > n.length).sort((x, y) => y.length - x.length)[0] ?? null;
}

/**
 * 데이터에 수록된 시도명 집합 — 등장하는 region.name의 첫 어절(시도명).
 * 정적 리스트 대신 REGULATED_REGIONS에서 동적 도출 → 지방 데이터 추가 시 자동 반영(드리프트 0).
 * 수록 시도 내 미매칭은 "진짜 미지정"(high), 미수록 시도는 판정 불가(low, 직접 확인 유도).
 */
function coveredSidoNamesOf(regions: RegulatedRegion[]): Set<string> {
  return new Set(regions.map((r) => r.name.split(/\s+/)[0]));
}

/**
 * 시도·시군구명 + 날짜 → 조정대상지역 판정 (주소 기반, 순수·데이터 주입).
 *
 * 법정동코드(regionCode)가 없을 때의 보조 경로. 시군구명으로 매칭하므로
 * 읍·면·동/택지지구 예외는 판정 불가 → 하위규칙이 있는 시군구는 confidence "medium"
 * (정확한 동 단위 판정은 isRegulatedByBjdCodeIn 사용).
 *
 * @param regions 조정대상지역 이력 데이터 (REGULATED_REGIONS 또는 fixture)
 * @param typedSido 시도 전체명 (예: "서울특별시", "경기도")
 * @param typedSigungu 시군구명 (예: "강남구", "성남시 수정구"). 생략 시 시도 전역 엔트리만 조회.
 * @param date    YYYY-MM-DD (양도일 또는 취득일)
 */
/** 행정구역 명칭 변경 — 주소에 옛 이름을 쓰면 데이터 이름으로 읽는다(인천 남구 → 미추홀구 2018.7.1.). */
const SIGUNGU_RENAMED: Record<string, string> = {
  "인천광역시 남구": "인천광역시 미추홀구",
};

export function isRegulatedByAddressIn(
  regions: RegulatedRegion[],
  typedSido: string,
  typedSigungu: string,
  date: string,
): RegulatedAreaJudgment {
  if (!typedSido || !date) {
    return { isRegulated: false, confidence: "low", basis: "시도 또는 날짜 누락" };
  }
  const { sido, sigungu } = designationRegionNames(typedSido, typedSigungu);

  const typedName = sigungu ? `${sido} ${sigungu}` : sido;
  const fullName = SIGUNGU_RENAMED[typedName] ?? typedName;
  // 1. 시군구 정확 매칭 (일반구 포함: "경기도 성남시 수정구")
  //    2. 시도 전역 폴백 (서울 전역 "11" — name이 시도명과 동일)
  //    3. 단층 시(세종 36110 — 시·군·구 어절이 없다): 둘째 어절이 읍·면·동이라 1번이 못 맞춘다. name이 시도명과 같은
  //       엔트리로 받는다 — 못 받으면 수록 시도라 「미지정(high)」으로 떨어져 확인 안내도 없이 비과세로 계산된다(G7-7).
  const singleTier = regions.find((r) => r.code.length !== 2 && r.name === sido);
  const region =
    regions.find((r) => r.name === fullName) ??
    regions.find((r) => r.code.length === 2 && r.name === sido) ??
    singleTier;

  // 2026-11 리뷰 D-57 — 일반구가 있는 시를 구 없이 쓴 주소(「경기도 성남시 정자동」): 시 엔트리가 없거나(성남) 시 엔트리가 그날 해제됐는데
  //   구 엔트리가 따로 지정된 경우(화성 동탄구)에 「미지정(high)」으로 단정하지 않는다. 그날 지정된 구가 하나라도 있으면 지정 + 「구를 확인하세요」(medium).
  const subGu = sigungu ? regions.filter((r) => r.code.length !== 2 && r.name.startsWith(`${fullName} `)) : [];
  if (subGu.length > 0 && !(region && findActiveDesignation(region.designations, date))) {
    const activeGu = subGu.filter((r) => findActiveDesignation(r.designations, date) !== null);
    if (activeGu.length > 0) {
      const names = activeGu.map((r) => r.name.slice(fullName.length + 1)).join("·");
      const scope = activeGu.length === subGu.length ? "모든 구" : `일부 구(${names})`;
      return {
        isRegulated: true,
        confidence: "medium",
        basis: `${fullName} — ${date} 기준 ${scope} 지정 · 주소에서 구를 알아볼 수 없어 조정대상지역으로 보고 계산합니다(구를 확인하세요)`,
      };
    }
    if (!region) return { isRegulated: false, confidence: "high", basis: `${fullName}(모든 구) — ${date} 기준 미지정` };
  }

  if (!region) {
    const covered = coveredSidoNamesOf(regions).has(sido);
    // 2026-11 리뷰 D-58 — 시·군·구가 없는 주소: 그 시·도 안에 그날 지정된 곳이 있으면 「미지정」으로 단정하지 않는다.
    //   둘째 어절이 「시·군·구」로 끝나지 않으면(「광주광역시 치평동」·도로명) 지역 항목과 맞지 않는 한 시·군·구를 적지 않은 것이다.
    if (covered && !/[시군구]$/.test(sigungu)) {
      const anyInSido = regions.some((r) => r.name.split(/\s+/)[0] === sido && findActiveDesignation(r.designations, date) !== null);
      return anyInSido
        ? {
            isRegulated: true,
            confidence: "low",
            basis: `소재지 주소에 시·군·구가 없어 ${typedSido} 안의 조정대상지역 여부를 알 수 없습니다 — ${date} 기준 지정된 곳이 있어 조정대상지역으로 보고 계산합니다(주소검색으로 소재지를 고르거나 직접 확인 필요)`,
          }
        : { isRegulated: false, confidence: "high", basis: `${typedSido} — ${date} 기준 지정된 조정대상지역 없음` };
    }
    if (covered) return { isRegulated: false, confidence: "high", basis: `${fullName} — ${date} 기준 미지정` };
    if (NEVER_DESIGNATED_SIDO_NAMES.has(sido)) {
      return { isRegulated: false, confidence: "high", basis: `${fullName} — 조정대상지역으로 지정된 적 없는 시·도` };
    }
    // 아는 시·도인데 데이터에 없다 — 종전대로 「미지정」으로 단정하지 않고 low(직접 확인)다(미수록 시도 안전장치 P-B).
    if (canonicalSidoName(sido) !== null) {
      return { isRegulated: false, confidence: "low", basis: `${sido}는 데이터 미수록 — 직접 확인 필요` };
    }
    // 시·도를 알아볼 수 없다 — 「아님」으로 단정하지 않는다(모름 = 혜택 불성립 + 확인 필요). 그날 지정된 곳이 하나도 없으면 아님이 확실하다.
    const anyActive = regions.some((r) => findActiveDesignation(r.designations, date) !== null);
    return anyActive
      ? {
          isRegulated: true,
          confidence: "low",
          basis: `소재지 주소(「${sido}」)에서 시·도를 알아볼 수 없어 조정대상지역으로 보고 계산합니다 — 주소검색으로 소재지를 고르거나 직접 확인 필요`,
        }
      : { isRegulated: false, confidence: "high", basis: `${date} 기준 지정된 조정대상지역 없음` };
  }

  const active = findActiveDesignation(region.designations, date);
  if (!active) {
    return {
      isRegulated: false,
      confidence: "high",
      basis: `${region.name} — ${date} 기준 미지정(지정 이력 없음 또는 해제됨)`,
    };
  }

  // 단층 시 폴백: 둘째 어절을 하위 규칙의 동 이름과 대조한다(지정 동이면 지정, 읍·면이면 지정 지구 외).
  //   어느 쪽도 확정하지 못하면(도로명 등) 아래 공통 경로의 「지정 + 확인 필요(medium)」(모름=불리 + 안내)로 둔다.
  if (region === singleTier && sigungu) {
    const hit = activeSubRules(region.includedSubCodes, date).find((s) => s.name === sigungu);
    if (hit) {
      return {
        isRegulated: true,
        confidence: "medium",
        basis: `${active.designatedDate} 고시 — ${region.name} ${hit.name} 지정 (주소 문자열 매칭 — 정확한 소재지 확인 필요)`,
      };
    }
    if (activeSubRules(region.includedSubCodes, date).length > 0 && /[읍면]$/.test(sigungu)) {
      return {
        isRegulated: false,
        confidence: "medium",
        basis: `${active.designatedDate} 고시 — ${region.name} ${sigungu}은(는) 지정 지구 외 지역 (주소 문자열 매칭 — 정확한 소재지 확인 필요)`,
      };
    }
  }

  // 시군구명만으로는 동·지구 단위 예외(읍면 제외/택지지구 한정)를 판정할 수 없다.
  const hasSubRules =
    (region.excludedSubCodes?.length ?? 0) > 0 || (region.includedSubCodes?.length ?? 0) > 0;
  return {
    isRegulated: true,
    confidence: hasSubRules ? "medium" : "high",
    basis:
      `${active.designatedDate} 고시 — ${region.name} 지정` +
      (hasSubRules ? " (동·지구 단위 지정/제외 — 정확한 소재지 확인 필요)" : ""),
  };
}

/** REGULATED_REGIONS(모듈 데이터) 기준 주소 판정 편의 래퍼. */
export function isRegulatedByAddress(
  sido: string,
  sigungu: string,
  date: string,
): RegulatedAreaJudgment {
  return isRegulatedByAddressIn(REGULATED_REGIONS, sido, sigungu, date);
}

// ============================================================
// 엔진 주입용 변환 (RegulatedAreaHistory)
// ============================================================

/**
 * 정적 데이터 → 엔진(multi-house-surcharge) 주입용 RegulatedAreaHistory 변환.
 * 하위규칙(included/excluded)은 엔진 스키마에 없으므로 code/name/designations만 추출.
 * (동·지구 단위 정밀 판정은 isRegulatedByBjdCode 단일 헬퍼에서 처리 — 엔진 연결 시 P3.)
 */
export function toRegulatedAreaHistoryFrom(regions: RegulatedRegion[]): RegulatedAreaHistory {
  return {
    type: "regulated_area_history",
    regions: regions.map((r) => ({
      code: r.code,
      name: r.name,
      designations: r.designations,
    })),
  };
}

/** REGULATED_REGIONS(모듈 데이터) 변환 편의 래퍼. */
export function toRegulatedAreaHistory(): RegulatedAreaHistory {
  return toRegulatedAreaHistoryFrom(REGULATED_REGIONS);
}

/**
 * 이 법정동코드가 **「동 안 일부 지구만 지정」 규칙**에 걸리는 지구 목록(기간 포함) — 「지구 안인가」 질문을 띄울지,
 * 무엇을 물을지 정한다(⑤ 질문 · 확인 필요 고지 공용). 10자리 미만이면 하위 규칙을 못 가르므로 빈 목록이다.
 */
export function designatedDistrictsForCode(
  bjdCode: string | undefined,
): { district: string; area: string; scopeUnverified?: boolean; appliesFrom?: string; appliesTo?: string }[] {
  if (!bjdCode || bjdCode.length < 10) return [];
  const candidates = expandSigunguAliases(bjdCode);
  const region = REGULATED_REGIONS.find((r) => candidates.includes(r.code));
  return (region?.includedSubCodes ?? [])
    .filter((s) => s.district && matchesSubRulePrefix(bjdCode, s.codePrefix))
    .map((s) => ({
      district: s.district!,
      area: `${region!.name} ${s.name}`,
      ...(s.scopeUnverified ? { scopeUnverified: true } : {}),
      ...(s.appliesFrom ? { appliesFrom: s.appliesFrom } : {}),
      ...(s.appliesTo ? { appliesTo: s.appliesTo } : {}),
    }));
}

/**
 * 건물 기준시가 용도번호 — 연도 간 대응표 (취득전기 용도 해석용)
 *
 * 소득세법 시행령 §164⑧ 제1산식은 「취득전기(취득연도−1)」 기준시가를 쓴다. 이때 취득연도 표의 용도번호가
 * 전년도 표의 어느 용도인지를 정해야 한다. 용도번호 체계는 해마다 재편(항목 삽입·분할·통합·문구 변경)되므로
 * 같은 번호를 그대로 읽으면 다른 용도의 지수가 적용되고, 전년 표에 그 번호가 없으면 계산이 막혔다.
 *
 * 이 표는 「전년 표에서 표시명이 정확히 같은 행」(`findUsageNoByLabel`)을 찾지 못하는 106개 행 전부의
 * 전년 대응을 국세청 「건물 기준시가 계산방법」 고시 원문(2008~2014년 시행분은 원본 HWP, 그 밖은 해설서 부록)
 * 두 해를 나란히 읽어 정한 것이다. 연구자 1명이 도출하고 독립 검증자 1명이 원문을 다시 읽어 확정했다
 * (연구 결과·원문 인용: docs/00-pm/building-std-usage-crosswalk-2026-12.md). 공식 대응표는 존재하지 않는다.
 *
 * 관계(relation):
 *   rename  문구·번호만 바뀜 — 전년 행 1개           split  전년 행이 쪼개져 올해 행은 그 일부 — 전년 행 1개
 *   moved   다른 구분으로 이동 — 전년 행 1개          merge  올해 행이 전년 여러 행을 합침 — 전년 행 여러 개
 *   new     올해 처음 독립한 용도 — 전년 대응 행 없음(prev 비어 있음)
 *
 * `prev` 가 1개면 확정 대응이다. 여러 개인데 지수가 서로 다르거나(건물의 실제 용도에 따라 전년 행이 갈린다) 비어 있으면
 * **하나로 정해지지 않는다**(`getPriorUsageChoice`) — 엔진은 이를 자동으로 고르지 않고, 화면은 사용자가 고르게 한다
 * (`lib/calc/building-std-prior-usage.ts` · 입력 칸 `BuildingStdTransferSections`).
 * `interpretive` 는 고시가 대응을 명시하지 않아 문구 대조로 읽은 행이다(사용자에게 확인을 안내한다).
 *
 * 이 표의 키는 두 부류다: ⓐ 「표시명이 같지 않은 행」 106개 전부(가드 테스트가 등재를 강제) ⓑ 표시명은 같지만 고시 문구상
 * 대응 범위가 바뀌어 전년 여러 행(지수 상이)에 걸치는 동명 행 11개(2002 #15 · 2006 #11·#33 · 2012 #7 · 2015 #11·#15·#41·#42·#53 ·
 * 2016 #10·#12 — 전 연도 쌍 25개 전수 점검 결과). ⓑ는 엔진이 이름 매칭으로 임시 연결하되 후보를 경고하고, 화면은 선택을 요구한다.
 * 표에 없는 동명 행은 점검에서 이상이 확인되지 않았거나(지수 동일·부분집합) 원문으로 판정 불가여서 제외했다 — 문서 「동명 행 점검」.
 */

import { listUsageOptions, resolveUsageIndex } from "./usage-index";

export type PriorUsageRelation = "rename" | "split" | "merge" | "moved" | "new";

export interface PriorUsageLink {
  /** 전년(Y−1) 용도번호 — 1개면 확정, 여러 개면 건물의 실제 용도에 따라 갈린다, 비어 있으면 전년 대응 없음 */
  readonly prev: readonly number[];
  readonly relation: PriorUsageRelation;
  /** 한 줄 근거(전체 인용은 문서) */
  readonly basis: string;
  /** 고시가 대응을 명시하지 않아 문구 대조로 정한 것 — 확인 안내 대상 */
  readonly interpretive?: true;
}

export const PRIOR_USAGE_LINKS: Readonly<Record<number, Readonly<Record<number, PriorUsageLink>>>> = Object.freeze({
  2002: {
    15: { prev: [15, 27], relation: "merge", basis: "종교집회장·공연장 300~500㎡가 전년 #27(근린생활 500㎡ 미만)에서 올해 #15로 이동 · 전년 지수 100/90 → 100" },
  },
  2003: {
    1: { prev: [1], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 110" },
    2: { prev: [1], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 100" },
    12: { prev: [11], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 130 → 130" },
    28: { prev: [27], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 110" },
  },
  2005: {
    28: { prev: [28], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 110 → 130" },
    29: { prev: [28], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 110 → 110" },
    30: { prev: [28], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 110 → 100" },
    36: { prev: [34], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 60 → 80", interpretive: true },
  },
  2006: {
    11: { prev: [11, 9], relation: "merge", basis: "전년 #9의 할인점·전문점 아닌 3,000㎡ 이상 소매점이 올해 「기타 판매 및 영업시설」로 옮겨짐 · 전년 지수 90/120 → 100", interpretive: true },
    33: { prev: [33, 34], relation: "merge", basis: "평면디스플레이 공장 신규 명시(전년 문구상 #34 잔여로 읽음) · 전년 지수 90/60 → 90", interpretive: true },
  },
  2008: {
    9: { prev: [9], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 120 → 120" },
    12: { prev: [12], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 130 → 130" },
    13: { prev: [12], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 130 → 100", interpretive: true },
    17: { prev: [16], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100" },
    39: { prev: [38], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 90 → 90" },
    44: { prev: [43], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 40 → 40" },
  },
  2010: {
    3: { prev: [3], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100" },
    5: { prev: [5], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 130 → 130" },
    6: { prev: [6], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 110 → 110" },
    7: { prev: [], relation: "new", basis: "신설 — 전년 대응 행 없음 · 전년 지수 — → 100" },
    10: { prev: [9], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 120 → 110" },
    11: { prev: [9], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 120 → 100" },
    12: { prev: [10], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 90 → 90" },
    13: { prev: [11], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100", interpretive: true },
    14: { prev: [12], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 130 → 120" },
    19: { prev: [17], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 100" },
    20: { prev: [17], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 100" },
    22: { prev: [19], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100" },
    24: { prev: [21], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100" },
    30: { prev: [27], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 90" },
    31: { prev: [27], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 90" },
    32: { prev: [28], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100" },
    33: { prev: [29], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 130 → 130" },
    34: { prev: [30], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 110 → 110" },
    35: { prev: [31], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100" },
    38: { prev: [34], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 90 → 90" },
    39: { prev: [35], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 70 → 70" },
    40: { prev: [36, 37], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 90/80 → 90" },
    41: { prev: [38], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 60 → 60", interpretive: true },
    42: { prev: [39], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 90 → 90" },
    47: { prev: [44], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 40 → 40" },
  },
  2011: {
    2: { prev: [2], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100" },
    10: { prev: [10], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 110 → 110" },
    11: { prev: [11, 12], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 100/90 → 90" },
    13: { prev: [14], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 120 → 120" },
    17: { prev: [18, 19], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 110/100 → 110" },
    18: { prev: [19], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 100" },
    46: { prev: [47], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 40 → 40" },
  },
  2012: {
    7: { prev: [7, 35], relation: "merge", basis: "고시원 500~1,000㎡가 전년 #35(근린생활 1,000㎡ 미만)에서 올해 #7로 이동 · 전년 지수 100/90 → 100", interpretive: true },
    10: { prev: [10], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 110 → 110" },
    11: { prev: [11], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 90" },
    12: { prev: [11], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 80" },
    14: { prev: [13], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 120 → 120" },
    15: { prev: [13], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 120 → 110" },
    18: { prev: [17, 18], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 110/100 → 110" },
    19: { prev: [18], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 100" },
    32: { prev: [31], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 110" },
    38: { prev: [37], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 100" },
    39: { prev: [37], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 90" },
    42: { prev: [40], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 60 → 70" },
    43: { prev: [40], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 60 → 60" },
    49: { prev: [46], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 40 → 50" },
    50: { prev: [46], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 40 → 40" },
  },
  2013: {
    14: { prev: [14], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 120 → 130" },
    15: { prev: [14], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 120 → 120" },
    18: { prev: [17, 18], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 120/110 → 120" },
    19: { prev: [18], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 110 → 110" },
    37: { prev: [36], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 100", interpretive: true },
  },
  2014: {
    2: { prev: [2, 3], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 100/100 → 100" },
    5: { prev: [], relation: "new", basis: "신설 — 전년 대응 행 없음 · 전년 지수 — → 120" },
    11: { prev: [11], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 100" },
    12: { prev: [11], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 95" },
    13: { prev: [12, 11], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 80/90 → 80", interpretive: true },
    15: { prev: [14], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 130 → 135" },
    16: { prev: [14], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 130 → 130" },
    20: { prev: [18], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 120 → 125" },
    21: { prev: [18], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 120 → 120" },
    25: { prev: [22, 23], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 120/100 → 120", interpretive: true },
    26: { prev: [23, 22], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 100/120 → 100", interpretive: true },
    30: { prev: [27], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 110 → 120" },
    31: { prev: [27, 28], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 110/100 → 110" },
    36: { prev: [32], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 70", interpretive: true },
    45: { prev: [41], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 100" },
    47: { prev: [41], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 300", interpretive: true },
    48: { prev: [41], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 90 → 90" },
    56: { prev: [50], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 60 → 60" },
    57: { prev: [50], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 60 → 55" },
    58: { prev: [51], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 50 → 70", interpretive: true },
  },
  2015: {
    3: { prev: [3], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 140 → 140" },
    4: { prev: [4], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 130 → 130" },
    7: { prev: [7], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 105" },
    11: { prev: [11, 12], relation: "merge", basis: "전년 #12(기타 판매 및 영업시설)를 흡수 · 전년 지수 100/95 → 100" },
    12: { prev: [13], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 80 → 80" },
    15: { prev: [16, 17], relation: "merge", basis: "카지노영업소가 전년 #17에서 올해 #15(유흥주점)로 이동 · 전년 지수 130/120 → 130" },
    21: { prev: [22, 23], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 110/100 → 110" },
    22: { prev: [23], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 105" },
    25: { prev: [26], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 105" },
    30: { prev: [31], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 110 → 110" },
    33: { prev: [34], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 105" },
    34: { prev: [34], relation: "split", basis: "전년 행이 분할됨 · 전년 지수 100 → 100" },
    41: { prev: [41, 21], relation: "merge", basis: "비디오물감상실 전부가 전년 #21(공연장)에서 올해 #41로 이동 · 전년 지수 100/120 → 105" },
    42: { prev: [42, 24, 21], relation: "merge", basis: "종교집회장·공연장 300~500㎡가 전년 #24·#21에서 올해 #42로 이동 · 전년 지수 95/100/120 → 100" },
    44: { prev: [44], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 110 → 115" },
    45: { prev: [45], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 100 → 100" },
    50: { prev: [50, 51], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 80/70 → 80" },
    51: { prev: [52, 53], relation: "merge", basis: "전년 여러 행이 통합됨 · 전년 지수 90/85 → 90" },
    52: { prev: [54], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 70 → 80" },
    53: { prev: [55, 34], relation: "merge", basis: "운전·정비관련 직업훈련시설이 전년 #34(제외 문구 없음)에서 올해 #53으로 옮겨진 것으로 읽음 · 전년 지수 70/100 → 70", interpretive: true },
    55: { prev: [57], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 55 → 55" },
  },
  2016: {
    10: { prev: [10, 11], relation: "merge", basis: "「기타 대규모점포」 신규 명시(전년 #11 잔여에서 올라온 것으로 읽음) · 전년 지수 125/100 → 125", interpretive: true },
    12: { prev: [12, 11], relation: "merge", basis: "농수축화훼공판장·경매장 신규 명시(전년 #11 잔여에서 올라온 것으로 읽음) · 전년 지수 80/100 → 85", interpretive: true },
  },
  2018: {
    4: { prev: [4], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 130 → 130" },
    30: { prev: [31], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 110 → 110" },
    43: { prev: [], relation: "new", basis: "신설 — 전년 대응 행 없음 · 전년 지수 — → 105" },
    45: { prev: [], relation: "new", basis: "신설 — 전년 대응 행 없음 · 전년 지수 — → 105" },
    60: { prev: [58], relation: "rename", basis: "문구·번호만 변경 · 전년 지수 50 → 50" },
  },
});

/** 전년 대응(연도 Y의 용도번호 n). 표에 없으면 undefined. */
export function getPriorUsageLink(year: number, no: number): PriorUsageLink | undefined {
  return PRIOR_USAGE_LINKS[year]?.[no];
}

/**
 * 전년 대응이 **하나로 정해지면** 그 번호, 아니면 undefined.
 *   - prev 1개 → 그 번호
 *   - prev 여러 개이고 전년 지수가 모두 같음 → 어느 쪽이든 결과가 같으므로 첫 번호
 *   - prev 여러 개인데 지수가 다름(건물의 실제 용도에 따라 전년 행이 갈린다) 또는 비어 있음(신설) → undefined
 * undefined 를 임의로 채우지 않는다 — 자동 안분·추정 fallback 금지.
 */
export function resolveDeterminatePriorUsageNo(year: number, link: PriorUsageLink): number | undefined {
  if (link.prev.length === 0) return undefined;
  const indexes = new Set(link.prev.map((p) => resolveUsageIndex(year - 1, p)));
  return indexes.size === 1 ? link.prev[0] : undefined;
}

/** 취득전기 용도를 사용자가 정해야 하는 경우의 선택지 */
export interface PriorUsageChoice {
  /** merge = 전년이 여러 행(지수 상이) · new = 전년에 대응 행 없음(신설) */
  readonly kind: "merge" | "new";
  /** 고를 수 있는 전년(Y−1) 용도번호 — merge 는 고시상 후보, new 는 전년 표 전체 */
  readonly nos: readonly number[];
}

/**
 * 취득연도 Y의 용도 n 에 대해 **사용자가 취득전기 용도를 골라야 하면** 그 선택지, 아니면 undefined.
 * (대응표에 없거나 하나로 정해지는 행은 고를 것이 없다.) 화면·검증·엔진 변환이 이 한 함수를 공유한다.
 */
export function getPriorUsageChoice(year: number, usageNo: number): PriorUsageChoice | undefined {
  const link = getPriorUsageLink(year, usageNo);
  if (!link || resolveDeterminatePriorUsageNo(year, link) !== undefined) return undefined;
  if (link.prev.length === 0) return { kind: "new", nos: listUsageOptions(year - 1).map((o) => o.no) };
  return { kind: "merge", nos: link.prev };
}

/**
 * 별지 제10호의3서식 **부표4·5 시트 묶음**(계획서 §2 Q-4) — 수증자 1명의 출자관계(`RcRecipientBreakdown.relations`)를 «한 장»으로 묶는다.
 *
 * 시트 = 부표4 행 서명이 같은 관계의 묶음이다. 서명 = ⑥⑦⑧⑨(전 행: 매출처·④⑥⑦ 금액·호·⑨) + ⑮ 과세매출비율 + ⑯ 거래비율(증여의제이익).
 * 책자 사례 1(김일감: 직접 + ㈜강남 경유 = 한 장)·사례 2(직접·군산·남원 = 세 장)에서 역추정한 규칙이다 — 서식 작성방법에는
 * 「관계별로 따로」(본표 ※)만 있고 병합 규칙은 없다. 어느 관계가 어느 시트인지는 `relationIndexes`로만 싣고 값은 중복하지 않는다.
 *
 * - 수증자별로 따로 만든다(정배우는 ㈜강동 ⑦이 0이라 김일감과 부표4가 다르다).
 * - ⑬ 1/1000 미만 제외 관계(`sec13Excluded`)는 이익 계산에서 빠진 관계라 어느 시트에도 넣지 않는다(안내 대상).
 * - 옛 저장 결과(`salesRows` 없음)에서는 서명을 만들 수 없다 → 관계마다 1장(PR-1 동작)이고 `salesRowsAvailable`이 false다.
 * - 시트 순서 = 각 시트의 첫 관계 인덱스 순서(직접 → 간접). 표시용 시트 번호는 UI가 붙인다.
 */
import { gcd } from "@/lib/calc/gift-deemed-rc-pct";
import type { RcRelationRow, RcSalesRowEcho } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";

type Ratio = { numer: number; denom: number };

/** 약분한 분수 문자열 — 값이 같으면 표현이 달라도 같은 문자열. 분모 ≤ 0(전액 제외 관계의 거래비율)은 그대로 */
function ratioKey(f: Ratio): string {
  if (f.denom <= 0 || !Number.isInteger(f.numer) || !Number.isInteger(f.denom)) return `${f.numer}/${f.denom}`;
  const n = BigInt(f.numer);
  const d = BigInt(f.denom);
  const g = gcd(n, d);
  return `${n / g}/${d / g}`;
}

const rowKey = (x: RcSalesRowEcho): string =>
  [x.key, x.salesAmount, x.excluded10, x.excluded10Clauses.join(","), x.additional14, x.additional14Clauses.join(","), x.adjusted].join("|");

/** 시트 서명 — `salesRows`가 없으면 undefined(옛 결과) */
export function rcSheetSignature(rel: RcRelationRow): string | undefined {
  if (!rel.salesRows) return undefined;
  return `${rel.salesRows.map(rowKey).join(";")}#${ratioKey(rel.taxableSalesRatio)}#${ratioKey(rel.tradeRatioForGain)}`;
}

export interface RcSheetGroup {
  /** `RcRecipientBreakdown.relations`의 인덱스 — 오름차순. 첫 관계가 시트 대표(가·나·부표4 값을 낸다) */
  relationIndexes: number[];
}

/** 수증자 1명의 시트 묶음. 관계가 없으면(옛 결과) 빈 배열 */
export function rcSheetGroups(relations: readonly RcRelationRow[] | undefined): { groups: RcSheetGroup[]; salesRowsAvailable: boolean } {
  const rels = relations ?? [];
  const kept = rels.map((rel, i) => ({ rel, i })).filter(({ rel }) => !rel.sec13Excluded);
  const salesRowsAvailable = kept.length > 0 && kept.every(({ rel }) => rel.salesRows !== undefined);
  const groups: RcSheetGroup[] = [];
  const bySignature = new Map<string, RcSheetGroup>();
  for (const { rel, i } of kept) {
    const sig = salesRowsAvailable ? rcSheetSignature(rel) : undefined;
    const hit = sig === undefined ? undefined : bySignature.get(sig);
    if (hit) hit.relationIndexes.push(i);
    else {
      const g: RcSheetGroup = { relationIndexes: [i] };
      groups.push(g);
      if (sig !== undefined) bySignature.set(sig, g);
    }
  }
  return { groups, salesRowsAvailable };
}

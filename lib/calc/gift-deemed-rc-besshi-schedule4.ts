/**
 * 별지 제10호의3서식 **부표4**(라-1 지배주주 등과 특수관계법인) 파생 + 대표증여자(Q-7) + ⑧ 사유(Q-8) — 표시 전용. 화면·PDF 공용 단일 출처.
 * 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` 부록 A §A-5·§B-1·§B-2 · §2 Q-7·Q-8.
 *
 * - 엔진 echo(`RcRelationRow.salesRows` — 출자관계별 부표4 1행)를 읽기만 한다. 금액·호를 다시 계산하지 않는다.
 * - ⑧ 사유는 서식 작성방법 4 「같은 항 각호의 해당하는 호를 적습니다. 각 호에 동시에 해당하는 경우에는 더 큰 금액에 해당하는 호」 —
 *   책자 기재례(제4장 [1][2])는 「1호」「3호」「5호」처럼 호 번호만 적는다(⑩·⑭ 접두 없음). ⑥ 호와 ⑦ 호가 한 행에 공존하면(⑩3호 잔여에 ⑭ 적용 —
 *   재산세제과-228) 칸이 하나뿐이라 접두로 가른다: 「⑥3호·⑦1호」. 동액 호는 전부(슬래시): 「1호/5호」 · 「⑥1호/5호·⑦3호」 (Q-8).
 * - 표시 전용 입력(`RelatedCorpIdentity.partners` — 매출처 id 키)이 있으면 ② 사업자등록번호·③ 특수관계유형(영 §2의2①3~8호 선택, 자동 도출 없음)·⑭ 대표증여자 사업자등록번호를 채운다.
 * - ⑥ 호 번호는 영 §34의3⑩(1·2·3·4·5·5의2·5의3·6·7·8호), ⑦ 호 번호는 같은 조 ⑭(1~4호) — 현행 시행 2026.10.1. 본문 열람(2026-12-13).
 */
import { cellOf, cellOfFrac } from "@/lib/calc/gift-deemed-rc-pct";
import type { RcPctCell } from "@/lib/calc/gift-deemed-rc-pct";
import type { RcSheetGroup } from "@/lib/calc/gift-deemed-rc-besshi-sheets";
import type { RcFormShared } from "@/lib/tax-engine/gift-deemed/related-corp-form-types";
import type { RcRelationRow, RcSalesRowEcho } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import type { RcExclusionType } from "@/lib/tax-engine/gift-deemed/types";
import { rcIdText } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RcSpecialRelation, RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";

// ── ⑧ 사유 호 표기 ──────────────────────────────────────────────────────────

/** 영 §34의3⑩ 호 번호 표기 — `Record`라 호가 늘면 컴파일러가 누락을 잡는다(enum 값은 grep으로 확인: `RcExclusionType`) */
export const RC_SEC10_CLAUSE_LABEL: Record<RcExclusionType, string> = {
  sec10_1: "1호",
  sec10_2: "2호",
  sec10_3: "3호",
  sec10_4: "4호",
  sec10_5: "5호",
  sec10_5_2: "5의2호",
  sec10_5_3: "5의3호",
  sec10_6: "6호",
  sec10_7: "7호",
  sec10_8: "8호",
};

/** ⑥ 호 표기 — 예 `sec10_5_2` → 「5의2호」 */
export const rcSecClauseLabel = (t: RcExclusionType): string => RC_SEC10_CLAUSE_LABEL[t];

/** ⑦ 호 표기 — 영 §34의3⑭ 1~4호 */
export const rcSec14ClauseLabel = (c: 1 | 2 | 3 | 4): string => `${c}호`;

/** 호 표기 묶음 → 「3호」 · 동액이면 「1호/5호」 */
const joinTied = (labels: string[]): string => labels.join("/");

/** ⑧ 사유 칸 — ⑥ 호만 → 「3호」 · ⑦ 호만 → 「1호」 · 둘 다 → 「⑥3호·⑦1호」. 호가 없으면 undefined(공란) */
export interface RcSchedule4Reason {
  /** ⑥ 과세제외의 호 표기(동액이면 둘 이상) */
  clauses10: string[];
  /** ⑦ 추가 과세제외의 호 표기(동액이면 둘 이상) */
  clauses14: string[];
  /** ⑧ 칸에 적는 문자열 */
  text: string;
}

export function rcSchedule4Reason(row: Pick<RcSalesRowEcho, "excluded10Clauses" | "additional14Clauses">): RcSchedule4Reason | undefined {
  const clauses10 = row.excluded10Clauses.map(rcSecClauseLabel);
  const clauses14 = row.additional14Clauses.map(rcSec14ClauseLabel);
  if (clauses10.length === 0 && clauses14.length === 0) return undefined;
  const text =
    clauses10.length > 0 && clauses14.length > 0
      ? `⑥${joinTied(clauses10)}·⑦${joinTied(clauses14)}`
      : joinTied(clauses10.length > 0 ? clauses10 : clauses14);
  return { clauses10, clauses14, text };
}

// ── 부표4 한 장 ─────────────────────────────────────────────────────────────

export interface RcSchedule4Row {
  /** ① 법인명(표시명) */
  partnerName: string;
  /** 입력 행 id — 시트 사이 join 전용. **렌더 금지** */
  key: string;
  /** ④ 매출액 */
  sales: number;
  /** ⑥ 과세제외매출액 — 0이면 서식 공란 */
  excluded10: number;
  /** ⑦ 추가 과세제외매출액 — 0이면 서식 공란 */
  additional14: number;
  /** ⑧ 사유 — ⑥·⑦이 모두 0이면 없음(공란) */
  reason?: RcSchedule4Reason;
  /** ⑨ 조정후 매출액 = ④ − ⑥ − ⑦ (⑤ (부칙)제외매출액은 계산 가능 구간에서 항상 공란) */
  adjusted: number;
  /** ② 사업자등록번호 — 표시 전용 입력이 있을 때만 */
  bizNo?: string;
  /** ③ 특수관계유형(영 §2의2①의 호) — 표시 전용 입력이 있을 때만. 자동 도출 없음 */
  specialRelation?: Exclude<RcSpecialRelation, "">;
}

/** ⑪ 대표증여자 — ⑨ 조정후 매출액이 가장 많은 특수관계법인(작성방법 6). 동액이면 전원(입력 순서) */
export interface RcRepresentative {
  /** ⑪ 법인명 — 없으면(⑨가 전부 0) 빈 배열 */
  names: string[];
  /** 동액이라 하나로 정해지지 않는다 — 서식에 규칙이 없으므로 「신고인이 선택」 안내 */
  tied: boolean;
  /** 대표증여자의 ⑨ */
  adjusted: number;
  /** ⑭ 대표증여자 사업자등록번호 — `names`와 같은 순서, 입력이 없는 법인은 ""(표시 전용 입력이 하나라도 있을 때만 이 필드가 생긴다) */
  bizNos?: string[];
}

export interface RcSchedule4 {
  /** 1. 매출액 및 조정후 매출액 — 입력 순서. 서식의 고정 행 수(약 30행)를 넘으면 별지 추가는 UI가 정한다 */
  rows: RcSchedule4Row[];
  /** ⑩ 소계 — ④⑥⑦⑨ (⑤는 공란) */
  subtotal: { sales: number; excluded10: number; additional14: number; adjusted: number };
  /** ⑪ 대표증여자 법인명 · ⑭ 사업자등록번호는 입력(PR-4)에서 */
  representative: RcRepresentative;
  /** ⑫ 수혜법인의 총매출액 */
  totalSales: number;
  /** ⑬ 특수관계법인거래비율(과세요건) = (④소계 − ⑥소계) ÷ (⑫ − ⑥소계) */
  tradeRatioRequirement: RcPctCell;
  /** ⑮ 과세매출비율 = (⑫ − ⑥소계 − ⑦소계) ÷ ⑫ */
  taxableSalesRatio: RcPctCell;
  /** ⑯ 특수관계법인거래비율(증여의제이익) = (④소계 − ⑥소계 − ⑦소계) ÷ (⑫ − ⑥소계 − ⑦소계) */
  tradeRatioGain: RcPctCell;
}

/** ⑨ 최대 법인(동액이면 전원). ⑨가 전부 0이면 없음 */
export function representativeOf(rows: readonly RcSalesRowEcho[]): RcRepresentative & { keys: string[] } {
  const max = rows.reduce((m, x) => Math.max(m, x.adjusted), 0);
  if (max <= 0) return { names: [], keys: [], tied: false, adjusted: 0 };
  const top = rows.filter((x) => x.adjusted === max);
  return { names: top.map((x) => x.partnerName), keys: top.map((x) => x.key), tied: top.length > 1, adjusted: max };
}

/** 시트 대표 관계 1개의 부표4. `salesRows`가 없으면(옛 결과) undefined */
export function rcBesshiSchedule4(shared: RcFormShared, rel: RcRelationRow, identity?: RelatedCorpIdentity): RcSchedule4 | undefined {
  const src = rel.salesRows;
  if (!src) return undefined;
  const rows: RcSchedule4Row[] = src.map((x) => {
    const reason = rcSchedule4Reason(x);
    const partner = identity?.partners[x.key];
    const bizNo = rcIdText(partner?.bizNo);
    return {
      partnerName: x.partnerName,
      key: x.key,
      sales: x.salesAmount,
      excluded10: x.excluded10,
      additional14: x.additional14,
      ...(reason ? { reason } : {}),
      adjusted: x.adjusted,
      ...(bizNo ? { bizNo } : {}),
      ...(partner?.specialRelation ? { specialRelation: partner.specialRelation } : {}),
    };
  });
  const sum = (f: (x: RcSchedule4Row) => number) => rows.reduce((a, x) => a + f(x), 0);
  const subtotal = { sales: sum((x) => x.sales), excluded10: sum((x) => x.excluded10), additional14: sum((x) => x.additional14), adjusted: sum((x) => x.adjusted) };
  const { keys: repKeys, ...repBase } = representativeOf(src);
  const representative: RcRepresentative = { ...repBase, ...(identity ? { bizNos: repKeys.map((k) => rcIdText(identity.partners[k]?.bizNo) ?? "") } : {}) };
  const reqDenom = shared.totalSales - subtotal.excluded10;
  return {
    rows,
    subtotal,
    representative,
    totalSales: shared.totalSales,
    tradeRatioRequirement: reqDenom > 0 ? cellOf(BigInt(subtotal.sales - subtotal.excluded10), BigInt(reqDenom)) : { pct2: "" },
    taxableSalesRatio: cellOfFrac(rel.taxableSalesRatio),
    tradeRatioGain: rel.tradeRatioForGain.denom > 0 ? cellOfFrac(rel.tradeRatioForGain) : { pct2: "" },
  };
}

// ── 대표증여자·본표 ⑥ 표기 (Q-7) ───────────────────────────────────────────

/**
 * 본표 ⑥ 증여자 — 「대표법인 외 ○」(본표 작성방법 2). 한 칸이라 시트가 여럿이어도 하나를 고른다.
 *  - 기준 시트 = `sheets[0]` — 관계 순서가 직접 → 간접이라 직접 출자관계가 있으면 그 시트, 없으면(직접보유 0) 첫 간접 시트다.
 *    시트마다 ⑨ 최대 법인이 다를 수 있다(`sheetsDisagree`).
 *  - ○ = 모든 시트의 합집합에서 ⑨ > 0인 특수관계법인 수 − 1 (영 §34의3⑲ 「특수관계법인이 둘 이상인 경우에도 하나의 법인으로부터 이익을 얻은 것으로 본다」,
 *    부표4 작성방법 6 「⑨가 있는 법인은 모두 증여자」). 책자 사례는 대표법인 이름만 적었다(「㈜순천」) — Q-7 권고는 원문대로 「외 ○」.
 */
export interface RcDonor {
  /** 대표증여자 법인명 — 동액이면 전원 */
  representativeNames: string[];
  tied: boolean;
  /** 「외 ○」의 ○ — 0이면 「외」를 붙이지 않는다 */
  othersCount: number;
  /** 본표 ⑥ 표기 후보 — 대표 이름마다 「이름 외 ○」(○=0이면 이름만). 둘 이상이면 신고인이 선택 */
  labels: string[];
  /** 시트마다 대표증여자가 같지 않다 — 본표 ⑥은 기준 시트 값이고, 이 경우 안내한다 */
  sheetsDisagree: boolean;
}

/** `relations`와 시트 묶음에서 대표증여자 — ⑨ > 0인 법인이 없으면(이익 0 — 서식 대상 아님) undefined, `salesRows`가 없으면(옛 결과) undefined */
export function rcBesshiDonor(relations: readonly RcRelationRow[], groups: readonly RcSheetGroup[]): RcDonor | undefined {
  const heads = groups.map((g) => relations[g.relationIndexes[0]]);
  if (heads.length === 0 || heads.some((h) => !h?.salesRows)) return undefined;
  const reps = heads.map((h) => representativeOf(h.salesRows ?? []));
  const donorKeys = new Set<string>();
  for (const h of heads) for (const x of h.salesRows ?? []) if (x.adjusted > 0) donorKeys.add(x.key);
  const basis = reps[0];
  if (basis.names.length === 0 || donorKeys.size === 0) return undefined;
  const othersCount = Math.max(0, donorKeys.size - 1);
  const sameAsBasis = (r: { keys: string[] }) => r.keys.length === basis.keys.length && r.keys.every((k) => basis.keys.includes(k));
  return {
    representativeNames: basis.names,
    tied: basis.tied,
    othersCount,
    labels: basis.names.map((n) => (othersCount > 0 ? `${n} 외 ${othersCount}` : n)),
    sheetsDisagree: reps.some((r) => !sameAsBasis(r)),
  };
}

/**
 * 별지 제10호의3서식(§45의3 일감몰아주기 증여세 신고용) 본표·부표5 — 표시 전용 파생값. **화면·PDF 공용 단일 출처**
 * (PDF가 다시 계산하지 않는다 — 별지 제10호의4 `gift-deemed-bo-besshi.ts`와 같은 원칙).
 * 계획: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md §1 F-5·F-13 · §2 Q-3 · 부록 A §A-1·§A-6·§B-3·§C.
 *
 * - 엔진 결과(`RcRelationRow`·`RcFormEcho`)를 읽기만 한다. 세액·이익은 다시 계산하지 않는다.
 * - 비율 **표기**는 책자 규칙(제4장 §2): 소수 둘째 자리, 셋째 자리에서 half-up. 표기 값으로 다른 계산을 하지 않는다 — 정확 분수는 `frac`에 둔다.
 * - 비율 연산은 전부 BigInt 정수 연산이다(`toFixed`·부동소수 금지 — 경계값에서 책자와 갈린다).
 * - 본표 간접 행(Q-3): ⑱ 세후영업이익·⑲ 초과 거래비율은 **출자관계별 단순평균**, ⑳ 초과 보유비율·㉑ 배당공제·㉒ 증여재산가액은 **합계**.
 *   평균의 모수 = 간접 관계 중 ⑬ 1/1000 미만 제외가 아니고 한계보유비율 초과분이 있는 관계. ⑲는 정확 분수 평균 후 1회 반올림하고
 *   ⑱는 원 미만 절사한다. 그래서 ⑱×⑲×⑳은 ㉒와 일치하지 않을 수 있다(책자도 같다) — 화면·PDF는 각주로 알린다.
 * - 부표5 `schedule5`는 «출자관계 1개 = 행 1개»(PR-1 호환)이고, 시트 단위 병합(부표4 행·⑮⑯ 값이 같은 관계는 한 장 — Q-4)은
 *   `sheets[].schedule5`가 낸다. 화면·PDF는 `sheets`를 그린다. 시트 묶음·부표4·대표증여자·⑧ 사유는 `-sheets`·`-schedule4` 파일.
 * - 표시 전용 입력(`RelatedCorpIdentity` — 인적사항·번호·관계 라벨·특수관계유형·법인구분·부표5 ①②④⑤)은 `deriveRcBesshi`의 세 번째 인자로 받아 **빈칸을 채우기만** 한다
 *   (파생 헬퍼는 `gift-deemed-rc-identity.ts`). 입력이 없으면 이 파일의 출력은 PR-3까지와 byte 동일하다.
 * - 초과분이 없는 간접 관계의 ㉑·㉓·㊳은 «0.00%»·«0»이 아니라 공란이다(책자 사례 1 부표5 — ⑱ 7%는 적고 ㉑ ㉓ ㊳은 비운다).
 */
import type { RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";
import type { RcRelationRow } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import type { RcFormEcho } from "@/lib/tax-engine/gift-deemed/related-corp-form-types";

import { cellOf, cellOfFrac, sumFracs } from "@/lib/calc/gift-deemed-rc-pct";
import { rcSheetGroups } from "@/lib/calc/gift-deemed-rc-besshi-sheets";
import { splitHopDividends } from "@/lib/calc/gift-deemed-rc-besshi-hop";
import { rcBesshiDonor, rcBesshiSchedule4, representativeOf } from "@/lib/calc/gift-deemed-rc-besshi-schedule4";
import { rcActiveIdentity, rcDonorPartners, rcIdLookup, rcMainIdentity, rcStatement } from "@/lib/calc/gift-deemed-rc-identity";
import type { RcMainIdentity, RcS5Statement } from "@/lib/calc/gift-deemed-rc-identity";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RcDonor, RcSchedule4 } from "@/lib/calc/gift-deemed-rc-besshi-schedule4";
import type { RcPctCell } from "@/lib/calc/gift-deemed-rc-pct";
import { rcBesshiSchedule1 } from "@/lib/calc/gift-deemed-rc-besshi-schedule1";
import type { RcSchedule1Model } from "@/lib/calc/gift-deemed-rc-besshi-schedule1";
import { rcBesshiSchedule2, rcBesshiSchedule3 } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import type { RcSchedule2Model, RcSchedule3Model } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import type { Sec18ClassificationItem } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";

export { besshiPct2 } from "@/lib/calc/gift-deemed-rc-pct";
export type { RcPctCell } from "@/lib/calc/gift-deemed-rc-pct";

/** BigInt 내림 나눗셈(음수는 −∞ 방향) — 영업손실 관계가 섞여도 «원 미만 절사 = floor» 규칙을 그대로 */
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}

// ── 본표 ⑱~㉒ ───────────────────────────────────────────────────────────────

/** 본표 직접·간접 한 줄 */
export interface RcMainLine {
  /** ⑱ 세후영업이익 (간접 행은 모수 관계 평균, 원 미만 절사) */
  profit: number;
  /** ⑲ 특수관계법인거래비율 − 차감비율 (간접 행은 모수 관계 정확 분수 평균 후 1회 반올림) */
  tradeOver: RcPctCell;
  /** ⑳ 주식보유비율 − 한계보유비율 (간접 행은 모수 관계 합계) */
  ownershipOver: RcPctCell;
  /** ㉑ 배당소득공제 (합계) */
  dividendDeduction: number;
  /** ㉒ 증여재산가액 (합계) */
  value: number;
  /** 간접 행만 — 평균(⑱⑲)에 들어간 출자관계 수. 각주(Q-3)는 간접 행이 있으면 이 값과 무관하게 낸다 */
  averagedOf?: number;
}

export interface RcBesshiMain {
  /** 직접보유분 — 직접 출자관계가 없거나 한계보유비율 초과분이 없으면 없음(서식 공란) */
  direct?: RcMainLine;
  /** 간접보유분 — 모수 관계가 없으면 없음(서식 공란) */
  indirect?: RcMainLine;
  /** ㉒ 계 = 수증자 증여의제이익(`RcRecipientBreakdown.subtotal`) */
  total: number;
}

const hasOver = (rel: RcRelationRow) => rel.ownershipOver.numer > 0;

/**
 * 본표 ⑱~㉒ 직접·간접 행 — 수증자 1명(`relations` 기반). `relations`가 없으면(옛 결과) undefined.
 * 직접 행도 간접 행과 같은 규칙(초과분이 있는 관계만)이다 — 초과분이 없는 관계는 이익이 0이라 적을 값이 없다.
 */
export function rcBesshiMain(recipient: RcRecipientBreakdown): RcBesshiMain | undefined {
  const rels = recipient.relations;
  if (!rels) return undefined;

  const direct = rels.find((x) => x.kind === "direct" && hasOver(x));
  const indirects = rels.filter((x) => x.kind === "indirect" && !x.sec13Excluded && hasOver(x));

  const toLine = (set: RcRelationRow[], averaged: boolean): RcMainLine => {
    const n = BigInt(set.length);
    const profitSum = set.reduce((a, x) => a + BigInt(x.pretaxProfit), 0n);
    const trade = sumFracs(set.map((x) => x.tradeRatioOver));
    const own = sumFracs(set.map((x) => x.ownershipOver));
    return {
      profit: Number(floorDiv(profitSum, n)),
      tradeOver: cellOf(trade.numer, trade.denom * n),
      ownershipOver: cellOf(own.numer, own.denom),
      dividendDeduction: set.reduce((a, x) => a + x.dividendDeduction, 0),
      value: set.reduce((a, x) => a + x.net, 0),
      ...(averaged ? { averagedOf: set.length } : {}),
    };
  };

  return {
    ...(direct ? { direct: toLine([direct], false) } : {}),
    ...(indirects.length > 0 ? { indirect: toLine(indirects, true) } : {}),
    total: recipient.subtotal,
  };
}

// ── 부표5 ───────────────────────────────────────────────────────────────────

/** 부표5 한 줄 = 출자관계 1개(직접 1 + 간접 경로마다 1). PR-2에서 같은 부표4 서명끼리 한 장으로 묶는다 */
export interface RcSchedule5Row {
  /** `RcRecipientBreakdown.relations`의 인덱스 */
  relationIndex: number;
  kind: "direct" | "indirect";
  /** 간접 관계의 경유 법인 표시명(개인에 가까운 법인부터) */
  viaCorpNames: string[];
  /** ⑬ 1/1000 미만이라 이익 계산에서 제외된 관계 — 시트·평균에서 빼고 안내하는 대상 */
  sec13Excluded?: true;
  // 가
  /** ③ 세무조정 후 영업손익 */
  operatingIncomeAdjusted: number;
  /** ⑥ 차감후세액 */
  corporateTaxNet: number;
  /** ⑦ 각 사업연도 소득금액 */
  taxableIncome: number;
  /** ⑧ 과세매출비율 */
  taxableSalesRatio: RcPctCell;
  /** ⑨ 세후영업이익 */
  profit: number;
  // 나
  /** ⑩ 수혜법인 매출액 */
  totalSales: number;
  /** ⑪ 특수관계법인 매출액 */
  relatedSales: number;
  /** ⑫ 제외매출액((부칙) — 2016.12.31. 이전 종료 사업연도용, 계산 가능 구간에서는 항상 0) */
  excludedSales: 0;
  /** ⑬ 과세제외매출액(부표4 ⑥+⑦) */
  taxableExcludedSales: number;
  /** ⑭ 특수관계법인거래비율 */
  tradeRatio: RcPctCell;
  /** ⑮ 초과비율 */
  tradeOver: RcPctCell;
  // 다 — 직접 관계는 ⑰·⑳, 간접 관계는 ⑱·㉑
  /** ⑯ 주주명(수증자) */
  shareholderName: string;
  /** ⑰ 직접보유비율 — 직접 관계 행 */
  directRaw?: RcPctCell;
  /** ⑱ 간접보유비율 — 간접 관계 행 */
  indirectRaw?: RcPctCell;
  /** ⑳ 직접보유분 한계보유비율 초과 — 직접 관계 행 */
  overDirect?: RcPctCell;
  /** ㉑ 간접보유분 한계보유비율 초과 — 간접 관계 행 */
  overIndirect?: RcPctCell;
  // 라
  /** ㉒ 직접보유분 증여의제이익(배당공제 전) — 직접 관계 행 */
  gainDirect?: number;
  /** ㉓ 간접보유분 증여의제이익(배당공제 전) — 간접 관계 행 */
  gainIndirect?: number;
  // 마
  /** ㉔~㉘ 수혜법인 배당 시(⑮1호) — 배당소득이 있을 때만 */
  dividend1?: { income: number; distributable: number; directRatio: RcPctCell; deduction: number };
  /** ㉙~㉟ 간접출자법인 배당 시(⑮2호) — 해당 hop 첫 관계 행에만. ㉝은 안전정수를 넘으면 없음 */
  dividend2?: {
    income: number;
    corpDistributable: number;
    beneficiaryDistributable: number;
    holding?: RcPctCell;
    ownerRatio: RcPctCell;
    deduction: number;
  };
  /** ㊲ 직접보유분 증여재산가액 — 직접 관계 행 */
  netDirect?: number;
  /** ㊳ 간접보유분 증여재산가액 — 간접 관계 행 */
  netIndirect?: number;
  /** ㊴ 합계 — 마지막 관계 행에만(책자 사례 2: ㊴는 마지막 장 끝에 적는다) */
  subtotal?: number;
}

/** 부표5 — 출자관계마다 1행. `relations`가 없으면(옛 결과) 빈 배열 */
export function rcBesshiSchedule5(echo: RcFormEcho, recipient: RcRecipientBreakdown): RcSchedule5Row[] {
  const rels = recipient.relations ?? [];
  const sh = echo.shared;
  return splitHopDividends(rels, rels.map((rel, i): RcSchedule5Row => {
    const isDirect = rel.kind === "direct";
    const raw = cellOfFrac(rel.ownershipRaw);
    const over = cellOfFrac(rel.ownershipOver);
    const d = rel.dividend;
    return {
      relationIndex: i,
      kind: rel.kind,
      viaCorpNames: rel.viaCorpNames,
      ...(rel.sec13Excluded ? { sec13Excluded: true as const } : {}),
      operatingIncomeAdjusted: sh.preTaxAdjOperatingIncome,
      corporateTaxNet: sh.corporateTaxNet,
      taxableIncome: sh.taxableIncome,
      taxableSalesRatio: cellOfFrac(rel.taxableSalesRatio),
      profit: rel.pretaxProfit,
      totalSales: sh.totalSales,
      relatedSales: sh.relatedSales,
      excludedSales: 0,
      taxableExcludedSales: rel.totalExclusion,
      tradeRatio: cellOfFrac(rel.tradeRatioForGain),
      tradeOver: cellOfFrac(rel.tradeRatioOver),
      shareholderName: recipient.recipientName,
      ...(isDirect
        ? { directRaw: raw, overDirect: over, gainDirect: rel.gain, netDirect: rel.net }
        : // 초과분이 없는 간접 관계는 ⑱만 적고 ㉑·㉓·㊳은 공란(책자 사례 1) — 0.00%·0을 적지 않는다
          { indirectRaw: raw, ...(hasOver(rel) ? { overIndirect: over, gainIndirect: rel.gain, netIndirect: rel.net } : {}) }),
      ...(d?.clause1
        ? { dividend1: { income: d.clause1.income, distributable: d.clause1.distributable, directRatio: cellOfFrac(d.clause1.directRatio), deduction: rel.dividendDeduction } }
        : {}),
      ...(d?.clause2
        ? {
            dividend2: {
              income: d.clause2.income,
              corpDistributable: d.clause2.corpDistributable,
              beneficiaryDistributable: d.clause2.beneficiaryDistributable,
              ...(d.clause2.holdingInBeneficiary ? { holding: cellOfFrac(d.clause2.holdingInBeneficiary) } : {}),
              ownerRatio: cellOfFrac(d.clause2.ownerRatio),
              deduction: rel.dividendDeduction,
            },
          }
        : {}),
      ...(i === rels.length - 1 ? { subtotal: recipient.subtotal } : {}),
    };
  }));
}

/**
 * 부표5 한 장 — 시트(= 부표4 서명이 같은 관계의 묶음)의 «책자 배치». 관계 단위 행(`RcSchedule5Row`)을 재사용하고 값을 중복하지 않는다.
 *  - 가·나(③⑥⑦⑧⑨⑩~⑮)와 ⑯ 주주명은 시트 안 모든 관계가 같다 → `head`(첫 관계 행)가 낸다.
 *  - 다·라·마·㊲는 직접 관계 행(`direct`)이, ⑱·㉑·㊳·마 ㉙~㉟은 간접 관계 행(`indirects`)이 낸다(간접출자관계가 둘 이상이면 «각각을 구분하여» — 작성방법 12).
 *  - ㉓·㊳은 초과분이 있는 간접 관계의 합이고, 모든 간접 관계가 초과 0이면 undefined(공란 — 사례 1 «0.00%»·«0»을 적지 않는다).
 */
export interface RcSchedule5Sheet {
  /** `RcRecipientBreakdown.relations` 인덱스(오름차순) — 부표4(`RcSheet.schedule4`)와 같은 시트 */
  relationIndexes: number[];
  head: RcSchedule5Row;
  /** 다 ⑰·⑳ · 라 ㉒ · 마 ㉔~㉘ · ㊲ — 시트에 직접 관계가 없으면 없음 */
  direct?: RcSchedule5Row;
  /** 다 ⑱·㉑ — 간접 관계 행(⑱은 초과 0이어도 적는다). 마 ㉙~㉟은 각 행의 `dividend2` */
  indirects: RcSchedule5Row[];
  /** 라 ㉓ 간접보유분 증여의제이익 — 초과분이 있는 간접 관계의 합. 없으면 공란 */
  gainIndirect?: number;
  /** ㊳ 간접보유분(㉓−㉟) — 같은 규칙으로 합. 없으면 공란 */
  netIndirect?: number;
  /** ㊴ 증여세 과세가액 합계 — 마지막 시트에만(= 본표 ㉒ 계) */
  subtotal?: number;
  /** 가 ①②④⑤ — 표시 전용 입력이 있을 때만(수혜법인 단위 값이라 모든 시트가 같다). ③·⑥은 `head`의 엔진 입력값 그대로이고 안 맞으면 `*Mismatch` 안내만 한다(Q-13) */
  statement?: RcS5Statement;
}

/** 시트별 부표5 — `rows`는 `rcBesshiSchedule5`가 만든 관계 단위 행 */
function schedule5Sheets(
  rows: RcSchedule5Row[],
  groups: ReturnType<typeof rcSheetGroups>["groups"],
  subtotal: number,
  identity?: RelatedCorpIdentity,
): RcSchedule5Sheet[] {
  return groups.map((g, gi): RcSchedule5Sheet => {
    const members = g.relationIndexes.map((i) => rows[i]);
    const indirects = members.filter((x) => x.kind === "indirect");
    const withOver = indirects.filter((x) => x.overIndirect !== undefined);
    const statement = identity ? rcStatement(identity, members[0].operatingIncomeAdjusted, members[0].corporateTaxNet) : undefined;
    return {
      relationIndexes: g.relationIndexes,
      head: members[0],
      ...(members.find((x) => x.kind === "direct") ? { direct: members.find((x) => x.kind === "direct") } : {}),
      indirects,
      ...(withOver.length > 0
        ? { gainIndirect: withOver.reduce((a, x) => a + (x.gainIndirect ?? 0), 0), netIndirect: withOver.reduce((a, x) => a + (x.netIndirect ?? 0), 0) }
        : {}),
      ...(gi === groups.length - 1 ? { subtotal } : {}),
      ...(statement ? { statement } : {}),
    };
  });
}

// ── 진입점 ──────────────────────────────────────────────────────────────────

/** `DeemedGiftResult`에서 이 헬퍼가 읽는 부분 — 이력 재표시(JSON 왕복)·옛 결과(필드 없음)도 그대로 받는다 */
export interface RcBesshiResultLike {
  relatedCorpForm?: RcFormEcho;
  recipientBreakdown?: RcRecipientBreakdown[];
  /** 부표3 ⑲~㉒ — `relatedCorpForm.shared.ownership.nodes`와 같은 인덱스. 없으면(옛 슬림) ⑲~㉒를 그릴 수 없다 */
  sec18Classification?: Sec18ClassificationItem[];
}

/** 시트 1장 = 부표4 + 부표5 (같은 출자관계 묶음). 번호는 UI가 `sheets` 순서대로 붙인다 */
export interface RcSheet {
  /** `RcRecipientBreakdown.relations` 인덱스(오름차순, `sec13Excluded` 관계 제외) */
  relationIndexes: number[];
  /** 부표4 — 옛 저장 결과(`salesRows` 없음)에서는 없다 */
  schedule4?: RcSchedule4;
  schedule5: RcSchedule5Sheet;
}

export interface RcBesshiModel {
  /** false면 서식을 그릴 재료가 없다(옛 저장 결과 · 수증자 인덱스 범위 밖 · 출자관계 없음) — 나머지 필드는 비어 있다 */
  available: boolean;
  /** 본표 ⑪ — small=중소 · medium=중견 · large=일반/상호(구분은 입력 필요) */
  enterpriseSize?: RcFormEcho["shared"]["enterpriseSize"];
  /** 본표 ⑰ 증여일 = 사업연도 종료일. 없으면 서식 빈칸 + 안내 */
  fiscalYearEnd?: string;
  main?: RcBesshiMain;
  /** 부표5 관계 단위 행(PR-1 호환, `sec13Excluded` 포함) — 화면·PDF는 `sheets[].schedule5`를 그린다 */
  schedule5: RcSchedule5Row[];
  /** 부표4·5 시트(Q-4) — 시트마다 부표4 1장 + 부표5 1장. 옛 결과는 관계마다 1장이고 `schedule4`가 없다 */
  sheets: RcSheet[];
  /** 본표 ⑥ 증여자 「○○ 외 ○」(Q-7) — 옛 결과(`salesRows` 없음)·⑨ > 0인 법인이 없으면 없음 */
  donor?: RcDonor;
  /** 부표1 — 옛 결과(`controller` echo 없음)는 없다. 입력이 없는 칸은 값이 없고 `missingInputs`가 알린다 */
  schedule1?: RcSchedule1Model;
  /** 부표2(지배주주 판정용 간접보유비율, ruling 모드) — `needed`가 false면 서식 작성 대상이 아니다. 옛 결과는 없다 */
  schedule2?: RcSchedule2Model;
  /** 부표3(수증자 간접보유비율, recipient 모드) — 옛 결과는 없다 */
  schedule3?: RcSchedule3Model;
  /** 본표 인적사항(③④⑤·⑦⑧·⑨⑩·⑪·⑫~⑯) — 표시 전용 입력이 있을 때만. 입력이 없으면 필드 자체가 없다 */
  identity?: RcMainIdentity;
}

/**
 * 수증자 1명의 본표·부표1~5 모델. 재료가 없으면 `available: false`(throw하지 않는다).
 * `identity` = 표시 전용 입력(폼 상태 `rcIdentity` 또는 이관 항목 `relatedCorpIdentity`, 옛 값·부분 값 허용). 비었거나 없으면 PR-3까지와 같은 출력.
 */
export function deriveRcBesshi(result: RcBesshiResultLike, recipientIndex: number, identityRaw?: Partial<RelatedCorpIdentity> | null): RcBesshiModel {
  const echo = result.relatedCorpForm;
  const recipient = result.recipientBreakdown?.[recipientIndex];
  const main = recipient ? rcBesshiMain(recipient) : undefined;
  if (!echo || !recipient || !main || !recipient.relations?.length) return { available: false, schedule5: [], sheets: [] };
  const rels = recipient.relations;
  const identity = rcActiveIdentity(identityRaw);
  const ids = identity ? rcIdLookup(identity) : undefined;
  const schedule5 = rcBesshiSchedule5(echo, recipient);
  const { groups } = rcSheetGroups(rels);
  const s5 = schedule5Sheets(schedule5, groups, recipient.subtotal, identity);
  const donor = rcBesshiDonor(rels, groups);
  // 대표증여자 매출처 key — 표시 이름(`donor.representativeNames`)과 같은 순서. 시트 묶음의 기준 시트(첫 시트) 값이다
  const donorKeys = donor && groups[0] ? representativeOf(rels[groups[0].relationIndexes[0]].salesRows ?? []).keys : [];
  const donorPartners = identity && donor ? rcDonorPartners(identity, donor, donorKeys) : identity ? [] : undefined;
  const schedule2 = rcBesshiSchedule2(echo, ids);
  const schedule1 = rcBesshiSchedule1(echo, recipient, donor, schedule2?.needed ?? false, identity, donorPartners);
  const schedule3 = rcBesshiSchedule3(echo, result.sec18Classification, ids);
  return {
    available: true,
    enterpriseSize: echo.shared.enterpriseSize,
    ...(echo.shared.fiscalYearEndDate ? { fiscalYearEnd: echo.shared.fiscalYearEndDate } : {}),
    main,
    schedule5,
    sheets: groups.map((g, i): RcSheet => {
      const schedule4 = rcBesshiSchedule4(echo.shared, rels[g.relationIndexes[0]], identity);
      return { relationIndexes: g.relationIndexes, ...(schedule4 ? { schedule4 } : {}), schedule5: s5[i] };
    }),
    ...(donor ? { donor } : {}),
    ...(schedule1 ? { schedule1 } : {}),
    ...(schedule2 ? { schedule2 } : {}),
    ...(schedule3 ? { schedule3 } : {}),
    ...(identity ? { identity: rcMainIdentity(identity, echo, recipient, donorPartners ?? []) } : {}),
  };
}

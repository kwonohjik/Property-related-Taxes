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
 * - 부표5는 «출자관계 1개 = 행 1개»로 낸다. 시트 단위 병합(부표4 행·⑮⑯ 값이 같은 관계는 한 장 — Q-4)은 PR-2에서
 *   `relationIndex`를 묶어 얹는다(여기서는 병합하지 않는다).
 */
import type { RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";
import type { RcRelationRow } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import type { RcFormEcho } from "@/lib/tax-engine/gift-deemed/related-corp-form-types";

type Frac = { numer: number; denom: number };

// ── 비율 표기 (BigInt 정수 연산) ─────────────────────────────────────────────

/** BigInt 최대공약수 — 0이면 1(약분을 무해하게) */
function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y > 0n) [x, y] = [y, x % y];
  return x === 0n ? 1n : x;
}

/** 분수의 백분율을 소수 둘째 자리(셋째 자리 half-up)로 — 예 {numer:7, denom:12} → "58.33". 음수·분모 0은 "" */
function pct2Big(numer: bigint, denom: bigint): string {
  if (denom <= 0n || numer < 0n) return "";
  // 백분율 × 100(= 1/100 %p 단위) = numer × 10000 / denom — half-up
  const hundredths = (numer * 20000n + denom) / (2n * denom);
  const whole = hundredths / 100n;
  const frac = (hundredths % 100n).toString().padStart(2, "0");
  return `${whole}.${frac}`;
}

/**
 * 비율 표기 — 책자 규칙(소수 둘째 자리, 셋째 자리 half-up). 항상 소수 2자리 문자열("35.00").
 * 정수 분수가 아니면(비정상 입력) 빈 문자열.
 */
export function besshiPct2(f: Frac): string {
  if (!Number.isInteger(f.numer) || !Number.isInteger(f.denom)) return "";
  return pct2Big(BigInt(f.numer), BigInt(f.denom));
}

/** 서식 비율 칸 — `pct2`는 표기, `frac`은 정확 분수(약분 후 안전정수일 때만; 화면 title용) */
export interface RcPctCell {
  pct2: string;
  frac?: Frac;
}

function cellOf(numer: bigint, denom: bigint): RcPctCell {
  const g = gcd(numer, denom);
  const n = numer / g;
  const d = denom / g;
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  return { pct2: pct2Big(numer, denom), ...(n <= max && d <= max ? { frac: { numer: Number(n), denom: Number(d) } } : {}) };
}

const cellOfFrac = (f: Frac): RcPctCell => cellOf(BigInt(f.numer), BigInt(f.denom));

/** 분수 합 — 공통분모(최소공배수)로 통분한 BigInt 분수 */
function sumFracs(fs: Frac[]): { numer: bigint; denom: bigint } {
  const valid = fs.filter((f) => f.denom > 0); // 분모 0(전액 제외된 관계의 거래비율)은 0으로 본다 — BigInt 0 나눗셈 방지
  let denom = 1n;
  for (const f of valid) {
    const d = BigInt(f.denom);
    denom = (denom / gcd(denom, d)) * d;
  }
  let numer = 0n;
  for (const f of valid) numer += BigInt(f.numer) * (denom / BigInt(f.denom));
  return { numer, denom };
}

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
  return rels.map((rel, i): RcSchedule5Row => {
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
      ...(isDirect ? { directRaw: raw, overDirect: over, gainDirect: rel.gain, netDirect: rel.net } : { indirectRaw: raw, overIndirect: over, gainIndirect: rel.gain, netIndirect: rel.net }),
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
  });
}

// ── 진입점 ──────────────────────────────────────────────────────────────────

/** `DeemedGiftResult`에서 이 헬퍼가 읽는 부분 — 이력 재표시(JSON 왕복)·옛 결과(필드 없음)도 그대로 받는다 */
export interface RcBesshiResultLike {
  relatedCorpForm?: RcFormEcho;
  recipientBreakdown?: RcRecipientBreakdown[];
}

export interface RcBesshiModel {
  /** false면 서식을 그릴 재료가 없다(옛 저장 결과 · 수증자 인덱스 범위 밖 · 출자관계 없음) — 나머지 필드는 비어 있다 */
  available: boolean;
  /** 본표 ⑪ — small=중소 · medium=중견 · large=일반/상호(구분은 입력 필요) */
  enterpriseSize?: RcFormEcho["shared"]["enterpriseSize"];
  /** 본표 ⑰ 증여일 = 사업연도 종료일. 없으면 서식 빈칸 + 안내 */
  fiscalYearEnd?: string;
  main?: RcBesshiMain;
  schedule5: RcSchedule5Row[];
}

/** 수증자 1명의 본표·부표5 모델. 재료가 없으면 `available: false`(throw하지 않는다) */
export function deriveRcBesshi(result: RcBesshiResultLike, recipientIndex: number): RcBesshiModel {
  const echo = result.relatedCorpForm;
  const recipient = result.recipientBreakdown?.[recipientIndex];
  const main = recipient ? rcBesshiMain(recipient) : undefined;
  if (!echo || !recipient || !main || !recipient.relations?.length) return { available: false, schedule5: [] };
  return {
    available: true,
    enterpriseSize: echo.shared.enterpriseSize,
    ...(echo.shared.fiscalYearEndDate ? { fiscalYearEnd: echo.shared.fiscalYearEndDate } : {}),
    main,
    schedule5: rcBesshiSchedule5(echo, recipient),
  };
}

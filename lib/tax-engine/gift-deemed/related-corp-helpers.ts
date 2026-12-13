/**
 * §45의3 일감몰아주기 — 엔진 헬퍼.
 * 분수 정수연산 유틸 + 2모드 간접보유 + §⑩ 과세제외매출.
 * 정책: Math.round 금지(CLAUDE.md 정수연산) · 분수 곱은 BigInt(2^53 초과 방지).
 */
import { safeMultiplyThenDivide } from "../tax-utils";
import type { RcExclusionType, RcIntermediaryCorpItem, RcSalesPartner } from "./types";
import type { FracBig } from "./related-corp-ownership-graph";
import type { OwnershipPath } from "./related-corp-ownership-graph";
import { classifySec18 } from "./related-corp-ownership-graph";
import { enumerateOwnershipPaths } from "./related-corp-ownership-graph";

export type Frac = { numer: number; denom: number };

/** 분수 → 부동소수 (정렬·비교 보조용만. 정확성 직결 연산엔 사용 금지) */
export function toDecimal(f: Frac): number {
  return f.denom === 0 ? 0 : f.numer / f.denom;
}

/** 분수 min — 교차곱 비교 (부동소수 불사용, 양수 분모 가정) */
export function fracMin(a: Frac, b: Frac): Frac {
  return a.numer * b.denom <= b.numer * a.denom ? a : b;
}

/** BigInt 최대공약수 (유클리드). 0 입력 시 1을 돌려 약분을 무해하게 만든다. */
function bigGcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y > 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

/**
 * BigInt 분수 → `Frac`(number) — **약분 후** 내린다.
 *
 * 🔴 이 파일 헤더는 「분수 곱은 BigInt(2^53 초과 방지)」라고 선언하는데, 종전에는 **복원 지점이
 *    곧 손실 지점**이었다. ④ 변환이 비율을 분모 10,000으로 만들어 경유 1개마다 분모가 1e8배씩
 *    커지므로, 경유 3개면 분모 1e24·분자 1.2e23으로 둘 다 안전정수 범위를 벗어난다.
 *    상대오차는 1e-16 수준이지만 최종 floor 경계를 넘겨 **증여의제이익이 1원 과소**가 됐다
 *    (실측: 경유 3개 414,719,999 / 경유 5개 64,799,999).
 *
 * 약분하면 1e24/1e24 같은 분수가 곧바로 작은 정수 쌍으로 줄어 안전범위 안에 들어온다.
 * ⚠️ 「약분하면 언제나 안전하다」는 보증은 아니다 — 서로소 분모가 여럿 겹치면 다시 커질 수
 *    있다. 그래서 `applyTwoFractions`·`computeIndirectRatioBig`처럼 **정확성이 직결되는
 *    연산은 BigInt 경로를 그대로 유지**하고, 이 함수는 경계에서만 쓴다.
 */
export function reduceFracBig(numer: bigint, denom: bigint): Frac {
  const g = bigGcd(numer, denom);
  return { numer: Number(numer / g), denom: Number(denom / g) };
}

/**
 * 분수 max(0, a − b) — 공통분모 정수 뺄셈 (음수 방지, Math.round 없음).
 * 교차곱 분자가 2^53을 넘을 수 있으므로 BigInt로 계산하고, 복원 시 **약분**한다.
 */
export function fracMaxZeroSub(a: Frac, b: Frac): Frac {
  const diff = BigInt(a.numer) * BigInt(b.denom) - BigInt(b.numer) * BigInt(a.denom);
  const commonDenom = BigInt(a.denom) * BigInt(b.denom);
  const numer = diff > 0n ? diff : 0n;
  return reduceFracBig(numer, commonDenom);
}

/**
 * profit × f1 × f2 — 단일 분수 합성 후 floor 1회 (중첩 floor 금지 — P-3).
 * f1.numer·f2.numer 곱이 2^53 초과 가능 → 전 구간 BigInt.
 */
export function applyTwoFractions(profit: number, f1: Frac, f2: Frac): number {
  const num = BigInt(profit) * BigInt(f1.numer) * BigInt(f2.numer);
  const den = BigInt(f1.denom) * BigInt(f2.denom);
  if (den === 0n) return 0;
  return Number(num / den); // BigInt 나눗셈 = floor
}

/**
 * §⑱**1호** 간접출자법인 판정: owners 중 지배주주등(rulingGroupIds) 합산 보유비율 ≥ 30%.
 * 사례: B(갑30+을20=50%≥30 ✓) 포함 / C(갑10%<30 ✗) 제외.
 *
 * ⚠️ 같은 항 **2호**(지배주주등 «및 1호에 해당하는 법인»이 합산 50% 이상 출자)와
 *    **3호**(1·2호 법인과 수혜법인 사이에 하나 이상의 법인이 개재된 경우 그 법인)는
 *    「법인이 법인을 보유하는」 3단 이상 구조라 `RcIntermediaryCorpItem.owners`(개인만)로는
 *    표현할 수 없다 — 계획서의 「다단계 SCOPE_OUT」에 포섭된다.
 *    침묵하지 않도록 `related-corp.ts`가 `sec18ScopeNotice`로 고지한다.
 */
export function isIntermediarySec18(corp: RcIntermediaryCorpItem, rulingGroupIds: string[]): boolean {
  // 지배주주등 보유비율 분수 누적 (BigInt — 분모 곱 누적 안전)
  let accNumer = 0n;
  let accDenom = 1n;
  for (const o of corp.owners) {
    if (!rulingGroupIds.includes(o.individualId)) continue;
    accNumer = accNumer * BigInt(o.ratio.denom) + BigInt(o.ratio.numer) * accDenom;
    accDenom = accDenom * BigInt(o.ratio.denom);
  }
  // accNumer/accDenom ≥ 30/100 ↔ accNumer×100 ≥ 30×accDenom
  return accNumer * 100n >= 30n * accDenom;
}

/**
 * §⑭1호 — 이 매출처가 「제18항에 따른 간접출자법인인 특수관계법인」인가.
 * 폼이 고른 법인주주 id로 간접출자법인 roster를 찾고, §⑱1호 요건을 다시 판정한다
 * (선택만으로 성립시키지 않는다 — 지배주주등 합산 30% 미만이면 §⑱ 간접출자법인이 아니다).
 */
export function isSec18SalesPartner(
  partner: RcSalesPartner,
  intermediaryCorps: RcIntermediaryCorpItem[],
  rulingGroupIds: string[],
): boolean {
  if (!partner.isRelated || !partner.intermediaryCorpShareholderId) return false;
  const idx = intermediaryCorps.findIndex((c) => c.corpShareholderId === partner.intermediaryCorpShareholderId);
  // 「제18항에 따른 간접출자법인」 = ⑱ 1호·2호·3호 중 하나(다층 — `classifySec18`). 깊이-1 입력은 1호뿐이라 구 판정과 같다.
  return idx >= 0 ? classifySec18(intermediaryCorps, rulingGroupIds).sec18[idx] : false;
}

/**
 * 간접보유비율 2모드.
 * - ruling: 모든 간접출자법인 경유 합산 (§⑱ 제한 없음) — 지배주주 판정용.
 * - recipient: §⑱1호 충족 법인 경유만 — 수증자 판정·증여이익용.
 */
export function computeIndirectRatio(
  shareholderId: string,
  intermediaryCorps: RcIntermediaryCorpItem[],
  mode: "ruling" | "recipient",
  rulingGroupIds: string[] = [],
): Frac {
  const { numer, denom } = computeIndirectRatioBig(shareholderId, intermediaryCorps, mode, rulingGroupIds);
  return reduceFracBig(numer, denom);
}

/**
 * 위와 같은 산식의 **BigInt 원본**. 분수를 그대로 곱셈에 쓰는 호출자(§45의5)는 이쪽을 쓴다.
 *
 * 근거는 **분모의 크기**다 — 경유 경로가 2개면 분모 곱이 실측 1e18로 `MAX_SAFE_INTEGER`(≈9.0e15)를
 * 넘는다. 그 구간의 `Number`는 정수 간격이 1보다 커서 왕복이 **보장되지 않는다**.
 *
 * ⚠️ 다만 「지금 값이 틀린다」는 뜻은 아니다 — 2·3경유 × 지분·주식수를 바꿔 **6,534건을 돌려
 * BigInt와 Number 경로의 증여의제이익 차이는 0건**이었다(분자·분모가 같은 배율로 반올림돼
 * 몫이 살아남는다). 즉 이 함수는 **측정된 오차의 수정이 아니라, 안전범위 밖에서 추론하지 않기
 * 위한 예방**이다. `computeIndirectRatio`의 narrowing은 §45의3 기존 동작이라 그대로 둔다(W10 범위).
 */
export function computeIndirectRatioBig(
  shareholderId: string,
  intermediaryCorps: RcIntermediaryCorpItem[],
  mode: "ruling" | "recipient",
  rulingGroupIds: string[] = [],
): { numer: bigint; denom: bigint } {
  return sumIndirectPaths(computeIndirectPaths(shareholderId, intermediaryCorps, mode, rulingGroupIds));
}

/** 한 «출자관계»의 간접보유비율 — 다층 확장 필드(`firstHopIndex`·`corpChain`)는 optional(구 2단계 호출·테스트 호환) */
export type IndirectPath = OwnershipPath;

/**
 * 간접보유비율을 **출자관계(경로)별로** 분해한다 (합산 前).
 *
 * 상증령 §34의3⑬은 증여의제이익을 「**출자관계별로** 각각 구분하여 계산한 금액을 모두 합하여」
 * 계산하라면서 괄호로 「간접보유비율이 1천분의 1 미만인 경우의 해당 출자관계는 제외한다」고
 * 정한다 — 즉 **관계별 값이 남아 있어야** 그 판정을 할 수 있다.
 *
 * 구현은 소유 그래프(`related-corp-ownership-graph.ts`)가 한다 — 깊이-1(구 2단계) 입력의 경로·비율·순서는
 * 종전 구현과 같고, `corpOwners`가 있으면 다층 경로(영 §34의3② 각 단계 직접보유비율의 곱)를 만든다.
 */
export function computeIndirectPaths(
  shareholderId: string,
  intermediaryCorps: RcIntermediaryCorpItem[],
  mode: "ruling" | "recipient",
  rulingGroupIds: string[] = [],
): IndirectPath[] {
  return enumerateOwnershipPaths(shareholderId, intermediaryCorps, mode, rulingGroupIds);
}

/** 출자관계들의 분수 합 (상증령 §34의3② 후단 「둘 이상의 간접출자관계 … 모두 합하여」) */
export function sumIndirectPaths(paths: IndirectPath[]): { numer: bigint; denom: bigint } {
  let accNumer = 0n;
  let accDenom = 1n;
  for (const p of paths) {
    accNumer = accNumer * p.denom + p.numer * accDenom;
    accDenom = accDenom * p.denom;
  }
  return { numer: accNumer, denom: accDenom === 0n ? 1n : accDenom };
}

/**
 * §34의3⑬ — 「간접보유비율이 **1천분의 1 미만**인 경우의 해당 출자관계는 제외한다」.
 *
 * 조문이 「미만」이므로 정확히 1천분의 1(0.1%)인 관계는 **제외되지 않는다**.
 * 이 제외는 **증여의제이익 계산**에만 걸린다 — §⑧의 수증자 판정(직접+간접 합계가 한계보유비율
 * 초과)에는 같은 카브아웃이 없으므로 그쪽은 합산값을 그대로 써야 한다. 두 축을 섞지 말 것.
 */
export function partitionSec13Paths(paths: IndirectPath[]): {
  kept: IndirectPath[];
  excluded: IndirectPath[];
} {
  const kept: IndirectPath[] = [];
  const excluded: IndirectPath[] = [];
  for (const p of paths) {
    // numer/denom < 1/1000  ↔  numer × 1000 < denom
    if (p.numer * 1000n < p.denom) excluded.push(p);
    else kept.push(p);
  }
  return { kept, excluded };
}

/**
 * ⑩ 호를 골라도 **잔여 매출이 남는** 유형 — ⑩3호(수혜법인의 보유비율만큼만 제외)뿐이다.
 * 나머지 9개 호는 매출액 전액이 제외돼 잔여 0이다(`exclusionAmount`의 max).
 */
export const RC_SEC10_PARTIAL_TYPES: readonly string[] = ["sec10_3"];

/**
 * ⑭ 대상 매출처 판정 — **단일 술어**. 영 §34의3⑭ 본문 「제10항 각 호의 어느 하나에 해당하지 아니하는 경우」를
 * 기획재정부 재산세제과-228(⑩3호 차감 후 잔여에 ⑭)에 맞춰 «⑩ 호가 없거나 전부 ⑩3호»로 읽는다.
 * 엔진·⑫ refine·⑧ validate·④ 변환·⑤ 렌더 게이트가 모두 이 함수를 쓴다(3중 패턴 — 따로 정의하면 UI는 통과하고 validate가 막는다).
 */
export function isRcSec14Candidate(p: { isRelated: boolean; exclusionTypes?: readonly string[] }): boolean {
  return p.isRelated && (p.exclusionTypes ?? []).every((t) => RC_SEC10_PARTIAL_TYPES.includes(t));
}

/**
 * §⑩ 각 호의 과세제외 **금액**.
 *
 * 10개 호 중 **3호만** 축소 산식이다 — 「…100분의 50 **미만**인 특수관계법인과 거래한 매출액에
 * **그 특수관계법인에 대한 수혜법인의 주식보유비율을 곱한 금액**」. 바로 위 2호가
 * 「…100분의 50 **이상**인 특수관계법인과 거래한 매출액」(전액)이라 두 호는 명시적으로 대비된다.
 *
 * 종전에는 호를 가리지 않고 전액을 뺐다 — 3호를 고르면 2호와 **한 원도 다르지 않았고**,
 * 곱할 보유비율의 입력칸 자체가 어느 층에도 없었다. 과세제외 과대 → 거래비율·세후영업이익
 * 동시 과소 → 세액 과소.
 *
 * ⚠️ 비율 미입력 시 0을 돌려준다(전액 제외가 아니다). 「자동 안분 fallback 금지」 정책상
 *    실제 관문은 ⑧validate이며, 여기서 전액으로 되돌리면 그 정책이 무력해진다.
 */
function clauseAmount(p: RcSalesPartner, t: RcExclusionType): number {
  // 3호만 「× 수혜법인의 주식보유비율」로 축소된다. 나머지 9개 호는 매출액 전액이다.
  if (t !== "sec10_3") return p.salesAmount;
  const r = p.beneficiaryStakeInPartner;
  if (!r || r.denom <= 0) return 0;
  return safeMultiplyThenDivide(p.salesAmount, r.numer, r.denom);
}

/**
 * 한 매출액의 과세제외금액 — 영 §34의3⑩ 후단 「동시에 해당하는 경우에는 더 큰 금액으로 한다」.
 *
 * ⚠️ 비교는 **축소한 뒤**의 금액으로 한다. 3호를 전액으로 놓고 비교하면 3호가 전액 호를 이기는
 *    일이 생긴다. 실제로 3호의 비율은 §⑩3호 문언상 100분의 50 «미만»이므로, 전액 호가 하나라도
 *    함께 해당하면 언제나 그쪽이 크다 — 그래도 max를 일반형으로 두는 이유는 호별 산정식이
 *    바뀌었을 때 이 함수가 조용히 틀리지 않게 하기 위해서다.
 */
export function exclusionAmount(p: RcSalesPartner): number {
  const types = p.exclusionTypes ?? [];
  let best = 0;
  for (const t of types) best = Math.max(best, clauseAmount(p, t));
  return best;
}

/**
 * `exclusionClausesOf` 정렬용 호 번호 순서(영 §34의3⑩ 1·2·3·4·5·5의2·5의3·6·7·8). `Record`라 호가 늘면 컴파일러가 누락을 잡는다.
 */
const SEC10_CLAUSE_RANK: Record<RcExclusionType, number> = {
  sec10_1: 1,
  sec10_2: 2,
  sec10_3: 3,
  sec10_4: 4,
  sec10_5: 5,
  sec10_5_2: 6,
  sec10_5_3: 7,
  sec10_6: 8,
  sec10_7: 9,
  sec10_8: 10,
};

/**
 * ⑩ 과세제외금액(`exclusionAmount`)을 만든 호 — 별지 제10호의3 부표4 ⑧ 사유용. **금액이 최대인 호 전부**(동액이면 둘 이상),
 * 호 번호 오름차순. 금액 0이면 빈 배열(없는 제외에 호를 붙이지 않는다). `exclusionAmount`와 같은 `clauseAmount`로 비교하므로
 * 3호는 축소한 금액으로 겨룬다. 계산 경로(`exclusionAmount`·⑭)는 건드리지 않는다.
 */
export function exclusionClausesOf(p: RcSalesPartner): RcExclusionType[] {
  const best = exclusionAmount(p);
  if (best <= 0) return [];
  const hit = (p.exclusionTypes ?? []).filter((t) => clauseAmount(p, t) === best);
  return [...new Set(hit)].sort((a, b) => SEC10_CLAUSE_RANK[a] - SEC10_CLAUSE_RANK[b]);
}

/**
 * §⑩ 공통 과세제외매출액.
 * 규칙1: 같은 매출액이 ⑩호 복수 동시해당 → max 금액만 (§⑩ 후단) — `exclusionAmount`가 진다.
 * 규칙2: 서로 다른 매출처 간 합산 (§⑪ 「각각의 매출액을 모두 합하여 계산한다」).
 * 사례: B(⑩1호 3,000M) + E(⑩5호 2,000M) = 5,000M (다른 법인 → 합산).
 *
 * 🔴 종전에는 여기서 행 id를 키로 한 `Map`에 `Math.max`를 걸어 두고 주석이 「§⑩ 후단 구현」을
 *    단언했다. 그러나 행 id는 `crypto.randomUUID()`라 두 행이 같은 키를 가질 수 없고,
 *    `exclusionType`이 스칼라라 한 행이 여러 호에 동시 해당할 수도 없었다 — max의 비교 대상이
 *    **영원히 하나**였다(RC-3-i, 구별력 0). 후단의 단위는 «호»이므로 max는 행 안으로 옮겼고,
 *    행 사이는 §⑪이 명령하는 대로 단순 합산이다.
 *
 * ⚠️ **비특수관계 매출처는 과세제외매출액이 될 수 없다.**
 *    법 §45의3④의 제외는 「**제1항에 따른 매출액**에서 … 제외한다」이고, ①1호가목의 분자는
 *    「특수관계법인에 대한 매출액」이다. 영 §34의3⑩ 10개 호 중 8개(1·2·3·5·5의2·5의3·6·7호)는
 *    문언이 「특수관계법인과 거래한 매출액」이고, 4호는 「자회사·손자회사」, 8호는 「해당 법인」으로
 *    거래상대방을 **구조로** 지칭한다 — 어느 호도 비특수관계 매출처를 대상으로 삼지 않는다.
 *    비특수관계 매출액은 애초에 분자에 없으므로 「제외」할 대상 자체가 없다.
 *
 *    종전에는 `isRelated`를 보지 않아, UI에서 「특수관계법인 → 비특수관계」로 되돌릴 때 행에
 *    남은 stale `exclusionType`이 분자·분모를 동시에 깎았다(화면 어디에도 보이지 않는 값이다).
 *    같은 배열을 도는 형제 두 곳(`related-corp.ts`의 `relatedSales` 필터·§⑭3호 루프)은 전부
 *    `isRelated`를 보는데 이 함수만 빠져 있었다.
 */
export function computeCommonExclusion(salesPartners: RcSalesPartner[]): number {
  let total = 0;
  for (const p of salesPartners) {
    if (!p.isRelated) continue;
    total += exclusionAmount(p);
  }
  return total;
}

/**
 * §34의3⑮1호 — 수혜법인으로부터 받은 배당소득의 공제액.
 *
 * 조문 계산식 verbatim:
 *   배당소득 × 제13항에 따라 계산한 **직접** 출자관계의 증여의제이익
 *   ÷ (수혜법인의 사업연도 말일 배당가능이익 × 지배주주등의 수혜법인에 대한 **직접보유비율**)
 *
 * ⚠️ 분모가 0이면(배당가능이익 미입력·직접보유비율 0) 조문의 산식이 정의되지 않는다.
 *    여기서는 0을 돌려주고, 실제 관문은 ⑧validate가 진다 — 「자동 안분 fallback 금지」 정책상
 *    배당소득이 있는데 배당가능이익이 없는 입력은 **차단**되어야지 조용히 0으로 넘어가면 안 된다.
 */
export function computeSec15Clause1(
  dividendIncome: number,
  directGain: number,
  distributableProfit: number,
  directRatio: Frac,
): number {
  if (dividendIncome <= 0 || directGain <= 0) return 0;
  if (distributableProfit <= 0 || directRatio.numer <= 0 || directRatio.denom <= 0) return 0;
  // floor( 배당소득 × 직접이익 × r.denom / (배당가능이익 × r.numer) )
  const numer = BigInt(dividendIncome) * BigInt(directGain) * BigInt(directRatio.denom);
  const denom = BigInt(distributableProfit) * BigInt(directRatio.numer);
  return Number(numer / denom);
}

/**
 * §34의3⑮2호 — 간접출자법인으로부터 받은 배당소득의 공제액.
 *
 * 조문 계산식 verbatim:
 *   배당소득 × 제13항에 따라 계산한 **간접** 출자관계의 증여의제이익
 *   ÷ ([간접출자법인의 사업연도 말일 배당가능이익
 *        + (수혜법인의 사업연도 말일 배당가능이익 × 간접출자법인의 수혜법인에 대한 주식보유비율)]
 *      × 지배주주등의 간접출자법인에 대한 **직접보유비율**)
 *
 * 1호와 **분모가 완전히 다르다** — 간접출자법인 자신의 배당가능이익에 수혜법인 몫을 더한 뒤
 * 그 법인에 대한 직접보유비율을 곱한다. 1호 헬퍼를 돌려쓰면 조용히 틀린다.
 */
export function computeSec15Clause2(
  dividendIncome: number,
  indirectPathGain: number,
  corpDistributableProfit: number,
  beneficiaryDistributableProfit: number,
  /** 「간접출자법인의 수혜법인에 대한 주식보유비율」 — 다층에서는 직·간접 경로합(`FracBig`), 깊이-1은 직접 지분 */
  corpStakeInBeneficiary: Frac | FracBig,
  ownerStakeInCorp: Frac,
): number {
  if (dividendIncome <= 0 || indirectPathGain <= 0) return 0;
  if (ownerStakeInCorp.numer <= 0 || ownerStakeInCorp.denom <= 0) return 0;
  const sDenom = BigInt(corpStakeInBeneficiary.denom);
  const sNumer = BigInt(corpStakeInBeneficiary.numer);
  if (sDenom <= 0n) return 0;
  // 대괄호 안 = (D_corp × s.denom + D_ben × s.numer) / s.denom
  const bracketNumer = BigInt(corpDistributableProfit) * sDenom + BigInt(beneficiaryDistributableProfit) * sNumer;
  if (bracketNumer <= 0n) return 0;
  // 분모 = bracketNumer / s.denom × p.numer / p.denom
  // 값 = 배당소득 × 간접이익 × s.denom × p.denom / (bracketNumer × p.numer)
  const numer =
    BigInt(dividendIncome) *
    BigInt(indirectPathGain) *
    sDenom *
    BigInt(ownerStakeInCorp.denom);
  const denom = bracketNumer * BigInt(ownerStakeInCorp.numer);
  return Number(numer / denom);
}

/**
 * 한계보유비율 차감분을 **출자관계별로** 배분한다 — §34의3⑬ 후단 verbatim:
 * 「… 간접보유비율이 있는 경우에는 해당 간접보유비율에서 각 한계보유비율 … 을 먼저 빼고
 *   **간접출자관계가 두 개 이상인 경우에는 각각의 간접보유비율 중 작은 것에서부터 뺀다**」.
 *
 * ⚠️ 이 분해는 **§⑮2호 전용**이다. 호출부(단계7)의 `indirectOver`·`remaining`은 종전
 *    합산 경로를 그대로 둔다 — 관계별 이익을 각각 floor한 뒤 더하면 합산 후 1회 floor와
 *    최대 (관계수−1)원 어긋나므로, 배당이 없을 때의 결과를 바꾸지 않기 위해서다.
 *    두 경로가 **같은 분수**임은 anchor [S15-SPLIT]이 고정한다(드리프트 방지).
 */
export function splitIndirectOverByPath(
  paths: IndirectPath[],
  ownershipDeduction: Frac,
): { overs: { corpShareholderId: string; over: Frac }[]; remaining: Frac } {
  // 작은 것부터 (교차곱 비교 — 부동소수 불사용)
  const sorted = [...paths].sort((a, b) => {
    const l = a.numer * b.denom;
    const r = b.numer * a.denom;
    return l < r ? -1 : l > r ? 1 : 0;
  });
  let remNumer = BigInt(ownershipDeduction.numer);
  let remDenom = BigInt(ownershipDeduction.denom);
  const overs: { corpShareholderId: string; over: Frac }[] = [];
  for (const p of sorted) {
    if (remNumer <= 0n) {
      overs.push({ corpShareholderId: p.corpShareholderId, over: reduceFracBig(p.numer, p.denom) });
      continue;
    }
    // p − rem (공통분모 교차곱)
    const diff = p.numer * remDenom - remNumer * p.denom;
    const common = p.denom * remDenom;
    if (diff <= 0n) {
      // 이 관계는 전부 차감에 쓰인다 → over 0, 잔여 = rem − p
      overs.push({ corpShareholderId: p.corpShareholderId, over: { numer: 0, denom: 1 } });
      remNumer = remNumer * p.denom - p.numer * remDenom;
      remDenom = common;
    } else {
      overs.push({ corpShareholderId: p.corpShareholderId, over: reduceFracBig(diff, common) });
      remNumer = 0n;
      remDenom = 1n;
    }
  }
  return { overs, remaining: reduceFracBig(remNumer > 0n ? remNumer : 0n, remDenom) };
}

/**
 * §45의3 일감몰아주기 — **소유 그래프**(개인 → 법인 → … → 수혜법인) 단일 소스.
 *
 * 노드 = `RelatedCorpInput.intermediaryCorps[]`의 한 행(**키 = 배열 인덱스**). 엣지는 「보유자 → 피보유 법인」:
 *   · 개인 i가 노드 N을 보유 = `N.owners[i]`
 *   · 법인 M이 노드 N을 보유 = `N.corpOwners[M]`   (다층 확장 — 없으면 깊이-1 = 구 2단계 입력)
 *   · 노드 N이 수혜법인을 보유 = `N.stakeInBeneficiary`
 *
 * 구 헬퍼(`computeIndirectPaths` 등)와의 호환(회귀 기준):
 *   · 깊이-1 그래프의 경로는 「개인→법인→수혜법인」 법인당 1개이고, 비율은 `owner.ratio × stake`의 **미약분** 곱이며
 *     순회 순서도 배열 순서다(구 `for (const corp of corps)`와 같다).
 *   · 노드를 인덱스로 구분하므로 같은 `corpShareholderId`가 두 행이어도 별개 노드다(⑧/⑫가 막는 입력이지만
 *     엔진의 기존 동작 — 경로 배가 — 을 그대로 보존한다). `corpOwners.corpId` 해소만 «첫 일치 행»(구 `find`와 동일).
 *
 * ⚠️ 이 파일은 `Number` 비율을 만들지 않는다 — 경로 곱은 4~5단계에서 분모가 1e16~1e20이라
 *    `Number.MAX_SAFE_INTEGER`를 넘는다(계획서 §4 M-8). 전 구간 BigInt 분수(`FracBig`)이고 `Number`로 내리는 곳은
 *    표시용 `toNumberFrac`뿐이다.
 */
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import type { RcIntermediaryCorpItem } from "./types";
import type { RcGraphError } from "./related-corp-sec14-types";

export type FracBig = { numer: bigint; denom: bigint };
export type NumFrac = { numer: number; denom: number };

/** 경로·노드 상한 — 설계 기본값(계획서 V-15). ⑧/⑫가 이 값으로 차단한다 */
export const RC_GRAPH_MAX_NODES = 20;
export const RC_GRAPH_MAX_PATHS = 200;
/** 엔진 안전 상한 — ⑧/⑫를 거치지 않은 입력이 지수 폭발을 일으키지 않게 한다 */
const ENGINE_PATH_CAP = 10_000;

/** 한 «출자관계»(개인에서 수혜법인까지의 법인 사슬 1개)의 간접보유비율 */
export interface OwnershipPath {
  /** 사슬 첫 법인(= 개인이 직접 보유한 법인)의 id — 구 필드 */
  corpShareholderId: string;
  numer: bigint;
  denom: bigint;
  /** 사슬 첫 법인의 노드 인덱스 — ⑮2호가 «개인이 직접 보유한 법인» 단위로 묶는 키 */
  firstHopIndex?: number;
  /** 사슬의 노드 인덱스(개인 쪽 → 수혜법인 쪽) */
  corpChain?: number[];
}

// ── BigInt 분수 ──────────────────────────────────────────────────────────────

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

export function reduceBig(numer: bigint, denom: bigint): FracBig {
  const g = bigGcd(numer, denom);
  return { numer: numer / g, denom: denom / g };
}

export const toBig = (f: NumFrac | FracBig): FracBig => ({ numer: BigInt(f.numer), denom: BigInt(f.denom) });

/** 분수 합(약분) — 구 `sumIndirectPaths`의 분모 곱 누적을 매 단계 약분으로 바꿨다(결과 분수 동일, 크기만 작다) */
export function sumFracsBig(fs: FracBig[]): FracBig {
  let n = 0n;
  let d = 1n;
  for (const f of fs) {
    n = n * f.denom + f.numer * d;
    d = d * f.denom;
    const r = reduceBig(n, d);
    n = r.numer;
    d = r.denom;
  }
  return { numer: n, denom: d === 0n ? 1n : d };
}

/** 분수 min — 교차곱 비교(양수 분모 가정), 같으면 a (구 `fracMin`과 같은 규칙) */
export function fracMinBig(a: FracBig, b: FracBig): FracBig {
  return a.numer * b.denom <= b.numer * a.denom ? a : b;
}

/** 분수 max(0, a − b) — 교차곱, 약분 */
export function fracMaxZeroSubBig(a: FracBig, b: FracBig): FracBig {
  const diff = a.numer * b.denom - b.numer * a.denom;
  return reduceBig(diff > 0n ? diff : 0n, a.denom * b.denom);
}

/** profit × f1 × f2 — 단일 분수 합성 후 BigInt 나눗셈 1회(구 `applyTwoFractions`와 같은 의미: 분모 0 → 0) */
export function applyTwoFractionsBig(profit: number, f1: NumFrac | FracBig, f2: NumFrac | FracBig): number {
  const a = toBig(f1);
  const b = toBig(f2);
  const num = BigInt(profit) * a.numer * b.numer;
  const den = a.denom * b.denom;
  if (den === 0n) return 0;
  return Number(num / den);
}

/**
 * 표시 전용 `Number` 분수. 약분 후 안전정수 범위면 그대로, 넘으면 분모 10^12 고정 내림값이다.
 * ⚠️ 세액 경로에 쓰지 않는다(echo 전용).
 */
export function toNumberFrac(f: FracBig): NumFrac {
  const r = reduceBig(f.numer, f.denom);
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  if (r.numer <= max && r.denom <= max) return { numer: Number(r.numer), denom: Number(r.denom) };
  return { numer: Number((r.numer * 10n ** 12n) / r.denom), denom: 1_000_000_000_000 };
}

// ── 그래프 기본 ─────────────────────────────────────────────────────────────

/** id → «첫 일치» 노드 인덱스 (구 `find`와 같은 규칙) */
function firstIndexById(nodes: RcIntermediaryCorpItem[]): Map<string, number> {
  const m = new Map<string, number>();
  nodes.forEach((n, i) => {
    if (!m.has(n.corpShareholderId)) m.set(n.corpShareholderId, i);
  });
  return m;
}

interface Edge {
  to: number;
  ratio: NumFrac;
}

/** 보유자 인덱스 → (그 법인이 보유한 노드, 보유비율) 목록 — `corpOwners`의 역방향 색인 */
function downstreamEdges(nodes: RcIntermediaryCorpItem[]): Edge[][] {
  const byId = firstIndexById(nodes);
  const downs: Edge[][] = nodes.map(() => []);
  nodes.forEach((node, j) => {
    for (const co of node.corpOwners ?? []) {
      const i = byId.get(co.corpId);
      if (i === undefined) continue; // 고아 참조 — ⑧/⑫가 막는다(G-2), 엔진은 무시
      downs[i].push({ to: j, ratio: co.ratio });
    }
  });
  return downs;
}

/** 수혜법인으로 이어지는 «끝» 노드인가 — 직접 지분이 있거나(구 2단계 입력의 0% 행 포함) 하위 노드가 없을 때 */
const isTerminal = (node: RcIntermediaryCorpItem, downs: Edge[]): boolean =>
  node.stakeInBeneficiary.numer > 0 || downs.length === 0;

function cycleError(nodes: RcIntermediaryCorpItem[], chain: number[], next: number): TaxCalculationError {
  return new TaxCalculationError(
    TaxErrorCode.INVALID_INPUT,
    `간접출자법인 소유 구조에 순환 보유가 있습니다 (노드 인덱스 ${[...chain, next].join("→")}) — 상증령 §34의3②의 간접출자관계는 개인과 법인 사이에 법인이 개재되는 한 방향 구조여야 합니다`,
    { code: "G-1", nodeIndexes: [...chain, next] },
  );
}

// ── ⑱ 분류 (상증령 §34의3⑱ 1·2·3호) ─────────────────────────────────────────

export interface Sec18Class {
  c1: boolean[];
  c2: boolean[];
  c3: boolean[];
  /** ⑱ 간접출자법인(1·2·3호 중 하나) */
  sec18: boolean[];
  /** 1호 판정 근거 — 지배주주등의 직접 출자 합 */
  basis1: FracBig[];
  /** 2호 판정 근거 — 지배주주등 + 1호 법인의 출자 합 */
  basis2: FracBig[];
}

function accumulate(acc: FracBig, r: NumFrac): FracBig {
  return { numer: acc.numer * BigInt(r.denom) + BigInt(r.numer) * acc.denom, denom: acc.denom * BigInt(r.denom) };
}

/**
 * ⑱ 분류. 「출자」는 직접 출자로 읽는다(1호는 구 `isIntermediarySec18`과 같은 읽기 — 회귀 안전).
 *   1호  지배주주등이 발행주식총수등의 100분의 30 이상을 출자하고 있는 법인
 *   2호  지배주주등 및 제1호에 해당하는 법인이 발행주식총수등의 100분의 50 이상을 출자하고 있는 법인
 *   3호  제1호 및 제2호의 법인과 수혜법인 사이에 주식등의 보유를 통하여 하나 이상의 법인이 개재되어 있는 경우에는 해당 법인
 * `corpOwners`가 없는 구 입력은 2호가 1호의 부분집합이고 3호가 공집합이라 분류 = 1호뿐이다.
 */
export function classifySec18(nodes: RcIntermediaryCorpItem[], rulingGroupIds: string[]): Sec18Class {
  const n = nodes.length;
  const byId = firstIndexById(nodes);
  const downs = downstreamEdges(nodes);

  const basis1: FracBig[] = nodes.map((node) => {
    let acc: FracBig = { numer: 0n, denom: 1n };
    for (const o of node.owners) if (rulingGroupIds.includes(o.individualId)) acc = accumulate(acc, o.ratio);
    return acc;
  });
  const c1 = basis1.map((b) => b.numer * 100n >= 30n * b.denom);

  const basis2: FracBig[] = nodes.map((node, i) => {
    let acc = basis1[i];
    for (const co of node.corpOwners ?? []) {
      const j = byId.get(co.corpId);
      if (j !== undefined && c1[j]) acc = accumulate(acc, co.ratio);
    }
    return acc;
  });
  const c2 = basis2.map((b) => b.numer * 100n >= 50n * b.denom);

  // 3호 — 1·2호 법인의 후손 중 수혜법인으로 이어지는 법인
  const reachesA: (boolean | undefined)[] = new Array(n).fill(undefined);
  const visiting = new Set<number>();
  const reaches = (i: number): boolean => {
    const memo = reachesA[i];
    if (memo !== undefined) return memo;
    if (visiting.has(i)) return false;
    visiting.add(i);
    // «수혜법인으로 이어지는가» — 직접 지분이 있거나 이어지는 하위 법인이 있을 때(구 2단계의 0% 행은 경로 열거에서만 «끝»으로 취급)
    const r = nodes[i].stakeInBeneficiary.numer > 0 || downs[i].some((e) => reaches(e.to));
    visiting.delete(i);
    reachesA[i] = r;
    return r;
  };
  const c3: boolean[] = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    if (!c1[i] && !c2[i]) continue;
    const seen = new Set<number>([i]);
    const stack = downs[i].map((e) => e.to);
    while (stack.length > 0) {
      const k = stack.pop() as number;
      if (seen.has(k)) continue;
      seen.add(k);
      if (reaches(k)) c3[k] = true;
      for (const e of downs[k]) stack.push(e.to);
    }
  }
  const sec18 = nodes.map((_, i) => c1[i] || c2[i] || c3[i]);
  return { c1, c2, c3, sec18, basis1, basis2 };
}

// ── 경로 열거 ────────────────────────────────────────────────────────────────

/**
 * 개인 → 수혜법인 간접출자관계(경로) 전수. 비율 = 각 단계 직접보유비율의 곱(영 §34의3②).
 *   · "ruling"   — 모든 간접출자관계(§34의3① 지배주주 표시 판정·§45의5). ⑱ 불문.
 *   · "recipient"— 사슬의 **모든 법인이 ⑱ 간접출자법인**인 경로만(⑧ 수증자 판정·이익). 계획서 V-11.
 */
export function enumerateOwnershipPaths(
  personId: string,
  nodes: RcIntermediaryCorpItem[],
  mode: "ruling" | "recipient",
  rulingGroupIds: string[] = [],
): OwnershipPath[] {
  const downs = downstreamEdges(nodes);
  const cls = mode === "recipient" ? classifySec18(nodes, rulingGroupIds) : undefined;
  const out: OwnershipPath[] = [];

  const walk = (idx: number, numer: bigint, denom: bigint, chain: number[]): void => {
    const node = nodes[idx];
    if (isTerminal(node, downs[idx])) {
      out.push({
        corpShareholderId: nodes[chain[0]].corpShareholderId,
        numer: numer * BigInt(node.stakeInBeneficiary.numer),
        denom: denom * BigInt(node.stakeInBeneficiary.denom),
        firstHopIndex: chain[0],
        corpChain: [...chain],
      });
      if (out.length > ENGINE_PATH_CAP) throw tooManyPaths(personId);
    }
    for (const e of downs[idx]) {
      if (chain.includes(e.to)) throw cycleError(nodes, chain, e.to);
      if (cls && !cls.sec18[e.to]) continue;
      walk(e.to, numer * BigInt(e.ratio.numer), denom * BigInt(e.ratio.denom), [...chain, e.to]);
    }
  };

  nodes.forEach((node, i) => {
    if (cls && !cls.sec18[i]) return;
    const owner = node.owners.find((o) => o.individualId === personId);
    if (!owner) return;
    walk(i, BigInt(owner.ratio.numer), BigInt(owner.ratio.denom), [i]);
  });
  return out;
}

function tooManyPaths(personId: string): TaxCalculationError {
  return new TaxCalculationError(
    TaxErrorCode.INVALID_INPUT,
    `간접출자관계 경로가 너무 많습니다 (${ENGINE_PATH_CAP}개 초과) — 소유 구조를 줄여 입력하세요`,
    { code: "G-7", personId },
  );
}

/** 경로 비율 합(⑬ 전) — 약분된 BigInt 분수 */
export function sumPathRatios(paths: OwnershipPath[]): FracBig {
  return sumFracsBig(paths.map((p) => ({ numer: p.numer, denom: p.denom })));
}

/**
 * 노드 N의 «수혜법인에 대한 주식보유비율» — 법 §45의3① 정의어(직접 또는 간접): N→…→수혜법인 경로 곱의 합.
 * ⑮2호 분모 「간접출자법인의 수혜법인에 대한 주식보유비율」이다. 깊이-1은 `stakeInBeneficiary` 그대로.
 */
export function holdingInBeneficiary(nodeIndex: number, nodes: RcIntermediaryCorpItem[]): FracBig {
  const downs = downstreamEdges(nodes);
  const walk = (idx: number, trail: number[]): FracBig => {
    const node = nodes[idx];
    const parts: FracBig[] = [];
    if (node.stakeInBeneficiary.numer > 0) parts.push(toBig(node.stakeInBeneficiary));
    for (const e of downs[idx]) {
      if (trail.includes(e.to)) throw cycleError(nodes, trail, e.to);
      const sub = walk(e.to, [...trail, e.to]);
      parts.push({ numer: sub.numer * BigInt(e.ratio.numer), denom: sub.denom * BigInt(e.ratio.denom) });
    }
    return sumFracsBig(parts);
  };
  return walk(nodeIndex, [nodeIndex]);
}

/** 한계보유비율 차감분을 경로별로 배분 — 영 §34의3⑬ 후단 「각각의 간접보유비율 중 작은 것에서부터 뺀다」 (BigInt) */
export function splitOversBig(
  paths: OwnershipPath[],
  ded: FracBig,
): { overs: { path: OwnershipPath; over: FracBig }[]; remaining: FracBig } {
  const sorted = [...paths].sort((a, b) => {
    const l = a.numer * b.denom;
    const r = b.numer * a.denom;
    return l < r ? -1 : l > r ? 1 : 0;
  });
  let rem = ded;
  const overs: { path: OwnershipPath; over: FracBig }[] = [];
  for (const p of sorted) {
    if (rem.numer <= 0n) {
      overs.push({ path: p, over: reduceBig(p.numer, p.denom) });
      continue;
    }
    const diff = p.numer * rem.denom - rem.numer * p.denom;
    const common = p.denom * rem.denom;
    if (diff <= 0n) {
      overs.push({ path: p, over: { numer: 0n, denom: 1n } });
      rem = reduceBig(rem.numer * p.denom - p.numer * rem.denom, common);
    } else {
      overs.push({ path: p, over: reduceBig(diff, common) });
      rem = { numer: 0n, denom: 1n };
    }
  }
  return { overs, remaining: rem.numer > 0n ? reduceBig(rem.numer, rem.denom) : { numer: 0n, denom: 1n } };
}

// ── 입력 검증 (⑧·⑫ 공용) ────────────────────────────────────────────────────

const pctOf = (r: NumFrac): number => (r.denom > 0 ? (r.numer / r.denom) * 100 : 0);

/**
 * 소유 그래프 정합 검사 — **첫 오류만** 돌려준다. 문구는 `formatGraphError`(⑧·⑫ 공용)가 만든다.
 * 순서: G-5(보유자 없음) → G-6(상위 전용 법인 규칙) → G-2(고아 참조) → G-3(합계>100%) → G-1(순환) → G-4(수혜법인에 안 이어짐) → G-7(상한).
 * 직접 주주 노드의 지분 일치(RC-L)·같은 법인 중복 행 합계(RC-3-f)는 기존 ⑧·⑫ 코드가 그대로 맡는다.
 */
export function validateOwnershipGraph(
  nodes: RcIntermediaryCorpItem[],
  shareholders: { id: string; isCorporate: boolean }[],
): RcGraphError | null {
  const corpRowIds = new Set(shareholders.filter((s) => s.isCorporate).map((s) => s.id));
  const byId = firstIndexById(nodes);

  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].owners.length === 0 && (nodes[i].corpOwners ?? []).length === 0) return { code: "G-5", nodeIndexes: [i] };
  }
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!corpRowIds.has(n.corpShareholderId) && (n.stakeInBeneficiary.numer > 0 || !(n.name ?? "").trim()))
      return { code: "G-6", nodeIndexes: [i] };
  }
  for (let i = 0; i < nodes.length; i++) {
    const cos = nodes[i].corpOwners ?? [];
    for (let m = 0; m < cos.length; m++) {
      if (!byId.has(cos[m].corpId)) return { code: "G-2", nodeIndexes: [i], detail: { ownerIndex: m } };
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    const individualPct = nodes[i].owners.reduce((s, o) => s + pctOf(o.ratio), 0);
    const corpPct = (nodes[i].corpOwners ?? []).reduce((s, o) => s + pctOf(o.ratio), 0);
    const sumPct = individualPct + corpPct;
    if (sumPct > 100.0001) return { code: "G-3", nodeIndexes: [i], detail: { sumPct, individualPct, corpPct } };
  }

  // G-1 순환 — Kahn(보유자 → 피보유 법인 엣지). 남는 노드가 순환에 걸린 노드다.
  const downs = downstreamEdges(nodes);
  const indeg = nodes.map(() => 0);
  downs.forEach((es) => es.forEach((e) => (indeg[e.to] += 1)));
  const queue = indeg.map((d, i) => (d === 0 ? i : -1)).filter((i) => i >= 0);
  let visited = 0;
  while (queue.length > 0) {
    const i = queue.shift() as number;
    visited += 1;
    for (const e of downs[i]) {
      indeg[e.to] -= 1;
      if (indeg[e.to] === 0) queue.push(e.to);
    }
  }
  if (visited < nodes.length) {
    const rest = indeg.map((d, i) => (d > 0 ? i : -1)).filter((i) => i >= 0);
    return { code: "G-1", nodeIndexes: rest };
  }

  // G-4 수혜법인에 이어지지 않는 노드 — 직접 지분이 없고 하위 노드도 없는(또는 하위가 모두 막다른) 노드
  const reach: (boolean | undefined)[] = new Array(nodes.length).fill(undefined);
  const reaches = (i: number): boolean => {
    const memo = reach[i];
    if (memo !== undefined) return memo;
    const r = nodes[i].stakeInBeneficiary.numer > 0 || downs[i].some((e) => reaches(e.to));
    reach[i] = r;
    return r;
  };
  for (let i = 0; i < nodes.length; i++) if (!reaches(i)) return { code: "G-4", nodeIndexes: [i] };

  if (nodes.length > RC_GRAPH_MAX_NODES)
    return { code: "G-7", nodeIndexes: [], detail: { count: nodes.length, limit: RC_GRAPH_MAX_NODES } };
  const persons = new Set(nodes.flatMap((n) => n.owners.map((o) => o.individualId)));
  for (const p of persons) {
    let count: number;
    try {
      count = enumerateOwnershipPaths(p, nodes, "ruling").length;
    } catch (e) {
      if (e instanceof TaxCalculationError && e.details?.code === "G-7") count = ENGINE_PATH_CAP + 1;
      else throw e;
    }
    if (count > RC_GRAPH_MAX_PATHS) return { code: "G-7", nodeIndexes: [], detail: { count, limit: RC_GRAPH_MAX_PATHS } };
  }
  return null;
}

/**
 * §45의4 사업기회 — 수혜법인 **주주 명부**에서 비율을 계산한다 (별지 제10호의4서식 부표1·부표2).
 *
 * 계산은 §45의3 소유 그래프(`related-corp-ownership-graph.ts`)를 그대로 쓴다 — 개인 → 법인 → … → 수혜법인 출자관계마다
 * 각 단계 직접보유비율을 곱하고(영 §34의3②), 둘 이상이면 모두 합한다. §45의3 「수증자 판정」용 `"recipient"` 모드가 아니라
 * 모든 간접출자관계를 합산하는 `"ruling"` 모드다 — 서식 부표2가 법인주주 경유분을 전부 적고 ㉑ 간접보유비율에 그 합계를 쓴다.
 *
 * - 지배주주등 합계(법 §45의4① 「지배주주와 그 친족의 주식보유비율」) = 「본인」·「친족」으로 입력한 개인의 직접 + 간접 합
 * - 수증자 = 그중 1인 — 직접 · 간접 · 합계
 * - 지배주주 판정(영 §34의3①)은 **표시·확인용**이다. 입력한 「본인」과 다르면 확인 필요로만 알린다(세액 경로는 입력한 관계).
 *
 * ⚠️ 비율은 `Number` 분수로 엔진에 간다. 소유 구조가 깊어 약분한 분모가 안전정수 범위(numer×100)를 넘으면 비율을
 *    정확히 나타낼 수 없으므로 막는다(근사하지 않는다).
 */
import { formatGraphError } from "./related-corp-graph-errors";
import type { BoRosterEcho } from "./types";
import type { BoRoster } from "./gift-deemed-input-phase3";
import type { BusinessOpportunityInput } from "./gift-deemed-input-phase3";
import { TaxCalculationError } from "../tax-errors";
import { TaxErrorCode } from "../tax-errors";
import type { FracBig } from "./related-corp-ownership-graph";
import type { OwnershipPath } from "./related-corp-ownership-graph";
import { enumerateOwnershipPaths } from "./related-corp-ownership-graph";
import { reduceBig } from "./related-corp-ownership-graph";
import { sumFracsBig } from "./related-corp-ownership-graph";
import { sumPathRatios } from "./related-corp-ownership-graph";
import { validateOwnershipGraph } from "./related-corp-ownership-graph";

const ZERO: FracBig = { numer: 0n, denom: 1n };
const ONE: FracBig = { numer: 1n, denom: 1n };
/** 분자 × 100(30% 판정)이 `Number.MAX_SAFE_INTEGER`를 넘지 않는 분모 상한 */
const MAX_EXACT_DENOM = 90_000_000_000_000n;

type Roster = BoRoster;

const bigOf = (f: { numer: number; denom: number }): FracBig => reduceBig(BigInt(f.numer), BigInt(f.denom > 0 ? f.denom : 1));
const lessThan = (a: FracBig, b: FracBig): boolean => a.numer * b.denom < b.numer * a.denom;
const equal = (a: FracBig, b: FracBig): boolean => a.numer * b.denom === b.numer * a.denom;

function exactFrac(f: FracBig): { numer: number; denom: number } | null {
  const r = reduceBig(f.numer, f.denom);
  return r.denom <= MAX_EXACT_DENOM ? { numer: Number(r.numer), denom: Number(r.denom) } : null;
}

const nodeName = (roster: Roster, i: number): string => {
  const n = roster.intermediaryCorps[i];
  const own = roster.shareholders.find((s) => s.id === n.corpShareholderId)?.name.trim();
  return own || (n.name ?? "").trim() || "(이름 없음)";
};

interface PersonCalc {
  id: string;
  name: string;
  relation: "self" | "relative" | "other";
  direct: FracBig;
  indirect: FracBig;
  total: FracBig;
  paths: OwnershipPath[];
}

function personCalcs(roster: Roster): PersonCalc[] {
  return roster.shareholders
    .filter((s) => !s.isCorporate)
    .map((s) => {
      const direct = bigOf(s.directRatio);
      const paths = enumerateOwnershipPaths(s.id, roster.intermediaryCorps, "ruling");
      const indirect = paths.length > 0 ? sumPathRatios(paths) : ZERO;
      return { id: s.id, name: s.name.trim(), relation: s.relation, direct, indirect, total: sumFracsBig([direct, indirect]), paths };
    });
}

/**
 * 명부 입력 오류 문구 — 없으면 null. ⑧(클라이언트)·⑫(서버 Zod)가 **같은 함수**를 쓴다.
 * 빈 칸·미선택(폼에서만 보이는 값)은 ⑧이 먼저 막고, 여기는 값 자체의 정합만 본다.
 */
export function boRosterIssue(roster: Roster): string | null {
  const { shareholders, intermediaryCorps } = roster;
  if (shareholders.length === 0) return "주주 명부에 수혜법인의 주주를 입력하세요";
  const individuals = shareholders.filter((s) => !s.isCorporate);
  const selfCount = individuals.filter((s) => s.relation === "self").length;
  if (selfCount !== 1) return `지배주주(본인)는 개인 주주 중 한 명이어야 합니다 (현재 ${selfCount}명)`;
  const donee = individuals.find((s) => s.id === roster.doneeId);
  if (!donee) return "수증자를 지배주주 또는 친족인 개인 주주 중에서 선택하세요";
  if (donee.relation === "other") return "수증자는 지배주주 또는 친족이어야 합니다 (법 §45의4① 지배주주등)";

  const directSum = shareholders.reduce((acc, s) => sumFracsBig([acc, bigOf(s.directRatio)]), ZERO);
  if (lessThan(ONE, directSum)) return "주주의 직접지분율 합계가 100%를 넘습니다";

  const individualIds = new Set(individuals.map((s) => s.id));
  for (const [i, n] of intermediaryCorps.entries()) {
    for (const o of n.owners) {
      if (!individualIds.has(o.individualId)) return `${i + 1}번째 간접출자법인 「${nodeName(roster, i)}」의 소유주가 명부의 개인 주주가 아닙니다`;
    }
  }
  // 같은 값을 두 곳에서 받는다 — 법인주주의 직접지분과 간접출자법인의 수혜법인 지분율(§45의3 RC-L·RC-3-f와 같은 규칙)
  const stakeByCorp = new Map<string, FracBig>();
  for (const n of intermediaryCorps) {
    if (!shareholders.some((s) => s.id === n.corpShareholderId && s.isCorporate)) continue;
    stakeByCorp.set(n.corpShareholderId, sumFracsBig([stakeByCorp.get(n.corpShareholderId) ?? ZERO, bigOf(n.stakeInBeneficiary)]));
  }
  for (const [id, stake] of stakeByCorp) {
    const holder = shareholders.find((s) => s.id === id);
    if (holder && !equal(stake, bigOf(holder.directRatio)))
      return `「${holder.name.trim() || "법인주주"}」의 간접출자법인 수혜법인 지분율 합계가 주주의 직접지분과 다릅니다 — 같아야 합니다`;
  }
  const graphError = validateOwnershipGraph(intermediaryCorps, shareholders);
  if (graphError) return formatGraphError(graphError, (i) => `${i + 1}번째 간접출자법인 「${nodeName(roster, i)}」`);

  const calcs = personCalcs(roster);
  const group = calcs.filter((p) => p.relation !== "other").reduce((acc, p) => sumFracsBig([acc, p.total]), ZERO);
  if (lessThan(ONE, group)) return "지배주주등의 직접·간접 보유비율 합계가 100%를 넘습니다 — 소유 구조의 지분율을 확인하세요";
  for (const p of calcs.filter((c) => c.id === roster.doneeId || c.relation !== "other")) {
    if (!exactFrac(p.total) || !exactFrac(p.indirect)) return "소유 구조가 깊어 보유비율을 정확한 분수로 나타낼 수 없습니다 — 구조를 줄이거나 지분율의 소수 자릿수를 줄이세요";
  }
  if (!exactFrac(group)) return "소유 구조가 깊어 지배주주등 합계 비율을 정확한 분수로 나타낼 수 없습니다 — 구조를 줄이거나 지분율의 소수 자릿수를 줄이세요";
  return null;
}

/** 영 §34의3① — 직접보유비율이 가장 큰 주주가 개인이면 그 개인, 법인이면 그 법인을 거쳐 가진 개인 중 직접·간접 합이 가장 큰 개인. 동률이면 판정 불가(null) */
function statuteController(roster: Roster, calcs: PersonCalc[]): string | null {
  let top: typeof roster.shareholders = [];
  let max = ZERO;
  for (const s of roster.shareholders) {
    const d = bigOf(s.directRatio);
    if (top.length === 0 || lessThan(max, d)) {
      top = [s];
      max = d;
    } else if (equal(max, d)) top.push(s);
  }
  if (top.length !== 1) return null;
  const holder = top[0];
  if (!holder.isCorporate) return holder.id;
  const nodeIdx = new Set(roster.intermediaryCorps.map((n, i) => (n.corpShareholderId === holder.id ? i : -1)).filter((i) => i >= 0));
  const cands = calcs.filter((c) => c.paths.some((p) => (p.corpChain ?? []).some((k) => nodeIdx.has(k))));
  if (cands.length === 0) return null;
  const best = cands.reduce((a, b) => (lessThan(a.total, b.total) ? b : a));
  return cands.filter((c) => equal(c.total, best.total)).length === 1 ? best.id : null;
}

/** 명부 → 서식 부표1·2 표시값 + 세액에 쓰는 비율. `boRosterIssue`가 null일 때만 부른다 */
export function analyzeBoRoster(roster: Roster): {
  echo: BoRosterEcho;
  doneeRatio: { numer: number; denom: number };
  doneeIndirectRatio: { numer: number; denom: number };
  groupRatio: { numer: number; denom: number };
} {
  const calcs = personCalcs(roster);
  const num = (f: FracBig): { numer: number; denom: number } => exactFrac(f) ?? { numer: 0, denom: 1 };
  const group = calcs.filter((p) => p.relation !== "other").reduce((acc, p) => sumFracsBig([acc, p.total]), ZERO);
  const donee = calcs.find((p) => p.id === roster.doneeId) as PersonCalc;
  const maxDirect = roster.shareholders.reduce((m, s) => (lessThan(m, bigOf(s.directRatio)) ? bigOf(s.directRatio) : m), ZERO);

  const controller = calcs.find((p) => p.relation === "self") as PersonCalc;
  const byStatute = statuteController(roster, calcs);
  const statuteName = byStatute ? roster.shareholders.find((s) => s.id === byStatute)?.name.trim() || "(이름 없음)" : "";
  const controllerNotice =
    byStatute && byStatute !== controller.id
      ? `입력한 지배주주(${controller.name || "이름 없음"})와 영 §34의3① 판정(${statuteName})이 다릅니다 — 확인 필요`
      : undefined;

  const holderName = (i: number): string => nodeName(roster, i);
  const echo: BoRosterEcho = {
    holders: roster.shareholders.map((s) => ({
      id: s.id,
      name: s.name.trim(),
      isCorporate: s.isCorporate,
      relation: s.relation,
      direct: num(bigOf(s.directRatio)),
      isMax: equal(bigOf(s.directRatio), maxDirect) && maxDirect.numer > 0n,
    })),
    persons: calcs
      .filter((p) => p.relation !== "other")
      .map((p) => ({ id: p.id, name: p.name, relation: p.relation, direct: num(p.direct), indirect: num(p.indirect), total: num(p.total) })),
    paths: calcs.flatMap((p) =>
      p.paths.map((path) => {
        const chainIdx = path.corpChain ?? [];
        const node = (k: number) => roster.intermediaryCorps[k];
        const owner = node(chainIdx[0]).owners.find((o) => o.individualId === p.id);
        return {
          personId: p.id,
          personName: p.name,
          personStake: num(owner ? bigOf(owner.ratio) : ZERO),
          chain: chainIdx.map((k, pos) => {
            const next = chainIdx[pos + 1];
            const edge = next === undefined ? undefined : node(next).corpOwners?.find((co) => co.corpId === node(k).corpShareholderId);
            return {
              id: node(k).corpShareholderId,
              name: holderName(k),
              stakeInNext: num(next === undefined ? bigOf(node(k).stakeInBeneficiary) : edge ? bigOf(edge.ratio) : ZERO),
            };
          }),
          ratio: num(reduceBig(path.numer, path.denom)),
        };
      }),
    ),
    controllerId: controller.id,
    ...(byStatute ? { statuteControllerId: byStatute } : {}),
    ...(controllerNotice ? { controllerNotice } : {}),
    group: num(group),
    doneeId: roster.doneeId,
  };
  return { echo, doneeRatio: num(donee.total), doneeIndirectRatio: num(donee.indirect), groupRatio: num(group) };
}

/**
 * 명부가 있으면 비율 3종을 명부에서 계산한 값으로 바꾼 입력과 서식 표시값을 돌려준다(직접 넣은 비율은 쓰지 않는다).
 * 명부 오류는 던진다 — ⑧·⑫가 먼저 막으므로 여기 오는 것은 그 두 층을 거치지 않은 입력이다.
 */
export function applyBoRoster(input: BusinessOpportunityInput): { input: BusinessOpportunityInput; echo?: BoRosterEcho } {
  if (!input.roster) return { input };
  const issue = boRosterIssue(input.roster);
  if (issue) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, `주주 명부: ${issue}`, { code: "BO-ROSTER" });
  const r = analyzeBoRoster(input.roster);
  return {
    input: { ...input, doneeRatio: r.doneeRatio, doneeIndirectRatio: r.doneeIndirectRatio, groupRatio: r.groupRatio },
    echo: r.echo,
  };
}

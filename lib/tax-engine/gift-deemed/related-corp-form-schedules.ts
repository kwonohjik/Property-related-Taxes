/**
 * §45의3 일감몰아주기 — 별지 제10호의3서식 부표1·2·3 재현용 echo 빌더(`controller`·`ownership`).
 * 계획서: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md 부록 A §A-2~A-4 · §B-4~B-6.
 *
 * 순수 복사다 — 엔진이 이미 낸 판정(수증자 술어·지배주주 판정·recipient 경로)을 서식 칸 모양으로 싣기만 하고
 * 새 판정을 만들지 않는다(세액·판정 무영향). 비율은 정확 분수 `{numer, denom}`이며 안전정수를 넘으면 그 필드를 생략한다.
 */
import type { RcIntermediaryCorpItem, RcShareholder } from "./types";
import type {
  RcControllerCandidate,
  RcControllerEcho,
  RcControllerRoute,
  RcGraphNodeEcho,
  RcOwnershipEcho,
  RcRatio,
} from "./related-corp-form-types";
import type { FracBig, OwnershipPath } from "./related-corp-ownership-graph";
import { enumerateOwnershipPaths, reduceBig, sumFracsBig, sumPathRatios, toBig } from "./related-corp-ownership-graph";
import { nodeDisplayName } from "./related-corp-sec14";
import { toDecimal } from "./related-corp-helpers";

/** 지배주주 판정 결과 — 엔진 `rulingShareholder` 판정과 같은 분기에서 나온다(`related-corp.ts`) */
export interface RcRulingResolved {
  name: string;
  /** 판정된 개인의 입력 행 id — 동률·대상 없음이면 없음 */
  key?: string;
  route: RcControllerRoute;
}

export interface RcFormScheduleCtx {
  shareholders: RcShareholder[];
  nodes: RcIntermediaryCorpItem[];
  /** 개인 주주 id → 수증자 술어 결과(`recipients` 필터가 쓴 값 그대로). self/relative만 들어 있다 */
  doneeById: Map<string, boolean>;
  /** 개인 주주 id → recipient 모드 경로(엔진이 수증자 판정·이익에 쓴 것). self/relative만 들어 있다 */
  recipientPathsById: Map<string, OwnershipPath[]>;
  ruling: RcRulingResolved;
}

/**
 * BigInt 분수 → 정확한 `{numer, denom}`(number). 약분 후에도 안전정수를 넘으면 `undefined` —
 * `toNumberFrac`처럼 근사값으로 내리지 않는다(서식 칸이 «정확 분수»를 주장하므로 모르면 비운다).
 */
export function exactNumberFrac(f: FracBig): { numer: number; denom: number } | undefined {
  const r = reduceBig(f.numer, f.denom);
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  return r.numer <= max && r.denom <= max ? { numer: Number(r.numer), denom: Number(r.denom) } : undefined;
}

const displayName = (s: RcShareholder): string => s.name.trim() || "지배주주등";
const copyRatio = (r: RcRatio): RcRatio => ({ numer: r.numer, denom: r.denom });

/** 부표1 나·다 — 후보(주주 전원) + 지배주주 판정 */
export function buildRcController(ctx: RcFormScheduleCtx): RcControllerEcho {
  const { shareholders, nodes, doneeById, recipientPathsById, ruling } = ctx;
  const maxDirect = Math.max(...shareholders.map((s) => toDecimal(s.directRatio)));
  const candidates = shareholders.map((s): RcControllerCandidate => {
    const base: RcControllerCandidate = {
      key: s.id,
      name: displayName(s),
      isCorporate: s.isCorporate,
      relationRaw: s.relation,
      direct: copyRatio(s.directRatio),
      isDonee: doneeById.get(s.id) === true,
      isMax: toDecimal(s.directRatio) === maxDirect,
    };
    if (s.isCorporate) return base;
    const rulingSum = sumPathRatios(enumerateOwnershipPaths(s.id, nodes, "ruling"));
    const rulingIndirect = exactNumberFrac(rulingSum);
    const recipientPaths = recipientPathsById.get(s.id);
    if (!recipientPaths) return { ...base, ...(rulingIndirect ? { rulingIndirect } : {}) };
    const recipientSum = sumPathRatios(recipientPaths);
    const recipientIndirect = exactNumberFrac(recipientSum);
    const total = exactNumberFrac(sumFracsBig([toBig(s.directRatio), recipientSum]));
    return {
      ...base,
      ...(rulingIndirect ? { rulingIndirect } : {}),
      ...(recipientIndirect ? { recipientIndirect } : {}),
      ...(total ? { total } : {}),
    };
  });
  return {
    candidates,
    statutoryName: ruling.name,
    ...(ruling.key ? { statutoryKey: ruling.key } : {}),
    statutoryRoute: ruling.route,
  };
}

/** 부표2·3 — 소유 그래프(노드 = `intermediaryCorps[i]`) + 지배주주·친족의 recipient 경로 합(㉓㉔㉕) */
export function buildRcOwnership(ctx: RcFormScheduleCtx): RcOwnershipEcho | undefined {
  const { shareholders, nodes, recipientPathsById } = ctx;
  if (nodes.length === 0) return undefined;
  const firstIndex = new Map<string, number>();
  nodes.forEach((n, i) => {
    if (!firstIndex.has(n.corpShareholderId)) firstIndex.set(n.corpShareholderId, i);
  });
  const graph = nodes.map((node, i): RcGraphNodeEcho => ({
    key: node.corpShareholderId,
    name: nodeDisplayName(i, nodes, shareholders),
    ...(node.stakeInBeneficiary.numer > 0 ? { stake: copyRatio(node.stakeInBeneficiary) } : {}),
    owners: node.owners.map((o) => {
      const row = shareholders.find((s) => s.id === o.individualId);
      return { key: o.individualId, name: row ? displayName(row) : "(이름 없음)", relationRaw: row?.relation ?? "other", ratio: copyRatio(o.ratio) };
    }),
    corpOwners: (node.corpOwners ?? []).flatMap((co) => {
      const idx = firstIndex.get(co.corpId);
      return idx === undefined ? [] : [{ nodeIndex: idx, ratio: copyRatio(co.ratio) }];
    }),
  }));
  const recipientSums: RcOwnershipEcho["recipientSums"] = [];
  for (const [personKey, paths] of recipientPathsById) {
    const byLast = new Map<number, OwnershipPath[]>();
    for (const p of paths) {
      const last = p.corpChain?.[p.corpChain.length - 1];
      if (last === undefined) continue;
      byLast.set(last, [...(byLast.get(last) ?? []), p]);
    }
    for (const [nodeIndex, ps] of byLast) {
      const sum = sumPathRatios(ps);
      if (sum.numer <= 0n) continue;
      const ratio = exactNumberFrac(sum);
      recipientSums.push({ personKey, nodeIndex, ...(ratio ? { ratio } : {}) });
    }
  }
  return { nodes: graph, recipientSums };
}

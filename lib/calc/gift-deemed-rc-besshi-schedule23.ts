/**
 * 별지 제10호의3서식 **부표2**(나-1 지배주주 판정용 간접보유비율 산정 — ruling 모드)·**부표3**(다-1 수증자 간접보유비율 — recipient 모드) 파생.
 * 표시 전용 · 화면·PDF 공용 단일 출처. 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` 부록 A §A-3·§A-4 · §B-5·§B-6 · §2 Q-10.
 *
 * - 재료는 엔진 echo(`RcFormShared.ownership` — 소유 그래프 · `controller`)와 `sec18Classification`이다. 판정(⑱ 분류·수증자·recipient 경로 합)은 다시 하지 않는다 —
 *   이 파일은 그래프를 «수혜법인에 출자한 법인(1차)마다 한 장, 그 법인의 상위 법인을 2차·3차…로» 펼쳐 칸에 맞춰 곱셈(BigInt 분수)만 한다.
 * - 같은 소유 구조라도 두 부표의 행 선별이 다르다: 부표2 = 모든 개인 보유자(⑱ 불문) · 부표3 = 지배주주·친족(self/relative) + 모든 법인 보유자.
 *   부표3 ㉓㉔㉕만 엔진이 낸 recipient 모드 경로 합(`recipientSums`)이고, 행의 간접보유비율은 그래프 곱이다(같은 경로 집합 — 앵커가 두 값의 일치를 고정한다).
 * - 같은 법인이 서로 다른 경로·차수에 걸치면 경로마다 별도 블록으로 적는다(경로 단위 행 — 부표2·3의 곱이 경로마다 다르다).
 *   같은 차수에 법인이 둘 이상이면 서식은 차수당 칸이 하나뿐이라 `crowdedTier`로 알린다(원문 확인 필요).
 *   4차 이상은 서식 칸이 없다 — 3차 이후를 같은 방법으로 이어 적고(부표3 작성방법 8) `beyondForm`으로 알린다.
 */
import { cellOf, cellOfFrac } from "@/lib/calc/gift-deemed-rc-pct";
import type { RcPctCell } from "@/lib/calc/gift-deemed-rc-pct";
import type { RcFormEcho, RcGraphNodeEcho, RcOwnershipEcho } from "@/lib/tax-engine/gift-deemed/related-corp-form-types";
import type { Sec18ClassificationItem } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import type { RcIdLookup } from "@/lib/calc/gift-deemed-rc-identity";

/**
 * 서식 원문(상증칙 별지 제10호의3서식 부표1·2·3, KoreanLaw MCP `get_annexes` 2026-12-13)의 고정 행 수 — 표의 `rowspan` 합으로 센 값(눈 계수, 프로그램 검증 못 함).
 * 넘치는 행은 UI가 이어 그리거나 별지를 더한다.
 */
export const RC_FORM_CAPACITY = {
  schedule1: {
    /** ㉠ 최대주주등 데이터 행(계 행 별도) */
    maxHolderRows: 7,
    /** ㉡ 간접출자법인 1곳의 주주 행(⑬~⑯) */
    indirectRows: 6,
    /** 다 — 첫 줄 «지배주주» 고정 + 빈 행 5 */
    doneeRows: 6,
    /** 라 — 대표증여자 1행 */
    donorRows: 1,
  },
  schedule2: {
    /** ⓐ·ⓑ·ⓒ 각 차수에 법인 2곳씩(별지 1장). 법인 1곳의 주주 행 = rowspan 합(ⓐ 8 · ⓑ 7 · ⓒ 8, 둘째 법인 6) */
    corpsPerTier: 2,
    ownerRowsPerCorp: { tier1: 8, tier2: 7, tier3: [8, 6] },
  },
  schedule3: {
    /** 1. 법인주주 1곳의 주주 행 · 2. 2차 법인주주 4행 · 3차 법인주주 5행 */
    ownerRows: { tier1: 4, tier2: 4, tier3: 5 },
    /** 4. ㉓㉔㉕ — 첫 줄 «지배주주» 고정 + 빈 행 5 */
    sumRows: 6,
  },
} as const;

type Big = { n: bigint; d: bigint };

const bigOf = (r: { numer: number; denom: number }): Big => ({ n: BigInt(r.numer), d: BigInt(r.denom > 0 ? r.denom : 1) });
const mul = (a: Big, b: Big): Big => ({ n: a.n * b.n, d: a.d * b.d });
const cellOfBig = (f: Big): RcPctCell => cellOf(f.n, f.d);

/** 안전하게 펼칠 수 있는 최대 차수 — 엔진이 순환을 막지만(G-1) echo가 임의 JSON일 때를 위한 상한 */
const MAX_TIER = 20;

/** 부표2·3 한 줄 — 어떤 법인의 주주(개인 또는 상위 법인) */
export interface RcOwnerRow {
  /** 주주 표시명 */
  name: string;
  isCorporate: boolean;
  /** 개인의 엔진 입력 관계(self/relative/other) — 관계 라벨(처·자…)이 아니다(입력 없음) */
  relationRaw?: "self" | "relative" | "other";
  /** 이 법인에 대한 지분율 — 부표2 ⑮·㉤·㉪ / 부표3 ⑤·⑪·⑰(법인 주주 행은 상위 법인의 지분율 ⑧·⑭) */
  stake: RcPctCell;
  /** 간접보유비율 — 부표2 ⑯·㉥·㉫ / 부표3 ⑥·⑫·⑱ = 수혜법인 지분율 × 각 단계 지분율 */
  indirect: RcPctCell;
  /** 주민등록번호(사업자등록번호) — 부표2 ⑭·㉣·㉩ / 부표3 ④·⑩·⑯. 표시 전용 입력이 있을 때만 */
  idNo?: string;
}

/** 한 법인(수혜법인의 법인주주 또는 그 상위 법인) 블록 */
export interface RcTierBlock {
  /** 1 = 수혜법인의 법인주주(ⓐ·①) · 2 = 2차(ⓑ·⑦) · 3 = 3차(ⓒ·⑬) · 4 이상 = 서식 칸 없음 */
  tier: number;
  /** 법인 표시명 */
  corpName: string;
  /** 그래프 노드 인덱스 = `sec18Classification` 인덱스. join 전용 — **렌더 금지** */
  nodeIndex: number;
  /** 1차: ⑫·② 수혜법인 지분율 · 2차 이상: ㉡·㉧·⑧·⑭ 하위 법인에 대한 이 법인의 지분율 */
  stakeInLower: RcPctCell;
  /** 이 법인의 주주 행(입력 순서: 개인 → 상위 법인) */
  rows: RcOwnerRow[];
  /** 이 법인의 사업자등록번호 — 표시 전용 입력이 있을 때만 */
  corpBizNo?: string;
}

export interface RcSec18Mark {
  tier: number;
  corpName: string;
  /** ⑲ 지배주주등 30% 이상 출자(1호) */
  clause1: boolean;
  /** ⑳ 지배주주등과 ⑲의 법인이 50% 이상 출자(2호) */
  clause2: boolean;
  /** ㉑ 1·2호 법인과 수혜법인 사이의 법인(3호) */
  clause3: boolean;
  /** ㉒ 간접출자법인 해당 여부 */
  counted: boolean;
}

/** 수혜법인에 출자한 법인(1차) 1곳당 한 장 — 부표2·3 공통 뼈대 */
export interface RcSheetBase {
  /** 1차 법인 표시명 */
  corpName: string;
  /** 그래프 노드 인덱스. join 전용 — 렌더 금지 */
  nodeIndex: number;
  /** ⑫·② 수혜법인 지분율 */
  stake: RcPctCell;
  blocks: RcTierBlock[];
  /** 1차 법인 사업자등록번호 — 표시 전용 입력이 있을 때만 */
  corpBizNo?: string;
  /** 4차 이상 법인이 있다 — 서식 칸 밖(같은 방법으로 이어 적는다) */
  beyondForm: boolean;
  /** 같은 차수에 법인이 둘 이상 — 서식은 차수당 칸이 하나다(원문 확인 필요) */
  crowdedTier: boolean;
}

/** 부표2 한 장 — 1차 법인 + 상위 법인 블록(ⓐⓑⓒ…). 행은 모든 개인 보유자(⑱ 불문) */
export type RcSchedule2Sheet = RcSheetBase;

export interface RcSchedule3Sum {
  name: string;
  /** 엔진이 정한 지배주주(㉢) 본인이다 — 서식의 첫 줄 «지배주주» */
  isController: boolean;
  groupRole: "self" | "relative";
  /** ㉔ 관계 라벨 — 표시 전용 입력이 있을 때만(첫 줄 «지배주주»는 서식 고정이라 UI가 쓰지 않는다) */
  relationLabel?: string;
  /** ㉕ 이 법인(㉒ 해당)을 통한 간접보유비율 — 엔진 recipient 모드 경로 합. 안전정수를 넘으면 없음 */
  indirect?: RcPctCell;
}

export interface RcSchedule3Sheet extends RcSheetBase {
  /** 3. ⑲~㉒ — 이 장에 나오는 법인(블록)마다. 같은 법인이 여러 블록에 나오면 같은 표시가 반복된다 */
  marks: RcSec18Mark[];
  /** 1차 법인의 ㉒ 간접출자법인 해당 여부(= 4. ㉓㉔㉕를 적는 장인가) */
  counted: boolean;
  /** 4. ㉓㉔㉕ — 지배주주·친족의 간접보유비율(㉒ 해당 법인 경유분). 해당 법인이 아니면 빈 배열 */
  sums: RcSchedule3Sum[];
}

export interface RcSchedule2Model {
  /** 서식 작성방법 ※: 부표1 ⑩의 최대주주가 법인(ⓐ)이고, 다른 법인주주가 있거나 그 법인(ⓐ)의 주주 중 법인이 있을 때만 작성한다 */
  needed: boolean;
  sheets: RcSchedule2Sheet[];
}

export interface RcSchedule3Model {
  /** 간접출자법인(소유 그래프)이 있어야 작성한다(부표3 작성방법 ※: 수혜법인의 법인주주별로 각각) */
  needed: boolean;
  sheets: RcSchedule3Sheet[];
}

// ── 그래프 펼치기 ───────────────────────────────────────────────────────────

const idNoField = (ids: RcIdLookup | undefined, key: string): { idNo?: string } => {
  const v = ids?.idNo(key);
  return v ? { idNo: v } : {};
};
const corpBizNoField = (ids: RcIdLookup | undefined, key: string): { corpBizNo?: string } => {
  const v = ids?.idNo(key);
  return v ? { corpBizNo: v } : {};
};

/**
 * 1차 법인 `top`의 상위 소유 구조를 차수별 블록으로 펼친다. 블록 순서 = 차수 오름차순(같은 차수는 상위 법인 입력 순서).
 * `filterIndividual`이 개인 보유자 행을 거른다(부표2 전원 · 부표3 지배주주·친족). `withCorpRows`면 상위 법인 보유자도 그 법인의 주주 행으로 적는다(부표3 ③·⑨·⑮).
 */
function expandSheet(
  nodes: RcGraphNodeEcho[],
  top: number,
  filterIndividual: (o: RcGraphNodeEcho["owners"][number]) => boolean,
  withCorpRows: boolean,
  ids?: RcIdLookup,
): { blocks: RcTierBlock[]; beyondForm: boolean; crowdedTier: boolean } {
  const topStake = nodes[top].stake;
  if (!topStake) return { blocks: [], beyondForm: false, crowdedTier: false };
  const blocks: RcTierBlock[] = [];
  // cum = 이 법인에서 수혜법인까지 각 단계 지분율의 곱
  let level: { node: number; tier: number; cum: Big; stakeInLower: RcPctCell; trail: number[] }[] = [
    { node: top, tier: 1, cum: bigOf(topStake), stakeInLower: cellOfFrac(topStake), trail: [top] },
  ];
  while (level.length > 0) {
    const next: typeof level = [];
    for (const cur of level) {
      const node = nodes[cur.node];
      const rows: RcOwnerRow[] = node.owners.filter(filterIndividual).map((o) => ({
        name: o.name,
        isCorporate: false,
        relationRaw: o.relationRaw,
        stake: cellOfFrac(o.ratio),
        indirect: cellOfBig(mul(cur.cum, bigOf(o.ratio))),
        ...idNoField(ids, o.key),
      }));
      for (const co of node.corpOwners) {
        if (cur.trail.includes(co.nodeIndex) || cur.tier >= MAX_TIER) continue; // 순환 방어 — 엔진(G-1)이 막는 입력
        const cum = mul(cur.cum, bigOf(co.ratio));
        if (withCorpRows) {
          rows.push({ name: nodes[co.nodeIndex].name, isCorporate: true, stake: cellOfFrac(co.ratio), indirect: cellOfBig(cum), ...idNoField(ids, nodes[co.nodeIndex].key) });
        }
        next.push({ node: co.nodeIndex, tier: cur.tier + 1, cum, stakeInLower: cellOfFrac(co.ratio), trail: [...cur.trail, co.nodeIndex] });
      }
      blocks.push({ tier: cur.tier, corpName: node.name, nodeIndex: cur.node, stakeInLower: cur.stakeInLower, rows, ...corpBizNoField(ids, node.key) });
    }
    level = next;
  }
  const perTier = new Map<number, number>();
  for (const b of blocks) perTier.set(b.tier, (perTier.get(b.tier) ?? 0) + 1);
  return {
    blocks,
    beyondForm: blocks.some((b) => b.tier > 3),
    crowdedTier: [...perTier.values()].some((c) => c > 1),
  };
}

/** 수혜법인에 직접 출자한 법인 노드 인덱스(입력 순서) — 1차 법인주주 = 장 1개 */
const topNodes = (own: RcOwnershipEcho): number[] => own.nodes.flatMap((n, i) => (n.stake ? [i] : []));

const baseSheet = (own: RcOwnershipEcho, top: number, filter: Parameters<typeof expandSheet>[2], withCorpRows: boolean, ids?: RcIdLookup): RcSheetBase => {
  const { blocks, beyondForm, crowdedTier } = expandSheet(own.nodes, top, filter, withCorpRows, ids);
  return {
    corpName: own.nodes[top].name,
    nodeIndex: top,
    stake: cellOfFrac(own.nodes[top].stake ?? { numer: 0, denom: 1 }),
    ...corpBizNoField(ids, own.nodes[top].key),
    blocks,
    beyondForm,
    crowdedTier,
  };
};

// ── 부표2 ───────────────────────────────────────────────────────────────────

/**
 * 부표2 작성 필요 술어 — 작성방법 ※ 문언 그대로: 「⑩의 최대주주가 법인(ⓐ)인 경우로서 다른 법인주주가 있거나 그 법인주주(ⓐ)의 주주가 법인인 경우」.
 *  - 최대주주 = 직접지분율이 가장 큰 주주(동률이면 전부) — 그중 법인이 있으면 «법인인 경우».
 *  - 다른 법인주주 = 수혜법인의 직접 주주 중 법인이 둘 이상. ⓐ의 주주 중 법인 = ⓐ 노드에 상위 법인 보유자가 있다.
 */
export function rcNeedsSchedule2(echo: RcFormEcho): boolean {
  const cands = echo.shared.controller?.candidates ?? [];
  const topCorps = cands.filter((c) => c.isMax && c.isCorporate);
  if (topCorps.length === 0) return false;
  if (cands.filter((c) => c.isCorporate).length > 1) return true;
  // ⓐ의 노드 — 법인 주주 행(key)과 같은 법인의 노드(수혜법인에 직접 출자한 노드)
  const nodes = echo.shared.ownership?.nodes ?? [];
  return topCorps.some((c) => nodes.some((n) => n.key === c.key && n.stake !== undefined && n.corpOwners.length > 0));
}

export function rcBesshiSchedule2(echo: RcFormEcho, ids?: RcIdLookup): RcSchedule2Model | undefined {
  const own = echo.shared.ownership;
  if (!echo.shared.controller) return undefined;
  const needed = rcNeedsSchedule2(echo);
  if (!own) return { needed, sheets: [] };
  return { needed, sheets: topNodes(own).map((top): RcSchedule2Sheet => baseSheet(own, top, () => true, false, ids)) };
}

// ── 부표3 ───────────────────────────────────────────────────────────────────

export function rcBesshiSchedule3(echo: RcFormEcho, sec18: readonly Sec18ClassificationItem[] | undefined, ids?: RcIdLookup): RcSchedule3Model | undefined {
  const own = echo.shared.ownership;
  const controller = echo.shared.controller;
  if (!controller) return undefined;
  if (!own) return { needed: false, sheets: [] };
  const candidateByKey = new Map(controller.candidates.map((c) => [c.key, c]));
  const sheets = topNodes(own).map((top): RcSchedule3Sheet => {
    const base = baseSheet(own, top, (o) => o.relationRaw === "self" || o.relationRaw === "relative", true, ids);
    const flag = (nodeIndex: number) => sec18?.[nodeIndex];
    const marks: RcSec18Mark[] = base.blocks.map((b) => {
      const c = flag(b.nodeIndex);
      return {
        tier: b.tier,
        corpName: b.corpName,
        clause1: c?.clauses.includes(1) ?? false,
        clause2: c?.clauses.includes(2) ?? false,
        clause3: c?.clauses.includes(3) ?? false,
        counted: c?.counted ?? false,
      };
    });
    const sums = own.recipientSums
      .filter((s) => s.nodeIndex === top)
      .flatMap((s): RcSchedule3Sum[] => {
        const cand = candidateByKey.get(s.personKey);
        if (!cand || (cand.relationRaw !== "self" && cand.relationRaw !== "relative")) return [];
        return [
          {
            name: cand.name,
            isController: controller.statutoryKey === s.personKey,
            groupRole: cand.relationRaw,
            ...(ids?.relationLabel(s.personKey) ? { relationLabel: ids.relationLabel(s.personKey) } : {}),
            ...(s.ratio ? { indirect: cellOfFrac(s.ratio) } : {}),
          },
        ];
      })
      // 첫 줄은 «지배주주»(서식 고정) — 엔진이 정한 지배주주를 앞세우고 나머지는 입력 순서
      .sort((a, b) => Number(b.isController) - Number(a.isController));
    return { ...base, marks, counted: sec18?.[top]?.counted ?? false, sums };
  });
  return { needed: sheets.length > 0, sheets };
}

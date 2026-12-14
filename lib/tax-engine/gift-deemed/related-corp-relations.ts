/**
 * §45의3 일감몰아주기 — **출자관계별** 증여의제이익 계산(수증자 1명).
 *
 * 영 §34의3⑬ 「증여의제이익은 … 지배주주등의 수혜법인에 대한 출자관계(…)별로 각각 구분하여 계산한 금액을 모두 합하여」,
 * ⑭ 「…지배주주등의 **출자관계별로** 다음 각 호의 어느 하나에 해당하는 금액을 과세제외매출액에 포함하여 계산한다」,
 * 법 §45의3② 「각각 계산한 금액을 합산하여 계산한다」. 국세청 2026 신고안내 제2장 [사례 2]·[주의]는 「추가 과세제외매출액은
 * 각각의 출자관계별로 구분하여 계산 … ⑭1호는 해당 간접출자관계에서만, 다른 출자관계에서는 제3호」라고 푼다(상속증여세과-82).
 *
 * 출자관계 = 직접 1개 + 간접 경로(`OwnershipPath`) 1개씩(영 §34의3② 「각각의 간접출자관계」). 관계마다
 *   E(⑭ 추가 과세제외) → 과세매출비율·세후영업이익(§34의3⑫3호) → 초과 거래비율 → 이익(floor 1회)
 * 을 따로 계산한다. ⑭ 각 호의 적용 범위(계획서 §3.1):
 *   1호  매출처인 ⑱ 간접출자법인이 **경로 사슬에 포함된** 출자관계에만(상속증여세과-577 — 갑→A→B 관계는 A·B 매출 모두,
 *        갑→B 관계는 B만 / 법령해석과-3700 — 간접출자관계 계산에만)   2호·4호  그 via 법인이 사슬에 포함된 출자관계에만
 *   3호  직접을 포함한 모든 출자관계
 * ⑭의 기준 매출은 `매출액 − ⑩ 금액`(기획재정부 재산세제과-228) — ⑩ 호가 전부 ⑩3호인 매출처만 대상이다(`isRcSec14Candidate`).
 *
 * 비율 쪽(한계보유비율 «작은 것부터 차감»·1/1000 미만 제외)은 종전 로직 그대로이고, 이 파일은 금액 쪽만 관계별로 나눈다.
 */
import { safeMultiplyThenDivide } from "../tax-utils";
import type { RcIntermediaryCorpItem, RcRecipientBreakdown, RcSalesPartner, RcShareholder } from "./types";
import type { RcDividendEcho, RcRelationRow, RcSalesRowEcho, Sec14Item } from "./related-corp-sec14-types";
import type { Frac } from "./related-corp-helpers";
import { computeSec15Clause1 } from "./related-corp-helpers";
import { computeSec15Clause2 } from "./related-corp-helpers";
import { exclusionAmount } from "./related-corp-helpers";
import { exclusionClausesOf } from "./related-corp-helpers";
import { isRcSec14Candidate } from "./related-corp-helpers";
import { partitionSec13Paths } from "./related-corp-helpers";
import type { FracBig } from "./related-corp-ownership-graph";
import type { OwnershipPath } from "./related-corp-ownership-graph";
import { applyTwoFractionsBig } from "./related-corp-ownership-graph";
import { enumerateOwnershipPaths } from "./related-corp-ownership-graph";
import { fracMaxZeroSubBig } from "./related-corp-ownership-graph";
import { fracMinBig } from "./related-corp-ownership-graph";
import { holdingInBeneficiary } from "./related-corp-ownership-graph";
import { splitOversBig } from "./related-corp-ownership-graph";
import { sumPathRatios } from "./related-corp-ownership-graph";
import { toBig } from "./related-corp-ownership-graph";
import { toNumberFrac } from "./related-corp-ownership-graph";
import { evalSec14n2 } from "./related-corp-sec14";
import { evalSec14n4 } from "./related-corp-sec14";
import { isSec18Partner } from "./related-corp-sec14";
import { nodeDisplayName } from "./related-corp-sec14";
import { sec14NotAppliedText } from "./related-corp-sec14";
import { toNotApplied } from "./related-corp-sec14";
import type { Sec14Ctx } from "./related-corp-sec14";
import type { Sec14Eval } from "./related-corp-sec14";
import type { Sec14Collector } from "./related-corp-sec14-notices";
import { exactNumberFrac } from "./related-corp-form";
import { GIFT_RULING } from "../legal-codes/inheritance-gift";

const RATIO_DENOM = 100;
const ZERO: FracBig = { numer: 0n, denom: 1n };

/** 수증자 루프 밖에서 한 번 정해지는 수혜법인 단위 값 */
export interface RelationCtx {
  totalSales: number;
  relatedSales: number;
  /** ⑩ 공통 과세제외매출액(과세요건 판정과 같은 값) */
  commonExclusion: number;
  /** 세후영업이익 앞부분(과세매출비율 적용 전) */
  baseAfterTax: number;
  /** 거래비율 차감(정상거래비율 구간별 50/20/5) */
  tradeDeduction: number;
  /** 한계보유비율 차감분(10/5/0 %) */
  ownershipDeduction: Frac;
  distributableProfit: number;
  shareholders: RcShareholder[];
  nodes: RcIntermediaryCorpItem[];
  salesPartners: RcSalesPartner[];
  sec14Ctx: Sec14Ctx;
  collector: Sec14Collector;
}

interface RelationDraft {
  kind: "direct" | "indirect";
  path?: OwnershipPath;
  /** ⑬ 1/1000 미만 제외가 아니면 true(직접 포함) */
  kept: boolean;
  raw: Frac;
  over: FracBig;
}

/** ⑭ 매출처 1건의 수증자 단위 사전 평가 — 관계마다 반복하지 않는다 */
interface PartnerEval {
  p: RcSalesPartner;
  ex10: number;
  rem: number;
  /** ⑭1호 매출처로 지정한 법인의 노드 인덱스(미지정·목록에 없음 = −1) — 표시명용 */
  nodeIdx: number;
  /** 그 법인이 ⑱ 간접출자법인일 때의 노드 인덱스(아니면 −1) */
  sec18Idx: number;
  n3: number;
  stake3?: Frac;
  e2?: Sec14Eval;
  e4?: Sec14Eval;
}

const toFrac = (f: FracBig): Frac => toNumberFrac(f);

export function buildRecipientRow(r: RcShareholder, recipientPaths: OwnershipPath[], ctx: RelationCtx): RcRecipientBreakdown {
  const { nodes, shareholders, salesPartners, totalSales, relatedSales, commonExclusion, baseAfterTax, collector } = ctx;
  const recipientName = r.name.trim() || "지배주주등";

  // ── 비율: 종전 로직 그대로 (§⑬ 1/1000 미만 제외 · 한계보유비율은 간접에서 먼저, 작은 것부터) ──
  const { kept, excluded } = partitionSec13Paths(recipientPaths);
  const ind = sumPathRatios(kept);
  const dedBig = toBig(ctx.ownershipDeduction);
  const indirectDeduct = fracMinBig(ind, dedBig);
  const remaining = fracMaxZeroSubBig(dedBig, indirectDeduct);
  const indirectOver = fracMaxZeroSubBig(ind, dedBig);
  const directOver = fracMaxZeroSubBig(toBig(r.directRatio), remaining);
  const overOf = new Map<OwnershipPath, FracBig>(splitOversBig(kept, dedBig).overs.map(({ path, over }) => [path, over]));

  const drafts: RelationDraft[] = [];
  if (r.directRatio.numer > 0) drafts.push({ kind: "direct", kept: true, raw: r.directRatio, over: directOver });
  for (const path of recipientPaths) {
    drafts.push({
      kind: "indirect",
      path,
      kept: !excluded.includes(path),
      raw: toFrac({ numer: path.numer, denom: path.denom }),
      over: overOf.get(path) ?? ZERO,
    });
  }

  // ── ⑭ 대상 매출처 사전 평가 (사실 선언·시기·⑱·가목은 수증자당 1회, 금액은 ⑩ 잔여 기준) ──
  const rulingPaths = salesPartners.some((p) => p.sec14n2) ? enumerateOwnershipPaths(r.id, nodes, "ruling") : [];
  const evals: PartnerEval[] = [];
  for (const p of salesPartners) {
    if (!isRcSec14Candidate(p)) continue;
    const ex10 = exclusionAmount(p);
    const rem = p.salesAmount - ex10;
    if (rem <= 0) continue;
    const stake = p.rulingShareholderStakes?.find((x) => x.shareholderId === r.id);
    const nodeIdx = p.intermediaryCorpShareholderId ? nodes.findIndex((c) => c.corpShareholderId === p.intermediaryCorpShareholderId) : -1;
    evals.push({
      p,
      ex10,
      rem,
      nodeIdx,
      sec18Idx: isSec18Partner(p, nodes, ctx.sec14Ctx.cls) ? nodeIdx : -1,
      // ⑭3호 — 「… 매출액에 지배주주등의 그 특수관계법인에 대한 주식보유비율을 곱한 금액」(재산세제과-4: 직접+간접 합산 입력)
      n3: stake ? safeMultiplyThenDivide(rem, stake.ratio.numer, stake.ratio.denom) : 0,
      ...(stake ? { stake3: stake.ratio } : {}),
      ...(p.sec14n2 ? { e2: evalSec14n2(p, ctx.sec14Ctx, rulingPaths, rem) } : {}),
      ...(p.sec14n4 ? { e4: evalSec14n4(p, ctx.sec14Ctx, recipientPaths, rem) } : {}),
    });
  }

  const through = (chain: number[] | undefined, idx: number): boolean => idx >= 0 && (chain ?? []).includes(idx);

  // 별지 제10호의3 부표4 — ⑥ 호는 관계와 무관하므로 매출처마다 1회(echo 전용, 산식 무관)
  const salesBase = salesPartners
    .filter((p) => p.isRelated)
    .map((p) => ({ p, excluded10: exclusionAmount(p), excluded10Clauses: exclusionClausesOf(p) }));

  // ── 관계마다 E → 과세매출비율·거래비율·세후영업이익 → 이익(floor 1회) ──
  const outs = drafts.map((d) => {
    const chain = d.path?.corpChain;
    const items: Sec14Item[] = [];
    const additional14 = new Map<RcSalesPartner, { amount: number; clauses: (1 | 2 | 3 | 4)[] }>();
    let sec14Exclusion = 0;
    for (const pe of evals) {
      const { p, rem } = pe;
      const n1 = through(chain, pe.sec18Idx) ? rem : 0;
      const n2 = pe.e2?.applied && through(chain, pe.e2.viaIndex) ? pe.e2.amount : 0;
      const n4 = pe.e4?.applied && through(chain, pe.e4.viaIndex) ? pe.e4.amount : 0;
      const best = Math.max(n1, pe.n3, n2, n4); // ⑭ 후단 «더 큰 금액» — 매출처 단위
      sec14Exclusion += best;
      // 부표4 ⑦ 호 — 금액이 best인 호 전부(동액이면 둘 이상). 호별 금액이 양수일 때만 해당 호가 성립한 것이다
      additional14.set(p, { amount: best, clauses: best > 0 ? (([[1, n1], [2, n2], [3, pe.n3], [4, n4]] as const).filter(([, a]) => a === best).map(([c]) => c)) : [] });
      // V-2 각주 — ⑩3호 잔여에서 나온 금액이 **⑭2·4호로 채택**됐을 때만. ⑭3호(재산세제과-228)·⑭1호(상속증여세과-517)는
      // 해석례가 잔여 적용을 명시해 각주를 달지 않는다. 같은 금액이면 1·3호만으로도 같은 결과라 «채택된 호»가 2·4호라고 할 수 없다.
      if (d.kept && (p.exclusionTypes?.length ?? 0) > 0 && Math.max(n2, n4) > Math.max(n1, pe.n3)) collector.remainderApplied = true;
      const candidates: Sec14Item["candidates"] = [];
      if (p.intermediaryCorpShareholderId)
        candidates.push({
          clause: 1,
          amount: n1,
          ...(pe.nodeIdx >= 0 ? { viaCorpName: nodeDisplayName(pe.nodeIdx, nodes, shareholders) } : {}),
          ...(n1 === 0
            ? {
                notApplied:
                  pe.sec18Idx < 0
                    ? "상증령 §34의3⑱에 따른 간접출자법인(1호·2호·3호)에 해당하지 않습니다"
                    : `이 출자관계는 그 간접출자법인을 경유하지 않습니다 — ⑭1호는 그 간접출자관계에서만 적용하고 다른 출자관계에서는 제3호만 적용됩니다 (${GIFT_RULING.RC_SEC14_1_INDIRECT_ONLY})`,
              }
            : {}),
        });
      if (pe.stake3) candidates.push({ clause: 3, amount: pe.n3, stake: pe.stake3 });
      for (const [clause, ev, amount] of [[2, pe.e2, n2], [4, pe.e4, n4]] as const) {
        if (!ev) continue;
        if (ev.applied)
          candidates.push(
            amount > 0 || through(chain, ev.viaIndex)
              ? { clause, amount, viaCorpName: ev.viaName, stake: ev.stake }
              : { clause, amount: 0, viaCorpName: ev.viaName, notApplied: `이 출자관계는 「${ev.viaName}」를 경유하지 않아 적용하지 않았습니다` },
          );
        else
          candidates.push({ clause, amount: 0, ...(ev.viaName ? { viaCorpName: ev.viaName } : {}), notApplied: sec14NotAppliedText(clause, ev) });
      }
      if (candidates.length > 0) {
        const win = best > 0 ? candidates.find((c) => c.amount === best && !c.notApplied) : undefined;
        items.push({
          partnerName: p.name.trim() || "(이름 없음)",
          salesAmount: p.salesAmount,
          ...(win ? { appliedClause: win.clause } : {}),
          appliedAmount: best,
          commonExcludedAmount: pe.ex10,
          remainderSales: rem,
          ...((p.exclusionTypes?.length ?? 0) > 0 ? { commonClause: (p.exclusionTypes ?? [])[0] } : {}),
          candidates,
        });
      }
    }
    const totalExclusion = commonExclusion + sec14Exclusion;
    const pretaxProfit = safeMultiplyThenDivide(baseAfterTax, totalSales - totalExclusion, totalSales);
    const recNumer = relatedSales - totalExclusion;
    const recDenom = totalSales - totalExclusion;
    const tradeOverBig = BigInt(recNumer) * BigInt(RATIO_DENOM) - BigInt(recDenom) * BigInt(ctx.tradeDeduction);
    const tradeOver: Frac = { numer: Number(tradeOverBig > 0n ? tradeOverBig : 0n), denom: recDenom * RATIO_DENOM };
    // 관계별 floor 1회 — 간접은 초과분이 있는 관계만(⑬ 1/1000 미만 제외 관계는 `over`가 0), 직접은 종전처럼 항상(초과분 0이면 0)
    const raw = d.kind === "direct" || d.over.numer > 0n ? applyTwoFractionsBig(pretaxProfit, tradeOver, d.over) : 0;
    const salesRows: RcSalesRowEcho[] = salesBase.map(({ p, excluded10, excluded10Clauses }) => {
      const add = additional14.get(p);
      return {
        partnerName: p.name.trim() || "(이름 없음)",
        key: p.id,
        salesAmount: p.salesAmount,
        excluded10,
        excluded10Clauses,
        additional14: add?.amount ?? 0,
        additional14Clauses: add?.clauses ?? [],
        adjusted: p.salesAmount - excluded10 - (add?.amount ?? 0),
      };
    });
    return { d, items, salesRows, sec14Exclusion, totalExclusion, pretaxProfit, tradeOver, recNumer, recDenom, raw, gain: Math.max(0, raw) };
  });

  // ── ⑭2호·4호 사유 수집: 선언 미확인·불성립은 종전처럼, «적용 가능한데 경유 관계가 없는» 것은 신규 사유 ──
  for (const pe of evals) {
    for (const [clause, ev] of [[2, pe.e2], [4, pe.e4]] as const) {
      if (!ev) continue;
      let eff: Sec14Eval = ev;
      if (ev.applied) {
        if (outs.some((o) => o.d.kept && through(o.d.path?.corpChain, ev.viaIndex))) {
          collector.anyApplied = true;
          continue;
        }
        eff = { applied: false, reason: "via_relationship_not_calculated", viaName: ev.viaName };
      }
      if (eff.applied) continue;
      if (eff.reason === "unconfirmed") collector.unconfirmed.add(`${pe.p.id}|${clause}`);
      else {
        const na = toNotApplied(pe.p.name.trim() || "(이름 없음)", clause, eff, recipientName);
        collector.notApplied.set(`${pe.p.id}|${clause}|${eff.reason}|${na.recipientName}`, na);
      }
    }
  }

  // ── §⑮ 배당공제 ─────────────────────────────────────────────────────────────
  //  1호는 직접 출자관계의 이익에서, 2호는 «수증자가 직접 보유한 법인» 묶음(V-14)의 이익에서 공제하고 음수는 영으로 본다.
  //  영업손실(세후영업이익 < 0)이면 관계별 gain이 음수 → `Math.max(0, ·)`로 공제 전에 0으로 자른다(RC-6-i).
  //  관계별 floor 합 = 간접 이익 합이라 `공제 ≤ 그 묶음 이익`이 등식으로 성립한다([S15-10] 부등식 불요).
  const directOut = outs.find((o) => o.d.kind === "direct");
  const directGain = directOut?.raw ?? 0;
  const directBase = Math.max(0, directGain);
  const sec15n1 = Math.min(computeSec15Clause1(r.dividendFromBeneficiary ?? 0, directBase, ctx.distributableProfit, r.directRatio), directBase);
  // 별지 제10호의3 부표5 마 ㉕㉖㉗ — 계산에 쓴 값을 관계 인덱스로 모은다(echo 전용, 산식 무관)
  const dividendEcho = new Map<number, RcDividendEcho>();
  if (directOut && (r.dividendFromBeneficiary ?? 0) > 0) {
    dividendEcho.set(outs.indexOf(directOut), {
      clause1: { income: r.dividendFromBeneficiary ?? 0, distributable: ctx.distributableProfit, directRatio: r.directRatio },
    });
  }

  const hopGain = new Map<number, number>();
  const hopHead = new Map<number, number>();
  outs.forEach((o, i) => {
    if (o.d.kind !== "indirect" || !o.d.kept || !o.d.path) return;
    const hop = o.d.path.firstHopIndex ?? 0;
    hopGain.set(hop, (hopGain.get(hop) ?? 0) + o.gain);
    if (!hopHead.has(hop)) hopHead.set(hop, i);
  });
  const deductionAt = new Map<number, number>();
  let sec15n2 = 0;
  for (const [hop, pathGain] of hopGain) {
    // 구 구현과 같은 «첫 일치 행» 해소(중복 행 입력의 기존 동작 보존)
    const corpIdx = nodes.findIndex((c) => c.corpShareholderId === nodes[hop].corpShareholderId);
    const corp = nodes[corpIdx];
    const owner = corp.owners.find((o) => o.individualId === r.id);
    if (!owner?.dividendIncome) continue;
    const holding = holdingInBeneficiary(corpIdx, nodes);
    const deduction = Math.min(
      computeSec15Clause2(owner.dividendIncome, pathGain, corp.distributableProfit ?? 0, ctx.distributableProfit, holding, owner.ratio),
      pathGain,
    );
    sec15n2 += deduction;
    deductionAt.set(hopHead.get(hop) as number, deduction);
    const holdingExact = exactNumberFrac(holding);
    dividendEcho.set(hopHead.get(hop) as number, {
      clause2: {
        income: owner.dividendIncome,
        corpDistributable: corp.distributableProfit ?? 0,
        beneficiaryDistributable: ctx.distributableProfit,
        ...(holdingExact ? { holdingInBeneficiary: holdingExact } : {}),
        ownerRatio: owner.ratio,
      },
    });
  }

  const indirectOuts = outs.filter((o) => o.d.kind === "indirect");
  const indirectGain = indirectOuts.reduce((a, o) => a + o.raw, 0);
  const indirectBase = indirectOuts.reduce((a, o) => a + o.gain, 0);
  const subtotal = directBase - sec15n1 + (indirectBase - sec15n2);

  const relations: RcRelationRow[] = outs.map((o, i) => {
    const dividendDeduction = o.d.kind === "direct" ? sec15n1 : (deductionAt.get(i) ?? 0);
    return {
      kind: o.d.kind,
      viaCorpNames: (o.d.path?.corpChain ?? []).map((idx) => nodeDisplayName(idx, nodes, shareholders)),
      ownershipRaw: o.d.raw,
      ownershipOver: toFrac(o.d.kept ? o.d.over : ZERO),
      ...(o.d.kept ? {} : { sec13Excluded: true as const }),
      commonExclusion,
      sec14Exclusion: o.sec14Exclusion,
      totalExclusion: o.totalExclusion,
      taxableSalesRatio: { numer: totalSales - o.totalExclusion, denom: totalSales },
      tradeRatioForGain: { numer: o.recNumer, denom: o.recDenom },
      tradeRatioOver: o.tradeOver,
      pretaxProfit: o.pretaxProfit,
      gain: o.gain,
      dividendDeduction,
      net: o.gain - dividendDeduction,
      sec14Items: o.items,
      salesRows: o.salesRows,
      ...(dividendEcho.has(i) ? { dividend: dividendEcho.get(i) } : {}),
      ...(o.d.kind === "indirect" && o.d.kept && o.d.path ? { hop: o.d.path.firstHopIndex ?? 0 } : {}),
    };
  });

  // 종전 필드 = «직접 출자관계 기준»(직접보유 0이면 첫 간접 관계) — 구 결과·기존 표 호환
  const rep = outs[0];
  return {
    recipientName,
    directGain,
    indirectGain,
    subtotal,
    pretaxProfit: rep.pretaxProfit,
    tradeRatioOver: rep.tradeOver,
    directRatioRaw: r.directRatio,
    indirectRatioRaw: toNumberFrac(ind),
    directOwnershipOver: toNumberFrac(directOver),
    indirectOwnershipOver: toNumberFrac(indirectOver),
    additionalExclusion: rep.sec14Exclusion,
    totalExclusion: rep.totalExclusion,
    dividendDeduction: sec15n1 + sec15n2,
    ...(excluded.length > 0 ? { sec13ExcludedCount: excluded.length } : {}),
    ...(rep.items.length > 0 ? { sec14Items: rep.items } : {}),
    relations,
  };
}

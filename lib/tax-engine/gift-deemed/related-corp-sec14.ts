/**
 * §45의3 일감몰아주기 — 상증령 §34의3⑭ **2호·4호** 판정 (수증자 단위, A안).
 *
 * ⑭ 본문: 「제13항에 따른 증여의제이익을 계산할 때 제10항 각 호의 어느 하나에 해당하지 아니하는 경우로서
 * 지배주주등의 출자관계별로 다음 각 호의 어느 하나에 해당하는 금액을 과세제외매출액에 포함하여 계산한다.
 * 이 경우 다음 각 호에 동시에 해당하는 경우에는 더 큰 금액으로 한다.」
 *
 * **A안(사용자 결정 2026-12-11)** — 2호·4호 금액은 그 수증자의 **모든 출자관계**(직접·간접)에 넣는다.
 * 현행 1호·3호와 같은 수증자 단위 `additionalExclusion`(매출처 단위 max, 매출처 간 합산)이다.
 * 「출자관계별로」의 적용 범위에 대한 해석례는 확보하지 못했다 → 결과에 확인 필요 고지(계획서 V-1).
 *
 * 판정 주체(계획서 §2 쟁점 4):
 *   엔진(그래프·명부)  경유 법인 존재 · 수증자가 그 법인을 경유하는 출자관계 · 4호 ⑱ 간접출자법인 · 4호 가목 (a)(b)
 *   사용자 선언(facts) 지주회사 해당·자회사/손자회사/자법인 관계·4호 가목 잔여·나목·다목 — 하나라도 false/누락이면
 *                      **불성립 + 확인 필요**(「모름」=혜택 불성립). 계산을 막지 않는다.
 * 비율 미입력(≤0)은 금액 0이다 — 자동 안분·자동 합산 fallback 없음(관문은 ⑧/⑫).
 */
import { safeMultiplyThenDivide } from "../tax-utils";
import { GIFT } from "../legal-codes/inheritance-gift";
import type { RcIntermediaryCorpItem, RcSalesPartner, RcShareholder } from "./types";
import type { RcSec14Link, RcSec14n2Facts, RcSec14n4Facts, Sec14NotApplied, Sec14NotAppliedReason } from "./related-corp-sec14-types";
import type { OwnershipPath } from "./related-corp-ownership-graph";
import type { Sec18Class } from "./related-corp-ownership-graph";
import { resolveRcSec14n4Era } from "./related-corp-era";

export interface Sec14Ctx {
  nodes: RcIntermediaryCorpItem[];
  shareholders: RcShareholder[];
  rulingGroupIds: string[];
  cls: Sec18Class;
  fiscalYearEndDate?: string;
}

export type Sec14Eval =
  | { applied: true; amount: number; viaName: string; viaIndex: number; stake: { numer: number; denom: number } }
  | { applied: false; reason: Sec14NotAppliedReason; viaName?: string; otherName?: string };

/** 노드 표시명 — 상위 전용 법인은 `name`, 직접 주주 노드는 주주 행 이름. 내부 id는 쓰지 않는다 */
export function nodeDisplayName(i: number, nodes: RcIntermediaryCorpItem[], shareholders: RcShareholder[]): string {
  const node = nodes[i];
  const own = node.name?.trim();
  if (own) return own;
  const row = shareholders.find((s) => s.id === node.corpShareholderId)?.name.trim();
  return row || "(이름 없음)";
}

const FACT_KEYS_2: (keyof RcSec14n2Facts)[] = ["holdingCompany", "beneficiaryIsSubOrGrandchild", "partnerIsOtherSubOrGrandchild"];
const FACT_KEYS_4: (keyof RcSec14n4Facts)[] = ["childCorpRelation", "noRulingHolding", "noCrossHolding", "noInterveningHolding"];

/** 선언 키가 하나라도 true가 아니거나 누락이면 미확인 */
const factsConfirmed = <F extends object>(facts: F | undefined, keys: (keyof F)[]): boolean =>
  !!facts && keys.every((k) => (facts as Record<string, unknown>)[k as string] === true);

/** ⑭의 기준 매출액 `base`(= 매출액 − ⑩ 금액, 재산세제과-228)에 보유비율을 곱한다 — 비율 미입력(≤0)은 undefined(자동 안분 없음) */
const stakeAmount = (base: number, link: RcSec14Link<object>): number | undefined =>
  link.stakeInPartner.numer > 0 && link.stakeInPartner.denom > 0
    ? safeMultiplyThenDivide(base, link.stakeInPartner.numer, link.stakeInPartner.denom)
    : undefined;

/** ⑭1호 매출처 판정 — 「제18항에 따른 간접출자법인인 특수관계법인」(⑱ 1호·2호·3호 중 하나) */
export function isSec18Partner(p: RcSalesPartner, nodes: RcIntermediaryCorpItem[], cls: Sec18Class): boolean {
  if (!p.isRelated || !p.intermediaryCorpShareholderId) return false;
  const idx = nodes.findIndex((c) => c.corpShareholderId === p.intermediaryCorpShareholderId);
  return idx >= 0 ? cls.sec18[idx] : false;
}

const viaIndex = (nodes: RcIntermediaryCorpItem[], id: string): number => nodes.findIndex((n) => n.corpShareholderId === id);

/**
 * ⑭**2호** — 지주회사의 자회사·손자회사인 수혜법인이 그 지주회사의 다른 자회사·손자회사인 특수관계법인과 거래한
 * 매출액 × 그 지주회사의 특수관계법인에 대한 주식보유비율. 단서 「지배주주등이 수혜법인 및 특수관계법인과 지주회사를 통하여
 * 각각 간접출자관계에 있는 경우로 한정한다」는 **수증자 단위**로 판정한다(`rulingPaths`: 이 수증자의 모든 간접출자관계).
 * ⚠️ 단서는 영 §34의3②의 「간접출자관계」(개인과 해당 법인 사이에 법인이 개재)를 쓰므로 ⑱ 간접출자법인일 것을 요구하지 않는다(V-12).
 */
export function evalSec14n2(p: RcSalesPartner, ctx: Sec14Ctx, rulingPaths: OwnershipPath[], base: number): Sec14Eval {
  const link = p.sec14n2;
  if (!link) return { applied: false, reason: "via_missing" };
  const via = viaIndex(ctx.nodes, link.viaCorpShareholderId);
  const viaName = via >= 0 ? nodeDisplayName(via, ctx.nodes, ctx.shareholders) : undefined;
  if (!factsConfirmed(link.facts, FACT_KEYS_2)) return { applied: false, reason: "unconfirmed", viaName };
  if (via < 0) return { applied: false, reason: "via_missing" };
  const amount = stakeAmount(base, link);
  if (amount === undefined) return { applied: false, reason: "stake_missing", viaName };
  if (!rulingPaths.some((path) => path.corpChain?.includes(via)))
    return { applied: false, reason: "recipient_not_through_via", viaName };
  return { applied: true, amount, viaName: viaName as string, viaIndex: via, stake: link.stakeInPartner };
}

/**
 * ⑭**4호** — 제18항에 따른 간접출자법인의 자법인에 해당하는 수혜법인이 그 간접출자법인의 다른 자법인에 해당하는 특수관계법인과
 * 거래한 경우로서 가·나·다목을 모두 충족하는 경우 매출액 × 그 간접출자법인의 특수관계법인에 대한 주식보유비율.
 *   가목 verbatim: 「지배주주등 및 지배주주의 특수관계인(그 간접출자법인은 제외한다)이 수혜법인 및 특수관계법인의 주식등을 보유하지 않을 것」
 *   → (a) 지배주주등(self/relative 개인)의 수혜법인 직접 보유 · (b) 그 간접출자법인 외의 ⑱ 1호·2호 법인(= 영 §2의2①6호·7호 특수관계인)의
 *     수혜법인 직접 보유는 **명부로 판정**(보유는 직접·간접 구분 없이 「보유」 — V-3). 특수관계법인 쪽 보유는 입력이 없어 선언이다.
 */
export function evalSec14n4(p: RcSalesPartner, ctx: Sec14Ctx, recipientPaths: OwnershipPath[], base: number): Sec14Eval {
  const link = p.sec14n4;
  if (!link) return { applied: false, reason: "via_missing" };
  const via = viaIndex(ctx.nodes, link.viaCorpShareholderId);
  const viaName = via >= 0 ? nodeDisplayName(via, ctx.nodes, ctx.shareholders) : undefined;
  if (!factsConfirmed(link.facts, FACT_KEYS_4)) return { applied: false, reason: "unconfirmed", viaName };
  if (via < 0) return { applied: false, reason: "via_missing" };
  const amount = stakeAmount(base, link);
  if (amount === undefined) return { applied: false, reason: "stake_missing", viaName };
  if (!ctx.cls.sec18[via]) return { applied: false, reason: "via_not_sec18", viaName };
  if (!recipientPaths.some((path) => path.corpChain?.includes(via)))
    return { applied: false, reason: "recipient_not_through_via", viaName };
  if (!resolveRcSec14n4Era(ctx.fiscalYearEndDate).applicable) return { applied: false, reason: "era_before_filing", viaName };
  if (ctx.shareholders.some((s) => !s.isCorporate && ctx.rulingGroupIds.includes(s.id) && s.directRatio.numer > 0))
    return { applied: false, reason: "ruling_holds_beneficiary", viaName };
  const other = ctx.nodes.findIndex(
    (n, i) => i !== via && (ctx.cls.c1[i] || ctx.cls.c2[i]) && n.stakeInBeneficiary.numer > 0,
  );
  if (other >= 0)
    return {
      applied: false,
      reason: "other_sec18_holds_beneficiary",
      viaName,
      otherName: nodeDisplayName(other, ctx.nodes, ctx.shareholders),
    };
  return { applied: true, amount, viaName: viaName as string, viaIndex: via, stake: link.stakeInPartner };
}

/** 미적용 사유 한 줄 안내(표시명만) — UI 계획 §6.3 */
export function sec14NotAppliedText(clause: 2 | 4, ev: Extract<Sec14Eval, { applied: false }>): string {
  const via = ev.viaName ?? "(선택 없음)";
  switch (ev.reason) {
    case "unconfirmed":
      return `⑭${clause}호 — 요건 확인이 끝나지 않아 적용하지 않았습니다 (모름은 적용하지 않습니다)`;
    case "via_missing":
      return `⑭${clause}호 — 선택한 법인이 간접출자법인 목록에 없어 적용하지 않았습니다`;
    case "stake_missing":
      return `⑭${clause}호 — 「${via}」의 특수관계법인에 대한 주식보유비율이 입력되지 않아 적용하지 않았습니다`;
    case "recipient_not_through_via":
      return clause === 2
        ? `⑭2호 — 이 수증자는 지주회사 「${via}」를 통한 출자관계가 없습니다 (${GIFT.RELATED_CORP_SEC14_HOLDING} 단서)`
        : `⑭4호 — 이 수증자는 간접출자법인 「${via}」를 통한 출자관계가 없습니다`;
    case "via_not_sec18":
      return `⑭4호 — 「${via}」는 ${GIFT.RELATED_CORP_SEC18}에 따른 간접출자법인(1호·2호·3호)에 해당하지 않습니다`;
    case "era_before_filing":
      return "⑭4호 — 영 제30391호 부칙 제6조에 따라 2020.2.11. 이후 신고하는 분부터 적용되므로 이 사업연도에는 적용하지 않았습니다";
    case "ruling_holds_beneficiary":
      return "⑭4호 가목 — 지배주주등이 수혜법인의 주식등을 보유하고 있어 적용하지 않았습니다";
    case "via_relationship_not_calculated":
      return `⑭${clause}호 — 「${via}」를 경유하는 출자관계가 이 수증자의 계산 대상(간접출자법인 사슬·간접보유비율 1천분의 1 이상)에 없어 적용하지 않았습니다`;
    case "other_sec18_holds_beneficiary":
      return `⑭4호 가목 — 간접출자법인 「${via}」 외의 지배주주 특수관계인 「${ev.otherName ?? "(이름 없음)"}」이 수혜법인의 주식등을 보유하고 있어 적용하지 않았습니다`;
  }
}

export function toNotApplied(
  partnerName: string,
  clause: 2 | 4,
  ev: Extract<Sec14Eval, { applied: false }>,
  recipientName?: string,
): Sec14NotApplied {
  return {
    partnerName,
    clause,
    ...(ev.viaName ? { viaCorpName: ev.viaName } : {}),
    ...(recipientName ? { recipientName } : {}),
    reason: ev.reason,
    text: sec14NotAppliedText(clause, ev),
  };
}

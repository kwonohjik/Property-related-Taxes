/**
 * §45의3 일감몰아주기 — 상증령 §34의3⑭ 2호·4호 / ⑱ 분류의 **결과 echo·고지 조립**(순수 함수).
 * `related-corp.ts`를 ≤700줄로 두려고 분리했다. 문자열에는 **표시명만** 쓴다(내부 id 금지 — 계획서 E-7).
 */
import { isSec18Partner } from "./related-corp-sec14";
import { isRcSec14Candidate } from "./related-corp-helpers";
import { nodeDisplayName } from "./related-corp-sec14";
import { GIFT } from "../legal-codes/inheritance-gift";
import { GIFT_RULING } from "../legal-codes/inheritance-gift";
import type { RcIntermediaryCorpItem, RcSalesPartner, RcShareholder } from "./types";
import type { Sec14NotApplied, Sec18ClassificationItem } from "./related-corp-sec14-types";
import type { FracBig, Sec18Class } from "./related-corp-ownership-graph";

/** 수증자 루프 동안 모으는 ⑭2·4호 판정 결과 */
export interface Sec14Collector {
  /** 선언 미확인으로 불성립한 «매출처|호» */
  unconfirmed: Set<string>;
  /** 그 밖의 불성립 사유(중복 제거) */
  notApplied: Map<string, Sec14NotApplied>;
  /** ⑭2호·4호가 하나라도 적용됐는가 */
  anyApplied: boolean;
  /** ⑩ 호를 고른 매출처의 잔여 매출에 ⑭2·4호를 적용했는가(잔여 적용은 ⑭3호 재산세제과-228·⑭1호 상속증여세과-517만 명시) */
  remainderApplied: boolean;
}

export const newSec14Collector = (): Sec14Collector => ({ unconfirmed: new Set(), notApplied: new Map(), anyApplied: false, remainderApplied: false });

/** 분수 → 「12.34」(% 값, 소수 2자리 내림) */
function pctText(f: FracBig): string {
  if (f.denom <= 0n) return "0.00";
  const h = (f.numer * 10_000n) / f.denom;
  return (Number(h) / 100).toFixed(2);
}

/** ⑱ 분류 echo — 법인별 1·2·3호 해당 여부와 판정 근거(풀어쓰기) */
export function buildSec18Classification(
  nodes: RcIntermediaryCorpItem[],
  shareholders: RcShareholder[],
  cls: Sec18Class,
): Sec18ClassificationItem[] {
  return nodes.map((_, i) => {
    const clauses: (1 | 2 | 3)[] = [];
    if (cls.c1[i]) clauses.push(1);
    if (cls.c2[i]) clauses.push(2);
    if (cls.c3[i]) clauses.push(3);
    const reasons: string[] = [];
    if (cls.c1[i]) reasons.push(`지배주주등이 출자한 비율 합계 ${pctText(cls.basis1[i])}% — 100분의 30 이상 (${GIFT.RELATED_CORP_SEC18}1호)`);
    if (cls.c2[i] && !cls.c1[i]) // 1호를 충족하면 2호 판정 근거는 중복이라 문구에서 생략(clauses에는 남는다)
      reasons.push(`지배주주등 및 제1호 법인이 출자한 비율 합계 ${pctText(cls.basis2[i])}% — 100분의 50 이상 (${GIFT.RELATED_CORP_SEC18}2호)`);
    if (cls.c3[i]) reasons.push(`제1호·제2호 법인과 수혜법인 사이에 주식등의 보유를 통하여 개재된 법인 (${GIFT.RELATED_CORP_SEC18}3호)`);
    if (clauses.length === 0)
      reasons.push(
        `지배주주등이 출자한 비율 합계 ${pctText(cls.basis1[i])}%(100분의 30 미만)이고 제1호·제2호 법인과 수혜법인 사이에 개재되지도 않아 간접보유비율에서 제외했습니다 (${GIFT.RELATED_CORP_SEC18})`,
      );
    return {
      corpName: nodeDisplayName(i, nodes, shareholders),
      clause: clauses[0] ?? null,
      clauses,
      basisPct: `${pctText(cls.c1[i] || !cls.c2[i] ? cls.basis1[i] : cls.basis2[i])}%`,
      reason: reasons.join(" · "),
      counted: cls.sec18[i],
    };
  });
}

export interface Sec14Notices {
  sec14ScopeNotice?: string;
  sec14UnconfirmedNotice?: string;
  sec14GroupNotApplied?: Sec14NotApplied[];
  sec14Clause24Notice?: string;
  sec14RemainderNotice?: string;
}

/** ⑭2·4호 고지 4종 — 모두 «여지·사실이 있을 때만» 붙는다(상시 노출 금지) */
export function buildSec14Notices(
  collector: Sec14Collector,
  nodes: RcIntermediaryCorpItem[],
  partners: RcSalesPartner[],
  cls: Sec18Class,
): Sec14Notices {
  // 2·4호가 «더 큰 금액»이 될 여지: 간접출자법인(노드)이 있고, ⑩ 미해당·⑭1호 아닌 특수관계 매출처 중 2·4호를 입력하지 않은 것
  const open = partners.filter(
    (p) =>
      isRcSec14Candidate(p) &&
      !isSec18Partner(p, nodes, cls) &&
      !p.sec14n2 &&
      !p.sec14n4,
  );
  const out: Sec14Notices = {};
  if (nodes.length > 0 && open.length > 0)
    out.sec14ScopeNotice =
      `상증령 §34의3⑭ 2호(지주회사의 다른 자회사 또는 손자회사와의 거래)·4호(간접출자법인의 다른 자법인과의 거래)에 ` +
      `해당하는지 매출처 카드에서 확인하세요. 해당 법인을 선택하지 않은 특수관계법인 매출처 ${open.length}곳은 두 호의 ` +
      `과세제외매출액을 반영하지 않았습니다 — 해당하면 과세제외매출액이 늘어 증여의제이익이 줄 수 있습니다.`;
  if (collector.unconfirmed.size > 0)
    out.sec14UnconfirmedNotice =
      `⑭2호/⑭4호의 요건 확인이 끝나지 않은 매출처 ${collector.unconfirmed.size}곳은 해당 호를 적용하지 않고 계산했습니다 — ` +
      "요건을 확인한 뒤 체크하면 과세제외매출액이 늘어 증여의제이익이 줄 수 있습니다.";
  if (collector.notApplied.size > 0) out.sec14GroupNotApplied = [...collector.notApplied.values()];
  if (collector.anyApplied)
    out.sec14Clause24Notice =
      `${GIFT.RELATED_CORP_SEC14} 2호·4호의 과세제외매출액은 해당 지주회사·간접출자법인을 경유하는 출자관계에만 적용해 계산했습니다 ` +
      `(⑭ 본문 「출자관계별로」 · ${GIFT_RULING.RC_SEC14_ADDITIONAL} — 국세청 신고안내의 사례는 1호·3호이므로 2호·4호 정면 사례는 확인이 필요합니다). ` +
      `⑭4호의 간접출자법인 주식보유비율은 ${GIFT_RULING.RC_HOLDING_RATIO}이 ⑭2호·3호에 대해 확인한 직접+간접 합산을 준용했습니다(확인 필요).`;
  if (collector.remainderApplied)
    out.sec14RemainderNotice =
      `⑩3호를 고른 매출처는 ⑩ 금액을 뺀 나머지 매출액에 ⑭를 적용했습니다. 해석례는 ⑭3호(${GIFT_RULING.RC_REMAINDER})와 ` +
      `⑭1호(${GIFT_RULING.RC_SEC14_1_REMAINDER})만 명시하고 있어 ⑭2호·4호에 같은 방식을 적용한 것은 확인이 필요합니다` +
      "(제외액 합계가 매출액을 넘지 않도록 하는 취지).";
  return out;
}

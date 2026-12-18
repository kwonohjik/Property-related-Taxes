/**
 * ③ 유보금액 — 제50호(을) 행 질문(J-1) 중 작성방법 문언이 답을 정하는 행을 「자동 판정」으로 옮긴다
 * (계획 `docs/00-pm/unlisted-stock-pdf-net-asset-automation.plan.md` §3 · 사용자 결정 Q-A~Q-D (a)). 순수 함수.
 *
 * - 금액 효과: ㉠·㉡·㉢은 모두 「뺀다」(`lib/tax-engine/property-valuation/corp-tax-reserved.ts` — `included`만 합산).
 *   규칙은 「뺀다/넣는다」를 문언으로 정하고, ㉡·㉢ 표시는 평가서 기재 근거다.
 * - 어느 규칙에도 걸리지 않으면 지금처럼 묻는다. 답(J-11·J-16)으로 평가 행이 생기면 다시 판정한다(R-3 — 호출할 때 넘긴다).
 */
import type { BalanceSheetDoc, ExtractedDocument } from "./document-schemas";
import { normalizeAccount } from "./mapping-dictionary";
import type { PendingItem } from "./pending";

const BASIS = "부표3 제2쪽 작성방법 3";
/** R-1x — 자산 취득에 딸린 손금산입 유보: ㉡(이름)·㉢(자산) 중 어느 쪽인지 문언이 가르지 않는다(V-2) */
const ASK = /일시상각충당금|압축기장충당금|국고보조금/;
/** R-1 */
const ALLOWANCE = /충당(금|부채)|준비금/;
/** R-2 — 작성방법 15가 「단체퇴직급여충당금」을 제충당금으로 든다(Q-B) */
const RETIREMENT_PLAN = /퇴직연금|단체퇴직/;
/** R-5 */
const DEPRECIATION = /감가상각|상각부인/;
/** R-4 — 제50호(을) 과목 → 재무상태표 부채 계정 */
const LIABILITY_SYNONYM: Record<string, string> = { 미확정비용: "미지급비용" };

/** 계정 비교 키 — 공백 · 끝 괄호 설명(「구축물(국고보조금 차감 전)」) · 끝 번호(「건물 1」)를 뗀다 */
export const accountKey = (s: string) => normalizeAccount(s).replace(/\(.*\)$/, "").replace(/\d+$/, "");

export type ReservedContext = {
  /** 상증법으로 평가한 자산(문서 평가차이 행 + 답으로 생긴 행)의 계정 키 */
  valuedAssets: ReadonlySet<string>;
  /** 다시 평가한 부채의 계정 키 — 이 부채의 유보는 자동으로 넣지 않는다 */
  revaluedLiabilities: ReadonlySet<string>;
};

type Line = BalanceSheetDoc["lines"][number];

/** 상각자산 = 바로 뒤에 「감가상각누계액」 차감 계정이 붙은 자산 계정(토지·건설중인자산은 붙지 않는다) */
function depreciableAssets(lines: readonly Line[]): { key: string; label: string; net: number }[] {
  return lines.flatMap((l, i) => {
    if (l.section !== "asset" || l.isSubtotal || l.isContra) return [];
    const contras: Line[] = [];
    for (const n of lines.slice(i + 1)) {
      if (!n.isContra || n.isSubtotal) break;
      contras.push(n);
    }
    if (!contras.some((c) => /감가상각누계액/.test(normalizeAccount(c.account)))) return [];
    return [{ key: accountKey(l.account), label: l.account, net: l.amount.amount - contras.reduce((s, c) => s + c.amount.amount, 0) }];
  });
}

export function judgeReserved(items: readonly PendingItem[], bundle: readonly ExtractedDocument[], ctx: ReservedContext): PendingItem[] {
  const bs = bundle.find((d): d is Extract<ExtractedDocument, { kind: "bs_fiscal" | "bs_valuation" }> => d.kind === "bs_valuation");
  const lines = bs?.data.lines ?? [];
  const liabilities = new Set(lines.filter((l) => l.section === "liability" && !l.isSubtotal).map((l) => accountKey(l.account)));
  const depreciable = depreciableAssets(lines);

  return items.map((p) => {
    if (p.code !== "J-1" || !p.account) return p;
    const k = accountKey(p.account);
    const auto = (treatment: "excluded_allowance" | "excluded_valued_asset" | "included", basis: string): PendingItem => ({
      ...p,
      auto: { answer: { code: "J-1", treatment }, basis },
    });
    if (ASK.test(k)) return p;
    if (ALLOWANCE.test(k)) return auto("excluded_allowance", `${BASIS} ㉡ — 제충당금·제준비금을 부인한 유보액`);
    if (RETIREMENT_PLAN.test(k)) return auto("excluded_allowance", `${BASIS} ㉡ — 작성방법 15가 「단체퇴직급여충당금」을 제충당금으로 듭니다`);
    if (ctx.valuedAssets.has(k)) return auto("excluded_valued_asset", `${BASIS} ㉢ — 상증법으로 평가한 자산 「${p.account}」의 가액에 포함된 유보액`);
    if (DEPRECIATION.test(k)) {
      const valued = depreciable.filter((d) => ctx.valuedAssets.has(d.key));
      const book = depreciable.filter((d) => !ctx.valuedAssets.has(d.key));
      if (depreciable.length > 0 && book.length === 0) {
        return auto("excluded_valued_asset", `${BASIS} ㉢ — 상각자산(${valued.map((d) => d.label).join("·")}) 전부를 상증법으로 평가했습니다`);
      }
      // Q-D (a): 일부만 평가 — 어느 자산의 유보인지 문서가 말하지 않는다. 목록을 붙여 묻는다
      return {
        ...p,
        related: [
          ...valued.map((d) => ({ label: `상증법 평가 — ${d.label}(장부 순액)`, amount: d.net })),
          ...book.map((d) => ({ label: `장부 유지 — ${d.label}(장부 순액)`, amount: d.net })),
        ],
      };
    }
    const liability = LIABILITY_SYNONYM[k] ?? k;
    if (liabilities.has(liability) && !ctx.revaluedLiabilities.has(liability)) {
      return auto("included", `${BASIS} — 빼는 것은 ㉠~㉢뿐입니다. 부채 계정 「${liability}」의 유보는 제충당금·제준비금(㉡)도 평가한 자산(㉢)도 아닙니다`);
    }
    return p;
  });
}

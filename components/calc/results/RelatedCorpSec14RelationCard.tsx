"use client";

/**
 * §45의3 일감몰아주기 결과 — ⑭ 추가 과세제외매출액을 **출자관계별로** 보이는 카드 (매출처 중심 · 관계는 줄).
 *
 * 한 매출처 아래에 「직접 출자관계 → ⑭3호 …」 「㈜군산 경유 → ⑭1호 전액 …」처럼 관계마다 채택된 호를 한 줄씩 적고,
 * 끝에 관계별 과세제외매출액(공통 ⑩ + 추가 ⑭) 표를 둔다. 열을 늘리지 않고 줄을 늘려 A4 인쇄 잘림(BFM-1)을 피한다.
 * 금액·잔여 매출액은 엔진 값 그대로(UI 산술 없음). 옛 저장 결과(`relations` 없음)는 종전 `Sec14DetailCard`가 그린다.
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";
import type { RcRelationRow, Sec14Item } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import { GIFT_RULING } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { ratioPctText, relationLabel } from "./related-corp-relation-utils";

const AMT = "font-mono tabular-nums whitespace-nowrap";
type Cand = Sec14Item["candidates"][number];

const clauseLabel = (c: 1 | 2 | 3 | 4): string => `⑭${c}호`;

/** `sec10_3` → 「⑩3호」, `sec10_5_2` → 「⑩5의2호」 */
export function sec10ClauseLabel(code: string): string {
  const n = code.replace(/^sec10_/, "").replace("_", "의");
  return `⑩${n}호`;
}

/** 한 후보의 산식 한 줄 — 기준 금액은 ⑩ 금액을 뺀 잔여 매출액(⑩ 호가 없으면 매출액) */
function candidateLine(base: number, hasCommon: boolean, c: Cand, partnerName: string): string {
  const label = hasCommon ? `잔여 매출액 ${formatKRW(base)}원` : `매출액 ${formatKRW(base)}원`;
  if (c.notApplied) return `${clauseLabel(c.clause)} 미적용 — ${c.notApplied}`;
  const stake = c.stake ? ratioPctText(c.stake) : "";
  switch (c.clause) {
    case 1:
      return `${label} 전액 (간접출자법인 「${c.viaCorpName ?? partnerName}」에 대한 매출) = 과세제외 ${formatKRW(c.amount)}원 — 상증령 §34의3⑭1호`;
    case 2:
      return `${label} × 지주회사 「${c.viaCorpName ?? ""}」의 특수관계법인에 대한 주식보유비율 ${stake} = 과세제외 ${formatKRW(c.amount)}원 — 상증령 §34의3⑭2호`;
    case 3:
      return `${label} × 지배주주등의 특수관계법인에 대한 주식보유비율 ${stake} = 과세제외 ${formatKRW(c.amount)}원 — 상증령 §34의3⑭3호`;
    case 4:
      return `${label} × 간접출자법인 「${c.viaCorpName ?? ""}」의 특수관계법인에 대한 주식보유비율 ${stake} = 과세제외 ${formatKRW(c.amount)}원 — 상증령 §34의3⑭4호`;
  }
}

interface PartnerRow {
  name: string;
  /** relation index → 그 관계의 Sec14Item (이 매출처가 그 관계에 없으면 undefined) */
  perRel: (Sec14Item | undefined)[];
}

/** 관계별 `sec14Items`를 매출처 기준으로 돌려 세운다(같은 이름은 n번째끼리 짝) */
function pivot(rels: readonly RcRelationRow[]): PartnerRow[] {
  const order: string[] = [];
  const map = new Map<string, PartnerRow>();
  rels.forEach((rel, k) => {
    const seen = new Map<string, number>();
    for (const it of rel.sec14Items) {
      const n = (seen.get(it.partnerName) ?? 0) + 1;
      seen.set(it.partnerName, n);
      const key = `${it.partnerName}#${n}`;
      let row = map.get(key);
      if (!row) {
        row = { name: it.partnerName, perRel: rels.map(() => undefined) };
        map.set(key, row);
        order.push(key);
      }
      row.perRel[k] = it;
    }
  });
  return order.map((k) => map.get(k)!);
}

function PartnerBlock({ p, rels, ri, pi }: { p: PartnerRow; rels: readonly RcRelationRow[]; ri: number; pi: number }) {
  const any = p.perRel.find((x): x is Sec14Item => x !== undefined)!;
  const hasCommon = !!any.commonClause;
  const base = any.remainderSales ?? any.salesAmount;
  // 모든 관계에서 같은 «미적용» 사유는 한 줄로 합친다(관계가 많을 때 줄 폭주 방지 — 표시 전용)
  const clauses = ([1, 2, 3, 4] as const).filter((cl) => p.perRel.some((it) => it?.candidates.some((c) => c.clause === cl && c.notApplied)));
  const skipLine = (cl: 1 | 2 | 3 | 4): { text: string; perRel: false } | { perRel: true } => {
    const texts = p.perRel.map((it) => it?.candidates.find((c) => c.clause === cl && c.notApplied));
    const present = texts.filter((c): c is Cand => !!c);
    const allSame = present.length === p.perRel.filter(Boolean).length && present.every((c) => c.notApplied === present[0].notApplied);
    return allSame ? { text: candidateLine(base, hasCommon, present[0], p.name), perRel: false } : { perRel: true };
  };
  return (
    <li data-testid={`rc-sec14-item-${ri}-${pi}`}>
      <span className="font-medium">매출처 「{p.name}」</span> 매출액 <span className={AMT}>{formatKRW(any.salesAmount)}원</span>
      {hasCommon && (
        <span className="block text-muted-foreground" data-testid={`rc-sec14-common-${ri}-${pi}`}>
          {sec10ClauseLabel(any.commonClause!)} 과세제외 <span className={AMT}>{formatKRW(any.commonExcludedAmount ?? 0)}원</span> (모든 출자관계 공통)
          → 잔여 매출액 <span className={AMT}>{formatKRW(base)}원</span>에 ⑭를 적용합니다 ({GIFT_RULING.RC_REMAINDER} · {GIFT_RULING.RC_SEC14_1_REMAINDER})
        </span>
      )}
      {rels.map((rel, k) => {
        const it = p.perRel[k];
        if (!it) return null;
        const applied = it.candidates.filter((c) => !c.notApplied && c.amount > 0);
        const win = it.candidates.find((c) => c.clause === it.appliedClause && !c.notApplied);
        const others = applied.filter((c) => c !== win);
        return (
          <span key={k} className="block" data-testid={`rc-sec14-rel-${ri}-${pi}-${k}`}>
            <span className="text-sky-700 dark:text-sky-300">{relationLabel(rel)}</span> —{" "}
            {win ? (
              <>
                {candidateLine(base, hasCommon, win, p.name)}
                {others.length > 0 && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({others.map((o) => `${clauseLabel(o.clause)} ${formatKRW(o.amount)}원`).join(", ")}과 동시에 해당하여 더 큰 금액 적용)
                  </span>
                )}
              </>
            ) : (
              <span className="text-muted-foreground">적용된 호 없음 — 과세제외 0원</span>
            )}
          </span>
        );
      })}
      {clauses.map((cl) => {
        const s = skipLine(cl);
        if (!s.perRel)
          return (
            <span key={cl} className="block text-muted-foreground" data-testid={`rc-sec14-skip-${ri}-${pi}-${cl}`}>
              모든 출자관계 — {s.text}
            </span>
          );
        return rels.map((rel, k) => {
          const c = p.perRel[k]?.candidates.find((x) => x.clause === cl && x.notApplied);
          if (!c) return null;
          return (
            <span key={`${cl}-${k}`} className="block text-muted-foreground" data-testid={`rc-sec14-skip-${ri}-${pi}-${cl}-${k}`}>
              {relationLabel(rel)} — {candidateLine(base, hasCommon, c, p.name)}
            </span>
          );
        });
      })}
    </li>
  );
}

export function Sec14RelationCard({ breakdown }: { breakdown: RcRecipientBreakdown[] }) {
  const rows = breakdown
    .map((r, ri) => ({ r, ri }))
    .filter(({ r }) => (r.relations ?? []).some((rel) => rel.sec14Items.length > 0));
  if (rows.length === 0) return null;
  return (
    <div data-testid="rc-sec14-detail">
      <ToneCard tone="violet" title="출자관계별 추가 과세제외매출액 (상증령 §34의3⑭)" bodyClassName="space-y-3">
        <p className="text-caption text-muted-foreground">
          ⑭1호는 그 간접출자법인을, ⑭2호는 그 지주회사를, ⑭4호는 그 간접출자법인을 경유하는 출자관계에만 적용하고 ⑭3호는 모든 출자관계에 적용합니다.
          ⑭1호는 간접출자관계에서만 적용하고({GIFT_RULING.RC_SEC14_1_INDIRECT_ONLY}), 출자관계 사슬 중간에 있는 간접출자법인에 대한 매출도
          그 출자관계에서 과세제외매출액에 넣습니다({GIFT_RULING.RC_CHAIN_PER_RELATION}).
          동시에 해당하면 더 큰 금액을 적용하고, 매출처가 둘 이상이면 각각의 금액을 합합니다 (상증령 §34의3⑬·⑭ · {GIFT_RULING.RC_SEC14_ADDITIONAL}).
        </p>
        {rows.map(({ r, ri }) => {
          const rels = r.relations ?? [];
          return (
            <div key={ri} data-testid={`rc-sec14-recipient-${ri}`}>
              <p className="text-sm font-medium text-violet-700 dark:text-violet-300">{r.recipientName.trim() || "지배주주등"}</p>
              <ul className="mt-1 space-y-1.5 text-xs">
                {pivot(rels).map((p, pi) => (
                  <PartnerBlock key={pi} p={p} rels={rels} ri={ri} pi={pi} />
                ))}
              </ul>
              <div className="mt-2 overflow-x-auto print:overflow-visible" data-testid={`rc-sec14-total-${ri}`}>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-caption text-muted-foreground">
                      <th className="text-left">출자관계</th>
                      <th className="text-right">공통 과세제외매출액(§⑩)</th>
                      <th className="text-right">출자관계별 추가 과세제외매출액(§⑭)</th>
                      <th className="text-right">과세제외매출액 합계</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rels.map((rel, k) => (
                      <tr key={k} className="border-t border-violet-100 align-top dark:border-violet-900" data-testid={`rc-sec14-total-${ri}-${k}`}>
                        <td className="py-1 pr-2">{relationLabel(rel)}</td>
                        <td className={`py-1 text-right ${AMT}`}>{formatKRW(rel.commonExclusion)}원</td>
                        <td className={`py-1 text-right ${AMT}`}>{formatKRW(rel.sec14Exclusion)}원</td>
                        <td className={`py-1 text-right font-semibold ${AMT}`}>{formatKRW(rel.totalExclusion)}원</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-caption text-muted-foreground">
                과세매출비율 = 1 − <Frac top="과세제외매출액" bottom="총매출액" /> — 세후영업이익과 거래비율 계산에 이 금액을 출자관계별로 반영합니다 (상증령 §34의3⑫3호)
              </p>
            </div>
          );
        })}
      </ToneCard>
    </div>
  );
}

/**
 * 일괄양도·축 B 결과의 「양도가액 안분」(또는 「양도가액 지분 배분」) 표 — `BundledAllocationCard.tsx`에서 분리(800줄 정책).
 *
 * 일반건물 축 B(같은 물건 지분 분할)는 지분마다 그 지분 안에서 토지·건물을 물건 기준시가로 다시 안분한다(영 §166⑥ ·
 * `general-building-fractional.ts`). 행 기준시가는 물건 전체 값, 비율은 지분 안 비율이라 행을 이어 붙이면 합계 기준시가가
 * 지분 수 배가 되고 합계 비율 「100%」가 행 비율 합과 어긋났다(계획서 `one-house-display-remaining-4.plan.md` D4).
 * 그때는 지분마다 머리 행(지분 이름 — route echo · 지분 양도가액) → 행 → 소계로 묶고, 맨 아래 합계는 양도가액만 적는다
 * (사용자 결정 P4-Q8 (a)·P4-Q9). 그 밖의 표는 종전 그대로다(합계 기준시가 = 행 합 · #4698).
 */
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { BundledApportionmentResult } from "@/lib/tax-engine/bundled-sale-apportionment";
import type { AggregateTransferResult } from "@/lib/tax-engine/transfer-tax-aggregate";
import { shareIndexOf } from "@/lib/tax-engine/general-building-share-id";
import { shareName } from "@/components/calc/results/transfer/gb-result-block-views";

type Row = BundledApportionmentResult["apportioned"][number];
interface ShareGroup {
  key: string;
  name: string;
  rows: Row[];
}

/**
 * 일반건물 축 B 지분 묶음 — 행이 모두 지분 접미사(`#k`)를 갖고, 지분마다 route echo(이름·지분율 `shareBlockEcho`)가 있을 때만.
 * 지분 echo는 축 B 일반건물 route(`general-building-fractional.ts` `assembleShareDetail`)만 싣는다 — 이것이 축 B 판정이다.
 * 함께 양도 일반건물(`land#asset-…`)·옛 결과(echo 없음)·지분마다 한 행인 축 B(`shareOnlyAllocation` — 지분 배분 표)는 묶지 않는다(`undefined`).
 */
function gbShareGroupsOf(apportionment: BundledApportionmentResult, aggregated: AggregateTransferResult, shareOnlyAllocation: boolean): ShareGroup[] | undefined {
  const detail = aggregated.generalBuildingValuationDetail;
  const blocks = detail?.shareBlockEcho;
  if (shareOnlyAllocation || !blocks) return undefined;
  const groups = new Map<string, ShareGroup>();
  for (const row of apportionment.apportioned) {
    const k = shareIndexOf(row.assetId);
    const key = k === undefined ? undefined : String(k);
    if (key === undefined || !blocks[key]) return undefined;
    const g = groups.get(key) ?? { key, name: shareName(blocks[key]), rows: [] };
    g.rows.push(row);
    groups.set(key, g);
  }
  return groups.size > 0 ? [...groups.values()] : undefined;
}

interface Props {
  apportionment: BundledApportionmentResult;
  aggregated: AggregateTransferResult;
  shareOnlyAllocation: boolean;
  hideStdColumn: boolean;
}

export function BundledAllocationTable({ apportionment, aggregated, shareOnlyAllocation, hideStdColumn }: Props) {
  const shareGroups = gbShareGroupsOf(apportionment, aggregated, shareOnlyAllocation);
  const sum = (rows: Row[], pick: (r: Row) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const rowOf = (a: Row) => (
    <tr key={a.assetId} className="border-b last:border-0 text-sm">
      <td className="py-1.5 pr-2">{a.assetLabel}</td>
      {!hideStdColumn && <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{formatKRW(a.standardPriceAtTransfer)}</td>}
      <td className="py-1.5 pr-2 text-right text-muted-foreground">{(a.displayRatio * 100).toFixed(2)}%</td>
      <td className="py-1.5 text-right font-mono tabular-nums font-medium">{formatKRW(a.allocatedSalePrice)}</td>
    </tr>
  );
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        {/* 지분마다 한 행인 축 B는 양도가액이 「총양도가 × 지분율」이다 — 기준시가 안분(영 §166⑥)이 아니라 기준시가 열(0원)·조문 배지를 그리지 않는다(`shareOnlyAllocation`). */}
        <h3 className="font-semibold text-base">{shareOnlyAllocation ? "양도가액 지분 배분" : "양도가액 안분"}</h3>
        {!shareOnlyAllocation && <LawArticleModal legalBasis={apportionment.legalBasis} />}
      </div>
      <table className="w-full">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="pb-1 pr-2 text-left font-normal">구분</th>
            {!hideStdColumn && <th className="pb-1 pr-2 text-right font-normal">기준시가</th>}
            <th className="pb-1 pr-2 text-right font-normal">{shareOnlyAllocation ? "지분율" : "비율"}</th>
            <th className="pb-1 text-right font-normal">{shareOnlyAllocation ? "양도가액" : "안분 양도가액"}</th>
          </tr>
        </thead>
        <tbody>
          {shareGroups
            ? shareGroups.flatMap((g) => [
                // 지분 머리 행 — 지분 양도가액 = 그 지분 카드 양도가액(엔진 값)의 합. route echo(`shareFormulaEcho`)는 쓰지 않는다:
                // 부담부증여는 지분 양도가액을 §159가 정해 echo(총양도가 × 지분율, 마지막 지분 잔액 흡수)와 1~2원 갈린다(Fable 실측).
                <tr key={`head-${g.key}`} data-share-head className="border-b bg-muted/40 text-sm font-medium">
                  <td className="py-1.5 pr-2" colSpan={hideStdColumn ? 2 : 3}>{g.name}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{formatKRW(sum(g.rows, (r) => r.allocatedSalePrice))}</td>
                </tr>,
                ...g.rows.map(rowOf),
                // 소계 — 행 기준시가는 물건 전체 값이고 비율은 지분 안 비율이라, 지분 안에서만 더한다.
                <tr key={`sub-${g.key}`} data-share-subtotal className="border-b text-sm text-muted-foreground">
                  <td className="py-1.5 pr-2">소계</td>
                  {!hideStdColumn && <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{formatKRW(sum(g.rows, (r) => r.standardPriceAtTransfer))}</td>}
                  <td className="py-1.5 pr-2 text-right">100%</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{formatKRW(sum(g.rows, (r) => r.allocatedSalePrice))}</td>
                </tr>,
              ])
            : apportionment.apportioned.map(rowOf)}
        </tbody>
        <tfoot>
          <tr className="font-semibold text-sm">
            <td className="pt-2 pr-2">합계</td>
            {!hideStdColumn && (
              <td className={`pt-2 pr-2 text-right${shareGroups ? "" : " font-mono tabular-nums"}`}>
                {/* 지분 묶음이면 지분마다 물건 기준시가를 실어 더하면 지분 수 배가 된다 — 「—」(소계가 지분별 값). 그 밖에는 행에 그린 기준시가의 합 —
                    엔진 `totalStandardAtTransfer`는 안분 분모(구분 기재 아닌 자산만)라 전부 구분 기재(실가)면 0이 되어 「600,000 + 400,000 = 0」으로 찍혔다. */}
                {shareGroups ? "—" : formatKRW(sum(apportionment.apportioned, (a) => a.standardPriceAtTransfer))}
              </td>
            )}
            <td className="pt-2 pr-2 text-right">{shareGroups ? "—" : "100%"}</td>
            <td className="pt-2 text-right font-mono tabular-nums">{formatKRW(sum(apportionment.apportioned, (a) => a.allocatedSalePrice))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

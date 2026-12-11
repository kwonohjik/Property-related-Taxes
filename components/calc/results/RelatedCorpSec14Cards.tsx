"use client";

/**
 * §45의3 일감몰아주기 결과 — ⑱ 간접출자법인 분류 표 · ⑭ 출자관계별 추가 과세제외매출액 카드 · ⑭ 고지.
 * `RelatedCorpResultSection`(800줄 분리)에서 부른다. 표시명만 쓴다(내부 id 금지 — 엔진 echo가 이미 그렇다).
 *
 * 금액·비율 칸은 `text-right font-mono tabular-nums whitespace-nowrap`(콤마 세로 정렬) — 열을 늘리지 않고
 * 줄을 늘려 A4 인쇄 잘림(BFM-1)을 피한다.
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { DeemedGiftResult, RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import type { Sec14Item } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";

const AMBER_BOX =
  "rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-sm text-amber-800 dark:text-amber-200 dark:bg-amber-950/40";
const AMT = "font-mono tabular-nums whitespace-nowrap";

const clauseLabel = (c: 1 | 2 | 3 | 4): string => `⑭${c}호`;

/** 분수 → 「12.34%」 (표시 전용) */
function pctText(f: { numer: number; denom: number }): string {
  if (f.denom <= 0) return "0.00%";
  return `${((f.numer / f.denom) * 100).toFixed(2)}%`;
}

/** ⑭2·4호 고지 3종 — 엔진이 «여지·사실이 있을 때만» 만든다. 없으면 아무것도 그리지 않는다. */
export function Sec14Notices({ result }: { result: DeemedGiftResult }) {
  const notApplied = result.sec14GroupNotApplied ?? [];
  return (
    <>
      {result.sec14UnconfirmedNotice && (
        <div className={AMBER_BOX} data-testid="rc-sec14-unconfirmed-notice">
          {result.sec14UnconfirmedNotice}
        </div>
      )}
      {result.sec14Clause24Notice && (
        <div className={AMBER_BOX} data-testid="rc-sec14-clause24-notice">
          {result.sec14Clause24Notice}
        </div>
      )}
      {result.sec14RemainderNotice && (
        <div className={AMBER_BOX} data-testid="rc-sec14-remainder-notice">
          {result.sec14RemainderNotice}
        </div>
      )}
      {/* 옛 저장 결과 호환 — 신 결과는 이 필드를 만들지 않는다(출자관계별 적용은 책자 근거) */}
      {result.sec14ScopeInterpretationNotice && (
        <div className={AMBER_BOX} data-testid="rc-sec14-interp-notice">
          {result.sec14ScopeInterpretationNotice}
        </div>
      )}
      {notApplied.length > 0 && (
        <div className={AMBER_BOX} data-testid="rc-sec14-group-not-applied">
          <p className="font-semibold">입력했으나 적용하지 못한 상증령 §34의3⑭ 2호·4호</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {notApplied.map((n, i) => (
              <li key={i} data-testid={`rc-sec14-not-applied-${i}`}>
                {n.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** ⑱ 분류 표 — 법인별 1·2·3호 해당 여부와 사유. 간접보유비율에서 빠진 법인이 왜 빠졌는지를 보인다. */
export function Sec18ClassificationCard({ result }: { result: DeemedGiftResult }) {
  const items = result.sec18Classification;
  if (!items || items.length === 0) return null;
  return (
    <div
      className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 dark:bg-amber-950/40"
      data-testid="rc-sec18-classification"
    >
      <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
        간접출자법인 분류 (상증령 §34의3⑱ 1·2·3호)
      </p>
      <div className="mt-1 overflow-x-auto print:overflow-visible">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-caption text-muted-foreground">
              <th className="text-left">법인</th>
              <th className="text-left">분류</th>
              <th className="text-left">판정 근거</th>
              <th className="text-right">간접보유 반영</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c, i) => (
              <tr key={i} className="border-t border-amber-100 align-top" data-testid={`rc-sec18-row-${i}`}>
                <td className="py-1 pr-2 whitespace-nowrap text-amber-700 dark:text-amber-300">{c.corpName}</td>
                <td className="py-1 pr-2 whitespace-nowrap">
                  {c.clauses.length > 0 ? c.clauses.map((n) => `⑱${n}호`).join("·") : "해당 없음"}
                </td>
                <td className="py-1 pr-2 text-muted-foreground">{c.reason}</td>
                <td
                  className={`py-1 text-right whitespace-nowrap ${c.counted ? "" : "text-rose-700 dark:text-rose-300"}`}
                  data-testid={`rc-sec18-counted-${i}`}
                >
                  {c.counted ? "반영" : "제외"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** 한 후보의 산식 한 줄 (한국어 풀어쓰기 — 숫자 옆 변수명 라벨) */
function candidateLine(item: Sec14Item, c: Sec14Item["candidates"][number]): string {
  const sales = `매출액 ${formatKRW(item.salesAmount)}원`;
  if (c.notApplied) return `${clauseLabel(c.clause)} 미적용 — ${c.notApplied}`;
  switch (c.clause) {
    case 1:
      return `${sales} 전액 (간접출자법인 「${c.viaCorpName ?? item.partnerName}」에 대한 매출) = 과세제외 ${formatKRW(c.amount)}원 — 상증령 §34의3⑭1호`;
    case 2:
      return `${sales} × 지주회사 「${c.viaCorpName ?? ""}」의 특수관계법인에 대한 주식보유비율 ${c.stake ? pctText(c.stake) : ""} = 과세제외 ${formatKRW(c.amount)}원 — 상증령 §34의3⑭2호`;
    case 3:
      return `${sales} × 지배주주등의 특수관계법인에 대한 주식보유비율 ${c.stake ? pctText(c.stake) : ""} = 과세제외 ${formatKRW(c.amount)}원 — 상증령 §34의3⑭3호`;
    case 4:
      return `${sales} × 간접출자법인 「${c.viaCorpName ?? ""}」의 특수관계법인에 대한 주식보유비율 ${c.stake ? pctText(c.stake) : ""} = 과세제외 ${formatKRW(c.amount)}원 — 상증령 §34의3⑭4호`;
  }
}

/** ⑭ 전 호 카드(옛 저장 결과용 — `relations` 없는 결과). 신 결과는 `RelatedCorpSec14RelationCard`가 출자관계별로 그린다 */
export function Sec14DetailCard({ breakdown }: { breakdown: RcRecipientBreakdown[] }) {
  const rows = breakdown.filter((r) => (r.sec14Items?.length ?? 0) > 0);
  if (rows.length === 0) return null;
  return (
    <div
      className="rounded-lg border border-violet-200 bg-violet-50/40 p-4 dark:bg-violet-950/40"
      data-testid="rc-sec14-detail"
    >
      <p className="text-sm font-semibold text-violet-800 dark:text-violet-200">
        출자관계별 추가 과세제외매출액 (상증령 §34의3⑭)
      </p>
      <p className="mt-0.5 text-caption text-muted-foreground">
        ⑩ 각 호에 해당하지 않는 특수관계법인 매출처가 대상입니다. ⑭1호~4호에 동시에 해당하면 더 큰 금액을 적용하고,
        매출처가 둘 이상이면 각각의 금액을 모두 합합니다.
      </p>
      <div className="mt-2 space-y-3">
        {rows.map((r, ri) => {
          const common = r.totalExclusion - r.additionalExclusion;
          return (
            <div key={ri} data-testid={`rc-sec14-recipient-${ri}`}>
              <p className="text-sm font-medium text-violet-700 dark:text-violet-300">
                {r.recipientName.trim() || "지배주주등"}
              </p>
              <ul className="mt-1 space-y-1.5 text-xs">
                {(r.sec14Items ?? []).map((item, ii) => {
                  const applied = item.candidates.filter((c) => !c.notApplied && c.amount > 0);
                  const win = item.candidates.find((c) => c.clause === item.appliedClause && !c.notApplied);
                  const others = applied.filter((c) => c !== win);
                  return (
                    <li key={ii} data-testid={`rc-sec14-item-${ri}-${ii}`}>
                      <span className="font-medium">매출처 「{item.partnerName}」</span>
                      {win ? (
                        <span className="block">
                          {candidateLine(item, win)}
                          {others.length > 0 && (
                            <span className="text-muted-foreground">
                              {" "}
                              (
                              {others.map((o) => `${clauseLabel(o.clause)} ${formatKRW(o.amount)}원`).join(", ")}과 동시에
                              해당하여 더 큰 금액 적용)
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="block text-muted-foreground">적용된 호 없음 — 과세제외 0원</span>
                      )}
                      {item.candidates
                        .filter((c) => c.notApplied)
                        .map((c, ci) => (
                          <span key={ci} className="block text-muted-foreground" data-testid={`rc-sec14-skip-${ri}-${ii}-${c.clause}`}>
                            {candidateLine(item, c)}
                          </span>
                        ))}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1.5 text-xs" data-testid={`rc-sec14-total-${ri}`}>
                이 수증자의 과세제외매출액 = 공통 과세제외매출액(§⑩){" "}
                <span className={AMT}>{formatKRW(common)}원</span> + 출자관계별 추가 과세제외매출액(§⑭){" "}
                <span className={AMT}>{formatKRW(r.additionalExclusion)}원</span> ={" "}
                <b className={AMT}>{formatKRW(r.totalExclusion)}원</b>
              </p>
              <p className="text-caption text-muted-foreground">
                과세매출비율 = 1 − <Frac top="과세제외매출액" bottom="총매출액" /> — 세후영업이익과 거래비율 계산에 이 금액을 반영합니다 (상증령 §34의3⑫3호)
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

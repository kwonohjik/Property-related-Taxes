"use client";

/**
 * §45의3 일감몰아주기 결과 — 수증자별 «출자관계별 계산 내역» (상증령 §34의3⑬ 「출자관계별로 각각 구분하여 계산」).
 *
 * 직접 출자관계 1건 + 간접 출자관계(경로)마다 1건이 따로 계산된다 — ⑭ 추가 과세제외매출액이 관계마다 달라
 * 과세매출비율·거래비율·세후영업이익·이익이 관계마다 다르다(국세청 신고안내 작성사례[2]: 부표 4·5를 출자관계별로 작성).
 * 비교 표(관계 × 4값)는 항상 보이고, 관계별 상세는 접힘(인쇄 시 자동 펼침). 금액·비율은 엔진 값 그대로 — UI 산술 없음.
 *
 * 열을 늘리지 않고 줄을 늘린다(BFM-1 — A4 인쇄 잘림). §⑮ 배당공제는 비교 표 열이 아니라 상세에서만 보인다.
 */

import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";
import type { RcRelationRow } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import { ratioPctText, ratioRawText, relationLabel } from "./related-corp-relation-utils";

const AMT = "font-mono tabular-nums whitespace-nowrap";
/** 관계가 이 건수 이하면 상세를 펼쳐 둔다(많으면 비교 표만 — 인쇄는 항상 펼침) */
const OPEN_BY_DEFAULT_MAX = 4;

function RelationDetail({ rel, ri, k }: { rel: RcRelationRow; ri: number; k: number }) {
  const common = rel.commonExclusion;
  return (
    <div className="min-w-0 rounded-md border border-sky-200 bg-white p-2 dark:border-sky-800 dark:bg-gray-900" data-testid={`rc-relation-detail-${ri}-${k}`}>
      <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">
        {relationLabel(rel)} <span className={`font-normal text-muted-foreground ${AMT}`}>주식보유비율 {ratioPctText(rel.ownershipRaw)}</span>
      </p>
      {rel.sec13Excluded && (
        <p className="text-caption text-rose-700 dark:text-rose-300" data-testid={`rc-relation-sec13-${ri}-${k}`}>
          §⑬ 제외 — 간접보유비율이 1천분의 1 미만인 출자관계는 증여의제이익 계산에서 뺍니다 (상증령 §34의3⑬).
        </p>
      )}
      <dl className="mt-1 grid grid-cols-1 gap-x-3 gap-y-0.5 text-xs sm:grid-cols-[1fr_auto]">
        <dt className="text-muted-foreground">과세제외매출액 = 공통(§⑩) + 출자관계별 추가(§⑭)</dt>
        <dd className="mb-1 font-mono tabular-nums sm:mb-0 sm:text-right">
          <span className="whitespace-nowrap">{formatKRW(common)}원</span> + <span className="whitespace-nowrap">{formatKRW(rel.sec14Exclusion)}원</span> ={" "}
          <b className="whitespace-nowrap">{formatKRW(rel.totalExclusion)}원</b>
        </dd>
        <dt className="text-muted-foreground">
          과세매출비율 = 1 − <Frac top="과세제외매출액" bottom="총매출액" />
        </dt>
        <dd className={`mb-1 sm:mb-0 sm:text-right ${AMT}`} title={`정확분수 ${ratioRawText(rel.taxableSalesRatio)}`}>
          {ratioPctText(rel.taxableSalesRatio)}
        </dd>
        <dt className="text-muted-foreground">세후영업이익 (이 관계의 과세매출비율 반영)</dt>
        <dd className={`mb-1 sm:mb-0 sm:text-right ${AMT}`}>{formatKRW(rel.pretaxProfit)}원</dd>
        <dt className="text-muted-foreground">특수관계법인거래비율 (과세제외 반영) → 정상거래비율 초과분</dt>
        <dd className={`mb-1 sm:mb-0 sm:text-right ${AMT}`} title={`정확분수 ${ratioRawText(rel.tradeRatioForGain)} → ${ratioRawText(rel.tradeRatioOver)}`}>
          {ratioPctText(rel.tradeRatioForGain)} → {ratioPctText(rel.tradeRatioOver)}
        </dd>
        <dt className="text-muted-foreground">한계보유비율 초과 주식보유비율 (§⑬ 후단 — 간접은 작은 것부터 차감)</dt>
        <dd className={`mb-1 sm:mb-0 sm:text-right ${AMT}`} title={`정확분수 ${ratioRawText(rel.ownershipOver)}`}>
          {ratioPctText(rel.ownershipOver)}
        </dd>
        <dt className="text-muted-foreground">증여의제이익</dt>
        <dd className={`mb-1 sm:mb-0 sm:text-right ${AMT}`}>{formatKRW(rel.gain)}원</dd>
        {rel.dividendDeduction > 0 && (
          <>
            <dt className="text-muted-foreground">§⑮ 배당소득 공제 (이 출자관계에서 차감)</dt>
            <dd className={`mb-1 sm:mb-0 sm:text-right text-rose-700 dark:text-rose-300 ${AMT}`}>−{formatKRW(rel.dividendDeduction)}원</dd>
          </>
        )}
        <dt className="font-semibold">이 출자관계의 증여의제이익</dt>
        <dd className={`mb-1 sm:mb-0 sm:text-right font-semibold ${AMT}`}>{formatKRW(rel.net)}원</dd>
      </dl>
    </div>
  );
}

function RecipientRelations({ r, ri }: { r: RcRecipientBreakdown; ri: number }) {
  const rels = r.relations ?? [];
  const [open, setOpen] = useState(rels.length <= OPEN_BY_DEFAULT_MAX);
  const directCount = rels.filter((x) => x.kind === "direct").length;
  return (
    <div data-testid={`rc-relations-${ri}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-sky-700 dark:text-sky-300">
          {r.recipientName.trim() || "지배주주등"} — 출자관계 {rels.length}건 (직접 {directCount} · 간접 {rels.length - directCount})
        </p>
        <ExpandToggleButton open={open} onClick={() => setOpen(!open)} tone="sky" />
      </div>
      <div className="mt-1 overflow-x-auto print:overflow-visible">
        <table className="w-full text-xs" data-testid={`rc-relation-compare-${ri}`}>
          <thead>
            <tr className="text-caption text-muted-foreground">
              <th className="text-left">출자관계</th>
              <th className="whitespace-nowrap pl-3 text-right">과세매출비율</th>
              <th className="whitespace-nowrap pl-3 text-right">초과거래비율</th>
              <th className="whitespace-nowrap pl-3 text-right">초과보유비율</th>
              <th className="whitespace-nowrap pl-3 text-right">증여의제이익(배당공제 후)</th>
            </tr>
          </thead>
          <tbody>
            {rels.map((rel, k) => (
              <tr
                key={k}
                className={`border-t border-sky-100 align-top dark:border-sky-900 ${rel.sec13Excluded ? "text-muted-foreground" : ""}`}
                data-testid={`rc-rel-row-${ri}-${k}`}
              >
                <td className="py-1 pr-2">
                  {relationLabel(rel)} <span className={`text-muted-foreground ${AMT}`}>({ratioPctText(rel.ownershipRaw)})</span>
                  {rel.sec13Excluded && <span className="ml-1 text-caption text-rose-700 dark:text-rose-300">§⑬ 제외</span>}
                </td>
                <td className={`py-1 text-right ${AMT}`} title={`정확분수 ${ratioRawText(rel.taxableSalesRatio)}`} data-testid={`rc-rel-taxable-ratio-${ri}-${k}`}>
                  {ratioPctText(rel.taxableSalesRatio)}
                </td>
                <td className={`py-1 text-right ${AMT}`} title={`정확분수 ${ratioRawText(rel.tradeRatioOver)}`} data-testid={`rc-rel-trade-over-${ri}-${k}`}>
                  {ratioPctText(rel.tradeRatioOver)}
                </td>
                <td className={`py-1 text-right ${AMT}`} title={`정확분수 ${ratioRawText(rel.ownershipOver)}`} data-testid={`rc-rel-own-over-${ri}-${k}`}>
                  {ratioPctText(rel.ownershipOver)}
                </td>
                <td className={`py-1 text-right font-semibold ${AMT}`} data-testid={`rc-rel-net-${ri}-${k}`}>
                  {formatKRW(rel.net)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* 접혀도 인쇄 시 자동 펼침 (print-only-css-toggle) */}
      <div className={open ? "mt-2 block space-y-2" : "mt-2 hidden space-y-2 print:block"}>
        {rels.map((rel, k) => (
          <RelationDetail key={k} rel={rel} ri={ri} k={k} />
        ))}
      </div>
    </div>
  );
}

/** `relations`가 있는 수증자만 그린다 — 옛 저장 결과(관계 없음)는 아무것도 그리지 않는다 */
export function RelatedCorpRelationCards({ breakdown }: { breakdown: RcRecipientBreakdown[] }) {
  const rows = breakdown.map((r, ri) => ({ r, ri })).filter(({ r }) => (r.relations?.length ?? 0) > 0);
  if (rows.length === 0) return null;
  return (
    <div data-testid="rc-relation-cards">
      <ToneCard tone="sky" title="출자관계별 계산 내역 (상증령 §34의3⑬)" bodyClassName="space-y-3">
        <p className="text-caption text-muted-foreground">
          직접 출자관계와 간접 출자관계(경로)마다 과세제외매출액이 달라 과세매출비율·거래비율·세후영업이익·증여의제이익을 따로 계산해 모두 합합니다.
          국세청 신고안내의 작성사례처럼 신고서 부표 4·5를 출자관계별로 작성하는 이유입니다.
        </p>
        {rows.map(({ r, ri }) => (
          <RecipientRelations key={ri} r={r} ri={ri} />
        ))}
      </ToneCard>
    </div>
  );
}

"use client";

/**
 * ⑦ 결과 카드 — 수입금액비율 «필지별 계산»(영 §168의11② 후단) 판정표.
 * 입력은 엔진 echo(`judgment.revenueParcelDetail`)뿐이다 — 필지가 2건 이상이고 필지별 계산을 켰을 때만 있고(꺼짐 = 키 부재 = 이 표 없음), 카드가 비율·면적을 새로 계산하지 않는다.
 * 필지별 계산에서는 단일 수입금액 격자(`revenueTestDetail`)가 비어 있으므로 이 표가 그 자리를 대신한다. 행은 `id`로 읽는다(순서에 기대지 않는다).
 *
 * 표시 주의: «충족»은 수입금액비율(영 §168의11②)만 본 것이다. «사업용 인정 면적»은 그 비율로 인정한 면적이고, 미달 필지는 호별 기준면적·건축물 등 다른 요건으로 다시 판정한 뒤
 * 최종 비사업용 면적은 아래 면적 안분에 반영된다 — 그래서 마지막 열은 «비사업용 면적»이 아니라 «미인정 면적»이다.
 * 금액·비율·면적 열은 고정폭 + 우측 정렬(콤마 세로 정렬). 표는 좁은 화면·인쇄에서 가로 스크롤을 표 안에 가둔다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { RevenueParcelResult } from "@/lib/tax-engine/non-business-land/revenue-test.types";

interface Props {
  parcels: readonly RevenueParcelResult[];
}

const pct = (r: number | undefined): string => (r === undefined ? "—" : `${(r * 100).toFixed(2)}%`);
const won = (n: number | undefined): string => (n === undefined ? "—" : n.toLocaleString("ko-KR"));
const area = (n: number): string => n.toLocaleString("ko-KR", { maximumFractionDigits: 6 });
const NUM = "py-1 pr-2 text-right font-mono tabular-nums whitespace-nowrap";
const verdict = (p: RevenueParcelResult): string => (!p.pass ? "미충족" : p.businessArea > 0 ? "충족" : "충족 · 사업용 불인정");

export function NblRevenueParcelTable({ parcels }: Props) {
  const hasPrior = parcels.some((p) => p.priorRevenue !== undefined || p.priorLandValue !== undefined);
  const colCount = hasPrior ? 12 : 10;
  const total = (pick: (p: RevenueParcelResult) => number) => parcels.reduce((sum, p) => sum + pick(p), 0);

  return (
    <div className="px-4 py-3 border-b border-border" data-testid="nbl-revenue-parcel-result">
      <ToneCard tone="violet" title="§168의11② 수입금액비율 — 필지별 계산">
        <p className="text-xs">필지마다 수입금액비율을 따로 계산했습니다(영 §168의11② 후단). 기준을 충족한 필지의 면적만 사업용으로 인정합니다.</p>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[40rem] text-xs" data-testid="nbl-revenue-parcel-result-table">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1 pr-2 whitespace-nowrap font-medium">필지</th>
                <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">면적(㎡)</th>
                <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">당해 수입금액</th>
                <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">당해 토지가액</th>
                {hasPrior && <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">직전 수입금액</th>}
                {hasPrior && <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">직전 토지가액</th>}
                <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">당해 비율</th>
                <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">합산 비율(당해+직전)</th>
                <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">기준 비율</th>
                <th className="py-1 pr-2 whitespace-nowrap font-medium">판정</th>
                <th className="py-1 pr-2 whitespace-nowrap text-right font-medium">사업용 인정 면적(㎡)</th>
                <th className="py-1 text-right font-medium whitespace-nowrap">미인정 면적(㎡)</th>
              </tr>
            </thead>
            <tbody>
              {parcels.map((p, i) => (
                <ParcelRows key={p.id} p={p} index={i} hasPrior={hasPrior} colCount={colCount} />
              ))}
              <tr className="border-t border-violet-300 dark:border-violet-700 font-medium" data-testid="nbl-revenue-parcel-result-total">
                <td className="py-1 pr-2">합계</td>
                <td className={NUM}>{area(total((p) => p.landArea))}</td>
                <td colSpan={colCount - 4} />
                <td className={NUM}>{area(total((p) => p.businessArea))}</td>
                <td className={`${NUM} pr-0`}>{area(total((p) => p.nonBusinessArea))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-caption text-muted-foreground leading-snug">
          «충족»은 수입금액비율만 본 것입니다. 미달한 필지는 호별 기준면적·건축물 등 다른 요건으로 다시 판정하며, 최종 비사업용 면적은 아래 면적 안분에 반영됩니다.
        </p>
      </ToneCard>
    </div>
  );
}

function ParcelRows({ p, index, hasPrior, colCount }: { p: RevenueParcelResult; index: number; hasPrior: boolean; colCount: number }) {
  const note = p.notRecognizedReason;
  const start = p.businessStartJudged;
  return (
    <>
      <tr className="border-t border-violet-200/60 dark:border-violet-800/60 align-top" data-testid={`nbl-revenue-parcel-result-row-${index}`}>
        <td className="py-1 pr-2 whitespace-nowrap">필지 {index + 1}</td>
        <td className={NUM}>{area(p.landArea)}</td>
        <td className={NUM}>{won(p.currentRevenue)}</td>
        <td className={NUM}>{won(p.currentLandValue)}</td>
        {hasPrior && <td className={NUM}>{won(p.priorRevenue)}</td>}
        {hasPrior && <td className={NUM}>{won(p.priorLandValue)}</td>}
        <td className={NUM}>{pct(p.ratioCurrent)}</td>
        <td className={NUM}>{pct(p.ratioCombined)}</td>
        <td className={NUM}>{(p.threshold * 100).toFixed(0)}%</td>
        <td className="py-1 pr-2 whitespace-nowrap" data-testid={`nbl-revenue-parcel-result-row-${index}-verdict`}>{verdict(p)}</td>
        <td className={NUM}>{area(p.businessArea)}</td>
        <td className={`${NUM} pr-0`}>{area(p.nonBusinessArea)}</td>
      </tr>
      {(note || start) && (
        <tr data-testid={`nbl-revenue-parcel-result-row-${index}-note`}>
          <td colSpan={colCount} className="pb-1 pr-2 text-caption text-muted-foreground leading-snug">
            {note && <span>필지 {index + 1}: {note}. </span>}
            {start && (
              <span>
                필지 {index + 1}: 당해 사업개시일 {start.startDate} 이후 {start.businessDays.toLocaleString("ko-KR")}일 / 소유 {start.totalOwnershipDays.toLocaleString("ko-KR")}일 — 기간기준 {start.meets ? "충족" : "미충족"}.
              </span>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

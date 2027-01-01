"use client";

/**
 * MajorThresholdTimeline — 시기별 대주주 임계 이력 표
 *
 * 엔진 export 매트릭스(KOSPI/KOSDAQ/KONEX/UNLISTED_MAJOR_THRESHOLDS)를
 * 단일 진실로 사용 — 이중 정의 금지.
 *
 * 현재 시점 행은 violet highlight.
 * 비상장: K-OTC 거래 벤처기업 구간표(`VENTURE_KOTC_MAJOR_THRESHOLDS`)를 함께 표시.
 * 기타자산(other_asset)은 null 반환 — 별도 트랙.
 *
 * 법령: 상장 §157 / 비상장 §167의8①2호
 */

import {
  KOSPI_MAJOR_THRESHOLDS,
  KOSDAQ_MAJOR_THRESHOLDS,
  KONEX_MAJOR_THRESHOLDS,
  UNLISTED_MAJOR_THRESHOLDS,
  VENTURE_KOTC_MAJOR_THRESHOLDS,
  type MajorShareholderThreshold,
} from "@/lib/tax-engine/stock-transfer/stock-rate-tables";

// 지원 시장 타입 (기타자산 제외)
type SupportedMarket = "kospi" | "kosdaq" | "konex" | "unlisted";

interface Props {
  /** 현재 선택된 시장 */
  marketType: SupportedMarket | string;
}

// 시장별 매트릭스 + 라벨 매핑
const TABLES: Record<SupportedMarket, { label: string; legal: string; rows: MajorShareholderThreshold[] }> = {
  kospi:    { label: "코스피",  legal: "§157",          rows: KOSPI_MAJOR_THRESHOLDS },
  kosdaq:   { label: "코스닥",  legal: "§157",          rows: KOSDAQ_MAJOR_THRESHOLDS },
  konex:    { label: "코넥스",  legal: "§157",          rows: KONEX_MAJOR_THRESHOLDS },
  unlisted: { label: "비상장", legal: "§167의8①2호",  rows: UNLISTED_MAJOR_THRESHOLDS },
} as const;

/**
 * from→to 구간 라벨 생성
 * sorted는 from 내림차순(최신→구) 정렬된 배열.
 * idx=0이 현행, idx=마지막이 최고(구)
 */
function formatPeriodLabel(
  sorted: MajorShareholderThreshold[],
  idx: number,
): string {
  const fromDate = sorted[idx].from;
  const fromISO = fromDate.toISOString().slice(0, 10);

  // 현행 행 (가장 최신)
  if (idx === 0) {
    return `${fromISO} ~ 현재`;
  }

  // to = 바로 위(더 최신) 행의 from 전날
  const nextFrom = sorted[idx - 1].from;
  const toDate = new Date(nextFrom.getTime() - 86400000);
  const toISO = toDate.toISOString().slice(0, 10);

  // 1900-01-01 fallback 행은 "~toISO" 표기
  if (fromISO === "1900-01-01") {
    return `~ ${toISO}`;
  }

  return `${fromISO} ~ ${toISO}`;
}

/** 시가총액 임계를 "N억" 또는 "—" 로 포맷 */
function formatMarketCap(cap: number): string {
  if (cap === Infinity || cap === 0) return "—";
  return `${(cap / 100_000_000).toFixed(0)}억`;
}

/** 값(지분율·시총)이 같은 이웃 구간은 한 줄로 합친다 */
function mergeSameRows(sorted: MajorShareholderThreshold[]): MajorShareholderThreshold[] {
  return sorted.reduce<MajorShareholderThreshold[]>((acc, row) => {
    const newer = acc[acc.length - 1];
    const same =
      newer !== undefined &&
      newer.shareRatioThreshold === row.shareRatioThreshold &&
      newer.marketCapThreshold === row.marketCapThreshold;
    return same ? [...acc.slice(0, -1), row] : [...acc, row];
  }, []);
}

function ThresholdRows({ sorted }: { sorted: MajorShareholderThreshold[] }) {
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-slate-600 dark:text-slate-400 border-b border-slate-200">
          <th className="text-left py-1 font-medium">시기</th>
          <th className="text-right py-1 font-medium">지분율</th>
          <th className="text-right py-1 font-medium">시총</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((row, idx) => {
          const fromISO = row.from.toISOString().slice(0, 10);
          const isCurrent = idx === 0;
          return (
            <tr
              key={fromISO}
              className={
                isCurrent
                  ? "bg-violet-50/70 text-violet-900 font-medium dark:text-violet-200 dark:bg-violet-950/40"
                  : "text-slate-700 dark:text-slate-300"
              }
            >
              <td className="py-1 pr-2">{formatPeriodLabel(sorted, idx)}</td>
              <td className="text-right py-1 pr-2">{(row.shareRatioThreshold * 100).toFixed(1)}%</td>
              <td className="text-right py-1">{formatMarketCap(row.marketCapThreshold)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const newestFirst = (rows: MajorShareholderThreshold[]) =>
  [...rows].sort((a, b) => b.from.getTime() - a.from.getTime());

/** 해당 시장의 임계 이력 표 */
function ThresholdTable({ market }: { market: SupportedMarket }) {
  const { label, legal, rows } = TABLES[market];

  return (
    <div className="rounded-lg border border-slate-200 bg-white dark:bg-gray-900 p-3">
      <p className="text-sm font-semibold mb-2 text-slate-800 dark:text-slate-200">
        {label} ({legal}) — 시기별 기준 이력
      </p>
      <ThresholdRows sorted={newestFirst(rows)} />

      {/* 비상장 전용 — K-OTC 거래 벤처기업 구간표 */}
      {market === "unlisted" && (
        <div data-testid="venture-kotc-threshold-table" className="mt-3">
          <p className="text-xs font-semibold mb-1 text-slate-800 dark:text-slate-200">
            K-OTC(자본시장법 시행령 §178①) 거래 벤처기업
          </p>
          <ThresholdRows sorted={mergeSameRows(newestFirst(VENTURE_KOTC_MAJOR_THRESHOLDS))} />
          <p className="text-xs text-amber-700 mt-2 dark:text-amber-300">
            ※ 2000년 이전 기준은 확인 필요
          </p>
        </div>
      )}
      <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
        ※ 사업연도가 1.1.~12.31.이 아닌 법인은 경계일이 다를 수 있습니다.
      </p>
    </div>
  );
}

/**
 * MajorThresholdTimeline
 *
 * 지원 시장(kospi·kosdaq·konex·unlisted)만 렌더.
 * 기타자산(other_asset)·미지원 시장은 null 반환.
 */
export function MajorThresholdTimeline({ marketType }: Props) {
  const supported: SupportedMarket[] = ["kospi", "kosdaq", "konex", "unlisted"];
  if (!supported.includes(marketType as SupportedMarket)) {
    return null;
  }
  return <ThresholdTable market={marketType as SupportedMarket} />;
}

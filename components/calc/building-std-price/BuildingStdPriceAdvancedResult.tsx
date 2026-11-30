"use client";

/**
 * 건물 기준시가 — 고급 케이스 결과(복합구조 합산표 / 양도 복합 시점별 표·산정기준율 환산 / 공동주택 환산 산식 /
 * 다필지 가중평균 echo). 금액 우측정렬(font-mono tabular-nums). 산식은 한국어 풀어쓰기.
 */
import type {
  BuildingStandardPriceResult,
  BuildingStdPriceBreakdown,
} from "@/lib/tax-engine/building-standard-price";
import type { ApartmentConversionResult } from "@/lib/tax-engine/types/building-standard-price.types";
import type { AcqBaseConversion } from "@/lib/tax-engine/types/building-standard-price.types";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

const fmt = (n: number) => n.toLocaleString("ko-KR");

/** 복합구조 부분별 합산표 */
function CompositeTable({
  breakdowns,
  total,
  weightedLandPrice,
  title = "복합구조 부분별 기준시가",
}: {
  breakdowns: BuildingStdPriceBreakdown[];
  total: number;
  weightedLandPrice?: number;
  title?: string;
}) {
  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-4 space-y-3 dark:bg-violet-950/40">
      <h3 className="text-sm font-bold text-violet-800 dark:text-violet-200">{title}</h3>

      {weightedLandPrice !== undefined && (
        <p className="text-xs text-violet-700 dark:text-violet-300">
          위치지수 적용 ㎡당 공시지가(면적가중평균) ={" "}
          <b className="font-mono tabular-nums">{fmt(weightedLandPrice)}</b> 원/㎡
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-violet-200 text-violet-700 dark:text-violet-300">
              <th className="py-1.5 pr-2 text-left font-semibold">부분</th>
              <th className="py-1.5 px-2 text-right font-semibold whitespace-nowrap">면적(㎡)</th>
              <th className="py-1.5 px-2 text-right font-semibold whitespace-nowrap">㎡당 금액</th>
              <th className="py-1.5 px-2 text-right font-semibold whitespace-nowrap">조정률</th>
              <th className="py-1.5 pl-2 text-right font-semibold whitespace-nowrap">기준시가</th>
            </tr>
          </thead>
          <tbody>
            {breakdowns.map((b, i) => (
              <tr key={i} className="border-b border-violet-100">
                <td className="py-1.5 pr-2 text-left">{b.label ?? `부분 ${i + 1}`}</td>
                <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">{b.floorArea ?? ""}</td>
                <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">{fmt(b.pricePerM2 ?? 0)}</td>
                <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {b.adjustmentRate !== undefined && b.adjustmentRate !== 1 ? b.adjustmentRate.toFixed(3) : "–"}
                </td>
                <td className="py-1.5 pl-2 text-right font-mono tabular-nums whitespace-nowrap font-semibold">
                  {fmt(b.standardPrice)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-violet-300">
              <td className="py-2 pr-2 text-left font-bold text-violet-800 dark:text-violet-200" colSpan={4}>
                합계
              </td>
              <td className="py-2 pl-2 text-right font-mono text-base tabular-nums font-bold text-violet-900 whitespace-nowrap dark:text-violet-200">
                {fmt(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-caption text-violet-700 dark:text-violet-400">
        각 부분 = ㎡당 금액 × 면적(1,000원 미만 절사 후). 공용 부속시설은 주용도 면적비율로 안분합니다.
      </p>
    </div>
  );
}

/** 양도 복합 취득 2000.12.31. 이전 — 2001.1.1. 현재 기준시가에 산정기준율을 곱한 취득당시 기준시가 */
function AcqBaseConversionLine({ conv }: { conv: AcqBaseConversion }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4 space-y-2 dark:bg-amber-950/40">
      <h3 className="text-sm font-bold text-amber-800 dark:text-amber-200">취득당시 건물 기준시가 (산정기준율 환산)</h3>
      <div className="text-right font-mono text-2xl font-bold tabular-nums">{fmt(conv.convertedTotal)}</div>
      <p className="border-t pt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
        {conv.acqBaseRate !== undefined ? (
          <>
            취득당시 건물 기준시가 = 2001.1.1. 현재 건물 기준시가 <b className="font-mono tabular-nums">{fmt(conv.total2001)}</b> ×
            산정기준율 <b>{conv.acqBaseRate}</b>(원 미만 절사) ={" "}
            <b className="font-mono tabular-nums">{fmt(conv.convertedTotal)}</b>
          </>
        ) : (
          <>
            부분마다 구조의 산정기준율이 달라, 부분별로 2001.1.1. 현재 기준시가 × 그 부분 구조의 산정기준율(원 미만 절사)을
            구해 더했습니다 = <b className="font-mono tabular-nums">{fmt(conv.convertedTotal)}</b>
          </>
        )}
      </p>
    </div>
  );
}

/**
 * 다필지만 켠 단일 건물(복합구조 부분 없음) — 엔진은 단일 point를 부분 1개로 복합 경로에 태워
 * compositeBreakdowns 1행으로 돌려준다(building-standard-price.ts `resolveCompositeParts`).
 * 이 경우는 복합구조 표가 아니라 단일 건물 풀이 산식 카드로 보여 준다(리뷰 2026-11-30 F-37).
 * 그 fallback 부분은 label이 없고, 화면 입력(toEngineInput 비복합 분기)은 부속시설을 싣지 않는다 →
 * 부분 명칭이나 부속시설 안분이 있으면 사용자가 켠 복합구조(부분 1개)이므로 복합 표를 유지한다.
 * (명칭·부속시설 없는 복합 부분 1개 + 다필지는 결과 모양이 같아 가를 수 없다 — 단일 카드로 표시된다.)
 */
export function parcelOnlyBreakdown(result: BuildingStandardPriceResult): BuildingStdPriceBreakdown | undefined {
  if (result.valuation || result.weightedLandPricePerM2 === undefined || result.ancillaryApportionment) return undefined;
  const only = result.compositeBreakdowns?.length === 1 ? result.compositeBreakdowns[0] : undefined;
  return only && !only.label ? only : undefined;
}

/** 공동주택 고시 전 취득 환산 결과 */
function ApartmentConversionCard({ ac }: { ac: ApartmentConversionResult }) {
  const denom = ac.firstNoticeLandValue + ac.firstNoticeBuildingValue;
  const numer = ac.acqLandValue + ac.acqBuildingValue;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4 space-y-3 dark:bg-amber-950/40">
      <h3 className="text-sm font-bold text-amber-800 dark:text-amber-200">취득당시 공동주택 기준시가 (환산)</h3>
      <div className="text-right font-mono text-2xl font-bold tabular-nums">{fmt(ac.convertedAcquisitionPrice)}</div>

      <div className="space-y-2 border-t pt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
        <p>
          취득당시 기준시가 = 최초고시 공동주택기준시가 ×{" "}
          <Frac top="취득당시 토지 + 건물" bottom="최초고시 토지 + 건물" />
        </p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          <span>② 최초고시 토지가액</span>
          <span className="text-right font-mono tabular-nums">{fmt(ac.firstNoticeLandValue)}</span>
          <span>③ 최초고시 건물기준시가</span>
          <span className="text-right font-mono tabular-nums">{fmt(ac.firstNoticeBuildingValue)}</span>
          <span className="text-amber-700 dark:text-amber-300">④ 취득당시 토지가액</span>
          <span className="text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">{fmt(ac.acqLandValue)}</span>
          <span className="text-amber-700 dark:text-amber-300">⑤ 취득당시 건물기준시가</span>
          <span className="text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">{fmt(ac.acqBuildingValue)}</span>
          <span className="border-t pt-1">2001년 건물기준시가</span>
          <span className="border-t pt-1 text-right font-mono tabular-nums">{fmt(ac.base2001BuildingPrice)}</span>
        </div>
        <p className="text-slate-600 dark:text-slate-400">
          ③ = 2001 건물기준시가 × 산정기준율 <b>{ac.firstNoticeAcqBaseRate}</b> / ⑤ = 2001 건물기준시가 × 산정기준율{" "}
          <b>{ac.acquisitionAcqBaseRate}</b>
        </p>
        <p>
          = <Frac top={fmt(numer)} bottom={fmt(denom)} /> × 최초고시 기준시가 ={" "}
          <b className="font-mono tabular-nums">{fmt(ac.convertedAcquisitionPrice)}</b>
        </p>
      </div>
    </div>
  );
}

export function BuildingStdPriceAdvancedResult({ result }: { result: BuildingStandardPriceResult }) {
  const hasComposite = (result.compositeBreakdowns?.length ?? 0) > 0 && !parcelOnlyBreakdown(result);
  // 양도 복합은 transferComposite·acquisitionComposite(·acqBaseConversion)만 돌아온다(리뷰 2026-11-30 F-20).
  //   단일 건물 양도의 acqBaseConversion은 취득 카드가 산정기준율 줄로 보여 주므로 복합일 때만 따로 그린다.
  const tc = result.transferComposite;
  const ac = result.acquisitionComposite;
  const conv = tc ? result.acqBaseConversion : undefined;
  return (
    <>
      {hasComposite && (
        <CompositeTable
          breakdowns={result.compositeBreakdowns!}
          total={result.compositeTotal ?? 0}
          weightedLandPrice={result.weightedLandPricePerM2}
        />
      )}
      {ac && (
        <CompositeTable
          breakdowns={ac.breakdowns}
          total={ac.total}
          title={conv ? "2001.1.1. 현재 부분별 기준시가 (취득 2000.12.31. 이전)" : "취득당시 부분별 기준시가"}
        />
      )}
      {conv && <AcqBaseConversionLine conv={conv} />}
      {tc && <CompositeTable breakdowns={tc.breakdowns} total={tc.total} title="양도당시 부분별 기준시가" />}
      {result.apartmentConversion && <ApartmentConversionCard ac={result.apartmentConversion} />}
    </>
  );
}

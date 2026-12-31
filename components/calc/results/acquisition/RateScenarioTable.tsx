"use client";

/**
 * RateScenarioTable — 보유 주택 수별 세율 시뮬레이션 표
 *
 * 입력값 변경 시 실시간 갱신 (현재 적용 세율 강조)
 * 조정지역 × 비조정지역 × 법인 매트릭스 표시
 */

import { linearInterpolationRate } from "@/lib/tax-engine/acquisition-tax-rate";
import { SURCHARGE_RATES } from "@/lib/tax-engine/acquisition-surcharge/multi-house";
import { ACQUISITION_CONST } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { isPre16855MidBracket } from "@/lib/tax-engine/acquisition-housing-rate-era";
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";
import { effectiveResultCause, isGiftSurcharge } from "./acquisition-result-labels";
import { isLuxuryCorpProvisoHousing } from "@/lib/tax-engine/acquisition-surcharge/luxury";

interface Props {
  result: AcquisitionTaxResult;
  isRegulatedArea: boolean;
  isCorporation: boolean;
  acquisitionValue: number;
}

interface ScenarioRow {
  label: string;
  regulated: string;
  nonRegulated: string;
  isCurrent: boolean;
}

// ============================================================
// 세율 표 데이터 생성 — 세율·임계는 엔진 export 단일 진실
// ============================================================

function pctLabel(rate: number): string {
  return `${(rate * 100).toFixed(5).replace(/\.?0+$/, "")}%`;
}

function getHousingBaseRateLabel(value: number, pre16855: boolean): string {
  // 종전 §11①8호(2020.1.1. 전 취득·법률 제16855호 부칙 제14조) — 6억 초과 9억 이하 2% (엔진 housingRateEra)
  if (pre16855 && isPre16855MidBracket(value)) return `${pctLabel(ACQUISITION_CONST.HOUSING_RATE_PRE_16855_MID)} (종전 세율)`;
  const rate = linearInterpolationRate(value); // 경계 1%·3% 포함 (엔진)
  const isInterpolated =
    value > ACQUISITION_CONST.HOUSING_BRACKET_LOW &&
    value < ACQUISITION_CONST.HOUSING_BRACKET_HIGH;
  return isInterpolated ? `${pctLabel(rate)} (선형보간)` : pctLabel(rate);
}

function buildScenarioRows(
  result: AcquisitionTaxResult,
  isRegulated: boolean,
  isCorp: boolean,
  acqValue: number,
): ScenarioRow[] {
  const baseRateLabel = getHousingBaseRateLabel(acqValue, result.housingRateEra !== undefined);
  const currentSurcharge = result.rateType === "surcharge_regulated";
  const currentCorp = result.rateType === "surcharge_corporate";

  const rate8 = pctLabel(SURCHARGE_RATES.MULTI_HOUSE_8);
  const rate12 = pctLabel(SURCHARGE_RATES.MULTI_HOUSE_12);
  const rateCorp = pctLabel(SURCHARGE_RATES.CORP);

  const rows: ScenarioRow[] = [
    {
      label: "1주택 (기본세율)",
      regulated: baseRateLabel,
      nonRegulated: baseRateLabel,
      isCurrent: !currentSurcharge && !currentCorp,
    },
    {
      label: "2주택 (일시적 X)",
      regulated: rate8,
      nonRegulated: baseRateLabel,
      isCurrent: false,
    },
    {
      label: "3주택",
      regulated: rate12,
      nonRegulated: rate8,
      isCurrent: false,
    },
    {
      label: "4주택 이상",
      regulated: rate12,
      nonRegulated: rate12,
      isCurrent: false,
    },
    {
      label: "법인 (주택)",
      regulated: rateCorp,
      nonRegulated: rateCorp,
      isCurrent: currentCorp,
    },
  ];

  // 표의 세율은 §11①8호(유상거래 주택)·§13의2① 세율이다 — 증여·상속·원시취득 주택은 어느 행도 현재 세율이 아니다
  //   (대도시 법인 증여 §13② 6.5%에 「법인 (주택) 12%」가, 개인 증여 3.5%에 「1주택 1%」가 강조되던 문제).
  if (!isLuxuryCorpProvisoHousing(result.propertyType, effectiveResultCause(result))) {
    return rows.map((r) => ({ ...r, isCurrent: false }));
  }

  // 현재 적용 세율 행 강조 — 세율 값만으로는 행이 정해지지 않는다(비조정 3주택 8% = 조정 2주택 8%).
  // 실효 조정 여부 칸에서 적용 세율과 같은 행 중, 주택 수(엔진 effectiveHouseCount)에 맞는 행을 고른다.
  // 증여 중과(§13의2②)는 주택 수별 세율이 아니므로 강조하지 않는다 (RO2612 view-10).
  if (currentSurcharge && !isGiftSurcharge(result)) {
    const applied = pctLabel(result.appliedRate);
    const count = result.surchargeDetail?.effectiveHouseCount;
    const byCount = count === undefined ? undefined : count >= 4 ? "4주택 이상" : count === 3 ? "3주택" : count === 2 ? "2주택 (일시적 X)" : undefined;
    const candidates = rows
      .slice(1, 4)
      .filter((r) => (isRegulated ? r.regulated : r.nonRegulated) === applied);
    const pick = candidates.find((r) => r.label === byCount) ?? candidates[0];
    if (pick) {
      const idx = rows.indexOf(pick);
      rows[idx] = { ...pick, isCurrent: true };
    }
  }

  return rows;
}

// ============================================================
// 메인 컴포넌트
// ============================================================

export function RateScenarioTable({ result, isRegulatedArea: isRegulatedInput, isCorporation, acquisitionValue }: Props) {
  if (result.propertyType !== "housing") return null;

  // §13의2④ 지정 전 계약은 비조정지역 취득으로 본다 — 강조 칸도 실효 조정 여부로
  const isRegulatedArea = isRegulatedInput && result.surchargeDetail?.preRegulationContractApplied !== true;
  const rows = buildScenarioRows(result, isRegulatedArea, isCorporation, acquisitionValue);

  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <div className="px-4 py-2.5 bg-muted/30 border-b">
        <p className="text-sm font-semibold">보유 주택 수별 세율 시뮬레이션</p>
        <p className="text-xs text-muted-foreground">{result.housingShareRateBasis !== undefined ? `전체 주택 가액(${result.isHouseLandRateBasis ? "부속토지만 취득" : "지분 취득"} — ${ACQUISITION.HOUSING_SHARE_RATE_BASIS})` : "현재 취득가액"} 기준 — {isLuxuryCorpProvisoHousing(result.propertyType, result.acquisitionCause) ? "강조 행이 현재 적용 세율" : "유상거래 주택 세율표 — 증여·상속·원시취득은 해당 행이 없어 강조하지 않음"}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/20 text-xs text-muted-foreground">
              <th className="text-left px-4 py-2 font-medium">구분</th>
              <th className="text-center px-3 py-2 font-medium">조정지역</th>
              <th className="text-center px-3 py-2 font-medium">비조정지역</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr
                key={row.label}
                className={row.isCurrent
                  ? "bg-primary/10 font-semibold"
                  : "hover:bg-muted/10"
                }
              >
                <td className="px-4 py-2">
                  {row.label}
                  {row.isCurrent && (
                    <span className="ml-2 text-xs text-primary font-normal">← 현재</span>
                  )}
                </td>
                <td className={`px-3 py-2 text-center ${
                  row.isCurrent && isRegulatedArea ? "text-rose-700 font-bold dark:text-rose-300" : ""
                }`}>
                  {row.regulated}
                </td>
                <td className={`px-3 py-2 text-center ${
                  row.isCurrent && !isRegulatedArea ? "text-rose-700 font-bold dark:text-rose-300" : ""
                }`}>
                  {row.nonRegulated}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-2 bg-muted/10 border-t text-xs text-muted-foreground">
        * 사치성 재산 중과(§13⑤) / 세율특례(§15) 적용 시 위 표와 다를 수 있음
      </div>
    </div>
  );
}

/**
 * 이력 재계산 안내 — 2026.12.22.·12.31. 공포 개정세법을 지금보다 덜 반영한 때(계산 기준 표지가 낮거나 없는) 저장한 양도세 결과.
 *
 * 저장된 결과만 읽는다. 자동 재계산도, 저장값 변경도 하지 않는다.
 * 개정이 닿는 양도인지는 `isAffectedByAmendment2027` 한 곳이 정하고, 중과 여부는 저장된 결과에서 읽는다(다시 판정하지 않는다).
 * 계획서 `docs/00-pm/transfer-2027-amendment.plan.md` §6.1 PR-1 ③.
 */
import { CURRENT_LAW_REVISION_LEVEL } from "@/lib/tax-engine/data/amendment-2027-notice";
import { isAffectedByAmendment2027 } from "@/lib/tax-engine/data/amendment-2027-notice";
import { multiHouseSurchargeRateApplied } from "@/lib/tax-engine/transfer-amendment-2027";
import { parseISO } from "@/lib/tax-engine/utc-date";
import type { CalculationRecord } from "@/lib/storage/types";
import type { AggregateTransferResult } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer-result.types";

export const LAW_REVISION_STALE_BADGE = "개정 전 기준 계산";
export const LAW_REVISION_STALE_NOTICE =
  "저장한 뒤 계산기의 2026.12.22.·12.31. 공포 개정세법 반영 상태가 바뀌었습니다. 다시 계산해 확인하세요.";

type Row = Partial<AggregateTransferResult["properties"][number]>;

interface StoredResult {
  mode?: string;
  lawRevisionLevel?: number;
  result?: unknown;
  aggregated?: { properties?: Row[] };
  properties?: Row[];
}

interface StoredInput {
  transferDate?: unknown;
  properties?: { propertyId?: string; form?: { transferDate?: unknown } }[];
}

const affected = (date: unknown, surcharged: boolean): boolean =>
  typeof date === "string" && isAffectedByAmendment2027(parseISO(date), surcharged);

/**
 * 집계 자산 행 — 적용 호(§104⑦)로 본다. 세율군(`rateGroup`)은 정밀 판정이 없으면 입력값만으로도 `multi_house_surcharge`가 돼
 * 가산율이 없는 입주권까지 중과로 읽힌다.
 */
function rowSurcharged(p: Row): boolean {
  return [p, ...(p.splitPartRateClauses ?? [])].some(
    (c) => c.rateClause === "104-7-1" || c.rateClause === "104-7-3" || c.surchargeShortTermClause !== undefined,
  );
}

/** 과세 자산 중 하나라도 개정이 닿는가 — 다건은 자산마다 양도일이 달라 그 자산의 양도일로 본다. */
function anyRowAffected(rows: Row[] | undefined, input: StoredInput): boolean {
  const dateById = new Map((input.properties ?? []).map((p) => [p.propertyId, p.form?.transferDate]));
  // 일괄은 신고서 양도일 하나, 다건의 일반건물 파트 행은 입력 자산 id와 달라 짝이 없다 — 가진 양도일 전부로 본다.
  const allDates = [input.transferDate, ...dateById.values()];
  return (rows ?? []).some((row) => {
    if (row.isExempt) return false;
    const dates = dateById.has(row.propertyId) ? [dateById.get(row.propertyId)] : allDates;
    return dates.some((d) => affected(d, rowSurcharged(row)));
  });
}

/** 「공공매입임대 토지 감면을 계산하지 않습니다」 고지가 저장된 결과(2026.8.13. 이후 토지 · 표지 1~6) — 지금은 계산한다(PR-7). */
function hasRetiredNotice(rd: StoredResult): boolean {
  return [rd, rd.result, rd.aggregated].some((r) =>
    ((r as { lawChangeNotices?: { id: string }[] } | undefined)?.lawChangeNotices ?? []).some((n) => n.id === "public_rental_land"),
  );
}

/** 개정이 닿는 양도인데 계산 기준 표지가 지금보다 낮을 때 저장한 결과인가. 판정할 값이 없으면 false. */
export function needsLawRevisionRecalc(record: CalculationRecord): boolean {
  if (record.taxType !== "transfer") return false;
  const rd = record.resultData as StoredResult | null;
  const input = (record.inputData ?? {}) as StoredInput;
  if (!rd || (rd.lawRevisionLevel ?? 0) >= CURRENT_LAW_REVISION_LEVEL) return false;
  if (hasRetiredNotice(rd)) return true;
  switch (rd.mode) {
    case "single": {
      const r = rd.result as Partial<TransferTaxResult> | undefined;
      return !!r && !r.isExempt && affected(input.transferDate, multiHouseSurchargeRateApplied(r));
    }
    case "mixed-use": {
      // 주택분이 비과세여도 상가분은 과세다 — 전액 비과세로 보지 않는다.
      const r = rd.result as Partial<MixedUseGainBreakdown> | undefined;
      const surcharged =
        r?.surchargeLthdExclusion !== undefined && r.multiHouseSurcharge?.rateSurchargeStatutoryExcluded !== true;
      return !!r && affected(input.transferDate, surcharged);
    }
    case "bundled":
      return anyRowAffected(rd.aggregated?.properties, input);
    case undefined:
      return anyRowAffected(rd.properties, input);
    default:
      return false; // 국외 부동산("foreign")
  }
}

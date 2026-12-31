/**
 * 양도세 결과의 「확인이 필요한 사항」 — 결과 화면 카드(`CalculationWarningsCard`)와 결과 PDF가 같이 읽는 단일 소스.
 *
 * 2026-12-26 전에는 PDF가 개정 고지(`lawChangeNotices`)만 실어, 화면에 있는 엔진 고지(`warnings`·일반건물 초과분)가 빠졌다
 * (개정 반영 리뷰 T27-45 · 사용자 결정 Q-12 (가) — 상속·증여 PDF처럼 화면 고지를 전부 싣는다). 문구는 엔진 값을 그대로 옮긴다.
 */
import { mergeGbExcessConfirmNotices } from "@/lib/tax-engine/nbl-confirm-notices";
import { amendment2027Lines } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";

type GbNoticeSource = Parameters<typeof mergeGbExcessConfirmNotices>[0][number];

/**
 * 엔진 `warnings` + 일반건물 상세에만 있는 확인 필요 고지(NBL2611-V10-BX06·V2-C2 — 문구 단일 소스 `nbl-confirm-notices.ts`).
 * 상세는 일괄 단일 일반건물(`generalBuildingValuationDetail`)과 자산별(`generalBuildingDetailsByAsset`) 어느 쪽이든 읽는다.
 */
export function transferResultWarnings(r: {
  warnings?: readonly string[];
  generalBuildingValuationDetail?: GbNoticeSource;
  generalBuildingDetailsByAsset?: Record<string, GbNoticeSource>;
}): string[] {
  const details = [r.generalBuildingValuationDetail, ...Object.values(r.generalBuildingDetailsByAsset ?? {})];
  return [...new Set([...(r.warnings ?? []), ...mergeGbExcessConfirmNotices(details)])];
}

/** 카드에 그리는 순서 그대로 — 개정 고지가 엔진 고지보다 먼저다. */
export function calculationWarningLines(
  warnings: readonly string[] | undefined,
  lawChangeNotices: readonly Amendment2027Notice[] | undefined,
): string[] {
  return [...amendment2027Lines(lawChangeNotices), ...(warnings ?? [])];
}

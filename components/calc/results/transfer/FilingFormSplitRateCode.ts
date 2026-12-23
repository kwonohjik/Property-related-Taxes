/**
 * 파트별 세율(소득세법 §104⑤) 자산의 신고서 ③ 세율구분 코드 — 토지·건물 열마다 그 파트에 적용된 호로 적는다.
 *
 * 종전에는 엔진의 파트별 세율 분기(2호 채택 · 1호 정정 · 부분 비사업용 토지)가 자산 호(`rateClause`)를 싣지 않아
 * 합계·토지·건물 칸이 모두 「-」였다(2026-12-21 실측 — 3시점 환산 단독 소유 · 실가 토지·건물 취득일 다름 · 비주택).
 * 엔진 echo `splitPartRateClauses`(파트 판정이 이미 계산한 호 — 재판정 없음)를 정본 코드표(`resolveFilingRateCode`)에 넘긴다.
 *
 * 규칙은 겸용주택 `fillMixedRateCodeCells`와 같다(계획서 `docs/02-design/features/split-part-filing-rate-code.plan.md`):
 *   - 파트 열 = 그 파트 호의 코드. 과세분(파트 소득금액, 차손 통산 후)이 0이면 비운다.
 *   - 배율 초과 비사업용 파트는 토지 열에 합산된다 — 토지 파트와 둘 다 과세분이 있고 코드가 다르면 토지 열을 비운다.
 *   - 합계 열(다건 건별 신고서·합산 신고서 자산 열 등 한 열도) = 과세분이 있는 파트의 코드가 모두 같을 때만 그 코드(Q-1 a).
 *     별지 제84호서식·부표1 작성방법에 토지·건물을 따로 계산한 자산의 ③ 기재 규칙은 없다(V-2) — 틀린 코드보다 빈칸.
 *   - 1호(합산 누진)가 이겨도 파트 자기 호다(Q-2 a — 엔진 echo가 그렇게 싣는다).
 *
 * 파트 열의 자산종류: 토지·건물 파트는 자산의 종류(주택이면 주택 부수토지·주택 건물 — §104①2·3호 «주택(이에 딸린 토지 포함)»),
 * 배율 초과 비사업용 파트는 토지다(겸용 `fillMixedRateCodeCells`와 같다).
 */
import type { SplitPartRateClause } from "@/lib/tax-engine/transfer-tax-split-part-rate-clause";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { resolveFilingRateCode } from "./filing-rate-code";

type Kind = AssetForm["assetKind"] | undefined;
interface Ctx {
  assetKind: Kind;
  transferDate: string;
  hasCountedRight: boolean;
}

function codeOf(p: SplitPartRateClause, ctx: Ctx): string | undefined {
  if (!p.rateClause) return undefined;
  return resolveFilingRateCode({
    rateClause: p.rateClause,
    assetKind: p.kind === "non_business_land" ? "land" : ctx.assetKind,
    transferDate: ctx.transferDate,
    nonBusinessLandShortTerm: p.nonBusinessLandShortTerm,
    surchargeShortTermClause: p.surchargeShortTermClause,
    surchargeReliefRate: p.surchargeReliefRate,
    surchargeHouseholdHasCountedRight: ctx.hasCountedRight,
  });
}

/** 과세분이 있는 파트들의 코드가 모두 같으면 그 코드, 하나라도 다르거나 단정할 수 없으면 undefined. 과세분 있는 파트가 없으면 undefined. */
function sameCode(parts: SplitPartRateClause[], ctx: Ctx): string | undefined {
  const taxed = parts.filter((p) => p.taxed);
  if (taxed.length === 0) return undefined;
  const codes = taxed.map((p) => codeOf(p, ctx));
  return codes.every((c) => c !== undefined && c === codes[0]) ? codes[0] : undefined;
}

/** 한 열(합계 열 · 다건 건별 신고서 · 합산 신고서 자산 열 · 부분 비사업용 토지)의 코드 */
export function splitPartTotalRateCode(parts: SplitPartRateClause[], ctx: Ctx): string | undefined {
  return sameCode(parts, ctx);
}

/** `split-2col` 토지·건물 열의 코드 */
export function splitPartColumnRateCodes(parts: SplitPartRateClause[], ctx: Ctx): { land?: string; building?: string } {
  // §155⑳ 특례의 주택분 파트는 토지·건물 두 열에 걸친다 — 열 귀속 규칙이 따로 필요해 이번 범위 밖(계획서 §3-3). 파트 열은 비운다.
  if (parts.some((p) => p.kind === "housing")) return {};
  const land = sameCode(parts.filter((p) => p.kind === "land" || p.kind === "non_business_land"), ctx);
  const building = sameCode(parts.filter((p) => p.kind === "building"), ctx);
  return { ...(land ? { land } : {}), ...(building ? { building } : {}) };
}

/**
 * 신고서 ③ 칸 채우기 — 합계 열 + (split-2col이면) 있는 파트 열.
 * `partColumns`: 화면에 있는 파트 열(소유자 분리면 본인 소유 파트만 — `deriveColumns`).
 */
export function fillSplitRateCodeCells(
  parts: SplitPartRateClause[],
  ctx: Ctx,
  setStr: (rowKey: string, col: "total" | "land" | "building", s: string) => void,
  partColumns: readonly ("land" | "building")[],
): void {
  const total = splitPartTotalRateCode(parts, ctx);
  if (total) setStr("rateCode", "total", total);
  const byCol = splitPartColumnRateCodes(parts, ctx);
  for (const col of partColumns) {
    const c = byCol[col];
    if (c) setStr("rateCode", col, c);
  }
}

/** `deriveColumns`(`FilingFormTableColumns.ts`)와 같은 규칙 — 본인이 소유하지 않는 파트 열은 없다. */
export function splitPartColumnsOf(selfOwns: "both" | "land_only" | "building_only" | undefined): ("land" | "building")[] {
  const own = selfOwns ?? "both";
  return [...(own !== "building_only" ? (["land"] as const) : []), ...(own !== "land_only" ? (["building"] as const) : [])];
}

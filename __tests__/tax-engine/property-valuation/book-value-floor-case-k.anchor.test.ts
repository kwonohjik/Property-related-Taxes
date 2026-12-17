import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { caseK } from "../_helpers/unlisted-case-k.fixture";

/**
 * PR-0b — 사례 K 필지·건물별 행에 §55① 후단 장부가액 하한(상증령 §55① 후단, 2004.1.1.~)을 건다.
 * 계획: docs/00-pm/unlisted-stock-pdf-auto-valuation.plan.md P-1 · 엔진 설계 §2 #2.
 *
 * 평가차이 자료(필지·건물별): 토지1 기준시가 5,067,972,000 / 장부 4,802,788,049 · 토지2 381,384,900 / 400,000,000
 *   · 건물1 3,193,813,020 / 641,657,679 · 건물2 1,424,332,768 / 1,595,857,607.
 * 교재 해답의 토지 5,467,972,000 = 5,067,972,000 + 400,000,000, 건물 4,789,670,627 = 3,193,813,020 + 1,595,857,607
 * → 교재도 토지2·건물2를 장부가액으로 올렸다(정당한 사유 없음).
 *
 * 건물의 재무상태표 금액은 합계 2,256,899,037뿐이고 필지별 장부 합은 2,237,515,286이다(차이 19,383,751).
 *   (A) 재무상태표 합계를 행에 나눠 적음 → 교재 해답 301,746
 *   (B) 필지별 장부를 재무상태표 금액 칸에도 적음 → 평가차액 +19,383,751 → 301,887
 */
const supp = (
  name: string,
  evaluationAmount: number,
  bookAmount: number,
  statutoryBookAmount: number,
): EvaluationDeltaRow => ({
  rowId: `a-${name}`,
  category: "asset",
  accountName: name,
  evaluationAmount,
  bookAmount,
  assetValuationBasis: "supplementary",
  bookFloor: { statutoryBookAmount, justification: "not_justified" },
});

function withParcelRows(buildingBooks: [number, number]) {
  const input = caseK();
  const rows = input.netAssetValueRaw.evaluationDeltaRows ?? [];
  const at = rows.findIndex((r) => r.accountName === "토지");
  const parcelRows = [
    supp("토지1", 5_067_972_000, 4_802_788_049, 4_802_788_049),
    supp("토지2", 381_384_900, 400_000_000, 400_000_000),
    supp("건물1", 3_193_813_020, buildingBooks[0], 641_657_679),
    supp("건물2", 1_424_332_768, buildingBooks[1], 1_595_857_607),
  ];
  const rest = rows.filter((r) => r.accountName !== "토지" && r.accountName !== "건물");
  input.netAssetValueRaw.evaluationDeltaRows = [...rest.slice(0, at), ...parcelRows, ...rest.slice(at)];
  return input;
}

describe("사례 K 필지·건물별 행 + §55① 후단 장부가액 하한 (PR-0b · P-1)", () => {
  it("[BF-K1] (A) 건물 재무상태표 합계 2,256,899,037을 행에 나눔 → 교재 해답 301,746", () => {
    const r = evaluateUnlistedStockV2(withParcelRows([661_041_430, 1_595_857_607]));
    expect(r.netAssetTotal).toBe(41_490_185_071);
    expect(r.finalPerShareValue).toBe(301_746);
  });

  it("[BF-K2] (B) 필지별 장부 641,657,679 · 1,595,857,607 → 301,887", () => {
    const r = evaluateUnlistedStockV2(withParcelRows([641_657_679, 1_595_857_607]));
    expect(r.netAssetTotal).toBe(41_490_185_071 + 19_383_751);
    expect(r.finalPerShareValue).toBe(301_887);
  });
});

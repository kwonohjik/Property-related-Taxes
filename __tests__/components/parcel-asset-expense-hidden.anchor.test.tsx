/** @vitest-environment jsdom */
/**
 * anchor — 다필지 모드의 자산 카드 「④ 자본적 지출, 필요경비」(계획서 docs/00-pm/parcel-asset-expense-hidden.plan.md).
 *
 * ④는 다필지면 자산 단위 자본적지출·양도비·이전 형식 필요경비를 싣지 않는다(`transfer-tax-api.ts` `parcelModeActive`) — 종전에는 칸이
 * 그대로 보여 입력이 조용히 버려졌다(브라우저 실측: 자산 칸 1천만·5백만 → 전송 0 · 엔진 필요경비 0). 필요경비는 필지 카드가 받는다.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | PA-1 | 다필지 토지 | 칸 없음 · 안내 · 요약 「필지 카드에서 입력」(값이 있어도 「입력됨」 아님) |
 * | PA-2 | 다필지 해제 토지 · 필지 0개 | 칸 그대로 · 요약 「입력됨」 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AssetSectionExpense } from "@/components/calc/transfer/asset-sections/AssetSectionExpense";
import { summarizeAssetSections } from "@/components/calc/transfer/asset-section-summary";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const PARCEL = {
  id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0",
  useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same",
};
const land = (over: Partial<AssetForm>): AssetForm =>
  ({ ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", capitalExpenditure: "10,000,000", transferExpense: "5,000,000", ...over }) as AssetForm;

function view(a: AssetForm) {
  const { container } = render(<AssetSectionExpense asset={a} onChange={() => {}} isSingleAsset />);
  return {
    notice: !!container.querySelector('[data-testid="parcel-asset-expense-notice"]'),
    capField: !!container.querySelector('[data-field="capitalExpenditure"]'),
    summary: summarizeAssetSections(a, {}).expense,
  };
}

describe("PA 다필지 — 자산 카드 ④ 필요경비 칸", () => {
  it("PA-1 다필지 토지 — 칸 없음 · 안내 · 요약은 「필지 카드에서 입력」", () => {
    expect(view(land({ parcelMode: true, parcels: [PARCEL] as AssetForm["parcels"] }))).toEqual({
      notice: true, capField: false, summary: { label: "필지 카드에서 입력", filled: false },
    });
  });
  it("PA-2 다필지 해제 · 필지 0개 — 칸 그대로 · 「입력됨」", () => {
    for (const a of [land({ parcelMode: false, parcels: [PARCEL] as AssetForm["parcels"] }), land({ parcelMode: true, parcels: [] })]) {
      expect(view(a)).toEqual({ notice: false, capField: true, summary: { label: "입력됨", filled: true } });
    }
  });
});

/**
 * anchor — D-31: 「판정 결과와 다름」 배지를 겸용·다건·일괄 결과 화면에도 단다. D-56: 중과 결과의 넘기기 안내에 범위 문구.
 *
 * 종전: 대조 배지는 단건 결과뷰에만 있어, 판정 메뉴에서 「과세」로 넘긴 뒤 계산기에서 고쳐 비과세가 돼도 나머지 3개 화면은 침묵했다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen, waitFor } from "@testing-library/react";
import type { CalculationRecord } from "@/lib/storage/types";

vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: {
    get: async (id: string) =>
      ({
        id, taxType: "one_house_exemption", resultData: { judgment: { isExempt: false, isPartialExempt: false } },
        taxLawVersion: "2026-06-01", inputHash: "h1", updatedAt: "2026-09-21T01:00:00.000Z",
      }) as unknown as CalculationRecord,
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));

import { mixedUseCalcExemption } from "@/lib/calc/one-house-judgment-provenance";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { mixedUseCase14, CASE14_TRANSFER_PRICE, CASE14_TRANSFER_DATE } from "../tax-engine/_helpers/mixed-use-fixture";

afterEach(cleanup);

const HANDOFF = { sourceJudgmentId: "rec-1", sourceJudgmentInputHash: "h1", importedOneHouseFacts: {} as never, sourceJudgmentMenu: "one_house" as const };
const badge = () => screen.queryByTestId("provenance-verdict-differs");

describe("겸용 결과 → 비과세 축", () => {
  const base = { calculationRoute: { highValueRule: "below_threshold_exempt" }, housingPart: { isExempt: true }, nonBusinessLandPart: null };
  const of = (o: object) => mixedUseCalcExemption({ ...base, ...o } as unknown as MixedUseGainBreakdown);
  it.each([
    ["전액 비과세", {}, { isExempt: true }],
    ["12억 초과", { calculationRoute: { highValueRule: "above_threshold_prorated" }, housingPart: { isExempt: false } }, { isExempt: false, isPartialExempt: true }],
    ["비과세 아님", { calculationRoute: { highValueRule: "non_one_house_full_taxation" }, housingPart: { isExempt: false } }, { isExempt: false }],
    ["배율 초과분 과세 — 대조 안 함", { nonBusinessLandPart: {} }, { isExempt: false, isExemptCore: true }],
    ["계산 미진행 — 대조 안 함", { housingPart: { isExempt: false } }, undefined],
  ])("%s", (_n, o, want) => expect(of(o)).toEqual(want));

  it("화면 — 판정 「과세」인데 계산기가 비과세 축이면 배지", async () => {
    const breakdown = calcMixedUseTransferTax(
      CASE14_TRANSFER_PRICE,
      CASE14_TRANSFER_DATE,
      {
        ...mixedUseCase14(),
        transferStandardPrice: { ...mixedUseCase14().transferStandardPrice, housingBuildingPrice: 100_000_000 },
        acquisitionStandardPrice: { ...mixedUseCase14().acquisitionStandardPrice, housingPrice: 200_000_000, housingBuildingPrice: 40_000_000, landPricePerSqmAtBuildingAcq: 2_500_000 },
      },
      makeMockRates(),
    );
    expect(mixedUseCalcExemption(breakdown)).toBeDefined();
    const exempt = { ...breakdown, calculationRoute: { ...breakdown.calculationRoute, highValueRule: "above_threshold_prorated" as const }, housingPart: { ...breakdown.housingPart, isExempt: false, laterLandExemptExcluded: undefined }, nonBusinessLandPart: null };
    render(<MixedUseResultCard breakdown={exempt} formData={{ ...useCalcWizardStore.getState().formData, ...HANDOFF }} />);
    await waitFor(() => expect(badge()).toBeTruthy());
  });
});

describe("다건 결과 — 건마다 대조", () => {
  function view(over: object) {
    const agg = calculateTransferTaxAggregate(
      { taxYear: 2024, annualBasicDeductionUsed: 0, properties: [{ ...baseTransferInput(over as never), propertyId: "A", propertyLabel: "A" } as never] },
      makeMockRates(),
    );
    const properties = [{ propertyId: "A", propertyLabel: "A", form: { ...useCalcWizardStore.getState().formData, ...HANDOFF } }] as unknown as PropertyItem[];
    render(<MultiTransferTaxResultView result={agg} properties={properties} taxYear={2024} />);
    return agg.properties[0];
  }
  it("비과세로 계산 → 배지", async () => {
    const p = view({ isOneHousehold: true, householdHousingCount: 1, transferPrice: 900_000_000, acquisitionPrice: 300_000_000, acquisitionDate: new Date("2015-01-01"), transferDate: new Date("2024-06-01") });
    expect(p.isExempt).toBe(true);
    await waitFor(() => expect(badge()).toBeTruthy());
  });
  it("과세로 계산 → 배지 없음", async () => {
    view({ isOneHousehold: false, householdHousingCount: 2, transferDate: new Date("2024-06-01") });
    await waitFor(() => expect(screen.getByTestId("provenance-verdict")).toBeTruthy());
    expect(badge()).toBeNull();
  });
});

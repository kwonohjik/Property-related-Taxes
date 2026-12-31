/**
 * anchor: 겸용주택·상업용건물 결과 산식의 개산공제율은 엔진 echo를 쓴다(미등기 0.3%)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { CommercialBuildingValuationDetailCard } from "@/components/calc/results/CommercialBuildingValuationDetailCard";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { mixedUseCase14, CASE14_TRANSFER_PRICE, CASE14_TRANSFER_DATE } from "../tax-engine/_helpers/mixed-use-fixture";
import { makeCase29Input } from "../tax-engine/transfer-tax/_helpers/case-29-fixtures";

afterEach(cleanup);

const CASES = [
  ["등기", false, "3%"],
  ["미등기", true, "0.3%"],
] as const;

const rates = (t: string) => [...t.matchAll(/기준시가[^()=]{0,30}× ([\d.]+%)/g)].map((m) => m[1]);

describe.each(CASES)("개산공제율 결과 산식 — %s", (_n, isUnregistered, rate) => {
  it("겸용주택 — 토지·건물 4개 산식", () => {
    const base = mixedUseCase14();
    const breakdown = calcMixedUseTransferTax(
      CASE14_TRANSFER_PRICE,
      CASE14_TRANSFER_DATE,
      {
        ...base,
        isUnregistered,
        transferStandardPrice: { ...base.transferStandardPrice, housingBuildingPrice: 100_000_000 },
        acquisitionStandardPrice: {
          ...base.acquisitionStandardPrice,
          housingPrice: 200_000_000,
          housingBuildingPrice: 40_000_000,
          landPricePerSqmAtBuildingAcq: 2_500_000,
        },
      },
      makeMockRates(),
    );
    const formData = { ...useCalcWizardStore.getState().formData, isUnregistered };
    const t = render(<MixedUseResultCard breakdown={breakdown} formData={formData} />).container.textContent ?? "";
    const found = rates(t);
    expect(found.length).toBeGreaterThanOrEqual(4);
    expect(new Set(found)).toEqual(new Set([rate]));
  });

  it("상업용건물 평가 카드", () => {
    const result = calculateTransferTax(makeCase29Input({ isUnregistered }), makeMockRates());
    const t = render(
      <CommercialBuildingValuationDetailCard detail={result.commercialBuildingValuationDetail!} transferPrice={0} />,
    ).container.textContent ?? "";
    expect(t).toContain(`취득시 기준시가 × ${rate} (`);
    expect(t).toContain(`119,607,326 × ${rate}`);
  });
});

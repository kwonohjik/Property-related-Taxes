/**
 * anchor — 겸용주택 「주택·상가 환산취득가액」 산식의 분모 × 영 §164⑨1호 (V-17 · Q-3 a). 표시 전용.
 *
 * 종전: 분모에 안분용 원래 기준시가(872,000,000 · 854,834,000)를 적어 식대로 계산하면 표시값이 나오지 않았다.
 * 시료: `expropriation-mixed-use.anchor.test.ts`와 같다. 계획서: docs/00-pm/estimated-acq-formula-164-9-denominator.plan.md §5.4
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/calc/transfer-tax" }));

import { calcMixedUseTransferTaxIdN } from "../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { mixedUseCase14, CASE14_TRANSFER_PRICE, CASE14_TRANSFER_DATE } from "../tax-engine/_helpers/mixed-use-fixture";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const L1 = "소득세법 시행령 §164⑨ 1호 적용";
const EXPR: Partial<MixedUseAssetInput> = {
  transferCause: "public_expropriation",
  housingCompensationTotal: 600_000_000, housingCompensationBasisTotal: 700_000_000,
  commercialLandCompensationTotal: 200_000_000, commercialLandCompensationBasisTotal: 250_000_000,
};
function run(over: Partial<MixedUseAssetInput>) {
  const r = calcMixedUseTransferTaxIdN(CASE14_TRANSFER_PRICE, CASE14_TRANSFER_DATE, {
    ...mixedUseCase14(), usePreHousingDisclosure: false, preHousingDisclosure: undefined,
    acquisitionStandardPrice: { housingPrice: 400_000_000, commercialBuildingPrice: 30_000_000, landPricePerSqm: 2_380_000, landPricePerSqmAtBuildingAcq: 2_380_000 },
    ...over,
  }, makeMockRates());
  const f = createDefaultTransferFormData();
  f.assets[0] = { ...f.assets[0], assetKind: "housing", isMixedUseHouse: true } as AssetForm;
  const text = (render(<MixedUseResultCard breakdown={r} formData={f} />).container.textContent ?? "").replace(/\s+/g, " ");
  return { r, text };
}
const N = (s: string) => Number(s.replace(/,/g, ""));
function formula(text: string, side: "주택" | "상가") {
  const bottom = side === "주택" ? "양도시 개별주택공시가격" : "양도시 상가부분 기준시가";
  const m = new RegExp(`§97: ${side} 양도가액 ([\\d,]+) × \\D[^×]*? ([\\d,]+)${bottom}(?:\\(([^)]*)\\))? ([\\d,]+)`).exec(text);
  expect(m, side).not.toBeNull();
  return { value: Number((BigInt(N(m![1])) * BigInt(N(m![2]))) / BigInt(N(m![4]))), label: m![3], denominator: N(m![4]) };
}

describe("겸용주택 환산 산식 분모", () => {
  it("수용 — 식대로 계산하면 표시값: 주택 분모 600,000,000 · 상가 분모 250,000,000(토지 2억 + 건물 5천만)", () => {
    const { r, text } = run(EXPR);
    expect([r.housingPart.estimatedAcquisitionPrice, r.commercialPart.estimatedAcquisitionPrice]).toEqual([774_287_896, 1_566_748_114]);
    expect(formula(text, "주택")).toEqual({ value: 774_287_896, label: L1, denominator: 600_000_000 });
    expect(formula(text, "상가")).toEqual({ value: 1_566_748_114, label: L1, denominator: 250_000_000 });
    // 양도가액 안분 행은 원래 기준시가 그대로
    expect(text).toContain("주택부분 기준시가 872,000,000주택부분 872,000,000 + 상가부분 854,834,000");
  });
  it("수용인데 줄일 차액 없음 · 수용 아님 — 원래 분모 · 조문 없음", () => {
    for (const over of [{ ...EXPR, housingCompensationTotal: 900_000_000, housingCompensationBasisTotal: 900_000_000, commercialLandCompensationTotal: 900_000_000, commercialLandCompensationBasisTotal: 900_000_000 }, {}]) {
      const { r, text } = run(over);
      expect(formula(text, "주택")).toEqual({ value: r.housingPart.estimatedAcquisitionPrice, label: undefined, denominator: 872_000_000 });
      expect(formula(text, "상가")).toEqual({ value: r.commercialPart.estimatedAcquisitionPrice, label: undefined, denominator: 854_834_000 });
      cleanup();
    }
  });
});

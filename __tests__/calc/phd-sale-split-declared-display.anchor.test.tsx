/**
 * §164⑦ 3-시점 경로 × 양도가액 구분 기재 — 결과 화면 산식이 **표시값을 유도**하는가(2026-12-21 결정 「가」).
 *
 * 구분 가액이 적용되면 환산은 파트별(그 파트 양도가액 × 취득시 성분 ÷ 양도시 성분)이고 총 환산취득가는 두 파트의 합이다.
 * 종전 산식(총액 × 비율)을 그대로 두면 화면 식이 자기 값을 만들지 못한다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { PreHousingDisclosureDetailSection } from "@/components/calc/results/transfer/PreHousingDisclosureDetailSection";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { PHD_INPUT, PHD_TRANSFER_PRICE } from "../tax-engine/transfer-tax/_helpers/pre-housing-disclosure-fixture";

afterEach(cleanup);

function run(over: Partial<TransferTaxInput> = {}) {
  return calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: PHD_TRANSFER_PRICE, transferDate: new Date("2026-02-16"),
      acquisitionDate: new Date("2014-09-14"), landAcquisitionDate: new Date("2013-06-01"), acquisitionPrice: 0,
      useEstimatedAcquisition: true, acquisitionMethod: "estimated", expenses: 0, isOneHousehold: true,
      householdHousingCount: 2, residencePeriodMonths: 0, preHousingDisclosure: PHD_INPUT,
      ...over,
    } as Partial<TransferTaxInput>),
    makeMockRates(),
  );
}

function rowFormula(r: ReturnType<typeof run>, label: string): string {
  const { container } = render(<PreHousingDisclosureDetailSection result={r} />);
  const row = [...container.querySelectorAll("div.py-2")].find((d) => d.textContent?.startsWith(label))!;
  return row.querySelector("p")!.textContent ?? "";
}

const num = (s: string) => Number(s.replace(/,/g, ""));

describe("3-시점 결과 산식 — 구분 기재 적용", () => {
  it("구분 기재(30% 안) — 파트 환산 산식이 표시값을 만들고, 총 환산취득가 = 두 파트 합", () => {
    const land = Math.floor(PHD_TRANSFER_PRICE * 0.7);
    const r = run({ landTransferPrice: land, buildingTransferPrice: PHD_TRANSFER_PRICE - land, landSplitMode: "actual" } as Partial<TransferTaxInput>);
    const phd = r.preHousingDisclosureDetail!;
    expect(phd.saleSplitSource).toBe("declared");
    expect(phd.landTransferPrice).toBe(land);
    expect(phd.landAcquisitionPrice).toBe(Math.floor((land * phd.landHousingAtAcquisition) / phd.landHousingAtTransfer));
    expect(phd.totalEstimatedAcquisitionPrice).toBe(phd.landAcquisitionPrice + phd.buildingAcquisitionPrice);

    const f = rowFormula(r, "토지 환산취득가");
    expect(f).toContain(`토지 양도가액 ${land.toLocaleString("ko-KR")}`);
    expect(f).toContain(`양도시 토지 성분 ${phd.landHousingAtTransfer.toLocaleString("ko-KR")}`);
    expect(rowFormula(r, "총 환산취득가")).toContain("토지 환산취득가(");
    expect(rowFormula(r, "토지 양도가액")).toContain("계약서에 구분 기재");
  });

  it("구분 기재 없음 — 종전 산식 그대로(총액 × 비율)", () => {
    const r = run();
    expect(r.preHousingDisclosureDetail!.saleSplitSource).toBeUndefined();
    expect(rowFormula(r, "총 환산취득가")).toContain(`양도가액 ${PHD_TRANSFER_PRICE.toLocaleString("ko-KR")}`);
    expect(rowFormula(r, "토지 양도가액")).not.toContain("계약서");
  });

  it("§164⑨1호 수용 특례 + 구분 기재 — 파트 분모에 같은 배율(양도시 주택가격 ÷ 낮춘 분모)", () => {
    const land = Math.floor(PHD_TRANSFER_PRICE * 0.7);
    const r = run({
      landTransferPrice: land, buildingTransferPrice: PHD_TRANSFER_PRICE - land, landSplitMode: "actual",
      transferCause: "public_expropriation", housingCompensationTotal: 500_000_000, housingCompensationBasisTotal: 550_000_000,
    } as Partial<TransferTaxInput>);
    const phd = r.preHousingDisclosureDetail!;
    expect(phd.conversionDenominator).toBe(500_000_000);
    const base = Math.floor((land * phd.landHousingAtAcquisition) / phd.landHousingAtTransfer);
    expect(phd.landAcquisitionPrice).toBe(Math.floor((base * PHD_INPUT.transferHousingPrice) / 500_000_000));
    const f = rowFormula(r, "토지 환산취득가");
    expect(f).toContain("500,000,000");
    expect(num(String(phd.landAcquisitionPrice))).toBeGreaterThan(base);
  });
});

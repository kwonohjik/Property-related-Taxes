/**
 * SR1225-118 — 경과조치 입력 없이 양도일 창(가목)으로 유예한 결과에도 근거 목 「a」를 싣고, 결과 배너에 근거 줄이 나온다.
 *
 * ④는 유예 창 안에서 `gracePeriod`를 보내지 않는다(`gracePeriodInScope`). 그래서 엔진은 날짜 범위(`isSurchargeSuspended`)로만 유예했고
 * `surchargeSuspensionBasis`가 비어 있었다. 「가목」 표기는 목 신설일(2026-02-27)부터 붙는다(D-10 · MHS2612-MS-39).
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { baseTransferInput, makeHouseInfo, makeMockRatesWithHouseEngine } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);

function suspendedRates() {
  const rates = makeMockRatesWithHouseEngine();
  const surcharge = rates.get("transfer:surcharge:_default")!;
  rates.set("transfer:surcharge:_default", {
    ...surcharge,
    specialRules: { surcharge_suspended: true, suspended_types: ["multi_house_2", "multi_house_3plus"], suspended_until: "2026-05-09" },
  });
  return rates;
}

/** 강남 2주택 · 2020-01-01 취득 · 경과조치 입력 없음(④가 창 안에서 보내지 않는 모양) */
const household = (transferDate: string) =>
  calculateTransferTax(
    baseTransferInput({
      transferPrice: 500_000_000, acquisitionPrice: 300_000_000,
      acquisitionDate: new Date("2020-01-01"), transferDate: new Date(transferDate),
      isRegulatedArea: true, householdHousingCount: 2, isOneHousehold: true, sellingHouseId: "h1",
      houses: [makeHouseInfo("h1", { regionCode: "11680" }), makeHouseInfo("h2")],
    }),
    suspendedRates(),
  );

const view = (transferDate: string) =>
  render(
    <TransferTaxResultView
      result={household(transferDate)}
      formData={{ ...createDefaultTransferFormData(), transferDate }}
      onReset={() => {}}
      onBack={() => {}}
    />,
  ).container.textContent ?? "";

describe("SR1225-118 가목 유예 근거 줄", () => {
  it.each(["2026-02-26", "2026-02-27"])("SR118-3 양도 %s — 엔진이 근거 a를 싣는다", (td) => {
    const r = household(td);
    expect([r.isSurchargeSuspended, r.surchargeSuspensionBasis]).toEqual([true, "a"]);
  });

  it("SR118-3 2026-02-26 양도 — 근거 줄은 있고 목 없이 호만 적는다", () => {
    const t = view("2026-02-26");
    expect(t).toContain("근거: 2026-05-09까지 양도 (소득세법 시행령 §167의10①12의2)");
    expect(t).not.toContain("§167의10①12의2 가목");
  });

  it("SR118-3 2026-02-27 양도 — 근거 줄에 「가목」이 붙는다", () => {
    expect(view("2026-02-27")).toContain("근거: 2026-05-09까지 양도 (소득세법 시행령 §167의10①12의2 가목)");
  });
});

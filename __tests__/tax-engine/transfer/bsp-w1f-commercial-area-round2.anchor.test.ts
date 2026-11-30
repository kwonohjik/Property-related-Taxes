/**
 * anchor (건물 기준시가 리뷰 2026-11 묶음 F · G-15) — 상가 연면적(전용 + 공유)은 round2 후 단가에 곱한다.
 *
 * `exclusiveArea + commonArea`의 float 합(10 + 54.04 = 64.03999999999999)을 그대로
 * `multiplyByArea`에 넘기면 십진 분해가 14자리로 읽어 floor가 1원을 깎았다
 * (호별총액 192,119,999 · 환산취득가 362,999,999). 화면은 round2(전용 + 공유) = 64.04를 보여 준다.
 * 저장소 규칙: 「면적 반올림은 round2() 후 단가 곱셈」(CLAUDE.md · area-utils.ts).
 *
 * 세 곳: commercial-building-valuation.ts(양도시·최초고시·취득시 호별총액) ·
 *        transfer-tax-commercial-step.ts(§164⑨ 수용 분모 표시값) ·
 *        inheritance-acquisition-helpers.ts(§164⑥ 상속 P_A).
 */
import { describe, it, expect } from "vitest";
import { calculateCommercialBuildingValuation } from "@/lib/tax-engine/commercial-building-valuation";
import { computeCommercial164_6StdPrice } from "@/lib/tax-engine/inheritance-acquisition-helpers";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { runCommercialBuildingStep } from "@/lib/tax-engine/transfer-tax-commercial-step";
import { baseTransferInput } from "../_helpers/mock-rates";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";

const EA = 10;
const SA = 54.04; // 10 + 54.04 = 64.03999999999999 (float)

describe("G-15 — 상가 환산 엔진 연면적 round2", () => {
  it("전제: float 합은 64.04 아래로 표현된다", () => {
    expect(EA + SA).not.toBe(64.04);
    expect(multiplyByArea(3_000_000, EA + SA)).toBe(192_119_999);
    expect(multiplyByArea(3_000_000, 64.04)).toBe(192_120_000);
  });

  it("C-02(호별고시 후 취득) — 양도시 호별총액·환산취득가가 1원 과소가 아니다", () => {
    const r = calculateCommercialBuildingValuation(
      {
        isPreDisclosure: false,
        exclusiveArea: EA,
        commonArea: SA,
        landArea: 20,
        unitPriceAtTransfer: 3_000_000,
        unitPriceAtAcquisition: 2_178_000,
      },
      500_000_000,
    );
    expect(r.floorAreaTotal).toBe(64.04);
    expect(r.unitPriceTotalAtTransfer).toBe(192_120_000);
    // 500,000,000 × (2,178,000 × 64.04) ÷ 192,120,000 = 363,000,000
    expect(r.estimatedAcquisitionTotal).toBe(363_000_000);
  });

  it("C-01(호별고시 전 취득) — 최초고시 호별총액도 round2 면적으로 곱한다", () => {
    const r = calculateCommercialBuildingValuation(
      {
        isPreDisclosure: true,
        exclusiveArea: EA,
        commonArea: SA,
        landArea: 20,
        unitPriceAtTransfer: 3_000_000,
        unitPriceAtFirstDisclosure: 3_000_000,
        buildingStdPriceAtAcquisition: 50_000_000,
        buildingStdPriceAtFirstDisclosure: 50_000_000,
        landPriceAtAcquisition: 1_000_000,
        landPriceAtFirstDisclosure: 1_000_000,
        landPriceAtTransfer: 2_000_000,
        buildingStdPriceAtTransfer: 60_000_000,
      } as Parameters<typeof calculateCommercialBuildingValuation>[0],
      500_000_000,
    );
    expect(r.unitPriceTotalAtTransfer).toBe(192_120_000);
    // 최초고시 단가 = 양도시 단가, 취득시 기준시가합 = 최초고시시 → 환산기준시가 = 최초고시 호별총액
    // → 환산취득가 = 양도가액 × 192,120,000 ÷ 192,120,000 = 양도가액
    expect(r.estimatedAcquisitionTotal).toBe(500_000_000);
  });

  it("§164⑥ 상속 P_A — 최초고시 호별총액이 1원 과소가 아니다", () => {
    const pa = computeCommercial164_6StdPrice({
      exclusiveArea: EA,
      commonArea: SA,
      landArea: 20,
      unitPriceAtFirstDisclosure: 3_000_000,
      landPriceAtAcquisition: 1_000_000,
      landPriceAtFirstDisclosure: 1_000_000,
      buildingStdPriceAtAcquisition: 50_000_000,
      buildingStdPriceAtFirstDisclosure: 50_000_000,
    });
    // 취득시 기준시가합 = 최초고시시 기준시가합 → P_A = 최초고시 호별총액
    expect(pa).toBe(192_120_000);
  });

  it("§164⑨ 수용 — 분모 표시값(detail.denominator)이 실제 양도시 호별총액과 같다", () => {
    const step = runCommercialBuildingStep(
      baseTransferInput({
        propertyType: "commercial_building",
        transferPrice: 500_000_000,
        transferDate: new Date("2020-06-01"),
        acquisitionDate: new Date("2010-06-01"),
        acquisitionPrice: 0,
        useEstimatedAcquisition: true,
        transferCause: "public_expropriation",
        compensationPerSqm: 3_000_000,
        compensationBasisStdPrice: 4_000_000,
        commercialBuildingValuation: {
          isPreDisclosure: false,
          exclusiveArea: EA,
          commonArea: SA,
          landArea: 20,
          unitPriceAtTransfer: 3_500_000,
          unitPriceAtAcquisition: 2_178_000,
        },
      } as Partial<TransferTaxInput>),
    );
    expect(step?.expropriationValuationDetail?.chosenPerSqm).toBe(3_000_000);
    expect(step?.detail.unitPriceTotalAtTransfer).toBe(192_120_000);
    expect(step?.expropriationValuationDetail?.denominator).toBe(192_120_000);
  });
});

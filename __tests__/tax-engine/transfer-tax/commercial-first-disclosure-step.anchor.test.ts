/**
 * 상가·오피스텔 §164⑧ 준용 보유월수 C — 이 자산의 최초고시일(`firstDisclosureDate`)까지 (리뷰 2026-11 G-12 (b)).
 *
 * 입력(G-12 사례): 양도 500,000,000 · 전용 60 + 공용 20㎡ · 대지 20㎡ · 양도시 호별 3,000,000/㎡ · 최초고시 호별 2,500,000/㎡ ·
 * 취득시·최초고시시 토지 2,000,000/㎡ · 건물 60,000,000(두 시점 합계 모두 100,000,000 → 괄호 단서) · B 90,000,000 · D 12(기본).
 * 분모 = A + (A−B)×min(C/D,1): C ≥ 12이면 110,000,000 → P_A 181,818,181 → 환산취득가 378,787,877 · C 미주입이면 분모 100,000,000 → 416,666,666.
 * ⚠️ C/D에 100% 한도가 있어 C ≥ 12이면 결과가 같다 — 날짜가 금액을 바꾸는 경우는 (가) 취득이 2005-01-01 이후 (나) 2005-01-01 전 12개월 이내인데 실제 최초고시일이 훨씬 늦은 경우뿐이다.
 */
import { describe, it, expect } from "vitest";
import { runCommercialBuildingStep } from "@/lib/tax-engine/transfer-tax-commercial-step";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

function stepOf(acquisitionDate: string, firstDisclosureDate?: Date | string, isPreDisclosure = true) {
  const input = {
    propertyType: "commercial_building",
    transferPrice: 500_000_000,
    transferDate: D("2026-05-01"),
    acquisitionDate: D(acquisitionDate),
    acquisitionPrice: 0,
    expenses: 0,
    useEstimatedAcquisition: true,
    commercialBuildingValuation: {
      isPreDisclosure,
      ...(isPreDisclosure ? {} : { unitPriceAtAcquisition: 2_000_000 }),
      exclusiveArea: 60, commonArea: 20, landArea: 20,
      unitPriceAtTransfer: 3_000_000, unitPriceAtFirstDisclosure: 2_500_000,
      landPriceAtTransfer: 3_000_000, landPriceAtAcquisition: 2_000_000, landPriceAtFirstDisclosure: 2_000_000,
      buildingStdPriceAtAcquisition: 60_000_000, buildingStdPriceAtFirstDisclosure: 60_000_000, buildingStdPriceAtTransfer: 70_000_000,
      prevStdPriceSum: 90_000_000,
      ...(firstDisclosureDate !== undefined ? { firstDisclosureDate } : {}),
    },
  } as unknown as TransferTaxInput;
  return runCommercialBuildingStep(input)!;
}

describe("G-12 (b) — C가 이 자산의 최초고시일까지로 계산된다", () => {
  const cases: [string, string | undefined, number | undefined, number, number][] = [
    // 취득 · 최초고시일 · C(echo) · P_A · 환산취득가
    ["2015-06-01", "2023-01-01", 92, 181_818_181, 378_787_877], // 리뷰 사례 — 종전(2005 고정) 416,666,666(+37,878,789 과대)
    ["2004-06-01", "2023-01-01", 224, 181_818_181, 378_787_877], // 종전 C=8 → 390,625,002
    ["2004-12-15", "2023-01-01", 217, 181_818_181, 378_787_877], // 종전 C=1 → 413,223,141
    ["2022-12-31", "2023-01-01", 1, 198_347_108, 413_223_141],
    ["2004-06-01", "2005-01-01", 8, 187_500_001, 390_625_002], // 2005-01-01 = 종전과 같다(회귀 0)
    ["2004-06-01", undefined, 8, 187_500_001, 390_625_002], // 날짜 없음 = 종전 의미(2005-01-01 기준 C=8)
    ["2015-06-01", undefined, undefined, 200_000_000, 416_666_666], // 날짜 없음 + 취득 ≥ 2005 → C 없음(종전의 조용한 누락 — 이제 ⑧이 날짜를 요구한다)
    ["2023-01-01", "2023-01-01", undefined, 200_000_000, 416_666_666], // 취득 = 최초고시일 → C=0 미주입(던지지 않는다 · ⑧이 막는다)
  ];
  for (const [acq, first, c, pa, total] of cases) {
    it(`취득 ${acq} · 최초고시일 ${first ?? "(없음)"} → 환산취득가 ${total.toLocaleString()}`, () => {
      const r = stepOf(acq, first ? D(first) : undefined);
      expect(r.detail.holdingMonthsToFirstDisclosure).toBe(c);
      expect(r.detail.estimatedBasisAtAcq).toBe(pa);
      expect(r.acquisitionPrice).toBe(total);
    });
  }

  it("echo — 날짜를 받은 입력만 결과에 최초고시일을 싣는다(옛 호출의 결과 모양 불변)", () => {
    expect(stepOf("2015-06-01", D("2023-01-01")).detail.firstDisclosureDate).toBe("2023-01-01");
    expect("firstDisclosureDate" in stepOf("2004-06-01").detail).toBe(false);
  });

  it("echo — post_disclosure에는 날짜가 와도 싣지 않는다(C를 쓰지 않는 경로 — 결과 카드 라벨이 쓰이지 않는 날짜를 따르지 않는다)", () => {
    const r = stepOf("2015-06-01", D("2023-01-01"), false);
    expect(r.detail.holdingMonthsToFirstDisclosure).toBeUndefined();
    expect("firstDisclosureDate" in r.detail).toBe(false);
  });

  it("C/D 100% 한도 — C ≥ 12이면 날짜를 더 늦춰도 같다(취득 2004-06-01: 2005-01-01 C=8 ≠ 2023 C=224)", () => {
    expect(stepOf("2004-06-01", D("2012-01-01")).acquisitionPrice).toBe(stepOf("2004-06-01", D("2023-01-01")).acquisitionPrice);
  });

  it("문자열이 닿으면 던진다 — ⑭ 변환 누락이 「C가 조용히 빠짐」으로 나타나지 않는다", () => {
    expect(() => stepOf("2015-06-01", "2023-01-01")).toThrow(/Date/);
    expect(() => stepOf("2015-06-01", new Date("invalid"))).toThrow(/Date/);
  });
});

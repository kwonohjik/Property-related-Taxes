/**
 * anchor — 차손 통산의 「같은 세율」(영 §167의2①1호)은 통산 전 자산 단독 승자를 쓰고(현행 유지 · 사용자 결정 2026-12-27),
 * 통산·기본공제 뒤 적용 세율이 그와 달라 배분이 달라질 수 있을 때만 「확인 필요」를 알린다. 세액은 바뀌지 않는다.
 * §104⑤1호를 채택한 신고는 바꾼 키로 다시 계산해 산출세액·결정세액·총 납부세액 중 하나라도 달라지면 알린다(사용자 결정).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { transferPdfConfirmLines } from "@/lib/pdf/sections/transfer-confirm-notes";
import { transferResultWarnings } from "@/lib/calc/transfer-result-warnings";
import { baseTransferInput } from "../_helpers/mock-rates";

const TD = new Date("2026-09-18");
const asset = (gain: number, acquiredOn: string, o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferPrice: 2_000_000_000, acquisitionPrice: 2_000_000_000 - gain, transferDate: TD, acquisitionDate: new Date(acquiredOn),
    residencePeriodMonths: 0, ...o,
  });
const house3 = { householdHousingCount: 3, isRegulatedArea: true, wasRegulatedAtAcquisition: true } as const;
const land = (gain: number, acquiredOn: string) => asset(gain, acquiredOn, { propertyType: "land", householdHousingCount: 0 });

const run = (...props: TransferTaxInput[]) =>
  calculateTransferTaxAggregate(
    { taxYear: 2026, annualBasicDeductionUsed: 0, properties: props.map((p, i) => ({ ...p, propertyId: `p${i + 1}`, propertyLabel: `자산 ${i + 1}` })) } as unknown as AggregateTransferInput,
    loadFallbackTransferRates(TD),
  );
const noticesOf = (agg: ReturnType<typeof run>) => agg.warnings.filter((w) => w.includes("차손 배분이 달라질 수"));
const notice = (names: string) =>
  `소득세법 §102 ② + 시행령 §167의2 — 양도차손을 먼저 공제하는 「같은 세율을 적용받는 자산」은 통산하기 전에 자산마다 계산한 세율로 정했습니다. ` +
  `통산·기본공제 뒤 적용된 세율이 그와 다른 자산(${names})이 있어, 적용된 세율을 기준으로 하면 차손 배분이 달라질 수 있습니다. ` +
  "세율을 판정하는 시점을 정한 명문과 해석례를 확인하지 못했습니다 — 확인 필요.";

describe("통산 뒤 적용 세율이 키와 다르고 배분이 달라질 수 있으면 고지", () => {
  it("중과 → 단기 (통산으로 과세표준이 줄어든 자산) — 세액 그대로", () => {
    const agg = run(asset(300_000_000, "2025-01-01", house3), land(300_000_000, "2024-01-01"), asset(-150_000_000, "2025-01-01", house3));
    expect([agg.calculatedTax, agg.totalTax]).toEqual([199_060_000, 218_966_000]);
    expect(noticesOf(agg)).toEqual([notice("자산 1")]);
    // 화면 「확인이 필요한 사항」과 PDF는 같은 목록이다
    expect(transferResultWarnings(agg)).toContain(notice("자산 1"));
    expect(transferPdfConfirmLines(agg as unknown as Record<string, unknown>)).toContain(notice("자산 1"));
  });
  it("단기 → 중과 (합산에서 승자가 바뀐 자산) — 세액 그대로", () => {
    const agg = run(
      asset(200_000_000, "2025-03-10", house3), asset(200_000_000, "2025-03-10", house3), land(300_000_000, "2022-01-01"),
      asset(-100_000_000, "2025-03-10", { householdHousingCount: 2 }),
    );
    expect([agg.calculatedTax, agg.totalTax]).toEqual([267_300_000, 294_030_000]);
    expect(noticesOf(agg)).toEqual([notice("자산 1 · 자산 2")]);
  });
});

describe("§104⑤1호(전체 누진)를 채택한 신고 — 다시 계산한 산출세액·결정세액·총 납부세액 중 하나라도 달라질 때 (사용자 결정)", () => {
  const nbl = (gain: number, acquiredOn: string) => asset(gain, acquiredOn, { propertyType: "land", householdHousingCount: 0, isNonBusinessLand: true });
  const totalsOf = (agg: ReturnType<typeof run>) =>
    [agg.comparedTaxApplied, agg.calculatedTaxByGroups, agg.calculatedTaxByGeneral, agg.calculatedTax, agg.totalTax];
  const generalNotice = (names: string) =>
    "소득세법 §102 ② + 시행령 §167의2 — 양도차손을 먼저 공제하는 「같은 세율을 적용받는 자산」은 통산하기 전에 자산마다 계산한 세율로 정했습니다. " +
    `통산·기본공제 뒤 소득세법 §104⑤ 2호 계산에서 적용한 세율이 그와 다른 자산(${names})이 있어, 그 세율을 기준으로 하면 차손 배분이 달라질 수 있습니다. ` +
    "세율을 판정하는 시점을 정한 명문과 해석례를 확인하지 못했습니다 — 확인 필요.";

  it("다시 배분한 2호가 1호를 넘는 신고 — 알린다. 지목한 세율은 2호 계산의 세율이라고 적는다", () => {
    const agg = run(
      nbl(110_000_000, "2025-06-01"), nbl(220_000_000, "2025-06-01"), land(400_000_000, "2022-01-01"),
      land(-70_000_000, "2025-06-01"), land(20_000_000, "2025-06-01"),
    );
    expect(totalsOf(agg)).toEqual(["general", 233_240_000, 235_170_000, 235_170_000, 258_687_000]);
    // 자산 열은 1호 계산의 것이다(누진 42%) — 통산 키와 견주는 2호 세율은 고지 문장이 가리킨다
    expect(agg.properties.slice(0, 2).map((p) => [p.appliedRate, p.rateClause])).toEqual([[0.42, "104-1-1"], [0.42, "104-1-1"]]);
    expect(noticesOf(agg)).toEqual([generalNotice("자산 1 · 자산 2")]);
  });

  it("2호의 배분은 달라져도 다시 비교한 산출세액이 1호 그대로 — 알리지 않는다 · 세액 그대로", () => {
    const agg = run(
      nbl(150_000_000, "2025-06-01"), nbl(150_000_000, "2025-06-01"), land(500_000_000, "2022-01-01"),
      nbl(-50_000_000, "2025-06-01"), land(50_000_000, "2025-06-01"),
    );
    expect(totalsOf(agg)).toEqual(["general", 279_438_518, 282_210_000, 282_210_000, 310_431_000]);
    expect(noticesOf(agg)).toEqual([]);
  });

  /**
   * 1호의 산출세액은 과세표준 합계의 누진세액이라 차손 배분이 바뀌어도 같지만 감면 배분은 바뀐다 —
   * 이 신고를 바꾼 키로 계산하면 산출 524,235,000(같음) · 결정 511,781,200 · 총액 565,450,080(probe 실측)이다.
   */
  const e77 = { type: "public_expropriation", cashCompensation: 2_000_000_000, bondCompensation: 0, businessApprovalDate: new Date("2025-01-01") } as const;
  const boundary = (reductions: TransferTaxInput["reductions"]) =>
    run(
      land(1_000_000_000, "2018-01-01"), nbl(-60_000_000, "2025-06-01"),
      asset(300_000_000, "2015-01-01", { propertyType: "land", householdHousingCount: 0, isNonBusinessLand: true, reductions }),
      nbl(150_000_000, "2025-06-01"), nbl(150_000_000, "2025-06-01"),
    );

  it("산출세액은 같고 감면 배분(결정세액·총 납부세액)만 달라지는 신고 — 알린다 · 세액 그대로", () => {
    const agg = boundary([e77]);
    expect(totalsOf(agg)).toEqual(["general", 503_450_000, 524_235_000, 524_235_000, 567_269_037]);
    expect(agg.determinedTax).toBe(513_802_264);
    expect(noticesOf(agg)).toEqual([generalNotice("자산 4 · 자산 5")]);
    expect(transferResultWarnings(agg)).toContain(generalNotice("자산 4 · 자산 5"));
    expect(transferPdfConfirmLines(agg as unknown as Record<string, unknown>)).toContain(generalNotice("자산 4 · 자산 5"));
  });

  it("같은 신고에 감면이 없으면 셋 다 같다 — 알리지 않는다", () => {
    const agg = boundary([]);
    expect([agg.comparedTaxApplied, agg.calculatedTax, agg.determinedTax]).toEqual(["general", 524_235_000, 524_235_000]);
    expect(noticesOf(agg)).toEqual([]);
  });
});

describe("대조 — 고지하지 않는다", () => {
  it("적용 세율이 키와 달라도 배분할 곳이 하나뿐", () => {
    expect(noticesOf(run(asset(300_000_000, "2025-01-01", house3), asset(-150_000_000, "2025-01-01", house3)))).toEqual([]);
  });
  it("통산이 없다 — 합산에서 승자가 바뀌어도", () => {
    expect(noticesOf(run(asset(200_000_000, "2025-03-10", house3), asset(200_000_000, "2025-03-10", house3)))).toEqual([]);
  });
  it("통산이 있어도 적용 세율이 키와 같다", () => {
    expect(noticesOf(run(land(300_000_000, "2022-01-01"), land(200_000_000, "2022-01-01"), land(-100_000_000, "2022-01-01")))).toEqual([]);
  });
});

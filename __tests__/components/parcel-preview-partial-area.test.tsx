/**
 * 다필지 카드 「개산공제(자동)」 미리보기 — 면적은 ④ API 변환·엔진과 같은 규칙이어야 한다.
 *
 * 일부 양도(`partial`)의 취득 기준시가는 취득 전체가 아니라 **양도한 부분의 면적**으로 센다
 * (`resolveAcqAreaForStdPrice` · 계획서 transfer-partial-area-apportionment §0 C-6).
 * 미리보기가 취득면적(4,500)을 그대로 써서 엔진 값(322,500원)과 다른 580,500원을 보였다
 * — 집행기준 99-164-5 사례를 브라우저로 계산하다 발견(표시 전용 · 세액 불변).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { ParcelListInput } from "@/components/calc/inputs/ParcelListInput";
import type { ParcelFormItem } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const base: ParcelFormItem = {
  id: "p-1",
  acquisitionDate: "1993-01-15",
  acquisitionMethod: "estimated",
  acquisitionPrice: "",
  acquisitionArea: "4500",
  transferArea: "2500",
  standardPricePerSqmAtAcq: "4300",
  standardPricePerSqmAtTransfer: "10000",
  expenses: "0",
  capitalExpenditure: "0",
  transferExpense: "0",
  useDayAfterReplotting: false,
  replottingConfirmDate: "",
  useExchangeLandReduction: false,
  entitlementArea: "",
  allocatedArea: "",
  priorLandArea: "",
  compensationPerSqm: "",
  compensationBasisStdPrice: "",
  areaScenario: "partial",
};

function preview(over: Partial<ParcelFormItem>) {
  const { container } = render(
    <ParcelListInput parcels={[{ ...base, ...over }]} totalTransferPrice={100_000_000} onChange={() => {}} />,
  );
  return container.textContent ?? "";
}

describe("다필지 카드 개산공제 미리보기 — 일부 양도 면적", () => {
  it("일부 양도: 양도분 면적(2,500㎡)으로 센다 — 2,500 × 4,300 × 3% = 322,500원", () => {
    const t = preview({});
    expect(t).toContain("322,500");
    expect(t).not.toContain("580,500");
  });

  it("취득면적 = 양도면적(일반): 같은 값", () => {
    const t = preview({ areaScenario: "same", acquisitionArea: "2500", transferArea: "2500" });
    expect(t).toContain("322,500");
  });

  it("일부 양도인데 양도면적이 비어 있으면 취득면적으로 fallback(입력 중) — 4,500 × 4,300 × 3% = 580,500원", () => {
    const t = preview({ transferArea: "" });
    expect(t).toContain("580,500");
  });

  it("areaScenario가 없는 구 세션 필지도 기본값 partial로 읽는다(헬퍼 기본값 same에 속지 않는다)", () => {
    const t = preview({ areaScenario: undefined as unknown as ParcelFormItem["areaScenario"] });
    expect(t).toContain("322,500");
  });
});

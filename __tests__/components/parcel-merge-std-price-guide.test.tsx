/**
 * 합병 후 분할 양도 토지의 취득시 기준시가 안내 — 집행기준 99-164-4(취득일 같음)·99-164-5(취득일 다름).
 * 안내 전용(세액 불변). 접힘 상태여도 DOM에 남아야 인쇄(`hidden print:block`)에 나온다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ParcelMergeStdPriceHint } from "@/components/calc/transfer/ParcelMergeStdPriceHint";
import { ParcelListInput } from "@/components/calc/inputs/ParcelListInput";
import { buildParcelsPayload } from "@/lib/calc/transfer-tax-api-parcels";
import { calculateMultiParcelTransfer } from "@/lib/tax-engine/multi-parcel-transfer";
import type { ParcelFormItem } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

describe("ParcelMergeStdPriceHint — 합병 토지 취득시 기준시가 안내", () => {
  it("요약 줄이 보이고, 접힌 상태에서도 본문에 두 집행기준 번호가 DOM에 있다", () => {
    render(<ParcelMergeStdPriceHint />);
    expect(screen.getByText(/합병했다가 분할해 양도한 토지/)).toBeTruthy();
    expect(screen.getByText(/99-164-4/)).toBeTruthy();
    expect(screen.getByText(/99-164-5/)).toBeTruthy();
  });

  it("토글로 펼침 상태만 바뀐다", () => {
    render(<ParcelMergeStdPriceHint />);
    const toggle = screen.getByRole("button", { name: /합병했다가 분할해 양도한 토지/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/먼저 취득한 자산부터 양도한 것으로/)).toBeTruthy();
  });

  it("리터럴 ÷ 를 화면에 쓰지 않는다", () => {
    const { container } = render(<ParcelMergeStdPriceHint />);
    expect(container.textContent).not.toContain("÷");
  });

  it("나눈 값에 소수점이 있으면 필지 1개 입력으로 안내한다", () => {
    render(<ParcelMergeStdPriceHint />);
    expect(screen.getByText(/나눈 값에 소수점이 있으면/)).toBeTruthy();
  });
});

/**
 * 위 안내(소수 단가 → 다필지 카드 1개)가 실제로 성립하는지의 anchor — 입력칸·API 변환·엔진 3지점.
 * 단건 단가 칸(`CurrencyInput`)은 「4550.25」를 455025로 바꾸므로(소수점 제거) 이 경로만 소수를 지킨다.
 */
describe("다필지 카드 — 소수 ㎡당 기준시가 입력이 끝까지 유지된다", () => {
  const parcel: ParcelFormItem = {
    id: "p-1",
    acquisitionDate: "1992-10-25",
    acquisitionMethod: "estimated",
    acquisitionPrice: "",
    acquisitionArea: "5000",
    transferArea: "5000",
    standardPricePerSqmAtAcq: "",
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
    areaScenario: "same",
  };

  it("입력칸: 4550.25를 그대로 보관한다", () => {
    const seen: ParcelFormItem[][] = [];
    function Harness() {
      const [parcels, setParcels] = useState<ParcelFormItem[]>([parcel]);
      return (
        <ParcelListInput
          parcels={parcels}
          totalTransferPrice={100_000_000}
          onChange={(next) => {
            seen.push(next);
            setParcels(next);
          }}
        />
      );
    }
    const { container } = render(<Harness />);
    const input = container.querySelector(
      '[data-field="parcels.0.standardPricePerSqmAtAcq"]',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "4550.25" } });
    expect(seen[seen.length - 1][0].standardPricePerSqmAtAcq).toBe("4550.25");
  });

  it("API 변환: 숫자 4550.25로 나간다", () => {
    const payload = buildParcelsPayload(
      [{ ...parcel, standardPricePerSqmAtAcq: "4550.25" }],
      false,
      1,
    );
    expect(payload[0].standardPricePerSqmAtAcq).toBe(4550.25);
  });

  it("엔진: 4550.25 × 5,000㎡ = 22,751,250원 기준시가 → 취득가액 45,502,500원(개산공제 682,537원)", () => {
    const r = calculateMultiParcelTransfer({
      totalTransferPrice: 100_000_000,
      transferDate: new Date("2009-12-25"),
      propertyType: "land",
      parcels: [
        {
          id: "M",
          acquisitionMethod: "estimated",
          acquisitionDate: new Date("1992-10-25"),
          acquisitionArea: 5000,
          transferArea: 5000,
          standardPricePerSqmAtAcq: 4550.25,
          standardPricePerSqmAtTransfer: 10000,
        },
      ],
    } as Parameters<typeof calculateMultiParcelTransfer>[0]);
    expect(r.parcelResults[0].acquisitionPrice).toBe(45_502_500);
    expect(r.parcelResults[0].estimatedDeduction).toBe(682_537);
  });
});

/**
 * 배우자공제 상세 — 실제 상속액을 비웠을 때 기본값 산출 내역을 보인다 (상증법 §19① · 집행기준 19-17-1)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { SpouseDeductionDetailCard } from "@/components/calc/results/deduction-breakdown/SpouseDeductionDetailCard";
import type { SpouseDeductionDetail } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";

afterEach(cleanup);

const base: SpouseDeductionDetail = {
  capAmount: 3_000_000_000,
  legalShareCapped: 1_800_000_000,
  actualAmountCapped: 900_000_000,
  baseBeforeFloor: 900_000_000,
  floorApplied: false,
  deduction: 900_000_000,
};
const show = (detail: SpouseDeductionDetail) =>
  render(<SpouseDeductionDetailCard detail={detail} triggerLabel="배우자공제" triggerValue="900,000,000" />);

describe("SpouseDeductionDetailCard — 실제상속액 기본값", () => {
  it("기본값을 쓰면 상속재산·채무·비율·결과와 「가장 작은 금액」 산식을 보인다(0원 줄은 생략)", () => {
    show({
      ...base,
      defaultActualAmountTable: {
        estateValue: 2_000_000_000, legateeNonHeirDeducted: 0, debtDeducted: 500_000_000, exemptDeducted: 0,
        base: 1_500_000_000, spouseRatio: 0.6, actualAmount: 900_000_000,
      },
    });
    const box = within(screen.getByTestId("spouse-default-actual-amount"));
    expect(box.getByText("상속재산가액 (추정상속재산·사전증여 제외)")).toBeTruthy();
    expect(box.getByText("2,000,000,000")).toBeTruthy();
    expect(box.getByText("− 500,000,000")).toBeTruthy();
    expect(box.queryByText("(−) 상속인 외 유증")).toBeNull();
    expect(box.getByText("배우자 실제상속액 (× 법정상속분 60.0000%)")).toBeTruthy();
    expect(screen.getByText(/법정상속분 1,800,000,000 · 실제상속액 900,000,000 · 30억원 중 가장 작은 금액/)).toBeTruthy();
  });

  it("직접 입력한 경우에는 기본값 내역이 없다", () => {
    show(base);
    expect(screen.queryByTestId("spouse-default-actual-amount")).toBeNull();
  });

  it("협의분할이 있으면 나누지 않은 몫을 순액 × 법정상속분 한 줄로 보인다 — 채무가 더 많으면 뺀다", () => {
    show({
      ...base,
      actualAmountTable: {
        spouseEstateValue: 2_000_000_000, spouseDebtDeducted: 0, spouseExemptDeducted: 0,
        undivided: { estateValue: 0, legateeDeducted: 0, debt: 1_400_000_000, exempt: 0, spouseRatio: 3 / 7, spouseShare: -600_000_000 },
        actualAmount: 1_400_000_000,
      },
    });
    expect(screen.getByText("(−) 나누지 않은 몫 × 법정상속분 42.8571%")).toBeTruthy();
    expect(screen.getByText("− 600,000,000")).toBeTruthy();
    expect(screen.getByText(/나누지 않은 몫 = 재산 0 − 채무·공과금 1,400,000,000/)).toBeTruthy();
  });

  it("맡은 채무가 받은 재산보다 많으면 0원으로 본 이유를 적는다", () => {
    show({
      ...base,
      actualAmountTable: { spouseEstateValue: 500_000_000, spouseDebtDeducted: 1_000_000_000, spouseExemptDeducted: 0, actualAmount: 0 },
    });
    expect(screen.getByText("배우자 실제상속액 (빼는 금액이 더 많아 0원)")).toBeTruthy();
  });

  it("직접 입력한 금액이 자동 산출값과 다르면 입력한 금액 한 줄을 보인다", () => {
    show({ ...base, typedActualAmount: 900_000_000 });
    expect(screen.getByText("배우자 실제상속액 (직접 입력)")).toBeTruthy();
    expect(screen.getByText(/실제상속액 900,000,000 · 30억원 중 가장 작은 금액/)).toBeTruthy();
  });
});

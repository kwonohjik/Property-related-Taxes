/**
 * 영농상속 사후관리 시뮬레이터 링크 — 당초 신고 내용(과세가액·공제 합계·한도액·감정평가수수료)을 싣는다.
 * §25② 과세최저한: 과세표준 한 값을 넘기지 않으므로 최저한 적용 전 과세표준은 계산기가 이 네 값에서 구한다
 * (__tests__/tax-engine/inheritance/inheritance-25-2-postmgmt-recapture.anchor.test.ts TBM-PM-5).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

let mockParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mockParams,
}));

import FarmingPostMgmtPage from "@/app/calc/inheritance-postmgmt/page";
import FamilyBusinessPostMgmtPage from "@/app/calc/family-business-postmgmt/page";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { InheritancePostMgmtNotices } from "@/components/calc/results/inheritance/InheritancePostMgmtNotices";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 과세가액 10억499,999 · 공제 10억 · 한도 = 과세가액 → 최저한 적용 전 과세표준 499,999 (taxBase 0) */
const stub = {
  taxBase: 0,
  belowTaxBaseMinimum: { rawTaxBase: 499_999, minimum: 500_000 },
  appraisalFeeDeduction: 0,
  deductionDetail: {
    spouseDeduction: 0,
    farmingDeduction: 100_000_000,
    deductionLimitDetail: {
      taxableEstateValue: 1_000_499_999,
      rawTotalDeduction: 1_000_000_000,
      ceiling: 1_000_499_999,
    },
  },
} as unknown as InheritanceTaxResult;

const linkHref = () => screen.getByText(/사후관리 추징 시뮬레이터 진입/).getAttribute("href") ?? "";

describe("영농 사후관리 링크 — 당초 신고 내용", () => {
  afterEach(() => {
    cleanup();
    mockParams = new URLSearchParams();
  });

  it("TBM-LINK-1 과세가액·공제 합계·한도액·감정평가수수료를 싣고 baseTaxable은 싣지 않는다", () => {
    render(<InheritancePostMgmtNotices result={stub} />);
    expect(linkHref()).toContain(
      "originalDeduction=100000000&estateValue=1000499999&rawDeduction=1000000000&deductionLimit=1000499999&appraisalFee=0",
    );
    expect(linkHref()).not.toContain("baseTaxable");
  });

  it("TBM-LINK-2 그 링크로 연 계산기의 당초 과세표준 = 최저한 적용 전 과세표준 499,999", () => {
    render(<InheritancePostMgmtNotices result={stub} />);
    mockParams = new URLSearchParams(linkHref().split("?")[1]);
    cleanup();
    render(<FarmingPostMgmtPage />);
    expect(screen.getByTestId("postmgmt-original-tax-base").textContent).toBe("499,999");
  });
});

/** 결과 화면 → 가업 사후관리 링크 (실제 본 계산 결과) */
describe("가업 사후관리 링크 — 당초 신고 내용", () => {
  afterEach(() => {
    cleanup();
    mockParams = new URLSearchParams();
  });

  const C1: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };

  function mainResult(business: number, over: Partial<InheritanceTaxInput> = {}) {
    return calcInheritanceTax({
      decedentType: "resident",
      deathDate: "2024-03-10",
      // 500만원 = 장례비 최소 공제액 상쇄
      estateItems: [
        { id: "biz", category: "cash", name: "가업 자산", marketValue: business },
        { id: "etc", category: "cash", name: "그 밖", marketValue: 5_000_000 },
      ],
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      preGiftsWithin10Years: [],
      heirs: [C1],
      deductionInput: { heirs: [C1], deathDate: "2024-03-10", familyBusinessDirectAmount: business },
      creditInput: { isFiledOnTime: true },
      ...over,
    });
  }

  function openFromResult(result: InheritanceTaxResult) {
    render(<InheritancePostMgmtNotices result={result} />);
    const href = screen.getByText(/가업 사후관리 추징 시뮬레이터 진입/).getAttribute("href") ?? "";
    cleanup();
    mockParams = new URLSearchParams(href.split("?")[1]);
    render(<FamilyBusinessPostMgmtPage />);
    return href;
  }

  it("TBM-LINK-3 §24 한도에 걸린 사건 — 링크 네 값 = 본 계산 한도 내역, 계산기 당초 과세표준 = 본 계산 과세표준", () => {
    // 가업 50억 + 자녀 사전증여 3억: V 53억 · R 55억 · C 50.5억 (한도 적용) · 과세표준 2.5억
    const result = mainResult(5_000_000_000, {
      preGiftsWithin10Years: [
        { giftDate: "2020-01-01", isHeir: true, giftAmount: 300_000_000, giftTaxPaid: 0, doneeRelation: "lineal_descendant" },
      ],
    });
    const limit = result.deductionDetail.deductionLimitDetail!;
    expect([limit.taxableEstateValue, limit.rawTotalDeduction, limit.ceiling, limit.wasCapped]).toEqual([
      5_300_000_000, 5_500_000_000, 5_050_000_000, true,
    ]);
    expect(result.taxBase).toBe(250_000_000);
    const href = openFromResult(result);
    expect(href).toContain("estateValue=5300000000&rawDeduction=5500000000&deductionLimit=5050000000&appraisalFee=0");
    expect(screen.getByTestId("postmgmt-original-tax-base").textContent).toBe("250,000,000");
  });

  it("TBM-LINK-4 과세가액 0원 결과 — 0은 값으로 받고 차감액 0이 링크로 채워져 계산할 수 있다", () => {
    const result = mainResult(1_000_000_000, { debts: 1_200_000_000 });
    const href = openFromResult(result);
    expect(href).toContain("estateValue=0&rawDeduction=1500000000&deductionLimit=0&limitSubtraction=0");
    expect(screen.queryByTestId("postmgmt-original-error")).toBeNull();
    const violation = screen.getByTestId("violation-0");
    for (const [label, value] of [["연도", "2026"], ["월", "06"], ["일", "01"]]) {
      fireEvent.change(within(violation).getByLabelText(label), { target: { value } });
    }
    const button = screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(screen.getByTestId("fb-postmgmt-net").textContent).toBe("0");
  });

  it("TBM-LINK-5 유증이 과세가액보다 큰 사건 — 잘리기 전 차감액 10억을 싣고 당초 과세표준 = 본 계산 과세표준", () => {
    const result = mainResult(1_000_000_000, {
      estateItems: [
        { id: "biz", category: "cash", name: "가업 자산", marketValue: 1_000_000_000 },
        { id: "etc", category: "cash", name: "그 밖", marketValue: 1_005_000_000 },
      ],
      debts: 1_500_000_000,
      deductionInput: {
        heirs: [C1],
        deathDate: "2024-03-10",
        familyBusinessDirectAmount: 1_000_000_000,
        legateeAmountNonHeir: 1_000_000_000,
      },
    });
    expect(result.taxBase).toBe(500_000_000);
    const href = openFromResult(result);
    expect(href).toContain("estateValue=500000000&rawDeduction=1500000000&deductionLimit=0&limitSubtraction=1000000000");
    expect(screen.getByTestId("postmgmt-original-tax-base").textContent).toBe("500,000,000");
  });
});

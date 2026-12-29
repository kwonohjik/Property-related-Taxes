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
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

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

  it("TBM-LINK-4 과세가액 0원 결과 — 0은 값으로 받아 계산할 수 있다", () => {
    const result = mainResult(1_000_000_000, { debts: 1_200_000_000 });
    const href = openFromResult(result);
    expect(href).toContain("estateValue=0&rawDeduction=1500000000&deductionLimit=0&appraisalFee=0");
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

  it("TBM-LINK-5 유증이 과세가액보다 큰 사건(한도 0) — 링크는 네 값만 싣고 당초 과세표준 = 본 계산 과세표준", () => {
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
    expect(href).toContain("estateValue=500000000&rawDeduction=1500000000&deductionLimit=0&appraisalFee=0");
    expect(screen.getByTestId("postmgmt-original-tax-base").textContent).toBe("500,000,000");
  });
});

/** 가업이 둘 이상 — 링크에 기업별 공제분을 숫자로만 싣고, 계산기는 위반한 기업의 공제분만 산입한다 */
describe("가업 사후관리 링크 — 가업 둘", () => {
  afterEach(() => {
    cleanup();
    mockParams = new URLSearchParams();
  });

  const E = 100_000_000;
  const A: Heir = { id: "A", relation: "child", name: "A", birthDate: "1980-01-01", isHeir: true };
  const asset = (id: string, value: number) =>
    ({ id, category: "real_estate_building" as const, name: id, marketValue: value, areaSqm: 1000, familyBusinessCategory: "business_real_estate" as const });

  function twoBusinessResult(): InheritanceTaxResult {
    return calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-06-01", heirs: [A], funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      debtItems: [], preGiftsWithin10Years: [],
      estateItems: [asset("공장", 100 * E), asset("창고", 50 * E), { id: "현금", category: "cash", name: "현금", marketValue: 50 * E }],
      deductionInput: {
        heirs: [A],
        familyBusiness: {
          businessType: "individual", operatingYears: 30, enterpriseSize: "sme", totalAssets: 1000 * E, averageRevenue3Y: 2000 * E,
          isEligibleIndustry: true, decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
          heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true,
          postManagementAcknowledged: true, heirId: "A",
          additionalFamilyBusinesses: [
            { ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, estateItemIds: ["창고"], label: "비밀상호", enterpriseSize: "sme", totalAssets: 1000 * E },
          ],
        },
      },
      creditInput: { isFiledOnTime: true, priorGifts: [] },
    });
  }

  const hrefOf = (result: InheritanceTaxResult) => {
    render(<InheritancePostMgmtNotices result={result} />);
    const href = screen.getByText(/가업 사후관리 추징 시뮬레이터 진입/).getAttribute("href") ?? "";
    cleanup();
    return href;
  };
  const open = (query: string) => {
    mockParams = new URLSearchParams(query);
    render(<FamilyBusinessPostMgmtPage />);
  };
  const fillDate = () => {
    const violation = screen.getByTestId("violation-0");
    for (const [label, value] of [["연도", "2028"], ["월", "06"], ["일", "30"]]) {
      fireEvent.change(within(violation).getByLabelText(label), { target: { value } });
    }
  };
  const calcButton = () => screen.getByRole("button", { name: "추징세액 계산" }) as HTMLButtonElement;

  it("TBM-LINK-6 기업을 골라야 계산하고, 고른 기업의 공제분만 산입한다", () => {
    const href = hrefOf(twoBusinessResult());
    expect(decodeURIComponent(href)).toContain("&biz=0:30:10000000000:0,1:12:5000000000:0");
    expect(decodeURIComponent(href)).not.toContain("비밀상호");

    open(href.split("?")[1]);
    expect(screen.getByTestId("fb-postmgmt-units").textContent).toContain("추가 가업 1 · 12년 · 공제 5,000,000,000원");
    expect(screen.queryByLabelText("가업상속공제 적용액 (추징 원금)")).toBeNull();
    fillDate();
    expect(calcButton().disabled).toBe(true);
    expect(screen.getByTestId("fb-postmgmt-input-error").textContent).toBe("위반한 기업을 고르세요.");

    const violation = screen.getByTestId("violation-0");
    fireEvent.click(violation.querySelector('input[name="violation-business-0"][value="1"]')!);
    fireEvent.change(screen.getByLabelText("추가 가업 1 — 상속개시일 현재 가업용자산 가액"), { target: { value: "4000000000" } });
    fireEvent.change(screen.getByLabelText("이번에 처분한 자산의 가액"), { target: { value: "2000000000" } });
    fireEvent.click(calcButton());
    // 50억 × 20/40 = 25억 산입 × 50% = 12.5억
    expect(screen.getByTestId("fb-postmgmt-net").textContent).toBe("1,250,000,000");
    expect(screen.getByTestId("fb-postmgmt-confirm-needed").textContent).toContain("위반한 기업에서 공제받은 금액만");
    expect(screen.getByTestId("fb-postmgmt-disposal-summary").textContent).toContain("추가 가업 1 처분 누계 50.00%");
  });

  const QUERY = (ofzMain: 0 | 1) =>
    "originalDeduction=15000000000&deathDate=2026-06-01&filingDeadline=2026-12-31" +
    "&estateValue=19995000000&rawDeduction=15500000000&deductionLimit=19995000000&appraisalFee=0" +
    `&biz=0:30:10000000000:${ofzMain},1:12:5000000000:0`;
  const pickBusiness = (key: number) =>
    fireEvent.click(screen.getByTestId("violation-0").querySelector(`input[name="violation-business-0"][value="${key}"]`)!);
  const net = () => screen.getByTestId("fb-postmgmt-net").textContent;

  it("TBM-LINK-9 기회발전특구 칸은 기업마다 — 링크의 특구 가업만 대표이사 미종사가 면제된다", () => {
    open(QUERY(1));
    fillDate();
    fireEvent.click(screen.getByTestId("violation-0").querySelector('input[value="business_cessation"]')!);
    pickBusiness(0);
    fireEvent.click(calcButton());
    expect(net()).toBe("0");
    pickBusiness(1);
    fireEvent.click(calcButton());
    expect(net()).toBe("2,500,000,000");
  });

  it("TBM-LINK-10 종전 부과분도 기업마다 받는다", () => {
    open(QUERY(0));
    fillDate();
    pickBusiness(1);
    fireEvent.click(within(screen.getByTestId("fb-postmgmt-prior-assessed")).getByRole("switch"));
    expect(screen.queryByLabelText("종전에 부과받은 처분 자산의 가액 합계")).toBeNull();
    fireEvent.change(screen.getByLabelText("이번에 처분한 자산의 가액"), { target: { value: "400000000" } });
    fireEvent.change(screen.getByLabelText("추가 가업 1 — 종전에 부과받은 처분 자산의 가액"), { target: { value: "2000000000" } });
    fireEvent.change(screen.getByLabelText("추가 가업 1 — 상속개시일 현재 가업용자산 가액"), { target: { value: "4000000000" } });
    fireEvent.click(calcButton());
    // 50억 × 4/40 = 5억 산입 × 50%
    expect(net()).toBe("250,000,000");
  });

  it.each([
    ["합계 불일치", "0:30:10000000000:0,1:12:4000000000:0"],
    ["형식 오류", "0:30:10000000000,1:12:5000000000:0"],
    ["기업 중복", "0:30:10000000000:0,0:12:5000000000:0"],
  ])("TBM-LINK-7 biz %s — 합계 공제액 하나로 계산한다", (_label, biz) => {
    open(`originalDeduction=15000000000&deathDate=2026-06-01&filingDeadline=2026-12-31&biz=${biz}`);
    expect(screen.queryByTestId("fb-postmgmt-units")).toBeNull();
    expect(screen.getByLabelText("가업상속공제 적용액 (추징 원금)")).toBeTruthy();
  });

  it("TBM-LINK-8 기업별 정보가 없는 저장 결과 — 종전 링크 + 다시 계산 안내", () => {
    const saved = structuredClone(twoBusinessResult());
    delete saved.familyBusinessPostMgmtMeta!.businesses;
    for (const li of saved.deductionDetail.familyBusinessDetail!.multipleBusinessDetail!.lineItems) {
      delete li.businessKey;
      delete li.ofzExempt;
    }
    render(<InheritancePostMgmtNotices result={saved} />);
    expect(screen.getByTestId("fb-postmgmt-recalc-for-business").textContent).toContain("다시 계산하면");
    expect(screen.getByText(/가업 사후관리 추징 시뮬레이터 진입/).getAttribute("href")).not.toContain("biz=");
    cleanup();
    render(<InheritancePostMgmtNotices result={twoBusinessResult()} />);
    expect(screen.queryByTestId("fb-postmgmt-recalc-for-business")).toBeNull();
  });
});

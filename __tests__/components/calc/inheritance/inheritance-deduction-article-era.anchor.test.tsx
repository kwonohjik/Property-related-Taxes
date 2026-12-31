/**
 * 2023.1.1. 전 상속의 가업·영농상속공제 조문 번호 — 입력 화면·결과 카드·안내·계산 근거.
 *
 * 법률 제19195호 부칙 §2·§7①·§8① — 종전 §18이 적용된다(②1호 가업 · ②2호 영농 · ③ 200% · ⑨ 조세포탈 ·
 * ⑤/⑥ 영농 사후관리). 가업 사후관리(§18의2⑤)만 같은 부칙 §7②로 현행 번호다.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FamilyBusinessCategorySection } from "@/components/calc/inheritance/FamilyBusinessCategorySection";
import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import { FarmingCategorySection } from "@/components/calc/inheritance/FarmingCategorySection";
import { FarmingEligibilitySection } from "@/components/calc/inheritance/FarmingEligibilitySection";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import { Step4DeductionChecklist } from "@/components/calc/inheritance/Step4DeductionChecklist";
import { DeductionBreakdownSection } from "@/components/calc/results/deduction-breakdown/DeductionBreakdownSection";
import { InheritancePostMgmtNotices } from "@/components/calc/results/inheritance/InheritancePostMgmtNotices";
import FarmingPostMgmtPage from "@/app/calc/inheritance-postmgmt/page";
import { farmingRecaptureZeroAmountNotice } from "@/lib/calc/postmgmt-original-return";
import { familyBusinessReasonLabel } from "@/lib/calc/family-business-reason-label";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  EstateItem,
  FamilyBusinessIneligibleReason,
  FamilyBusinessInheritanceInput,
  Heir,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import { extractInlineLawRefs } from "@/lib/utils/law-url";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("originalDeduction=1000000000&deathDate=2022-06-01&filingDeadline=2022-12-31"),
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/calc/inheritance-postmgmt",
}));

vi.mock("@/components/ui/law-article-modal", () => ({
  LawArticleModal: ({ legalBasis, label }: { legalBasis: string; label?: string }) => (
    <span data-law={legalBasis}>{label ?? legalBasis}</span>
  ),
}));

afterEach(cleanup);

const OLD_DEATH = "2022-06-01";
const E = 100_000_000;

/** 2023.1.1. 전 상속에 나와서는 안 되는 현행 번호 — §18의2⑤·⑧(부칙 §7②)·§18의3⑥(영농 조세포탈)만 남는다 */
function currentRefs(text: string): string[] {
  return (text.match(/§18의[234](?![0-9])[①-⑮]?/g) ?? []).filter((m) => m !== "§18의2⑤" && m !== "§18의2⑧" && m !== "§18의3⑥");
}
/** 「구」 없이 적힌 종전 번호 — 팝업이 현행 §18(기초공제)을 열게 된다 */
function unmarkedOldRefs(text: string): string[] {
  return text.match(/(?<!구 )(?<!구 상증법 )(?<!구 상속세및증여세법 )§18[②③⑤⑥⑧⑨⑩]/g) ?? [];
}
/** 화면 글자 + 조문 팝업 근거 + title 속성 */
function screenText(): string {
  const attrs = Array.from(document.body.querySelectorAll("[data-law],[title],[aria-label]"), (n) =>
    ["data-law", "title", "aria-label"].map((a) => n.getAttribute(a) ?? "").join(" "),
  );
  return `${document.body.textContent ?? ""} ${attrs.join(" ")}`;
}
function expectOldNumbering(text: string) {
  expect(currentRefs(text)).toEqual([]);
  expect(unmarkedOldRefs(text)).toEqual([]);
}

const heirs: Heir[] = [
  { id: "a", relation: "child", name: "갑" },
  { id: "b", relation: "child", name: "을" },
];
const fb: FamilyBusinessInheritanceInput = {
  businessType: "corporate",
  operatingYears: 30,
  enterpriseSize: "medium",
  isEligibleIndustry: true,
  decedentCEORequirementMet: true,
  heirIsAdult: true,
  heirTwoYearEngagement: true,
  heirOfficerByFilingDeadline: true,
  heirCEOWithinTwoYears: true,
  unrelatedAssetsAcknowledged: false,
  postManagementAcknowledged: false,
  hasTaxFraudConviction: true,
  additionalFamilyBusinesses: [{ label: "추가", operatingYears: 5, businessValue: E, enterpriseSize: "medium" }],
} as FamilyBusinessInheritanceInput;
const farming: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const land: EstateItem = {
  id: "f",
  category: "real_estate_land",
  name: "농지",
  farmingCategory: "farmland",
  marketValue: 10 * E,
} as EstateItem;

function result(deathDate: string, over: Record<string, unknown> = {}) {
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e1", category: "real_estate_land", name: "토지", marketValue: 50 * E }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: {
      heirs,
      decedentType: "resident",
      familyBusinessDirectAmount: 10 * E,
      familyBusinessYears: 30,
      farmingAssetValue: 10 * E,
      farmingWholeReceiptConfirmed: true,
      ...over,
    },
    creditInput: { priorGifts: [], isFiledOnTime: true },
    isGenerationSkip: false,
  } as unknown as InheritanceTaxInput);
}

describe("날짜 → 조문", () => {
  it.each([
    ["2016-06-01", "구 상증법 §18②1호", "구 상증법 §18②2호", "구 상증법 §18⑤", "구 상증법 §18⑧"],
    ["2018-06-01", "구 상증법 §18②1호", "구 상증법 §18②2호", "구 상증법 §18⑥", "구 상증법 §18⑧"],
    ["2020-06-01", "구 상증법 §18②1호", "구 상증법 §18②2호", "구 상증법 §18⑥", "구 상증법 §18⑩"],
    ["2022-12-31", "구 상증법 §18②1호", "구 상증법 §18②2호", "구 상증법 §18⑥", "구 상증법 §18⑩"],
    ["2023-01-01", "상증법 §18의2", "상증법 §18의3", "상증법 §18의3④", "상증법 §18의3⑦"],
    ["", "상증법 §18의2", "상증법 §18의3", "상증법 §18의3④", "상증법 §18의3⑦"],
  ])("%s", (deathDate, familyBusiness, farmingRef, postMgmt, report) => {
    const a = inheritanceDeductionArticles(deathDate);
    expect([a.familyBusiness, a.farming, a.farmingPostMgmt, a.farmingReport]).toEqual([
      familyBusiness,
      farmingRef,
      postMgmt,
      report,
    ]);
  });

  it("조문 배지 추출은 「구」 번호에 현행 조문 배지를 달지 않는다", () => {
    expect(extractInlineLawRefs("요건 (구 §18②1호)", "상증법")).toEqual([]);
    expect(extractInlineLawRefs("구 상증법 §18②1호·상증령 §15①", "상증법").map((r) => r.label)).toEqual(["§15①"]);
    expect(extractInlineLawRefs("요건 (§18의2 + 상증령 §15)", "상증법").map((r) => r.label)).toEqual(["§18의2", "§15"]);
    // 지명·용어의 「…구」는 「구법」 표시가 아니다
    expect(extractInlineLawRefs("특구 §18의2", "상증법").map((r) => r.label)).toEqual(["§18의2"]);
  });
});

describe("입력 화면 — 2022.6.1. 상속", () => {
  it("가업상속 요건", () => {
    render(<FamilyBusinessEligibilitySection familyBusiness={fb} onChange={() => {}} deathDate={OLD_DEATH} />);
    expectOldNumbering(screenText());
    expect(screenText()).toContain("구 §18②1호");
    expect(screenText()).toContain("§18의2⑧1호");
    expect(screenText()).not.toContain("§18⑨");
    expect(screenText()).toContain("구 §18③ 200% 한도 산정");
  });

  it("영농상속 요건", () => {
    render(
      <FarmingEligibilitySection
        farming={farming}
        estateItems={[land]}
        heirs={heirs}
        deathDate={OLD_DEATH}
        onChange={() => {}}
      />,
    );
    expectOldNumbering(screenText());
    expect(screenText()).toContain("영농상속공제 요건 입력 (구 §18②2호 + 시행령 §16)");
  });

  it("자산 카드 — 가업·영농 분류", () => {
    render(
      <>
        <FamilyBusinessCategorySection
          item={{ ...land, farmingCategory: undefined, familyBusinessCategory: "business_real_estate" } as EstateItem}
          onUpdate={() => {}}
          deathDate={OLD_DEATH}
        />
        <FarmingCategorySection
          item={{ ...land, farmingCategory: undefined, familyBusinessCategory: "business_real_estate" } as EstateItem}
          onUpdate={() => {}}
          deathDate={OLD_DEATH}
        />
      </>,
    );
    expectOldNumbering(screenText());
    expect(screenText()).toContain("구 상증법 §18② 단서");
  });

  it("공제 항목 칩", () => {
    render(
      <Step4DeductionChecklist
        form={{ ...INITIAL_FORM, deathDate: OLD_DEATH, heirs } as FormState}
        set={() => {}}
        autoDetected={{ spouse: false, financial: false, cohabit: false, farming: true }}
      />,
    );
    expectOldNumbering(screenText());
    expect(screenText()).toContain("가업상속공제 구 §18②1호");
    expect(screenText()).toContain("영농상속공제 구 §18②2호");
  });
});

describe("결과 — 2022.6.1. 상속", () => {
  it("계산 근거 조문(breakdown·appliedLaws)", () => {
    const r = result(OLD_DEATH);
    const refs = JSON.stringify([r.breakdown, r.deductionDetail]);
    expect(r.deductionDetail.familyBusinessDeduction).toBeGreaterThan(0);
    expectOldNumbering(refs);
    expect(refs).toContain("구 상증법 §18②1호");
    expect(refs).toContain("구 상증법 §18②2호");
    expect(JSON.stringify(result("2024-06-01").breakdown)).toContain("상증법 §18의2");
  });

  it("공제 상세 카드·사후관리 안내", () => {
    const r = result(OLD_DEATH);
    render(
      <>
        <DeductionBreakdownSection result={r} heirs={heirs} deathDate={OLD_DEATH} />
        <InheritancePostMgmtNotices result={r} deathDate={OLD_DEATH} />
      </>,
    );
    expectOldNumbering(screenText());
    expect(screenText()).toContain("가업상속 공제 (구 §18②1호)");
    expect(screenText()).toContain("영농상속 공제 (구 §18②2호)");
    expect(screenText()).toContain("영농상속공제 사후관리 안내 (구 §18⑥");
  });

  it("미충족 사유 문구", () => {
    const codes: FamilyBusinessIneligibleReason[] = [
      "operating_years_below_10",
      "enterprise_size_exceeded",
      "scale_up_from_sme_unconfirmed",
      "medium_other_estate_exceeds_200pct",
      "tax_fraud_conviction",
      "decedent_non_resident",
    ];
    for (const deathDate of ["2016-06-01", "2020-06-01"]) {
      const text = codes.map((c) => familyBusinessReasonLabel(c, { deathDate, isMedium: true })).join("\n");
      expectOldNumbering(text);
    }
  });

  it.each([
    ["2016-06-01", "구 §18⑤"],
    ["2020-06-01", "구 §18⑥"],
  ])("영농 사후관리 계산 — %s", (inheritanceStartDate, article) => {
    const r = calcFarmingPostMgmt(1_000_000_000, {
      violation: "asset_disposed",
      disposedFarmingAssetValue: 1_000_000_000,
      totalFarmingAssetValue: 2_000_000_000,
      violationDate: "2022-03-15",
      inheritanceStartDate,
      filingDeadline: "2021-01-31",
      originalReturn: {
        taxableEstateValue: 800_000_000,
        rawTotalDeduction: 0,
        deductionLimit: 800_000_000,
        appraisalFee: 0,
      },
      interestRate: 0.031,
    });
    const text = JSON.stringify(r.breakdown);
    expectOldNumbering(text);
    expect(text).toContain(`${article}2호`);
  });
});

describe("영농 사후관리 계산기 — 2022.6.1. 상속", () => {
  it("입력 화면", () => {
    render(<FarmingPostMgmtPage />);
    expectOldNumbering(screenText());
    expect(screenText()).toContain("구 §18⑥2호 (5년 내)");
  });

  it("추징 0원 신고 안내", () => {
    expect(farmingRecaptureZeroAmountNotice("2022-06-01")).toContain("영농은 구 §18⑩");
    // 2016~2017 상속 — 구 §18⑧은 2018.1.1. 이후 사유부터
    expect(farmingRecaptureZeroAmountNotice("2016-06-01", "2018-01-01")).toContain("영농은 구 §18⑧");
    expect(farmingRecaptureZeroAmountNotice("2016-06-01", "2017-12-31")).toContain("영농은 당시 조문 없음·확인 필요");
    expect(farmingRecaptureZeroAmountNotice("2024-06-01")).toContain("영농은 §18의3⑦");
  });
});

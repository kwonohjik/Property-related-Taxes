/**
 * CorporateExemptionSection — 영리법인 면제 단일 섹션 통합 회귀.
 *
 * 계획서: docs/00-pm/inheritance-corporate-exemption-section-merge.plan.md
 * 부표 5 서식은 별도 섹션(BesshiBuppyo5Section) — besshi-buppyo-5-view-pdf.anchor.test.tsx.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { CorporateExemptionSection } from "@/components/calc/results/CorporateExemptionSection";
import type {
  PerCorporateExemptionDetail,
  CorporateExemptionResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const baseDetail: PerCorporateExemptionDetail = {
  corporateId: "corp_msa",
  inheritedAmount: 700_000_000,
  exemptionAmount: 150_000_000,
  tenPercentBaseline: 70_000_000,
  shareholderPayments: [
    { shareholderId: "s1", shareRatio: 0.6, paymentAmount: 48_000_000 },
    { shareholderId: "s2", shareRatio: 0.2, paymentAmount: 16_000_000 },
  ],
};

/** 면제 산출 요약 breakdown (calcCorporateExemption 산출물 형태) */
const baseBreakdown = [
  { label: "영리법인 증여세 산출세액", amount: 150_000_000 },
  { label: "면제 한도 — 산출세액 × 영리법인 과세표준 ÷ 상속세 과세표준", amount: 272_874_251 },
  { label: "영리법인 면제세액 — 증여세 산출세액과 한도 중 작은 금액", amount: 150_000_000 },
];

function makeExemption(
  over: Partial<CorporateExemptionResult> = {},
): CorporateExemptionResult {
  return {
    amount: 150_000_000,
    limit: 272_874_251,
    breakdown: baseBreakdown,
    perCorporateBreakdown: [baseDetail],
    ...over,
  };
}

describe("CorporateExemptionSection — 영리법인 면제 단일 섹션", () => {
  it("CES-1: amount = 0 → 섹션 미렌더 (회귀 가드)", () => {
    const { container } = render(
      <CorporateExemptionSection
        corporateExemption={makeExemption({ amount: 0, perCorporateBreakdown: [] })}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("CES-2: amount > 0 + perCorporateBreakdown 빈 배열 → 면제 산출 요약만 (부표5 미렌더)", () => {
    render(
      <CorporateExemptionSection
        corporateExemption={makeExemption({ perCorporateBreakdown: [] })}
      />,
    );
    // 단일 헤더 + 요약 차감 노출
    expect(screen.getByText("영리법인 상속세 면제 (§3의2①)")).toBeTruthy();
    expect(screen.getByText(/상속세 산출세액에서 차감/)).toBeTruthy();
    expect(screen.queryByText(/가\. 상속세 면제대상 영리법인/)).toBeNull();
    expect(screen.queryByText(/나\. 상속세 납부 대상자/)).toBeNull();
    expect(
      screen.queryByText(/부표 5 — 영리법인 상속세 면제 및 납부 명세서/),
    ).toBeNull();
  });

  it("CES-P: 사전증여 영리법인만(§28 공제) → §28 제목 · 부표 5·면제분 납부세액 미렌더", () => {
    render(
      <CorporateExemptionSection
        corporateExemption={makeExemption({
          priorGiftCreditAmount: 150_000_000,
          priorGiftCreditByCorporate: { corp_msa: 150_000_000 },
          perCorporateBreakdown: [],
        })}
      />,
    );
    expect(screen.getByText("영리법인 사전증여 증여세액공제 (§28)")).toBeTruthy();
    expect(screen.queryByText("영리법인 상속세 면제 (§3의2①)")).toBeNull();
    expect(screen.queryByText(/가\. 상속세 면제대상 영리법인/)).toBeNull();
    expect(screen.queryByTestId("corp-exemption-shareholder-payment-total")).toBeNull();
  });

  it("CES-3: 부표 5 표는 여기 없다 — 산출 요약과 면제분 납부세액 합계만", () => {
    render(<CorporateExemptionSection corporateExemption={makeExemption()} />);
    expect(screen.getByText("영리법인 상속세 면제 (§3의2①)")).toBeTruthy();
    expect(screen.getByText(/상속세 산출세액에서 차감/)).toBeTruthy();
    expect(screen.getByTestId("corp-exemption-shareholder-payment-total").textContent).toContain("64,000,000");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/가\. 상속세 면제대상 영리법인/)).toBeNull();
    expect(screen.queryByText(/나\. 상속세 납부 대상자/)).toBeNull();
  });

  it("CES-5: 2015-12-31 상속개시 — 근거 표기 「구 §3① 단서」·구 상증령 §2의2", () => {
    render(
      <CorporateExemptionSection
        corporateExemption={makeExemption()}
        deathDate="2015-12-31"
      />,
    );
    expect(screen.getByText("영리법인 상속세 면제 (구 §3① 단서)")).toBeTruthy();
    expect(screen.getByText("구 §3① 단서")).toBeTruthy(); // 배지
    expect(
      screen.getByText(
        "구 상증령 §2의2① · 구 상증령 §2의2② · 상속세 및 증여세법 시행규칙 별지 제9호서식 부표 5",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/§3의2[①②]/)).toBeNull();
  });
});

/**
 * 영농상속공제 남은 항목 — 화면 anchor (docs/00-pm/inheritance-farming-remaining-bundle-fix.plan.md)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { FarmingCategorySection } from "@/components/calc/inheritance/FarmingCategorySection";
import { FarmingEligibilitySection } from "@/components/calc/inheritance/FarmingEligibilitySection";
import { HeirAssessmentCard } from "@/components/calc/inheritance/HeirAssessmentCard";
import { INCOME_EXEMPT_REASON } from "@/components/calc/inheritance/farming-copy";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const farming: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const item = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "f", category: "real_estate_land", name: "농지", farmingCategory: "farmland", marketValue: 1, ...over }) as EstateItem;
const eligibility = (over: Partial<FarmingInheritanceInput>, deathDate = "2025-06-01") => (
  <FarmingEligibilitySection
    farming={{ ...farming, ...over }}
    estateItems={[item()]}
    heirs={[]}
    deathDate={deathDate}
    onChange={vi.fn()}
  />
);

describe("N-28 상속인의 종사 요건이 없으면 일괄 소득 칸은 피상속인 것", () => {
  it("후계자 — 제목에 「피상속인」, 상속인만 해당하면 끄라고 안내", () => {
    render(eligibility({ isDesignatedSuccessor: true }));
    expect(screen.getByText(/^피상속인 — 사업소득금액\+총급여/)).toBeTruthy();
    expect(screen.getAllByText(/상속인만 해당하면 끄세요/).length).toBeGreaterThan(0);
  });

  it("면제가 없으면 「피상속인 또는 상속인」", () => {
    render(eligibility({}));
    expect(screen.queryByText(/^피상속인 — 사업소득금액/)).toBeNull();
    expect(screen.getByText(/^피상속인 또는 상속인\. 종사 요건 기간 안/)).toBeTruthy();
  });

  it("상속인별 카드 — 후계자의 소득 칸 두 개를 잠근다", () => {
    render(
      <HeirAssessmentCard
        farming={farming}
        heir={{ id: "h", relation: "child", name: "갑" }}
        assessment={{ heirId: "h", heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, isDesignatedSuccessor: true }}
        onUpdate={() => {}}
        deathDate="2026-06-01"
      />,
    );
    expect(screen.getAllByText(INCOME_EXEMPT_REASON)).toHaveLength(2);
  });
});

describe("N-87~N-90 · N-138 문구", () => {
  it("법인 영농에는 §16⑭ 칸이 없다", () => {
    render(eligibility({ type: "corporate" }));
    expect(screen.queryByText(/§16⑭1호/)).toBeNull();
    expect(screen.queryByText(/§16⑭2호/)).toBeNull();
  });

  it("65세 이전 · 질병 제한 없음 · 총수입금액은 농업 수입을 뺀다 · 당시 한도", () => {
    const { container } = render(eligibility({}, "2026-06-01")); // 총수입금액 칸은 2026.2.27.부터
    const text = container.textContent ?? "";
    expect(text).toContain("65세 이전(65세 포함)");
    expect(text).toContain("질병 요양 기간은 모두");
    expect(text).toContain("농업·임업·어업·부동산임대업·농어가부업을 뺀");
    expect(text).not.toContain("65세 미만");
    cleanup();
    render(
      <FarmingEligibilitySection
        farming={farming} estateItems={[item()]} heirs={[]} deathDate="2015-06-01" onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/영농상속공제 적용 가능 \(5억 한도\)/)).toBeTruthy();
  });
});

describe("N-85 · N-91 자산 카드의 2년 요건", () => {
  it("취득일이 2년 이내면 사용 개시일이 오래돼도 미충족", () => {
    render(
      <FarmingCategorySection
        item={item({ farmingAcquisitionDate: "2024-04-01", farmingUseStartDate: "2015-03-01" })}
        onUpdate={() => {}}
        deathDate="2025-06-01"
      />,
    );
    expect(screen.getByText(/2년 미충족/)).toBeTruthy();
    expect(screen.getByText(/2023-06-01\) 이후 취득/)).toBeTruthy();
  });

  it("법인 영농 주식에는 취득일·사용 개시일 칸이 없다", () => {
    render(
      <FarmingCategorySection
        item={item({ category: "unlisted_stock", farmingCategory: "corporate_stock" })}
        onUpdate={() => {}}
        deathDate="2025-06-01"
      />,
    );
    expect(screen.queryByText("취득일 (§16⑤1호)")).toBeNull();
    expect(screen.getByText(/요건이 없습니다 \(§16⑤2호\)/)).toBeTruthy();
  });
});

describe("조문 배지와 마을어업 카드", () => {
  it("후계자 토글은 상증칙 §7①로 잇는다", () => {
    render(eligibility({}));
    expect(screen.getByText(/^상증칙 §7①/)).toBeTruthy();
    expect(screen.queryByText(/^§7①/)).toBeNull();
  });

  it("마을어업 제외 어업권 — 2년 판정은 날짜대로, 「포함됩니다」는 적지 않는다", () => {
    const { container } = render(
      <FarmingCategorySection
        item={item({ farmingCategory: "fishing_right", fishingLicenseExcluded: true, farmingUseStartDate: "2024-06-01" })}
        onUpdate={() => {}}
        deathDate="2025-06-01"
      />,
    );
    expect(screen.getByText(/2년 미충족/)).toBeTruthy();
    expect(container.textContent).not.toContain("포함됩니다");
  });
});

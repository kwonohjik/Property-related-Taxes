/**
 * 영농상속공제 화면의 조문 배지 — 시행령 조문이 법 조문으로 연결되지 않는다
 *
 * 상증법 §16은 «공익법인 출연재산»이고, 영농 요건은 상증령 §16이다. 토글 제목의 「§16…」을
 * 법령명 없이 쓰면 `lawLinks` 기본값(법령)으로 연결되므로 영농 카드는 시행령을 기본값으로 준다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { FarmingCategorySection } from "@/components/calc/inheritance/FarmingCategorySection";
import { FarmingEligibilitySection } from "@/components/calc/inheritance/FarmingEligibilitySection";
import { HeirAssessmentCard } from "@/components/calc/inheritance/HeirAssessmentCard";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

vi.mock("@/components/ui/law-article-modal", () => ({
  LawArticleModal: ({ legalBasis, label }: { legalBasis: string; label?: string }) => (
    <span data-law={legalBasis}>{label ?? legalBasis}</span>
  ),
}));

afterEach(() => cleanup());

const DECREE_16 = /^상속세및증여세법 시행령 §16/;

const farming: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const forest = {
  id: "f",
  category: "real_estate_land",
  name: "산림지",
  farmingCategory: "forest_land",
  marketValue: 1,
} as EstateItem;
const heirs: Heir[] = [
  { id: "a", relation: "child", name: "갑" },
  { id: "b", relation: "child", name: "을" },
];

const section = (over: Partial<FarmingInheritanceInput>) => (
  <FarmingEligibilitySection
    farming={{ ...farming, ...over }}
    estateItems={[forest]}
    heirs={heirs}
    deathDate="2026-06-01"
    onChange={vi.fn()}
  />
);
const heirCard = (type: FarmingInheritanceInput["type"]) => (
  <HeirAssessmentCard
    farming={{ ...farming, type }}
    heir={heirs[0]}
    assessment={{ heirId: "a", heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true }}
    onUpdate={vi.fn()}
    deathDate="2026-06-01"
  />
);

/** 제목이 있는 토글 카드의 배지가 가리키는 조문들 */
function cardLaws(title: string): string[] {
  const card = screen.getByText(title).closest('[data-slot="toggle-card"]');
  expect(card).not.toBeNull();
  return Array.from(card!.querySelectorAll("[data-law]"), (n) => n.getAttribute("data-law")!);
}

function expectDecree16(titles: string[]) {
  for (const title of titles) {
    const laws = cardLaws(title);
    expect(laws.length, title).toBeGreaterThan(0);
    for (const law of laws.filter((l) => l.includes("§16"))) expect(law, title).toMatch(DECREE_16);
    expect(laws.some((l) => DECREE_16.test(l)), title).toBe(true);
  }
}

describe("영농 화면의 §16 배지는 상증령으로 연결된다", () => {
  it("개인 영농 일괄 입력", () => {
    render(section({}));
    expectDecree16([
      "상속개시일 8년 전부터 계속 직접 영농 종사 (§16②1호가)",
      "거주지 충족 (§16②1호나)",
      "상속인 거주지 충족 (§16③1호나)",
      "사업소득금액+총급여 3,700만원 이상 과세기간 (§16⑭1호)",
      "총수입금액 기준 이상 과세기간 (§16⑭2호)",
      "피상속인 — 산림지 통상 직접 경영 가능 지역 (§16②1호나 단서)",
      "상속인 — 산림지 통상 직접 경영 가능 지역 (§16②1호나 단서)",
      "상속인별 자격 분리 평가 (부록 A)",
    ]);
  });

  it("법인 영농 일괄 입력", () => {
    render(section({ type: "corporate" }));
    expectDecree16([
      "상속개시일 8년 전부터 법인 경영 + 최대주주 50%+ 유지 (§16②2호)",
      "신고기한 내 임원 + 2년 내 대표이사 취임 예정 (§16③2호나)",
      "§16② 단서 — 영농상속 후 최대주주 사망 상속",
      "상속인별 자격 분리 평가 (부록 A)",
    ]);
  });

  it("상속인별 카드", () => {
    render(heirCard("personal"));
    expectDecree16([
      "거주지 충족 (§16③1호나)",
      "§16⑭1호 — 사업소득금액+총급여 3,700만원 이상 과세기간",
      "§16⑭2호 — 총수입금액 기준 이상 과세기간",
    ]);
    cleanup();
    render(heirCard("corporate"));
    expectDecree16(["신고기한 임원 + 2년 내 대표이사 (§16③2호나)"]);
  });

  it("자산 카드의 2년 요건 수동 설정", () => {
    render(<FarmingCategorySection item={forest} onUpdate={vi.fn()} deathDate="2026-06-01" />);
    expectDecree16([
      "상속개시일 2년 전부터 영농 사용 (§16⑤1호) — 수동 설정",
      "영농상속 재산 (§18의3 + 시행령 §16⑤)",
    ]);
  });

  it("법 조문(§18의3)은 법에 남고, 같은 카드의 §15⑲는 시행령이다", () => {
    render(section({}));
    expect(cardLaws("조세포탈·회계부정 형 확정 (§18의3⑥)")).toEqual(
      expect.arrayContaining(["상속세및증여세법 §18의3⑥", "상속세및증여세법 시행령 §15⑲"]),
    );
    expect(cardLaws("영농상속공제 요건 입력 (§18의3 + 시행령 §16)")).toContain("상속세및증여세법 §18의3");
  });
});

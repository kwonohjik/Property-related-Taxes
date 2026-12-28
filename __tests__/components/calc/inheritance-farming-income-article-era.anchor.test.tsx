/**
 * 영농 「직접 종사 부정」 소득 기준은 상속개시일 당시 조문으로 적는다 (상증령 §16)
 *   ~2016.2.4. §16⑥ 단서 · 2016.2.5.~2026.2.26. §16④ 단서 · 2026.2.27.~ §16⑭1호·2호(총수입금액, 신설)
 * 조문 배지는 현행 본문을 여는 팝업이라, 과거분에서는 ④·⑥·⑭항을 가리키지 않는다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { FarmingEligibilitySection } from "@/components/calc/inheritance/FarmingEligibilitySection";
import { HeirAssessmentCard } from "@/components/calc/inheritance/HeirAssessmentCard";
import { evaluateFarmingForDeduction } from "@/lib/tax-engine/deductions/inheritance-deductions";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

vi.mock("@/components/ui/law-article-modal", () => ({
  LawArticleModal: ({ legalBasis, label }: { legalBasis: string; label?: string }) => (
    <span data-law={legalBasis}>{label ?? legalBasis}</span>
  ),
}));

afterEach(() => cleanup());

const farming: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
  hasDisqualifyingIncome: true,
  hasDisqualifyingGrossReceipt: true,
};
const forest = { id: "f", category: "real_estate_land", name: "산림지", farmingCategory: "forest_land", marketValue: 1 } as EstateItem;
const heirs: Heir[] = [
  { id: "a", relation: "child", name: "갑" },
  { id: "b", relation: "child", name: "을" },
];
const assessment = {
  heirId: "a", heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true,
  hasDisqualifyingIncome: true, hasDisqualifyingGrossReceipt: true,
};
const perHeir: FarmingInheritanceInput = { ...farming, heirAssessments: [assessment] };

/** 화면의 조문 배지 가운데 상증령 §16의 소득 기준 항(④·⑥·⑭)을 가리키는 것 */
const incomeClauseBadges = (root: HTMLElement) =>
  Array.from(root.querySelectorAll("[data-law]"))
    .map((n) => `${n.getAttribute("data-law")} ${n.textContent}`)
    .filter((t) => /시행령 §16|상증령/.test(t) && /[④⑥⑭]/.test(t));

const section = (deathDate: string) =>
  render(
    <FarmingEligibilitySection farming={farming} estateItems={[forest]} heirs={heirs} deathDate={deathDate} onChange={vi.fn()} />,
  ).container;
const heirCard = (deathDate: string) =>
  render(
    <HeirAssessmentCard farming={perHeir} heir={heirs[0]} assessment={assessment} onUpdate={vi.fn()} deathDate={deathDate} />,
  ).container;

const PAST: [string, string][] = [
  ["2016-01-01", "구 §16⑥ 단서"],
  ["2016-02-04", "구 §16⑥ 단서"],
  ["2016-02-05", "구 §16④ 단서"],
  ["2026-02-26", "구 §16④ 단서"],
];

describe.each(PAST)("상속개시일 %s — %s", (deathDate, article) => {
  it("일괄 입력: 총수입금액 칸이 없고 당시 조문으로 적는다", () => {
    const container = section(deathDate);
    expect(container.textContent).not.toContain("§16⑭");
    expect(container.textContent).not.toContain("총수입금액 기준 이상 과세기간");
    expect(screen.getByText(`사업소득금액+총급여 3,700만원 이상 과세기간 (${article})`)).toBeTruthy();
    expect(container.textContent).toContain(`배제 사유 (${article}`);
    expect(incomeClauseBadges(container)).toEqual([]);
  });

  it("상속인별 카드: 총수입금액 칸이 없고 당시 조문으로 적는다", () => {
    const container = heirCard(deathDate);
    expect(container.textContent).not.toContain("§16⑭");
    expect(container.textContent).not.toContain("총수입금액 기준 이상 과세기간");
    expect(screen.getByText(`${article} — 사업소득금액+총급여 3,700만원 이상 과세기간`)).toBeTruthy();
    expect(incomeClauseBadges(container)).toEqual([]);
  });

  it("엔진 사유: 당시 조문으로 적고 총수입금액은 세지 않는다", () => {
    for (const input of [farming, perHeir]) {
      const reasons = evaluateFarmingForDeduction(input, deathDate, { estateItems: [forest], heirs }).reasons.join(" / ");
      expect(reasons).toContain(`${article} — `);
      expect(reasons).not.toContain("§16⑭");
      expect(reasons).not.toContain("총수입금액");
    }
  });
});

describe.each(["2026-02-27", ""])("상속개시일 %s — 현행 §16⑭", (deathDate) => {
  it("일괄 입력·상속인별 카드에 1호·2호 칸이 있고 배지가 현행 조문을 가리킨다", () => {
    const container = section(deathDate);
    expect(screen.getByText("사업소득금액+총급여 3,700만원 이상 과세기간 (§16⑭1호)")).toBeTruthy();
    expect(screen.getByText("총수입금액 기준 이상 과세기간 (§16⑭2호)")).toBeTruthy();
    expect(incomeClauseBadges(container).length).toBeGreaterThan(0);
    cleanup();
    heirCard(deathDate);
    expect(screen.getByText("§16⑭1호 — 사업소득금액+총급여 3,700만원 이상 과세기간")).toBeTruthy();
    expect(screen.getByText("§16⑭2호 — 총수입금액 기준 이상 과세기간")).toBeTruthy();
  });

  it("엔진 사유", () => {
    const reasons = evaluateFarmingForDeduction(farming, deathDate || undefined, { estateItems: [forest], heirs }).reasons.join(" / ");
    expect(reasons).toContain("§16⑭1호 — ");
    expect(reasons).toContain("§16⑭2호 — ");
  });
});

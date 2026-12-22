/**
 * @vitest-environment jsdom
 *
 * 지식산업센터(지특법 §58의2) 입력 카드 문구 anchor — 후속 리뷰 2026-12-22
 *   AF-12 설립자 경로 줄이 「산업집적활성화 및 공장설립에 관한 법률」 §28의2 설립자 요건을 명시(별도 확인 칸 없이 경로 표시가 확인을 겸함)
 *   AF-13(c) 카드 설명·도움말이 엔진이 쓰는 시기별 율(2017년 취득 설립자 50% · 법률 제14477호 부칙 제10조)을 적는다
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { Step5KnowledgeCenter } from "@/components/calc/acquisition/Step5KnowledgeCenter";
import { resolveKnowledgeCenterRegime } from "@/lib/tax-engine/acquisition-business-era";

afterEach(cleanup);

const founder = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "corporation",
  constructionCost: "1000000000", usageApprovalDate: "2026-12-15",
  isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "direct_use", knowledgeCenterBusinessFacility: true, knowledgeCenterRegionCode: "51150",
  ...p,
});
const renderCard = (form: FormState) => render(<Step5KnowledgeCenter form={form} set={() => {}} />);

describe("AF-12 설립자 경로 줄 — §28의2 설립자 요건 명시", () => {
  it("건축물 신축·토지 매입 모두 「§28의2에 따라 지식산업센터를 설립하는 자」를 적는다", () => {
    for (const form of [founder(), founder({ propertyType: "land", acquisitionCause: "purchase", constructionCost: "", usageApprovalDate: "", reportedPrice: "500000000", balancePaymentDate: "2026-12-15" })]) {
      renderCard(form);
      expect(screen.getByTestId("knowledge-center-path").textContent).toContain("「산업집적활성화 및 공장설립에 관한 법률」 §28의2에 따라 지식산업센터를 설립하는 자");
      cleanup();
    }
  });
});

describe("AF-13(c) 시기별 율 — 엔진 regime과 같은 50%를 카드 설명·도움말에 적는다", () => {
  it("엔진: 2017년 취득 설립자 50% · 2018년부터 35% · 입주자 2023.1.1. 전 50%", () => {
    expect(resolveKnowledgeCenterRegime("2017-12-31").founderRate).toBe(0.5);
    expect(resolveKnowledgeCenterRegime("2018-01-01").founderRate).toBe(0.35);
    expect(resolveKnowledgeCenterRegime("2022-12-31").firstBuyerRate).toBe(0.5);
  });
  it("카드 설명과 도움말", () => {
    const { container } = renderCard(founder());
    expect(container.textContent).toContain("2017년 취득 설립자와 2023.1.1. 전 취득 입주자 50%");
    fireEvent.click(screen.getByRole("button", { name: "도움말: 지식산업센터 취득세 경감 (지특법 §58의2)" }));
    expect(document.body.textContent).toContain("2017.1.1.~2017.12.31. 취득은 50%(법률 제14477호 부칙 제10조 — 종전 감면율)");
  });
});

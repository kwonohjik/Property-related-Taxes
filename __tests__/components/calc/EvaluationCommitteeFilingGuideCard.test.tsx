/**
 * @vitest-environment jsdom
 *
 * PR-K-5 RTL anchor — §49의2 신고서 안내 카드 (3건)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-evaluation-committee-section-54-6.plan.md PR-K-5
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { EvaluationCommitteeFilingGuideCard } from "@/components/calc/inheritance/unlisted-stock-v2/EvaluationCommitteeFilingGuideCard";
import { EVALUATION_COMMITTEE_HOLIDAY_NOTE } from "@/lib/calc/evaluation-committee-deadline";

afterEach(() => cleanup());

describe("[PR-K-5] EvaluationCommitteeFilingGuideCard", () => {
  it("K-5-1: 체크리스트 3행 렌더 ((가)·(나)·(다))", () => {
    render(<EvaluationCommitteeFilingGuideCard />);
    expect(screen.getByTestId("evaluation-committee-attachment-가")).toBeTruthy();
    expect(screen.getByTestId("evaluation-committee-attachment-나")).toBeTruthy();
    expect(screen.getByTestId("evaluation-committee-attachment-다")).toBeTruthy();
    // 체크리스트 컨테이너
    expect(screen.getByTestId("evaluation-committee-attachments-checklist")).toBeTruthy();
  });

  it("K-5-2: 기한 안내 상속·증여 분기", () => {
    const { rerender } = render(
      <EvaluationCommitteeFilingGuideCard taxKind="inheritance" />,
    );
    let deadlineGuide = screen.getByTestId("evaluation-committee-deadline-guide");
    expect(deadlineGuide.textContent).toContain("상속세");
    expect(deadlineGuide.textContent).toContain("4개월");
    expect(deadlineGuide.textContent).toContain("1개월");

    rerender(<EvaluationCommitteeFilingGuideCard taxKind="gift" />);
    deadlineGuide = screen.getByTestId("evaluation-committee-deadline-guide");
    expect(deadlineGuide.textContent).toContain("증여세");
    expect(deadlineGuide.textContent).toContain("70일");
    expect(deadlineGuide.textContent).toContain("20일");
    expect(screen.getByTestId("evaluation-committee-deadline-holiday-note").textContent).toBe(EVALUATION_COMMITTEE_HOLIDAY_NOTE);
  });

  it("K-5-3: 신용평가전문기관 안내 표시 (수수료 납세자 부담)", () => {
    render(<EvaluationCommitteeFilingGuideCard />);
    const notice = screen.getByTestId("evaluation-committee-credit-rating-notice");
    expect(notice.textContent).toContain("신용평가전문기관");
    expect(notice.textContent).toContain("수수료");
    expect(notice.textContent).toContain("납세자 부담");
    expect(notice.textContent).toContain("§49의2⑨");
  });

  it("K-5-회귀 (U-32): 상증령 §49의2⑦ 심의 고려사항 1~3호 법문", () => {
    render(<EvaluationCommitteeFilingGuideCard />);
    const criteria = screen.getByTestId("evaluation-committee-review-criteria");
    expect(criteria.textContent).toContain("유가증권등의 평가방법을 준용하여 평가할 경우 예상되는 적정 평가가액");
    expect(criteria.textContent).toContain("평가할 경우의 적정성 여부");
    expect(criteria.textContent).toContain("사회적인 인식 등을 고려할 때 적정하다고 인정되는 평가가액");
    // 법문에 없는 종전 문구 부재
    expect(criteria.textContent).not.toContain("합리성");
    expect(criteria.textContent).not.toContain("신뢰성");
  });

  it("U-32: 상증령 §49의2⑤2호 가·나·다목 법문 · 기한은 «신고기한 만료 N 전»", () => {
    const { rerender } = render(<EvaluationCommitteeFilingGuideCard taxKind="inheritance" />);
    expect(screen.getByTestId("evaluation-committee-attachment-가").textContent).toContain(
      "보충적 평가방법에 따른 주식평가액 및 그 평가 부속서류",
    );
    expect(screen.getByTestId("evaluation-committee-attachment-나").textContent).toContain(
      "보충적 평가방법에 따른 주식평가액이 불합리하다고 인정할 수 있는 근거자료",
    );
    expect(screen.getByTestId("evaluation-committee-attachment-다").textContent).toContain("§54⑥ 각 호");
    let deadline = screen.getByTestId("evaluation-committee-deadline-guide").textContent ?? "";
    expect(deadline).toContain("신고기한 만료 4개월 전까지 신청");
    expect(deadline).toContain("만료 1개월 전까지 서면 통지");
    expect(deadline).not.toContain("이내");
    expect(deadline).not.toContain("부의 불가");
    rerender(<EvaluationCommitteeFilingGuideCard taxKind="gift" />);
    deadline = screen.getByTestId("evaluation-committee-deadline-guide").textContent ?? "";
    expect(deadline).toContain("신고기한 만료 70일 전까지 신청");
    expect(deadline).toContain("만료 20일 전까지 서면 통지");
    expect(screen.getByTestId("evaluation-committee-credit-rating-notice").textContent).not.toContain("동의 필수");
  });
});

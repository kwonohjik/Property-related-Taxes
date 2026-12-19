/**
 * anchor — 상속·증여 별지 서식: 서식 칸에는 항목명·금액(과 서식 원문의 칸 번호 산식)만,
 * 서식 밖 설명은 「신고서 항목 주석」으로 (2026-12-18 사용자 요청 · P4)
 *
 * 계획서: `docs/02-design/features/filing-form-annotation-cleanup.plan.md`
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import type { FilingFormRow } from "@/lib/tax-engine/types/inheritance-gift.types";
import { GiftTaxFilingFormTable } from "@/components/calc/results/GiftTaxFilingFormTable";
import { besshiNoteLines } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import { FilingNotesFrame, FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";

afterEach(cleanup);

const ROWS: FilingFormRow[] = [
  { number: "㉓", column: "left", label: "증여재산가산액", amount: 100_000_000, display: "amount", note: "동일인 10년 합산" },
  { number: "㉞", column: "left", label: "과세표준", amount: 50_000_000, display: "amount", formula: "㉔−㉕" },
  { number: "(52)", column: "right", label: "분납", amount: 0, display: "dash", note: "분납은 합계 기준 — 결과 화면 분납 카드 참고" },
];

describe("P4 — 별지 서식 칸 주석", () => {
  it("🔴 행 note는 서식 칸에 그리지 않는다 — 칸 번호 산식(formula)은 서식 원문이라 남는다", () => {
    const { container } = render(<GiftTaxFilingFormTable rows={ROWS} />);
    const text = container.textContent ?? "";
    expect(text).not.toContain("동일인 10년 합산");
    expect(text).not.toContain("분납은 합계 기준");
    expect(text).toContain("㉔−㉕");
    expect(text).not.toContain("안내 사항"); // 종전 표 안 경고 상자 — 결과 「주의 사항」 카드가 싣는다
  });

  it("🔴 「조문 표시」 토글·근거 열이 없다 (2026-12-19 사용자 요청)", () => {
    const ref: FilingFormRow[] = [{ ...ROWS[1], lawRef: "상증법 §56" }];
    const { container } = render(<GiftTaxFilingFormTable rows={ref} />);
    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).not.toContain("조문 표시");
    expect(container.textContent).not.toContain("근거");
    expect(container.textContent).not.toContain("상증법 §56");
  });

  it("🔴 note는 「번호 항목 — 주석」 줄로 「신고서 항목 주석」에 실린다", () => {
    const lines = besshiNoteLines(ROWS);
    expect(lines).toEqual(["㉓ 증여재산가산액 — 동일인 10년 합산", "(52) 분납 — 분납은 합계 기준 — 결과 화면 분납 카드 참고"]);
    render(<FilingAnnotationList lines={lines} testId="x" />);
    expect(screen.getByTestId("x").textContent).toContain("신고서 항목 주석");
    expect(screen.getByTestId("x").textContent).toContain("※ ㉓ 증여재산가산액 — 동일인 10년 합산");
  });

  it("FilingNotesFrame — 조건부 문단이 하나도 없으면 제목만 남기지 않는다", () => {
    const off = false;
    const { container } = render(<FilingNotesFrame testId="f">{off && <p>숨김</p>}</FilingNotesFrame>);
    expect(container.innerHTML).toBe("");
    render(<FilingNotesFrame testId="g">{!off && <p>보임</p>}</FilingNotesFrame>);
    expect(screen.getByTestId("g").textContent).toBe("신고서 항목 주석보임");
  });
});

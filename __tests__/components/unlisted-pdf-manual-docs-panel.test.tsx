/**
 * 회사 기본정보·평가차이 자료 입력란(계획 docs/00-pm/unlisted-stock-pdf-v3-kind-and-missing-forms.plan.md §3) — 칸·선택지 값.
 * JK-4 자본금 변동 행 종류 · 금액 칸 · 인쇄 안내 · 평가차이 행 삭제.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { UnlistedPdfCorpInfoPanel } from "@/components/calc/tools/unlisted-pdf/UnlistedPdfCorpInfoPanel";
import { UnlistedPdfDeltaPanel } from "@/components/calc/tools/unlisted-pdf/UnlistedPdfDeltaPanel";
import { draftFromBundle, type CorpDraft, type DeltaDraft } from "@/lib/unlisted-stock-ai/manual-docs";
import { UnlistedPdfReviewSummary } from "@/components/calc/tools/unlisted-pdf/UnlistedPdfReviewSummary";
import { FORM3_MISSING_BLOCKER } from "@/lib/unlisted-stock-ai/build-fragment";
import { checkedRadioValue, radioValues } from "./_helpers/radio-values";
import { caseKBundle } from "../lib/unlisted-stock-ai/_case-k-bundle.fixture";

afterEach(cleanup);

const tid = "unlisted-pdf-corp";

function Corp({ initial, spy }: { initial: CorpDraft; spy?: (c: CorpDraft) => void }) {
  const [corp, setCorp] = useState(initial);
  return <UnlistedPdfCorpInfoPanel corp={corp} onChange={(c) => { setCorp(c); spy?.(c); }} />;
}

describe("JK-4 자본금 변동 행 — 종류 선택 · 유상이면 1주당 금액 칸", () => {
  const k = draftFromBundle(caseKBundle()).corp;

  it("종류 선택지 값 4개 · 사례 K 행 = 유상증자 · 납입액 칸이 보인다", () => {
    const { container, getByTestId } = render(<Corp initial={k} />);
    expect(radioValues(container, `${tid}-change-0-kind`)).toEqual(["paid_in", "free_issue", "capital_reduction", "free_reduction"]);
    expect(checkedRadioValue(container, `${tid}-change-0-kind`)).toBe("paid_in");
    expect((getByTestId(`${tid}-change-0-price-input`) as HTMLInputElement).value).toBe("10,000");
    expect(getByTestId(`${tid}-change-0-price`).textContent).toContain("1주당 납입액");
  });

  it("무상증자로 바꾸면 금액 칸이 사라지고 금액을 지운다 · 유상감자로 바꾸면 「지급액」 칸이 빈 채로 나온다", () => {
    const spy = vi.fn();
    const { getByTestId, queryByTestId } = render(<Corp initial={k} spy={spy} />);
    fireEvent.click(getByTestId(`${tid}-change-0-kind-free_issue`));
    expect(queryByTestId(`${tid}-change-0-price`)).toBeNull();
    expect((spy.mock.lastCall![0] as CorpDraft).capitalChanges[0]).toMatchObject({ kind: "free_issue", price: { value: null } });
    fireEvent.click(getByTestId(`${tid}-change-0-kind-capital_reduction`));
    expect(getByTestId(`${tid}-change-0-price`).textContent).toContain("1주당 지급액");
    expect((getByTestId(`${tid}-change-0-price-input`) as HTMLInputElement).value).toBe("");
  });

  it("「없음」 → 행이 숨고 hasCapitalChanges=false · 「있음」(행 없음) → 빈 행 하나", () => {
    const empty = draftFromBundle(caseKBundle().filter((d) => d.kind !== "corp_info")).corp;
    const spy = vi.fn();
    const { getByTestId, queryByTestId, container } = render(<Corp initial={empty} spy={spy} />);
    expect(radioValues(container, `${tid}-changes`)).toEqual(["yes", "no"]);
    expect(checkedRadioValue(container, `${tid}-changes`)).toBeUndefined();
    expect(getByTestId(`${tid}-source`).textContent).toContain("올리지 않음 — 직접 넣으세요");
    fireEvent.click(getByTestId(`${tid}-changes-yes`));
    expect(getByTestId(`${tid}-change-0`)).toBeTruthy();
    fireEvent.click(getByTestId(`${tid}-changes-no`));
    expect(queryByTestId(`${tid}-change-0`)).toBeNull();
    expect((spy.mock.lastCall![0] as CorpDraft).hasCapitalChanges).toBe(false);
  });

  it("인쇄가 어긋나 비운 칸은 인쇄 문자열을 안내한다", () => {
    const printed: CorpDraft = { ...k, totalShares: { value: null, page: 1, printed: "11O,000" } };
    const { getByTestId } = render(<Corp initial={printed} />);
    expect(getByTestId(`${tid}-total`).textContent).toContain("문서 인쇄 「11O,000」");
  });
});

describe("평가차이 자료 행 삭제 → 바뀐 입력란과 지운 행 번호를 넘긴다", () => {
  it("부동산 2행 삭제 → onRemoveRow(re, 1) · 남은 행 3개", () => {
    const delta = draftFromBundle(caseKBundle()).delta;
    const onRemoveRow = vi.fn();
    const { getByTestId } = render(<UnlistedPdfDeltaPanel delta={delta} onChange={() => {}} onRemoveRow={onRemoveRow} />);
    fireEvent.click(getByTestId("unlisted-pdf-delta-re-1-remove"));
    const [next, prefix, i] = onRemoveRow.mock.lastCall! as [DeltaDraft, string, number];
    expect([prefix, i, next.realEstate.length]).toEqual(["re", 1, delta.realEstate.length - 1]);
    expect(next.realEstate[1]).toBe(delta.realEstate[2]);
  });
});

describe("MD-4 빠진 서식 카드 — 차단 줄과 겹치면 한 번만", () => {
  const result = { documents: [], bundle: [], findings: [], blockers: [], notices: [], usage: { calls: 1, input: 1, cacheRead: 0, cacheWrite: 0, output: 1, costUsd: 0, costPartial: false } };
  it("제3호 빠짐 → 빠진 서식 카드에 rose 줄 · 같은 차단은 차단 카드에 다시 적지 않는다 · 다른 차단은 남는다", () => {
    const missing = [{ kind: "form3" as const, level: "block" as const, text: "법인세 과세표준 및 세액조정계산서 — 2023 사업연도가 없습니다" }];
    const { getByTestId, queryByTestId, rerender } = render(<UnlistedPdfReviewSummary result={result} missing={missing} blockers={[FORM3_MISSING_BLOCKER]} notices={[]} />);
    expect(getByTestId("unlisted-pdf-missing-form3").getAttribute("data-level")).toBe("block");
    expect(queryByTestId("unlisted-pdf-blockers")).toBeNull();
    rerender(<UnlistedPdfReviewSummary result={result} missing={missing} blockers={[FORM3_MISSING_BLOCKER, "보험업 법인"]} notices={[]} />);
    expect(getByTestId("unlisted-pdf-blockers").textContent).toBe("이 자료로는 종목을 만들 수 없습니다보험업 법인");
  });
  it("카드에 그 서식 줄이 없으면 차단 줄을 가리지 않는다", () => {
    const { getByTestId } = render(<UnlistedPdfReviewSummary result={result} missing={[]} blockers={[FORM3_MISSING_BLOCKER]} notices={[]} />);
    expect(getByTestId("unlisted-pdf-blockers").textContent).toContain(FORM3_MISSING_BLOCKER);
  });
});

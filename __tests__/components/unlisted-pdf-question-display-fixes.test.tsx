/**
 * 질문 표시 후속 수정(계획 docs/00-pm/unlisted-stock-pdf-question-display-fixes.plan.md) — 답 칸·추가 버튼 이유 줄.
 * JD-2 J-22 표·「값을 고침」 · AR-1~4 꺼진 이유 줄·「없으면 0」 질문의 있음/없음.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup, within } from "@testing-library/react";
import { UnlistedPdfAnswerField } from "@/components/calc/tools/unlisted-pdf/UnlistedPdfAnswerField";
import { UnlistedPdfAddReason } from "@/components/calc/tools/unlisted-pdf/UnlistedPdfQuestionTable";
import { mapNetAsset } from "@/lib/unlisted-stock-ai/map-net-asset";
import { buildFragment } from "@/lib/unlisted-stock-ai/build-fragment";
import { runCrossCheck } from "@/lib/unlisted-stock-ai/cross-check";
import { isValidAnswer } from "@/lib/unlisted-stock-ai/answer-validate";
import type { PendingItem } from "@/lib/unlisted-stock-ai/pending";
import type { UnlistedAiAnswer } from "@/lib/unlisted-stock-ai/answers";
import { checkedRadioValue, radioValues } from "./_helpers/radio-values";
import { caseKBundle, CASE_K_BASICS } from "../lib/unlisted-stock-ai/_case-k-bundle.fixture";

afterEach(cleanup);

const ctx = { years: [], realEstate: [] };
const field = (p: PendingItem, value?: UnlistedAiAnswer) => {
  const onChange = vi.fn();
  const view = render(<UnlistedPdfAnswerField p={p} value={value} onChange={onChange} ctx={ctx} />);
  return { ...view, onChange };
};

describe("JD-2 J-22 — 읽은 행을 표로 · 맞음 / 값을 고침 / 변동 없음", () => {
  const p = mapNetAsset(caseKBundle()).pending.find((x) => x.code === "J-22")!;
  const tid = "unlisted-pdf-answer-J-22";

  it("표 한 줄 = 일자·종류·주식수·1주당 금액(납입액)·쪽 · 선택지 값 3개", () => {
    const { container, getByTestId } = field(p);
    const cells = Array.from(getByTestId(`${tid}-row-0`).querySelectorAll("td")).map((td) => td.textContent);
    expect(cells).toEqual(["2024.03.27", "유상증자", "10,000주", "10,000원(납입액)", "1"]);
    expect(radioValues(container, tid)).toEqual(["doc", "fix", "none"]);
  });

  it("「값을 고침」 → 행마다 칸 · 주식수를 고치면 그 행 그 칸만 답에 들어간다", () => {
    const first = field(p);
    fireEvent.click(first.getByTestId(`${tid}-fix`));
    expect(first.onChange).toHaveBeenLastCalledWith({ code: "J-22", mode: "fix", overrides: {} });
    cleanup();

    const { getByTestId, onChange, container } = field(p, { code: "J-22", mode: "fix", overrides: {} });
    expect(checkedRadioValue(container, tid)).toBe("fix");
    fireEvent.change(within(getByTestId(`${tid}-fix-0`)).getByTestId(`${tid}-fix-0-shares`), { target: { value: "12,000" } });
    const a = onChange.mock.lastCall![0] as UnlistedAiAnswer;
    expect(a).toEqual({ code: "J-22", mode: "fix", overrides: { 0: { sharesIssued: 12_000 } } });
    expect(isValidAnswer(p, a)).toBe(true);
  });
});

describe("JY-3 J-12 「값을 고침」 — 고칠 경로는 참고 줄의 path(화면 라벨이 아니다)", () => {
  it("제3호 2022 카드 → 코드 41 칸을 고치면 답의 키는 codes.41", () => {
    const bundle = caseKBundle();
    const p = buildFragment({ bundle, findings: runCrossCheck(bundle), blockers: [], basics: CASE_K_BASICS, answers: {} }).questions.find((x) => x.id === "J-12:form3:form3:2022-12-31:0")!;
    const tid = "unlisted-pdf-answer-J-12_form3_form3_2022-12-31_0";
    const { getByTestId, onChange } = field(p, { code: "J-12", mode: "fix", overrides: {} } as unknown as UnlistedAiAnswer);
    fireEvent.change(getByTestId(`${tid}-codes_41`), { target: { value: "9,900,001" } });
    expect((onChange.mock.lastCall![0] as { overrides: Record<string, number> }).overrides).toEqual({ "codes.41": 9_900_001 });
  });
});

describe("AR-4 「없으면 0」 금액 질문 — 먼저 있음/없음", () => {
  const j20: PendingItem = { id: "J-20", code: "J-20", field: "otherProvision", outsideDocuments: true, note: "상속만" };
  const tid = "unlisted-pdf-answer-J-20";

  it("「없음」 = 금액 0으로 답함(유효) · 금액 칸은 「있음」일 때만", () => {
    const { getByTestId, queryByTestId, onChange } = field(j20);
    expect(queryByTestId(`${tid}-amount`)).toBeNull();
    fireEvent.click(getByTestId(`${tid}-no`));
    const a = onChange.mock.lastCall![0] as UnlistedAiAnswer;
    expect(a).toEqual({ code: "J-20", has: false, amount: 0 });
    expect(isValidAnswer(j20, a)).toBe(true);
  });

  it("「있음」인데 금액이 비면 미답 · 금액 칸이 열린다", () => {
    const { getByTestId, onChange } = field(j20);
    fireEvent.click(getByTestId(`${tid}-yes`));
    const a = onChange.mock.lastCall![0] as UnlistedAiAnswer;
    expect(isValidAnswer(j20, a)).toBe(false);
    cleanup();
    expect(field(j20, a).getByTestId(`${tid}-amount`)).toBeTruthy();
  });

  it("자동 판정 답(금액만, J-17)을 「바꾸기」로 열면 「있음」과 그 금액이 보인다", () => {
    const j17: PendingItem = { id: "J-17", code: "J-17", field: "dividendPayable" };
    const { container, getByTestId } = field(j17, { code: "J-17", amount: 124_327_260 });
    expect(checkedRadioValue(container, "unlisted-pdf-answer-J-17")).toBe("yes");
    expect((getByTestId("unlisted-pdf-answer-J-17-amount") as HTMLInputElement).value).toBe("124,327,260");
  });

  it("금액 질문 중 「없으면 0」이 아닌 것(J-19 퇴직급여추계액)은 금액 칸 그대로", () => {
    const { getByTestId, container } = field({ id: "J-19", code: "J-19", field: "retirementProvision" });
    expect(getByTestId("unlisted-pdf-answer-J-19-amount")).toBeTruthy();
    expect(radioValues(container, "unlisted-pdf-answer-J-19")).toEqual([]);
  });
});

describe("AR 추가 버튼이 꺼진 이유", () => {
  const q = (id: string, code: PendingItem["code"], extra: Partial<PendingItem> = {}): PendingItem => ({ id, code, ...extra }) as PendingItem;
  const j20 = q("J-20", "J-20", { outsideDocuments: true, note: "상속만" });
  const j6 = q("J-6", "J-6");

  it("AR-1 답하지 않은 질문 수 + 화면에서 첫째인 질문(문서 근거 질문이 하단 묶음보다 먼저)", () => {
    const { getByTestId } = render(<UnlistedPdfAddReason questions={[j20, j6]} unanswered={[j20, j6]} blockers={[]} />);
    expect(getByTestId("unlisted-pdf-add-reason").textContent).toContain("답하지 않은 질문 2건 — 첫째: J-6");
  });

  it("AR-1b J-20만 남으면 그것을 가리킨다", () => {
    const { getByTestId } = render(<UnlistedPdfAddReason questions={[j20, j6]} unanswered={[j20]} blockers={[]} />);
    expect(getByTestId("unlisted-pdf-add-reason").textContent).toContain("답하지 않은 질문 1건 — 첫째: J-20 피상속인 사망으로");
  });

  it("AR-2 「그 질문으로 이동」 → 그 카드의 첫 입력 칸에 초점", () => {
    const { getByTestId } = render(
      <div>
        <div data-testid="unlisted-pdf-q-J-20"><input data-testid="target" /></div>
        <UnlistedPdfAddReason questions={[j20]} unanswered={[j20]} blockers={[]} />
      </div>,
    );
    Element.prototype.scrollIntoView = vi.fn();
    fireEvent.click(getByTestId("unlisted-pdf-add-reason-go"));
    expect(document.activeElement).toBe(getByTestId("target"));
  });

  it("AR-3 차단 사유가 있으면 그 문장(질문보다 먼저) · 다 답했고 차단도 없으면 줄이 없다", () => {
    const blocked = render(<UnlistedPdfAddReason questions={[j20]} unanswered={[j20]} blockers={["평가기준일 재무상태표가 없습니다", "다른 사유"]} />);
    expect(blocked.getByTestId("unlisted-pdf-add-reason").textContent).toBe("평가기준일 재무상태표가 없습니다 외 1건");
    cleanup();
    const { queryByTestId } = render(<UnlistedPdfAddReason questions={[j20]} unanswered={[]} blockers={[]} />);
    expect(queryByTestId("unlisted-pdf-add-reason")).toBeNull();
  });
});

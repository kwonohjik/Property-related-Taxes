/**
 * PR-4 — 「PDF로 비상장주식 추가」 대화창: 게이트(런처) · 첫 화면 입력(D-19) · 분석 스트림 → 질문 표(D-18) · 답 위젯.
 * 서버(route·LLM)는 fetch 모의 — 응답은 사례 K 추출 결과 모양(실호출 3회차 숫자 fixture) + 실제 검산·매핑.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/use-auto-save-calculation", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/use-auto-save-calculation")>()),
  useAutoSaveCalculation: () => ({ savedId: null }),
}));

import { StockValuationTool } from "@/components/calc/tools/StockValuationTool";
import { useStockValuationStore } from "@/lib/stores/calc-stock-valuation-store";
import { runCrossCheck } from "@/lib/unlisted-stock-ai/cross-check";
import { checkedRadioValue } from "./_helpers/radio-values";
import { caseKBundle } from "../lib/unlisted-stock-ai/_case-k-bundle.fixture";

const ndjson = (lines: unknown[]) =>
  new Response(new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode(lines.map((l) => JSON.stringify(l)).join("\n") + "\n")); c.close(); } }), { status: 200 });

beforeEach(() => {
  useStockValuationStore.getState().setFormData({ valuationDate: "2025-03-20", stockItems: [] });
  const bundle = caseKBundle();
  const result = { documents: [], bundle, findings: runCrossCheck(bundle), blockers: [], notices: [], usage: { calls: 12, input: 1, cacheRead: 0, cacheWrite: 0, output: 1, costUsd: 0.65, costPartial: false } };
  vi.stubGlobal("fetch", vi.fn(async () => ndjson([{ type: "stage", stage: "inspect", done: 1, total: 1 }, { type: "result", data: result }])));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pdf = () => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2])], "case.pdf", { type: "application/pdf" });

async function openAndAnalyze() {
  const view = render(<StockValuationTool pdfImportEnabled />);
  fireEvent.click(screen.getByTestId("unlisted-pdf-import-open"));
  const dialog = await screen.findByTestId("unlisted-pdf-import-dialog");
  fireEvent.change(within(dialog).getByTestId("unlisted-pdf-file-input"), { target: { files: [pdf()] } });
  await within(dialog).findByTestId("unlisted-pdf-file-0");
  expect(within(dialog).getByTestId("unlisted-pdf-start")).toBeDisabled(); // 목적·주식수 미입력
  fireEvent.click(within(dialog).getByTestId("unlisted-pdf-purpose-gift"));
  fireEvent.change(within(dialog).getByTestId("unlisted-pdf-owned-shares"), { target: { value: "10,000" } });
  expect(checkedRadioValue(dialog, "unlisted-pdf-purpose")).toBe("gift");
  fireEvent.click(within(dialog).getByTestId("unlisted-pdf-start"));
  await within(dialog).findByTestId("unlisted-pdf-questions");
  return { view, dialog };
}

describe("UP-1 게이트", () => {
  it("pdfImportEnabled가 아니면 런처가 없다", () => {
    render(<StockValuationTool />);
    expect(screen.queryByTestId("unlisted-pdf-import-open")).toBeNull();
  });
});

describe("UP-2 업로드 → 분석 → 질문 표", () => {
  it("첫 화면 평가기준일은 도구의 평가기준일 · 업로드 1회 = 요청 1회 · 질문 표가 뜨고 미답이면 추가 버튼이 막힌다", async () => {
    const { dialog } = await openAndAnalyze();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByTestId("unlisted-pdf-unanswered-count").textContent).toContain("질문 31건");
    expect(within(dialog).getByTestId("unlisted-pdf-add")).toBeDisabled();
  });

  it("F-7 사업개시일은 문서 날짜로 답이 채워져 있다 · J-12 「값이 맞음」·J-22 「문서 내용이 맞음」을 고르면 답한 질문이 된다", async () => {
    const { dialog } = await openAndAnalyze();
    expect(within(dialog).getByTestId("unlisted-pdf-q-F-7").getAttribute("data-answered")).toBe("yes");
    const j12 = within(dialog).getByTestId("unlisted-pdf-q-J-12_form3_form3_2022-12-31_0");
    expect(j12.getAttribute("data-answered")).toBe("no");
    fireEvent.click(within(j12).getByTestId("unlisted-pdf-answer-J-12_form3_form3_2022-12-31_0-keep"));
    await waitFor(() => expect(within(dialog).getByTestId("unlisted-pdf-q-J-12_form3_form3_2022-12-31_0").getAttribute("data-answered")).toBe("yes"));
    fireEvent.click(within(dialog).getByTestId("unlisted-pdf-answer-J-22-doc"));
    await waitFor(() => expect(within(dialog).getByTestId("unlisted-pdf-q-J-22").getAttribute("data-answered")).toBe("yes"));
    expect(within(dialog).getByTestId("unlisted-pdf-unanswered-count").textContent).toContain("답하지 않은 질문 28건");
  });

  it("문서로 확인할 수 없는 사항(J-7·J-9·J-10·J-15·J-16)은 맨 아래 묶음", async () => {
    const { dialog } = await openAndAnalyze();
    const ids = Array.from(dialog.querySelectorAll('[data-testid^="unlisted-pdf-q-"]')).map((e) => e.getAttribute("data-testid")!);
    expect(ids.slice(-5)).toEqual(["unlisted-pdf-q-J-9", "unlisted-pdf-q-J-10", "unlisted-pdf-q-J-15", "unlisted-pdf-q-J-7", "unlisted-pdf-q-J-16"]);
  });
});

describe("UP-3 자동 판정 묶음(Q-A) · 충당금 한 질문(Q-C)", () => {
  it("자동 판정 6건이 근거와 함께 보이고, 「바꾸기」로 답을 고르면 「직접 고침」이 된다 — 질문 수는 그대로", async () => {
    const { dialog } = await openAndAnalyze();
    const group = within(dialog).getByTestId("unlisted-pdf-auto-decisions");
    const rows = Array.from(group.querySelectorAll('[data-testid^="unlisted-pdf-auto-"][data-overridden]'));
    expect(rows).toHaveLength(6);
    const row = rows.find((r) => r.textContent?.includes("퇴직급여충당부채"))!;
    expect(row.textContent).toContain("㉡ 빼는 유보");
    expect(row.textContent).toContain("근거 — 부표3 제2쪽 작성방법 3 ㉡");
    const tid = row.getAttribute("data-testid")!;
    fireEvent.click(within(row as HTMLElement).getByTestId(`${tid}-edit`));
    fireEvent.click(within(row as HTMLElement).getByTestId(`${tid.replace("unlisted-pdf-auto-", "unlisted-pdf-answer-")}-included`));
    await waitFor(() => expect(within(dialog).getByTestId(tid).getAttribute("data-overridden")).toBe("yes"));
    expect(within(dialog).getByTestId(tid).textContent).toContain("③에 넣는 유보");
    expect(within(dialog).getByTestId("unlisted-pdf-unanswered-count").textContent).toContain("질문 31건");
  });

  it("충당금 7개는 한 질문 — 「없음」 한 번이면 답한 질문", async () => {
    const { dialog } = await openAndAnalyze();
    const q = within(dialog).getByTestId("unlisted-pdf-q-J-5");
    expect(q.textContent).toContain("충당금 7개");
    fireEvent.click(within(q).getByTestId("unlisted-pdf-answer-J-5-no"));
    await waitFor(() => expect(within(dialog).getByTestId("unlisted-pdf-q-J-5").getAttribute("data-answered")).toBe("yes"));
  });
});

describe("UP-4 질문 표시 후속 수정(계획 question-display-fixes)", () => {
  it("버튼 옆에 꺼진 이유 — 답하지 않은 질문 수와 첫째 질문 · 다 답하면 사라진다는 것은 AR-3", async () => {
    const { dialog } = await openAndAnalyze();
    expect(within(dialog).getByTestId("unlisted-pdf-add")).toBeDisabled();
    const reason = within(dialog).getByTestId("unlisted-pdf-add-reason").textContent!;
    expect(reason).toContain("답하지 않은 질문 30건 — 첫째:");
  });

  it("J-22 카드에 읽은 행 · J-12 제3호 카드에 사업연도·쪽", async () => {
    const { dialog } = await openAndAnalyze();
    const row = within(within(dialog).getByTestId("unlisted-pdf-q-J-22")).getByTestId("unlisted-pdf-answer-J-22-row-0");
    expect(row.textContent).toContain("2024.03.27");
    expect(row.textContent).toContain("10,000주");
    const j12 = within(dialog).getByTestId("unlisted-pdf-q-J-12_form3_form3_2022-12-31_0");
    expect(j12.textContent).toContain("검산이 맞지 않습니다(2022 사업연도 · 8쪽)");
    expect(j12.textContent).not.toContain("codes.");
  });
});

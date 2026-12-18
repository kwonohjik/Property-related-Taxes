/**
 * 질문 표시 후속 수정(계획 docs/00-pm/unlisted-stock-pdf-question-display-fixes.plan.md)
 * §2 J-12 어느 서식인지 — 사례 K 추출 결과(실호출 3회차 숫자 fixture) 위에서.
 */
import { describe, it, expect } from "vitest";
import { buildFragment } from "@/lib/unlisted-stock-ai/build-fragment";
import { runCrossCheck } from "@/lib/unlisted-stock-ai/cross-check";
import { questionText } from "@/lib/calc/unlisted-stock-ai-questions";
import type { ExtractedDocument } from "@/lib/unlisted-stock-ai/document-schemas";
import type { UnlistedAiAnswers } from "@/lib/unlisted-stock-ai/answers";
import { caseKBundle, CASE_K_BASICS } from "./_case-k-bundle.fixture";

const frag = (bundle: ExtractedDocument[], answers: UnlistedAiAnswers = {}) =>
  buildFragment({ bundle, findings: runCrossCheck(bundle), blockers: [], basics: CASE_K_BASICS, answers });

// §1 J-22 표·「값을 고침」은 회사 기본정보 입력란으로 옮겼다(계획 unlisted-stock-pdf-v3-kind-and-missing-forms.plan.md Q-5 (a)) — `manual-docs.test.ts`

describe("JY J-12 — 어느 사업연도·몇 쪽 서식인지", () => {
  it("JY-1 제3호 등식 J-12(2022) → 사업연도 2022 · 8쪽 · 참고 줄은 코드 이름과 경로를 나눠 싣는다", () => {
    const p = frag(caseKBundle()).questions.find((x) => x.id === "J-12:form3:form3:2022-12-31:0")!;
    expect([p.fiscalYearEnd, p.pages]).toEqual(["2022-12-31", [8]]);
    expect(questionText(p).title.startsWith("검산이 맞지 않습니다(2022 사업연도 · 8쪽) — 제3호")).toBe(true);
    expect(p.related!.find((r) => r.path === "codes.41")).toEqual({ label: "코드 41", amount: 9_900_000, path: "codes.41" });
  });

  it("JY-1b 제15호 행 합 ≠ 합계(2023 · 7쪽) → 사업연도·쪽이 붙고 참고 줄에 내부 경로(rows[n])가 보이지 않는다", () => {
    const bundle = caseKBundle().map((d) =>
      d.kind === "form15" && d.data.fiscalYearEnd === "2023-12-31" ? { ...d, data: { ...d.data, totals: { deduction: { amount: 794_463_282, quote: "794,463,282", page: 7 } } } } : d,
    );
    const p = frag(bundle).questions.find((x) => x.code === "J-12" && x.docKey === "form15:2023-12-31:0")!;
    expect([p.fiscalYearEnd, p.pages]).toEqual(["2023-12-31", [7]]);
    expect(questionText(p).title).toContain("(2023 사업연도 · 7쪽) — 제15호 손금산입·익금불산입 행 합 = 합계");
    const rows = (bundle.find((d) => d.docKey === "form15:2023-12-31:0")!.data as { rows: { account: string }[] }).rows;
    const i = rows.findIndex((r) => r.account === "수입배당금");
    expect(p.related).toContainEqual({ label: `수입배당금(${i + 1}번째 행)`, amount: 10_000_000, path: `rows[${i}].amount` });
    expect(p.related!.every((r) => !r.label.includes("rows["))).toBe(true);
  });

  it("JY-1c 평가차이 자료 J-12(평가기준일 문서) → 연도 없이 쪽만", () => {
    const p = frag(caseKBundle()).questions.find((x) => x.code === "J-12" && x.id.includes("delta_book_vs_bs"))!;
    expect([p.fiscalYearEnd, p.pages]).toEqual([undefined, [2]]);
    expect(questionText(p).title.startsWith("검산이 맞지 않습니다(2쪽) — ")).toBe(true);
  });
});

/**
 * 질문 표시 후속 수정(계획 docs/00-pm/unlisted-stock-pdf-question-display-fixes.plan.md)
 * §1 J-22 자본금 변동 행 · §2 J-12 어느 서식인지 — 사례 K 추출 결과(실호출 3회차 숫자 fixture) 위에서.
 */
import { describe, it, expect } from "vitest";
import { buildFragment } from "@/lib/unlisted-stock-ai/build-fragment";
import { runCrossCheck } from "@/lib/unlisted-stock-ai/cross-check";
import { mapNetAsset } from "@/lib/unlisted-stock-ai/map-net-asset";
import { isValidAnswer } from "@/lib/unlisted-stock-ai/answer-validate";
import { questionText } from "@/lib/calc/unlisted-stock-ai-questions";
import type { ExtractedDocument } from "@/lib/unlisted-stock-ai/document-schemas";
import type { UnlistedAiAnswers } from "@/lib/unlisted-stock-ai/answers";
import type { PendingItem } from "@/lib/unlisted-stock-ai/pending";
import { caseKBundle, CASE_K_BASICS } from "./_case-k-bundle.fixture";

const K_ROW = { changeType: "paid_in", changeDate: "2024-03-27", sharesIssued: 10_000, pricePerShare: 10_000 } as const;

/** 자본금 변동 행 주식수의 인쇄 문자열을 금액과 어긋나게 — 매핑이 그 행을 J-12로 보낸다 */
function misprintedShares(): ExtractedDocument[] {
  return caseKBundle().map((d) => {
    if (d.kind !== "corp_info") return d;
    const capitalChanges = d.data.capitalChanges.map((c) => ({ ...c, shares: { ...c.shares, quote: "12,000" } }));
    return { ...d, data: { ...d.data, capitalChanges } };
  });
}

const frag = (bundle: ExtractedDocument[], answers: UnlistedAiAnswers = {}) =>
  buildFragment({ bundle, findings: runCrossCheck(bundle), blockers: [], basics: CASE_K_BASICS, answers });
const j22 = (qs: PendingItem[]) => qs.find((p) => p.code === "J-22")!;

describe("JD J-22 자본금 변동 — 읽은 행을 질문이 싣는다", () => {
  it("JD-1 사례 K → J-22 행 = 2024-03-27 유상증자 10,000주 · 1주당 10,000원 · 1쪽 · 문서 건수 1", () => {
    const p = j22(mapNetAsset(caseKBundle()).pending);
    expect(p.capitalRows).toEqual([{ ...K_ROW, page: 1 }]);
    expect(p.note).toBe("1");
    expect(questionText(p).title).toBe("PDF에서 읽은 자본금 변동 1건 — 아래 표가 문서와 맞습니까?");
  });

  it("JD-3 (V-1 재현) 인쇄 숫자가 어긋난 행 — J-12 답 전엔 표에 없고 안내, 답한 뒤 「맞음」이면 그 행이 평가에 들어간다", () => {
    const bundle = misprintedShares();
    const first = frag(bundle);
    const before = j22(first.questions);
    expect(before.capitalRows).toEqual([]);
    expect(questionText(before).detail).toContain("문서의 1건 중 1건은 인쇄 숫자 확인(J-12)에 답하면 표에 나옵니다");

    const id12 = first.questions.find((p) => p.code === "J-12" && p.path === "capitalChanges[0].shares")!.id;
    const fixedOnly = frag(bundle, { [id12]: { code: "J-12", value: 10_000 } });
    expect(j22(fixedOnly.questions).capitalRows).toEqual([{ ...K_ROW, page: 1 }]);

    // 답은 선택만 저장한다 — 행은 J-12 반영 후 매핑에서 온다(옛 목록을 저장하던 결함: 이 행이 빠졌다)
    const answers: UnlistedAiAnswers = { [id12]: { code: "J-12", value: 10_000 }, "J-22": { code: "J-22", mode: "doc" } };
    expect(frag(bundle, answers).unanswered.some((p) => p.code === "J-22")).toBe(false);
  });
});

describe("JD-4 J-22 「값을 고침」 답 검증", () => {
  const p = j22(frag(caseKBundle()).questions);
  it("고친 칸만 검사한다 — 주식수는 양의 정수 · 일자는 YYYY-MM-DD · 1주당 금액은 0 이상", () => {
    expect(isValidAnswer(p, { code: "J-22", mode: "fix", overrides: { 0: { sharesIssued: 12_000 } } })).toBe(true);
    expect(isValidAnswer(p, { code: "J-22", mode: "fix", overrides: {} })).toBe(true);
    expect(isValidAnswer(p, { code: "J-22", mode: "fix", overrides: { 0: { sharesIssued: 0 } } })).toBe(false);
    expect(isValidAnswer(p, { code: "J-22", mode: "fix", overrides: { 0: { changeDate: "2024-3-27" } } })).toBe(false);
    expect(isValidAnswer(p, { code: "J-22", mode: "fix", overrides: { 0: { pricePerShare: -1 } } })).toBe(false);
  });
});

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

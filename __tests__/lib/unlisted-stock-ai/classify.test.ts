/** PR-2b — 쪽 분류 묶기·문서 세트 점검(classify.ts). 사례 K 분류 결과의 모양(쪽 번호·종류·연도)만 쓴다. */
import { describe, it, expect } from "vitest";
import { groupDocuments, checkDocumentSet, type ClassifiedPage } from "@/lib/unlisted-stock-ai/classify";
import type { ExtractedDocument } from "@/lib/unlisted-stock-ai/document-schemas";

const pg = (page: number, kind: ClassifiedPage["kind"], o: Partial<ClassifiedPage> = {}): ClassifiedPage => ({
  page, kind, alsoContains: [], fiscalYearEnd: "", baseDate: "", corpName: "", bizNo: "", ...o,
});

describe("CL-1 groupDocuments", () => {
  it("사례 K 모양 — 한 쪽에 평가차이 자료 + 기타사항 · 기준일 없는 쪽은 옆 쪽과 묶는다 · other는 버린다", () => {
    const docs = groupDocuments(0, [
      pg(1, "corp_info", { baseDate: "2025-03-20" }),
      pg(2, "delta_data", { alsoContains: ["misc_notes"] }),
      pg(3, "misc_notes", { baseDate: "2025-03-20" }),
      pg(4, "form3", { fiscalYearEnd: "2024-12-31" }),
      pg(5, "form15", { fiscalYearEnd: "2024-12-31" }),
      pg(6, "form3", { fiscalYearEnd: "2023-12-31" }),
      pg(12, "other"),
    ], 16);
    expect(docs.map((d) => [d.docKey, d.pages])).toEqual([
      ["corp_info:2025-03-20:0", [1]],
      ["delta_data:-:0", [2]],
      ["misc_notes:-:0", [2, 3]],
      ["form3:2024-12-31:0", [4]],
      ["form15:2024-12-31:0", [5]],
      ["form3:2023-12-31:0", [6]],
    ]);
    expect(docs[2].baseDate).toBe("2025-03-20");
  });
  it("같은 종류라도 연도가 다르면 다른 문서 · 떨어져 다시 나오면 #2 · 범위 밖·중복 쪽은 버린다", () => {
    const docs = groupDocuments(1, [
      pg(1, "form15", { fiscalYearEnd: "2024-12-31" }),
      pg(2, "form15", { fiscalYearEnd: "2024-12-31" }),
      pg(3, "form15", { fiscalYearEnd: "2023-12-31" }),
      pg(4, "other"),
      pg(5, "form15", { fiscalYearEnd: "2024-12-31" }),
      pg(5, "form3"),
      pg(99, "form3"),
    ], 5);
    expect(docs.map((d) => [d.docKey, d.pages])).toEqual([
      ["form15:2024-12-31:1", [1, 2]],
      ["form15:2023-12-31:1", [3]],
      ["form15:2024-12-31:1#2", [5]],
    ]);
  });
});

const bsDoc = (baseDate: string, accounts: string[] = ["현금"]): ExtractedDocument =>
  ({
    docKey: `bs_valuation:${baseDate}:0`, fileIndex: 0, pages: [10], kind: "bs_valuation",
    data: { baseDate, corpName: "", totals: {}, lines: accounts.map((account) => ({ section: "asset", account, amount: { amount: 1, quote: "1", page: 10 }, isContra: false, isSubtotal: false })) },
  }) as ExtractedDocument;
const corp = (evaluationDate: string): ExtractedDocument =>
  ({ docKey: "corp", fileIndex: 0, pages: [1], kind: "corp_info", data: { evaluationDate } }) as unknown as ExtractedDocument;
const years = (kind: "form3" | "form15", ends: string[]) =>
  ends.map((e, i) => ({ docKey: `${kind}:${e}:0`, kind, fileIndex: 0, pages: [i + 1], fiscalYearEnd: e, baseDate: "" }));
const three = [...years("form3", ["2024-12-31", "2023-12-31", "2022-12-31"]), ...years("form15", ["2024-12-31", "2023-12-31", "2022-12-31"])];

describe("CL-2 checkDocumentSet", () => {
  it("3개 사업연도 + 평가기준일 재무상태표 → finding·차단 없음", () => {
    expect(checkDocumentSet(three, [corp("2025-03-20"), bsDoc("2025-03-20")])).toEqual({ findings: [], blockers: [] });
  });
  it("D-12 — 평가기준일 재무상태표 없음 → 차단 · 기준일 대조는 첫 화면 평가기준일로 buildFragment가 한다(계획 v3 §3.3 ⑦)", () => {
    expect(checkDocumentSet(three, [corp("2025-03-20")]).blockers).toHaveLength(1);
    expect(checkDocumentSet(three, [corp("2025-03-20"), bsDoc("2024-12-31")]).blockers).toEqual([]);
  });
  it("D-14 — 책임준비금 계정 → 차단", () => {
    expect(checkDocumentSet(three, [corp("2025-03-20"), bsDoc("2025-03-20", ["보험계약 책임준비금"])]).blockers[0]).toContain("보험업");
  });
  it("사업연도 2개뿐 · 같은 문서 두 번 → finding", () => {
    const docs = [...years("form3", ["2024-12-31", "2023-12-31"]), ...years("form15", ["2024-12-31", "2023-12-31", "2022-12-31", "2022-12-31"])];
    const kinds = checkDocumentSet(docs, [corp("2025-03-20"), bsDoc("2025-03-20")]).findings.map((f) => f.id);
    expect(kinds).toEqual(["duplicate_document:form15:2022-12-31", "missing_fiscal_year:form3"]);
  });
});

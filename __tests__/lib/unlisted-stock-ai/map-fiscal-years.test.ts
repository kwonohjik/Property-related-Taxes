/**
 * PR-3a — 제6쪽 순손익 기계 매핑(map-fiscal-years.ts) · 서식 칸값 → 매핑 → 칸별 anchor(계획 PR-3 정정: 해답 입력 anchor로는 매핑 결함을 못 잡는다).
 * 입력 = 사례 K 추출 결과 모양(`_case-k-income.fixture`) · 기대 = 사례 K 해답 칸값(`unlisted-case-k.fixture` — PR-0a 기준선이 쓰는 그 값).
 */
import { describe, it, expect } from "vitest";
import { mapFiscalYears } from "@/lib/unlisted-stock-ai/map-fiscal-years";
import { needsJ4, type FyAmountField } from "@/lib/unlisted-stock-ai/mapping-dictionary";
import type { PendingItem } from "@/lib/unlisted-stock-ai/pending";
import { caseKIncomeBundle, a, form3, form15 } from "./_case-k-income.fixture";
import { caseK } from "@/__tests__/tax-engine/_helpers/unlisted-case-k.fixture";

const EVAL = "2025-03-20";
const answer = (i: number) => {
  const { fiscalYearLabel: _l, fiscalYearEndDate: _e, fiscalYearStartDate: _s, ...amounts } = caseK().fiscalYears[i];
  return amounts as Partial<Record<FyAmountField, number>>;
};
const byAccount = (pending: PendingItem[], end: string, code: string, account: string) =>
  pending.find((p) => p.code === code && p.fiscalYearEnd === end && p.account === account);

describe("MF-1 사례 K — 기계 매핑 + 교재가 고른 답 = 해답 칸값", () => {
  const m = mapFiscalYears(caseKIncomeBundle(), EVAL);

  it("사업연도 = 평가기준일 전 최근 3개 · 종료일 최신순", () => {
    expect(m.years.map((y) => y?.fiscalYearEnd)).toEqual(["2024-12-31", "2023-12-31", "2022-12-31"]);
    expect(m.blockers).toEqual([]);
  });

  // 교재 해답이 고른 답: 잡손실 → ⑩ · 2022 세금과공과금 → ⑬(D-15) · 유보 처분 접대비 → ⑯(J-13 §25)
  const TEXTBOOK_ANSWERS: Record<string, [code: string, account: string, field: FyAmountField][]> = {
    "2024-12-31": [["J-4", "잡손실", "subFines"]],
    "2023-12-31": [["J-4", "잡손실", "subFines"], ["J-13", "접대비", "subEntertainmentExcess"]],
    "2022-12-31": [["J-4", "잡손실", "subFines"], ["J-4", "세금과공과금", "subWithholdingPenalty"], ["J-13", "접대비", "subEntertainmentExcess"]],
  };

  it.each([0, 1, 2])("연도 %i — 기계 값 + 답 = 해답 ①~㉒", (i) => {
    const y = m.years[i]!;
    const merged: Partial<Record<FyAmountField, number>> = { ...y.values };
    for (const [code, account, field] of TEXTBOOK_ANSWERS[y.fiscalYearEnd]) {
      const p = byAccount(m.pending, y.fiscalYearEnd, code, account);
      expect(p?.amount, `${code} ${account}`).toBeTypeOf("number");
      merged[field] = (merged[field] ?? 0) + p!.amount!;
    }
    expect(merged).toEqual(answer(i));
  });

  it("P-8 — 2022 ⑧ = 21 + 41 = 596,112,288 (18 + 45면 596,113,188 — 45는 인쇄 오기)", () => {
    expect(m.years[2]!.values.subCorporateTax).toBe(596_112_288);
    expect(m.years[2]!.sources.subCorporateTax!.map((s) => s.path)).toEqual(["codes.21", "codes.41"]);
  });

  it("P-4 — 「업무용승용차」 손금산입 측 → ⑤ 4,265,934 · 손금불산입 측 → ⑱ 39,911,926", () => {
    expect(m.years[2]!.values.addCarriedCarPayment).toBe(4_265_934);
    expect(m.years[2]!.values.subNonBusinessCarExpenses).toBe(39_911_926);
  });

  it("「법인세등」은 어느 칸에도·질문에도 없다 · ⑨에 코드 17이 들어가지 않는다", () => {
    expect(m.pending.some((p) => p.account === "법인세등")).toBe(false);
    expect(m.years[0]!.sources.subAdditionalTaxes!.every((s) => s.docKey.startsWith("misc_notes"))).toBe(true);
  });

  it("D-18 — J-4는 문서로 답이 정해지지 않는 행만: 손금산입 측·유보 일시적 차이 과목은 묻지 않는다 (사례 K 42 → 6건)", () => {
    expect(m.pending.filter((p) => p.code === "J-4").map((p) => `${p.fiscalYearEnd?.slice(0, 4)} ${p.account} ${p.disposition}`)).toEqual([
      "2024 잡손실 기타사외유출",
      "2024 연차수당 기타사외유출",
      "2023 잡손실 기타사외유출",
      "2023 재고자산평가충당금 기타사외유출",
      "2022 세금과공과금 기타사외유출",
      "2022 잡손실 기타사외유출",
    ]);
  });

  it("D-18 — 서식으로 판정할 수 없는 J-9·J-10·J-15는 전체 1회(하단 묶음) · J-9에 손금산입 감가상각 행을 참고로", () => {
    const outside = m.pending.filter((p) => p.outsideDocuments);
    expect(outside.map((p) => p.code)).toEqual(["J-9", "J-10", "J-15"]);
    expect(outside.every((p) => p.fiscalYearEnd === undefined)).toBe(true);
    expect(outside[0].related).toEqual([
      { label: "2024 제15호 감가상각비(손금산입·익금불산입)", amount: 122_030_499 },
    ]);
  });
});

describe("MF-2 분기", () => {
  const base = (codes: Record<string, ReturnType<typeof a>>) => [
    form3("2024-01-01", "2024-12-31", 1, { "06": a(1_000, 1), "21": a(100, 1), ...codes }),
    form15("2024-01-01", "2024-12-31", 2, []),
  ];

  it("07 ≠ 0 → ⑧ 칸을 비우고 J-14 (41은 더한다)", () => {
    const m = mapFiscalYears(base({ "07": a(50, 1), "41": a(7, 1) }), EVAL);
    expect(m.years[0]!.values.subCorporateTax).toBe(7);
    expect(m.pending.find((p) => p.code === "J-14")).toMatchObject({ fiscalYearEnd: "2024-12-31", amount: 100 });
  });
  it("29 또는 63 ≠ 0 → 차단 · 61·62는 ⑧에 더한다", () => {
    expect(mapFiscalYears(base({ "29": a(5, 1) }), EVAL).blockers).toHaveLength(1);
    expect(mapFiscalYears(base({ "63": a(5, 1) }), EVAL).blockers).toHaveLength(1);
    expect(mapFiscalYears(base({ "61": a(3, 1), "62": a(4, 1) }), EVAL).years[0]!.values.subCorporateTax).toBe(107);
  });
  it("⑧ 출처 quote가 인쇄 오기면 ⑧ 칸 전체를 비우고 J-12", () => {
    const m = mapFiscalYears(base({ "41": a(9_900_000, 1, "99,00,000") }), EVAL);
    expect(m.years[0]!.values.subCorporateTax).toBeUndefined();
    expect(m.pending.find((p) => p.code === "J-12")).toMatchObject({ field: "subCorporateTax", quote: "99,00,000" });
  });
  it("평가기준일 이후에 끝난 사업연도는 쓰지 않는다 · 2개뿐이면 마지막 자리 null · 기타사항 없으면 ⑨ missing_amount", () => {
    const docs = [
      form3("2025-01-01", "2025-12-31", 1, { "06": a(1, 1) }),
      form3("2024-01-01", "2024-12-31", 2, { "06": a(2, 2) }),
      form3("2023-01-01", "2023-12-31", 3, { "06": a(3, 3) }),
    ];
    const m = mapFiscalYears(docs, EVAL);
    expect(m.years.map((y) => y?.fiscalYearEnd ?? null)).toEqual(["2024-12-31", "2023-12-31", null]);
    expect(m.pending.filter((p) => p.code === "missing_amount" && p.field === "subAdditionalTaxes")).toHaveLength(2);
  });
  it("접대비 — 기타사외유출은 바로 ⑯ · 그 밖의 처분은 J-13 · §26 과목은 J-4(⑭ 제안)", () => {
    const docs = [
      form3("2024-01-01", "2024-12-31", 1, { "06": a(1, 1) }),
      form15("2024-01-01", "2024-12-31", 2, [
        { side: "addback", account: "기업업무추진비", amount: a(10, 2), disposition: "기타사외유출", code: "500" },
        { side: "addback", account: "기업업무 추진비", amount: a(20, 2), disposition: "상여", code: "100" },
        { side: "addback", account: "임원상여금 한도초과", amount: a(30, 2), disposition: "상여", code: "100" },
      ]),
    ];
    const m = mapFiscalYears(docs, EVAL);
    expect(m.years[0]!.values.subEntertainmentExcess).toBe(10);
    expect(m.pending.filter((p) => p.code === "J-13").map((p) => p.amount)).toEqual([20]);
    expect(m.pending.find((p) => p.code === "J-4")).toMatchObject({ field: "subExcessiveExpenses", amount: 30 });
  });
});

describe("MF-3 needsJ4 (D-18)", () => {
  it.each([
    ["deduction", "잡손실", "기타사외유출", false],
    ["addback", "감가상각비", "유보", false],
    ["addback", "대손충당금", "△유보", false],
    ["addback", "재고자산평가충당금", "기타사외유출", true],
    ["addback", "가지급금인정이자", "유보", true],
    ["addback", "잡손실", "기타사외유출", true],
  ] as const)("%s %s %s → %s", (side, account, disposition, expected) => {
    expect(needsJ4(side, account, disposition)).toBe(expected);
  });
});


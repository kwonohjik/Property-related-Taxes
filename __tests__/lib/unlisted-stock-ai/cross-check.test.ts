/**
 * PR-2a — 결정론 검산(cross-check.ts). 숫자는 평가셋 사례 K(저장소 밖 정답표)에서 옮긴 금액뿐이다(계획 §3.9).
 * 사례 K 정답표 전체를 넣은 probe(2026-12-17)에서 평가셋 자체 검산기의 원본 문제 8건이 모두 나오고 잘못된 경보는 0건이었다 —
 * 그 8건의 유형을 아래에 하나씩 고정한다.
 */
import { describe, it, expect } from "vitest";
import {
  checkBalanceSheet,
  checkDeltaBookVsBs,
  checkForm15RowSums,
  checkForm15VsForm3,
  checkForm3Identities,
  checkForm50eul,
  checkIdentity,
  checkQuotes,
  checkTextLayer,
  runCrossCheck,
} from "@/lib/unlisted-stock-ai/cross-check";
import type {
  BalanceSheetDoc,
  ExtractedDocument,
  Form15Doc,
  Form3Doc,
  Form50eulDoc,
  SourcedAmount,
} from "@/lib/unlisted-stock-ai/document-schemas";

const fmt = (n: number) => (n < 0 ? "△" : "") + Math.abs(n).toLocaleString("en-US");
const a = (n: number, page = 1, quote = fmt(n)): SourcedAmount => ({ amount: n, quote, page });

/** 사례 K 2022 제3호 — 45 인쇄 오기 「9,900,900」(41 = 9,900,000) */
const form3_2022 = (): Form3Doc => ({
  fiscalYearStart: "2022-01-01",
  fiscalYearEnd: "2022-12-31",
  corpName: "㈜가나",
  bizNo: "312-81-******",
  codes: {
    "01": a(2_345_335_690), "02": a(2_138_958_744), "03": a(1_400_232_992), "04": a(3_084_061_442),
    "05": a(9_000_000), "06": a(3_093_061_442), "18": a(586_212_288), "21": a(586_212_288),
    "26": a(155_009_860), "28": a(155_009_860), "38": a(9_900_000), "41": a(9_900_000),
    "45": a(9_900_900), "46": a(441_102_428),
  },
});

describe("CC-1 제3호 내부 등식", () => {
  it("2022 — 45 오기 → 45 = 41 − 44 (차 900) · 그 영향으로 46 (차 900) — 나머지 등식은 맞다", () => {
    const f = checkForm3Identities("form3:2022", form3_2022());
    expect(f.map((x) => [x.message.split(" — ")[0], x.diff])).toEqual([
      ["제3호 46 = (21 − 28 + 29) + 45 + 64", 900],
      ["제3호 45 = 41 − 44", -900],
    ]);
  });
  it("45를 바로 적으면 0건 · 30칸이 비어도 46은 21 − 28 + 29로 계산", () => {
    const d = form3_2022();
    d.codes["45"] = a(9_900_000);
    expect(checkForm3Identities("form3:2022", d)).toEqual([]);
  });
});

const form15 = (deductionRows: number[], deductionTotal: number, addback = 0): Form15Doc => ({
  fiscalYearStart: "2024-01-01",
  fiscalYearEnd: "2024-12-31",
  bizNo: "",
  rows: deductionRows.map((n, i) => ({ side: "deduction", account: `행${i}`, amount: a(n), disposition: "유보", code: "" })),
  totals: { deduction: a(deductionTotal), ...(addback ? { addback: a(addback) } : {}) },
});

describe("CC-2·3 제15호", () => {
  it("CC-2 2024 손금 — 행 합이 합계보다 1,000,000 많다", () => {
    const f = checkForm15RowSums("form15:2024", form15([1_000_765_846, 21_000_000], 1_020_765_846));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ kind: "form15_row_sum", expected: 1_020_765_846, actual: 1_021_765_846, diff: 1_000_000 });
  });
  it("CC-3 합계 = 제3호 02·03 (같으면 0건 · 다르면 그 칸만)", () => {
    const f3: Form3Doc = { ...form3_2022(), codes: { "02": a(1_384_457_282), "03": a(1_020_765_846) } };
    expect(checkForm15VsForm3("f15", form15([], 1_020_765_846, 1_384_457_282), "f3", f3)).toEqual([]);
    const bad = checkForm15VsForm3("f15", form15([], 1_020_765_846, 1_384_457_283), "f3", f3);
    expect(bad.map((x) => x.kind + ":" + x.diff)).toEqual(["form15_vs_form3:1"]);
  });
});

describe("CC-4 제50호(을)", () => {
  const d = (): Form50eulDoc => ({
    periodStart: "2025-01-01",
    baseDate: "2025-03-20",
    bizNo: "",
    rows: [{ account: "감가상각비", opening: a(880_231_536), decrease: a(122_530_499), increase: a(169_339_617), ending: a(927_040_654) }],
    totals: { opening: a(880_231_536), ending: a(927_040_654) },
  });
  it("행 기초 − 감소 + 증가 = 기말 · 합계 = 행 합 → 0건", () => {
    expect(checkForm50eul("f50", d())).toEqual([]);
  });
  it("기말을 1원 틀리면 행 등식과 기말 합계가 같이 걸린다", () => {
    const x = d();
    x.rows[0].ending = a(927_040_655);
    expect(checkForm50eul("f50", x).map((f) => f.kind)).toEqual(["form50eul_row", "form50eul_total"]);
  });
});

const bs = (): BalanceSheetDoc => ({
  baseDate: "2025-03-20",
  corpName: "",
  lines: [
    { section: "asset", account: "매출채권", amount: a(2_986_106_372), isContra: false, isSubtotal: false },
    { section: "asset", account: "대손충당금", amount: a(29_861_058, 1, "(29,861,058)"), isContra: true, isSubtotal: false },
    { section: "asset", account: "건물", amount: a(4_789_670_627), isContra: false, isSubtotal: false },
    { section: "asset", account: "감가상각누계액", amount: a(2_532_771_590), isContra: true, isSubtotal: false },
    { section: "asset", account: "유형자산", amount: a(9_999), isContra: false, isSubtotal: true },
    { section: "liability", account: "미지급금", amount: a(1_000_000_000), isContra: false, isSubtotal: false },
    { section: "equity", account: "자본금", amount: a(4_213_144_351), isContra: false, isSubtotal: false },
  ],
  totals: {
    totalAssets: a(5_213_144_351),
    totalLiabilities: a(1_000_000_000),
    totalEquity: a(4_213_144_351),
    totalLiabilitiesAndEquity: a(5_213_144_351),
  },
});

describe("CC-5·6 재무상태표", () => {
  it("CC-5 차감 계정은 빼고 소계 줄은 건너뛴다 → 0건 · 총계가 어긋나면 자산 합과 대차 둘 다", () => {
    expect(checkBalanceSheet("bs", bs())).toEqual([]);
    const x = bs();
    x.totals.totalAssets = a(5_213_144_352);
    expect(checkBalanceSheet("bs", x).map((f) => f.kind)).toEqual(["bs_section_sum", "bs_balance", "bs_balance"]);
  });
  it("CC-6 평가차이 건물 장부 합 2,237,515,286 vs 재무상태표 건물 순액 2,256,899,037 → mismatch(차 −19,383,751)", () => {
    const delta = {
      realEstateRows: [
        { kind: "building" as const, label: "건물1", acquisitionDate: "", bookAmount: a(1_000_000_000), standardPrice: a(0), mortgageAmount: a(0), acquisitionCost: a(0), accumulatedDepreciation: a(0) },
        { kind: "building" as const, label: "건물2", acquisitionDate: "", bookAmount: a(1_237_515_286), standardPrice: a(0), mortgageAmount: a(0), acquisitionCost: a(0), accumulatedDepreciation: a(0) },
      ],
      securitiesRows: [],
      otherRows: [],
    };
    const x = bs();
    x.lines[3] = { ...x.lines[3], amount: a(2_532_771_590) }; // 4,789,670,627 − 2,532,771,590 = 2,256,899,037
    const f = checkDeltaBookVsBs("delta", delta, "bs", x);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ expected: 2_256_899_037, actual: 2_237_515_286, diff: -19_383_751 });
  });
});

describe("CC-7 법인 동일성", () => {
  const doc = (docKey: string, bizNo: string, corpName = ""): ExtractedDocument =>
    ({ docKey, fileIndex: 0, pages: [1], kind: "form3", data: { ...form3_2022(), bizNo, corpName, codes: {} } }) as ExtractedDocument;
  it("가린 자리(*)는 건너뛴다 · ㈜와 (주)는 같다", () => {
    expect(checkIdentity([doc("a", "312-81-******", "㈜가나"), doc("b", "312-81-12345", "(주) 가나")])).toEqual([]);
  });
  it("312-81- vs 105-86- → 사업자등록번호 불일치 1건 · 법인명 다르면 1건 더", () => {
    const f = checkIdentity([doc("a", "312-81-******", "㈜가나"), doc("b", "105-86-****", "㈜다라")]);
    expect(f.map((x) => x.id)).toEqual(["identity_mismatch:a+b:bizNo", "identity_mismatch:a+b:corpName"]);
  });
});

describe("CC-8 인쇄 근거 대조", () => {
  const doc = (amount: SourcedAmount): ExtractedDocument =>
    ({ docKey: "d", fileIndex: 0, pages: [1], kind: "form3", data: { ...form3_2022(), codes: { "48": amount } } }) as ExtractedDocument;
  it.each([
    ["인쇄 오기 「18,7263,640」 → 읽지 못함", a(187_263_640, 1, "18,7263,640"), ["quote_unparseable"]],
    ["「220,5511,214」 → 읽지 못함", a(2_205_511_214, 1, "220,5511,214"), ["quote_unparseable"]],
    ["괄호 차감 「(29,861,058)」 + 양수 → 맞음", a(29_861_058, 1, "(29,861,058)"), []],
    ["「△12,058,493」 + 음수 → 맞음", a(-12_058_493), []],
    ["빈 칸 + 0 → 맞음", a(0, 1, ""), []],
    ["빈 칸인데 금액 → 근거 없음", a(5, 1, ""), ["amount_without_quote"]],
    ["옮긴 금액이 인쇄와 다름", a(9_900_000, 1, "9,900,900"), ["quote_amount_mismatch"]],
  ])("%s", (_name, amount, kinds) => {
    expect(checkQuotes(doc(amount)).map((f) => f.kind)).toEqual(kinds);
  });
});

describe("CC-9 텍스트 층 대조 — 못 찾으면 info(질문 아님)", () => {
  const doc = { docKey: "bs", fileIndex: 0, pages: [10], kind: "bs_valuation", data: bs() } as ExtractedDocument;
  it("숫자 없는 인쇄(「-」)는 텍스트 대조를 하지 않는다(V-1 실측 오경보)", () => {
    const dash = { docKey: "m", fileIndex: 0, pages: [3], kind: "form3", data: { ...form3_2022(), codes: { "05": a(0, 1, "-") } } } as ExtractedDocument;
    expect(checkTextLayer(dash, () => ({ hasTextLayer: true, text: "1,000 2,000 3,000" }))).toEqual([]);
    expect(checkQuotes(dash)).toEqual([]);
  });
  it("스캔 쪽 → finding 없음 · 텍스트 쪽에서 못 찾은 숫자만 info", () => {
    expect(checkTextLayer(doc, () => ({ hasTextLayer: false, text: "" }))).toEqual([]);
    const text = "2,986,106,372 (29,861,058) 4,789,670,627 2,532,771,590 9,999 1,000,000,000 4,213,144,351 1,000,000,000";
    const f = checkTextLayer(doc, () => ({ hasTextLayer: true, text }));
    expect(f.every((x) => x.severity === "info" && x.kind === "text_layer_not_found")).toBe(true);
    // 총계 5,213,144,351(자산·부채와 자본) 두 칸만 텍스트에 없다 — 굵은 글씨 총계 상황(V-7)
    expect(f.map((x) => x.id.split(":").pop())).toEqual(["totals.totalAssets", "totals.totalLiabilitiesAndEquity"]);
  });
});

describe("CC-10 runCrossCheck — 연도는 추출한 사업연도 종료일로 짝짓는다", () => {
  it("손익계산서 당기순이익 ≠ 같은 연도 제3호 01 → 1건 · 다른 연도 제3호와는 비교하지 않는다", () => {
    const data = form3_2022();
    data.codes["45"] = a(9_900_000); // 오기 없는 제3호 — 내부 등식 0건
    const f3 = { docKey: "f3", fileIndex: 0, pages: [1], kind: "form3", data } as ExtractedDocument;
    const is = (end: string, n: number) =>
      ({ docKey: `is:${end}`, fileIndex: 0, pages: [2], kind: "income_stmt", data: { fiscalYearStart: "", fiscalYearEnd: end, items: { netIncome: a(n) } } }) as ExtractedDocument;
    expect(runCrossCheck([f3, is("2022-12-31", 2_345_335_690)])).toEqual([]);
    expect(runCrossCheck([f3, is("2022-12-31", 2_345_335_691)]).map((x) => x.kind)).toEqual(["income_vs_form3"]);
    expect(runCrossCheck([f3, is("2023-12-31", 1)])).toEqual([]);
  });
});

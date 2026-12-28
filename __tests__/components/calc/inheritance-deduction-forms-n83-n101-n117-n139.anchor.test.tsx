/**
 * 상속공제 서식·화면 문구 4건 (docs/review/inheritance-deduction-2026-12)
 *
 * - N-83: 비거주자(§18 기초공제만)인데 부표3 ⑲~㉒·별지5호·결과 §22 카드에 적용하지 않은 공제가 나왔다.
 * - N-101: 4단계 「적용 예정 상속공제」·신고상태 설명이 비거주자·배우자 단독상속(§21②)에도 일괄공제를 말했다.
 * - N-117: 기초공제 상세의 「§18①」 — 2023.1.1.부터 제18조에는 항이 없다.
 * - N-139: 부표3 ㉚ 0원이 「—」로 찍히고 채무 표의 ②·④ 칸 번호가 없었다(별지 제9호서식 부표 3, 2020.3.13. 개정).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildBuppyo3Data, buildBesshi5Data } from "@/lib/calc/deduction-besshi-data";
import type { Buppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { Buppyo3FormTable } from "@/components/calc/inheritance/deduction-besshi/Buppyo3FormTable";
import { DeductionBesshiPages } from "@/lib/pdf/InheritanceDeductionBesshiPdf";
import { LumpSumDetailCard } from "@/components/calc/results/deduction-breakdown/LumpSumDetailCard";
import { DeductionBreakdownSection } from "@/components/calc/results/deduction-breakdown/DeductionBreakdownSection";
import { InheritanceReviewSummary } from "@/components/calc/inheritance/InheritanceReviewSummary";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { Step4Autos } from "@/components/calc/inheritance/steps";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2026-06-01";
const SPOUSE = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", gender: "female" } as Heir;
const CHILD = { id: "c1", relation: "child", name: "자녀1", birthDate: "1990-01-01", gender: "male" } as Heir;
const ESTATE = [
  { id: "house", category: "real_estate_building", name: "주택", marketValue: 800_000_000 },
  { id: "dep", category: "financial", name: "예금", marketValue: 1_500_000_000 },
] as EstateItem[];

function run(decedentType: "resident" | "non_resident", estateItems = ESTATE): InheritanceTaxResult {
  const heirs = [CHILD];
  return calcInheritanceTax({
    decedentType, deathDate: DEATH, estateItems, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, exemptions: [], preGiftsWithin10Years: [], heirs,
    deductionInput: { heirs, deathDate: DEATH, netFinancialAssets: 1_500_000_000 },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
}

/** react-pdf 엘리먼트 트리의 문자열 조각(함수 컴포넌트는 직접 실행해 펼친다). */
function collectText(node: ReactNode, acc: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return acc;
  if (typeof node === "string" || typeof node === "number") { acc.push(String(node)); return acc; }
  if (Array.isArray(node)) { node.forEach((n) => collectText(n, acc)); return acc; }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") return collectText((el.type as (p: unknown) => ReactNode)(el.props), acc);
    collectText(el.props.children, acc);
  }
  return acc;
}

describe("N-83 — 비거주자 서식·카드에는 적용한 공제(§18 기초공제)만", () => {
  it("부표3 ⑱ 2억 · ⑲~㉒ 없음 · 항목 합 = ㉛", () => {
    const r = run("non_resident");
    const d = buildBuppyo3Data(r, []).deduction;
    expect(r.deductionDetail.totalDeduction).toBe(200_000_000);
    expect(d.basic).toBe(200_000_000);
    expect([d.child, d.minor, d.elderly, d.disabled]).toEqual([null, null, null, null]);
    expect(d.total).toBe(200_000_000);
  });

  it("별지5호는 만들지 않는다 (§22 거주자 전용)", () => {
    expect(buildBesshi5Data(run("non_resident"), ESTATE, [])).toBeNull();
  });

  it("거주자는 그대로 — 자녀공제 5천만·별지5호 ④⑤ 2억 (일괄공제보다 큰 항목별이 아니면 ㉓)", () => {
    const r = run("resident");
    expect(buildBesshi5Data(r, ESTATE, [])).toMatchObject({ capLimit: 200_000_000, deduction: 200_000_000 });
    expect(buildBuppyo3Data(r, []).deduction.lumpSum).toBe(500_000_000);
  });

  it("최대주주 주식이 있어도 비거주자 결과에는 §22 카드를 그리지 않는다", () => {
    const major = [
      ...ESTATE,
      { id: "stk", category: "unlisted_stock", name: "지분", marketValue: 1_000_000_000, isSection22MajorShareholder: true },
    ] as EstateItem[];
    render(<DeductionBreakdownSection result={run("non_resident", major)} estateItems={major} heirs={[CHILD]} deathDate={DEATH} />);
    expect(screen.queryByText("금융재산 공제 (§22)")).toBeNull();
    cleanup();
    render(<DeductionBreakdownSection result={run("resident", major)} estateItems={major} heirs={[CHILD]} deathDate={DEATH} />);
    expect(screen.getByText("금융재산 공제 (§22)")).toBeTruthy();
  });
});

const NONE = { value: 0, reason: "", breakdown: [], isApplicable: false };
const AUTOS: Step4Autos = {
  spouse: NONE,
  netFin: { ...NONE, value: 100_000_000, isApplicable: true },
  cohabit: { ...NONE, securedDebt: 0 },
  farming: NONE,
  legatee: NONE,
};
const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM, deathDate: DEATH, heirs: [SPOUSE, CHILD], ...over,
});
/** 「적용 예정 상속공제」 칩 글자 */
function chips(over: Partial<FormState>): string {
  render(<InheritanceReviewSummary form={form(over)} autos={AUTOS} />);
  const text = screen.getByText("적용 예정 상속공제").nextElementSibling!.textContent ?? "";
  cleanup();
  return text;
}

describe("N-101 — 적용 예정 공제 칩", () => {
  it("거주자 배우자+자녀는 그대로", () => {
    expect(chips({})).toBe("일괄공제 / 기초+인적(큰 금액)배우자공제금융재산공제(자동)");
  });

  it("비거주자 — 기초공제만 (배우자·금융·동거주택·영농 칩 없음)", () => {
    const text = chips({
      decedentType: "non_resident", cohabitDirectAmount: "100,000,000", farmingAssetValue: "100,000,000",
      casualtyLossEnabled: true,
    });
    expect(text).toBe("기초공제(비거주자 §18)");
  });

  it("배우자 단독상속 — 일괄공제 대신 기초+인적 (무신고·2019년 기한후신고 포함)", () => {
    for (const over of [
      {},
      { isUnfiled: true, isFiledOnTime: false },
      { deathDate: "2018-06-01", isFiledOnTime: false, lateFilingDate: "2019-05-01" },
    ] as Partial<FormState>[]) {
      const text = chips({ heirs: [SPOUSE], ...over });
      expect(text).toContain("기초+인적공제(배우자 단독 §21②)");
      expect(text).not.toContain("일괄공제");
      expect(text).toContain("배우자공제");
    }
  });
});

/** 4단계 신고상태 선택지 설명까지의 화면 글자 */
function step4Text(over: Partial<FormState>): string {
  const { container } = render(<Step4 form={form(over)} set={() => {}} autos={AUTOS} />);
  const text = container.textContent ?? "";
  cleanup();
  return text;
}

describe("N-101 — 신고상태 선택지의 일괄공제 안내", () => {
  const LATE = { deathDate: "2018-06-01", isFiledOnTime: false, lateFilingDate: "2019-05-01" } as const;

  it("거주자 배우자+자녀는 그대로", () => {
    const text = step4Text(LATE);
    expect(text).toContain("신고세액공제 미적용 · 일괄공제 5억 고정 (§21① 단서) · 무신고가산세");
    expect(text).toContain("일괄공제는 「기초공제 + 인적공제」와 5억원 중 큰 금액");
  });

  it.each([
    ["비거주자", { decedentType: "non_resident" as const }, "일괄공제 없음 (비거주자는 기초공제만)"],
    ["배우자 단독", { heirs: [SPOUSE] }, "일괄공제 없음 (배우자 단독상속 §21②)"],
  ])("%s — 세 선택지 모두 일괄공제 없음", (_, over, note) => {
    const text = step4Text({ ...LATE, ...over });
    expect(text.split(note).length - 1).toBe(3);
    expect(text).not.toContain("일괄공제 5억 고정");
    expect(text).not.toContain("5억원 중 큰 금액");
  });
});

describe("N-117 — 기초공제 조문 표기", () => {
  it("2023.1.1.부터 §18에는 항이 없다", () => {
    const detail = run("non_resident").deductionDetail.lumpSumComparisonDetail;
    const { container } = render(<LumpSumDetailCard detail={detail} triggerLabel="기초공제 (§18)" triggerValue="0" />);
    fireEvent.click(container.querySelector("button")!);
    expect(container.textContent).toContain("기초공제 (§18)");
    expect(container.textContent).not.toContain("§18①");
  });
});

describe("N-139 — 부표3 ㉚ 0원과 채무 표 칸 번호 (화면·PDF)", () => {
  const data = (ceiling: number | null): Buppyo3Data => {
    const base = buildBuppyo3Data(run("resident"), []);
    return { ...base, deduction: { ...base.deduction, ceiling } };
  };
  const HEADS = ["② 차입기간", "채권자", "④ 주민등록번호(사업자등록번호)", "발생연월일", "종료(예정)연월일", "③ 성명(상호)", "⑤ 주소(소재지)"];

  it("화면 — ㉚ 0은 「0」, 산정값이 없을 때만 「—」", () => {
    render(<Buppyo3FormTable data={data(0)} />);
    expect(screen.getByTestId("bp3-㉚").textContent).toBe("0");
    const heads = screen.getAllByRole("columnheader").map((h) => h.textContent);
    for (const h of HEADS) expect(heads).toContain(h);
    cleanup();
    render(<Buppyo3FormTable data={data(null)} />);
    expect(screen.getByTestId("bp3-㉚").textContent).toBe("—");
  });

  it("PDF — 같은 칸", () => {
    const text = collectText(<DeductionBesshiPages bp3={data(0)} b5={null} b1={null} />);
    const at = text.findIndex((t) => t.includes("㉚"));
    // 번호 행의 금액 칸은 공백 1자 다음이 금액이다(아래 테스트)
    expect(text[at + 2]).toBe("0");
    // ④는 좁은 칸이라 줄을 나눠 적는다
    for (const h of HEADS) expect(text.map((x) => x.replace("\n", ""))).toContain(h);
  });

  // 번호 글리프는 대체 글꼴이라 그 칸의 글자 기준선이 1.69pt 낮다 — 금액 칸에도 그 글꼴의 공백을 둬 맞춘다.
  // 시험 글꼴은 세 family의 치수가 같아 위치 차이는 재현되지 않으므로 칸 구성을 고정한다.
  it("PDF — 계 ⑦·⑫·⑰과 라. 상속공제 ⑱~㉛의 금액 칸은 번호 글꼴의 공백을 앞에 둔다", () => {
    const text = collectText(<DeductionBesshiPages bp3={data(0)} b5={null} b1={null} />);
    const next = text.flatMap((t, i) => (/^(\[[^\]]*\] )?[⑦⑫⑰⑱⑲⑳㉑-㉛] /.test(t) ? [text[i + 1]] : []));
    expect(next).toEqual(Array(17).fill(" "));
  });
});

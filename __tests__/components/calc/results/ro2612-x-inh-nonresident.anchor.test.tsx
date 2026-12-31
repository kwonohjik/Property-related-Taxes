/**
 * RO2612 X-inh — 상속 결과 화면 고지 anchor.
 *  (1) 비거주자: 가업상속공제(§18의2①)·영농상속공제(§18의3①)는 「거주자의 사망으로」 상속이 개시된 경우만
 *      적용 — 입력이 있어도 카드가 빠지는 이유를 한 줄로 고지한다(KoreanLaw 원문, 시행 20260102).
 *  (2) 상속인별 집계표: §29·§30 세액공제를 상속인별로 배부하지 않아 ⑭·⑮ 합계 ≠ 결정세액일 때 고지.
 */
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  InheritanceTaxInput,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { DeductionBreakdownSection } from "@/components/calc/results/deduction-breakdown/DeductionBreakdownSection";
import { HeirAllocationSummaryTable } from "@/components/calc/results/HeirAllocationSummaryTable";
import { DebtAllocationResultCard } from "@/components/calc/results/DebtAllocationResultCard";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import type { DebtItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isValidElement, type ReactElement, type ReactNode } from "react";

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const show = (c: any, props: any) => renderToStaticMarkup(createElement(c, props));

const DEATH = "2024-03-01"; // §18의2·§18의3 시행(2023.1.1.) 이후
const HEIRS: Heir[] = [
  { id: "s", relation: "spouse" },
  { id: "c", relation: "child" },
];

function input(decedentType: "resident" | "non_resident", over: Partial<InheritanceTaxInput> = {}): InheritanceTaxInput {
  return {
    decedentType,
    deathDate: DEATH,
    estateItems: [{ id: "e1", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    heirs: HEIRS,
    deductionInput: { heirs: HEIRS, decedentType },
    creditInput: { priorGifts: [], isFiledOnTime: true },
    isGenerationSkip: false,
    ...over,
  } as InheritanceTaxInput;
}

describe("비거주자 — 가업·영농상속공제 배제 사유 고지", () => {
  const withBiz = (t: "resident" | "non_resident") =>
    calcInheritanceTax(
      input(t, { deductionInput: { heirs: HEIRS, decedentType: t, familyBusinessDirectAmount: 1_000_000_000 } } as Partial<InheritanceTaxInput>),
    );

  it("비거주자 + 가업 입력 → 카드 대신 §18의2①·§18의3① 「거주자의 사망」 사유 한 줄", () => {
    const r = withBiz("non_resident");
    expect(r.deductionDetail.familyBusinessDeduction).toBe(0);
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: HEIRS, deathDate: DEATH }));
    expect(s).toContain("비거주자 — 가업상속공제(§18의2①)·영농상속공제(§18의3①)는 거주자의 사망으로 개시된 상속에만 적용");
  });

  it("2023.1.1. 전 상속개시는 구 §18②1호·2호 인용 (§18의2·§18의3 분리 전)", () => {
    const r = withBiz("non_resident");
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: HEIRS, deathDate: "2022-06-01" }));
    expect(s).toContain("가업상속공제(구 §18②1호)·영농상속공제(구 §18②2호)는 거주자의 사망으로 개시된 상속에만 적용");
  });

  it("비거주자라도 가업·영농 입력이 없으면 고지하지 않는다", () => {
    const r = calcInheritanceTax(input("non_resident"));
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: HEIRS, deathDate: DEATH }));
    expect(s).not.toContain("§18의2①");
  });

  it("거주자는 고지 없이 가업 카드", () => {
    const r = withBiz("resident");
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: HEIRS, deathDate: DEATH }));
    expect(s).toContain("가업상속 공제 (§18의2)");
    expect(s).not.toContain("거주자의 사망으로 개시된 상속에만");
  });
});

describe("상속인별 집계표 — §29·§30 납부비율 안분 고지", () => {
  const creditInput = { priorGifts: [], isFiledOnTime: true, foreignTaxPaid: 50_000_000, foreignInheritanceTaxBase: 1_000_000_000 };

  it("외국납부세액공제가 있으면 납부비율 안분·해석례 없음(확인 필요)을 고지 — 종전 미배부 고지는 없다", () => {
    const r = calcInheritanceTax(input("resident", { creditInput }));
    const html = show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS });
    expect(html).toContain('data-testid="heir-summary-other-credit-note"');
    expect(html).not.toContain("heir-summary-unallocated-credit-note");
    const s = txt(html);
    expect(s).toContain("납부비율(상증령 §3①)로 안분해 ⑬에서 뺐습니다");
    expect(s).toContain("직접 정한 해석례는 없습니다(확인 필요)");
  });

  it("옛 이력(안분 echo 없음)은 종전 미배부 고지(미반영 금액·결정세액) 유지", () => {
    const r0 = calcInheritanceTax(input("resident", { creditInput }));
    const ha = r0.heirAllocationResult!;
    const perHeir = Object.fromEntries(
      Object.entries(ha.perHeir).map(([id, h]) => [id, { ...h, otherCreditShare: undefined }]),
    );
    const r = { ...r0, heirAllocationResult: { ...ha, perHeir, otherCreditTotal: undefined } };
    const html = show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS });
    expect(html).toContain('data-testid="heir-summary-unallocated-credit-note"');
    expect(html).not.toContain("heir-summary-other-credit-note");
    const s = txt(html);
    expect(s).toContain(`${r.creditDetail!.foreignTaxCredit.toLocaleString()}원`);
    expect(s).toContain(`결정세액 ${r.finalTax.toLocaleString()}원`);
  });

  it("공제가 없으면 고지 없음", () => {
    const r = calcInheritanceTax(input("resident"));
    const html = show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS });
    expect(html).not.toContain("heir-summary-unallocated-credit-note");
    expect(html).not.toContain("heir-summary-other-credit-note");
  });
});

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

describe("상속인별 집계표 산출 근거 — 상속인별 배부는 §3의2①·상증령 §3① (RO2612 X-inh 리뷰)", () => {
  const r = calcInheritanceTax(input("resident"));

  it("화면: 영리법인이 없으면 §3의2①·상증령 §3①만, §3의2②는 없다", () => {
    const s = txt(show(HeirAllocationSummaryTable, { result: r, heirs: HEIRS }));
    expect(s).toContain("산출 근거: §3의2① ↗ §27 ↗ §28 ↗ 상증령 §3① ↗");
    expect(s).not.toContain("§3의2②");
  });

  it("화면: 영리법인 열이 있으면 §3의2②를 함께 적는다", () => {
    const heirs: Heir[] = [...HEIRS, { id: "k", relation: "corporate" }];
    expect(buildSummaryTable(r, heirs).hasCorporate).toBe(true);
    const s = txt(show(HeirAllocationSummaryTable, { result: r, heirs }));
    expect(s).toContain("§3의2① ↗ §3의2② ↗ §27");
  });

  it("PDF footer: 같은 근거(영리법인 없음 → ② 생략)", () => {
    const t = collectText(createElement(InheritanceHeirAllocationSection, { result: r, heirs: HEIRS })).join("");
    expect(t).toContain("산출 근거: 상증법 §3의2①·§27·§28 · 상증령 §3① · 집행기준 19-17-1");
    const tc = collectText(
      createElement(InheritanceHeirAllocationSection, { result: r, heirs: [...HEIRS, { id: "k", relation: "corporate" }] }),
    ).join("");
    expect(tc).toContain("산출 근거: 상증법 §3의2①·②·§27·§28");
  });
});

describe("채무 협의분할 카드 ③ — 비거주자는 §14② 공제분만 (집계표 ㉡와 일치)", () => {
  const DEBTS: DebtItem[] = [
    { id: "d1", category: "personal", name: "사적채무", amount: 100_000_000, heirAllocations: [{ heirId: "c", amount: 100_000_000 }] },
    { id: "d2", category: "tax", name: "공과금", amount: 2_000_000, heirAllocations: [{ heirId: "c", amount: 2_000_000 }] },
    { id: "d3", category: "funeral", name: "장례비", amount: 8_000_000, heirAllocations: [{ heirId: "c", amount: 8_000_000 }] },
  ];
  const card = (t: "resident" | "non_resident") => {
    const r = calcInheritanceTax(input(t, { debtItems: DEBTS }));
    const html = show(DebtAllocationResultCard, {
      debtItems: DEBTS, heirAllocationResult: r.heirAllocationResult, heirs: HEIRS, decedentType: t,
    });
    return { r, s: txt(html) };
  };
  const shareRow = (s: string) => s.slice(s.indexOf("③ 상속인별 채무·공과·장례비 분담"));

  it("비거주자: 자녀 행·합계 행 = 공과금 2,000,000뿐 — 집계표 ㉡ 공과금·채무·장례비와 같다", () => {
    const { r, s } = card("non_resident");
    const sec = shareRow(s);
    expect(sec).not.toContain("100,000,000");
    expect(sec).not.toContain("8,000,000");
    expect(sec).toContain("비거주자는 §14②로 공제되는 공과금·국내사업장 장부채무만 싣습니다");
    const rows = buildSummaryTable(r, HEIRS).rows;
    const row = (id: string) => rows.find((x) => x.rowId === id)!;
    expect(row("row-b-debt-publiccharge").perHeir.c).toBe(2_000_000);
    expect(row("row-b-debt-principal").perHeir.c ?? 0).toBe(0);
    expect(row("row-b-debt-funeral").perHeir.c ?? 0).toBe(0);
    // 배우자 행 전부 - · 자녀 행 - | 2,000,000 | - | - | 2,000,000 · 합계 행 0 | 2,000,000 | 0 | 0 | 2,000,000 (픽스처 상속인 이름 없음)
    expect(sec).toContain("합계 - - - - - - 2,000,000 - - 2,000,000 합계 0 2,000,000 0 0 2,000,000");
  });

  it("거주자: 입력값 그대로(장례비는 한도 적용 전)", () => {
    const { s } = card("resident");
    const sec = shareRow(s);
    expect(sec).toContain("합계 0 2,000,000 100,000,000 8,000,000 110,000,000");
    expect(sec).toContain("장례비는 한도 적용 전 입력값 기준.");
  });
});

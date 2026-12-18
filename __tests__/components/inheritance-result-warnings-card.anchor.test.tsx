/**
 * @vitest-environment jsdom
 *
 * 상속 결과 화면 「주의 사항」 복원(C안) + 별건 2건 anchor (2026-12-18).
 *
 * | # | 주장 |
 * |---|---|
 * | W-1 | 담보채무 §14 자동 공제 ON이면 「부채 명세에 입력해야 공제」 안내를 내지 않는다 — 그 말대로 입력하면 이중 공제(실측: 차감 1.55억 → 3.05억) |
 * | W-2 | 「주의 사항」 목록 = result.warnings − (재산 평가 경고 · 징수유예 고지[징수유예 > 0]) — 동거 10년 미달 경고는 남긴다(카드에 연수·확인 안내 없음) |
 * | W-3 | 결과 화면: 모든 result.warnings 문구가 화면 어딘가에 있다(가드 — 담보·동거 픽스처) · 남은 것은 「주의 사항」에 · 없으면 카드·인쇄 항목 없음 |
 * | W-4 | 옛 전역 세대생략 입력(:332 배부표 생략 경고) — 화면 「주의 사항」·PDF에 나온다 |
 * | W-5 | 동거 10년 미달 입력 안내 — 「이 상속인의 동거주택 지분은 … 제외」+ 상속인마다 따로 판정 · 「자동 배제되지 않으며」 없음 |
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { render, screen, cleanup, renderHook } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import { CohabitRequirementBlock } from "@/components/calc/inheritance/CohabitRequirementBlock";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { COLLATERAL_DEBT_NOTICE } from "@/lib/tax-engine/property-valuation";
import { inheritanceResidualWarnings } from "@/lib/calc/inheritance-result-warnings";
import type { InheritanceTaxInput, InheritanceTaxResult, EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const DEATH = "2024-03-01";
const SPOUSE: Heir = { id: "s1", relation: "spouse", name: "배우자", birthDate: "1950-01-01", isHeir: true } as Heir;
const CHILD: Heir = { id: "c1", relation: "child", name: "장남", birthDate: "1980-01-01", isHeir: true } as Heir;
const COHAB_CHILD: Heir = { ...CHILD, isCohabitant: true, cohabitStartDate: "2018-01-01" } as Heir;

function run(items: EstateItem[], heirs: Heir[], extra: Partial<InheritanceTaxInput> = {}, dedExtra: Record<string, unknown> = {}): InheritanceTaxResult {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, heirs,
    preGiftsWithin10Years: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs, deathDate: DEATH, ...dedExtra },
    creditInput: { isFiledOnTime: true },
    ...extra,
  } as InheritanceTaxInput);
}
// 동거주택 지정 + 장남 100% 분배 — 공제는 「공제요건을 충족하는 상속인의 지분 상당액」에만 적용(지분 없으면 share_missing)
const COHAB_HOUSE = [{ id: "e1", category: "real_estate_apartment", name: "주택", marketValue: 800_000_000, isCohabitantHouse: true, heirAllocations: [{ heirId: "c1", amount: 800_000_000 }] } as EstateItem];
const cohabitRun = () => run(COHAB_HOUSE, [SPOUSE, COHAB_CHILD], {}, { cohabitHouseStdPrice: 800_000_000 });
const house = (on: boolean): EstateItem =>
  ({
    id: "e1", category: "real_estate_apartment", name: "주택", marketValue: 2_000_000_000, mortgageAmount: 150_000_000,
    ...(on ? { deductSecuredClaimAsDebt: true } : {}),
  }) as EstateItem;

describe("W-1 담보채무 안내 — §14 자동 공제 ON이면 내지 않는다", () => {
  it("OFF: 안내 있음 · 차감 = 장례비 500만", () => {
    const r = run([house(false)], [SPOUSE, CHILD]);
    expect(r.valuationResults[0].warnings).toContain(COLLATERAL_DEBT_NOTICE);
    expect(r.deductedBeforeAggregation).toBe(5_000_000);
  });

  it("ON: 안내 없음 · 차감 = 500만 + 담보 1.5억(한 번)", () => {
    const r = run([house(true)], [SPOUSE, CHILD]);
    expect(r.valuationResults[0].warnings).not.toContain(COLLATERAL_DEBT_NOTICE);
    expect(r.deductedBeforeAggregation).toBe(155_000_000);
  });

  it("토지·건물(단독주택)도 같은 술어", () => {
    for (const category of ["real_estate_land", "real_estate_building"] as const) {
      const item = { ...house(true), category, standardPrice: 2_000_000_000 } as EstateItem;
      const on = run([item], [SPOUSE, CHILD]);
      const off = run([{ ...item, deductSecuredClaimAsDebt: undefined } as EstateItem], [SPOUSE, CHILD]);
      expect(on.valuationResults[0].warnings, category).not.toContain(COLLATERAL_DEBT_NOTICE);
      expect(off.valuationResults[0].warnings, category).toContain(COLLATERAL_DEBT_NOTICE);
    }
  });
});

const EXTRA = "합성 경고 — 다른 카드에 없는 문구";

describe("W-2 「주의 사항」 목록 술어", () => {
  it("재산 평가 경고는 빼고, 다른 카드에 없는 문구는 남긴다(중복은 한 번)", () => {
    const r = run([house(false)], [SPOUSE, CHILD]);
    expect(r.warnings).toContain(COLLATERAL_DEBT_NOTICE);
    const synthetic = { ...r, warnings: [...r.warnings, EXTRA, EXTRA] };
    expect(inheritanceResidualWarnings(synthetic)).toEqual([EXTRA]);
  });

  it("동거 10년 미달 — 동거주택 카드에 연수·확인 안내가 없으므로 남긴다", () => {
    const r = cohabitRun();
    // 장남 지분이 10년 미달로 빠져 요건 충족 지분 0
    expect(r.deductionDetail.cohabitDeductionDetail!.exclusionReason).toBe("no_qualified_share");
    const w = r.warnings.find((x) => x.startsWith("동거연수 6년"));
    expect(w).toBeDefined();
    expect(inheritanceResidualWarnings(r)).toContain(w);
  });

  it("징수유예 고지 — 징수유예세액 > 0일 때만 뺀다(카드 렌더 술어)", () => {
    const N = "징수유예 고지 문구";
    const r = run([house(false)], [SPOUSE, CHILD]);
    const withDeferral = {
      ...r, warnings: [N], culturalHeritageDeferredTax: 1,
      culturalHeritageDeferralDetail: { notices: [N] },
    } as unknown as InheritanceTaxResult;
    expect(inheritanceResidualWarnings(withDeferral)).toEqual([]);
    expect(inheritanceResidualWarnings({ ...withDeferral, culturalHeritageDeferredTax: 0 })).toEqual([N]);
  });
});

const view = (r: InheritanceTaxResult, heirs: Heir[], items: EstateItem[]) =>
  render(<InheritanceTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={heirs} estateItems={items} deathDate={DEATH} />);

describe("W-3 결과 화면", () => {
  it("모든 result.warnings 문구가 화면 어딘가에 있고, 다른 카드에 없는 것은 「주의 사항」에 있다", () => {
    const items = [house(false)];
    const base = run(items, [SPOUSE, CHILD]);
    const r = { ...base, warnings: [...base.warnings, EXTRA] };
    const { container } = view(r, [SPOUSE, CHILD], items);
    const all = container.textContent ?? "";
    for (const w of r.warnings) expect(all, w).toContain(w);
    const card = screen.getByTestId("inheritance-warnings").textContent ?? "";
    expect(card).toContain(EXTRA);
    expect(card).not.toContain(COLLATERAL_DEBT_NOTICE);
  });

  it("동거 10년 미달 — 경고 문구(동거연수 6년)가 화면에 있다", () => {
    const r = cohabitRun();
    expect(r.warnings.length).toBeGreaterThan(0);
    const { container } = view(r, [SPOUSE, COHAB_CHILD], COHAB_HOUSE);
    for (const w of r.warnings) expect(container.textContent ?? "", w).toContain(w);
    expect(screen.getByTestId("inheritance-warnings").textContent).toContain("동거연수 6년");
  });

  it("남은 경고가 없으면 카드도 인쇄 항목도 없다", () => {
    const items = [house(false)];
    const r = run(items, [SPOUSE, CHILD]);
    expect(inheritanceResidualWarnings(r)).toEqual([]);
    view(r, [SPOUSE, CHILD], items);
    expect(screen.queryByTestId("inheritance-warnings")).toBeNull();
    const { result } = renderHook(() => useInheritanceResultDerived({ result: wire(r), heirs: [SPOUSE, CHILD], estateItems: items, deathDate: DEATH } as never));
    expect(result.current.availablePrintIds.has("warnings")).toBe(false);
    const { result: withExtra } = renderHook(() =>
      useInheritanceResultDerived({ result: wire({ ...r, warnings: [EXTRA] }), heirs: [SPOUSE, CHILD], estateItems: items, deathDate: DEATH } as never),
    );
    expect(withExtra.current.availablePrintIds.has("warnings")).toBe(true);
  });
});

function lines(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) lines(c, out); return out; }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return lines((el.type as (p: unknown) => unknown)(el.props), out);
  const parts = lines(el.props.children, []);
  if (el.type === "TEXT") out.push(parts.join("")); else out.push(...parts);
  return out;
}

describe("W-4 옛 전역 세대생략 입력 — 배부표 생략 경고(:332)가 화면·PDF에 나온다", () => {
  const heirs = [CHILD];
  const items = [
    { id: "g", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000, heirAllocations: [{ heirId: "c1", amount: 3_000_000_000 }] },
  ] as EstateItem[];
  const r = run(items, heirs, { isGenerationSkip: true, generationSkipAssetAmount: 1_000_000_000 } as Partial<InheritanceTaxInput>);
  const W332 = r.warnings.find((w) => w.startsWith("세대생략 할증(§27)이 전역 입력으로 지정되어"));

  it("엔진이 경고를 낸다(픽스처 확인)", () => {
    expect(W332).toBeDefined();
    expect(r.heirAllocationResult).toBeUndefined();
  });

  it("화면 「주의 사항」", () => {
    view(r, heirs, items);
    expect(screen.getByTestId("inheritance-warnings").textContent).toContain(W332!);
  });

  it("PDF — 항목 선택과 무관하게 싣는다", () => {
    const t = lines(ResultPdfDocument({
      taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "2026-12-18",
      resultData: wire(r), inputData: { heirs }, selectedSectionIds: ["tax-summary"],
    } as never));
    expect(t).toContain("주의 사항");
    expect(t).toContain(`※ ${W332}`);
  });
});

describe("W-5 동거 10년 미달 입력 안내", () => {
  it("이 상속인의 지분은 제외 · 상속인마다 따로 판정한다고 안내한다", () => {
    const { container } = render(
      <CohabitRequirementBlock cohabitStartDate="2018-01-01" cohabitReasons={undefined} cohabitExcludedYears={undefined}
        birthDate="1980-01-01" deathDate={DEATH} onChange={() => {}} />,
    );
    const t = container.textContent ?? "";
    expect(t).toContain("이 상속인의 동거주택 지분은 동거주택 상속공제(§23의2①1호)에서 제외됩니다");
    expect(t).toContain("동거주택 지분을 받은 상속인마다 따로 판정합니다");
    expect(t).not.toContain("첫 번째 동거 상속인");
    expect(t).not.toContain("자동 배제되지 않으며");
  });
});

/**
 * 별지2호(영농상속공제신고서)·별지6호(재해손실 공제신고서) 배선 —
 * 폼 → 결과뷰 → 화면 섹션 · 「출력 항목 선택」 → PDF inputData → 「선택 항목 PDF」.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { Page } from "@react-pdf/renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/use-auto-save-calculation", async (original) => ({
  ...(await original<object>()),
  useAutoSaveCalculation: () => ({ savedId: null, status: "idle" }),
}));
vi.mock("@/components/calc/inheritance-tax-save-handler", async (original) => ({
  ...(await original<object>()),
  useRecordCount: () => 0,
}));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));
// 결과뷰는 실제 컴포넌트를 그대로 그리고, 폼이 넘긴 props만 적어 둔다
const viewProps: Record<string, unknown>[] = [];
vi.mock("@/components/calc/results/InheritanceTaxResultView", async (original) => {
  const actual = await original<typeof import("@/components/calc/results/InheritanceTaxResultView")>();
  return {
    ...actual,
    InheritanceTaxResultView: (props: Parameters<typeof actual.InheritanceTaxResultView>[0]) => {
      viewProps.push(props as unknown as Record<string, unknown>);
      return <actual.InheritanceTaxResultView {...props} />;
    },
  };
});

import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  CasualtyLossInput,
  EstateItem,
  FarmingInheritanceInput,
  Heir,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { runInheritanceForm } from "./_inheritance-form-harness";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.mocked(generateResultPdf).mockClear();
  viewProps.length = 0;
});

const DEATH = "2026-05-03";
const C1: Heir = { id: "c1", relation: "child", name: "일", birthDate: "1975-01-01", residentNumber: "750101-1111111" };
const FARMING: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const LAND: EstateItem = {
  id: "land", category: "real_estate_land", name: "밭", marketValue: 500_000_000, farmingCategory: "farmland",
  areaSqm: 1000, estateAddress: { road: "", jibun: "경기도 여주시 가남읍 1-1", pnu: "" },
};
const APT: EstateItem = {
  id: "apt", category: "real_estate_apartment", name: "아파트", marketValue: 1_500_000_000,
  estateAddress: { road: "서울특별시 중구 세종대로 1", jibun: "", pnu: "" },
};
const LOSS: CasualtyLossInput = {
  items: [{ estateItemId: "apt", lossValue: 400_000_000, compensatedValue: 100_000_000 }],
  disasterType: "fire",
  disasterDate: "2026-06-01",
};

const FARM_TITLE = "영농상속공제신고서";
const LOSS_TITLE = "재해손실 공제신고서";
const DEDU_LABEL = "부표3·별지5호·별지1호·별지2호·별지6호의2 (채무·공과·장례·영농·가업·동거주택)";
const LOSS_LABEL = "별지 제6호서식 (재해손실 공제신고서)";

function calc(items: EstateItem[], deduction: Record<string, unknown>) {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: items, preGiftsWithin10Years: [], heirs: [C1],
    deductionInput: { heirs: [C1], deathDate: DEATH, ...deduction },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
}

function walk(node: ReactNode, visit: (el: ReactElement) => void, acc: string[]): void {
  if (node == null || typeof node === "boolean") return;
  if (typeof node === "string" || typeof node === "number") { acc.push(String(node)); return; }
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit, acc)); return; }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    visit(el);
    if (typeof el.type === "function") return walk((el.type as (p: unknown) => ReactNode)(el.props), visit, acc);
    walk(el.props.children, visit, acc);
  }
}

/** 결과뷰에서 항목 하나를 골라 「선택 항목 PDF」를 누르고, 그 인자로 만든 PDF의 글자·쪽 수를 돌려준다 */
async function selectedPdf(label: string) {
  fireEvent.click(screen.getByRole("checkbox", { name: label }));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  await waitFor(() => expect(generateResultPdf).toHaveBeenCalledTimes(1));
  const args = vi.mocked(generateResultPdf).mock.calls[0][0];
  const doc = ResultPdfDocument({
    taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "t",
    resultData: args.resultData, inputData: args.inputData, selectedSectionIds: args.selectedSectionIds,
  });
  let pageCount = 0;
  const text: string[] = [];
  walk(doc, (el) => { if (el.type === Page) pageCount++; }, text);
  return { args, text, pageCount };
}

const view = (result: ReturnType<typeof calc>, items: EstateItem[], farming?: FarmingInheritanceInput) => (
  <InheritanceTaxResultView
    result={result}
    onReset={() => {}}
    onBack={() => {}}
    heirs={[C1]}
    estateItems={items}
    deathDate={DEATH}
    decedentName="망인"
    farmingInput={farming}
  />
);

describe("별지 2호 영농상속공제신고서 — 배선", () => {
  const result = calc([LAND], { farming: FARMING, farmingAssetValue: 500_000_000 });

  it("W1 화면 — 별지2호가 서식 묶음에 실리고 제목·순서가 맞다", () => {
    render(view(result, [LAND], FARMING));
    const root = screen.getByTestId("besshi-forms-root");
    expect(root.querySelector("h3")!.textContent).toContain("·별지2호");
    expect(screen.getByTestId("b2-root").textContent).toContain(FARM_TITLE);
    expect(screen.getByTestId("b2-⑩").textContent).toBe("500,000,000");
  });

  it("W2 「선택 항목 PDF」 — inputData.farming을 싣고 별지2호 1쪽이 더해진다", async () => {
    render(view(result, [LAND], FARMING));
    const on = await selectedPdf(DEDU_LABEL);
    expect(on.args.inputData?.farming).toEqual(FARMING);
    expect(on.text).toContain(FARM_TITLE);
    expect(on.text).toContain("경기도 여주시 가남읍 1-1");
    expect(on.text).toContain("500,000,000");
    cleanup();
    vi.mocked(generateResultPdf).mockClear();
    const plain: EstateItem = { ...LAND, farmingCategory: undefined };
    render(view(calc([plain], {}), [plain]));
    expect(screen.queryByTestId("b2-root")).toBeNull();
    const off = await selectedPdf(DEDU_LABEL);
    expect(off.text).not.toContain(FARM_TITLE);
    expect(off.pageCount).toBe(on.pageCount - 1);
  });

  it("W3 폼이 영농 요건 입력을 결과뷰에 넘긴다", async () => {
    await runInheritanceForm({ deathDate: DEATH, heirs: [C1], estateItems: [LAND], farming: FARMING });
    expect(viewProps.at(-1)?.farmingInput).toEqual(FARMING);
    expect(screen.getByTestId("b2-root")).toBeTruthy();
  });
});

describe("별지 6호 재해손실 공제신고서 — 배선", () => {
  const result = calc([APT], { casualtyLoss: LOSS });

  it("W4 화면·출력 항목 — 공제가 있을 때만 섹션과 선택 항목이 있다", () => {
    render(view(result, [APT]));
    expect(screen.getByTestId("b6c-root").textContent).toContain(LOSS_TITLE);
    expect(screen.getByTestId("b6c-total").textContent).toContain("300,000,000");
    expect(screen.getByRole("checkbox", { name: LOSS_LABEL })).toBeTruthy();
    cleanup();
    render(view(calc([APT], {}), [APT]));
    expect(screen.queryByTestId("b6c-root")).toBeNull();
    expect(screen.queryByRole("checkbox", { name: LOSS_LABEL })).toBeNull();
  });

  it("W5 B6-8 「선택 항목 PDF」 — 고르면 실리고 다른 항목만 고르면 실리지 않는다", async () => {
    render(view(result, [APT]));
    const on = await selectedPdf(LOSS_LABEL);
    expect(on.args.selectedSectionIds).toEqual(["besshi-6-casualty"]);
    expect(on.text).toContain(LOSS_TITLE);
    expect(on.text).toContain("서울특별시 중구 세종대로 1");
    expect(on.text).toContain("300,000,000");
    cleanup();
    vi.mocked(generateResultPdf).mockClear();
    render(view(result, [APT]));
    const off = await selectedPdf(DEDU_LABEL);
    expect(off.text).not.toContain(LOSS_TITLE);
  });
});

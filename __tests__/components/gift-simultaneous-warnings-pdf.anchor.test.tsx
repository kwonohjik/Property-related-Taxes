/**
 * @vitest-environment jsdom
 *
 * 증여 결과 — 경고 중복 표시·동시증여 추가 건 PDF (2026-12-18).
 *
 * | # | 주장 |
 * |---|---|
 * | SW-1 | 건 0 경고는 화면에 「주의 사항」 카드 한 곳에만 — 별지 제10호 주변(신고서 항목 주석)에 다시 나오지 않는다 |
 * | SW-2 | 동시증여 추가 건 신고서 항목 주석(그 건 경고의 유일한 화면 표시)은 같은 문구를 한 번만 그린다(FilingAnnotationList 중복 제거) |
 * | SW-3 | PDF 버튼이 추가 건 결과·라벨을 resultData에 싣는다 · 「동시증여 별지 제10호서식」은 PDF 선택 항목이다 |
 * | SW-4 | PDF: 추가 건 별지10호 쪽(건 머리) + 수증자 합계(화면 합계 카드와 같은 금액) · 미선택이면 없다 |
 * | SW-5 | PDF 「주의 사항」: 추가 건 경고를 건 제목 아래 한 번씩 — 항목 선택과 무관 |
 * | SW-6 | 실제 렌더: 추가 건 쪽·합계·주의 사항이 페이지 글꼴 스택으로 렌더된다 |
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { registerFonts } from "@/lib/pdf/fonts";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftCasePayable } from "@/lib/calc/gift-simultaneous-total";
import type { EstateItem, GiftTaxInput, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => {
  cleanup();
  vi.mocked(generateResultPdf).mockClear();
});

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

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

const APT_STD = "공동주택 기준시가 보충적 평가 — 실거래가 확인 권장";
const input = (items: EstateItem[], donor: "father" | "mother"): GiftTaxInput => ({
  giftDate: "2024-06-01",
  donorRelation: "lineal_ascendant_adult",
  donor,
  giftItems: items,
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
} as GiftTaxInput);

const APTS = [
  { id: "g1", category: "real_estate_apartment", name: "A", standardPrice: 300_000_000 },
  { id: "g2", category: "real_estate_apartment", name: "B", standardPrice: 300_000_000 },
] as EstateItem[];
const CASH = [{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }] as EstateItem[];

const SIM_LABEL = "모로부터 — 600,000,000원 증여";
const SIM_PRINT_LABEL = "동시증여 별지 제10호서식 (건 1..N)";

const count = (text: string, needle: string) => text.split(needle).length - 1;

function renderView(main: GiftTaxResult, items: EstateItem[], sim?: GiftTaxResult[]) {
  return render(
    <GiftTaxResultView
      result={main}
      estateItems={items}
      priorGifts={[]}
      giftDate="2024-06-01"
      mainDonor="father"
      simultaneousResults={sim}
      simultaneousResultLabels={sim ? [SIM_LABEL] : undefined}
      onReset={() => {}}
      onBack={() => {}}
    />,
  );
}

async function clickPdf(label: string) {
  fireEvent.click(screen.getByLabelText(label));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  await waitFor(() => expect(generateResultPdf).toHaveBeenCalledTimes(1));
  return vi.mocked(generateResultPdf).mock.calls[0][0];
}

describe("SW-1·2 화면 — 경고 중복 표시", () => {
  it("SW-1 건 0 경고는 「주의 사항」 한 곳에만(별지 제10호 주석에 없음)", () => {
    const result = calcGiftTax(input(APTS, "father"));
    expect(result.warnings.filter((w) => w === APT_STD)).toHaveLength(2);
    const { container } = renderView(result, APTS);
    expect(container.querySelector('[data-print-id="filing-form-10"]')).not.toBeNull();
    expect(count(container.textContent ?? "", APT_STD)).toBe(1);
    expect(container.querySelector('[data-print-id="warnings"]')?.textContent).toContain(APT_STD);
  });

  it("SW-2 추가 건 신고서 항목 주석은 같은 문구를 한 번", () => {
    const main = calcGiftTax(input(CASH, "father"));
    const sim = calcGiftTax(input(APTS, "mother"));
    expect(main.warnings).not.toContain(APT_STD);
    expect(sim.warnings.filter((w) => w === APT_STD)).toHaveLength(2);
    const { container } = renderView(main, CASH, [sim]);
    const section = container.querySelector('[data-print-id="simultaneous-filing-10"]');
    expect(section).not.toBeNull();
    expect(count(section!.textContent ?? "", APT_STD)).toBe(1);
    expect(count(container.textContent ?? "", APT_STD)).toBe(1);
  });
});

describe("SW-3~5 PDF — 동시증여 추가 건", () => {
  const main = calcGiftTax(input(CASH, "father"));
  const sim = calcGiftTax(input(APTS, "mother"));
  const doc = (resultData: Record<string, unknown>, selected: string[]) =>
    ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "t", resultData: wire(resultData), inputData: { donor: "father", giftItems: CASH }, selectedSectionIds: selected } as never);

  it("SW-3 PDF 버튼이 추가 건 결과·라벨을 resultData에 싣는다", async () => {
    renderView(main, CASH, [sim]);
    const args = await clickPdf(SIM_PRINT_LABEL);
    expect(args.selectedSectionIds).toContain("simultaneous-filing-10");
    expect(args.resultData.simultaneousResults).toEqual([sim]);
    expect(args.resultData.simultaneousResultLabels).toEqual([SIM_LABEL]);
    expect(args.resultData.finalTax).toBe(main.finalTax);
  });

  it("SW-4 추가 건 별지10호 쪽(건 머리) + 수증자 합계 · 미선택이면 없다", () => {
    const rd = { ...main, simultaneousResults: [sim], simultaneousResultLabels: [SIM_LABEL] };
    const head = `동시증여 건 1 — ${SIM_LABEL}`;
    const FF10 = "증여세과세표준신고 및 자진납부계산서";
    const on = lines(doc(rd, ["simultaneous-filing-10"]));
    // 건 머리는 별지 쪽 + 「주의 사항」 묶음 제목(SW-5) 두 곳
    expect(on.filter((t) => t === head)).toHaveLength(2);
    expect(on.filter((t) => t === FF10)).toHaveLength(1);
    expect(on).toContain("수증자 총 납부세액 합계 (상증법 §4의2①)");
    const total = giftCasePayable(main) + giftCasePayable(sim);
    expect(total).toBeGreaterThan(giftCasePayable(main));
    expect(on).toContain(`${total.toLocaleString("ko-KR")}원`);
    expect(on).toContain("건 0 결정세액 (부)");
    expect(on).toContain(`건 1 결정세액 (${SIM_LABEL})`);

    const off = lines(doc(rd, ["tax-summary"]));
    expect(off.filter((t) => t === head)).toHaveLength(1);
    expect(off).not.toContain(FF10);
    expect(off).not.toContain("수증자 총 납부세액 합계 (상증법 §4의2①)");
  });

  it("SW-5 PDF 「주의 사항」 — 추가 건 경고를 건 제목 아래 한 번 · 항목 선택과 무관", () => {
    const rd = { ...main, simultaneousResults: [sim], simultaneousResultLabels: [SIM_LABEL] };
    const out = lines(doc(rd, ["tax-summary"]));
    expect(out).toContain("주의 사항");
    expect(out).toContain(`동시증여 건 1 — ${SIM_LABEL}`);
    expect(out.filter((t) => t === `※ ${APT_STD}`)).toHaveLength(1);
    // 추가 건이 없는 이력 resultData(=건 0 result)에서는 그 묶음이 없다
    const plain = lines(doc({ ...main }, ["tax-summary"]));
    expect(plain).not.toContain(`※ ${APT_STD}`);
  });
});

it("SW-6 실제 렌더 — 추가 건 쪽·합계·주의 사항 PDF가 렌더된다", async () => {
  registerFonts();
  const main = calcGiftTax(input(CASH, "father"));
  const sim = calcGiftTax(input(APTS, "mother"));
  const buf = await renderToBuffer(
    ResultPdfDocument({
      taxType: "gift", taxTypeLabel: "증여세", createdAt: "t",
      resultData: wire({ ...main, simultaneousResults: [sim], simultaneousResultLabels: [SIM_LABEL] }),
      inputData: { donor: "father", giftItems: CASH },
      selectedSectionIds: ["tax-summary", "simultaneous-filing-10"],
    } as never) as never,
  );
  expect(buf.length).toBeGreaterThan(1000);
}, 60_000);

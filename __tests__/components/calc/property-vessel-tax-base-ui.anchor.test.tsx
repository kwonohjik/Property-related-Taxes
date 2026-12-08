/**
 * RO2612 별건 2 후속 — 선박·항공기 과세표준 = 시가표준액(지방세법 §110②) 결과 카드·PDF 표시.
 * ⑦ 결과 카드: 선박·항공기는 「공정시장가액비율 (100%)」 대신 미적용 문구 + §110② 근거 · 건축물은 종전 비율 행 그대로.
 * PDF: 같은 엔진 echo(fairMarketRatioNotApplied)로 「미적용」을 싣는다(JSON 왕복 후).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { PropertyTaxResultView } from "@/components/calc/results/PropertyTaxResultView";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const calc = (i: Record<string, unknown>) =>
  calculatePropertyTax({ targetDate: "2026-06-01", publishedPrice: 1_000_000_000, ...i } as unknown as PropertyTaxInput);

const NOT_APPLIED = "선박·항공기 — 공정시장가액비율 미적용 (과세표준 = 시가표준액)";

/** react-pdf 요소 트리를 펼쳐 Text 하나 = 한 줄로 모은다(ro2612-a2-pdf-rows 패턴). */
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
const pdfLines = (r: unknown) =>
  lines(ResultPdfDocument({
    taxType: "property", taxTypeLabel: "재산세", createdAt: "2026-12-09",
    resultData: JSON.parse(JSON.stringify(r)) as Record<string, unknown>,
  }));
const after = (t: string[], label: string) => { const i = t.indexOf(label); return i < 0 ? undefined : t[i + 1]; };

describe("⑦ 결과 카드 — 과세표준 행", () => {
  it.each([
    ["vessel", {}],
    ["vessel 고급", { vesselType: "luxury" }],
    ["aircraft", {}],
  ] as const)("%s — 비율 미적용 문구 + §110② · 비율(100%) 행 없음", (label, extra) => {
    const objectType = label.startsWith("vessel") ? "vessel" : "aircraft";
    render(<PropertyTaxResultView result={calc({ objectType, ...extra })} />);
    expect(screen.getByText(NOT_APPLIED)).toBeTruthy();
    expect(screen.getByText(`(${PROPERTY.VESSEL_AIRCRAFT_TAX_BASE})`)).toBeTruthy();
    expect(screen.queryByText(/^공정시장가액비율 \(/)).toBeNull();
  });

  it("건축물 — 종전 「공정시장가액비율 (70%)」 행 그대로", () => {
    render(<PropertyTaxResultView result={calc({ objectType: "building", buildingType: "general" })} />);
    expect(screen.getByText("공정시장가액비율 (70%)")).toBeTruthy();
    expect(screen.queryByText(NOT_APPLIED)).toBeNull();
  });
});

describe("PDF 계산 내역 — 공정시장가액비율 행", () => {
  it("선박 — 「미적용 — … (지방세법 §110②)」 · 과세표준 1,000,000,000", () => {
    const t = pdfLines(calc({ objectType: "vessel" }));
    expect(after(t, "공정시장가액비율")).toBe(`미적용 — 선박·항공기 과세표준 = 시가표준액 (${PROPERTY.VESSEL_AIRCRAFT_TAX_BASE})`);
    expect(after(t, "과세표준")).toBe("1,000,000,000");
  });

  it("건축물 — 비율 70% 그대로", () => {
    const t = pdfLines(calc({ objectType: "building", buildingType: "general" }));
    expect(after(t, "공정시장가액비율")).toMatch(/^70/);
  });
});

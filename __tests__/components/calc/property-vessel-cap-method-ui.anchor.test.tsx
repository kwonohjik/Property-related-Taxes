/**
 * RO2612 별건 5 — 선박·항공기 세부담상한 근거 표기(⑤ Step3 · ⑦ 결과 카드).
 * 시행령 §118은 1호 토지·2호 주택 및 건축물만 정한다 → 선박·항공기는 「§118 본문/단서」 대신 「§122 · 계산방법 시행령 명문 없음」.
 * 건축물은 기존 표기를 유지한다(형제 경로 보존).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step3 } from "@/components/calc/property/Step3";
import { INITIAL_FORM, type FormState } from "@/components/calc/property/shared";
import { PropertyTaxResultView } from "@/components/calc/results/PropertyTaxResultView";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

afterEach(cleanup);

const form = (p: Partial<FormState>): FormState => ({ ...INITIAL_FORM, publishedPrice: "1,000,000,000", ...p });
const UNSTATED = "(§122 · 계산방법 시행령 명문 없음)";
const HINT = /선박·항공기는 직전 연도 세액 상당액 계산방법이 지방세법 시행령 §118에 없습니다/;

describe("⑤ Step3 — 라디오 라벨·안내", () => {
  it.each([
    ["선박·direct", { objectType: "vessel", taxCapMode: "direct" }],
    ["항공기·recompute", { objectType: "aircraft", taxCapMode: "recompute" }],
  ] as [string, Partial<FormState>][])("%s — §118 대신 §122 · 명문 없음, 확인 필요 안내", (_, p) => {
    render(<Step3 form={form(p)} onChange={vi.fn()} />);
    expect(screen.getByText(`직전연도 부과세액 직접 입력 ${UNSTATED}`)).toBeTruthy();
    expect(screen.getByText(`직전연도 과세표준으로 재산정 ${UNSTATED}`)).toBeTruthy();
    expect(screen.queryByText(/§118 (단서|본문)\)/)).toBeNull();
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.queryByText("§122·§118")).toBeNull();
  });

  it("선박·direct — 본세 안내가 「선박·항공기 150%」", () => {
    render(<Step3 form={form({ objectType: "vessel", taxCapMode: "direct" })} onChange={vi.fn()} />);
    expect(screen.getByText(/본세 세부담상한\(선박·항공기 150%\)/)).toBeTruthy();
  });

  it.each([
    ["건축물·direct", "direct"],
    ["건축물·recompute", "recompute"],
  ] as [string, "direct" | "recompute"][])("%s — 기존 §118 표기 유지, 안내 없음", (_, mode) => {
    render(<Step3 form={form({ objectType: "building", taxCapMode: mode })} onChange={vi.fn()} />);
    expect(screen.getByText("직전연도 부과세액 직접 입력 (§118 단서)")).toBeTruthy();
    expect(screen.getByText("직전연도 과세표준으로 재산정 (§118 본문)")).toBeTruthy();
    expect(screen.queryByText(HINT)).toBeNull();
  });
});

describe("⑦ 결과 카드 — 직전 세액 행 근거", () => {
  const run = (p: Partial<PropertyTaxInput>) =>
    render(<PropertyTaxResultView result={calculatePropertyTax(p as PropertyTaxInput)} />);

  it("선박 recompute(C-5) — 「재산정 (§122 · 계산방법 시행령 명문 없음)」, §118 본문 없음", () => {
    run({ objectType: "vessel", publishedPrice: 1_000_000_000, taxCapMode: "recompute", previousYearTaxBase: 100_000_000 });
    expect(screen.getByText(/재산정 \(§122 · 계산방법 시행령 명문 없음\)/)).toBeTruthy();
    expect(screen.queryByText(/§118 본문/)).toBeNull();
  });

  it("항공기 direct(A1) — note가 §118 단서 대신 명문 없음", () => {
    run({ objectType: "aircraft", publishedPrice: 10_000_000_000, previousYearTax: 18_000_000 });
    expect(screen.getByText("(§122 · 계산방법 시행령 명문 없음)")).toBeTruthy();
    expect(screen.queryByText("(§118 단서)")).toBeNull();
  });

  it("건축물 recompute(C-2)·direct(C-1) — 기존 §118 표기 유지", () => {
    run({ objectType: "building", publishedPrice: 1_000_000_000, taxCapMode: "recompute", previousYearTaxBase: 100_000_000 });
    expect(screen.getByText(/재산정 \(§118 본문\)/)).toBeTruthy();
    cleanup();
    run({ objectType: "building", publishedPrice: 1_000_000_000, previousYearTax: 300_000 });
    expect(screen.getByText("(§118 단서)")).toBeTruthy();
  });
});

/**
 * @vitest-environment jsdom
 *
 * anchor: 취득세 Step2 「중과 제외 주택 (시행령 §28의2)」 칸 — 실제 Step2로 고른 호가 ④·⑫를 통과해 엔진에 닿는다 (G3)
 *
 * - 유상거래·부담부증여에서만 보인다(④와 같은 술어). 증여면 칸이 없다.
 * - 고르면 요건 안내가 나오고, ④ body에 실린 값이 Zod를 통과한다.
 * - 법인 안내가 「설정에 관계없이 12%」로 끝나지 않고 예외를 알린다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { useEffect, useState } from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Step2 } from "@/components/calc/acquisition/Step2";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { SurchargeFlowDiagram } from "@/components/calc/results/acquisition/SurchargeFlowDiagram";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

let latest: FormState;
function Harness({ initial, isCorporation = false }: { initial: FormState; isCorporation?: boolean }) {
  const [form, setForm] = useState<FormState>(initial);
  useEffect(() => {
    latest = form;
  });
  return (
    <Step2
      form={form}
      set={(k, v) => setForm((f) => ({ ...f, [k]: v }))}
      isHousing
      isCorporation={isCorporation}
      isIndividual={!isCorporation}
    />
  );
}

const BASE: FormState = {
  ...INITIAL_FORM,
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "corporation",
  reportedPrice: "500000000",
  balancePaymentDate: "2026-11-01",
};

describe("Step2 — 중과 제외 주택 (시행령 §28의2)", () => {
  it("매매: 5호를 고르면 요건 안내가 나오고 ④ body가 Zod를 통과한다", () => {
    render(<Harness initial={BASE} isCorporation />);
    const select = screen.getByLabelText("중과 제외 주택 호");
    fireEvent.change(select, { target: { value: "5" } });
    expect(latest.acquiredHouseExclusion).toBe("5");
    expect(screen.getByTestId("acquired-house-exclusion-requirement").textContent).toContain("공공지원민간임대주택");
    const body = buildAcquisitionTaxBody(latest);
    expect(body.acquiredHouseExclusion).toBe("5");
    const parsed = acquisitionTaxInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.acquiredHouseExclusion).toBe("5");
  });

  it("법인 안내가 §28의2 예외를 알린다", () => {
    render(<Harness initial={BASE} isCorporation />);
    expect(screen.getByText(/「중과 제외 주택\(시행령 §28의2\)」에 해당하면 중과하지 않습니다/)).toBeTruthy();
  });

  it("형제: 증여면 칸이 없다", () => {
    render(<Harness initial={{ ...BASE, acquisitionCause: "gift" }} />);
    expect(screen.queryByLabelText("중과 제외 주택 호")).toBeNull();
  });
});

describe("결과 — 중과세율 결정 흐름에 §28의2 단계", () => {
  const input = (x: Partial<AcquisitionTaxInput>) =>
    ({
      propertyType: "housing", acquiredBy: "corporation", acquisitionCause: "purchase", houseCountAfter: 1,
      reportedPrice: 500_000_000, standardValue: 500_000_000, contractDate: "2026-11-01", balancePaymentDate: "2026-11-01",
      ...x,
    }) as AcquisitionTaxInput;
  const row = () => screen.getByText("중과 제외 주택 (§28의2 2~19호)").closest("button")!.textContent ?? "";

  it("5호를 고르면 「배제」", () => {
    render(<SurchargeFlowDiagram result={calcAcquisitionTax(input({ acquiredHouseExclusion: "5" }))} />);
    expect(row()).toContain("배제");
    expect(row()).not.toContain("미해당");
  });

  it("19호(2027.1.1. 신설)를 고르면 2~19호 단계가 「배제」", () => {
    render(<SurchargeFlowDiagram result={calcAcquisitionTax(input({
      acquiredHouseExclusion: "19", contractDate: "2027-01-01", balancePaymentDate: "2027-01-01",
    }))} />);
    expect(row()).toContain("배제");
    expect(row()).not.toContain("미해당");
  });

  it("형제: 고르지 않으면 「미해당」", () => {
    render(<SurchargeFlowDiagram result={calcAcquisitionTax(input({}))} />);
    expect(row()).toContain("미해당");
  });
});


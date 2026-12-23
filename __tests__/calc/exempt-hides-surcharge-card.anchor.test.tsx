/**
 * anchor(⑦) — 전액 비과세 결과에는 「다주택 중과세 판정 상세」 카드를 그리지 않는다(2026-12-23 사용자 결정).
 *
 * 시료: 교재 사례 43(대체주택 §156의2⑤) — 대체주택 2017.4.13. 취득 · 2026.2.23. 3.2억 양도 · 재개발 신축 아파트(원조합원, 기존주택 2001.4.9.)와 2주택.
 * 엔진은 비과세여도 `multiHouseSurchargeDetail`을 싣는다 — 종전 화면은 그 카드(「2주택」·「조정대상지역 해당」)를 비과세 결론 아래에 그렸다.
 *
 * | # | 결과 | 주장 |
 * |---|---|---|
 * | X-1 | 대체주택 선언 → 전액 비과세 | 단건 결과뷰에 카드 없음 |
 * | X-2 | 짝 — 선언 없음 → 과세(2주택) | 단건 결과뷰에 카드 있음 |
 * | X-3 | 자산별 상세(`ValuationDetailCards`) | `isExempt`면 카드 없음 · 아니면 있음 |
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRatesWithHouseEngine, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { ValuationDetailCards } from "@/components/calc/results/transfer/ValuationDetailCards";

afterEach(() => cleanup());

const R = makeMockRatesWithHouseEngine();
const d = (s: string) => new Date(s);
const TITLE = "다주택 중과세 판정 상세";

const CASE43: TransferTaxInput = baseTransferInput({
  transferPrice: 320_000_000,
  transferDate: d("2026-02-23"),
  acquisitionPrice: 250_000_000,
  acquisitionDate: d("2017-04-13"),
  expenses: 20_000_000,
  householdHousingCount: 2,
  residencePeriodMonths: 106,
  isRegulatedArea: true,
  sellingHouseId: "selling",
  houses: [
    { id: "selling", region: "capital", acquisitionDate: d("2017-04-13"), officialPrice: 0, isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false },
    {
      id: "mapo", region: "capital", acquisitionDate: d("2023-04-17"), predecessorHouseAcquisitionDate: d("2001-04-09"),
      officialPrice: 300_000_000, isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false,
    },
  ] as TransferTaxInput["houses"],
});
const REPL = {
  replacementHouse: { businessApprovalDate: d("2015-05-16"), completionDate: d("2023-04-17"), replacementResidenceMonths: 106, willResideNewHouse: true },
};

const viewText = (input: TransferTaxInput) => {
  const r = calculateTransferTax(input, R);
  const text = render(<TransferTaxResultView result={r} formData={undefined as never} onReset={() => {}} onBack={() => {}} />).container.textContent ?? "";
  return { r, text };
};

describe("전액 비과세면 다주택 중과 카드를 그리지 않는다", () => {
  it("X-1 대체주택 특례 비과세 — 카드 없음", () => {
    const { r, text } = viewText({ ...CASE43, ...REPL });
    expect(r.isExempt).toBe(true);
    expect(r.multiHouseSurchargeDetail).toBeDefined(); // 엔진은 싣는다 — 화면이 거른다
    expect(text).toContain("대체주택 특례 비과세");
    expect(text).not.toContain(TITLE);
  });

  it("X-2 짝 — 선언 없음(과세 2주택) — 카드 있음", () => {
    const { r, text } = viewText(CASE43);
    expect(r.isExempt).toBe(false);
    expect(text).toContain(TITLE);
  });

  it("X-3 자산별 상세 — isExempt면 카드 없음, 아니면 있음", () => {
    const r = calculateTransferTax({ ...CASE43, ...REPL }, R);
    const card = (isExempt: boolean) =>
      render(<ValuationDetailCards result={r} transferPrice={320_000_000} isExempt={isExempt} />).container.textContent ?? "";
    expect(card(true)).not.toContain(TITLE);
    cleanup();
    expect(card(false)).toContain(TITLE);
  });
});

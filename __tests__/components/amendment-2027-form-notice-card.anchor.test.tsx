/** 「개정 미반영」 고지 카드 — 입력 단계별 배선(한 화면에 같은 문구는 한 번). 조건은 `__tests__/calc/amendment-2027-form-notices.anchor.test.ts`. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { Step5 } from "@/app/calc/transfer-tax/steps/Step5";
import { Amendment2027NoticeCard } from "@/components/calc/transfer/Amendment2027NoticeCard";
import { amendment2027FormNotices } from "@/lib/calc/amendment-2027-form-notices";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const form = (o: Partial<TransferFormData>, asset: Record<string, unknown> = {}) =>
  ({
    ...createDefaultTransferFormData(),
    contractTotalPrice: "2000000000", isOneHousehold: true, householdHousingCount: "1",
    ...o,
    assets: [{
      ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-12-01", addressJibun: "서울특별시 강남구 역삼동 1",
      regionCode: "1168010100", residenceInputMode: "direct", residencePeriodMonthsAsset: "120", ...asset,
    }],
  }) as unknown as TransferFormData;
const shown = (c: HTMLElement) => [...c.querySelectorAll('[data-testid^="amendment-2027-"]')].map((e) => e.getAttribute("data-testid")!.slice("amendment-2027-".length));
const noop = () => {};

describe("카드", () => {
  it("고른 항목만 leaf 문구 그대로 그린다", () => {
    const f = form({ transferDate: "2027-06-01" });
    const { container } = render(<Amendment2027NoticeCard form={f} ids={["basic_deduction"]} />);
    expect(shown(container)).toEqual(["basic_deduction"]);
    const n = amendment2027FormNotices(f).find((x) => x.id === "basic_deduction")!;
    expect(container.textContent).toContain(n.label);
    expect(container.textContent).toContain(n.text);
  });
  it("해당 항목이 없으면 아무것도 그리지 않는다", () => {
    const { container } = render(<Amendment2027NoticeCard form={form({ transferDate: "2025-06-01" })} ids={["basic_deduction"]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("Step4 · Step5 배선", () => {
  it("Step4 — 1주택 2028년: 거주 관련 항목이 한 번씩", () => {
    const { container } = render(<Step4 form={form({ transferDate: "2028-06-01" })} onChange={noop} />);
    expect(shown(container).sort()).toEqual(["basic_deduction", "capital_area_relocation", "long_residence_deduction"]);
  });
  it.each([["2026-11-30", ["surcharge_relief_2026"], 0], ["2027-06-01", [], 1], ["2029-01-01", [], 0]] as const)("Step4 — 조정대상지역 2주택 %s: 고지 %j · 완화 질문 %i개", (transferDate, notices, questions) => {
    const houses = [{ ...createHouseEntry("h1"), acquisitionDate: "2016-03-01", officialPrice: "900000000" }];
    const { container } = render(<Step4 form={form({ transferDate, householdHousingCount: "2", houses }, { residencePeriodMonthsAsset: "0" })} onChange={noop} />);
    expect(shown(container)).toEqual(notices);
    expect(container.querySelectorAll('[data-testid^="surcharge-relief-"]')).toHaveLength(questions);
  });
  it("Step5 — 토지는 감면 영역, 장기거주 1주택은 기본공제 영역", () => {
    const land = render(<Step5 form={form({ transferDate: "2027-06-01" }, { assetKind: "land" })} onChange={noop} />);
    expect(shown(land.container)).toEqual(["public_rental_land"]);
    cleanup();
    const house = render(<Step5 form={form({ transferDate: "2027-06-01" }, { reductions: [{ type: "rental_97_4", rentalYears: "" }] })} onChange={noop} />);
    expect(shown(house.container)).toEqual(["purchased_rental_apartment", "basic_deduction"]);
  });
  it("2025년 양도에는 어느 단계에도 없다", () => {
    for (const Step of [Step4, Step5]) {
      const { container } = render(<Step form={form({ transferDate: "2025-06-01" })} onChange={noop} />);
      expect(shown(container)).toEqual([]);
      cleanup();
    }
  });
});

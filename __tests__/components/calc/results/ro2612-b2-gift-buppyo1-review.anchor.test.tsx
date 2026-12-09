/**
 * RO2612 B2 리뷰 반영 — 증여 별지 제10호서식 부표1 (결과 화면).
 *
 *   토글 제목 건수: 특례 2-스트림이면 제목이 valuationResults 전체 건수(특례 자산 포함)라
 *     펼친 본문 당기 행 수와 달랐다 → buppyo1CurrentGiftResults(…).length.
 *   가업승계 사업무관자산 비율분: 엔진은 비율분을 일반 스트림(별지10호 ⑰)에 넣고 부표1은 특례 주식 행을
 *     통째로 빼므로 ⑨에 비율분이 없다. 서식상 비율분은 별지 제10호의2서식 부표 2 ⑬ 「증여재산가액 (① - ⑫)」
 *     (한도 안이면 ⑫ = ⑥ 가업자산상당액이라 ⑬ = 비율분, 한도를 넘으면 초과분도 포함)이고, 부표 2 작성방법 7이
 *     이 ⑬을 별지 제10호서식 ⑰에 적게 한다 — 부표1에는 적지 않는다는 확정 안내(정보 톤, 값 불변, RO2612 서식 대조).
 *     별지 제10호서식 작성방법 5 나목은 「⑧ 합계액이 최대 600억원을 초과하는 경우」 조건부라 한도 안 사례 근거로 쓰지 않는다.
 */
import { afterEach } from "vitest";
import { describe } from "vitest";
import { expect } from "vitest";
import { it } from "vitest";
import { vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { GiftTaxValuationFormTable } from "@/components/calc/results/GiftTaxValuationFormTable";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const NOTICE = "buppyo1-fb-nonbusiness-notice";

const base = (giftItems: EstateItem[], creditInput: GiftTaxInput["creditInput"]): GiftTaxInput =>
  ({
    giftDate: "2025-01-15", donorRelation: "lineal_ascendant_adult", donor: "father",
    giftItems, priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput,
  }) as unknown as GiftTaxInput;

const tableProps = (r: GiftTaxResult, items: EstateItem[]) => ({
  valuationResults: r.valuationResults,
  estateItems: items,
  grossGiftValue: r.grossGiftValue,
  exemptAmount: r.exemptAmount,
  aggregatedGiftValue: r.aggregatedGiftValue,
  besshi10Rows: r.besshi10Rows,
  specialStreamItemIds: r.specialStreamItemIds,
  familyBusinessNonBusinessPortion: r.familyBusinessNonBusinessPortion,
});

const viewOf = (r: GiftTaxResult, items: EstateItem[]) =>
  render(<GiftTaxResultView result={r} estateItems={items} giftDate="2025-01-15" onReset={() => {}} onBack={() => {}} />);

describe("[B2 리뷰] 부표1 토글 제목 건수 = 본문 당기 행 수", () => {
  const items = [
    { id: "s", category: "financial", name: "창업자금", marketValue: 3_000_000_000, isSpecialTreatmentAsset: true },
    { id: "l", category: "financial", name: "일반 금융", marketValue: 500_000_000, isSpecialTreatmentAsset: false },
  ] as EstateItem[];
  const r = calcGiftTax(
    base(items, { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, startupInvestmentCompleted: true } as never),
  );

  it("전제: valuationResults 2건 · 특례 echo 1건", () => {
    expect(r.valuationResults).toHaveLength(2);
    expect(r.specialStreamItemIds).toEqual(["s"]);
  });

  it("제목은 「— 1건」(특례 자산 제외)", () => {
    viewOf(r, items);
    expect(screen.getByText(/증여재산 및 평가명세서 \(별지 제10호서식 부표 1\) — \d+건/).textContent).toContain("— 1건");
  });

  it("대조군: 창업자금 특례에는 사업무관자산 비율분 고지가 없다", () => {
    viewOf(r, items);
    expect(screen.queryAllByTestId(NOTICE)).toHaveLength(0);
  });
});

describe("[B2 리뷰] 가업승계 사업무관자산 비율분 — 부표1에 적지 않는다는 확정 안내", () => {
  const FB = { isFiledOnTime: true, specialTreatment: "family_business", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, familyBusinessYears: 15 } as never;
  const stock = (over: Partial<EstateItem>) =>
    ({ id: "s", category: "unlisted_stock", name: "가업주식", marketValue: 5_000_000_000, ...over }) as EstateItem;

  // 주식 50억 × (100억 − 20억) ÷ 100억 = 가업자산상당액 40억 · 비율분 10억 (U-17 C1)
  const items = [stock({ corporateTotalAssets: 10_000_000_000, corporateNonBusinessAssets: { nonBusinessLand: 2_000_000_000 } })];
  const r = calcGiftTax(base(items, FB));

  it("전제: 비율분 10억은 별지10호 ⑰에 있고 부표1 ⑨에는 없다", () => {
    expect(r.familyBusinessNonBusinessPortion).toBe(1_000_000_000);
    expect(r.besshi10Rows.find((x) => x.number === "⑰")?.amount).toBe(1_000_000_000);
    render(<GiftTaxValuationFormTable {...tableProps(r, items)} />);
    expect(screen.getByTestId("row-9-gross").textContent?.trim()).toBe("0");
  });

  it("부표1에 금액과 함께 확정 안내 — 부표 2 ⑬(① − ⑫) → 별지 제10호서식 ⑰ · 정보 톤", () => {
    render(<GiftTaxValuationFormTable {...tableProps(r, items)} />);
    const notice = screen.getByTestId(NOTICE);
    expect(notice.textContent).toContain("가업승계 사업무관자산 비율분은 부표 1에 적지 않습니다");
    expect(notice.textContent).toContain("1,000,000,000원");
    expect(notice.textContent).toContain("부표 2 ⑬(① − ⑫)");
    expect(notice.textContent).toContain("별지 제10호서식 ⑰");
    expect(notice.textContent).toContain("한도 초과분");
    expect(notice.textContent).not.toContain("확인 필요");
    expect(notice.textContent).not.toContain("나목");
    expect(notice.innerHTML).toContain("border-sky-200");
    expect(notice.innerHTML).not.toContain("amber");
  });

  it("결과 화면이 엔진 echo를 부표1에 넘긴다", () => {
    viewOf(r, items);
    expect(screen.getAllByTestId(NOTICE).length).toBeGreaterThan(0);
  });

  it("대조군: 사업무관자산 0이면 고지가 없다", () => {
    const items0 = [stock({ corporateTotalAssets: 10_000_000_000 })];
    const r0 = calcGiftTax(base(items0, FB));
    expect(r0.familyBusinessNonBusinessPortion).toBe(0);
    render(<GiftTaxValuationFormTable {...tableProps(r0, items0)} />);
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });
});

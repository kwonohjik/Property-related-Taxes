/**
 * 금융재산(§22)·재해손실(§23)·감정평가수수료 화면 경로 — 폼 → 요청 → API → 결과
 * (docs/00-pm/inheritance-financial-disaster-appraisal-fix.plan.md)
 */
import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
vi.mock("@/components/calc/results/InheritanceTaxResultView", () => ({ InheritanceTaxResultView: () => null }));

import { AppraisalFeeSection } from "@/components/calc/deductions/AppraisalFeeSection";
import { CasualtyLossSection } from "@/components/calc/inheritance/CasualtyLossSection";
import { EstateCommonAttributesSection } from "@/components/calc/inheritance/EstateCommonAttributesSection";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { Step2 } from "@/components/calc/inheritance/steps";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { resolveSection22MajorShareholder } from "@/lib/calc/financial-deduction-resolver";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { runInheritanceForm } from "./_inheritance-form-harness";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const E = 100_000_000;
const heirs: FormState["heirs"] = [{ id: "k", relation: "child", name: "자녀", birthDate: "1980-01-01" }];
const land: EstateItem = { id: "l", category: "real_estate_land", name: "토지", marketValue: 20 * E };
const house: EstateItem = { id: "h", category: "real_estate_building", name: "건물", marketValue: 3 * E };
const base = { deathDate: "2026-06-10", decedentName: "망인", heirs };
const stock = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "s", category: "listed_stock", name: "가나전자", listedStockAvgPrice: 10_000, listedStockShares: 200_000, isMaxShareholder: true, companySize: "large", ...over }) as EstateItem;

describe("금융재산공제 — 폼 → 결과", () => {
  it("거래소 거래 전환사채가 자동값에 들어가고, 채무 합계 안내가 4단계와 결과에 나온다", async () => {
    const cb: EstateItem = { id: "cb", category: "convertible_bond", name: "전환사채", cbTradedOnExchange: true, cbHasTradeRecord: true, cbExchange2mAvg: 5 * E, cbExchangeLatestPrice: 5 * E };
    const r = await runInheritanceForm({ ...base, estateItems: [land, cb], debts: "100,000,000" });
    expect(r.sent.deductionInput.netFinancialAssets).toBe(5 * E);
    const T = "100,000,000원은 순 금융재산에서 빼지 않았습니다";
    expect(r.step4).toContain(T);
    expect(r.result.warnings.some((w) => w.includes(T))).toBe(true);
    expect(r.step4).not.toContain("[적용]");
  });
  it("할인 평가 대여금 — 보낸 순 금융재산이 서버 평가액과 같다", async () => {
    const loan: EstateItem = {
      id: "r", category: "receivable", name: "대여금", isFinancialAssetForDeduction: true, receivableMode: "discounted", receivablePrincipal: 3 * E,
      receivableSchedule: [{ recoverDate: "2028-06-10", amount: 1 * E }, { recoverDate: "2031-06-10", amount: 2 * E }],
    };
    const r = await runInheritanceForm({ ...base, estateItems: [land, loan] });
    expect([r.sent.deductionInput.netFinancialAssets, r.finalTax]).toEqual([221_850_521, 493_722_401]);
  });
  it("입력이 끝나지 않은 전세보증금을 금융재산으로 켜도 화면이 멈추지 않는다", () => {
    const blank: EstateItem = { id: "d", category: "deposit", name: "전세보증금", isFinancialAssetForDeduction: true };
    expect(() => collectStepErrors(1, { ...INITIAL_FORM, ...base, estateItems: [land, blank] })).not.toThrow();
  });
});

describe("최대주주 질문 카드", () => {
  function mount(initial: EstateItem) {
    const ref = { item: initial };
    function H({ onState }: { onState: (v: EstateItem) => void }) {
      const [v, setV] = useState(initial);
      onState(v);
      return <EstateCommonAttributesSection item={v} onUpdate={setV} mode="inheritance" effectiveValuation={20 * E} deathDate="2026-06-10" />;
    }
    render(<H onState={(v) => (ref.item = v)} />);
    return ref;
  }
  const q = () => screen.queryByTestId("section22-question-s");
  const form = (s: EstateItem): FormState => ({ ...INITIAL_FORM, ...base, estateItems: [land], stockItems: [s] });
  const msg = (s: EstateItem) => collectStepErrors(1, form(s)).filter((e) => e.includes("최대주주 주식으로 다루는데")).length;

  it("답이 없으면 1단계에서 막고, 「해당」을 고르면 금융재산공제에서 빠지며 질문이 사라진다", () => {
    const ref = mount(stock());
    expect(msg(ref.item)).toBe(1);
    fireEvent.click(within(q()!).getByText("해당"));
    expect(resolveSection22MajorShareholder(ref.item)).toBe(true);
    expect([q(), msg(ref.item)]).toEqual([null, 0]);
  });
  it("「해당 안 함」은 답으로 남고 막지 않는다", () => {
    const ref = mount(stock());
    fireEvent.click(within(q()!).getByText("해당 안 함"));
    expect([ref.item.isSection22NotMajorConfirmed, resolveSection22MajorShareholder(ref.item), msg(ref.item)]).toEqual([true, false, 0]);
    expect(q()).not.toBeNull();
  });
  it("정식평가 비상장 — 「해당」을 V2 칸에 싣는다", () => {
    const ref = mount(stock({ category: "unlisted_stock", isMaxShareholder: undefined, unlistedValuationMode: "formal", familyBusinessCategory: "corporate_stock", unlistedStockValuationV2: { isMaxShareholder: false } as never }));
    fireEvent.click(within(q()!).getByText("해당"));
    expect(ref.item.unlistedStockValuationV2!.isSection22MajorShareholder).toBe(true);
  });
  it("최대주주로 답한 곳이 없으면 묻지 않는다", () => {
    mount(stock({ isMaxShareholder: undefined }));
    expect(q()).toBeNull();
  });
  it("가업 분류만 하고 요건을 답하지 않았으면 막지 않는다", () => {
    expect(msg(stock({ isMaxShareholder: undefined, familyBusinessCategory: "corporate_stock" }))).toBe(0);
  });
  it("영농은 요건을 비워 두고 분류만 해도 공제가 적용되므로 1단계에서 막는다(④와 같은 자동 가액)", () => {
    expect(msg(stock({ isMaxShareholder: undefined, farmingCategory: "corporate_stock" }))).toBe(1);
  });
  it("순 금융재산을 0으로 직접 넣었으면 막지 않는다", () => {
    expect(collectStepErrors(1, { ...form(stock()), netFinancialAssets: "0" }).filter((e) => e.includes("최대주주 주식으로 다루는데"))).toEqual([]);
  });
});

describe("2단계 채무 합계 칸 안내", () => {
  const notice = (over: Partial<FormState>, auto: number) => {
    render(<Step2 form={{ ...INITIAL_FORM, ...base, ...over }} set={() => {}} netFinancialAuto={auto} />);
    const shown = screen.queryByTestId("aggregate-debt-financial-notice") !== null;
    cleanup();
    return shown;
  };
  it("금융재산공제가 있고 자동값을 쓸 때만 나온다", () => {
    expect(notice({ debts: "800,000,000" }, 10 * E)).toBe(true);
    expect(notice({ debts: "800,000,000" }, 0)).toBe(false);
    expect(notice({ debts: "" }, 10 * E)).toBe(false);
    expect(notice({ debts: "800,000,000", netFinancialAssets: "200,000,000" }, 10 * E)).toBe(false);
    expect(notice({ debts: "800,000,000", decedentType: "non_resident" }, 10 * E)).toBe(false);
  });
});

describe("재해손실공제 — 재산별 입력", () => {
  function mount(over: Partial<FormState>) {
    const ref = { form: { ...INITIAL_FORM, ...base, estateItems: [land, house], casualtyLossEnabled: true, ...over } as FormState };
    const initial = ref.form;
    function H({ onState }: { onState: (f: FormState) => void }) {
      const [f, setF] = useState(initial);
      onState(f);
      return <CasualtyLossSection form={f} set={(p) => setF((prev) => ({ ...prev, ...p }))} />;
    }
    render(<H onState={(f) => (ref.form = f)} />);
    return ref;
  }
  it("재산을 고르면 평가액과 칸이 나오고, 평가액을 넘으면 알린다", () => {
    const ref = mount({});
    fireEvent.click(screen.getByTestId("casualty-asset-h"));
    const row = screen.getByTestId("casualty-row-h");
    expect(row.textContent).toContain("300,000,000");
    fireEvent.change(within(row).getAllByRole("textbox")[0], { target: { value: "1200000000" } });
    expect(screen.queryByTestId("casualty-over-h")).not.toBeNull();
    fireEvent.change(within(row).getAllByRole("textbox")[0], { target: { value: "200000000" } });
    fireEvent.change(within(row).getAllByRole("textbox")[1], { target: { value: "50000000" } });
    expect(screen.queryByTestId("casualty-over-h")).toBeNull();
    expect(screen.getByTestId("casualty-preview").textContent).toBe("150,000,000");
    fireEvent.click(screen.getByTestId("casualty-asset-h"));
    expect(ref.form.casualtyLossItems).toEqual([]);
  });
  it("비거주자에게는 적용되지 않음을 알리고 공제 신청액을 보이지 않는다", () => {
    mount({ decedentType: "non_resident" });
    expect([screen.queryByTestId("casualty-non-resident") !== null, screen.queryByTestId("casualty-preview")]).toEqual([true, null]);
  });
  it("옛 이력의 한 금액은 재산을 고르면 그 행으로 옮긴다", () => {
    const ref = mount({ casualtyLossValue: "200,000,000", casualtyLossCompensated: "50,000,000" });
    expect(screen.getByTestId("casualty-legacy-notice").textContent).toContain("200,000,000");
    fireEvent.click(screen.getByTestId("casualty-asset-h"));
    expect(ref.form.casualtyLossItems).toEqual([{ estateItemId: "h", value: "200,000,000", compensated: "50,000,000" }]);
    expect([ref.form.casualtyLossValue, screen.queryByTestId("casualty-legacy-notice")]).toEqual(["", null]);
  });
  it("폼 → 결과: 지운 재산의 행은 보내지 않는다", async () => {
    const r = await runInheritanceForm({
      ...base, estateItems: [land, house], casualtyLossEnabled: true, casualtyLossDate: "2026-07-01",
      casualtyLossItems: [{ estateItemId: "h", value: "300,000,000", compensated: "" }, { estateItemId: "gone", value: "100,000,000", compensated: "" }],
    });
    expect(r.sent.deductionInput.casualtyLoss!.items).toEqual([{ estateItemId: "h", lossValue: 3 * E }]);
    expect(r.result.deductionDetail.casualtyLossDeduction).toBe(3 * E);
  });
});

describe("감정평가수수료 — 1·2호 한정 요건", () => {
  it.each([["inheritance", "상속세 납부목적용"], ["gift", "증여세 납부목적용"]] as const)("%s", (taxType, text) => {
    for (const has of [true, false]) {
      const { container } = render(
        <AppraisalFeeSection taxType={taxType} hasAppraisalAsset={has} onChange={() => {}}
          value={{ appraisalRealEstateFee: "", appraisalUnlistedFee: "", appraisalUnlistedTargetCount: "", appraisalUnlistedAgencyCount: "", appraisalTangibleFee: "", appraisalUnlistedApplyDate: "", appraisalTangibleDate: "" }} />,
      );
      expect(container.textContent).toContain(text);
      expect(container.textContent).toContain("평가심의위원회가 평가를 의뢰해");
      cleanup();
    }
  });
});

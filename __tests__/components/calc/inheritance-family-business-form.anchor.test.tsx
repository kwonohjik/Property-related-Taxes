/**
 * 가업상속공제 — 입력 화면·폼 → API → 결과 카드 (docs/00-pm/inheritance-family-business-bundle-fix.plan.md)
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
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

import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import type { FormState } from "@/components/calc/inheritance/shared";
import { FamilyBusinessDetailCard } from "@/components/calc/results/deduction-breakdown/FamilyBusinessDetailCard";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { runInheritanceForm } from "./_inheritance-form-harness";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const E = 100_000_000;
const child = (id: string): Heir => ({ id, relation: "child", name: id, birthDate: "1980-01-01", gender: "male" });
const heirs = [child("갑"), child("을")];
const split = (s: Record<string, number>) => Object.entries(s).map(([heirId, amount]) => ({ heirId, amount }));
const factory = (id: string, value: number, over: Partial<EstateItem> = {}): EstateItem =>
  ({ id, category: "real_estate_building", name: id, marketValue: value, familyBusinessCategory: "business_real_estate", ...over }) as EstateItem;
const cash = { id: "현금", category: "cash", name: "현금", marketValue: 20 * E } as EstateItem;
const FB = (over: Partial<FamilyBusinessInheritanceInput> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "individual", operatingYears: 30, enterpriseSize: "sme", totalAssets: 1000 * E, isEligibleIndustry: true, decedentCEORequirementMet: true,
  heirIsAdult: false, heirTwoYearEngagement: false, heirOfficerByFilingDeadline: false, heirCEOWithinTwoYears: false,
  heirEngagementStartDate: "2015-01-01", heirOfficerAppointDate: "2020-01-01", heirCEOAppointDate: "2023-01-01",
  unrelatedAssetsAcknowledged: false, postManagementAcknowledged: false, heirId: "갑", ...over,
});
const text = () => document.body.textContent ?? "";

describe("폼 → API → 결과", () => {
  const form = (fb: Partial<FamilyBusinessInheritanceInput>, estateItems: EstateItem[], over: Partial<FormState> = {}): Partial<FormState> => ({
    deathDate: "2026-06-01", heirs, estateItems, familyBusiness: FB(fb), deductionChecklistOverrides: { familyBusiness: true }, ...over,
  });

  it("받은 몫만 공제하고 카드에 전체와 몫을 적는다 — 상속개시 전 취임한 대표이사도 막지 않는다 (N-16 · N-69)", async () => {
    const r = await runInheritanceForm(form({}, [factory("공장", 200 * E, { heirAllocations: split({ 갑: 100 * E, 을: 100 * E }) }), cash]));
    expect(r.result.deductionDetail.familyBusinessDeduction).toBe(100 * E);
    cleanup();
    render(<FamilyBusinessDetailCard detail={r.result.deductionDetail.familyBusinessDetail} triggerLabel="가업" triggerValue="" heirs={heirs} heirId="갑" deathDate="2026-06-01" />);
    expect(text()).toMatch(/가업으로 분류한 자산 전체 \(담보채무·임대 부분·사업무관자산 차감 후\)20,000,000,000/);
    expect(text()).toMatch(/가업상속인이 받은 몫10,000,000,000/);
    expect(text()).toContain("가업상속인: 갑");
  });

  it("공제액을 직접 입력하면 요건·순차공제 미리보기를 내지 않는다", async () => {
    const r = await runInheritanceForm(
      form({ additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, estateItemIds: ["공장"] }] }, [factory("공장", 100 * E, { heirAllocations: split({ 갑: 50 * E, 을: 50 * E }) }), cash], { deathDate: "2016-06-01", familyBusinessDirectAmount: String(10 * E) }),
    );
    expect(r.result.deductionDetail.familyBusinessDeduction).toBe(10 * E);
    expect(r.step4).toContain("요건 판정과 순차공제는 계산에 쓰지 않습니다");
    expect(r.step4).not.toMatch(/실제 공제액은 0원|자격 미충족/);
  });

  it("추가 가업에 연결한 자산 · 공동 가업상속인이 본문에 실려 간다", async () => {
    const r = await runInheritanceForm(
      form({ coHeirIds: ["을"], additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, estateItemIds: ["창고"], enterpriseSize: "sme", totalAssets: 1000 * E }] }, [factory("공장", 100 * E), factory("창고", 50 * E), cash]),
    );
    expect(r.sent.deductionInput.familyBusiness).toMatchObject({ coHeirIds: ["을"], additionalFamilyBusinesses: [{ estateItemIds: ["창고"], enterpriseSize: "sme", totalAssets: 1000 * E }] });
    expect(r.result.deductionDetail.familyBusinessDeduction).toBe(150 * E);
    expect(r.step4).toMatch(/1순위 주 가업 \(영위 30년\)10,000,000,000/); // 미리보기도 자동 합산액을 쓴다(N-131)
    expect(r.step4).toMatch(/복수가업 공제 합계15,000,000,000/);
  });

  it("중견기업 — 칸을 비워도 200%를 판정하고 카드에 부담분이라고 적는다 (N-65 · N-137)", async () => {
    const r = await runInheritanceForm(
      form({ enterpriseSize: "medium", totalAssets: undefined, averageRevenue3Y: 4000 * E }, [factory("공장", 10 * E, { heirAllocations: split({ 갑: 10 * E }) }), { ...cash, marketValue: 130 * E, heirAllocations: split({ 갑: 100 * E, 을: 30 * E }) }]),
    );
    const d = r.result.deductionDetail.familyBusinessDetail!;
    expect(d.mediumGuard).toMatchObject({ otherEstateNet: 100 * E, exceeded: true });
    cleanup();
    render(<FamilyBusinessDetailCard detail={d} triggerLabel="가업" triggerValue="" heirs={heirs} heirId="갑" deathDate="2026-06-01" />);
    expect(text()).toContain("가업상속공제를 받지 않았을 때 산출세액 중 가업상속인 부담분");
    expect(text()).toContain("판정: 초과");
    expect(text()).not.toMatch(/미공제 산출세액|net/);
  });
});

describe("입력 화면", () => {
  function Section({ init, items = [], deathDate = "2026-06-01", people = heirs, onFb, decedentType }: { decedentType?: "resident" | "non_resident"; init: FamilyBusinessInheritanceInput; items?: EstateItem[]; deathDate?: string; people?: Heir[]; onFb?: (fb: FamilyBusinessInheritanceInput) => void }) {
    const [fb, setFb] = useState<FamilyBusinessInheritanceInput | undefined>(init);
    return (
      <FamilyBusinessEligibilitySection
        familyBusiness={fb}
        onChange={(v) => { setFb(v); onFb?.(v!); }}
        deathDate={deathDate}
        heirs={people}
        estateItems={items}
        decedentType={decedentType}
      />
    );
  }

  it("가업상속인을 고르지 않거나 받은 재산이 없으면 충족이라고 하지 않는다", () => {
    render(<Section init={FB({ heirId: undefined, heirIsAdultOverride: true })} />);
    expect(text()).toContain("가업상속인을 고르지 않음");
    cleanup();
    render(<Section init={FB()} items={[factory("공장", 10 * E, { heirAllocations: split({ 을: 10 * E }) })]} />);
    expect(text()).toContain("가업상속인이 받은 가업재산이 없음");
    cleanup();
    render(<Section init={FB()} items={[factory("공장", 10 * E)]} />);
    expect(text()).toContain("입력한 요건 충족");
    expect(text()).toContain("이미 가업상속이 이루어진 뒤");
    expect(text()).toContain("비사업용 토지는 가업상속 재산가액에서 제외");
  });

  it("계산이 0인 입력을 충족이라고 하지 않는다 — 2016.2.5. 전 분할 · 비거주자", () => {
    const items = [factory("공장", 100 * E, { heirAllocations: split({ 갑: 50 * E, 을: 50 * E }) }), factory("창고", 10 * E)];
    render(<Section init={FB({ additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, estateItemIds: ["창고"] }] })} items={items} deathDate="2015-06-01" />);
    expect(text()).toContain("상속인 1명이 가업 전부를 상속해야 합니다");
    expect(screen.getByTestId("fb-multi-preview-ineligible")).toBeTruthy();
    cleanup();
    render(<Section init={FB()} items={[factory("공장", 10 * E)]} decedentType="non_resident" />);
    expect(text()).toContain("피상속인 비거주자");
    expect(text()).not.toContain("입력한 요건 충족");
  });

  it("중견기업 200% 칸은 2019.1.1. 이후 상속에만 · 옛 재직 값은 보이고 끌 수 있다", () => {
    const medium = FB({ enterpriseSize: "medium", averageRevenue3Y: 2000 * E });
    render(<Section init={medium} deathDate="2018-12-31" />);
    expect(screen.queryByTestId("fb-medium-guard")).toBeNull();
    cleanup();
    let last = FB();
    render(<Section init={{ ...medium, businessType: "corporate" }} deathDate="2019-01-01" onFb={(v) => (last = v)} />);
    expect(screen.getByTestId("fb-medium-guard")).toBeTruthy();
    cleanup();
    // 재직구간이 있어도 개업연월일이 없으면 엔진이 저장된 값을 쓴다 — 그대로 보인다
    render(<Section init={{ ...medium, businessType: "corporate", decedentCEOPeriods: [{ startDate: "2024-06-01", endDate: "2025-06-01" }] }} onFb={(v) => (last = v)} />);
    fireEvent.click(screen.getByRole("switch", { name: /이전에 저장한 값/ }));
    expect(last.decedentCEORequirementMet).toBe(false);
    expect(screen.queryByRole("switch", { name: /이전에 저장한 값/ })).toBeNull();
  });

  it("다른 사람을 고르면 앞 사람의 취임일·보정이 지워지고, 공동 가업상속인은 2016.2.5.부터 고른다", () => {
    let last = FB();
    render(<Section init={FB({ heirIsAdultOverride: true })} onFb={(v) => (last = v)} />);
    fireEvent.click(within(screen.getByTestId("fb-co-heirs")).getByRole("switch", { name: /을 — 요건을 모두 갖춤/ }));
    expect(last.coHeirIds).toEqual(["을"]);
    fireEvent.click(within(screen.getByTestId("fb-heir-selector")).getByRole("radio", { name: /을/ }));
    expect(last).toMatchObject({ heirId: "을", heirIsAdultOverride: undefined, heirCEOAppointDate: undefined, coHeirIds: [] });
    cleanup();
    render(<Section init={FB()} deathDate="2016-02-04" />);
    expect(screen.queryByTestId("fb-co-heirs")).toBeNull();
  });

  it("법인으로 바꾸면 대표자 토글을 끈다 (N-68) · 영위 연수는 소수를 받지 않는다 (N-133)", () => {
    let last = FB();
    render(<Section init={FB()} onFb={(v) => (last = v)} />);
    fireEvent.click(screen.getByRole("radio", { name: /법인 \(법인세법\)/ }));
    expect(last).toMatchObject({ businessType: "corporate", decedentCEORequirementMet: false });
    const years = screen.getByPlaceholderText("영위 연수 입력 (년)") as HTMLInputElement;
    fireEvent.change(years, { target: { value: "25.5" } });
    expect(last.operatingYears).toBe(30);
    fireEvent.change(years, { target: { value: "25" } });
    expect(last.operatingYears).toBe(25);
  });

  it("재직 구간을 더하고 지운다 — 저장된 둘째 구간이 사라지지 않는다 (N-136)", () => {
    let last = FB();
    const two = [{ startDate: "1996-06-01", endDate: "2008-06-01" }, { startDate: "2020-06-01", endDate: "2024-06-01" }];
    render(<Section init={FB({ businessType: "corporate", openingDate: "1996-06-01", decedentCEOPeriods: two })} onFb={(v) => (last = v)} />);
    expect(screen.getByTestId("fb-preview-decedent-ceo").textContent).toContain("53.3% — 1) 충족");
    fireEvent.change(within(screen.getByTestId("fb-ceo-period-0")).getAllByLabelText("연도")[0], { target: { value: "1997" } });
    expect(last.decedentCEOPeriods).toHaveLength(2);
    expect(last.decedentCEOPeriods![1]).toEqual(two[1]);
    fireEvent.click(screen.getByRole("button", { name: "+ 재직 구간 추가" }));
    expect(screen.getByTestId("fb-ceo-period-2")).toBeTruthy();
    // 아직 빈 줄은 판정을 막지 않는다
    expect(screen.getByTestId("fb-preview-decedent-ceo").textContent).toContain("충족");
    fireEvent.click(within(screen.getByTestId("fb-ceo-period-1")).getByRole("button", { name: "삭제" }));
    expect(last.decedentCEOPeriods).toHaveLength(2);
  });

  it("추가 가업 — 자산을 고르면 금액 칸 대신 받은 몫이 나오고, 다른 가업에서는 고를 수 없다 (N-19)", () => {
    let last = FB();
    const items = [factory("공장", 100 * E), factory("창고", 50 * E, { heirAllocations: split({ 갑: 20 * E, 을: 30 * E }) })];
    render(<Section init={FB({ additionalFamilyBusinesses: [{ ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0 }, { ...FB_ADDITIONAL_MET, operatingYears: 11, businessValue: 0 }] })} items={items} onFb={(v) => (last = v)} />);
    fireEvent.click(within(screen.getByTestId("fb-additional-assets-0")).getByRole("switch", { name: /창고/ }));
    expect(last.additionalFamilyBusinesses![0].estateItemIds).toEqual(["창고"]);
    expect(screen.getByTestId("fb-additional-linked-value-0").textContent).toContain("2,000,000,000");
    expect(within(screen.getByTestId("fb-additional-assets-1")).getByRole("switch", { name: /창고/ }).closest("label")!.dataset.disabled).toBe("true");
  });

  it("문구 — 상속개시일에 맞춘 나이·지분·매출 기준과 요건 (N-70 · N-80 · N-81 · N-134)", () => {
    render(<Section init={FB({ businessType: "corporate", enterpriseSize: "medium" })} deathDate="2015-06-01" />);
    expect(text()).toContain("피상속인이 60세 이전(60세 포함)에 사망");
    expect(text()).toContain("지분 요건이 50% → 30%로 바뀝니다");
    expect(text()).toContain("3천억원 미만이고, 상호출자제한기업집단");
    cleanup();
    render(<Section init={FB()} />);
    expect(text()).toContain("피상속인이 65세 이전(65세 포함)에 사망");
    expect(text()).toContain("매출액이 업종별 중소기업 기준");
    expect(text()).toContain("10년 이상(상속인이 승계해 상속개시일까지 계속 재직)");
    expect(text()).not.toMatch(/미체크 시 결과에 경고 표시|5천억 이하/);
  });
});

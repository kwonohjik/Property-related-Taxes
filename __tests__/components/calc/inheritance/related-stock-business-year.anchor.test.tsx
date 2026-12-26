/**
 * N-28 사용자 결정 — 상속개시일·신고기한만으로 §16② 비율이 확정되지 않는 구간에서는, 주식을 출연받은 사업연도가
 * 2021.1.1. 전에 시작했는지 답하기 전에는 계산하지 않는다 (법률 제17654호 부칙 §3·§5).
 *
 * 2021-06-01 상속 · 10억 출연 · 발행 100,000주 중 10,000주(10%) · 1주 100,000원
 *  - 2021.1.1. 전 시작 + 성실공익법인 아닌 곳 5%: 초과 5,000주 → 5억 산입
 *  - 2021.1.1. 이후 시작 + 일반 10%: 초과 0 → 전액 불산입
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { RelatedStockLimitInput } from "@/components/calc/exemption/RelatedStockLimitInput";
import { InheritanceSidebar } from "@/components/calc/inheritance/InheritanceSidebar";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { computeInheritanceSummary } from "@/lib/stores/inheritance-summary";
import { validateRelatedStockInput } from "@/lib/calc/inheritance-validate-exemption";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { estateForSuggest } from "@/lib/calc/section24-suggest";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { ExemptionCheckedItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const item = (over: Partial<ExemptionCheckedItem> = {}): ExemptionCheckedItem => ({
  ruleId: "inh_public_interest",
  claimedAmount: 1_000_000_000,
  publicInterestType: "general",
  relatedStockDonatedShares: 10_000,
  relatedStockTotalShares: 100_000,
  relatedStockValuePerShare: 100_000,
  ...over,
});
const BEFORE = { relatedStockBusinessYear: "before_2021", publicInterestType: "legacy_general" } as const;
const AFTER = { relatedStockBusinessYear: "from_2021", publicInterestType: "general" } as const;
const TRANSITION = { deathDate: "2021-06-01" };
const UNANSWERED = "2021.1.1. 전에 시작했는지";
const MISMATCH = "맞는 공익법인 유형을 고르세요";

const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
const input = (over: Partial<ExemptionCheckedItem>, deathDate = "2021-06-01"): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 6_000_000_000 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs: [CHILD],
    deductionInput: { heirs: [CHILD] },
    creditInput: { isFiledOnTime: true },
    exemptions: [item(over)],
  }) as unknown as InheritanceTaxInput;

afterEach(cleanup);

describe("⑧ validateRelatedStockInput", () => {
  it.each([
    [{}, UNANSWERED],
    [{ publicInterestType: "legacy_general" }, UNANSWERED],
    [{ relatedStockBusinessYear: "before_2021" }, MISMATCH],
    [{ relatedStockBusinessYear: "from_2021", publicInterestType: "legacy_sincere" }, MISMATCH],
  ] as const)("확정 불가 구간 %o → 차단", (over, text) => {
    const message = validateRelatedStockInput([item(over)], TRANSITION);
    expect(message).toContain(text);
    expect(message!.length).toBeLessThanOrEqual(150);
  });

  it.each([BEFORE, AFTER])("답과 유형이 맞으면 통과 %o", (over) => {
    expect(validateRelatedStockInput([item(over)], TRANSITION)).toBeNull();
  });

  it("거주 구분·외국 주소 상속인이 구간을 가른다 — 2020-05-01", () => {
    const d = "2020-05-01";
    expect(validateRelatedStockInput([item()], { deathDate: d, decedentType: "resident" })).toBeNull();
    expect(validateRelatedStockInput([item()], { deathDate: d, decedentType: "non_resident" })).toContain(UNANSWERED);
    expect(validateRelatedStockInput([item()], { deathDate: d, foreignAddressHeir: true })).toContain(UNANSWERED);
  });

  it.each(["2019-06-01", "2022-01-01", "2026-06-01"])("%s: 남은 답·유형이 있어도 막지 않는다", (deathDate) => {
    for (const over of [{}, BEFORE, AFTER, { relatedStockBusinessYear: "before_2021" } as const]) {
      expect(validateRelatedStockInput([item(over)], { deathDate })).toBeNull();
    }
  });

  it("주식 한도 입력이 꺼져 있으면 묻지 않는다", () => {
    expect(validateRelatedStockInput([item({ publicInterestType: undefined })], TRANSITION)).toBeNull();
  });
});

describe("⑧ 최종 검증 · ⑫ Zod · 단계 진행", () => {
  /** 비과세·불산입 합이 상속재산가액을 넘으면 따로 막힌다(부표 1 Q4) — 폼에도 출연 재산이 든 상속재산을 넣는다 */
  const ESTATE: FormState["estateItems"] = [{ id: "e1", category: "cash", name: "예금", marketValue: 6_000_000_000 }];
  it.each([{}, { relatedStockBusinessYear: "before_2021" } as const])("%o: 셋 다 같은 문구로 막는다", (over) => {
    const message = validateInheritanceTaxInput(input(over));
    expect(message).toContain("§16②");
    const parsed = inheritanceTaxInputSchema.safeParse(input(over));
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues).toHaveLength(1);
    expect(parsed.error!.issues[0].path.join(".")).toBe("exemptions.0.relatedStockBusinessYear");
    expect(parsed.error!.issues[0].message).toBe(message);
    const form: FormState = { ...INITIAL_FORM, ...TRANSITION, estateItems: ESTATE, exemptionItems: [item(over)] };
    expect(collectStepErrors(2, form)).toEqual([message]);
  });

  it("답이 맞으면 통과하고 ⑫가 답을 버리지 않는다", () => {
    expect(validateInheritanceTaxInput(input(BEFORE))).toBeNull();
    const parsed = inheritanceTaxInputSchema.safeParse(input(BEFORE));
    expect(parsed.success).toBe(true);
    expect(parsed.data!.exemptions![0].relatedStockBusinessYear).toBe("before_2021");
    expect(collectStepErrors(2, { ...INITIAL_FORM, ...TRANSITION, estateItems: ESTATE, exemptionItems: [item(BEFORE)] })).toEqual([]);
  });

  it("상속개시일을 현행으로 바꾸면 남은 답은 계산에 쓰지 않는다", () => {
    expect(validateInheritanceTaxInput(input(BEFORE, "2026-06-01"))).toBeNull();
    expect(inheritanceTaxInputSchema.safeParse(input(BEFORE, "2026-06-01")).success).toBe(true);
    expect(calcInheritanceTax(input(AFTER, "2026-06-01")).exemptAmount).toBe(1_000_000_000);
  });

  it("엔진: 답이 맞으면 사업연도 확인 안내를 내지 않는다", () => {
    const warningsOf = (over: Partial<ExemptionCheckedItem>) =>
      calcInheritanceTax(input(over)).exemptionDetail!.itemResults![0];
    expect(warningsOf(BEFORE).taxableOverflow).toBe(500_000_000);
    expect(warningsOf(AFTER).taxableOverflow).toBe(0);
    for (const over of [BEFORE, AFTER]) expect(warningsOf(over).warnings.join()).not.toContain("사업연도");
  });
});

describe("⑤ 화면 · 미리보기", () => {
  const values = () => screen.queryAllByRole("radio").map((r) => (r as HTMLInputElement).value);
  const checked = () => screen.queryAllByRole("radio").filter((r) => (r as HTMLInputElement).checked);
  const view = (over: Partial<ExemptionCheckedItem>, onPatch = vi.fn()) =>
    render(<RelatedStockLimitInput item={item(over)} onPatch={onPatch} opening={TRANSITION} />);

  it("답하기 전 — 사업연도 두 선택지만, 미리보기 없음, 고른 것 없음", () => {
    view({});
    expect(values()).toEqual(["before_2021", "from_2021"]);
    expect(checked()).toHaveLength(0);
    expect(screen.queryByTestId("pi-excess-preview")).toBeNull();
    expect(screen.getByTestId("pi-era-notice").textContent).toContain(UNANSWERED);
  });

  it("답을 고르면 저장한다(유형은 대신 고르지 않는다)", () => {
    const onPatch = vi.fn();
    view({}, onPatch);
    fireEvent.click(screen.getAllByRole("radio")[0]);
    expect(onPatch).toHaveBeenCalledWith({ relatedStockBusinessYear: "before_2021" });
  });

  it("2021.1.1. 전 시작 — 종전 유형만. 저장돼 있던 현행 유형은 선택되지 않고 미리보기 없음", () => {
    view({ relatedStockBusinessYear: "before_2021" });
    expect(values().slice(2)).toEqual(["legacy_general", "legacy_sincere", "legacy_sincere_charity"]);
    expect(checked()).toHaveLength(1); // 사업연도 답만
    expect(screen.queryByTestId("pi-excess-preview")).toBeNull();
    expect(screen.getByTestId("pi-era-notice").textContent).toContain(MISMATCH);
  });

  it("2021.1.1. 이후 시작 — 현행 유형만, 10% 미리보기", () => {
    view(AFTER);
    expect(values().slice(2)).toEqual(["general", "charity_no_voting", "mutual_investment_restricted", "art48_11_unmet"]);
    expect(screen.getByTestId("pi-excess-preview").textContent).toContain("초과 0주");
  });

  it("2021.1.1. 전 시작 + 5% 미리보기", () => {
    view(BEFORE);
    expect(screen.getByTestId("pi-excess-preview").textContent).toContain("초과 5,000주");
    expect(screen.queryByTestId("pi-era-notice")).toBeNull();
  });

  it("구간에서 토글을 켜면 화면에 없는 「일반」이 저장된다 — 답한 뒤 문구는 골랐다고 말하지 않는다", () => {
    const onPatch = vi.fn();
    view({ publicInterestType: undefined }, onPatch);
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(onPatch).toHaveBeenCalledWith({ publicInterestType: "general" });
    cleanup();
    view({ relatedStockBusinessYear: "before_2021" });
    const notice = screen.getByTestId("pi-era-notice").textContent!;
    expect(notice).toContain(MISMATCH);
    expect(notice).not.toMatch(/고른|다시/);
  });

  it("토글을 끄면 답도 지운다", () => {
    const onPatch = vi.fn();
    view(BEFORE, onPatch);
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(onPatch.mock.calls[0][0]).toHaveProperty("relatedStockBusinessYear", undefined);
  });
});

describe("⑥ 사이드바 · 4단계 제안값", () => {
  const taxable = (over: Partial<ExemptionCheckedItem>, deathDate = "2021-06-01") =>
    computeInheritanceSummary(
      {
        ...INITIAL_FORM,
        deathDate,
        estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 6_000_000_000 }],
        exemptionItems: [item(over)],
      } as FormState,
      null,
    ).taxableEstateValue;

  it("답에 맞는 비율을 쓰고, 확정 전 항목은 빼지 않는다", () => {
    const full = taxable(AFTER);
    expect(taxable(BEFORE) - full).toBe(500_000_000);
    expect(taxable({}) - full).toBe(1_000_000_000);
    expect(taxable({ relatedStockBusinessYear: "before_2021" }) - full).toBe(1_000_000_000);
  });

  const sidebarForm = (over: Partial<ExemptionCheckedItem>, deathDate = "2021-06-01") =>
    ({
      ...INITIAL_FORM,
      deathDate,
      estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 6_000_000_000 }],
      exemptionItems: [item(over)],
    }) as FormState;

  it.each([{}, { relatedStockBusinessYear: "before_2021" } as const])(
    "%o: 합계에서 뺀 항목이 있으면 사이드바가 알린다",
    (over) => {
      expect(computeInheritanceSummary(sidebarForm(over), null).exemptNeedsInput).toBe(true);
      render(<InheritanceSidebar form={sidebarForm(over)} result={null} />);
      const text = screen.getByTestId("sidebar-exempt-needs-input").textContent!;
      expect(text).toContain("합계에서 빠져 있습니다");
      expect(text.length).toBeLessThanOrEqual(150);
    },
  );

  it.each([
    [BEFORE, "2021-06-01"],
    [AFTER, "2021-06-01"],
    [{}, "2026-06-01"],
  ] as const)("%o %s: 뺀 항목이 없으면 안내가 없다", (over, deathDate) => {
    expect(computeInheritanceSummary(sidebarForm(over, deathDate), null).exemptNeedsInput).toBe(false);
    render(<InheritanceSidebar form={sidebarForm(over, deathDate)} result={null} />);
    expect(screen.queryByTestId("sidebar-exempt-needs-input")).toBeNull();
  });

  it("4단계 제안값의 평가도 외국 주소 상속인을 본다 — 2020-05-01 일반 10%", () => {
    const exempt = (foreignAddressHeir: boolean) =>
      estateForSuggest(
        [{ id: "e1", category: "cash", name: "예금", marketValue: 6_000_000_000 }],
        [CHILD],
        undefined,
        { deathDate: "2020-05-01", foreignAddressHeir, exemptions: [item(AFTER)] },
      )!.estate.exemptAmount;
    expect(exempt(true)).toBe(1_000_000_000);
    expect(exempt(false)).toBe(500_000_000);
  });
});

/**
 * 「민법상 상속인인가」 — 1단계 화면과 폼 → 요청 본문 → API → 결과 (docs/00-pm/inheritance-statutory-heir-predicate.plan.md)
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

import { HeirEditor } from "@/components/calc/HeirEditor";
import { FarmingHeirQualificationSection } from "@/components/calc/inheritance/FarmingHeirQualificationSection";
import { FamilyBusinessHeirSelector } from "@/components/calc/inheritance/family-business/FamilyBusinessHeirSelector";
import { HeirTableView } from "@/components/calc/HeirTableView";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { FormState } from "@/components/calc/inheritance/shared";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { pruneOrphanHeirReferences } from "@/components/calc/inheritance/shared";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { runInheritanceForm } from "./_inheritance-form-harness";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const E = 100_000_000;
type Item = FormState["estateItems"][number];
const card = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id, relation, name: id, birthDate: "1980-01-01", gender: "male", ...over,
});
const spouse = card("배우자", "spouse", { birthDate: "1950-01-01" });
const child = card("자녀", "child");
const sibling = card("형제", "sibling");
const cash = (id: string, value: number, to?: string): Item => ({
  id, category: "cash", name: id, marketValue: value, ...(to ? { heirAllocations: [{ heirId: to, amount: value }] } : {}),
});

describe("1단계 카드", () => {
  const editor = (heir: Heir, allHeirs: Heir[], onUpdate = vi.fn()) => {
    render(<HeirEditor heir={heir} index={0} allHeirs={allHeirs} deathDate="2025-06-01" onUpdate={onUpdate} onRemove={() => {}} />);
    return onUpdate;
  };

  it("앞 순위가 있는 형제자매 — 상속인이 아니라고 알리고 장애인 칸을 두지 않는다", () => {
    editor(sibling, [spouse, sibling]);
    expect(screen.getByTestId("heir-lower-rank-0").textContent).toContain("상속인으로 계산하지 않습니다");
    expect(screen.queryByRole("switch", { name: /^장애인/ })).toBeNull();
    cleanup();
    editor(sibling, [sibling]);
    expect(screen.queryByTestId("heir-lower-rank-0")).toBeNull();
    expect(screen.getByRole("switch", { name: /^장애인/ })).toBeTruthy();
  });

  it("상속포기 토글 — 배우자·자녀·직계존속·형제자매는 isHeir로 저장한다", () => {
    const onUpdate = editor(child, [spouse, child]);
    fireEvent.click(screen.getByRole("switch", { name: /^상속포기/ }));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ isHeir: false }));
    cleanup();
    const off = editor({ ...child, isHeir: false }, [spouse, child]);
    fireEvent.click(screen.getByRole("switch", { name: /^상속포기/ }));
    expect(off).toHaveBeenCalledWith(expect.objectContaining({ isHeir: undefined }));
    cleanup();
    const cousin = card("사촌", "other", { isHeir: true });
    const cousinUpdate = editor(cousin, [cousin]);
    fireEvent.click(screen.getByRole("switch", { name: /^상속포기/ }));
    expect(cousinUpdate).toHaveBeenCalledWith(expect.objectContaining({ renounced: true, isHeir: true }));
    cleanup();
    // 앞 순위가 있는 직계존속은 포기할 상속이 없다 — 켜 둔 값은 끌 수 있게 보인다
    const mother = card("모", "lineal_ascendant");
    editor(mother, [child, mother]);
    expect(screen.queryByRole("switch", { name: /^상속포기/ })).toBeNull();
    cleanup();
    editor({ ...mother, isHeir: false }, [child, { ...mother, isHeir: false }]);
    expect(screen.getByRole("switch", { name: /^상속포기/ })).toBeTruthy();
  });

  it("표에 지위 배지를 단다", () => {
    render(<HeirTableView heirs={[spouse, { ...child, isHeir: false }, sibling]} selectedHeirId={null} onSelect={() => {}} />);
    expect(screen.getByTestId("heir-table-row-형제").textContent).toContain("상속인 아님");
    expect(screen.getByTestId("heir-table-row-자녀").textContent).toContain("상속포기");
    expect(screen.getByTestId("heir-table-row-배우자").textContent).not.toContain("상속인 아님");
  });
});

describe("상속인이 아니게 된 사람의 값이 남은 옛 이력", () => {
  const grandchild = card("손자", "legatee", { isGenerationSkipBeneficiary: true, isCohabitant: true });

  it("표 — 편집 카드에 칸이 없는 장애인·동거주택 배지는 달지 않는다", () => {
    const row = (heirs: Heir[], id: string) => {
      cleanup();
      render(<HeirTableView heirs={heirs} selectedHeirId={null} onSelect={() => {}} />);
      return screen.getByTestId(`heir-table-row-${id}`).textContent;
    };
    const disabled = { ...sibling, isDisabled: true };
    expect(row([spouse, disabled], "형제")).not.toContain("장애인");
    expect(row([disabled], "형제")).toContain("장애인");
    expect(row([child, grandchild], "손자")).not.toContain("동거주택");
    expect(row([{ ...child, isHeir: false }, grandchild], "손자")).toContain("동거주택");
  });

  it("영농 자격자에 수유자만 남아 있으면 자격자 0명으로 안내하고, 새로 고르면 상속인만 저장한다", () => {
    const onUpdate = vi.fn();
    const child2 = card("자녀2", "child");
    render(
      <FarmingHeirQualificationSection
        farming={{
          type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true, heirIsAdult: true,
          heirTwoYearFarming: true, heirResidenceMet: true, qualifiedHeirIds: ["손자"],
        }}
        heirs={[child, child2]}
        deathDate="2025-06-01"
        onUpdate={onUpdate}
      />,
    );
    expect(document.body.textContent).not.toContain("미체크 시 전체 상속인이 자격 충족된 것으로 간주");
    fireEvent.click(screen.getByRole("switch", { name: /자녀2/ }));
    expect(onUpdate).toHaveBeenCalledWith({ qualifiedHeirIds: ["자녀2"] });
  });

  it("가업상속인이 상속인이 아니면 다시 고르게 하고 생년월일 칸을 띄우지 않는다", () => {
    render(<FamilyBusinessHeirSelector heirs={[child]} familyBusiness={{ heirId: "손자" } as never} deathDate="2025-06-01" onChange={() => {}} />);
    expect(screen.getByTestId("fb-heir-stale").textContent).toContain("다시 고르세요");
    expect(document.body.textContent).not.toContain("생년월일을 입력하면");
  });
});

describe("상속인이 없는데 받는 사람을 고르지 않은 재산 (N-99)", () => {
  it("단계 진행과 API가 같은 문구로 막는다", async () => {
    const heirs = [card("조카", "legatee", { legateeKinship: "other_relative" })];
    const form: FormState = { ...INITIAL_FORM, deathDate: "2026-06-10", heirs, estateItems: [cash("토지", 10 * E)] };
    expect(collectStepErrors(1, form).join()).toContain("「토지」을 법정상속분으로 나눌 수 없습니다");
    const parsed = inheritanceTaxInputSchema.safeParse({
      decedentType: "resident", deathDate: "2026-06-10", estateItems: form.estateItems, funeralExpense: 0, funeralIncludesBongan: false,
      debts: 0, preGiftsWithin10Years: [], heirs, deductionInput: { heirs }, creditInput: { isFiledOnTime: true },
    });
    expect(parsed.error?.issues.map((i) => i.message).join()).toContain("「토지」을 법정상속분으로 나눌 수 없습니다");
  });
});

describe("폼 → API", () => {
  it("배우자 + 형제자매 60억 — 배우자 단독이라 일괄공제가 없다 (N-09)", async () => {
    const r = await runInheritanceForm({ deathDate: "2025-06-01", heirs: [spouse, sibling], estateItems: [cash("토지", 60 * E)].map((i) => ({ ...i, category: "real_estate_land" as const })) });
    expect(r.finalTax).toBe(929_260_000);
  });

  it("뒤 순위에게 배분하면 2단계에서 막고, 수유자로 바꾸면 4단계 자동 반영이 결과의 §24 1호와 같다", async () => {
    const land = (i: Item) => ({ ...i, category: "real_estate_land" as const });
    const estateItems = [land(cash("가", 3 * E, "자녀")), land(cash("나", 6 * E, "형제"))];
    const base = { deathDate: "2026-06-01", estateItems };
    const blocked = inheritanceTaxInputSchema.safeParse({
      decedentType: "resident", ...base, heirs: [child, sibling], funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      preGiftsWithin10Years: [], deductionInput: { heirs: [child, sibling] }, creditInput: { isFiledOnTime: true },
    });
    expect(blocked.error?.issues.map((i) => i.message).join()).toContain("수유자로 바꾸세요");
    const r = await runInheritanceForm({ ...base, heirs: [child, card("형제", "legatee", { legateeKinship: "other_relative" })] });
    expect(r.finalTax).toBe(116_400_000);
    expect(r.step4).toContain("자동 반영 600,000,000원");
    expect(r.sent.deductionInput.legateeAmountNonHeir).toBeUndefined(); // 엔진이 정한다
    expect(r.result.deductionDetail.deductionLimitDetail?.legateeAmountNonHeir).toBe(6 * E);
  });

  it("자녀 전원 포기 → 직계존속이 받은 재산이 §24 2호로 자동 반영된다", async () => {
    const mother = card("모", "lineal_ascendant", { birthDate: "1937-01-01" });
    const r = await runInheritanceForm({
      deathDate: "2026-06-01", heirs: [{ ...child, isHeir: false }, mother],
      estateItems: [{ ...cash("가", 10 * E), category: "real_estate_land" }],
    });
    const limit = r.result.deductionDetail.deductionLimitDetail!;
    expect(limit.heirWaiverAmount).toBeGreaterThan(0);
    expect(r.step4).toContain(`자동 반영 ${limit.heirWaiverAmount.toLocaleString("ko-KR")}원`);
  });

  it("사전증여 공제 합계 0은 0으로, 빈칸은 보내지 않는다 (N-43)", async () => {
    const base = { deathDate: "2026-06-01", heirs: [child], estateItems: [cash("가", 6 * E)] };
    const zero = await runInheritanceForm({ ...base, priorGiftDeductionTotal: "0" });
    expect(zero.sent.deductionInput.priorGiftDeductionTotal).toBe(0);
    cleanup();
    const blank = await runInheritanceForm(base);
    expect(blank.sent.deductionInput.priorGiftDeductionTotal).toBeUndefined();
  });

  it("앞 순위 상속인을 추가하면 뒤 순위에게 한 사전증여가 5년으로 바뀐다", () => {
    const gift = { giftDate: "2019-01-01", giftAmount: E, giftTaxPaid: 0, doneeId: "형제", isHeir: true, beneficiaryType: "heir" as const, doneeRelation: "other_relative" as const };
    const form: FormState = { ...INITIAL_FORM, deathDate: "2026-06-01", heirs: [spouse, sibling], priorGifts: [gift] };
    expect(pruneOrphanHeirReferences(form).priorGifts[0]).toMatchObject({ isHeir: false, beneficiaryType: "legatee" });
  });
});

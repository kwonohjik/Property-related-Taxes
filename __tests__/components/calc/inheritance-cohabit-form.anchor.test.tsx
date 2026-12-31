/**
 * 동거주택 상속공제 — 입력 화면·폼 → API → 결과 카드·별지 (docs/00-pm/inheritance-cohabit-deduction-fix.plan.md §3·§4)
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
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { CohabitAncillaryLandBlock } from "@/components/calc/inheritance/CohabitAncillaryLandBlock";
import { DeductionBesshiFormsSection } from "@/components/calc/inheritance/deduction-besshi/DeductionBesshiFormsSection";
import { CategoryChangeDialog } from "@/components/calc/inheritance/estate-card/CategoryChangeDialog";
import type { FormState } from "@/components/calc/inheritance/shared";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { CohabitDeductionDetailCard } from "@/components/calc/results/deduction-breakdown/CohabitDeductionDetailCard";
import type { CohabitReason, EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { runInheritanceForm } from "./_inheritance-form-harness";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const E = 100_000_000;
const DEATH = "2026-06-01";
const son = (over: Partial<Heir> = {}): Heir => ({
  id: "아들", relation: "child", name: "아들", birthDate: "1980-01-01", gender: "male", isCohabitant: true, cohabitStartDate: "2000-01-01", ...over,
});
const house = (over: Partial<EstateItem> = {}): EstateItem => ({
  id: "주택", category: "real_estate_apartment", name: "주택", marketValue: 6 * E, isCohabitantHouse: true, cohabitHouseRightType: "house",
  heirAllocations: [{ heirId: "아들", amount: over.marketValue ?? 6 * E }], ...over,
});
const land: EstateItem = { id: "토지", category: "real_estate_land", name: "토지", marketValue: 30 * E };
const base: Partial<FormState> = { deathDate: DEATH, heirs: [son()], estateItems: [house(), land] };

describe("상속인 카드", () => {
  const editor = (heir: Heir, deathDate = DEATH, onUpdate = vi.fn()) => {
    render(<HeirEditor heir={heir} index={0} allHeirs={[heir]} deathDate={deathDate} onUpdate={onUpdate} onRemove={() => {}} />);
    return onUpdate;
  };
  const text = () => document.body.textContent ?? "";

  it("주택 요건·공제율을 상속개시일에 맞춰 적는다 (N-51·N-118)", () => {
    editor(son({ isCohabitant: undefined }));
    expect(text()).toContain("피상속인과 공동으로 1세대 1주택 보유");
    expect(text()).toContain("상속주택 평가액의 100%, 최대 6억");
    cleanup();
    editor(son({ isCohabitant: undefined }), "2019-12-31");
    expect(text()).not.toContain("공동으로 1세대 1주택");
    expect(text()).toContain("상속주택 평가액의 80%, 최대 5억");
    cleanup();
    editor(son({ isCohabitant: undefined }), "2012-06-01");
    expect(text()).toContain("상속주택 평가액의 40%, 최대 5억");
  });

  it("2022년 전 상속의 대습 며느리에게만 결정·경정 시기를 묻고, 켜야 동거 칸이 열린다", () => {
    const inLaw: Heir = {
      id: "며느리", relation: "other", name: "며느리", birthDate: "1975-01-01", isHeir: false, substituteGroupId: "g",
      substituteForRelation: "child", substituteRole: "spouse",
    };
    const ask = () => screen.queryByRole("switch", { name: /2022\.1\.1\. 이후에 결정·경정/ });
    const cohabit = () => screen.queryByRole("switch", { name: /동거주택 상속공제 해당/ });
    const onUpdate = editor(inLaw, "2021-08-01");
    expect(cohabit()).toBeNull();
    fireEvent.click(ask()!);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ cohabitAssessedFrom2022: true }));
    cleanup();
    const off = editor({ ...inLaw, cohabitAssessedFrom2022: true, isCohabitant: true, cohabitStartDate: "2000-01-01" }, "2021-08-01");
    expect(cohabit()).not.toBeNull();
    fireEvent.click(ask()!);
    expect(off).toHaveBeenCalledWith(expect.objectContaining({ cohabitAssessedFrom2022: undefined, isCohabitant: undefined, cohabitStartDate: undefined }));
    cleanup();
    editor(inLaw, "2022-01-01");
    expect(ask()).toBeNull();
    expect(cohabit()).not.toBeNull();
    cleanup();
    editor(son(), "2021-08-01");
    expect(ask()).toBeNull();
  });

  it("요양은 질병 요건을 묻고, 답에 따라 효과 배지가 바뀐다 (N-13)", () => {
    const spell = (q?: boolean): CohabitReason[] => [
      { type: "medical", startDate: "2018-01-01", endDate: "2018-09-01", ...(q === undefined ? {} : { needsOverOneYearTreatment: q }) },
    ];
    const badge = () => screen.getByTestId("cohabit-reason-effect-badge-0").textContent;
    const onUpdate = editor(son({ cohabitReasons: spell() }));
    expect(badge()).toBe("질병 요건 답 필요");
    fireEvent.click(screen.getByRole("radio", { name: /예 — 떨어져 산 날만/ }));
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ cohabitReasons: [expect.objectContaining({ needsOverOneYearTreatment: true })] }),
    );
    cleanup();
    editor(son({ cohabitReasons: spell(true) }));
    expect(badge()).toBe("제외(−)");
    expect(screen.getByTestId("cohabit-years-preview").textContent).toContain("243일");
    cleanup();
    editor(son({ cohabitReasons: spell(false) }));
    expect(badge()).toBe("동거 단절");
    expect(screen.getByTestId("cohabit-years-restart").textContent).toContain("2018-09-01부터 다시 셉니다");
  });

  it("1단계 진행 검사도 요양 미답을 막는다", () => {
    const heirs = [son({ cohabitReasons: [{ type: "medical", startDate: "2018-01-01", endDate: "2018-09-01" }] })];
    expect(collectStepErrors(0, { ...INITIAL_FORM, deathDate: DEATH, heirs }).join()).toContain("1년 이상 치료·요양이 필요한 질병인가");
  });
});

describe("4단계 → API", () => {
  it("담보채무 — 빈칸은 담보채권액을 빼고, 0이면 빼지 않는다 (N-48)", async () => {
    const estateItems = [house({ mortgageAmount: 2 * E }), land];
    const auto = await runInheritanceForm({ ...base, estateItems });
    expect(auto.sent.deductionInput.cohabitSecuredDebt).toBe(2 * E);
    expect(auto.result.deductionDetail.cohabitationDeduction).toBe(4 * E);
    expect(auto.step4).toContain("담보된 피상속인의 채무액");
    cleanup();
    const other = await runInheritanceForm({ ...base, estateItems, cohabitSecuredDebt: "0" });
    expect(other.sent.deductionInput.cohabitSecuredDebt).toBe(0);
    expect(other.result.deductionDetail.cohabitationDeduction).toBe(6 * E);
  });

  it("단독주택은 한 카드에 넣으라고 안내하고, 건물 기준시가까지 보낸다 (N-46·N-47)", async () => {
    const r = await runInheritanceForm({
      ...base,
      estateItems: [house({ marketValue: 8 * E }), land],
      ancillaryLandArea: "600", buildingFootprintArea: "100", ancillaryLandRegion: "metro_residential_commercial_industrial",
      ancillaryLandStdPrice: "300000000", ancillaryBuildingStdPrice: "100000000",
    });
    expect(r.step4).toContain("건물과 토지를 합친 금액을 주택 카드 하나에 넣고");
    expect(r.sent.deductionInput.ancillaryBuildingStdPrice).toBe(1 * E);
    expect(r.result.deductionDetail.cohabitationDeduction).toBe(5 * E);
  });

  it("동거 칸이 숨은 카드에 남은 빈 사유 행은 계산을 막지 않는다", async () => {
    const inLaw: Heir = {
      id: "며느리", relation: "other", name: "며느리", birthDate: "1975-01-01", isHeir: false, substituteGroupId: "g",
      substituteForRelation: "child", substituteRole: "spouse", isCohabitant: true, cohabitStartDate: "2000-01-01",
      cohabitReasons: [{ type: "work", startDate: "", endDate: "" }],
    };
    const r = await runInheritanceForm({ ...base, deathDate: "2021-08-01", heirs: [son(), inLaw] });
    expect(r.result.deductionDetail.cohabitationDeduction).toBe(6 * E);
    expect(r.sent.deductionInput.heirs[1]).toMatchObject({ isCohabitant: true });
    expect(r.sent.deductionInput.heirs[1].cohabitReasons).toBeUndefined();
  });

  it("부수토지 다섯 칸 중 0은 빈칸으로 세어 화면에서 먼저 알린다", async () => {
    const zero = { ancillaryLandArea: "600", buildingFootprintArea: "100", ancillaryLandRegion: "metro_residential_commercial_industrial" as const, ancillaryLandStdPrice: "300000000", ancillaryBuildingStdPrice: "0" };
    render(<CohabitAncillaryLandBlock {...zero} onChange={() => {}} />);
    expect(screen.getByTestId("ancillary-land-partial-warning").textContent).toContain("0은 빈칸으로 봅니다");
  });

  it("자산 종류 미선택은 결과 경고로 나온다 (N-53)", async () => {
    const r = await runInheritanceForm({ ...base, estateItems: [house({ cohabitHouseRightType: undefined }), land] });
    expect(r.result.warnings.join()).toContain("동거주택 자산 종류");
  });
});

describe("카테고리 변경 (N-52)", () => {
  it("주택 → 토지로 바꾸면 동거주택 지정을 해제하고 알린다", () => {
    const onConfirm = vi.fn();
    render(<CategoryChangeDialog open item={house()} mode="inheritance" onConfirm={onConfirm} onCancel={() => {}} />);
    fireEvent.click(screen.getByTestId("category-change-radio-real_estate_land-주택"));
    expect(screen.getByTestId("category-change-cohabit-cleared-주택").textContent).toContain("해제됩니다");
    fireEvent.click([...document.querySelectorAll("button")].find((b) => /변경/.test(b.textContent ?? "") && !b.closest("[role=radiogroup]"))!);
    const preserved = onConfirm.mock.calls[0][0] as Partial<EstateItem>;
    expect("isCohabitantHouse" in preserved && preserved.isCohabitantHouse).toBeUndefined();
    expect({ ...house(), ...preserved }.isCohabitantHouse).toBeUndefined();
  });
});

describe("결과 카드·별지", () => {
  const card = async (over: Partial<FormState>) => {
    const { result } = await runInheritanceForm({ ...base, ...over });
    cleanup();
    render(<CohabitDeductionDetailCard detail={result.deductionDetail.cohabitDeductionDetail} triggerLabel="동거주택공제" triggerValue="" />);
    return { result, text: document.body.textContent ?? "" };
  };

  it("첫 행은 초과 토지를 빼기 전 평가액이다 (N-120)", async () => {
    const { text } = await card({
      estateItems: [house({ marketValue: 8 * E }), land],
      ancillaryLandArea: "600", buildingFootprintArea: "100", ancillaryLandRegion: "metro_residential_commercial_industrial",
      ancillaryLandStdPrice: "300000000", ancillaryBuildingStdPrice: "100000000",
    });
    expect(text).toMatch(/상속주택가액 \(평가액\)800,000,000.*300,000,000.*공제 기준액500,000,000/);
  });

  it("사유마다 날수와 처리를 적고, 구간 안의 사유를 기간 밖이라고 하지 않는다 (N-122)", async () => {
    const { text } = await card({
      heirs: [son({
        cohabitReasons: [
          { type: "work", startDate: "1995-01-01", endDate: "1996-01-01" },
          { type: "overseas_grad", startDate: "2001-01-01", endDate: "2003-01-01" },
          { type: "reconstruction_lease", startDate: "2004-02-26", endDate: "2007-09-27" },
          { type: "conscription", startDate: "2014-01-01", endDate: "2015-10-01" },
        ],
      })],
    });
    expect(text).toMatch(/근무상 형편 \(1995-01-01 ~ 1996-01-01\)\s*세는 기간 밖/);
    expect(text).toMatch(/국외 대학원 등\) \(2001-01-01 ~ 2003-01-01\)\s*동거 단절 730일/);
    expect(text).toMatch(/재건축 기간 전세 \(2004-02-26 ~ 2007-09-27\)\s*산입\(\+\) 1,309일/);
    expect(text).toMatch(/징집 \(2014-01-01 ~ 2015-10-01\)\s*제외\(−\) 638일/);
  });

  it("옛 저장 결과는 저장 당시 처리대로 적는다 — 빼지 않은 기간을 단절·제외라고 하지 않는다", () => {
    const row = (type: CohabitReason["type"], effect: "excluded" | "not_recognized", from: string, to: string) => ({
      type, effect, inputStartDate: from, inputEndDate: to, clampedStartDate: from, clampedEndDate: to, clampedDays: 0,
    });
    const cohabitYears = {
      rawYears: 12, minorYearsDeducted: 0, effectiveYears: 12, meetsRequirement: true, reasonExcludedYears: 0,
      hasReconstructionLeaseNote: false, usedLegacyFallback: false,
      reasonBreakdown: [row("overseas_grad", "not_recognized", "2018-01-01", "2023-01-01"), row("medical", "excluded", "2015-01-01", "2015-09-01")],
    };
    const detail = { housingValue: 6 * E, securedDebt: 0, base: 6 * E, rate: 1, rawDeduction: 6 * E, cap: 6 * E, cappedDeduction: 6 * E, cohabitYears };
    render(<CohabitDeductionDetailCard detail={detail as never} triggerLabel="동거주택공제" triggerValue="" />);
    const text = document.body.textContent ?? "";
    expect(text.match(/저장 당시 빼지 않음/g)).toHaveLength(2);
    expect(text).not.toMatch(/동거 단절|제외\(−\)/);
    expect(text).toContain("유효 동거기간12년");
  });

  it("직접 입력은 평가액·공제율을 적지 않는다 (N-54)", async () => {
    const { text } = await card({ deathDate: "2018-06-01", estateItems: [land], cohabitDirectAmount: "300000000" });
    expect(text).toContain("직접 입력한 공제액");
    expect(text).not.toContain("상속주택가액 (평가액)");
    expect(text).not.toContain("공제율");
  });

  it("별지는 분수 지분으로 나오고, 공제를 신청하지 않으면 서식도 제목도 없다 (N-119·N-121)", async () => {
    const heirs = [son(), son({ id: "을", name: "을", isCohabitant: undefined, cohabitStartDate: undefined })];
    const forms = async (over: Partial<FormState>) => {
      const { result } = await runInheritanceForm({ ...base, heirs, ...over });
      cleanup();
      render(<DeductionBesshiFormsSection result={result} heirs={heirs} estateItems={over.estateItems ?? []} deathDate={DEATH} />);
      return document.body.textContent ?? "";
    };
    const split = house({ marketValue: 7 * E, heirAllocations: [{ heirId: "아들", amount: 3 * E }, { heirId: "을", amount: 4 * E }] });
    const on = await forms({ estateItems: [split, land] });
    expect(on).toContain("별지6호의2");
    expect(on).toContain("3/7");
    cleanup();
    expect(await forms({ estateItems: [land] })).not.toContain("별지6호의2");
  });
});

/**
 * @vitest-environment jsdom
 *
 * D45 ⑤ — 이월과세 적용배제 섹션.
 * - ②2호 자기선언 토글이 없다(자동 판정).
 * - 배우자 예외 사실 문항은 배우자일 때 · 일반건물이 아닐 때만 보인다(④가 GB에는 싣지 않는다).
 * - 옛 이력의 레거시 선언이면 안내 + 「자동 판정으로 전환」 버튼 → 레거시 플래그를 지운다(Q-3).
 */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { CarryoverGiftExclusionSection } from "@/components/calc/transfer/CarryoverGiftExclusionSection";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { CarryoverGiftBlock } from "@/components/calc/transfer/CarryoverGiftBlock";
import { LandCarryoverCard } from "@/components/calc/transfer/LandCarryoverCard";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import { CarryoverComparisonCard } from "@/components/calc/results/transfer/CarryoverComparisonCard";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput } from "@/__tests__/tax-engine/_helpers/mock-rates";

afterEach(cleanup);

const SPOUSE_FACT = "증여일 현재 1세대1주택이던 주택을 배우자로부터 증여받았습니다";

function renderSection(over: Partial<React.ComponentProps<typeof CarryoverGiftExclusionSection>> = {}) {
  const onChange = vi.fn();
  const onRelationChange = vi.fn();
  render(
    <CarryoverGiftExclusionSection
      exclusionDeclared={CARRYOVER_DEFAULTS.exclusionDeclared}
      onChange={onChange}
      donorRelation="spouse"
      donorDeceased={false}
      spouseGiftOneHouseAtGiftDate={false}
      donorSameHousehold=""
      donorHouseholdHoldingStartDate=""
      donorPriorHouseholdResidenceMonths=""
      donorAcquisitionDate="2010-03-01"
      giftRegistryDate="2023-08-01"
      expropriation={undefined}
      showHouseholdFact={false}
      showSpouseOneHouseFact
      transferDate="2030-05-31"
      assetId="a1"
      onRelationChange={onRelationChange}
      {...over}
    />,
  );
  return { onChange, onRelationChange };
}

describe("D45 ⑤ CarryoverGiftExclusionSection", () => {
  it("U-0 직계존비속 사망 안내의 기준일은 양도일 — 2026.1.1. 전 양도면 「그대로 적용」, 이후면 그 안내가 없다", () => {
    const NOTICE = /2026\.1\.1\. 이후 양도하는 경우부터 적용되는 규정이라/;
    renderSection({ donorRelation: "lineal", transferDate: "2025-12-31" });
    expect(screen.getByText(NOTICE)).toBeTruthy();
    cleanup();
    renderSection({ donorRelation: "lineal", transferDate: "2026-01-01" });
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("U-1 ②2호 자기선언 토글이 없다 — 자동 판정 안내만 있다", () => {
    renderSection();
    expect(screen.queryByText(/② 2호 — 1세대1주택 비과세 해당/)).toBeNull();
    expect(screen.getByText(/입력한 사실로 자동 판정합니다/)).toBeTruthy();
  });

  it("U-2 배우자 예외 문항: 배우자 + 비-GB에서만 · 체크하면 사실을 패치한다", () => {
    const { onRelationChange } = renderSection();
    fireEvent.click(screen.getByText(SPOUSE_FACT));
    expect(onRelationChange).toHaveBeenCalledWith({ spouseGiftOneHouseAtGiftDate: true });
    cleanup();
    renderSection({ donorRelation: "lineal" });
    expect(screen.queryByText(SPOUSE_FACT)).toBeNull();
    cleanup();
    renderSection({ showSpouseOneHouseFact: false });
    expect(screen.queryByText(SPOUSE_FACT)).toBeNull();
  });

  it("U-3 관계를 바꾸면 배우자 예외 사실도 함께 초기화한다", () => {
    const { onRelationChange } = renderSection();
    fireEvent.click(screen.getByText("직계존비속"));
    expect(onRelationChange).toHaveBeenCalledWith({
      donorRelation: "lineal",
      donorDeceased: false,
      spouseGiftOneHouseAtGiftDate: false,
    });
  });

  it("U-4 레거시 선언이면 안내 + 「자동 판정으로 전환」 → 레거시 플래그 false", () => {
    const { onChange } = renderSection({
      exclusionDeclared: { ...CARRYOVER_DEFAULTS.exclusionDeclared, legacyOneHouseExemptionDeclared: true },
    });
    expect(screen.getByText(/저장 당시 직접 선언한/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "자동 판정으로 전환" }));
    expect(onChange).toHaveBeenCalledWith({ legacyOneHouseExemptionDeclared: false });
  });

  it("U-5 배선: CarryoverGiftBlock이 일반건물에서는 배우자 예외 문항을 숨긴다(④ GB 미전송과 일치)", () => {
    const asset = (assetKind: string) => ({
      ...createDefaultTransferFormData().assets[0],
      assetKind,
      acquisitionCause: "carryover_gift",
      carryover: { ...CARRYOVER_DEFAULTS, donorRelation: "spouse" as const },
    });
    render(<CarryoverGiftBlock asset={asset("housing") as never} transferDate="2026-02-16" onChange={vi.fn()} />);
    expect(screen.queryByText(SPOUSE_FACT)).not.toBeNull();
    cleanup();
    render(<CarryoverGiftBlock asset={asset("general_building") as never} transferDate="2026-02-16" onChange={vi.fn()} />);
    expect(screen.queryByText(SPOUSE_FACT)).toBeNull();
  });

  it("U-6 ⑦ 결과 카드: ②2호 출처(레거시 선언 / 엔진 자동)와 배우자 예외를 표시한다", () => {
    const detail = (co: Record<string, unknown>, gift = "2025-06-01") =>
      calculateTransferTax(
        baseTransferInput({
          propertyType: "housing",
          transferPrice: 1_500_000_000,
          transferDate: new Date("2026-02-16"),
          acquisitionDate: new Date(gift),
          isOneHousehold: true,
          householdHousingCount: 1,
          acquisitionCause: "carryover_gift",
          carryoverTaxation: {
            giftRegistryDate: new Date(gift),
            donorAcquisitionDate: new Date("2000-06-01"),
            donorAcquisitionPrice: 10_000_000,
            useEstimatedAcquisition: false,
            giftTaxAmount: 0,
            giftDateValuation: 1_500_000_000,
            ...co,
          },
        } as Partial<TransferTaxInput>),
        makeMockRates(),
      ).carryoverTaxationDetail!;

    render(<CarryoverComparisonCard detail={detail({})} />);
    expect(screen.getByText(/이월과세 적용배제 — 자동 판정/)).toBeTruthy();
    cleanup();
    render(<CarryoverComparisonCard detail={detail({ exclusionDeclared: { legacyOneHouseExemptionDeclared: true } }, "2023-06-01")} />);
    expect(screen.getByText(/이월과세 적용배제 — 저장 당시 사용자 선언/)).toBeTruthy();
    cleanup();
    render(<CarryoverComparisonCard detail={detail({ donorRelation: "spouse", spouseGiftOneHouseAtGiftDate: true })} />);
    expect(screen.getByText(/배우자 예외/)).toBeTruthy();
  });
});

describe("⑤ §97조의2 ② 1호 — 자동 판정 표시(읽기 전용)", () => {
  const verdict = () => screen.getByTestId("carryover-expropriation-verdict").textContent ?? "";
  const declared = { ...CARRYOVER_DEFAULTS.exclusionDeclared, expropriationWithin2Years: true };

  it("선택 칸이 없다 · 수용이 아니면 자동 판정 안내만(옛 선택값이 있어도 같다)", () => {
    renderSection({ exclusionDeclared: declared });
    expect(screen.queryByRole("switch", { name: /② 1호/ })).toBeNull();
    expect(verdict()).toContain("자동");
    expect(screen.queryByRole("button", { name: "저장된 선택 지우기" })).toBeNull();
  });

  it.each([
    ["배제됨", "2023-08-01"],
    ["해당하지 않음", "2023-08-02"],
  ])("고시 2025-08-01 → %s (증여 %s) — 옛 선택값보다 날짜가 이긴다", (title, gift) => {
    renderSection({ expropriation: { noticeDate: "2025-08-01" }, giftRegistryDate: gift, exclusionDeclared: declared });
    expect(screen.getByText(new RegExp(`② 1호 — 협의매수·수용 — ${title}`))).toBeTruthy();
    expect(verdict()).toContain("사업인정고시일 2025-08-01");
  });

  it("고시일이 비면 「판정하지 못함」 · 옛 선택값이 있으면 그 값으로 계산 중 + 지우기", () => {
    renderSection({ expropriation: {} });
    expect(screen.getByText(/판정하지 못함/)).toBeTruthy();
    expect(verdict()).toContain("확인 필요");
    cleanup();
    const { onChange } = renderSection({ expropriation: {}, exclusionDeclared: declared });
    expect(screen.getByText(/저장 당시 직접 선택으로 계산 중/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "저장된 선택 지우기" }));
    expect(onChange).toHaveBeenCalledWith({ expropriationWithin2Years: false });
  });

  it("배선 — 카드의 양도원인·고시일을 읽고, 지분 분할 둘째 카드는 첫 카드 값을 읽는다", () => {
    const base = createDefaultTransferFormData();
    const share = (id: string, o: object) => ({
      ...base.assets[0], assetId: id, assetKind: "land", acquisitionCause: "carryover_gift", ownershipNumerator: "1", ownershipDenominator: "2",
      carryover: { ...CARRYOVER_DEFAULTS, donorRelation: "lineal" as const, giftRegistryDate: "2023-02-01" }, ...o,
    });
    const first = share("s1", { transferCause: "public_expropriation", expropriationNoticeDate: "2025-08-01" });
    const second = share("s2", {});
    render(<CarryoverGiftBlock asset={first as never} transferDate="2027-03-15" onChange={vi.fn()} />);
    expect(screen.getByText(/협의매수·수용 — 배제됨/)).toBeTruthy();
    cleanup();
    render(<CarryoverGiftBlock asset={second as never} transferDate="2027-03-15" onChange={vi.fn()} />);
    expect(screen.queryByText(/협의매수·수용 — 배제됨/)).toBeNull(); // 폼 밖 카드 — 자기 값(수용 아님)
    cleanup();
    useCalcWizardStore.setState({ formData: { ...base, assetSplitMode: "fractional", assets: [first, second] } as never });
    try {
      render(<CarryoverGiftBlock asset={second as never} transferDate="2027-03-15" onChange={vi.fn()} />);
      expect(screen.getByText(/협의매수·수용 — 배제됨/)).toBeTruthy();
    } finally {
      cleanup();
      useCalcWizardStore.getState().reset();
    }
  });

  it("고시일이 비면 칸이 있는 카드를 알려 준다 — 지분 분할 둘째 카드에는 ② 양도정보 칸이 없어 첫 번째 자산을 가리킨다", () => {
    const base = createDefaultTransferFormData();
    const gift = { ...CARRYOVER_DEFAULTS, donorRelation: "lineal" as const, giftRegistryDate: "2023-02-01" };
    const card = (id: string, o: object = {}) => ({
      ...base.assets[0], assetId: id, assetKind: "land", transferCause: "public_expropriation", acquisitionCause: "carryover_gift", ownershipNumerator: "1", ownershipDenominator: "2", carryover: gift, ...o,
    });
    const textOf = (split: "fractional" | "companion", index: number, o: object = {}) => {
      const assets = [card("s1", o), card("s2", o)];
      useCalcWizardStore.setState({ formData: { ...base, assetSplitMode: split, assets } as never });
      render(<CarryoverGiftBlock asset={assets[index] as never} transferDate="2027-03-15" onChange={vi.fn()} />);
      const text = verdict();
      cleanup();
      return text;
    };
    const FIRST = "첫 번째 자산의 ② 양도정보";
    try {
      for (const o of [{}, { carryover: { ...gift, exclusionDeclared: declared } }]) {
        expect(textOf("fractional", 1, o)).toContain(`${FIRST}의 「공익수용·협의매수」에서 고시일을 입력하`);
        // 첫 카드와 함께 양도 카드에는 그 칸이 있다
        for (const own of [textOf("fractional", 0, o), textOf("companion", 1, o)]) {
          expect(own).toContain("② 양도정보의 「공익수용·협의매수」에서 고시일을 입력하");
          expect(own).not.toContain(FIRST);
        }
      }
      // 토지·건물 파트 이월과세 카드도 같은 판정 표시를 쓴다
      const parts = [card("s1"), card("s2", { landCarryover: gift })];
      useCalcWizardStore.setState({ formData: { ...base, assetSplitMode: "fractional", assets: parts } as never });
      render(<LandCarryoverCard asset={parts[1] as never} transferDate="2027-03-15" onChange={vi.fn()} />);
      expect(verdict()).toContain(FIRST);
    } finally {
      cleanup();
      useCalcWizardStore.getState().reset();
    }
  });
});

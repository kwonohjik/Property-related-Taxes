/**
 * @vitest-environment jsdom
 *
 * ⑤⑦ render — 위기 취득 특례 취득 경위 배제(집행기준 104-0-9·10)의 화면.
 *  · ⑤ 증여 3택 위젯 — 노출 술어(`giftCrisisOriginAsked`) 경계, 두 입구(판정 메뉴 Step3 · 계산기 `CompanionAcquisitionCauseSection`)가 같은 위젯을 쓴다
 *  · ⑤ 상속 토글 안내 한 줄 — 칸을 새로 받지 않고 기존 토글 설명에 붙는다
 *  · ⑦ 결과 줄 — 중과 카드 · 재개발 결과(카드 없음) · 판정 메뉴 영향 카드
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { GiftedSameHouseholdField } from "@/components/calc/transfer/GiftedSameHouseholdField";
import { InheritedSameHouseholdField } from "@/components/calc/transfer/InheritedSameHouseholdField";
import { InheritedCohabitationCard } from "@/components/calc/transfer/InheritedCohabitationCard";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { Step3 } from "@/app/calc/one-house-exemption/steps/Step3";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { SurchargeHoldingStartLine, holdingStartLineApplies } from "@/components/calc/results/surcharge/SurchargeHoldingStartLine";
import { SurchargeRateImpactCard } from "@/components/calc/results/surcharge/SurchargeRateImpactCard";
import { CRISIS_ORIGIN_HOUSEHOLD_CONFLICT_NOTICE, crisisOriginNotice } from "@/lib/tax-engine/multi-house-surcharge-crisis-origin";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import type { SurchargeRateImpact } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

afterEach(cleanup);

const TESTID = "gift-donor-household-at-gift";
const gift = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "housing",
    acquisitionCause: "gift",
    acquisitionDate: "2010-06-01",
    donorAcquisitionDate: "2000-01-01",
    giftDonorRelation: "lineal",
    giftSameHousehold: "no",
    giftDonorDeceased: false,
    ...over,
  }) as AssetForm;

describe("⑤ 증여 3택 위젯 — 노출 경계", () => {
  it("창 안 + 「계속 같은 세대」 아님이면 3택(모름 포함)이 보이고, 고르면 patch를 올린다", () => {
    const onChange = vi.fn();
    render(<GiftedSameHouseholdField asset={gift()} onChange={onChange} />);
    expect(screen.getByTestId(TESTID)).toBeTruthy();
    expect(screen.getByTestId(`${TESTID}-same`)).toBeTruthy();
    expect(screen.getByTestId(`${TESTID}-separate`)).toBeTruthy();
    fireEvent.click(screen.getByTestId(`${TESTID}-unknown`));
    expect(onChange).toHaveBeenCalledWith({ giftDonorHouseholdAtGift: "unknown" });
    fireEvent.click(screen.getByTestId(`${TESTID}-same`));
    expect(onChange).toHaveBeenCalledWith({ giftDonorHouseholdAtGift: "same" });
  });
  it("저장된 답은 선택 상태로 그린다", () => {
    render(<GiftedSameHouseholdField asset={gift({ giftDonorHouseholdAtGift: "separate" })} onChange={vi.fn()} />);
    expect((screen.getByTestId(`${TESTID}-separate`) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId(`${TESTID}-same`) as HTMLInputElement).checked).toBe(false);
  });
  for (const [label, over, shown] of [
    ["취득일 2009-03-15(창 밖)", { acquisitionDate: "2009-03-15" }, false],
    ["취득일 2009-03-16(창 시작)", { acquisitionDate: "2009-03-16" }, true],
    ["취득일 2012-12-31(창 끝)", { acquisitionDate: "2012-12-31" }, true],
    ["취득일 2013-01-01(창 밖)", { acquisitionDate: "2013-01-01" }, false],
    ["계속 같은 세대 = 예", { giftSameHousehold: "yes" as const, giftHouseholdHoldingStartDate: "2001-01-01" }, false],
    ["계속 같은 세대 = 예 + 증여자 사망", { giftSameHousehold: "yes" as const, giftDonorDeceased: true }, true],
    ["계속 같은 세대 = 재결합(배우자)", { giftSameHousehold: "rejoined" as const, giftDonorRelation: "spouse" as const }, true],
    ["주택이 아님", { assetKind: "land" as const }, false],
  ] as const) {
    it(`${label} → ${shown ? "보인다" : "없다"}`, () => {
      render(<GiftedSameHouseholdField asset={gift(over as Partial<AssetForm>)} onChange={vi.fn()} />);
      expect(!!screen.queryByTestId(TESTID)).toBe(shown);
    });
  }
  it("`crisisOrigin={false}`(판정 메뉴 1주택)는 같은 입력에도 묻지 않는다", () => {
    render(<GiftedSameHouseholdField asset={gift()} onChange={vi.fn()} crisisOrigin={false} />);
    expect(screen.queryByTestId(TESTID)).toBeNull();
  });
});

describe("⑤ 두 입구 — 판정 메뉴 Step3(중과 메뉴만) · 계산기 CompanionAcquisitionCauseSection", () => {
  const form = (): OneHouseJudgmentFormData =>
    ({ ...createInitialOneHouseJudgmentForm(), assets: [gift()], transferDate: "2026-06-01", contractTotalPrice: "900000000", isOneHousehold: true }) as unknown as OneHouseJudgmentFormData;

  it("판정 메뉴 — 중과 메뉴에서는 보이고 1주택 메뉴에서는 보이지 않는다", () => {
    render(<Step3 form={form()} onChange={vi.fn()} menu="surcharge" />);
    expect(screen.getByTestId(TESTID)).toBeTruthy();
    cleanup();
    render(<Step3 form={form()} onChange={vi.fn()} menu="one_house" />);
    expect(screen.queryByTestId(TESTID)).toBeNull();
  });
  it("계산기 — 첫 자산의 증여 주택이면 같은 위젯이 보이고, 첫 자산이 아니면(함께 양도) 없다", () => {
    render(<CompanionAcquisitionCauseSection asset={gift()} onChange={vi.fn()} isNewConstruction={false} transferDate="2026-06-01" />);
    expect(screen.getByTestId(TESTID)).toBeTruthy();
    cleanup();
    render(<CompanionAcquisitionCauseSection asset={gift()} onChange={vi.fn()} isNewConstruction={false} transferDate="2026-06-01" isNonPrimaryAsset />);
    expect(screen.queryByTestId(TESTID)).toBeNull();
  });
});

describe("⑤ 상속 토글 안내 한 줄 — 칸 없이 기존 토글 설명에 붙는다", () => {
  const inh = (acquisitionDate: string): AssetForm => ({ ...gift({ acquisitionCause: "inheritance", acquisitionDate }), decedentAcquisitionDate: "2000-01-01" }) as AssetForm;
  it("판정 메뉴 토글 — 중과 메뉴(`crisisOrigin`)이고 상속개시일이 창 안일 때만", () => {
    render(<InheritedSameHouseholdField asset={inh("2010-06-01")} onChange={vi.fn()} crisisOrigin />);
    expect(screen.getByTestId("inherited-crisis-origin-hint").textContent).toMatch(/집행기준 104-0-10/);
    cleanup();
    render(<InheritedSameHouseholdField asset={inh("2010-06-01")} onChange={vi.fn()} />);
    expect(screen.queryByTestId("inherited-crisis-origin-hint")).toBeNull();
    cleanup();
    render(<InheritedSameHouseholdField asset={inh("2013-01-01")} onChange={vi.fn()} crisisOrigin />);
    expect(screen.queryByTestId("inherited-crisis-origin-hint")).toBeNull();
  });
  it("계산기 토글 — 창 안(2009-03-16 · 2012-12-31)이면 있고 창 밖(2009-03-15 · 2013-01-01)이면 없다", () => {
    for (const [d, shown] of [["2009-03-15", false], ["2009-03-16", true], ["2012-12-31", true], ["2013-01-01", false]] as const) {
      render(<InheritedCohabitationCard asset={inh(d)} onChange={vi.fn()} />);
      expect(!!screen.queryByTestId("inherited-crisis-origin-hint"), d).toBe(shown);
      cleanup();
    }
  });
});

describe("⑦ 결과 줄 — 취득 경위 echo", () => {
  const bar = { kind: "same_household_gift", confirmed: true, date: "2010-06-01" } as const;
  const detail = (over: Record<string, unknown> = {}) => ({
    effectiveHouseCount: 2, rawHouseCount: 2, excludedHouses: [], exclusionReasons: [], isRegulatedAtTransfer: true,
    warnings: [crisisOriginNotice(bar)], ...over,
  });

  it("중과 카드 — echo가 있으면 경위 줄과 경고(심판례 안내)가 함께 보이고 「세율 가산 없음」 줄은 없다", () => {
    render(<MultiHouseSurchargeDetailCard detail={detail({ crisisOriginBar: bar })} />);
    const line = screen.getByTestId("surcharge-crisis-origin-bar");
    expect(line.getAttribute("data-kind")).toBe("same_household_gift");
    expect(line.textContent).toMatch(/같은 세대원\(증여자\)으로부터 증여받은 주택/);
    expect(line.textContent).toMatch(/집행기준 104-0-10/);
    expect(document.body.textContent).toContain(CRISIS_ORIGIN_HOUSEHOLD_CONFLICT_NOTICE);
    expect(document.body.textContent).not.toMatch(/중과세율 배제\(기본세율\) 적용/);
  });
  it("중과 카드 — echo가 없으면 줄이 없다(부정 짝)", () => {
    render(<MultiHouseSurchargeDetailCard detail={detail({ warnings: [] })} />);
    expect(screen.queryByTestId("surcharge-crisis-origin-bar")).toBeNull();
  });
  it("모름(confirmed=false)이면 그렇게 읽었음을 줄에 덧붙인다 · 상가 경위는 집행기준 104-0-9", () => {
    render(<MultiHouseSurchargeDetailCard detail={detail({ crisisOriginBar: { ...bar, confirmed: false } })} />);
    expect(screen.getByTestId("surcharge-crisis-origin-bar").textContent).toMatch(/해당하는 것으로 보았습니다/);
    cleanup();
    render(<MultiHouseSurchargeDetailCard detail={detail({ crisisOriginBar: { kind: "original_member_shop", confirmed: true, date: "2011-05-01" } })} />);
    expect(screen.getByTestId("surcharge-crisis-origin-bar").textContent).toMatch(/집행기준 104-0-9/);
  });

  const evaluation = (over: Partial<MultiHouseSurchargeResult> = {}) =>
    ({ crisisOriginBar: bar, surchargeApplicable: true, surchargeType: "multi_house_2", isSurchargeSuspended: false, warnings: [], ...over }) as unknown as MultiHouseSurchargeResult;
  // SR1225-38 — 재개발 결과 `warnings`가 엔진 안내문을 싣게 돼 이 컴포넌트는 줄만 그린다(종전 「안내문도 그린다」 단언을 반전)
  it("카드 없는 결과(재개발) — 줄만 그리고 엔진 안내문은 결과 경고 카드에 맡긴다", () => {
    render(<SurchargeHoldingStartLine evaluation={evaluation()} cardShown={false} />);
    expect(screen.getByTestId("surcharge-crisis-origin-bar")).toBeTruthy();
    expect(document.body.textContent).not.toContain(CRISIS_ORIGIN_HOUSEHOLD_CONFLICT_NOTICE);
  });
  it("카드가 있으면 같은 사실을 두 번 그리지 않는다 · 한시 유예(세율 가산 없음)면 그리지 않는다 · hasAny 술어와 한 몸", () => {
    const { container } = render(<SurchargeHoldingStartLine evaluation={evaluation()} cardShown />);
    expect(container.innerHTML).toBe("");
    cleanup();
    const suspended = evaluation({ surchargeApplicable: false, isSurchargeSuspended: true });
    const r = render(<SurchargeHoldingStartLine evaluation={suspended} cardShown={false} />);
    expect(r.container.innerHTML).toBe("");
    expect(holdingStartLineApplies(suspended)).toBe(false);
    expect(holdingStartLineApplies(evaluation())).toBe(true);
    expect(holdingStartLineApplies(evaluation({ crisisOriginBar: undefined }))).toBe(false);
  });

  const impact = (over: Partial<SurchargeRateImpact> = {}) =>
    ({ surchargeType: "multi_house_2", isRateSurchargeApplied: true, addonRate: 0.2, lthdExcluded: true, suspension: null, rateSurchargeStatutoryExcluded: false, isUnregistered: false, shortTerm: null, shortTermNote: null, crisisOriginBar: bar, ...over }) as unknown as SurchargeRateImpact;
  it("판정 메뉴 영향 카드 — 세율 가산이 걸릴 때 경위 행을 낸다 · 없거나 가산이 없으면 낸다고 하지 않는다", () => {
    render(<SurchargeRateImpactCard rateImpact={impact()} />);
    expect(screen.getByTestId("surcharge-rate-crisis-origin").textContent).toMatch(/같은 세대원\(증여자\)/);
    cleanup();
    render(<SurchargeRateImpactCard rateImpact={impact({ crisisOriginBar: undefined })} />);
    expect(screen.queryByTestId("surcharge-rate-crisis-origin")).toBeNull();
    cleanup();
    render(<SurchargeRateImpactCard rateImpact={impact({ isRateSurchargeApplied: false, addonRate: null })} />);
    expect(screen.queryByTestId("surcharge-rate-crisis-origin")).toBeNull();
  });
});

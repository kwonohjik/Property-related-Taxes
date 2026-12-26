/**
 * @vitest-environment jsdom
 *
 * ⑤⑦ 증여·상속으로 받은 나중 부수토지의 동일세대 질문 — 노출·선택·날짜 칸·Step4 안내·결과 카드.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { LandExclusionExemptBasisCard } from "@/components/calc/results/shared/LandExclusionExemptBasisCard";
import { createDefaultTransferFormData, useCalcWizardStore, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
const asset = (o: Record<string, unknown>): AssetForm => ({ ...makeDefaultAsset(1), ...MAPO, assetKind: "housing", ...o }) as AssetForm;
const d1 = (cause: string, landDate: string, o: Record<string, unknown> = {}) =>
  asset({
    acquisitionCause: "purchase", acquisitionDate: "2015-03-15", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: landDate,
    landAcquisitionCause: cause, landCauseHost: "purchase", ...o,
  });
const house = () => asset({ assetId: "h", acquisitionCause: "purchase", acquisitionDate: "2015-03-15" });
const card = (o: Record<string, unknown>) =>
  ({ ...makeDefaultAsset(2), ...MAPO, assetKind: "land", landNature: "appurtenant", acquisitionDate: "2021-03-15", ...o }) as AssetForm;

function setForm(assets: AssetForm[], o: Partial<TransferFormData> = {}) {
  const form = { ...createDefaultTransferFormData(), transferDate: "2026-06-10", assets, ...o } as TransferFormData;
  useCalcWizardStore.setState({ formData: form });
  return form;
}

function mount(target: AssetForm, others: AssetForm[] = []) {
  setForm([...others, target]);
  const onChange = vi.fn();
  const r = render(<CompanionAcquisitionCauseSection asset={target} onChange={onChange} isNewConstruction={target.acquisitionCause === "newConstruction"} isNonPrimaryAsset={others.length > 0} />);
  return { ...r, onChange, count: (field: string) => r.container.querySelectorAll(`[data-field="${field}"]`).length };
}

describe("⑤ 분리취득 주택", () => {
  it("증여 — 질문 1개 · 선택하면 그 필드를 쓴다 · 미응답 안내", () => {
    const m = mount(d1("gift", "2019-03-15"));
    expect(m.count("landGiftSameHousehold")).toBe(1);
    expect(m.count("landDecedentSameHousehold")).toBe(0);
    expect(m.count("landDonorAcquisitionDate")).toBe(0);
    expect(screen.getByTestId("land-household-unanswered")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("예 — 계속 같은 세대"));
    expect(m.onChange).toHaveBeenCalledWith({ landGiftSameHousehold: "yes" });
  });

  it("증여 「예」 — 토지 증여자 취득일 칸 1개", () => {
    const m = mount(d1("gift", "2019-03-15", { landGiftSameHousehold: "yes" }));
    expect(m.count("landDonorAcquisitionDate")).toBe(1);
    expect(screen.queryByTestId("land-household-unanswered")).toBeNull();
  });

  it("상속 — 상속 질문만", () => {
    const m = mount(d1("inheritance", "2019-03-15"));
    expect(m.count("landDecedentSameHousehold")).toBe(1);
    expect(m.count("landGiftSameHousehold")).toBe(0);
  });

  it("이월과세 토지 — 증여 질문 1개 · 증여자 취득일 칸을 새로 만들지 않는다", () => {
    const m = mount(d1("carryover_gift", "2019-03-15", {
      landGiftSameHousehold: "yes", landCarryover: { ...CARRYOVER_DEFAULTS, giftRegistryDate: "2019-03-15", donorRelation: "lineal" },
    }));
    expect(m.count("landGiftSameHousehold")).toBe(1);
    expect(m.count("landDonorAcquisitionDate")).toBe(0);
    expect(m.count("landCarryover.donorAcquisitionDate")).toBe(1);
  });

  it("신축 호스트도 1개", () => {
    const m = mount(d1("gift", "2019-03-15", { acquisitionCause: "newConstruction", landCauseHost: "newConstruction" }));
    expect(m.count("landGiftSameHousehold")).toBe(1);
  });

  it("1세대1주택이 아니면 묻지 않는다", () => {
    const target = d1("gift", "2019-03-15");
    setForm([target], { isOneHousehold: false });
    const r = render(<CompanionAcquisitionCauseSection asset={target} onChange={vi.fn()} isNewConstruction={false} isNonPrimaryAsset={false} />);
    expect(r.container.querySelectorAll('[data-field="landGiftSameHousehold"]')).toHaveLength(0);
  });

  it.each([
    ["매매 토지", d1("", "2019-03-15")],
    ["해제 뒤 증여", d1("gift", "2023-03-15")],
    ["토지가 먼저", d1("gift", "2014-03-15")],
    ["춘천", d1("gift", "2019-03-15", { regionCode: "5111010100", addressJibun: "강원특별자치도 춘천시 봉의동 1-1" })],
  ])("묻지 않는다 — %s", (_n, a) => {
    const m = mount(a);
    expect(m.count("landGiftSameHousehold")).toBe(0);
    expect(m.count("landDecedentSameHousehold")).toBe(0);
  });
});

describe("⑤ 부수토지 카드", () => {
  it.each([
    ["gift", "landGiftSameHousehold", {}],
    ["inheritance", "landDecedentSameHousehold", {}],
    ["carryover_gift", "landGiftSameHousehold", { acquisitionDate: "", carryover: { ...CARRYOVER_DEFAULTS, giftRegistryDate: "2021-03-15", donorRelation: "lineal" } }],
  ])("%s — 질문 1개", (cause, field, o) => {
    const m = mount(card({ acquisitionCause: cause, ...o }), [house()]);
    expect(m.count(field)).toBe(1);
  });

  it("증여 「예」 — 증여자 취득일이 필수라고 안내", () => {
    const m = mount(card({ acquisitionCause: "gift", landGiftSameHousehold: "yes" }), [house()]);
    expect(m.container.textContent).toContain("필수 — 같은 세대면 이 날부터 토지분 거주요건을 판정합니다.");
  });

  it("주택보다 먼저 취득한 카드는 묻지 않는다", () => {
    const m = mount(card({ acquisitionCause: "gift", acquisitionDate: "2014-03-15" }), [house()]);
    expect(m.count("landGiftSameHousehold")).toBe(0);
  });
});

describe("Step4 안내 — 답에 따라", () => {
  const guide = (o: Record<string, unknown>) => {
    const form = setForm([d1("gift", "2021-03-15", o)], { isOneHousehold: true, householdHousingCount: "1" });
    render(<Step4 form={form} onChange={vi.fn()} />);
    return screen.queryByTestId("later-land-residence-guide")?.textContent ?? null;
  };
  it("미응답·아니오는 안내", () => {
    expect(guide({ landGiftSameHousehold: "" })).toContain("2년 거주해야");
    cleanup();
    expect(guide({ landGiftSameHousehold: "no" })).not.toContain("취득일부터의 거주");
  });
  it("예 · 증여자 취득일에도 조정 → 기산일을 덧붙인다", () => {
    expect(guide({ landGiftSameHousehold: "yes", landDonorAcquisitionDate: "2019-03-15" })).toContain("증여자 취득일부터의 거주를 셉니다");
  });
  it("예 · 요건이 거둬지면 안내하지 않는다", () => {
    expect(guide({ landGiftSameHousehold: "yes", landDonorAcquisitionDate: "2016-03-01" })).toBeNull();
  });
});

describe("Step4 직접 입력 칸 안내 — 동일세대 답과 어긋나지 않는다", () => {
  it.each([
    ["증여 예", d1("gift", "2021-03-15", { landGiftSameHousehold: "yes", landDonorAcquisitionDate: "2019-03-15" })],
    ["상속 예", d1("inheritance", "2021-03-15", { landDecedentSameHousehold: "yes", landDecedentAcquisitionDate: "2019-03-15" })],
  ])("%s — 토지 보유기간 상한 문장은 장기보유특별공제만 말한다", (_n, a) => {
    const form = setForm([{ ...a, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "12" } as AssetForm], {
      isOneHousehold: true, householdHousingCount: "1",
    });
    render(<Step4 form={form} onChange={vi.fn()} />);
    const hint = screen.getByTestId("residence-land-holding-hint").textContent ?? "";
    expect(hint).toContain("토지분 거주기간은 토지 보유기간 안의 거주만 셉니다(장기보유특별공제 기준)");
    expect(hint).not.toContain("비과세");
  });
});

describe("⑦ 비과세 근거 카드", () => {
  it("다시 판정한 결론은 증여자 취득일부터라고 말한다", () => {
    const t = render(
      <LandExclusionExemptBasisCard result={{ housingLandExemptExclusion: { excessLand: false, laterLand: true, laterLandCause: "residence", laterLandRejudgedFrom: "gift" }, exemptReason: "1세대1주택 비과세" }} />,
    ).container.textContent;
    expect(t).toContain("증여자 취득일부터 세어도 거주요건을 채우지 못한 부수토지분");
  });
});

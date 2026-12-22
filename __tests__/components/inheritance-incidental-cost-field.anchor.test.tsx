/**
 * anchor — ⑤ 상속·증여 「취득세 등 부대비용」 칸 노출 = ④ 전송 술어(`inheritanceIncidentalCostShown`).
 * 계획서 `docs/00-pm/mokdong-share-followups.plan.md` §7.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | UF-1 | 상속 · 의제취득일 이후 주택 | 상속 취득가액 의제 섹션 안에 칸(`inheritanceIncidentalCost`) |
 * | UF-2 | 상속 · 소유자 분리(D-1) | 칸 없음 · 닫힘 안내 |
 * | UF-3 | 증여 · 일반 | 증여 신고가액 아래 칸 · 부담부증여(신고가액 칸 없음)는 칸 없음 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { InheritedAcquisitionDeemedSection } from "@/components/calc/transfer/InheritedAcquisitionDeemedSection";
import { CompanionAcqGiftBlock } from "@/components/calc/transfer/CompanionAcqGiftBlock";
import { InheritanceIncidentalCostField } from "@/components/calc/transfer/inheritance/InheritanceIncidentalCostField";

afterEach(() => cleanup());

const inh = (o: Partial<AssetForm> = {}) =>
  ({ ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2010-01-01", inheritanceStartDate: "2010-01-01", ...o }) as AssetForm;

const giftBlock = (asset: AssetForm, isBurdenedGift = false) => (
  <CompanionAcqGiftBlock
    acquisitionDate={asset.acquisitionDate}
    onAcquisitionDateChange={() => {}}
    donorAcquisitionDate=""
    onDonorAcquisitionDateChange={() => {}}
    fixedAcquisitionPrice=""
    onFixedAcquisitionPriceChange={() => {}}
    isBurdenedGift={isBurdenedGift}
    incidentalCostSlot={<InheritanceIncidentalCostField asset={asset} onChange={() => {}} />}
  />
);

describe("⑤ 취득세 등 부대비용 칸", () => {
  it("UF-1 상속 의제취득일 이후 → 의제 섹션 안에 칸", () => {
    const c = render(<InheritedAcquisitionDeemedSection asset={inh()} onChange={() => {}} />).container;
    expect(c.querySelector('[data-field="inheritanceIncidentalCost"]')).not.toBeNull();
    expect(c.textContent).toContain("상속 취득세 등 부대비용");
  });
  it("UF-2 소유자 분리 → 칸 없음 · 닫힘 안내", () => {
    const c = render(<InheritedAcquisitionDeemedSection asset={inh({ selfOwns: "building_only" })} onChange={() => {}} />).container;
    expect(c.querySelector('[data-field="inheritanceIncidentalCost"]')).toBeNull();
    expect(c.querySelector('[data-testid="inheritance-incidental-cost-closed"]')?.textContent).toContain("토지·건물 중 한쪽만 소유한 자산은");
  });
  it("UF-3 증여 → 신고가액 아래 칸 · 부담부증여 블록은 칸 없음", () => {
    const g = inh({ acquisitionCause: "gift" });
    const c = render(giftBlock(g)).container;
    expect(c.querySelector('[data-field="inheritanceIncidentalCost"]')).not.toBeNull();
    expect(c.textContent).toContain("증여 취득세 등 부대비용");
    cleanup();
    const c2 = render(giftBlock(inh({ acquisitionCause: "gift", transferType: "burdened_gift" }), true)).container;
    expect(c2.querySelector('[data-field="inheritanceIncidentalCost"]')).toBeNull();
  });
});

/**
 * anchor — ⑤ 상속·증여 「취득세 등 부대비용」 칸 노출 = ④ 전송 술어(`inheritanceIncidentalCostShown`).
 * 계획서 `docs/00-pm/mokdong-share-followups.plan.md` §7.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | UF-1 | 상속 · 의제취득일 이후 주택 | 상속 취득가액 의제 섹션 안에 칸(`inheritanceIncidentalCost`) |
 * | UF-2 | 상속 · 소유자 분리(2차 C-4) · 다필지(Q-2 a) | 소유자 분리는 칸 + 「본인 소유 건물분」 안내 · 다필지는 칸 없음 + 필지 취득가액 칸 안내 |
 * | UF-4 | D2 건물 파트 · 부담부증여 실지취득가액 아래(2차 C-2·C-3) | 「건물 상속 …」·「증여자 상속 …」 라벨 |
 * | UF-3 | 증여 · 일반 | 증여 신고가액 아래 칸 · 부담부증여(신고가액 칸 없음)는 칸 없음 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { InheritedAcquisitionDeemedSection } from "@/components/calc/transfer/InheritedAcquisitionDeemedSection";
import { CompanionAcqGiftBlock } from "@/components/calc/transfer/CompanionAcqGiftBlock";
import { InheritanceIncidentalCostField } from "@/components/calc/transfer/inheritance/InheritanceIncidentalCostField";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { BurdenedGiftBlock } from "@/components/calc/transfer/BurdenedGiftBlock";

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
  it("UF-2 소유자 분리 → 칸 + 소유 파트 안내 · 다필지 → 칸 없음 + 필지 칸 안내", () => {
    const own = inh({ selfOwns: "building_only", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2005-01-01" });
    const c = render(<InheritedAcquisitionDeemedSection asset={own} onChange={() => {}} />).container;
    expect(c.querySelector('[data-field="inheritanceIncidentalCost"]')).not.toBeNull();
    expect(c.textContent).toContain("본인 소유 건물분으로 낸 취득세");
    cleanup();
    const land = inh({ assetKind: "land", parcelMode: true, parcels: [{ id: "p1" }] as unknown as AssetForm["parcels"] });
    const c2 = render(<InheritanceIncidentalCostField asset={land} onChange={() => {}} />).container;
    expect(c2.querySelector('[data-field="inheritanceIncidentalCost"]')).toBeNull();
    expect(c2.querySelector('[data-testid="inheritance-incidental-cost-closed"]')?.textContent).toContain("필지마다 「취득가액」 칸에");
  });
  it("UF-4a 화면 위치 — D2는 건물 파트 카드에 1칸 · 부담부증여는 실지취득가액 아래 1칸(기준시가 모드는 없음)", () => {
    const d2 = inh({ hasSeperateLandAcquisitionDate: true, landCauseHost: "inheritance", landAcquisitionCause: "purchase", landAcquisitionDate: "2005-01-01" });
    const c = render(<CompanionAcquisitionCauseSection asset={d2} onChange={() => {}} isNewConstruction={false} />).container;
    const f = c.querySelectorAll('[data-field="inheritanceIncidentalCost"]');
    expect(f.length).toBe(1);
    expect(f[0].closest('[data-testid="inheritance-incidental-cost"]')?.textContent).toContain("건물 상속 취득세 등 부대비용");
    cleanup();
    const bg = (o: Partial<AssetForm>) => inh({ transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgAcquisitionMethod: "actual", ...o });
    const c2 = render(<BurdenedGiftBlock asset={bg({})} onChange={() => {}} transferDate="2026-02-16" />).container;
    expect(c2.querySelectorAll('[data-field="inheritanceIncidentalCost"]').length).toBe(1);
    cleanup();
    const c3 = render(<BurdenedGiftBlock asset={bg({ bgValuationMode: "sangjeungbeop_standard" })} onChange={() => {}} transferDate="2026-02-16" />).container;
    expect(c3.querySelectorAll('[data-field="inheritanceIncidentalCost"]').length).toBe(0);
  });
  it("UF-4 D2 건물 파트 · 부담부증여 — 라벨", () => {
    const c = render(<InheritanceIncidentalCostField asset={inh({})} onChange={() => {}} part="building" />).container;
    expect(c.textContent).toContain("건물 상속 취득세 등 부대비용");
    cleanup();
    const c2 = render(<InheritanceIncidentalCostField asset={inh({ transferType: "burdened_gift" })} onChange={() => {}} burdenedGift />).container;
    expect(c2.textContent).toContain("증여자 상속 취득세 등 부대비용");
    expect(c2.textContent).toContain("채무비율만큼");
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

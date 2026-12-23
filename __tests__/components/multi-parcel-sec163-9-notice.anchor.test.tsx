/**
 * anchor — ⑤ 다필지 상속·증여 토지: 자산 단위 평가액·§164·환산·부대비용 칸 대신 필지 칸 안내(3차 C-4 · PR-F · Q-4 a).
 * 숨김 = ④ 미전송 = ⑧ 요구 해제(`multiParcelIgnoresAssetSec163_9`). route 축은 `__tests__/api/transfer.route.multi-parcel-sec163-9.anchor.test.ts`.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";

afterEach(() => cleanup());

const land = (o: Partial<AssetForm> = {}) =>
  ({
    ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: "inheritance", acquisitionDate: "2015-01-01", inheritanceStartDate: "2015-01-01",
    decedentAcquisitionDate: "2005-01-01", parcelMode: true, parcels: [{ id: "p1" }], ...o,
  }) as AssetForm;
const fields = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-field]")).map((e) => e.getAttribute("data-field"));
const show = (a: AssetForm) => render(<CompanionAcquisitionCauseSection asset={a} onChange={() => {}} isNewConstruction={false} />).container;
const NOTICE = '[data-testid="multi-parcel-sec163-9-notice"]';

describe("UF3-4 다필지 상속·증여 — 필지 칸 안내", () => {
  it("상속 2015 — 평가액·부대비용 칸 없음 · 안내에 필지 칸 합산 문구", () => {
    const c = show(land());
    expect(c.querySelector(NOTICE)?.textContent).toContain("필지마다 「취득가액」 칸에 상속개시일(증여일) 평가액과 그 필지분 취득세 등 부대비용");
    expect(fields(c)).not.toContain("publishedValueAtInheritance");
    expect(fields(c)).not.toContain("inheritanceIncidentalCost");
    expect(c.querySelector('[data-testid="deemed-section-header"]')).toBeNull();
  });
  it("상속 1980(의제취득일 전) — 의제 섹션 없음", () => {
    const c = show(land({ acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1970-01-01" }));
    expect(c.querySelector(NOTICE)).not.toBeNull();
    expect(c.querySelector('[data-testid="deemed-section-header"]')).toBeNull();
  });
  it("증여 — 신고가액·부대비용 칸 없음 · 안내", () => {
    const c = show(land({ acquisitionCause: "gift" }));
    expect(c.querySelector(NOTICE)?.textContent).toContain("자산 전체의 증여 신고가액은 계산에 쓰이지 않으므로");
    expect(fields(c)).not.toContain("fixedAcquisitionPrice");
    expect(fields(c)).not.toContain("inheritanceIncidentalCost");
  });
  it("대조 — 다필지 해제면 평가액 칸과 부대비용 칸이 그대로 · 안내 없음", () => {
    const c = show(land({ parcelMode: false }));
    expect(c.querySelector(NOTICE)).toBeNull();
    expect(fields(c)).toContain("publishedValueAtInheritance");
    expect(fields(c)).toContain("inheritanceIncidentalCost");
    cleanup();
    const g = show(land({ parcelMode: false, acquisitionCause: "gift" }));
    expect(fields(g)).toContain("fixedAcquisitionPrice");
  });
});

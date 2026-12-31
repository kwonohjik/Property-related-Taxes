/**
 * anchor — 종합부동산세 주택 · 토지 항목 id: 같은 밀리초에 만들고 난수가 같아도 겹치지 않는다.
 *
 * 엔진은 주택별 결과를 `propertyId`로 `Map`에 모으므로(`comprehensive-tax.ts`) 겹친 id는 한 주택의 값이 다른 주택을 덮는다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useComprehensiveWizardStore } from "@/lib/stores/comprehensive-wizard-store";
import { makeProperty } from "@/lib/stores/comprehensive-wizard-store";

afterEach(() => vi.restoreAllMocks());

const freeze = () => {
  vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
  vi.spyOn(Math, "random").mockReturnValue(0.123456789);
};
const unique = (ids: string[]) => new Set(ids).size === ids.length;

describe("종합부동산세 항목 id", () => {
  it("주택 — makeProperty · addProperty", () => {
    freeze();
    const s = useComprehensiveWizardStore.getState();
    const ids = [makeProperty().id, makeProperty().id, s.addProperty(), s.addProperty()];
    expect(unique(ids), ids.join(" ")).toBe(true);
  });

  it("별도합산 토지 · 토지 필지", () => {
    freeze();
    const s = useComprehensiveWizardStore.getState();
    s.addSeparateLand();
    s.addSeparateLand();
    const separate = useComprehensiveWizardStore.getState().formData.landSeparate.map((l) => l.id);
    expect(separate.length).toBeGreaterThanOrEqual(2);
    expect(unique(separate), separate.join(" ")).toBe(true);
    const parcels = [s.addLandParcel("aggregate"), s.addLandParcel("aggregate"), s.addLandParcel("separate"), s.addLandParcel("separate")];
    expect(unique(parcels), parcels.join(" ")).toBe(true);
  });
});

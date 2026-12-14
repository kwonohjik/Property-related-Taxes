// @vitest-environment jsdom
/**
 * 집행기준 104의3-168의11-11·13·14 대조 후 화면 안내 4건 anchor (영 §168의11①2호다목·7호·11호).
 *
 * 계산은 바꾸지 않는다 — 법문·집행기준에 있는 요건이 화면에 보이는지만 고정한다.
 *   ① 7호 괄호: 허가·신고 없이 지은 창고용 건축물의 부속토지 포함
 *   ② 7호 집행기준: 재활용사업자의 재활용 가능자원 수집·보관 토지도 하치장
 *   ③ 11호 나목: 시장·군수·구청장 면허·허가·신고, 내수면양식업·육상등 내수양식업 한정 + 지소 범위
 *   ④ 2호다목: 주차장운영업=영위하는 자가 소유·노외주차장 (업종 선택 시에만 노출)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { OtherLandDetailSection } from "@/components/calc/transfer/nbl/OtherLandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { OTHER_LAND_HO_META } from "@/lib/tax-engine/non-business-land/other-land-ho-meta";

afterEach(cleanup);

function renderSection(patch: Record<string, unknown> = {}) {
  const asset = { ...makeDefaultAsset(1), ...patch } as ReturnType<typeof makeDefaultAsset>;
  return render(<OtherLandDetailSection asset={asset} onAssetChange={() => {}} />);
}

describe("[NBL-168-11] 집행기준 -11·-13·-14 안내", () => {
  it("① ② 7호 선택지 설명 — 허가·신고 없이 지은 창고 부속토지 + 재활용사업자 수집·보관 토지", () => {
    renderSection();
    const text = (screen.getByTestId("nbl-other-related-hatchang").closest("label")?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("허가·신고 없이 지은 창고용 건축물의 부속토지 포함");
    expect(text).toContain("재활용사업자의 재활용 가능자원 수집·보관 토지도 해당(집행기준)");
  });

  it("①·③ 법문 요약(requirement)·자기선언 고지에 법문 괄호가 들어 있다", () => {
    expect(OTHER_LAND_HO_META.hatchang.requirement).toContain("허가 또는 신고 없이 건축한 창고용 건축물의 부속토지를 포함한다");
    const fish = OTHER_LAND_HO_META.fish_farm_licensed;
    expect(fish.requirement).toContain("내수면양식업 및 육상등 내수양식업으로 한정");
    expect(fish.requirement).toContain("시장·군수 또는 구청장으로부터 면허 또는 허가를 받거나 시장·군수·구청장에게 신고");
    expect(fish.selfDeclaredNotice).toContain("댐·저수지·소류지 및 자연적으로 형성된 호소와 이들의 유지를 위한 부지");
    expect(fish.selfDeclaredNotice).toContain("시장·군수·구청장에게 신고한 자");
  });

  it("③ 11호 선택지 설명 — 시장·군수·구청장 + 내수면양식업·육상등 내수양식업 한정", () => {
    renderSection();
    const text = (screen.getByTestId("nbl-other-related-fish_farm_licensed").closest("label")?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("시장·군수·구청장의 면허·허가·신고어업");
    expect(text).toContain("내수면양식업·육상등 내수양식업에 한정");
  });

  it("④ 주차장운영업을 고르면 소유·노외주차장 안내가 보인다", () => {
    renderSection({ nblRevenueBusinessType: "parking_operation" });
    const notice = screen.getByTestId("nbl-revenue-parking-operation-notice").textContent ?? "";
    expect(notice).toContain("영위하는 자가 소유하고");
    expect(notice).toContain("노외주차장");
    expect(notice).toContain("영 §168의11①2호 다목");
  });

  it("④ 짝 — 다른 업종·해당 없음에서는 그 안내가 없다", () => {
    for (const bt of ["", "mineral_spring", "fish_farm_other", "wholesale_retail"]) {
      renderSection({ nblRevenueBusinessType: bt });
      expect(screen.queryByTestId("nbl-revenue-parking-operation-notice"), `업종=${bt || "없음"}`).toBeNull();
      cleanup();
    }
  });
});

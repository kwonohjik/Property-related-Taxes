// @vitest-environment jsdom
/**
 * 집행기준 104의3-168의11-18·20·21 대조 후 안내 보강 — 계산은 바꾸지 않는다.
 *   -18 임차인이 화훼 소매업 등 도소매업에 사용한 토지: 임차인 사용 기간·수입금액 기준 (12호 도소매업 선택 시)
 *   -20 제외신청서를 내지 않은 경우의 순위(소칙 §83조의4 ⑰ 단서): 세대주 → 배우자 → 연장자 / 면적이 큰 필지 → 먼저 취득
 *   -21 먼저 양도한 나지에 13호를 적용받았다면 이 토지는 그 양도일 이후부터만 13호
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { OtherLandDetailSection } from "@/components/calc/transfer/nbl/OtherLandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import type { NonBusinessLandInput } from "@/lib/tax-engine/non-business-land/types";
import {
  NBL_STATE_HISTORY_VACANT_LOT_APPLIED_NOTICE,
  NBL_STATE_HISTORY_VACANT_LOT_TAX_CHANGE_APPLIED_NOTICE,
  NBL_VACANT_LOT_MULTI_PARCEL_SENTENCE,
  NBL_VACANT_LOT_SELF_DECLARED_NOTICE,
  NBL_VACANT_LOT_SELF_DECLARED_WITH_HOUSE_PERIODS_NOTICE,
} from "@/lib/tax-engine/nbl-confirm-notices";

afterEach(cleanup);

function renderSection(patch: Record<string, unknown> = {}) {
  const asset = { ...makeDefaultAsset(1), ...patch } as ReturnType<typeof makeDefaultAsset>;
  return render(<OtherLandDetailSection asset={asset} onAssetChange={() => {}} />);
}

describe("[NBL-168-11-18] 임차인 도소매업 안내", () => {
  it("도소매업을 고르면 임차인 사용 기간·수입금액 안내가 보인다", () => {
    renderSection({ nblRevenueBusinessType: "wholesale_retail" });
    const t = screen.getByTestId("nbl-revenue-tenant-use-notice").textContent ?? "";
    expect(t).toContain("임차인이 이 토지에서 도소매업(예: 화훼 소매업)을 한 경우");
    expect(t).toContain("연간수입금액 비율이 10% 이상");
    expect(t).toContain("집행기준 104의3-168의11-18");
  });

  it("짝 — 다른 업종·해당 없음에서는 없다", () => {
    for (const bt of ["", "parking_operation", "mineral_spring", "landscaping_floriculture"]) {
      renderSection({ nblRevenueBusinessType: bt });
      expect(screen.queryByTestId("nbl-revenue-tenant-use-notice"), `업종=${bt || "없음"}`).toBeNull();
      cleanup();
    }
  });
});

describe("[NBL-168-11-20·21] 13호 다필지 순위·직전 양도 나지", () => {
  it("공통 문장 — 순위 내용과 직전 양도 효과를 모두 담는다", () => {
    const t = NBL_VACANT_LOT_MULTI_PARCEL_SENTENCE;
    expect(t).toContain("세대주 → 세대주의 배우자 → 연장자가 소유한 나지");
    expect(t).toContain("면적이 큰 필지 → 먼저 취득한 필지");
    expect(t).toContain("소득세법 시행규칙 §83조의4 ⑰⑱");
    expect(t).toContain("먼저 양도한 나지에 이 호(무주택 1세대 나지)를 적용받았다면 이 토지는 그 양도일 이후부터만");
    expect(t).toContain("집행기준 104의3-168의11-21");
  });

  it("13호 고지 4종 모두 공통 문장을 싣는다", () => {
    for (const n of [
      NBL_VACANT_LOT_SELF_DECLARED_NOTICE,
      NBL_VACANT_LOT_SELF_DECLARED_WITH_HOUSE_PERIODS_NOTICE,
      NBL_STATE_HISTORY_VACANT_LOT_APPLIED_NOTICE,
      NBL_STATE_HISTORY_VACANT_LOT_TAX_CHANGE_APPLIED_NOTICE,
    ]) {
      expect(n).toContain(NBL_VACANT_LOT_MULTI_PARCEL_SENTENCE);
    }
  });

  it("13호를 인정한 판정 결과의 경고에 그 문장이 실제로 실린다", () => {
    const input = {
      landType: "other_land",
      landArea: 600,
      zoneType: "management",
      acquisitionDate: new Date("2014-01-01T00:00:00Z"),
      transferDate: new Date("2024-01-01T00:00:00Z"),
      otherLand: { propertyTaxType: "comprehensive", hasBuilding: false, isRelatedToResidenceOrBusiness: true, relatedBusinessType: "vacant_lot_1household" },
      businessUsePeriods: [],
      gracePeriods: [],
    } as NonBusinessLandInput;
    const j = judgeNonBusinessLand(input, DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(j.warnings.some((w) => w.includes("그 양도일 이후부터만 이 호로 봅니다"))).toBe(true);
  });

  it("13호 선택지 설명 — 먼저 양도한 나지가 있으면 그 양도일 이후부터만 인정", () => {
    renderSection();
    const text = (screen.getByTestId("nbl-other-related-vacant_lot").closest("label")?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("먼저 양도한 나지에 이 호를 적용받았다면 그 양도일 이후부터만 인정");
  });
});

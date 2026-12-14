// @vitest-environment jsdom
/**
 * 집행기준 104의3-168의11-15·16 — 수입금액비율 입력 화면 안내(2026-12-15).
 *   -15 임대 토지는 임차인의 수입금액으로 판정 · 주차장운영업용 토지는 소유자 본인 운영 → 접힘 안내 카드(입력 칸·자동 판정 없음)
 *   -16 폐업 뒤 양도 → 「개시·폐업」 토글로 폐업일을 넣어야 영위일수가 폐업일 기준이 된다는 당해 수입금액 칸 안내
 * 계산 자체는 엔진 실측으로 집행기준 사례와 일치(-15 2.8%·3.3%, -16 61,981,132원 10.33%)해 바꾸지 않았다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { OtherLandDetailSection } from "@/components/calc/transfer/nbl/OtherLandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const asset = (over: Partial<AssetForm>): AssetForm =>
  ({ ...makeDefaultAsset(1), assetKind: "land", nblUseDetailedJudgment: true, nblZoneType: "general_residential", nblLandType: "other_land", ...over }) as AssetForm;
const view = (over: Partial<AssetForm>) =>
  render(<OtherLandDetailSection asset={asset(over)} onAssetChange={() => {}} transferDate="2009-12-31" />);

describe("-15 임대 토지·주차장 소유자 운영 안내", () => {
  it.each(["parking_operation", "vehicle_repair_academy", "wholesale_retail"] as const)("업종 %s 선택 시 안내 카드가 보인다", (t) => {
    view({ nblRevenueBusinessType: t });
    const n = screen.getByTestId("nbl-revenue-lessee-notice").textContent ?? "";
    expect(n).toContain("임차인의 그 사업 수입금액");
    expect(n).toContain("104의3-168의11-15");
    expect(n).toContain("소유자 본인이 주차장을 운영");
    expect(n).toContain("§168의11①2호 다목");
    expect(n).toContain("자동으로 가리지 않습니다");
  });

  it("업종 미선택(해당 없음)이면 안내가 없다 — 수입금액 칸 자체가 없다", () => {
    view({ nblRevenueBusinessType: "" });
    expect(screen.queryByTestId("nbl-revenue-lessee-notice")).toBeNull();
  });
});

describe("-16 폐업 뒤 양도 안내", () => {
  it("당해 수입금액 칸 안내가 폐업 토글 라벨을 그대로 가리킨다 — 라벨과 안내가 같은 화면에 함께 있다", () => {
    view({ nblRevenueBusinessType: "vehicle_repair_academy" });
    const text = document.body.textContent ?? "";
    const toggleTitle = "소유기간 중 이 업종을 개시했거나 폐업했습니다";
    expect(text).toContain("폐업한 뒤 양도했다면");
    expect(text).toContain(`「${toggleTitle}」를 켜고 폐업일을 입력하세요`);
    expect(text).toContain("끄면 영위 기간을 양도일까지로 셉니다");
    // 가리키는 토글이 실제로 있다(문구 드리프트 방지)
    expect(screen.getByTestId("nbl-revenue-period-toggle")).toBeTruthy();
    expect(screen.getByTestId("nbl-revenue-period-toggle").textContent).toContain(toggleTitle);
  });
});

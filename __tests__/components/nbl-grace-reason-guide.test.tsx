// @vitest-environment jsdom
/**
 * 집행기준 104의3-168의14-1~22 — 부득이한 사유 행마다 「해당하는 경우·해당하지 않는 경우」 접이식 안내(⑤).
 * 안내는 선택한 사유에 맞는 것만 보이고, 접혀 있어도 인쇄에는 나온다(CollapsibleHintCard).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

import { GracePeriodSection } from "@/components/calc/transfer/nbl/GracePeriodSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm, NblGracePeriodInput } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const withRow = (reasonCode: NblGracePeriodInput["reasonCode"]): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "land",
    nblUseDetailedJudgment: true,
    nblLandType: "other_land",
    acquisitionDate: "2020-01-01",
    nblGracePeriods: [{ reasonCode, anchorDate: "", endDate: "", description: "" }],
  }) as AssetForm;

const renderRow = (code: NblGracePeriodInput["reasonCode"]) =>
  render(<GracePeriodSection asset={withRow(code)} onAssetChange={() => {}} transferDate="2024-06-03" />);

describe("사유별 안내", () => {
  it.each([
    ["use_prohibited", "168의14-3", "연장된 기간도 포함됩니다"],
    ["inherited_restricted", "168의14-1", "피상속인이 토지를 취득한 뒤에"],
    ["building_permit_restricted", "168의14-11·-12·-13", "토지가 압류돼"],
    ["construction_in_progress", "168의14-15·-16·-17", "착공신고서 제출일"],
    ["mortgage_or_liquidation", "168의14-19", "대물변제"],
    ["ownership_litigation", "168의14-22", "소장부본이 피고에게 송달된 날"],
    ["access_road", "168의14-14", "임시 작업장의 진입도로는 제외"],
    ["natural_disaster_wasteland", "칙 §83의5⑤", "2년 이상 계속 농지 소재지에 재촌하면서 자경"],
    ["natural_disaster_wasteland", "별지 제92호서식", "확인 필요"],
    ["other_justifiable", "칙 §83의5①12호", "도시계획의 변경 등 정당한 사유"],
  ] as const)("%s → 안내가 있고 %s를 인용한다", (code, cite, phrase) => {
    renderRow(code);
    const guide = screen.getByTestId("nbl-grace-guide-0");
    expect(guide.textContent).toContain(cite);
    expect(guide.textContent).toContain(phrase);
  });

  it.each(["public_open_space", "urban_dev_buildable", "demolition", "business_closure_relocation"] as const)(
    "%s → 집행기준 사례가 없어 안내 카드가 없다",
    (code) => {
      renderRow(code);
      expect(screen.queryByTestId("nbl-grace-guide-0")).toBeNull();
    },
  );

  it("기본 접힘 — 화면에서는 숨기고 인쇄에만 보인다 · 펼치면 보인다", () => {
    renderRow("use_prohibited");
    const guide = screen.getByTestId("nbl-grace-guide-0");
    const body = guide.querySelector("ul")!.parentElement!;
    expect(body.className).toContain("hidden print:block");
    fireEvent.click(guide.querySelector("button")!);
    expect(body.className).not.toContain("hidden");
  });

  it("12호 선택지 — value other_justifiable의 라벨이 법문 「도시계획의 변경 등」을 담는다", () => {
    // Radix Select — 닫힌 상태에서는 선택된 value의 라벨만 트리거에 렌더된다(행 값 = other_justifiable)
    renderRow("other_justifiable");
    expect(screen.getByText("도시계획 변경 등 정당한 사유 (12호)")).toBeTruthy();
  });

  it("5호 착공일 칸 안내 — 착공일이 불분명하면 착공신고서 제출일", () => {
    renderRow("construction_in_progress");
    expect(screen.getByText("착공일이 불분명하면 착공신고서 제출일")).toBeTruthy();
  });
});

/**
 * anchor: 매매 감정가액·매매사례가액 안내문은 개산공제율을 3%로 고정하지 않는다
 * (분양권 1% · 미등기 0.3%). 율은 바로 아래 기준시가 칸의 안내가 맡는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { MixedUseAssetMajorStdPrice } from "@/components/calc/transfer/mixed-use/MixedUseAssetMajorStdPrice";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const text = (over: Partial<AssetForm>) =>
  render(
    <CompanionAcquisitionCauseSection
      asset={{ ...makeDefaultAsset(1), assetKind: "presale_right", acquisitionCause: "purchase", acquisitionDate: "2018-06-01", ...over }}
      onChange={() => {}}
      isNewConstruction={false}
      transferDate="2026-03-01"
    />,
  ).container.textContent ?? "";

describe("분양권 추계 취득가액 안내문", () => {
  it.each([
    ["감정가액", { isAppraisalAcquisition: true }],
    ["매매사례가액", { isSalesCaseAcquisition: true }],
  ])("%s — 3% 고정 문구가 없고 1% 안내가 남는다", (_name, over) => {
    const t = text(over);
    expect(t).toContain("개산공제");
    expect(t).not.toContain("× 3%");
    expect(t).toContain("조합원입주권·분양권 1%");
  });
});

it("겸용주택 감정가액 — 3% 고정 문구가 없다(미등기 0.3%)", () => {
  const t = render(
    <CompanionAcquisitionCauseSection
      asset={{ ...makeDefaultAsset(1), assetKind: "housing", isMixedUseHouse: true, acquisitionCause: "purchase", acquisitionDate: "2018-06-01", isAppraisalAcquisition: true }}
      onChange={() => {}}
      isNewConstruction={false}
      transferDate="2026-03-01"
    />,
  ).container.textContent ?? "";
  expect(t).toContain("감정가액(겸용 전체)");
  expect(t).not.toContain("기준시가 × 3%");
});

it.each([
  ["상속", { acquisitionCause: "inheritance", inheritanceStartDate: "2010-03-15", decedentAcquisitionDate: "2000-01-01" }],
  ["증여", { acquisitionCause: "gift" }],
] as const)("겸용주택 %s 경비 칸 안내 — 3% 고정 문구가 없다(미등기 0.3%)", (name, over) => {
  const t = render(
    <MixedUseAssetMajorStdPrice
      asset={{ ...makeDefaultAsset(1), assetKind: "housing", isMixedUseHouse: true, acquisitionDate: "2010-03-15", ...over }}
      onChange={() => {}}
      transferDate="2024-03-01"
    />,
  ).container.textContent ?? "";
  expect(t).toContain(`${name}(실가 의제) 취득은 개산공제(§163⑥)를 적용하지 않습니다`);
  expect(t).not.toContain("×3%");
});

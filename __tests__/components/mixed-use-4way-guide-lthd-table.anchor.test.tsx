/**
 * anchor: 겸용주택 「4-way 적용」 안내 카드 문구(계획서 `docs/00-pm/mixed-use-4way-guide-lthd-table.plan.md`).
 *
 * 종전 카드는 조건 없이 「주택부분 … 표2 장특공제」라고 적었다 — 표2는 1세대1주택(소득세법 §95② 단서 → 영 §159의4)일 때만이고
 * 엔진도 `isOneHouseExempt && 거주요건`일 때만 표2를 쓴다(교재 가평 2주택 사례는 표1 30%). 세대 정보는 다음 단계라 조건 문구로 적는다(Q-1 a).
 * 착수 전 mutation probe: 문구를 바꿔도 관련 188 파일이 전부 통과 — 이 파일이 유일한 안전망이다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { MixedUseExpandedPanel } from "@/components/calc/transfer/MixedUseSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const TRANSFER_DATE = "2026-02-16";

function phdAsset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    isMixedUseHouse: true,
    residentialFloorArea: "100",
    nonResidentialFloorArea: "80",
    mixedUseTotalLandArea: "300",
    buildingFootprintArea: "100",
    acquisitionDate: "1983-03-01",
    landAcquisitionDate: "1983-03-01",
    useEstimatedAcquisition: true,
    usePreHousingDisclosure: true,
    phdFirstDisclosureDate: "2005-04-30",
    ...over,
  };
}

/** 가평 사례 형태 — 최초공시(2005) < 주택→상가 용도변경(2011) ⇒ Case A */
const CASE_A: Partial<AssetForm> = {
  hasPartialUsageChange: true,
  partialChangeDirection: "house_to_commercial",
  partialChangeDate: "2011-08-05",
};

function guideText(asset: AssetForm): string {
  const { getByText } = render(
    <MixedUseExpandedPanel asset={asset} onChange={() => {}} transferDate={TRANSFER_DATE} useEstimatedAcquisition />,
  );
  const card = getByText(/4-way 적용/).parentElement!;
  return card.textContent ?? "";
}

describe("겸용주택 4-way 안내 카드", () => {
  it("G-1 주택부분 장특공제는 1세대1주택 조건 문구로 표2·표1을 함께 적는다 — 「표2 장특공제」 단정 없음", () => {
    const text = guideText(phdAsset());
    expect(text).toContain("1세대1주택(양도일 현재 1주택 + 보유 중 거주 2년 이상)이면 표2, 그 밖은 표1");
    expect(text).not.toContain("표2 장특공제");
    expect(text).toContain("상가부분: §97 직접 환산");
  });

  it("G-2 Case A(최초공시 < 주택→상가 용도변경)면 상가부분도 §164⑦ 역산 개별주택가격의 몫으로 환산한다", () => {
    const text = guideText(phdAsset(CASE_A));
    expect(text).toContain("상가부분: 최초공시 때 주택이었으므로 §164⑦ 역산 개별주택가격 중 상가 몫으로 환산(4부분 안분)");
    expect(text).not.toContain("§97 직접 환산");
  });

  it("G-3 첫 줄은 양도시 기준시가 비율 + 구분 기재·감정가액 경로 — 「면적·기준시가 비율」 없음", () => {
    const text = guideText(phdAsset());
    expect(text).toContain("양도가액을 양도시 기준시가 비율로 주택/상가 안분");
    expect(text).toContain("토지·건물 가액을 구분 기재했거나 감정가액이 있으면");
    expect(text).not.toContain("면적·기준시가 비율");
  });
});

/**
 * @vitest-environment jsdom
 *
 * anchor(⑤) — 판정 메뉴 ② 「조정대상지역」: 헐고 다시 지은 주택의 기준일은 헐기 전 주택 취득일이다(§154⑧1호).
 * 상속의 「동일세대 보유 개시」로 부르면 상속과 무관한 사용자에게 피상속인을 묻는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Step3 } from "@/app/calc/one-house-exemption/steps/Step3";
import {
  createInitialOneHouseJudgmentForm,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

const CASES = [
  ["원조합원", { sellingHouseRebuildKind: "original_member_house" }],
  ["자가 재건축", { sellingHouseRebuildKind: "self_rebuild", selfRebuildDemolitionDate: "2020-06-01" }],
] as const;

function text(over: Record<string, string>, regionCode: string) {
  const asset = {
    ...makeDefaultAsset(1),
    assetKind: "housing" as const,
    acquisitionDate: "2022-01-01",
    sellingHouseExistingAcquisitionDate: "2012-05-01",
    regionCode,
    ...over,
  };
  const form = {
    ...createInitialOneHouseJudgmentForm(),
    isOneHousehold: true,
    transferDate: "2023-05-01",
    contractTotalPrice: "800000000",
    assets: [asset],
  } as OneHouseJudgmentFormData;
  return render(<Step3 form={form} onChange={() => {}} />).container.textContent ?? "";
}

describe("판정 메뉴 「취득 당시」 라벨 — 헐기 전 주택 취득일", () => {
  it.each(CASES)("%s · 주소 코드 있음(자동 판정)", (_label, over) => {
    const t = text(over, "1168010100");
    expect(t).toContain("헐기 전 주택 취득 당시 조정대상지역");
    expect(t).not.toContain("동일세대 보유 개시 당시 조정대상지역");
  });
  it.each(CASES)("%s · 주소 코드 없음(토글)", (_label, over) => {
    const t = text(over, "");
    expect(t).toContain("헐기 전 주택을 취득한 당시 조정대상지역이었습니다");
    expect(t).not.toContain("피상속인과 동일세대로 보유하기 시작한 당시");
  });
});

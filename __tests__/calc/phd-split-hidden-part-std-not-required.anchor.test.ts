/**
 * §164⑦ 3-시점 분리 경로(토지·건물 취득일 다름 + 양쪽 환산 + PHD)는 파트 카드의 취득시·양도시 기준시가를 읽지 않는다
 * (엔진 `calcSplitGainPreDisclosure` — 3-시점 패널 값만 쓴다). ⑤는 그 카드를 숨기므로 ⑧도 요구하지 않아야 한다.
 *
 * 2026-12-21 실측(신축 다가구 풀이): 카드 값을 엉터리로 바꾸거나 비워도 세액 불변인데, ⑧은 비우면
 * `buildingStandardPriceAtAcq`·`buildingStandardPriceAtTransfer`로 막았다 — PHD를 먼저 켜면 숨긴 칸 때문에 막혔다.
 */
import { describe, it, expect } from "vitest";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { validateSplitDirectInputs } from "@/lib/calc/transfer-tax-validate-split";
import { phdSplitBothEstimated } from "@/lib/calc/transfer-lump-sum-base-gate";

const TD = "2026-02-16";

function asset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2014-09-14",
    hasSeperateLandAcquisitionDate: true,
    landAcquisitionDate: "2013-06-01",
    useEstimatedAcquisition: true,
    usePreHousingDisclosure: true,
    landAcqMode: "estimated",
    buildingAcqMode: "estimated",
    acquisitionArea: "212",
    saleSplitMode: "apportioned",
    // 파트 카드 4칸 — 비어 있다
    standardPricePerSqmAtAcq: "",
    buildingStandardPriceAtAcq: "",
    standardPricePerSqmAtTransfer: "",
    buildingStandardPriceAtTransfer: "",
    ...over,
  } as AssetForm;
}

describe("§164⑦ 3-시점 분리 경로 — 숨긴 파트 기준시가 칸을 ⑧이 요구하지 않는다", () => {
  it("술어 — PHD + 양쪽 환산이면 참", () => {
    expect(phdSplitBothEstimated(asset(), false)).toBe(true);
  });

  it("술어 — 함께 양도 자산·PHD 끔·한쪽 실가는 거짓", () => {
    expect(phdSplitBothEstimated(asset(), true)).toBe(false);
    expect(phdSplitBothEstimated(asset({ usePreHousingDisclosure: false }), false)).toBe(false);
    expect(phdSplitBothEstimated(asset({ landAcqMode: "actual" }), false)).toBe(false);
  });

  it("PHD + 양쪽 환산 — 파트 카드 4칸이 비어도 통과", () => {
    expect(validateSplitDirectInputs(asset(), "자산", TD)).toBeNull();
  });

  it("PHD 끔 — 파트 카드 칸을 그대로 요구한다", () => {
    expect(validateSplitDirectInputs(asset({ usePreHousingDisclosure: false }), "자산", TD)).not.toBeNull();
  });

  it("PHD + 토지 실가(3-시점 경로 아님) — 건물 취득시 기준시가를 그대로 요구한다", () => {
    const e = validateSplitDirectInputs(asset({ landAcqMode: "actual", landAcquisitionPrice: "300000000" }), "자산", TD);
    expect(e).not.toBeNull();
  });
});

describe("§164⑦ 3-시점 분리 경로 — 겸용주택은 제외(자기 mixedUse 경로)", () => {
  it("겸용주택은 술어 거짓", () => {
    expect(phdSplitBothEstimated(asset({ isMixedUseHouse: true }), false)).toBe(false);
  });
});

describe("§164⑦ 3-시점 분리 경로 — V4 구분양도 근거는 3-시점 ③이 준다", () => {
  it("구분양도 + 양도가액 둘 다 비움 — ③ 비율로 안분되므로 막지 않는다", () => {
    expect(validateSplitDirectInputs(asset({ saleSplitMode: "actual" }), "자산", TD)).toBeNull();
  });
  it("같은 조합에서 3-시점을 끄면 종전대로 막는다", () => {
    expect(validateSplitDirectInputs(asset({ saleSplitMode: "actual", usePreHousingDisclosure: false }), "자산", TD)).not.toBeNull();
  });
});

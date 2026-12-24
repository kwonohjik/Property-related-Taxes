/**
 * anchor — 컴패니언(함께양도 2번째 이후) **미지원 조합 명시 차단** (A05 · A12는 해제)
 *
 * 코드리뷰 2026-09. 두 건 모두 「⑤가 입력을 받고 ⑧이 **필수로 요구**하는데 ④⑫에 채널이
 * 없어 값이 통째로 사라진다」는 같은 형태였다. 사용자 결정(2026-09-02)에 따라
 * **정식 지원이 아니라 명시 차단**으로 확정했다.
 *
 * ## A12 — 컴패니언 다필지(parcels) · 2026-12-24 차단 해제
 *
 * 종전에는 ④⑫⑭에 채널이 없어 막았다. 이제 첫 자산과 같은 함수로 싣는다(`companion-multi-parcel.anchor.test.ts`).
 *
 * ## A05 — 컴패니언 §164⑨1호 토지분 보상 2필드
 *
 * ⑧이 값을 **강제해 놓고 버렸다**. 게다가 그 조합 전체가 원인 불명의 **HTTP 500**으로 죽는다
 * (컴패니언 `standardPricePerSqmAtAcquisition` 채널 부재 — 배선 3곳이 전부 단건 전용).
 * 2필드만 배선하는 것은 no-op이라 **금지**이고, 차단이 그 500 경로를 도달 불가로 만든다.
 */
import { describe, it, expect } from "vitest";
import { validateAssetAcquisition, validateAssetEntry } from "@/lib/calc/transfer-tax-validate-asset";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { withTestAddress } from "@/__tests__/fixtures/transfer-test-address";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

/** 자산 2건(일괄양도) 폼 — index 0 = primary, index 1 = 컴패니언. */
function bundledForm(assetOver: Partial<AssetForm>) {
  const form = withTestAddress(createDefaultTransferFormData());
  form.transferDate = "2024-06-01";
  form.contractTotalPrice = "1,000,000,000";
  form.householdHousingCount = "1";
  const base = { ...form.assets[0], assetKind: "land", acquisitionCause: "purchase" } as AssetForm;
  form.assets = [
    { ...base, acquisitionDate: "2010-01-01", fixedAcquisitionPrice: "300,000,000" },
    { ...base, ...assetOver } as AssetForm,
  ];
  return form;
}

const EXPR_BLOCK = /함께양도 자산은 토지·건물 분리취득/;

describe("[A12] 컴패니언 다필지 — 차단 해제(④·⑫·⑭가 필지를 싣는다 · companion-multi-parcel.anchor)", () => {
  /** 취득 정보 검증에 직접 겨눈다 — 상위 `validateAssetEntry`는 앞선 검증이 먼저 걸린다. */
  const V = (isCompanion: boolean) =>
    validateAssetAcquisition(
      bundledForm({ acquisitionDate: "2012-01-01", parcelMode: true, parcels: [] as never }).assets[1],
      isCompanion ? "자산 2" : "자산",
      "2024-06-01",
      isCompanion,
    );

  it("A12: 컴패니언도 primary와 같은 필지 검증을 받는다 — 자산 이름만 앞에 붙는다", () => {
    expect(V(false)).toContain("필지를 최소 1개");
    expect(V(true)).toBe(`자산 2: ${V(false)}`);
  });
});

describe("[A05] 컴패니언 §164⑨1호 토지분 보상 — 명시 차단", () => {
  const exprAsset: Partial<AssetForm> = {
    assetKind: "building",
    acquisitionDate: "2012-01-01",
    landAcquisitionDate: "2010-01-01",
    hasSeperateLandAcquisitionDate: true,
    useEstimatedAcquisition: true,
    transferCause: "public_expropriation",
    expropriationNoticeDate: "2020-01-01",
  };

  it("A05-1: 컴패니언(index 1)에서 차단한다 — 종전에는 2필드를 요구해 놓고 버렸다", () => {
    const form = bundledForm(exprAsset);
    expect(validateAssetEntry(form.assets[1], 1, form) ?? "").toMatch(EXPR_BLOCK);
  });

  it("A05-2(회귀): primary는 이 차단에 걸리지 않는다", () => {
    const form = bundledForm(exprAsset);
    form.assets[0] = { ...form.assets[0], ...exprAsset } as AssetForm;
    expect(validateAssetEntry(form.assets[0], 0, form) ?? "").not.toMatch(EXPR_BLOCK);
  });
});

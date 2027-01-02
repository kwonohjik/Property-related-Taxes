/**
 * DD 배선 — 이월과세 증여자 사망 배제(§97의2①)의 ④⑧⑫ 동기화 지점.
 *
 * 엔진 판정은 `__tests__/tax-engine/transfer-tax/carryover-donor-death.anchor.test.ts`.
 * 여기서는 **값이 엔진까지 도달하는가**만 본다 — ⑫ Zod가 strip하면 세액이 조용히 안 바뀐다
 * (memory `feedback_api_zod_schema_sync`).
 */

import { describe, it, expect } from "vitest";
import { buildCarryoverPayload } from "@/lib/calc/transfer-tax-api-carryover";
import { buildGbCarryoverPayload } from "@/lib/calc/transfer-tax-api-gb-carryover";
import { validateAssetAcquisition } from "@/lib/calc/transfer-tax-validate-asset";
import { validateGeneralBuildingAsset } from "@/lib/calc/transfer-tax-validate-gb";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { CarryoverTaxationForm } from "@/lib/stores/calc-wizard-asset-carryover";

/** payload 반환 타입이 `object`라 키 접근을 위해 좁힌다. */
const rec = (v: unknown) => (v ?? {}) as Record<string, unknown>;

function makeCarryoverForm(over: Partial<CarryoverTaxationForm> = {}): CarryoverTaxationForm {
  return {
    ...CARRYOVER_DEFAULTS,
    giftRegistryDate: "2023-06-01",
    donorAcquisitionDate: "2010-01-01",
    donorAcquisitionPrice: "300000000",
    giftDateValuation: "700000000",
    // 결정 #33·#34 — 증여자와 계속 같은 세대 질문은 필수다(관계 미선택이어도 묻는다). 이 파일의 관심사는 사망 배제라 중립값 「아니오」.
    donorSameHousehold: "no",
    ...over,
  };
}

/** 이월과세 폼이 채워진 자산 — 관계·사망만 케이스별로 갈아끼운다. */
function makeCarryoverAsset(over: Partial<CarryoverTaxationForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1), noResidenceDeclared: true,
    acquisitionCause: "carryover_gift",
    carryover: makeCarryoverForm(over),
  };
}

// ────────────────────────────────────────────────────────────
// ④ API 변환 — 일반 경로
// ────────────────────────────────────────────────────────────

describe("DD-W ④: 일반 경로 payload", () => {
  it("DD-W-01: 관계·사망이 payload에 실린다", () => {
    const r = buildCarryoverPayload(
      makeCarryoverAsset({ donorRelation: "spouse", donorDeceased: true }),
      "2030-05-31",
      1,
    );
    expect(rec(r?.carryoverTaxation).donorRelation).toBe("spouse");
    expect(rec(r?.carryoverTaxation).donorDeceased).toBe(true);
  });

  it("DD-W-02: 미선택·미사망은 전송하지 않는다 (엔진 기본값과 동치)", () => {
    const r = buildCarryoverPayload(makeCarryoverAsset(), "2030-05-31", 1);
    expect(rec(r?.carryoverTaxation).donorRelation).toBeUndefined();
    expect(rec(r?.carryoverTaxation).donorDeceased).toBeUndefined();
  });
});

// ────────────────────────────────────────────────────────────
// ④ API 변환 — 일반건물(GB). 진입점이 둘이라 **양쪽 모두** 본다.
// ────────────────────────────────────────────────────────────

describe("DD-W ④GB: 일반건물 두 진입점", () => {
  function makeGbAsset(over: Partial<CarryoverTaxationForm>, withEvent: boolean): AssetForm {
    return {
      ...makeCarryoverAsset(
        withEvent
          ? { ...over, giftTaxCalculated: "100000000", giftTaxBase: "1000000000" }
          : over,
      ),
      assetKind: "general_building",
      gbBuildingAcquisitionCause: "carryover_gift",
    };
  }

  it("DD-W-03: 사건-수준 경로 — carryoverGiftEvent에 관계·사망이 실린다", () => {
    const p = buildGbCarryoverPayload(
      makeGbAsset({ donorRelation: "spouse", donorDeceased: true }, true),
    );
    expect(p.carryoverGiftEvent).toMatchObject({
      donorRelation: "spouse",
      donorDeceased: true,
    });
  });

  it("DD-W-04: legacy 경로(신규 2칸 미입력)에도 실린다", () => {
    const p = buildGbCarryoverPayload(
      makeGbAsset({ donorRelation: "lineal", donorDeceased: true }, false),
    );
    expect(p.landCarryoverTaxation).toMatchObject({
      donorRelation: "lineal",
      donorDeceased: true,
    });
  });

  it("DD-W-05: 🔑 건물 파트도 **토지 쪽 관계**를 따른다 (증여 사건의 사실)", () => {
    // 건물 전용 폼에는 관계 입력이 없다 — 그대로 두면 건물만 배제되지 않는다.
    const asset = makeGbAsset({ donorRelation: "spouse", donorDeceased: true }, false);
    const withBuildingForm: AssetForm = {
      ...asset,
      buildingCarryover: makeCarryoverForm({
        donorAcquisitionDate: "2012-01-01",
        donorAcquisitionPrice: "200000000",
        giftDateValuation: "300000000",
      }),
    };
    const p = buildGbCarryoverPayload(withBuildingForm);
    expect(p.buildingCarryoverTaxation).toMatchObject({
      donorRelation: "spouse",
      donorDeceased: true,
    });
  });
});

// ────────────────────────────────────────────────────────────
// ⑫ Zod — strip되면 세액이 조용히 안 바뀐다
// ────────────────────────────────────────────────────────────

describe("DD-W ⑫: Zod가 관계·사망을 통과시킨다", () => {
  const base = {
    propertyType: "housing",
    transferPrice: 1_000_000_000,
    acquisitionPrice: 700_000_000,
    transferDate: "2030-05-31",
    acquisitionDate: "2010-01-01",
    expenses: 0,
    useEstimatedAcquisition: false,
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
    isUnregistered: false,
    isNonBusinessLand: false,
    isOneHousehold: false,
    householdHousingCount: 1,
    residencePeriodMonths: 0, noResidenceDeclared: true,
    acquisitionCause: "carryover_gift",
    carryoverTaxation: {
      giftRegistryDate: "2023-06-01",
      donorAcquisitionDate: "2010-01-01",
      useEstimatedAcquisition: false,
      giftTaxAmount: 0,
      giftDateValuation: 700_000_000,
      // 환산 미사용이면 증여자 취득가액은 필수(⑧·⑫ — 비우면 엔진이 0으로 읽는다)
      donorAcquisitionPrice: 300_000_000,
      donorRelation: "spouse",
      donorDeceased: true,
    },
  };

  it("DD-W-06: parse 후에도 두 필드가 살아남는다", () => {
    const parsed = propertySchema.parse(base) as typeof base;
    expect(parsed.carryoverTaxation.donorRelation).toBe("spouse");
    expect(parsed.carryoverTaxation.donorDeceased).toBe(true);
  });

  it("DD-W-07: 정의되지 않은 관계값은 거부된다", () => {
    const bad = {
      ...base,
      carryoverTaxation: { ...base.carryoverTaxation, donorRelation: "sibling" },
    };
    expect(() => propertySchema.parse(bad)).toThrow();
  });
});

// ────────────────────────────────────────────────────────────
// ⑧ validate — 관계는 **단독 필수화하지 않는다**
// ────────────────────────────────────────────────────────────

describe("DD-W ⑧: validation", () => {
  it("DD-W-08: 사망 선언 + 관계 미선택 → 차단", () => {
    const err = validateAssetAcquisition(
      makeCarryoverAsset({ donorDeceased: true }),
      "자산 1",
      "2030-05-31",
    );
    expect(err).toContain("증여자와의 관계");
  });

  it("DD-W-09: 🔑 관계 미선택이어도 사망 미선언이면 통과 [회귀 방어] — 관계를 단독으로 필수화하지 않는다", () => {
    // 구형 sessionStorage에는 이 필드가 없다 — 관계를 필수화하면 기존 이월과세가 전부 막힌다.
    const err = validateAssetAcquisition(makeCarryoverAsset(), "자산 1", "2030-05-31");
    expect(err).toBeNull();
  });

  it("DD-W-09b [기대값 변경 · 결정 #34] 관계 미선택이어도 「계속 같은 세대」 답이 없으면 막는다(질문은 관계와 무관) · 답하면 통과", () => {
    // 전: 관계·세대 질문이 모두 없어 통과. 후: 세대 질문은 관계 「그 외」·증여자 사망만 건너뛴다.
    const err = validateAssetAcquisition(makeCarryoverAsset({ donorSameHousehold: "" }), "자산 1", "2030-05-31");
    expect(err).toContain("계속 같은 세대");
    expect(err).not.toContain("증여자와의 관계");
    expect(
      validateAssetAcquisition(makeCarryoverAsset({ donorSameHousehold: "" , donorDeceased: true, donorRelation: "spouse" }), "자산 1", "2030-05-31"),
    ).toBeNull();
  });

  it("DD-W-10: 관계까지 고르면 통과", () => {
    const err = validateAssetAcquisition(
      makeCarryoverAsset({ donorRelation: "spouse", donorDeceased: true }),
      "자산 1",
      "2030-05-31",
    );
    expect(err).toBeNull();
  });
});

// ────────────────────────────────────────────────────────────
// RS: 대상 관계 범위 (§97의2① 본문) — 「그 외」는 이월과세가 성립하지 않는다
// ────────────────────────────────────────────────────────────

describe("RS-W: 「그 외」 관계 차단", () => {
  it("RS-W-01: 일반 경로 ⑧ — 취득원인 변경을 안내하며 차단", () => {
    const err = validateAssetAcquisition(
      makeCarryoverAsset({ donorRelation: "other" }),
      "자산 1",
      "2030-05-31",
    );
    expect(err).toContain("배우자 또는 직계존비속");
    expect(err).toContain("증여");
  });

  it("RS-W-02: 일반건물 ⑧도 같은 조건으로 차단한다 [두 경로 동기화]", () => {
    const asset: AssetForm = {
      ...makeCarryoverAsset({ donorRelation: "other" }),
      assetKind: "general_building",
      gbBuildingAcquisitionCause: "carryover_gift",
    };
    const err = validateGeneralBuildingAsset(asset, "자산 1", "2030-05-31");
    expect(err).toContain("배우자 또는 직계존비속");
  });

  it("RS-W-03: ⑫ Zod가 'other'를 통과시킨다 (엔진이 판정한다)", () => {
    const parsed = propertySchema.parse({
      propertyType: "housing",
      transferPrice: 1_000_000_000,
      acquisitionPrice: 700_000_000,
      transferDate: "2030-05-31",
      acquisitionDate: "2010-01-01",
      expenses: 0,
      useEstimatedAcquisition: false,
      isRegulatedArea: false,
      wasRegulatedAtAcquisition: false,
      isUnregistered: false,
      isNonBusinessLand: false,
      isOneHousehold: false,
      householdHousingCount: 1,
      residencePeriodMonths: 0, noResidenceDeclared: true,
      acquisitionCause: "carryover_gift",
      carryoverTaxation: {
        giftRegistryDate: "2023-06-01",
        donorAcquisitionDate: "2010-01-01",
        useEstimatedAcquisition: false,
        giftTaxAmount: 0,
        giftDateValuation: 700_000_000,
        donorRelation: "other",
      },
    }) as { carryoverTaxation: { donorRelation?: string } };
    expect(parsed.carryoverTaxation.donorRelation).toBe("other");
  });

  it("RS-W-04: 배우자는 두 경로 모두 통과 [양성 대조군]", () => {
    const spouse = makeCarryoverAsset({ donorRelation: "spouse" });
    expect(validateAssetAcquisition(spouse, "자산 1", "2030-05-31")).toBeNull();
  });
});

// ────────────────────────────────────────────────────────────
// BG-W (O-3): 일반건물 × **부담부증여**에도 ⑧ 관계 검증이 닿는가
//
// `validateGbCarryover`는 부담부증여를 조기 반환으로 흘려보낸다 — 그쪽 ⑧이
// 「당초 증여자」 두 벌을 따로 요구하기 때문이다(정당). 그런데 **관계 요건은
// 그 요구와 직교**다. §97의2 ① **본문 요건**이라, 조기 반환보다 앞에 있어야
// 「그 외」를 고른 사용자가 아무 안내 없이 이월과세만 조용히 꺼지는 일을 막는다.
//
// ⚠️ 엔진은 이미 정확히 배제한다(세액은 맞다) — 여기서 지키는 것은 **안내**다.
// ────────────────────────────────────────────────────────────

describe("BG-W (O-3): 일반건물 × 부담부증여 ⑧ 관계 검증", () => {
  function makeGbBurdened(over: Partial<CarryoverTaxationForm>): AssetForm {
    return {
      ...makeCarryoverAsset(over),
      assetKind: "general_building",
      gbBuildingAcquisitionCause: "carryover_gift",
      transferType: "burdened_gift",
    };
  }

  it("BG-W-01: 「그 외」는 부담부증여에서도 취득원인 변경을 안내한다", () => {
    const err = validateGeneralBuildingAsset(
      makeGbBurdened({ donorRelation: "other" }),
      "자산 1",
      "2030-05-31",
    );
    expect(err).toContain("배우자 또는 직계존비속");
  });

  it("BG-W-02: 사망을 선언했으면 관계를 묻는다", () => {
    const err = validateGeneralBuildingAsset(
      makeGbBurdened({ donorDeceased: true }),
      "자산 1",
      "2030-05-31",
    );
    expect(err).toContain("증여자와의 관계");
  });

  it("BG-W-03: 【양성 대조군】 배우자·생존은 관계 메시지로 가로채지 않는다", () => {
    // 부담부증여 경로가 「당초 증여자」 입력을 따로 요구할 수 있다 — 그건 통과시킨다.
    // 여기서 금지하는 것은 **관계 메시지가 그보다 앞서 뜨는 것**뿐이다.
    const err = validateGeneralBuildingAsset(
      makeGbBurdened({ donorRelation: "spouse", donorDeceased: false }),
      "자산 1",
      "2030-05-31",
    );
    expect(err ?? "").not.toContain("배우자 또는 직계존비속");
    expect(err ?? "").not.toContain("증여자와의 관계");
  });
});

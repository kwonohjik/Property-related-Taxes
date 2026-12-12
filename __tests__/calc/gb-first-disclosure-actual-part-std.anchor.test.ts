/**
 * anchor ④⑧⑤ — §99-164-10 최초공시 ON일 때 **실가 파트의 취득시 기준시가도 필수**다 (F-1).
 *
 * 집행기준 99-164-10 분자 = 「토지 취득당시 기준시가 + 건물 취득당시 기준시가」 **두 항 모두**.
 * 종전 ⑧ V-5·④·⑫는 「비-actual 파트만」 취득시 기준시가를 요구해, 분리 취득 + 한 파트만 환산 +
 * 최초공시 ON에서 **실가 파트의 기준시가를 비워도 어느 층도 막지 않았고** 엔진에 0으로 도달했다
 * (실측: 분자가 한 항으로 줄어 환산주택가격이 519,682,285 → 488,228,571 / 31,453,714).
 *
 * 고정 계약 (같은 술어 `gbFirstDisclosureAppliesToAsset` 한 곳을 ⑤⑧④⑫가 공유):
 *   AP-1  토지 환산 + 건물 실가 + 최초공시 ON — 건물 취득시 기준시가가 비면 ⑧이 차단한다
 *   AP-2  건물 환산 + 토지 실가 + 최초공시 ON — 토지 취득시 공시지가가 비면 ⑧이 차단한다
 *   AP-3  대조군 — 최초공시 OFF면 실가 파트의 기준시가는 여전히 요구하지 않는다 (거짓 차단 금지)
 *   AP-4  대조군 — 두 파트 실가 + stale 플래그는 무시한다 (FD-10 유지)
 *   AP-5  ⑤ 취득시 기준시가 카드가 열린다 (칸이 없는데 차단 = dead-end 금지)
 *   AP-6  지분 분할 — 주 자산 값을 병합한 지분 자산에도 같은 술어가 적용된다
 *   AP-7  ④는 ⑧과 같은 축이다 — 값이 비면 payload를 싣지 않고(⑧이 먼저 막는다), 채우면 싣는다
 */
import { describe, it, expect } from "vitest";
import { validateGeneralBuildingAsset } from "@/lib/calc/transfer-tax-validate-gb";
import { buildGeneralBuildingValuation } from "@/lib/calc/transfer-tax-api-gb";
import { gbShowsAcqStdPrice } from "@/lib/calc/transfer-tax-split-acq-mode";
import { gbFirstDisclosureAppliesToAsset } from "@/lib/calc/gb-first-disclosure";
import { mergeGbPropertyLevel } from "@/lib/calc/transfer-tax-api-gb-shares";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

const TRANSFER_DATE = "2024-03-01";

function gbAsset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "general_building",
    acquisitionCause: "purchase",
    gbBuildingAcquisitionCause: "purchase",
    acquisitionDate: "2009-03-01",
    gbZoneType: "residential",
    gbLandArea: "160",
    gbBuildingArea: "200",
    gbBuildingFootprintArea: "100",
    gbAcqLandPricePerSqm: "3,560,000",
    gbAcqBuildingValue: "36,696,000",
    gbTransferLandPricePerSqm: "4,200,000",
    gbTransferBuildingValue: "42,680,000",
    gbHasFirstDisclosure: true,
    gbFirstDisclosureDate: "2005-04-30",
    gbFirstDisclosurePrice: "300,000,000",
    gbFirstDisclosureLandPricePerSqm: "2,000,000",
    gbFirstDisclosureBuildingStdPrice: "30,000,000",
    ...over,
  };
}

/** 분리 취득 · 토지 환산 + 건물 실가 (FD-12 `partOnly`와 같은 형태). */
const landEstBuildingActual = (over: Partial<AssetForm> = {}) =>
  gbAsset({
    useEstimatedAcquisition: false,
    hasSeperateLandAcquisitionDate: true,
    landAcquisitionDate: "2009-03-01",
    landAcqMode: "estimated",
    buildingAcqMode: "actual",
    buildingAcquisitionPrice: "200,000,000",
    ...over,
  });

/** 분리 취득 · 건물 환산 + 토지 실가. */
const buildingEstLandActual = (over: Partial<AssetForm> = {}) =>
  gbAsset({
    useEstimatedAcquisition: false,
    hasSeperateLandAcquisitionDate: true,
    landAcquisitionDate: "2009-03-01",
    landAcqMode: "actual",
    buildingAcqMode: "estimated",
    landAcquisitionPrice: "400,000,000",
    ...over,
  });

const validate = (a: AssetForm, fd?: boolean) => validateGeneralBuildingAsset(a, "자산 1", TRANSFER_DATE, fd);

describe("AP-1·2 — 최초공시 ON이면 실가 파트의 취득시 기준시가도 필수다", () => {
  it("AP-1: 토지 환산 + 건물 실가 — 건물 취득시 기준시가가 비면 차단", () => {
    const issue = validate(landEstBuildingActual({ gbAcqBuildingValue: "" }));
    expect(issue).toMatch(/취득시 건물기준시가/);
  });

  it("AP-2: 건물 환산 + 토지 실가 — 토지 취득시 공시지가가 비면 차단", () => {
    const issue = validate(buildingEstLandActual({ gbAcqLandPricePerSqm: "" }));
    expect(issue).toMatch(/취득시 토지 공시지가/);
  });

  it("두 값이 다 있으면 통과한다", () => {
    expect(validate(landEstBuildingActual())).toBeNull();
    expect(validate(buildingEstLandActual())).toBeNull();
  });
});

describe("AP-3·4 — 대조군: 거짓 차단이 아니다", () => {
  it("AP-3: 최초공시 OFF — 실가 파트(건물)의 취득시 기준시가를 비워도 통과", () => {
    const off = landEstBuildingActual({ gbHasFirstDisclosure: false, gbAcqBuildingValue: "" });
    expect(validate(off)).toBeNull();
  });

  it("AP-3': 최초공시 OFF — 실가 파트(토지)의 취득시 공시지가를 비워도 통과", () => {
    const off = buildingEstLandActual({ gbHasFirstDisclosure: false, gbAcqLandPricePerSqm: "" });
    expect(validate(off)).toBeNull();
  });

  it("AP-4: 두 파트 모두 실가 + stale 플래그 — 최초공시를 이유로 차단하지 않는다", () => {
    const bothActual = gbAsset({
      useEstimatedAcquisition: false,
      hasSeperateLandAcquisitionDate: true,
      landAcquisitionDate: "2009-03-01",
      landAcqMode: "actual",
      buildingAcqMode: "actual",
      landAcquisitionPrice: "400,000,000",
      buildingAcquisitionPrice: "200,000,000",
      gbAcqLandPricePerSqm: "",
      gbAcqBuildingValue: "",
    });
    expect(validate(bothActual) ?? "").not.toMatch(/취득시/);
    expect(gbFirstDisclosureAppliesToAsset(bothActual)).toBe(false);
  });
});

describe("AP-5 — ⑤ 불변식: 최초공시가 적용되는 자산은 취득시 기준시가 카드가 **항상** 열려 있다", () => {
  /**
   * 최초공시 적용 ⇒ 환산 파트가 하나 이상 ⇒ `partNeedsOwnAcqStd` 참 ⇒ `gbShowsAcqStdPrice` 참.
   * 토지·건물 칸은 같은 카드라 실가 파트 칸도 함께 열린다 — 그래서 ⑤는 고치지 않았고,
   * 이 격자가 「칸이 없는데 차단」(dead-end)이 생기지 않는 근거다.
   */
  const MODES = ["actual", "estimated", "appraisal", "salesCase"] as const;
  const cases = MODES.flatMap((land) => MODES.map((building) => ({ land, building })));

  it.each(cases)("land=$land · building=$building · 분리 ON · 최초공시 ON", ({ land, building }) => {
    const a = gbAsset({
      hasSeperateLandAcquisitionDate: true,
      landAcquisitionDate: "2009-03-01",
      landAcqMode: land,
      buildingAcqMode: building,
    });
    if (gbFirstDisclosureAppliesToAsset(a)) {
      expect(gbShowsAcqStdPrice(a)).toBe(true);
    }
  });

  it("격자에 적용 대상이 실제로 존재한다 (공허한 통과 방지)", () => {
    const applying = cases.filter(({ land, building }) =>
      gbFirstDisclosureAppliesToAsset(
        gbAsset({ hasSeperateLandAcquisitionDate: true, landAcqMode: land, buildingAcqMode: building }),
      ),
    );
    expect(applying.length).toBe(7); // 환산 포함 조합: 16 − (환산 제외 3×3=9) = 7
  });
});

describe("AP-6 — 지분 분할: 병합 자산(주 자산 값 복사)에 같은 술어가 적용된다", () => {
  /**
   * 둘째 이후 지분의 **저장값**은 `gbHasFirstDisclosure=false`다(그 카드에 칸이 없다).
   * ⑧(`axisBEffectiveAsset`)·④(`mergeGbPropertyLevel`)가 주 자산 값을 복사한 **병합 자산**을 술어에 넘긴다 — 이 격자가 그 계약을 고정한다.
   */
  const primary = (on: boolean) => gbAsset({ gbHasFirstDisclosure: on });
  const share = (over: Partial<AssetForm> = {}) => buildingEstLandActual({ gbHasFirstDisclosure: false, ...over });

  it("저장값 그대로는 적용 대상이 아니다 (병합 전)", () => {
    expect(gbFirstDisclosureAppliesToAsset(share())).toBe(false);
  });

  it("주 자산 ON을 병합하면 적용 대상 — 실가 파트(토지) 공시지가가 비면 차단", () => {
    const merged = mergeGbPropertyLevel(share({ gbAcqLandPricePerSqm: "" }), primary(true));
    expect(gbFirstDisclosureAppliesToAsset(merged)).toBe(true);
    expect(validate(merged, false)).toMatch(/취득시 토지 공시지가/);
  });

  it("주 자산 OFF를 병합하면 같은 지분이 통과한다 (대조군)", () => {
    const merged = mergeGbPropertyLevel(share({ gbAcqLandPricePerSqm: "" }), primary(false));
    expect(gbFirstDisclosureAppliesToAsset(merged)).toBe(false);
    expect(validate(merged, false)).toBeNull();
  });

  it("두 파트 실가 지분은 주 자산 ON을 병합해도 적용 대상이 아니다 (④ 게이트 `anyEstimated`와 같다)", () => {
    const actualShare = gbAsset({ gbHasFirstDisclosure: false, landAcqMode: "actual", buildingAcqMode: "actual" });
    expect(gbFirstDisclosureAppliesToAsset(mergeGbPropertyLevel(actualShare, primary(true)))).toBe(false);
  });
});

describe("AP-7 — ④는 ⑧과 같은 축이다", () => {
  it("값이 비면 payload를 싣지 않는다 (⑧이 먼저 막는다 — 침묵 0 도달 금지)", () => {
    const p = buildGeneralBuildingValuation(landEstBuildingActual({ gbAcqBuildingValue: "" }), TRANSFER_DATE);
    expect(p).toBeUndefined();
  });

  it("값이 있으면 실가 파트의 기준시가가 payload에 실린다", () => {
    const p = buildGeneralBuildingValuation(landEstBuildingActual(), TRANSFER_DATE) as Record<string, unknown>;
    expect(p.acquisitionBuildingStdPrice).toBe(36_696_000);
    expect(p.hasFirstDisclosure).toBe(true);
  });

  it("최초공시 OFF — 종전대로 실가 파트 값이 비어도 payload가 선다", () => {
    const p = buildGeneralBuildingValuation(
      landEstBuildingActual({ gbHasFirstDisclosure: false, gbAcqBuildingValue: "" }),
      TRANSFER_DATE,
    );
    expect(p).toBeDefined();
  });
});

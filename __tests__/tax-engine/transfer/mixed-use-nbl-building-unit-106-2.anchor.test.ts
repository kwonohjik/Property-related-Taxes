/**
 * anchor — 겸용주택 비사업용 토지 «건물의 구분»(1동/1구) — 「지방세법」 §106②1호·2호 (계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md` PR-A)
 *
 * 법 §104의3①5호가 비사업용 토지의 주택부속토지 범위를 「지방세법」 제106조제2항에 맡긴다.
 *   1호 — 1동의 건물: 주거용 부분만 주택, 부속토지는 면적비율 안분(= 종전 엔진)
 *   2호 — 1구의 건물: 주거용 면적이 전체의 100분의 50 **이상**이면 주택(건물 전체)
 * 비과세(영 §154③)는 «주택 연면적 > 주택 외 연면적»만 전부 주택이라 정확히 50%에서 경계가 갈린다.
 *
 * ── 기대값의 출처 ───────────────────────────────────────────────────────────────
 * ① 세액 핀 = 엔진 수정 **전** 같은 입력에 대한 «규칙 가정» 값을 `buildTotalTax`로 따로 계산한 throwaway probe(2026-12-16, 계획서 §1-2)이고, 엔진이 그 값과 같은지 본다.
 * ② 성분 검증 = 같은 입력의 `buildingUnit: "dong"` 실행에서 읽은 총액 echo(`landTransferGain`)에 §106②2호 산식(`floor(상가 토지분 양도차익 × 초과 비율)`)을 손으로 적용한 값.
 * ③ 보존 법칙 — 1동 ↔ 1구는 과세 양도차익 합이 같다(양도차익을 비사업용 토지 파트로 **옮길** 뿐 만들지 않는다).
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calc } from "../_helpers/mixed-use-identity-std";
import { makeMockRates } from "../_helpers/mock-rates";
import { mixedUseExcessLand, CASE14_TRANSFER_DATE } from "../_helpers/mixed-use-fixture";
import { isNblWholeBuildingByUnit } from "@/lib/tax-engine/mixed-use-building-unit";
import { mixedExcessAreaCandidate } from "@/lib/tax-engine/mixed-use-excess-area";
import { isMixedMetroSelectionRequired } from "@/lib/tax-engine/mixed-use-metro-required";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const rates = makeMockRates();

/** 사례14 배율초과 픽스처(토지 1000㎡·정착 100㎡·수도권 주거 3배) — 비과세 불성립 */
function nonExempt(over: Partial<MixedUseAssetInput>, price = 8_000_000_000, housingPrice = 2_000_000_000) {
  const asset = mixedUseExcessLand({
    transferStandardPrice: { housingPrice, commercialBuildingPrice: 50_000_000, landPricePerSqm: 6_100_000 },
    isOneHouseExempt: false,
    residentialFloorArea: 500,
    nonResidentialFloorArea: 333.06,
    ...over,
  });
  return calc(price, CASE14_TRANSFER_DATE, asset, rates);
}

describe("술어 — isNblWholeBuildingByUnit (§106②2호 «100분의 50 이상»)", () => {
  const a = (res: number, non: number, buildingUnit?: "dong" | "gu") => ({ residentialFloorArea: res, nonResidentialFloorArea: non, buildingUnit });
  it("1구 + 주거 > 비주거 → true · 정확히 50%(같음) → true · 50% 미만 → false", () => {
    expect(isNblWholeBuildingByUnit(a(150, 100, "gu"))).toBe(true);
    expect(isNblWholeBuildingByUnit(a(100, 100, "gu"))).toBe(true);
    expect(isNblWholeBuildingByUnit(a(99.99, 100, "gu"))).toBe(false);
  });
  it("1동·미선택은 항상 false(종전)", () => {
    expect(isNblWholeBuildingByUnit(a(150, 100, "dong"))).toBe(false);
    expect(isNblWholeBuildingByUnit(a(150, 100, undefined))).toBe(false);
  });
  it("mixedExcessAreaCandidate — 정확히 50%에서 1구면 전체 토지 기준(영 §154③ `>`는 같음에서 whole이 아니다)", () => {
    const base = { residentialFloorArea: 100, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 600, isMetropolitanArea: true, zoneType: "residential" };
    const dong = mixedExcessAreaCandidate({ ...base, buildingUnit: "dong" });
    const gu = mixedExcessAreaCandidate({ ...base, buildingUnit: "gu" });
    expect(gu).toBe(300); // 600 − 100×3
    expect(dong).toBeLessThan(gu); // 안분: 주택 토지 300 − 정착 50×3 = 150
    expect(dong).toBe(150);
    expect(mixedExcessAreaCandidate(base)).toBe(150); // 미선택 = 종전(PR-B가 상위집합으로 바꾼다)
  });
  it("isMixedMetroSelectionRequired — 정확히 50% + 1구면 전체 토지 기준 초과가 수도권 여부에 따라 갈린다", () => {
    const base = { residentialFloorArea: 100, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 320, zoneType: "residential" };
    // 수도권 3배 → 한도 300 → 초과 20 / 수도권 밖 5배 → 한도 500 → 초과 0. 안분: 주택 160 − 50×3=10 vs 160 − 50×5<0 → 10 ≠ 0 이라 1동에서도 갈린다.
    // 두 기준 모두에서 갈리는 값을 피해 «1구만 갈리는» 시료를 만든다: 토지 300 → 3배 한도 300 → 초과 0 / 1동 안분 150−150=0.
    const only = { ...base, totalLandArea: 301 };
    // 1구: 301−300=1 vs 0 → 갈림. 1동: 주택토지 150.5 − 50×3 = 0.5 vs 0 → 갈림(작지만 다름). 둘 다 true라 구분이 안 되므로 1구 값 자체만 확인한다.
    expect(isMixedMetroSelectionRequired({ ...only, buildingUnit: "gu" })).toBe(true);
  });
});

describe("비과세 불성립 · 1구 · 주거 60%(500/333.06) · 토지 1000㎡ · 양도 80억 (probe S1)", () => {
  const dong = nonExempt({ buildingUnit: "dong" });
  const none = nonExempt({});
  const gu = nonExempt({ buildingUnit: "gu" });

  it("1동·미선택은 종전과 같다 — 산출세액 1,077,187,087(수정 전 master 실측)", () => {
    expect(dong.total.transferTax).toBe(1_077_187_087);
    expect(none.total.transferTax).toBe(1_077_187_087);
    expect(dong.nonBusinessLandPart?.excessBasis?.basis).toBeUndefined();
  });

  it("1구 — 초과면적 = 전체 토지 − 건물 전체 정착면적 × 배율 = 1000 − 100×3 = 700㎡(1동은 주택 토지 600 − 정착 60×3 = 420.14㎡ — 연면적 비율 안분의 2자리 반올림)", () => {
    expect(dong.nonBusinessLandPart?.excessArea).toBe(420.14);
    expect(gu.nonBusinessLandPart?.excessArea).toBe(700);
    expect(gu.nonBusinessLandPart?.excessBasis).toMatchObject({ landArea: 1000, footprintArea: 100, wholeBuildingDeemedHouse: false, basis: "unit_gu_106_2" });
  });

  it("1구 — 상가 토지분 양도차익 × 0.7이 비사업용 토지로 옮겨간다(손계산 floor)", () => {
    const c = dong.commercialPart.landTransferGain; // 옮기기 전 총액
    const h = dong.housingPart.nonBusinessTransferredGain; // 주택 토지분 몫(1동·1구 같다)
    const carved = Math.floor(c * 0.7);
    expect(gu.commercialPart.nblCarvedLandGain).toBe(carved);
    expect(gu.nonBusinessLandPart?.commercialLandTransferredGain).toBe(carved);
    expect(gu.housingPart.nonBusinessTransferredGain).toBe(h);
    expect(gu.nonBusinessLandPart?.transferGain).toBe(h + carved);
    // 상가 파트는 옮긴 몫만 빠지고 그대로 과세 — 비과세 전용 플래그를 세우지 않고 건물 소득을 0으로 만들지 않는다
    expect(gu.commercialPart.deemedHouseBy154_3Main).toBeUndefined();
    expect(gu.commercialPart.transferGain).toBe(dong.commercialPart.transferGain - carved);
    expect(gu.commercialPart.buildingIncomeAmount).toBe(dong.commercialPart.buildingIncomeAmount);
    expect(gu.commercialPart.landTransferGain).toBe(c); // echo는 총액 그대로
  });

  it("1구 — 상가 잔여 토지의 장특을 다시 계산한다(옮긴 몫은 비사업용 파트 장특)", () => {
    const c = dong.commercialPart.landTransferGain;
    const carved = Math.floor(c * 0.7);
    const remain = c - carved;
    const rate = 0.3; // 표1 15년 이상(토지 1992 취득 · 30년)
    const ded = Math.floor(remain * rate);
    expect(gu.commercialPart.landIncomeAmount).toBe(remain - ded);
    expect(gu.commercialPart.incomeAmount).toBe(gu.commercialPart.landIncomeAmount! + gu.commercialPart.buildingIncomeAmount!);
    const nbGain = gu.nonBusinessLandPart!.transferGain;
    expect(gu.nonBusinessLandPart?.longTermDeductionAmount).toBe(Math.floor(nbGain * 0.3));
    expect(gu.nonBusinessLandPart?.incomeAmount).toBe(nbGain - Math.floor(nbGain * 0.3));
  });

  it("보존 법칙 — 1동과 1구의 과세 양도차익 합(주택 과세분 + 상가 + 비사업용)이 같다", () => {
    const sum = (r: typeof dong) => r.housingPart.proratedTaxableGain + r.commercialPart.transferGain + (r.nonBusinessLandPart?.transferGain ?? 0);
    expect(sum(gu)).toBe(sum(dong));
  });

  it("1구 — 산출세액 1,193,893,594(독립 probe 값 · §104⑤ 2호가 이긴다)", () => {
    expect(gu.total.rateBasis).toBe("clause2");
    expect(gu.total.transferTax).toBe(1_193_893_594);
  });

  it("1구 — 근거 고지(§106②2호)가 나온다 · 비과세 전용 «시행령 §154③ 본문» 고지는 나오지 않는다", () => {
    const w = gu.warnings.join("\n");
    expect(w).toContain("지방세법 §106②2호");
    expect(w).not.toContain("시행령 §154③ 본문");
  });
});

describe("경계 — 주거 정확히 50%(333.06/333.06) · 토지 600㎡ · 비과세 불성립 (probe S3)", () => {
  const over = { residentialFloorArea: 333.06, nonResidentialFloorArea: 333.06, totalLandArea: 600 };
  it("1동 1,511,943,914 → 1구 1,585,591,211 — §106②2호 «이상»이라 같음에서 전체 주택", () => {
    expect(nonExempt({ ...over, buildingUnit: "dong" }).total.transferTax).toBe(1_511_943_914);
    const gu = nonExempt({ ...over, buildingUnit: "gu" });
    expect(gu.total.transferTax).toBe(1_585_591_211);
    expect(gu.nonBusinessLandPart?.excessArea).toBe(300); // 600 − 100×3
  });
  it("정확히 50% 고지에 두 경계(영 §154③ · §106②2호)가 다르다는 사실이 적힌다", () => {
    const w = nonExempt({ ...over, buildingUnit: "gu" }).warnings.join("\n");
    expect(w).toContain("정확히 50%");
    expect(w).toContain("§154③");
  });
});

describe("1구 · 주거 50% 미만(21.6%) — 계획서 Q-2 안 B: 종전(안분) 그대로", () => {
  it("probe S4 1,541,254,308 — 1동과 같고 새 경로 echo가 없다", () => {
    const small = { residentialFloorArea: 91.78, nonResidentialFloorArea: 333.06 };
    const dong = nonExempt({ ...small, buildingUnit: "dong" });
    const gu = nonExempt({ ...small, buildingUnit: "gu" });
    expect(dong.total.transferTax).toBe(1_541_254_308);
    expect(gu.total.transferTax).toBe(1_541_254_308);
    expect(gu.nonBusinessLandPart?.excessBasis?.basis).toBeUndefined();
    expect(gu.commercialPart.nblCarvedLandGain).toBeUndefined();
  });
});

describe("1구 · 양도 30억(주택 토지분 차손 포함 시료)", () => {
  /**
   * ⚠️ 계획서 §1-2 probe(240,443,643)는 «전 파트 장특률 30%»를 가정해 이 시료에서 틀렸다(계획서 V-5). 이 시료는 주택 토지분이 차손(−160,067,992)이라
   * 비사업용 파트가 상가 토지분 몫(826,703,784)과 **상쇄된 순액**(666,635,792)에 장특 30%를 매긴다 — 상가 토지분 전체(1,181,005,406)에 매기던 1동보다 장특 대상이 작다.
   * 손계산(엔진과 무관한 산술): 파트 소득 = 주택 −68,600,568 · 상가 토지 248,011,136 · 상가 건물 10,755,878 · 비사업용 466,645,055(=666,635,792−199,990,737),
   *   합계 656,811,501 → 1호 = 누진(654,311,501) = 238,870,830
   *   2호 = 누진(차손 통산 후 일반 190,166,446 = 52,323,249) + 누진(비사업용 464,145,055 = 159,718,022) + 10%p(46,414,505) = 258,455,776
   *   MAX = 2호.
   */
  it("산출세액 218,702,263 → 258,455,776(손계산 일치) · 보존 법칙 유지", () => {
    const dong = nonExempt({ buildingUnit: "dong" }, 3_000_000_000, 1_200_000_000);
    const gu = nonExempt({ buildingUnit: "gu" }, 3_000_000_000, 1_200_000_000);
    expect(dong.total.transferTax).toBe(218_702_263);
    expect(gu.nonBusinessLandPart?.transferGain).toBe(-160_067_992 + 826_703_784);
    expect(gu.nonBusinessLandPart?.incomeAmount).toBe(466_645_055);
    expect(gu.total.aggregateIncome).toBe(656_811_501);
    expect(gu.total.rateBasis).toBe("clause2");
    expect(gu.total.transferTax).toBe(258_455_776);
    const sum = (r: typeof dong) => r.housingPart.proratedTaxableGain + r.commercialPart.transferGain + (r.nonBusinessLandPart?.transferGain ?? 0);
    expect(sum(gu)).toBe(sum(dong));
  });
});

describe("OH-17 경로(비과세 성립 · ≤12억 · 주거 > 비주거) — 1구는 전체 기준 그대로, 1동은 PR-C(계획서 §12)", () => {
  const a3 = (over: Partial<MixedUseAssetInput>): MixedUseAssetInput => ({
    isMixedUseHouse: true,
    residentialFloorArea: 150,
    nonResidentialFloorArea: 100,
    buildingFootprintArea: 100,
    totalLandArea: 500,
    landAcquisitionDate: new Date("2021-06-01"),
    buildingAcquisitionDate: new Date("2021-06-01"),
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
    acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
    residencePeriodYears: 3,
    isMetropolitanArea: true,
    zoneType: "residential",
    isOneHouseExempt: true,
    ...over,
  });
  const TD = new Date("2024-06-01");
  it("1구는 건물 전체 기준 + 상가 토지분 몫도 비사업용(근거 «§154③ 본문»·전체 기준) — 종전과 같다", () => {
    const gu = calc(1_000_000_000, TD, a3({ buildingUnit: "gu" }), rates);
    expect(gu.nonBusinessLandPart?.excessBasis?.wholeBuildingDeemedHouse).toBe(true);
    expect(gu.nonBusinessLandPart?.commercialLandTransferredGain).toBeGreaterThan(0);
    expect(gu.commercialPart.limitExcessTaxableLandGain).toBeUndefined();
  });
  it("1동은 상가 토지분 한도 초과 몫이 비사업용이 아니라 일반 과세다 — 산출세액이 1구보다 작다(정확한 값은 mixed-use-nbl-oh17-dong anchor)", () => {
    const gu = calc(1_000_000_000, TD, a3({ buildingUnit: "gu" }), rates);
    const dong = calc(1_000_000_000, TD, a3({ buildingUnit: "dong" }), rates);
    expect(dong.nonBusinessLandPart?.commercialLandTransferredGain).toBeUndefined();
    expect(dong.commercialPart.limitExcessTaxableLandGain).toBeGreaterThan(0);
    expect(dong.total.transferTax).toBeLessThan(gu.total.transferTax);
  });
  it("OH-17 + 주택 부분 증축 — 1구도 1동도 증축 충돌로 막지 않는다(증축 한도는 비과세 축 — 건물 전체 기준이라 1동/1구와 무관)", () => {
    const ext = { extensionDate: new Date("2023-01-01"), preExtensionResidentialFloorArea: 100, preExtensionFootprintArea: 100 };
    for (const unit of ["gu", "dong"] as const) {
      expect(() => calc(1_000_000_000, TD, a3({ houseExtension: ext, buildingUnit: unit }), rates)).not.toThrow();
    }
  });
});

describe("비과세 성립 · 정확히 50%(150/150) · ≤12억 — 비과세는 단서(상가 과세), NBL만 전체 토지 판정", () => {
  const a = (over: Partial<MixedUseAssetInput>): MixedUseAssetInput => ({
    isMixedUseHouse: true,
    residentialFloorArea: 150,
    nonResidentialFloorArea: 150,
    buildingFootprintArea: 100,
    totalLandArea: 500,
    landAcquisitionDate: new Date("2021-06-01"),
    buildingAcquisitionDate: new Date("2021-06-01"),
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
    acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
    residencePeriodYears: 3,
    isMetropolitanArea: true,
    zoneType: "residential",
    isOneHouseExempt: true,
    ...over,
  });
  const TD = new Date("2024-06-01");
  it("상가 건물·잔여 토지는 계속 과세되고(비과세 전용 플래그 없음) 상가 토지분 초과 몫만 비사업용으로 옮겨진다", () => {
    const dong = calc(1_000_000_000, TD, a({ buildingUnit: "dong" }), rates);
    const gu = calc(1_000_000_000, TD, a({ buildingUnit: "gu" }), rates);
    expect(dong.commercialPart.incomeAmount).toBeGreaterThan(0); // A3 «경계 짝» — 같음은 단서라 상가 과세
    expect(gu.commercialPart.deemedHouseBy154_3Main).toBeUndefined();
    expect(gu.commercialPart.buildingIncomeAmount).toBe(dong.commercialPart.buildingIncomeAmount);
    // 초과 = 500 − 100×3 = 200㎡ → 비율 0.4
    expect(gu.nonBusinessLandPart?.excessArea).toBe(200);
    const carved = Math.floor(dong.commercialPart.landTransferGain * 0.4);
    expect(gu.commercialPart.nblCarvedLandGain).toBe(carved);
    expect(gu.nonBusinessLandPart?.transferGain).toBe(gu.housingPart.nonBusinessTransferredGain + carved);
    expect(gu.commercialPart.transferGain).toBe(dong.commercialPart.transferGain - carved);
  });
});

describe("충돌 가드 — 1구(주거 ≥ 50%) + 주택 부분 증축은 계산하지 않는다(계획서 V-9)", () => {
  it("INVALID_INPUT", () => {
    const run = () =>
      calc(
        8_000_000_000,
        CASE14_TRANSFER_DATE,
        mixedUseExcessLand({
          isOneHouseExempt: false,
          residentialFloorArea: 500,
          nonResidentialFloorArea: 333.06,
          buildingUnit: "gu",
          houseExtension: { extensionDate: new Date("2015-01-01"), preExtensionResidentialFloorArea: 300, preExtensionFootprintArea: 60 },
          transferStandardPrice: { housingPrice: 2_000_000_000, commercialBuildingPrice: 50_000_000, landPricePerSqm: 6_100_000 },
        }),
        rates,
      );
    expect(run).toThrow(/증축/);
  });
});

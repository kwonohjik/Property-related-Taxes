/**
 * anchor ⑦ SR1225-136(D2-V2) — 일부가 이미 주택이던 겸용주택에서 상가를 주택으로 바꾼 부분을 비과세에서 떼어 과세했으면, 결과 화면이 엔진 echo
 * (`housingPart.usageChangePart`)대로 «바꾼 부분 과세» 문구와 산식을 그린다(「12억 이하 → 전액 비과세 0」 · 주택 전체 안분 산식을 그리지 않는다).
 * 시료: 2014 취득 · 취득 때 주거 100㎡ · 상가 200㎡ → 양도 때 주거 200㎡ · 상가 100㎡, 용도변경 2025-10-01 · 2026-06-10 양도(바꾼 부분 보유 2년 미만).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { fourPartLthdSplitRows } from "@/components/calc/results/transfer/FilingFormTableFinancials";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../tax-engine/_helpers/mixed-use-identity-std";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { usageChangeLthdDisplay } from "@/components/calc/results/mixed-use/MixedUseUsageChangeRows";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { DetailedCalculationStatementCard } from "@/components/calc/results/transfer/DetailedCalculationStatementCard";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);
const D = (s: string) => new Date(s);
const asset: MixedUseAssetInput = {
  isMixedUseHouse: true,
  residentialFloorArea: 200,
  nonResidentialFloorArea: 100,
  buildingFootprintArea: 150,
  totalLandArea: 300,
  landAcquisitionDate: D("2014-03-15"),
  buildingAcquisitionDate: D("2014-03-15"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
  acquisitionStandardPrice: { housingPrice: 200_000_000, commercialBuildingPrice: 120_000_000, landPricePerSqm: 1_000_000 },
  residencePeriodYears: 0,
  isMetropolitanArea: false,
  zoneType: "residential",
  isOneHouseExempt: true,
  partialUsageChange: { direction: "commercial_to_house", acqResidentialArea: 100, acqCommercialArea: 200, usageChangeDate: D("2025-10-01") },
};
const text = (price: number) => {
  const b = calc(price, D("2026-06-10"), asset, makeMockRates());
  return { b, h: b.housingPart, t: render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "" };
};
const won = (n: number) => n.toLocaleString();

describe("SR1225-136 결과 화면 — 바꾼 부분 과세 문구와 산식(엔진 echo)", () => {
  it("12억 이하 — 당초 주택분 비과세 · 바꾼 부분 과세 행(「전액 비과세 0」이 아니다)", () => {
    const { h, t } = text(1_100_000_000);
    const u = h.usageChangePart!;
    expect(h.isExempt).toBe(true);
    expect(h.proratedTaxableGain).toBe(u.landGain + u.buildingGain);
    expect(h.proratedTaxableGain).toBeGreaterThan(0);
    expect(t).toContain("적용 (12억 이하 당초 주택분 비과세 — 상가에서 주택으로 바꾼 부분은 바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주) 미달로 과세)");
    expect(t).toContain("12억 이하 → 당초 주택분 비과세 · 상가에서 바꾼 부분 과세");
    expect(t).toContain(`상가에서 주택으로 바꾼 부분 ${won(h.proratedTaxableGain)} = (부수토지 양도차익 ${won(h.landTransferGain)} + 건물 양도차익 ${won(h.buildingTransferGain)})`);
    expect(t).toContain("바꾼 면적 100.00㎡");
    expect(t).toContain("양도 때 주택 연면적 200.00㎡");
    expect(t).toContain("부동산거래관리과-1405");
    expect(t).not.toContain("12억 이하 → 전액 비과세");
    expect(t).not.toContain("적용 (12억 이하 비과세)");
  });

  // D2-V8 — 엔진은 바꾼 부분을 보유 · 거주로 함께 판정한다. 강남(용도변경일 2023-01-10 조정대상지역)에서 바꾼 날부터 3년 5개월 보유했지만
  //   거주 12개월이라 거주요건만 못 채운 시료 — 화면이 「보유요건 미달」이라고 적지 않는다.
  it("거주요건만 못 채운 바꾼 부분 — 사유를 「보유요건」으로 적지 않는다", () => {
    const a: MixedUseAssetInput = {
      ...asset,
      regionCode: "1168010100",
      residencePeriodYears: 1,
      partialUsageChange: { ...asset.partialUsageChange!, usageChangeDate: D("2023-01-10") },
    };
    const b = calc(1_100_000_000, D("2026-06-10"), a, makeMockRates());
    const t = render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "";
    expect(b.housingPart.usageChangePart?.changedArea).toBe(100);
    expect(t).toContain("상가에서 주택으로 바꾼 부분은 바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주) 미달로 과세");
    expect(t).toContain("바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주 — 소득세법 시행령 §154① · ⑤ 단서)을 채우지 못해 비과세에서 제외");
    expect(t).not.toContain("보유요건 미달");
    expect(t).not.toContain("바꾼 날부터 보유요건");
  });

  it("12억 초과 — 바꾼 부분 전액 + 당초 주택분에만 12억 초과 안분", () => {
    const { b, h, t } = text(2_000_000_000);
    const u = h.usageChangePart!;
    const changed = u.landGain + u.buildingGain;
    expect(h.isExempt).toBe(false);
    expect(b.calculationRoute.highValueRule).toBe("above_threshold_prorated");
    expect(t).toContain("적용 (12억 초과 안분 과세 — 상가에서 주택으로 바꾼 부분은 바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주) 미달로 전액 과세)");
    expect(t).toContain(`상가에서 주택으로 바꾼 부분 ${won(changed)}`);
    expect(t).toContain(`당초 주택분 12억 초과 안분 (주택 양도차익 ${won(h.transferGain)} - 바꾼 부분 ${won(changed)})`);
    expect(t).toContain(`= ${won(h.proratedTaxableGain - changed)}`);
    // 표시 산식이 엔진 값과 맞는다(토지 · 건물 따로 원 미만 버림이라 1원 안쪽)
    const base = h.highValueBase!;
    expect(Math.abs(Math.floor(((h.transferGain - changed) * (base - 1_200_000_000)) / base) - (h.proratedTaxableGain - changed))).toBeLessThanOrEqual(1);
    // 주택 전체에 안분하는 종전 산식 「(주택 양도차익 …) ×」만 있는 행이 아니다
    expect(t).not.toContain(`(주택 양도차익 ${won(h.transferGain)}) ×`);
  });
});

/**
 * D2-V9 — 당초 주택분에 표2, 바꾼 부분에 표1이 걸리면 보유 · 거주 기간분은 당초 주택분 공제만 표2 비율로 나누고 바꾼 부분 공제는 보유분에 더한다.
 * 종전에는 합계 공제를 표2 비율(보유 40 : 거주 20)로 다시 나눠 신고서 거주 기간분이 23,830,400(실제 2,166,400)이었다. 공제 합계 · 세액은 그대로다.
 */
describe("SR1225-136 D2-V9 — 장기보유공제 보유 · 거주 기간분과 화면 행(당초 주택분 표2 + 바꾼 부분 표1)", () => {
  const lthd = (price: number) => {
    const b = calc(price, D("2026-06-10"), { ...asset, residencePeriodYears: 5 }, makeMockRates());
    const form: Record<string, number | null> = {};
    fourPartLthdSplitRows(b, 0, 0, true, (row, col, n) => (form[`${row}.${col}`] = n));
    return { b, h: b.housingPart, form, t: render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "" };
  };

  it("20억 · 거주 5년 — 거주분 = 당초 주택분 × 거주 20%, 보유분 + 거주분 = 합계", () => {
    const { h, form, t } = lthd(2_000_000_000);
    const u = h.usageChangePart!;
    expect(h.longTermDeductionTable).toBe(2);
    expect(u).toMatchObject({ landGain: 216_640_000, buildingGain: 54_160_000, landRate: 0.24, buildingRate: 0.24, landDeduction: 51_993_600, buildingDeduction: 12_998_400 });
    const original = h.proratedTaxableGain - u.landGain - u.buildingGain;
    expect(original).toBe(10_832_000);
    // 합계(세액 불변) = 당초 주택분 × 60% + 바꾼 부분 × 24%
    expect(h.longTermDeductionAmount).toBe(6_499_200 + 64_992_000);
    expect(h.residenceDeductionAmount).toBe(2_166_400); // 10,832,000 × 20%
    expect(h.holdingDeductionAmount).toBe(69_324_800);
    expect(h.holdingDeductionAmount! + h.residenceDeductionAmount!).toBe(h.longTermDeductionAmount);
    for (const part of [h.partLthd!.land, h.partLthd!.building]) {
      expect(part.holdingDeductionAmount + part.residenceDeductionAmount).toBe(part.longTermDeduction);
    }
    // 신고서 표 — 보유 기간분 · 거주 기간분 합계 열
    expect(form["ltHoldingPart.total"]).toBe(69_324_800);
    expect(form["ltResidencePart.total"]).toBe(2_166_400);
    // 결과 화면 행
    expect(t).toContain("장기보유공제 (당초 주택분 표2 60.00% · 바꾼 부분 표1 24.00%)");
    expect(t).toContain("당초 주택분 10,832,000 × 표2 60.00% = 6,499,200 + 바꾼 부분 270,800,000 × 표1 24.00% = 64,992,000");
    expect(t).not.toContain("장기보유공제 (표2, 60.00%)");
  });

  it("11억 · 거주 5년(당초 주택분 비과세) — 공제는 바꾼 부분 표1뿐이고 거주분은 0", () => {
    const { h, form, t } = lthd(1_100_000_000);
    const u = h.usageChangePart!;
    expect(h.isExempt).toBe(true);
    expect(h.longTermDeductionAmount).toBe(u.landDeduction! + u.buildingDeduction!);
    expect(h.residenceDeductionAmount).toBe(0);
    expect(form["ltResidencePart.total"]).toBe(0);
    expect(form["ltHoldingPart.total"]).toBe(h.longTermDeductionAmount);
    expect(t).toContain("장기보유공제 (바꾼 부분 표1 24.00%)");
    expect(t).not.toContain("장기보유공제 (표2, 60.00%)");
  });
});

/**
 * D2-V12 — 상세명세서 주택분 장특 세 줄과 계산 단계 라벨도 결과 화면 행과 같은 말로 적는다(당초 주택분 × 표2 + 바꾼 부분 × 표1, 거주분 = 당초 주택분 × 거주율).
 * 종전: 「주택분 과세대상 양도차익 × 표2 [보유 12년 40% + 거주 5년 20%] = 71,491,200」(281,632,000 × 60% = 168,979,200 — 산식이 금액을 설명하지 못함),
 * 보유분 「× 보유 40% = 69,324,800」, 거주분 「× 거주 20% = 2,166,400」, 계산 단계 「장기보유공제 (표2, 60%)」.
 */
describe("SR1225-136 D2-V12 — 상세명세서 · 계산 단계 장특 산식(당초 주택분 표2 + 바꾼 부분 표1)", () => {
  const statement = (b: MixedUseGainBreakdown) => {
    const fd = createDefaultTransferFormData();
    const a0 = { ...fd.assets[0], acquisitionDate: "2014-03-15" };
    const formData = { ...fd, transferDate: "2026-06-10", assets: [a0] };
    const items = buildStatementItems(mixedUseToFilingResult(b), formData, a0, undefined, undefined);
    const get = (k: string) => items.get(k)!;
    const rendered = render(<DetailedCalculationStatementCard result={mixedUseToFilingResult(b)} formData={formData} asset={a0} />).container.textContent ?? "";
    return { part: get("ltHousingPart"), hold: get("ltHousingHolding"), res: get("ltHousingResidence"), rendered };
  };
  const stepLabel = (b: MixedUseGainBreakdown) => b.steps.find((s) => s.id === "step-5-housing")!.values.find((v) => v.label.startsWith("장기보유공제"))!.label;

  it("20억 · 거주 5년 — 세 줄 산식이 금액을 설명하고 계산 단계 라벨도 나눠 적는다", () => {
    const b = calc(2_000_000_000, D("2026-06-10"), { ...asset, residencePeriodYears: 5 }, makeMockRates());
    const { part, hold, res } = statement(b);
    expect(Math.floor(10_832_000 * 0.6)).toBe(6_499_200);
    expect(Math.floor(10_832_000 * 0.4)).toBe(4_332_800);
    expect(Math.floor(10_832_000 * 0.2)).toBe(2_166_400);
    expect(part.value).toBe(71_491_200);
    expect(part.formula).toBe("당초 주택분 10,832,000 × 표2 [보유 12년 40% + 거주 5년 20%] = 6,499,200 + 바꾼 부분 270,800,000 × 표1 24% = 64,992,000 → 71,491,200");
    expect(hold.value).toBe(69_324_800);
    expect(hold.formula).toBe("당초 주택분 10,832,000 × 보유 40% = 4,332,800 + 바꾼 부분 270,800,000 × 표1 24% = 64,992,000 → 69,324,800");
    expect(res.value).toBe(2_166_400);
    expect(res.formula).toBe("당초 주택분 10,832,000 × 거주 20% = 2,166,400(거주 5년 · 바꾼 부분은 표1 — 거주기간 공제 없음)");
    expect(stepLabel(b)).toBe("장기보유공제 (당초 주택분 표2 60% · 바꾼 부분 표1 24%)");
    // 화면에 그린 상세명세서
    const t = statement(b).rendered;
    for (const f of [part.formula, hold.formula, res.formula]) expect(t).toContain(f);
    expect(t).not.toContain("주택분 과세대상 양도차익 × 표2");
  });

  it("11억 · 거주 5년(당초 주택분 비과세) — 바꾼 부분 표1만, 거주분 0", () => {
    const b = calc(1_100_000_000, D("2026-06-10"), { ...asset, residencePeriodYears: 5 }, makeMockRates());
    const { part, hold, res } = statement(b);
    expect(part.formula).toBe("바꾼 부분 147,050,000 × 표1 24% = 35,292,000 → 35,292,000");
    expect(hold.formula).toBe("바꾼 부분 147,050,000 × 표1 24% = 35,292,000 → 35,292,000");
    expect(res.value).toBe(0);
    expect(res.formula).toBe("0 (당초 주택분 비과세 · 바꾼 부분은 표1 — 거주기간 공제 없음)");
    expect(stepLabel(b)).toBe("장기보유공제 (바꾼 부분 표1 24%)");
  });
});

/**
 * SR1225-136(사용자 결정 15 · 종전 D2-V13) — 조특법 §97의3 · §97의4 · §98의2 장특 특례는 당초 주택분에만 붙이고, 바꾼 부분(취득 때 상가였던 면적)은
 * 취득일부터 표1이다(「확인 필요」 고지). 단건 = 함께 양도 파트 카드(원 단위 — 바꾼 부분 카드에는 특례를 싣지 않는다).
 * 종전(D2-V13): 특례가 「파트 과세 양도차익 전체 × 특례율」로 바꾼 부분까지 다시 써 공제 188,428,536 · 95,754,880 · 112,652,800(납부 3,746,070 ·
 * 30,670,191 · 24,164,492)이었고, 함께 양도 «바꾼 부분» 카드도 특례를 받았다.
 */
describe("SR1225-136 결정 15 — 장특 특례는 당초 주택분에만 · 바꾼 부분은 표1", () => {
  const R973 = {
    type: "rental_97_3", registrationDate: D("2014-04-01"), rentalStartDate: D("2014-04-01"), isTaxRegistered: true, taxRegistrationDate: D("2014-04-01"), isNationalHousingScale: true,
    region: "capital", officialPriceAtStart: 500_000_000, isPrivateConstructionRental: true, rentalContinuesToTransfer: true, stdPriceAtAcquisition: 333_333_333, stdPriceAtTransfer: 872_000_000,
  };
  const R974 = { type: "rental_97_4", registrationDate: D("2014-04-01"), rentalStartDate: D("2014-04-01"), isTaxRegistered: true, taxRegistrationDate: D("2014-04-01"), rental974Category: "purchase_a", officialPriceAtStart: 500_000_000, region: "capital" };
  const R982 = { type: "unsold_98_2", contractDate982: D("2009-06-01"), isResident982: true, isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" };
  const NOTICE = "장기보유특별공제 특례는 상가에서 주택으로 바꾼 부분(취득 때 상가였던 면적)에 적용하지 않고";
  const A2010 = { landAcquisitionDate: D("2010-01-01"), buildingAcquisitionDate: D("2010-01-01") };
  /** 함께 양도 파트 카드를 단건 엔진으로 각각 계산한 장특 */
  const cardLthd = (a: MixedUseAssetInput, price: number): Record<string, number> => {
    const b = {
      ...baseTransferInput({
        propertyType: "housing", transferPrice: price, transferDate: D("2026-06-10"), acquisitionPrice: 0, expenses: 0, acquisitionDate: a.buildingAcquisitionDate, reductions: a.reductions,
        isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: a.residencePeriodYears * 12, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
      } as never),
      propertyId: "x", propertyLabel: "겸용",
    } as unknown as TransferTaxItemInput;
    const list = buildMixedUsePartCards(b, a, price, D("2026-06-10"), makeMockRates(), "x", "겸용");
    return Object.fromEntries(list.map((c) => [c.propertyId.split("#")[0], (calculateTransferTax(c as never, makeMockRates()) as { longTermHoldingDeduction: number }).longTermHoldingDeduction]));
  };

  it.each([
    // [조문, 자산, 표시 조문, 당초 주택분 토지 · 건물(특례), 바꾼 부분 토지 · 건물(표1), 납부세액]
    ["§97의3", { residencePeriodYears: 5, reductions: [R973] }, "조특법 §97의3", [5_797_800, 1_449_449], [51_993_600, 12_998_400], 39_723_708],
    ["§97의4(거주 0년 · 표1)", { residencePeriodYears: 0, reductions: [R974] }, "조특법 §97의4", [2_946_304, 736_576], [51_993_600, 12_998_400], 41_124_275], // 8,665,600 × (24% + 10%)
    ["§98의2(거주 0년 · 표1)", { residencePeriodYears: 0, ...A2010, reductions: [R982] }, "조특법 §98의2", [3_466_240, 866_560], [64_992_000, 16_248_000], 34_590_292], // 당초 × 40% · 바꾼 부분 표1 30%
  ] as [string, Partial<MixedUseAssetInput>, string, number[], number[], number][])("%s — 20억", (_n, over, article, orig, changed, payable) => {
    const a = { ...asset, ...over } as MixedUseAssetInput;
    const b = calc(2_000_000_000, D("2026-06-10"), a, makeMockRates());
    const h = b.housingPart;
    expect(h.usageChangePart).toMatchObject({ landGain: 216_640_000, buildingGain: 54_160_000, landDeduction: changed[0], buildingDeduction: changed[1] });
    expect([h.partLthd!.land.longTermDeduction, h.partLthd!.building.longTermDeduction]).toEqual([orig[0] + changed[0], orig[1] + changed[1]]);
    expect(h.longTermDeductionAmount).toBe(orig[0] + orig[1] + changed[0] + changed[1]);
    expect(b.total.totalPayable).toBe(payable);
    // 함께 양도 파트 카드 — 당초 주택분 카드만 특례, 바꾼 부분 카드는 표1
    const c = cardLthd(withIdentityHousingBuildingStd(a), 2_000_000_000);
    expect([c["mu-house-land"], c["mu-house-bld"], c["mu-house-land-chg"], c["mu-house-bld-chg"]]).toEqual([...orig, ...changed]);
    const notice = b.warnings.filter((w) => w.includes(NOTICE));
    expect(notice).toHaveLength(1);
    expect(notice[0]).toContain(`${article}①`);
    expect(notice[0]).toContain("확인 필요");
    // 결과 화면 · 계산 단계 · 상세명세서는 「당초 주택분 특례 + 바꾼 부분 표1」로 나눠 적는다
    const d = usageChangeLthdDisplay(h, (r) => `${r}`)!;
    expect(d.label).toBe(`장기보유공제 (당초 주택분 ${article} 특례 · 바꾼 부분 표1 ${changed[0] === 64_992_000 ? 0.3 : 0.24})`);
    expect(d.formula).toContain(`(${article} 특례) + 바꾼 부분 270,800,000 × 표1`);
    expect(b.steps.find((s) => s.id === "step-5-housing")!.values.some((v) => v.label.includes(`당초 주택분 ${article} 특례`))).toBe(true);
    const fd = createDefaultTransferFormData();
    const a0 = { ...fd.assets[0], acquisitionDate: "2014-03-15" };
    const items = buildStatementItems(mixedUseToFilingResult(b), { ...fd, transferDate: "2026-06-10", assets: [a0] }, a0, undefined, undefined);
    expect(items.get("ltHousingPart")!.formula).toContain(`(${article} 특례) + 바꾼 부분 270,800,000 × 표1`);
    expect(items.get("ltHousingPart")!.formula).toContain(`→ ${(orig[0] + orig[1] + changed[0] + changed[1]).toLocaleString()}`);
  });

  it("11억(당초 주택분 비과세) · §97의3 — 바꾼 부분만 표1, 카드도 같고 고지한다", () => {
    const a = { ...asset, residencePeriodYears: 5, reductions: [R973] } as MixedUseAssetInput;
    const b = calc(1_100_000_000, D("2026-06-10"), a, makeMockRates());
    expect(b.housingPart.longTermDeductionAmount).toBe(28_233_600 + 7_058_400); // 종전 98,385,184(특례)
    expect(b.total.totalPayable).toBe(12_713_712);
    const c = cardLthd(withIdentityHousingBuildingStd(a), 1_100_000_000);
    expect([c["mu-house-land-chg"], c["mu-house-bld-chg"]]).toEqual([28_233_600, 7_058_400]);
    expect(b.warnings.filter((w) => w.includes(NOTICE))).toHaveLength(1);
  });

  it("특례를 고르지 않았거나 1세대1주택 표2를 유지한 §98의2(파트 공제 그대로)는 echo를 남기고 고지하지 않는다", () => {
    for (const over of [{}, { landAcquisitionDate: D("2010-01-01"), buildingAcquisitionDate: D("2010-01-01"), reductions: [R982] }] as Partial<MixedUseAssetInput>[]) {
      const b = calc(2_000_000_000, D("2026-06-10"), { ...asset, residencePeriodYears: 5, ...over } as MixedUseAssetInput, makeMockRates());
      expect(b.housingPart.usageChangePart?.landDeduction).toBeGreaterThan(0);
      expect(b.warnings.some((w) => w.includes(NOTICE))).toBe(false);
    }
  });
});

/**
 * D2-V18 — 상세명세서 당초 주택분 토지 · 건물 산식의 보유 · 거주 연수를 파트마다 적는다(파트 echo `holdingYears` · `residenceYears`).
 * 종전: 토지 · 건물 모두 주택분 대표 연수(`h.holdingYears`)를 찍어, 토지를 먼저 · 나중에 취득한 겸용에서 산식의 연수와 공제율이 맞지 않았다.
 */
describe("SR1225-136 D2-V18 — 상세명세서 당초 주택분 보유연수는 파트별", () => {
  const statementOf = (over: Partial<MixedUseAssetInput>) => {
    const b = calc(2_000_000_000, D("2026-06-10"), { ...asset, residencePeriodYears: 5, ...over } as MixedUseAssetInput, makeMockRates());
    const fd = createDefaultTransferFormData();
    const a0 = { ...fd.assets[0], acquisitionDate: "2014-03-15" };
    const items = buildStatementItems(mixedUseToFilingResult(b), { ...fd, transferDate: "2026-06-10", assets: [a0] }, a0, undefined, undefined);
    return { part: items.get("ltHousingPart")!.formula };
  };
  it.each([
    // 종전: 토지 「표2 [보유 12년 16% + 거주 5년 16%]」(토지 보유 4년 · 거주 4년의 공제율인데 건물 연수를 찍었다)
    [
      "토지를 나중에 취득(2022-01-01)",
      { landAcquisitionDate: D("2022-01-01") },
      "당초 주택분 토지 8,665,600 × 표2 [보유 4년 16% + 거주 4년 16%] = 2,772,992 + 건물 2,166,400 × 표2 [보유 12년 40% + 거주 5년 20%] = 1,299,840 + " +
        "바꾼 부분 토지 216,640,000 × 표1 8% = 17,331,200 + 건물 54,160,000 × 표1 24% = 12,998,400 → 34,402,432",
    ],
    // 토지를 먼저 취득해 표2가 이겼다(기본통칙 95-0…1) — 토지 보유연수는 주택 부수토지로서(건물 12년)
    [
      "토지를 먼저 취득(2008-01-01)",
      { landAcquisitionDate: D("2008-01-01") },
      "당초 주택분 토지 8,665,600 × 표2 [주택 부수토지로서 보유 12년 40% + 거주 5년 20%] = 5,199,360 + 건물 2,166,400 × 표2 [보유 12년 40% + 거주 5년 20%] = 1,299,840 + " +
        "바꾼 부분 토지 216,640,000 × 표1 30% = 64,992,000 + 건물 54,160,000 × 표1 24% = 12,998,400 → 84,489,600",
    ],
  ] as [string, Partial<MixedUseAssetInput>, string][])("%s", (_n, over, want) => {
    const { part } = statementOf(over);
    expect(part).toBe(want);
  });
});

/** D2-V15 ③ — 일부가 이미 주택이던 건물을 「취득시점 자산 구성」 카드 · 사유가 「전체 상가」라고 적지 않는다. 전부 상가였던 건물은 그대로. */
describe("SR1225-136 D2-V15 — 취득시점 자산 구성 문구", () => {
  it("일부가 이미 주택이던 건물(취득 때 주거 100㎡ · 상가 200㎡)", () => {
    const { t } = text(1_100_000_000);
    expect(t).toContain("주택 일부 · 상가 → 양도시 상가 일부 주택화");
    expect(t).toContain("취득시점에도 겸용주택(주택 일부 · 상가)이었고 그 뒤 상가 일부를 주택으로 바꿨으므로");
    expect(t).not.toContain("전체 상가");
  });
  it("전부 상가였던 건물(취득 때 주거 0㎡ · 상가 300㎡) — 종전 문구", () => {
    const a: MixedUseAssetInput = { ...asset, partialUsageChange: { ...asset.partialUsageChange!, acqResidentialArea: 0, acqCommercialArea: 300 } };
    const t = render(<MixedUseResultCard breakdown={calc(1_100_000_000, D("2026-06-10"), a, makeMockRates())} />).container.textContent ?? "";
    expect(t).toContain("전체 상가 → 양도시 일부 주택화");
    expect(t).toContain("취득시점에는 전체 상가였으므로");
  });
});

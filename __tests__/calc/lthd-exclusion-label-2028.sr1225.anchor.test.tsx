/**
 * anchor — SR1225-63: 장기보유특별공제 배제 사유 문구의 근거 조문을 양도일로 고른다.
 *
 * 2028.1.1. 이후 양도는 배제 근거가 「소득세법」 §95② 괄호에서 §95④로 옮겨 간다 — 1호 미등기양도자산 · 2호 §104⑦ 각 호 자산. 공제 이름도
 * 주택은 「장기거주 소득공제」(②), 그 밖의 토지 · 건물은 「장기보유 소득공제」(③)로 갈린다(공포본 확인 2026-12-25). 종전에는 양도일과 무관하게 §95②로 적었다.
 * 미등기 사유는 토지에도 쓰이므로 두 이름을 함께 적는다. 공제액 · 세액은 그대로다.
 *
 * 분양권 · 승계조합원 입주권은 2028.1.1. 시행본에서 §95④(배제 목록)가 아니라 ②·③의 대상에 들지 않는다 — 두 항은 부동산(§94①1호)과
 * 「조합원입주권」만 들고 「조합원으로부터 취득한 것은 제외한다」.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { lthdExclusionLabel, lthdExclusionBasis } from "@/lib/tax-engine/legal-codes/transfer-house";
import { LTHD_EXCLUSION_LABEL } from "@/lib/tax-engine/legal-codes/transfer-house";
import { SurchargeRateImpactCard } from "@/components/calc/results/surcharge/SurchargeRateImpactCard";
import { buildLthdFallbackFormulas } from "@/components/calc/results/transfer/DetailedStatementLthdFormulas";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import type { SurchargeRateImpact } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer-result.types";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);

const BEFORE = "2027-12-31";
const AFTER = "2028-01-01";
const SURCHARGE_2028 = "조정대상지역 다주택 중과 대상 — 장기거주 소득공제 배제 (소득세법 §95 ④2호·§104⑦)";
const UNREGISTERED_2028 = "미등기 양도자산 — 장기거주·장기보유 소득공제 배제 (소득세법 §95 ④1호)";
const RIGHTS_BASIS_2028 = "소득세법 §95 ② · 소득세법 §95 ③";

describe("SR1225-63 라벨 — 양도일 경계", () => {
  it("LB-1 2027-12-31까지는 지금 문구, 2028-01-01부터 §95④", () => {
    for (const d of [undefined, BEFORE, new Date(BEFORE)]) {
      expect(lthdExclusionLabel("multi_house_surcharge", d)).toBe(LTHD_EXCLUSION_LABEL.multi_house_surcharge);
      expect(lthdExclusionLabel("unregistered", d)).toBe(LTHD_EXCLUSION_LABEL.unregistered);
    }
    for (const d of [AFTER, `${AFTER}T00:00:00.000Z`, new Date(AFTER)]) {
      expect(lthdExclusionLabel("multi_house_surcharge", d)).toBe(SURCHARGE_2028);
      expect(lthdExclusionLabel("unregistered", d)).toBe(UNREGISTERED_2028);
    }
  });

  it("분양권 · 승계 입주권 — 2028.1.1.부터 §95②·③의 대상이 아니다", () => {
    for (const [reason, name] of [["presale_right", "분양권"], ["successor_right_to_move_in", "승계취득 조합원입주권"]] as const) {
      expect(lthdExclusionLabel(reason, BEFORE)).toBe(LTHD_EXCLUSION_LABEL[reason]);
      expect(lthdExclusionLabel(reason, AFTER)).toBe(`${name} — 장기거주·장기보유 소득공제 대상 아님 (${RIGHTS_BASIS_2028})`);
      expect(lthdExclusionBasis(reason, BEFORE)).toBeUndefined();
      expect(lthdExclusionBasis(reason, AFTER)).toBe(RIGHTS_BASIS_2028);
    }
  });

  it("나머지 사유는 양도일과 무관하다", () => {
    expect(lthdExclusionLabel("non_business_land_pre_2016", AFTER)).toBe(LTHD_EXCLUSION_LABEL.non_business_land_pre_2016);
  });
});

describe("SR1225-63 엔진 산식 — 장기보유특별공제 줄", () => {
  const formula = (transferDate: string, over: Partial<TransferTaxInput>) => {
    const d = new Date(transferDate);
    const input = { ...baseTransferInput(), transferDate: d, acquisitionDate: new Date("2015-01-01"), transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, ...over } as TransferTaxInput;
    const r = calculateTransferTax(input, loadFallbackTransferRates(d));
    return [r.lthdExclusionReason, r.steps.find((s) => s.label === "장기보유특별공제")?.formula];
  };
  const TWO_HOUSES: Partial<TransferTaxInput> = { propertyType: "housing", isOneHousehold: true, householdHousingCount: 2, isRegulatedArea: true };

  it("다주택 중과", () => {
    expect(formula(BEFORE, TWO_HOUSES)).toEqual(["multi_house_surcharge", `0 — ${LTHD_EXCLUSION_LABEL.multi_house_surcharge}`]);
    expect(formula(AFTER, TWO_HOUSES)).toEqual(["multi_house_surcharge", `0 — ${SURCHARGE_2028}`]);
  });
  it("분양권 — 산식과 근거", () => {
    const d = new Date(AFTER);
    const input = { ...baseTransferInput(), transferDate: d, acquisitionDate: new Date("2015-01-01"), transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, propertyType: "presale_right" } as TransferTaxInput;
    const step = calculateTransferTax(input, loadFallbackTransferRates(d)).steps.find((s) => s.label === "장기보유특별공제");
    expect([step?.formula, step?.legalBasis]).toEqual([`0 — 분양권 — 장기거주·장기보유 소득공제 대상 아님 (${RIGHTS_BASIS_2028})`, RIGHTS_BASIS_2028]);
  });
  it("LB-2 미등기 토지 — 「장기보유 소득공제」가 들어간다", () => {
    const land: Partial<TransferTaxInput> = { propertyType: "land", isUnregistered: true };
    expect(formula(BEFORE, land)).toEqual(["unregistered", `0 — ${LTHD_EXCLUSION_LABEL.unregistered}`]);
    expect(formula(AFTER, land)).toEqual(["unregistered", `0 — ${UNREGISTERED_2028}`]);
    expect(formula(AFTER, land)[1]).toContain("장기보유 소득공제");
  });
});

describe("SR1225-63 화면", () => {
  const impact = (over: Partial<SurchargeRateImpact>): SurchargeRateImpact =>
    ({ surchargeType: "multi_house_2", isSurchargeCase: true, isRateSurchargeApplied: true, addonRate: 0.1, lthdExcluded: true, suspension: null, isUnregistered: false, shortTerm: null, shortTermNote: null, ...over }) as SurchargeRateImpact;
  const lthdLine = (over: Partial<SurchargeRateImpact>, transferDate?: string) => {
    cleanup();
    render(<SurchargeRateImpactCard rateImpact={impact(over)} transferDate={transferDate} />);
    return screen.getByTestId("surcharge-rate-lthd").textContent;
  };

  it("판정 메뉴 세율 영향 카드", () => {
    expect(lthdLine({}, BEFORE)).toBe("적용하지 않습니다(소득세법 §95② — 중과 대상 주택)");
    expect(lthdLine({}, AFTER)).toBe("적용하지 않습니다(소득세법 §95 ④2호 — 중과 대상 주택)");
    expect(lthdLine({})).toBe("적용하지 않습니다(소득세법 §95② — 중과 대상 주택)");
    expect(lthdLine({ isUnregistered: true }, BEFORE)).toBe(LTHD_EXCLUSION_LABEL.unregistered);
    expect(lthdLine({ isUnregistered: true }, AFTER)).toBe(UNREGISTERED_2028);
  });

  it("상세명세서 산식", () => {
    const label = (transferDate: string) =>
      buildLthdFallbackFormulas({
        result: { lthdExclusionReason: "multi_house_surcharge" } as TransferTaxResult,
        isAggregate: false, totalHoldingMs: 156, residenceMs: 0, useTable2: false, totalLth: 0, lthSplit: { holdingAmount: 0, residenceAmount: 0 }, transferDate,
      }).exclusionLabel;
    expect([label(BEFORE), label(AFTER)]).toEqual([LTHD_EXCLUSION_LABEL.multi_house_surcharge, SURCHARGE_2028]);
  });
});

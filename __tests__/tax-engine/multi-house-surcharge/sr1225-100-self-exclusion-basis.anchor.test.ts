/**
 * SR1225-100 — 양도 주택 **자체**가 배제 사유에 해당할 때의 근거 조문을 사유 문장에 싣는다. 결론(type · 중과 여부)은 그대로다.
 *
 * 「소득세법 시행령」 §167의3①: 3호 감면대상장기임대주택 · 4호 장기사원용주택 · 5호 조특법 감면주택 · 6호 「제155조제6항제1호에 해당하는
 * 국가유산주택」 · 8호 「저당권의 실행으로 인하여 취득하거나 채권변제를 대신하여 취득한 주택으로서 취득일부터 3년이 경과하지 아니한 주택」 ·
 * 12호 가·나목 소형 신축·준공 후 미분양(시행 2026.12.3. 본문).
 * 세대 구성별 조문 — 2주택 §167의10①2호(§167의3①2호~8호의2 준용) · 주택+권리 각 1 §167의11①2호 · 합 3 이상(권리 있음) N호·§167의4③2호 ·
 * 3주택 이상 §167의3①N호. 12호는 다·라목과 같은 네 갈래(§167의10①12호 · §167의11①11호 · §167의4③6호 · §167의3①12호).
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import type { HouseInfo } from "@/lib/tax-engine/multi-house-surcharge";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const D = "소득세법 시행령 ";
const presale = (id: string) => ({
  id, type: "presale_right" as const, acquisitionDate: new Date("2022-03-01"), region: "capital" as const, regionCriteria: "REGION" as const, rightValue: 500_000_000,
});
const other = (i: number): HouseInfo => makeHouse(`x${i}`, { regionCode: "11650", acquisitionDate: new Date("2016-01-01"), officialPrice: 500_000_000 });

/** 세대 구성 — 다른 일반주택 수 · 권리 수. `selfCounted`가 false(12호)면 양도 주택이 주택 수에서 빠지므로 다른 주택을 하나 더 둔다 */
const HH = [
  { name: "2주택", houses: 1, rights: 0, n: 2, regime: (_x: string) => `${D}§167의10①2호`, twelve: `${D}§167의10①12호` },
  { name: "3주택", houses: 2, rights: 0, n: 3, regime: (x: string) => `${D}${x}`, twelve: `${D}§167의3①12호 가·나목` },
  { name: "주택+권리 각 1", houses: 0, rights: 1, n: 2, regime: (_x: string) => `${D}§167의11①2호`, twelve: `${D}§167의11①11호` },
  { name: "합 3 이상(주택 1 + 권리 2)", houses: 0, rights: 2, n: 3, regime: (x: string) => `${D}${x}·§167의4③2호`, twelve: `${D}§167의4③6호` },
] as const;

const REASONS = [
  { label: "8호 저당권 실행 3년", ho: "§167의3①8호", type: "mortgage_execution_3years", over: { isMortgageExecution: true, acquisitionDate: new Date("2025-01-01") } },
  { label: "4호 사원용", ho: "§167의3①4호", type: "employee_housing_10years", over: { isEmployeeHousing: true, freeProvisionYears: 12 } },
  { label: "5호 조특법 감면주택 선언", ho: "§167의3①5호", type: "tax_special_exemption", over: { isTaxSpecialExemption: true } },
  { label: "5호 조특법 감면 자동 판정(§99의4)", ho: "§167의3①5호", type: "tax_special_exemption", over: { isTaxSpecialExemption: true, taxSpecialExemptionAutoId: "new_99_4_para5" } },
  { label: "3호 조특법 감면 자동 판정(§98 미분양)", ho: "§167의3①3호", type: "tax_special_exemption", over: { isTaxSpecialExemption: true, taxSpecialExemptionAutoId: "unsold_98" } },
  { label: "6호 국가유산", ho: "§167의3①6호", type: "cultural_heritage", over: { isCulturalHeritage: true } },
  {
    label: "3호 감면대상장기임대", ho: "§167의3①3호", type: "tax_incentive_rental",
    over: { isTaxIncentiveRental: true, rentalStartDate: new Date("2015-01-01"), rentalEndDate: new Date("2021-01-01"), isNationalSizeHousing: true },
  },
] as const;

function run(sellingOver: Partial<HouseInfo>, houses: number, rights: number) {
  const list = [
    makeHouse("sell", { regionCode: "11680", acquisitionDate: new Date("2015-01-01"), officialPrice: 400_000_000, ...sellingOver }),
    ...Array.from({ length: houses }, (_, i) => other(i)),
  ];
  return determineMultiHouseSurcharge(
    makeInput(list, { sellingHouseId: "sell", transferDate: new Date("2026-08-01"), presaleRights: Array.from({ length: rights }, (_, i) => presale(`p${i}`)) }),
    defaultRules,
    mockRegulatedHistory,
    suspensionNone,
    true,
  );
}

describe("SR1225-100 양도 주택 자체 배제 사유 × 세대 구성 — 근거 조문", () => {
  for (const r of REASONS) {
    it.each(HH)(`${r.label} · $name`, (hh) => {
      const out = run(r.over as Partial<HouseInfo>, hh.houses, hh.rights);
      expect(out.effectiveHouseCount).toBe(hh.n);
      expect(out.exclusionReasons.map((e) => e.type)).toEqual([r.type]);
      expect(out.surchargeApplicable).toBe(false);
      // 조특법 감면주택(5호 · 자동 판정 3호)은 감면 판정과 같은 leaf(`surchargeExclusionBasis`)라 2주택 · 1+1도 「N호·준용 조문」으로 적는다
      const basis = r.type === "tax_special_exemption" && hh.n === 2 ? `${D}${r.ho}·${hh.regime(r.ho).replace(D, "")}` : hh.regime(r.ho);
      expect(out.exclusionReasons[0].detail.endsWith(`(${basis})`), out.exclusionReasons[0].detail).toBe(true);
    });
  }

  it.each(HH)("12호 가목 소형 신축 · $name — 다·라목과 같은 네 갈래", (hh) => {
    const smallNew = { acquisitionDate: new Date("2024-03-01"), completionDate: new Date("2024-03-01"), isApartment: false, exclusiveArea: 59, acquisitionPrice: 500_000_000 };
    // 양도 주택이 12호라 주택 수에서 빠진다 — 다른 일반주택 하나를 더 둬서 같은 세대 구성을 만든다
    const out = run(smallNew, hh.houses + 1, hh.rights);
    expect(out.effectiveHouseCount).toBe(hh.n);
    expect(out.exclusionReasons.map((e) => e.type)).toEqual(["small_new_house"]);
    expect(out.exclusionReasons[0].detail).toBe(`소형 신축/미분양 특례 (전용 59㎡, 취득가 500,000,000, 준공일 2024-03-01) — 중과 배제 (${hh.twelve})`);
  });
});

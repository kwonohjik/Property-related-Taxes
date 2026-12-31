/**
 * SR1225-101 — 가액기준 주택의 양도 당시 기준시가 0원은 10호(「소득세법 시행령」 §167의10①10호 · §167의3①10호
 * 「제1호부터 … 해당하는 주택을 제외하고 1개의 주택만을 소유」)의 그룹 배제에서도 「3억 이하」가 아니라 미입력이다.
 * 1호 주택 수 판정(`isLowPriceLocalHouseUndecidable` — 0 = 판정 불가 + 확인 필요)과 같은 규칙이다.
 *
 * 종전 `isGroupExcludable` · `getGroupExcludeReason`은 `price <= 3억`이라 0원 행을 1호로 보고 10호를 세웠다.
 */
import { describe, it, expect } from "vitest";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { isGroupExcludable, getGroupExcludeReason } from "@/lib/tax-engine/multi-house-surcharge-group-exclusion";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { HouseInfo } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const TD = new Date("2021-06-01"); // 전주 완산구 조정대상지역(2020-12-18~2022-09-26) · 한시 유예 전
const GANGNAM = "1168010100";
const JEONJU = "4511110100"; // 가액기준
const rates = parseRatesFromMap(loadFallbackTransferRates(TD));
const house = (id: string, regionCode: string, officialPrice: number, over: object = {}) => ({
  id, acquisitionDate: new Date("2010-01-01"), officialPrice, region: "capital", regionCode,
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, ...over,
});
function judge(houses: object[]) {
  const i = baseTransferInput({
    transferDate: TD, acquisitionDate: new Date("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: houses.length, residencePeriodMonths: 0,
    houses: houses as TransferTaxInput["houses"], sellingHouseId: "selling",
  } as Partial<TransferTaxInput>);
  return runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
}
const ROW_WARNING = /다른 보유 주택 1채의 양도 당시 기준시가가 입력되지 않아/;
const reasons = (h: ReturnType<typeof judge>) => h.exclusionReasons.map((e) => e.type);
/**
 * 그룹 배제는 `regionCriteria`를 실은 행에서만 1호를 본다 — §155⑳ 카드 임대 호(`rentalUnitLowPriceFacts`)와 직접 API 호출이 싣는다.
 */
const VALUE = { regionCriteria: "VALUE" };
/** 저당권 실행으로 2020-01-01 취득 — 양도일(2021-06-01) 현재 3년 안(§167의3①8호) */
const MORTGAGE = { isMortgageExecution: true, acquisitionDate: new Date("2020-01-01") };

describe("SR1225-101 10호 그룹 배제 — 기준시가 0원은 미입력", () => {
  it("2주택 — 가액기준 다른 주택 0원: 10호가 서지 않고 판정 불가 확인 필요", () => {
    const h = judge([house("selling", GANGNAM, 900_000_000), house("h1", JEONJU, 0, VALUE)]);
    expect([h.effectiveHouseCount, h.surchargeType]).toEqual([2, "multi_house_2"]);
    expect(reasons(h)).not.toContain("only_general_two_house");
    expect(h.warnings.join("\n")).toMatch(ROW_WARNING);
  });

  it("2주택 (대조) — 가액기준 다른 주택 2억은 1호로 주택 수에서 빠진다", () => {
    const h = judge([house("selling", GANGNAM, 900_000_000), house("h1", JEONJU, 200_000_000, VALUE)]);
    expect(h.surchargeType).toBe("none");
  });

  it("3주택 — 가액기준 0원 + 저당권 3년 이내: 10호(유일한 1주택)가 서지 않는다", () => {
    const h = judge([house("selling", GANGNAM, 900_000_000), house("h1", JEONJU, 0, VALUE), house("h2", GANGNAM, 500_000_000, MORTGAGE)]);
    expect([h.effectiveHouseCount, h.surchargeType]).toEqual([3, "multi_house_3plus"]);
    expect(reasons(h)).not.toContain("only_one_remaining");
    expect(h.warnings.join("\n")).toMatch(ROW_WARNING);
  });

  it("술어 — 0원 · 미입력 행은 그룹 배제가 아니고 사유도 「일반주택」", () => {
    const zero = { ...house("h1", JEONJU, 0), regionCriteria: "VALUE" } as unknown as HouseInfo;
    expect(isGroupExcludable(zero, TD)).toBe(false);
    expect(getGroupExcludeReason(zero, TD)).toBe("일반주택 (배제 불가)");
    const low = { ...house("h1", JEONJU, 200_000_000), regionCriteria: "VALUE" } as unknown as HouseInfo;
    expect(isGroupExcludable(low, TD)).toBe(true);
    expect(getGroupExcludeReason(low, TD)).toBe("① 가액기준 지역 · 양도 당시 기준시가 3억원 이하" /* SR1225-133 */);
  });
});

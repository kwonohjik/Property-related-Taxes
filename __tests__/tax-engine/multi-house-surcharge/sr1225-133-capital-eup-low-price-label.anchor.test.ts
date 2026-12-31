/**
 * SR1225-133 — 양도 주택 자신의 3억원 이하 배제(영 §167의3①1호 · §167의10①1호)는 수도권 읍·면 주택에도 붙는다.
 * 1호의 지역 요건은 「수도권 및 광역시ㆍ특별자치시(… 읍ㆍ면 … 제외) 외의 지역」이라 「지방」이라고 적지 않는다.
 * 라벨·엔진 detail·미입력 경고·10호 그룹 배제 사유를 「가액기준 지역 · 양도 당시 기준시가 3억원 이하」로 맞춘다.
 * 조문 번호는 바꾸지 않는다(보충 X2S3-06 — 산정 주택 수로 고른다, MS-38).
 *
 * - SR133-1 화성시 봉담읍(수도권 읍) 2.5억 · 다른 강남 2채 · 2021-06-01 → 배제(판정 그대로) · detail에 「지방」 없음
 * - SR133-2 같은 세대, 양도 주택 기준시가 미입력 → 경고에 「지방」 없음
 * - SR133-3 다른 행 미입력 경고 · 10호 그룹 배제 사유
 */
import { describe, it, expect } from "vitest";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { getGroupExcludeReason } from "@/lib/tax-engine/multi-house-surcharge-group-exclusion";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";
import { EXCLUSION_REASON_LABEL } from "@/components/calc/MultiHouseSurchargeDetailCard";

const TD = new Date("2021-06-01");
const GANGNAM = "1168010100";
const BONGDAM = "4159025321"; // 경기도 화성시 봉담읍 상리(2021년 당시 코드) — 수도권 읍
const rates = parseRatesFromMap(loadFallbackTransferRates(TD));
const house = (id: string, regionCode: string, officialPrice: number) => ({
  id, acquisitionDate: new Date("2010-01-01"), officialPrice, region: "capital", regionCode,
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false,
});
function judge(houses: object[]) {
  const i = baseTransferInput({
    transferDate: TD, acquisitionDate: new Date("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: houses.length, residencePeriodMonths: 0,
    houses: houses as TransferTaxInput["houses"], sellingHouseId: "selling",
  } as Partial<TransferTaxInput>);
  return runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
}

describe("SR1225-133 수도권 읍 3억원 이하 주택 — 「지방」이라고 적지 않는다", () => {
  it("SR133-1 봉담읍 2.5억 자기 배제 — 판정 그대로 · 라벨·detail에 「가액기준 지역」", () => {
    const h = judge([house("selling", BONGDAM, 250_000_000), house("h1", GANGNAM, 500_000_000), house("h2", GANGNAM, 500_000_000)]);
    expect([h.surchargeType, h.exclusionReasons.map((r) => r.type)]).toEqual(["none", ["low_price_local_house"]]);
    const detail = h.exclusionReasons[0].detail;
    expect(detail).toContain("가액기준 지역 · 양도 당시 기준시가 3억원 이하");
    expect(detail).not.toContain("지방");
    expect(EXCLUSION_REASON_LABEL.low_price_local_house).toContain("가액기준 지역 · 양도 당시 기준시가 3억원 이하");
    expect(EXCLUSION_REASON_LABEL.low_price_local_house).not.toContain("지방");
  });
  it("SR133-2 양도 주택 기준시가 미입력 경고", () => {
    const h = judge([house("selling", BONGDAM, 0), house("h1", GANGNAM, 500_000_000), house("h2", GANGNAM, 500_000_000)]);
    const w = h.warnings.join("\n");
    expect(w).toMatch(/양도 주택의 양도 당시 기준시가가 입력되지 않아 가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택/);
    expect(w).not.toContain("지방");
  });
  it("SR133-3 다른 행 미입력 경고 · 10호 그룹 배제 사유", () => {
    const h = judge([house("selling", GANGNAM, 500_000_000), house("h1", BONGDAM, 0), house("h2", GANGNAM, 500_000_000)]);
    const w = h.warnings.join("\n");
    expect(w).toMatch(/다른 보유 주택 1채의 양도 당시 기준시가가 입력되지 않아 가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택/);
    expect(w).not.toContain("지방");
    const low = { ...house("h3", BONGDAM, 200_000_000), regionCriteria: "VALUE" } as never;
    expect(getGroupExcludeReason(low, TD)).toBe("① 가액기준 지역 · 양도 당시 기준시가 3억원 이하");
  });
});

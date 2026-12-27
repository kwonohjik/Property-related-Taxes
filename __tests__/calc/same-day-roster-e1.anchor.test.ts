/**
 * anchor: 연간 합산 명부 대조 (계획서 E §2.2 — PR E1).
 *
 * SR1225-31 — 이월과세 건은 화면에 취득일 칸이 없어(증여 등기접수일만 받는다) 명부 대조(`multi-roster-parity`)와 완성도가 빈
 *   `acquisitionDate`를 읽고 그 건을 통째로 뺐다. ④와 같은 `primaryAcquisitionDateOf`(이월과세 = 증여 등기접수일)로 읽는다.
 */
import { describe, expect, it } from "vitest";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { MultiTransferFormData, PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { calcPropertyCompletion, validateMultiSettings } from "@/lib/calc/multi-transfer-tax-validate";
import { collectMultiRosterIssues } from "@/lib/calc/multi-roster-parity";

const GANGNAM = "1168010100";
const row = (id: string, acq: string, over: Partial<HouseEntry> = {}): HouseEntry =>
  ({
    id, region: "capital", regionCode: GANGNAM, acquisitionDate: acq, officialPrice: "900000000", isInherited: false, isLongTermRental: false,
    isApartment: true, isOfficetel: false, isUnsoldHousing: false, addressJibun: `주소 ${id}`, ...over,
  }) as HouseEntry;
function mk(id: string, acq: string, td: string, houses: HouseEntry[], over: Partial<TransferFormData> = {}, asset: Record<string, unknown> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: td, isOneHousehold: true, contractTotalPrice: "1000000000", householdNoPresaleRightsConfirmed: true,
    householdNoOtherHousesConfirmed: houses.length === 0, residencePeriodMonths: "60", houses, householdHousingCount: String(houses.length + 1),
    isRegulatedArea: true, wasRegulatedAtAcquisition: false, ...over,
  });
  Object.assign(f.assets[0], {
    assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: acq, actualSalePrice: "1000000000", fixedAcquisitionPrice: "500000000",
    addressJibun: `주소 ${id}`, regionCode: GANGNAM, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "60", surchargeReliefHouse: "no", ...asset,
  });
  return f;
}
const props = (forms: TransferFormData[]): PropertyItem[] =>
  forms.map((form, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `자산${i + 1}`, form, completionPercent: 100 }));
const settings = (forms: TransferFormData[]) =>
  ({ taxYear: 2026, properties: props(forms), annualBasicDeductionUsed: "0", basicDeductionAllocation: "EARLIEST_TRANSFER" }) as unknown as MultiTransferFormData;
const kinds = (forms: TransferFormData[]) => collectMultiRosterIssues(props(forms)).map((i) => [i.kind, i.propertyId, i.blocking]);

const CO = {
  ...CARRYOVER_DEFAULTS, giftRegistryDate: "2020-06-01", donorAcquisitionDate: "2005-01-01", donorAcquisitionPrice: "300000000", useEstimatedAcquisition: false,
  giftTaxAmount: "60000000", giftDateValuation: "600000000", donorRelation: "spouse", donorSameHousehold: "no",
};
/** 이월과세 A — 2020-06-01 증여 등기, 2026-06-10 양도. 화면에 취득일 칸이 없다(acquisitionDate 빈 값). */
const coA = (houses: HouseEntry[], asset: Record<string, unknown> = {}) =>
  mk("A", "", "2026-06-10", houses, {}, { acquisitionCause: "carryover_gift", carryover: CO, ...asset });
/** 매매 B — 2015-01-01 취득, 2026-09-10 양도(A 양도일에 아직 보유 중). */
const B = (houses: HouseEntry[]) => mk("B", "2015-01-01", "2026-09-10", houses);

describe("SR1225-31 이월과세 건의 명부 대조", () => {
  it("E1-31a 대조 — 매매 A의 명부를 비우면 차단(그날 보유 중인 B가 없다)", () => {
    expect(kinds([mk("A", "2020-06-01", "2026-06-10", []), B([])])).toEqual([["missing_house_empty_roster", "p1", true]]);
  });
  it("E1-31b 이월과세 A의 명부를 비워도 같은 차단 — 지금은 이월과세 건이 대조에서 빠져 차단이 없다", () => {
    const forms = [coA([]), B([])];
    expect(kinds(forms)).toEqual([["missing_house_empty_roster", "p1", true]]);
    expect(validateMultiSettings(settings(forms))).toContain("「다른 보유 주택 목록」에 없습니다");
  });
  it("E1-31c 이미 판 이월과세 A(등기접수일 2020-06-01)가 B 명부에 남으면 잔존 고지", () => {
    expect(kinds([coA([row("B", "2015-01-01")]), B([row("A", "2020-06-01")])])).toEqual([["lingering_house", "p2", false]]);
  });
  it("E1-31d 매매에서 이월과세로 바꾼 뒤 남은 옛 취득일(2019-01-01)은 읽지 않는다 — 등기접수일로 대조", () => {
    expect(kinds([coA([row("B", "2015-01-01")], { acquisitionDate: "2019-01-01" }), B([row("A", "2020-06-01")])])).toEqual([["lingering_house", "p2", false]]);
  });
  it("E1-31f 남는 한계(실측) — 목록에 증여자의 취득일(2005-01-01)로 적으면 맞지 않아 비차단 고지가 나고, 문구가 대조 기준을 밝힌다", () => {
    const sameHh = { ...CO, donorSameHousehold: "yes" };
    const earlierB = mk("B", "2015-01-01", "2026-03-01", [row("A", "2005-01-01")]);
    const issues = collectMultiRosterIssues(props([earlierB, coA([], { carryover: sameHh })]));
    expect(issues.map((i) => [i.kind, i.propertyId, i.blocking])).toEqual([["missing_house", "p1", false]]);
    expect(issues[0].message).toContain("이월과세 주택은 증여 등기접수일로 대조합니다.");
    // 증여 등기접수일로 적으면 고지가 없다.
    expect(kinds([mk("B", "2015-01-01", "2026-03-01", [row("A", "2020-06-01")]), coA([], { carryover: sameHh })])).toEqual([]);
  });
  it("E1-31g 남는 한계(실측) — 같은 세대 배우자 증여라도 증여일 전에 판 다른 건의 양도일에는 「보유 중」으로 보지 않는다(고치기 전에도 고지 없음)", () => {
    const sameHh = { ...CO, donorSameHousehold: "yes" };
    expect(kinds([mk("X", "2010-01-01", "2020-03-01", []), coA([], { carryover: sameHh })])).toEqual([]);
  });
  it("E1-31e 완성도 — 이월과세 건이 83%에서 멈추지 않는다", () => {
    expect(calcPropertyCompletion(coA([]))).toBe(100);
  });
});

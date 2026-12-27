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
import { multiRosterNotices } from "@/lib/calc/multi-roster-parity";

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

/**
 * SR1225-80 — 같은 날 양도 순서는 하나다(소득세법 시행령 §154⑨ — 거주자가 선택하는 순서). 바른 순서에서는 두 주택 중 정확히 한쪽만 상대를 보유 주택으로 센다.
 * 서로 「나중」([3,3,1] · [3,3,2]) · 서로 「먼저」([2,2,1])는 어떤 순서로도 나오지 않는데 고지가 없었다. 전 건 주택 수가 같을 때만 알렸다.
 */
describe("SR1225-80 같은 날 양도 순서의 부분 모순", () => {
  const D = "2026-06-10";
  const Fi = { soldSameDay: true, sameDayTransferOrder: "first" } as const;
  const La = { soldSameDay: true, sameDayTransferOrder: "later" } as const;
  const rA = (o: Partial<HouseEntry>) => row("A", "2014-01-01", o), rB = (o: Partial<HouseEntry>) => row("B", "2015-01-01", o), rC = (o: Partial<HouseEntry>) => row("C", "2016-01-01", o);
  const A = (h: HouseEntry[]) => mk("A", "2014-01-01", D, h), B3 = (h: HouseEntry[]) => mk("B", "2015-01-01", D, h), C = (h: HouseEntry[]) => mk("C", "2016-01-01", D, h);
  const pairNotices = (forms: TransferFormData[]) =>
    collectMultiRosterIssues(props(forms)).filter((i) => i.kind === "same_day_order_mismatch").map((i) => [i.propertyId, i.blocking]);

  it("E1-80a 바른 순서 [3,2,1] — 고지 없음", () => {
    expect(kinds([A([rB(La), rC(La)]), B3([rA(Fi), rC(La)]), C([rA(Fi), rB(Fi)])])).toEqual([]);
  });
  it("E1-80b [3,3,1] A·B 서로 「나중」 — A·B에 비차단 고지, 「두 건의 답이 서로 맞지 않습니다」", () => {
    const forms = [A([rB(La), rC(La)]), B3([rA(La), rC(La)]), C([rA(Fi), rB(Fi)])];
    expect(pairNotices(forms)).toEqual([["p1", false], ["p2", false]]);
    const msg = collectMultiRosterIssues(props(forms)).find((i) => i.kind === "same_day_order_mismatch")!.message;
    expect(msg).toContain("두 건의 답이 서로 맞지 않습니다");
    expect(msg).not.toContain("고르면 판정이 달라질 수 있습니다");
    expect(validateMultiSettings(settings(forms))).toBeNull();
  });
  it("E1-80c [3,3,2] — A·B, B·C 두 짝(B는 짝마다 한 번)", () => {
    expect(pairNotices([A([rB(La), rC(La)]), B3([rA(La), rC(La)]), C([rA(Fi), rB(La)])])).toEqual([["p1", false], ["p2", false], ["p2", false], ["p3", false]]);
  });
  it("E1-80d [2,2,1] A·B 서로 「먼저」 — 막지 않고 고지", () => {
    const forms = [A([rB(Fi), rC(La)]), B3([rA(Fi), rC(La)]), C([rA(Fi), rB(Fi)])];
    expect(pairNotices(forms)).toEqual([["p1", false], ["p2", false]]);
    expect(validateMultiSettings(settings(forms))).toBeNull();
  });
  it("E1-80h 화면 고지(브라우저 확인) — 짝 고지는 두 건에 같은 문구라 화면 목록에는 짝마다 한 줄만 낸다([3,3,1] 1줄 · [3,3,2] 2줄)", () => {
    const lines = (forms: TransferFormData[]) => multiRosterNotices(props(forms)).filter((i) => i.kind === "same_day_order_mismatch").map((i) => i.message);
    const one = lines([A([rB(La), rC(La)]), B3([rA(La), rC(La)]), C([rA(Fi), rB(Fi)])]);
    expect(one).toHaveLength(1);
    expect(one[0]).toContain("\"자산1\"·\"자산2\"");
    const two = lines([A([rB(La), rC(La)]), B3([rA(La), rC(La)]), C([rA(Fi), rB(La)])]);
    expect(two).toHaveLength(2);
    expect(new Set(two).size).toBe(2);
  });
  it("E1-80e 2채 + 계속 보유 D, 서로 「먼저」[2,2] — 종전 고지(먼저 양도를 고르세요) 대신 답이 맞지 않는다고 적는다", () => {
    const rD = row("D", "2010-01-01");
    const forms = [A([rB(Fi), rD]), B3([rA(Fi), rD])];
    const issues = collectMultiRosterIssues(props(forms));
    expect(issues.map((i) => [i.kind, i.propertyId, i.blocking])).toEqual([["same_day_order_mismatch", "p1", false], ["same_day_order_mismatch", "p2", false]]);
    expect(issues[0].message).toContain("두 건의 답이 서로 맞지 않습니다");
  });
  it("E1-80f 순서가 결론에 닿지 않는 세대(1세대 아님 · 비조정 포항) — 두 채를 서로 비워도 고지 없음(② 차단과 같은 범위)", () => {
    const POHANG = "4711010100";
    const off = { isOneHousehold: false, isRegulatedArea: false };
    const P = (id: string, acq: string, h: HouseEntry[] = [], o: Partial<TransferFormData> = off) => mk(id, acq, D, h, o, { regionCode: POHANG });
    expect(kinds([P("A", "2014-01-01"), P("B", "2015-01-01")])).toEqual([]);
    // 계속 보유 D + 서로 「먼저」[2,2]도 같다.
    const rD = row("D", "2010-01-01");
    expect(kinds([P("A", "2014-01-01", [rB(Fi), rD]), P("B", "2015-01-01", [rA(Fi), rD])])).toEqual([]);
    // 짝 — 한 건이라도 1세대면 고지한다.
    const oneHh = { isOneHousehold: true, isRegulatedArea: false };
    expect(pairNotices([P("A", "2014-01-01", [rB(Fi), rD]), P("B", "2015-01-01", [rA(Fi), rD], oneHh)])).toEqual([["p1", false], ["p2", false]]);
  });
  it("E1-80g 레거시 선언 주택 수(명부 없음, 바른 순서의 수 3·2) — 명부 행으로 순서를 읽을 수 없으므로 고지 없음", () => {
    const legacy = (n: string) => ({ legacyHouseCountPrecedence: true, householdHousingCount: n, householdNoOtherHousesConfirmed: false });
    expect(kinds([mk("A", "2014-01-01", D, [], legacy("3")), mk("B", "2015-01-01", D, [], legacy("2"))])).toEqual([]);
  });
  it("막는 조건은 그대로 — 전 건 1채(서로 비움)는 종전 차단만, 순서를 안 고른 서로 등재는 종전 고지만", () => {
    expect(kinds([A([]), B3([])]).map((k) => k[0])).toEqual(["same_day_all_single", "same_day_all_single"]);
    expect(kinds([A([rB({})]), B3([rA({})])]).map((k) => k[0])).toEqual(["same_day_symmetric", "same_day_symmetric"]);
  });
});

/**
 * SR1225-82 — 이미 판 분양권 건(같은 신고)이 뒤 주택 건의 「분양권·입주권」 목록에 남아도 고지가 없었다(주택 행의 `lingering_house`에 해당하는 분기가 없다).
 * 행은 취득일로만 맞추므로 「취득일이 같은 분양권」이라고 적는다. 빠진 분양권 고지에는 다주택 중과의 주택 수도 적는다.
 */
describe("SR1225-82 이미 판 분양권이 목록에 남음", () => {
  const presale = (td: string) => mk("R", "2021-03-01", td, [], {}, { assetKind: "presale_right" });
  const rightRow = (acq: string) => ({ id: "r1", type: "presale_right" as const, acquisitionDate: acq, region: "capital" as const, regionCriteria: "REGION" as const });
  const houseWithRights = (rights: ReturnType<typeof rightRow>[]) =>
    mk("A", "2015-01-01", "2026-06-10", [], { presaleRights: rights, householdNoPresaleRightsConfirmed: rights.length === 0 } as Partial<TransferFormData>);

  it("E1-82a 분양권 건(2026-03-01 양도)이 뒤 주택 건(2026-06-10)의 목록에 남으면 비차단 고지 — 취득일·양도일을 함께 보인다", () => {
    const issues = collectMultiRosterIssues(props([presale("2026-03-01"), houseWithRights([rightRow("2021-03-01")])]));
    expect(issues.map((i) => [i.kind, i.propertyId, i.blocking])).toEqual([["lingering_presale", "p2", false]]);
    expect(issues[0].message).toContain("취득일이 같은 분양권");
    expect(issues[0].message).toContain("취득일 2021-03-01, 양도일 2026-03-01");
  });
  it("긍정 짝 — 목록에서 뺐거나 분양권을 뒤에 팔았으면 잔존 고지 없음", () => {
    expect(kinds([presale("2026-03-01"), houseWithRights([])])).toEqual([]);
    expect(kinds([presale("2026-09-01"), houseWithRights([rightRow("2021-03-01")])])).toEqual([]);
  });
  it("E1-82b 빠진 분양권 고지 — §89②를 남기고 다주택 중과의 주택 수도 적는다", () => {
    const [i] = collectMultiRosterIssues(props([presale("2026-09-01"), houseWithRights([])]));
    expect(i.kind).toBe("missing_presale");
    expect(i.message).toContain("§89②");
    expect(i.message).toContain("소득세법 §104 ⑦2호·4호의 주택 수");
  });
});

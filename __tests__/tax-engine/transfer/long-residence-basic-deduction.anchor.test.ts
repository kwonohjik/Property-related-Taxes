/**
 * anchor: 장기거주 1세대1주택 기본공제 2,500만원 — 「소득세법」 §103① 단서 · ④(2027.1.1. 이후 양도, PR-6 · 계획서 B-1~B-11. 겸용 B-10과 전송 경로는 `long-residence-basic-deduction.wiring.anchor.test.tsx`)
 *
 * 기대값은 계획서 §4.1의 손계산이다(정부예시 740만원 · 3,900만원). 초과분 2,250만원은 그 주택의 소득에서만 뺀다.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { longResidenceExcess } from "@/lib/tax-engine/long-residence-basic-deduction";
import { nonHousingIncomeOf } from "@/lib/tax-engine/transfer-tax-split-part-seeds";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import { resolveSplitAwareTax } from "@/lib/tax-engine/transfer-tax-split-rate";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();
const OK = { relatedBuyer: "no", nonResident: "no" } as const;
/** 20억/10억 · 보유 12년 · 거주 10년 — 과세양도차익 4억, 표2 80% → 양도소득금액 8천만 */
const house = (o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferDate: D("2027-06-01"), acquisitionDate: D("2015-01-01"), transferPrice: 2_000_000_000, acquisitionPrice: 1_000_000_000,
    householdHousingCount: 1, isOneHousehold: true, residencePeriodMonths: 120, longResidenceFacts: OK, ...o,
  });
const run = (o: Partial<TransferTaxInput> = {}) => calculateTransferTax(house(o), rates);
const text = (r: { lawChangeNotices?: { id: string; text: string }[] }, id: string) => r.lawChangeNotices?.find((n) => n.id === id)?.text;

describe("단건", () => {
  it.each([
    ["B-1", {}, 25_000_000, 7_440_000],
    ["B-2", { transferPrice: 3_000_000_000, acquisitionPrice: 1_500_000_000 }, 25_000_000, 38_960_000],
    ["B-3 2026-12-31", { transferDate: D("2026-12-31") }, 2_500_000, 12_840_000],
    ["B-4 30억", { transferPrice: 3_000_000_000 }, 25_000_000, 61_760_000],
    ["B-5 거주 119개월", { residencePeriodMonths: 119 }, 2_500_000, 17_285_000],
  ] as const)("%s", (_n, o, deduction, tax) => {
    const r = run(o as Partial<TransferTaxInput>);
    expect([r.basicDeduction, r.calculatedTax]).toEqual([deduction, tax]);
  });
  it("B-4 30억 + 1원 — 종전 250만원", () => {
    const r = run({ transferPrice: 3_000_000_001 });
    expect(r.basicDeduction).toBe(2_500_000);
    expect(r.longResidenceDeduction).toBeUndefined();
  });
  it("B-1 총 납부세액 8,184,000 · 일반분과 초과분을 나눠 싣는다 · 적용 고지", () => {
    const r = run();
    expect(r.totalTax).toBe(8_184_000);
    expect(r.longResidenceDeduction).toEqual({ applied: true, reasons: [], amount: 22_500_000 });
    expect(text(r, "basic_deduction_applied")).toContain("22,500,000원");
    expect(r.steps.find((s) => s.label === "기본공제")!.formula).toContain("장기거주주택 22,500,000");
  });
  it.each([
    ["특수관계인", { longResidenceFacts: { ...OK, relatedBuyer: "yes" } }, "related_buyer"],
    ["특수관계 모름", { longResidenceFacts: { nonResident: "no" } }, "related_buyer_unknown"],
    ["비거주자", { longResidenceFacts: { ...OK, nonResident: "yes" } }, "non_resident"],
    ["거주자 여부 모름", { longResidenceFacts: { relatedBuyer: "no" } }, "non_resident_unknown"],
    ["타인 공유", { ownershipRatio: 0.5, transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, totalPropertyTransferPrice: 2_000_000_000, longResidenceFacts: { ...OK, coOwnerSpouse: "no" } }, "co_owner"],
    ["공유자 모름", { ownershipRatio: 0.5, transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, totalPropertyTransferPrice: 2_000_000_000 }, "co_owner_unknown"],
  ] as const)("B-9 %s — 250만원 + 사유 고지", (_n, o, reason) => {
    const r = run(o as Partial<TransferTaxInput>);
    expect(r.basicDeduction).toBe(2_500_000);
    expect(r.longResidenceDeduction).toEqual({ applied: false, reasons: [reason] });
    expect(text(r, "basic_deduction")).toContain("연 250만원으로 계산했습니다");
  });
  it("배우자와 공동소유면 지분으로 나누지 않는다 — 소득 4천만 − 2,500만 → 990,000", () => {
    const r = run({ ownershipRatio: 0.5, transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, totalPropertyTransferPrice: 2_000_000_000, longResidenceFacts: { ...OK, coOwnerSpouse: "yes" } });
    expect([r.basicDeduction, r.calculatedTax]).toEqual([25_000_000, 990_000]);
  });
  it("B-11 부부 1/2씩 · 전체 40억 — 전체 가액이 30억을 넘어 250만원 + 고지", () => {
    const r = run({ ownershipRatio: 0.5, transferPrice: 2_000_000_000, acquisitionPrice: 1_000_000_000, totalPropertyTransferPrice: 4_000_000_000, longResidenceFacts: { ...OK, coOwnerSpouse: "yes" } });
    expect(r.calculatedTax).toBe(32_685_000);
    expect(r.longResidenceDeduction?.reasons).toEqual(["whole_price"]);
  });
  it("1주택으로 보는 일시적 2주택은 250만원 + 고지", () => {
    const r = run({ householdHousingCount: 2, temporaryTwoHouse: { previousAcquisitionDate: D("2015-01-01"), newAcquisitionDate: D("2026-01-01") } });
    expect(r.isPartialExempt).toBe(true);
    expect(r.basicDeduction).toBe(2_500_000);
    expect(r.longResidenceDeduction?.reasons).toEqual(["deemed_one_house"]);
  });
  it("장기임대주택 보유 거주주택 특례(§155⑳)로 1주택이 된 결과도 250만원 + 고지", () => {
    const rentalUnit = {
      businessRegistrationDate: D("2015-06-01"), rentalRegistrationDate: D("2015-06-01"), rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false,
      region: "non-metro", isExcluded918Rule: false, standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false, rentalMonths: 144, rentalAutoTermination: false, requirementsConfirmed: true,
    };
    const r = run({ rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [rentalUnit] } as never });
    expect(r.rentalHousingExceptionDetail?.applied).toBe(true);
    expect([r.basicDeduction, r.longResidenceDeduction]).toEqual([2_500_000, { applied: false, reasons: ["deemed_one_house"] }]);
  });
  it("소득금액 차감형 감면(§99의3) — 차감 뒤 소득에서 빼고, 감면 전 세액(농특세)은 감면 전 소득으로 다시 구한다", () => {
    const o = {
      acquisitionDate: D("2002-09-01"), acquisitionPrice: 400_000_000,
      reductions: [{
        type: "new_99_3", contractDate993: D("2002-05-01"), standardPriceAtAcquisition993: 100_000_000, standardPriceAt5Years: 380_000_000, standardPriceAtTransfer993: 400_000_000,
        exclusiveAreaSqm993: 84, region993: "outside_speculation", acquisitionType993: "from_builder", firstContract993: "yes", isResident993: true, isHousingConstructionBusiness993: false,
      }],
    } as unknown as Partial<TransferTaxInput>;
    // 소득 16억 × 8/20 × 20% = 128,000,000, 차감 × 280/300 = 119,466,666 → 남은 8,533,334가 모두 공제된다(일반분 250만 + 초과분 6,033,334)
    const r = run(o);
    expect([r.longResidenceDeduction?.amount, r.taxBase, r.calculatedTax]).toEqual([6_033_334, 0, 0]);
    // 감면 전 과세표준 103,000,000 × 35% − 15,440,000 = 20,610,000 → 농특세 20%
    expect(r.ruralSurtax).toBe(4_122_000);
    const a = calculateTransferTaxAggregate({ taxYear: 2027, properties: [{ ...house(o), propertyId: "p", propertyLabel: "p" } as unknown as TransferTaxItemInput], annualBasicDeductionUsed: 0 }, rates);
    expect([a.calculatedTax, a.ruralSurtax]).toEqual([0, 4_122_000]);
  });
  it("기사용액 — 250만원까지는 일반분, 넘는 금액은 초과분이다", () => {
    expect([run({ annualBasicDeductionUsed: 2_500_000 }).basicDeduction, run({ annualBasicDeductionUsed: 2_500_000 }).calculatedTax]).toEqual([22_500_000, 8_040_000]);
    expect(run({ annualBasicDeductionUsed: 10_000_000 }).basicDeduction).toBe(15_000_000);
    expect(run({ annualBasicDeductionUsed: 25_000_000 }).basicDeduction).toBe(0);
  });
  it("소득이 공제보다 작으면 소득까지만, 미등기 · 전액 비과세는 없다", () => {
    const small = run({ acquisitionPrice: 1_900_000_000 });
    expect([small.basicDeduction, small.taxBase]).toEqual([8_000_000, 0]);
    expect(run({ isUnregistered: true }).basicDeduction).toBe(0);
    expect(run({ transferPrice: 1_200_000_000 }).longResidenceDeduction).toBeUndefined();
  });
  it("전부 감면대상이면 감면액은 산출세액 × 감면율을 넘지 않는다 — 7,440,000 × 15%", () => {
    const r = run({
      reductions: [{ type: "public_expropriation", cashCompensation: 2_000_000_000, bondCompensation: 0, businessApprovalDate: D("2025-01-01") }] as never,
    });
    expect(r.calculatedTax).toBe(7_440_000);
    expect(r.reductionAmount).toBe(1_116_000);
  });
});

it("재개발 · 재건축으로 완공된 주택도 주택 전체 소득에서 뺀다", () => {
  const apt = (facts: object | undefined) => run({
    propertyType: "redevelopment_apt", transferPrice: 2_500_000_000, transferDate: D("2027-06-01"), acquisitionDate: D("2002-04-09"), acquisitionPrice: 100_000_000,
    residencePeriodMonths: 200, longResidenceFacts: facts as never,
    redevelopment: { subject: "apt", approvalLawBasis: "urban_renovation_art_74", approvalDate: D("2018-10-23"), rightsValue: 1_300_000_000, settlementDirection: "pay", settlementAmount: 600_000_000, preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "housing", exemptionEligibleAtApproval: true } as never,
  });
  const [on, off] = [apt(OK), apt(undefined)];
  expect(off.basicDeduction).toBe(2_500_000);
  expect([on.basicDeduction, off.taxBase - on.taxBase]).toEqual([25_000_000, 22_500_000]);
  expect(on.longResidenceDeduction?.applied).toBe(true);
});

describe("다건", () => {
  const item = (id: string, i: TransferTaxInput) => ({ ...i, propertyId: id, propertyLabel: id }) as unknown as TransferTaxItemInput;
  const land = (date: string, income: number) =>
    baseTransferInput({
      propertyType: "land", transferDate: D(date), acquisitionDate: D("2025-01-15"), transferPrice: income + 100_000_000, acquisitionPrice: 100_000_000,
      householdHousingCount: 0, isOneHousehold: false, residencePeriodMonths: 0,
    });
  const agg = (items: TransferTaxItemInput[], used = 0) => calculateTransferTaxAggregate({ taxYear: 2027, properties: items, annualBasicDeductionUsed: used }, rates);
  const alloc = (r: ReturnType<typeof agg>) => r.properties.map((p) => p.allocatedBasicDeduction);
  const h = (income: number, date = "2027-06-01") => item("주택", house({ transferDate: D(date), acquisitionPrice: 2_000_000_000 - (income * 100) / 8 }));

  it("B-6 토지(9천만) 먼저 + 주택(8천만) — 토지 250 · 주택 2,250, 산출 35,310,000", () => {
    const r = agg([item("토지", land("2027-03-01", 90_000_000)), h(80_000_000)]);
    expect(alloc(r)).toEqual([2_500_000, 22_500_000]);
    expect(r.calculatedTax).toBe(35_310_000);
    expect(r.basicDeduction).toBe(25_000_000);
  });
  it("B-7 토지 먼저 + 주택(1천만) — 초과분은 주택 소득까지만, 산출 15,240,000", () => {
    const r = agg([item("토지", land("2027-03-01", 90_000_000)), h(10_000_000)]);
    expect(alloc(r)).toEqual([2_500_000, 10_000_000]);
    expect(r.calculatedTax).toBe(15_240_000);
  });
  it("B-8 주택(1천만) 먼저 + 토지 — 공제 합계 1천만, 산출 16,060,000", () => {
    const r = agg([h(10_000_000, "2027-03-01"), item("토지", land("2027-06-01", 90_000_000))]);
    expect(alloc(r)).toEqual([10_000_000, 0]);
    expect(r.calculatedTax).toBe(16_060_000);
  });
  it("토지 차손 5천만은 먼저 통산한다 — 3천만 − 2,500만 → 산출 300,000", () => {
    const loss = item("토지", { ...land("2027-03-01", 0), transferPrice: 100_000_000, acquisitionPrice: 150_000_000 });
    expect(agg([loss, h(80_000_000)]).calculatedTax).toBe(300_000);
  });
  it("기사용 1천만원(초과분 750만) — 토지 0, 주택 1,500만", () => {
    expect(alloc(agg([item("토지", land("2027-03-01", 90_000_000)), h(80_000_000)], 10_000_000))).toEqual([0, 15_000_000]);
  });
  it("미확인이면 종전 배분이다 — 산출 43,710,000", () => {
    const r = agg([item("토지", land("2027-03-01", 90_000_000)), item("주택", house({ longResidenceFacts: undefined }))]);
    expect([r.basicDeduction, r.calculatedTax]).toEqual([2_500_000, 43_710_000]);
  });
  it("한 주택을 나눈 카드의 한쪽이 차손이면 합친 소득까지만 — 차손이 다른 자산에서 통산돼도 같다", () => {
    // 주택 토지 카드 +3천만 · 건물 카드 −2천만(합계 1천만) · 상가 건물 +1억. 1천만을 넘겨 빼면 이익이 난 카드만 본 것이다.
    const card = (id: string, income: number) => item(id, house({ transferPrice: 1_000_000_000, totalPropertyTransferPrice: 2_000_000_000, soleSplitAcquisition: true, ownershipRatio: 0.5, acquisitionPrice: 1_000_000_000 - (income > 0 ? (income * 100) / 8 : (income * 10) / 4) }));
    const shop = item("상가", baseTransferInput({ propertyType: "building", transferDate: D("2027-03-01"), acquisitionDate: D("2025-01-15"), transferPrice: 200_000_000, acquisitionPrice: 100_000_000, householdHousingCount: 0, isOneHousehold: false, residencePeriodMonths: 0 }));
    const r = agg([shop, card("주택 토지", 30_000_000), card("주택 건물", -20_000_000)]);
    const raw = r.properties.map((p) => p.income);
    expect(raw[1]).toBe(30_000_000);
    expect(raw[2]).toBeLessThan(0);
    expect(alloc(r)[0]).toBe(2_500_000);
    expect(r.longResidenceBasicDeduction ?? 0).toBe(Math.max(0, raw[1] + raw[2]));
  });
  it("입력 순서 배분(FIRST)에서도 초과분은 주택에서만 빠진다", () => {
    const r = calculateTransferTaxAggregate(
      { taxYear: 2027, properties: [item("토지", land("2027-03-01", 90_000_000)), h(80_000_000)], annualBasicDeductionUsed: 0, basicDeductionAllocation: "FIRST" }, rates);
    expect(alloc(r)).toEqual([2_500_000, 22_500_000]);
  });
});

describe("고지 · 거주기간", () => {
  it("더 뺀 금액이 없으면 «더 뺐습니다»라고 적지 않는다", () => {
    expect(text(run({ annualBasicDeductionUsed: 25_000_000 }), "basic_deduction_applied")).toBeUndefined();
    const a = calculateTransferTaxAggregate({ taxYear: 2027, properties: [{ ...house(), propertyId: "p", propertyLabel: "p" } as unknown as TransferTaxItemInput], annualBasicDeductionUsed: 25_000_000 }, rates);
    expect(text(a, "basic_deduction_applied")).toBeUndefined();
  });
  it("전체 가액이 30억을 넘으면 묻지 않은 요건을 «확인하지 못했다»고 적지 않는다", () => {
    expect(run({ ownershipRatio: 0.5, totalPropertyTransferPrice: 4_000_000_000, longResidenceFacts: undefined }).longResidenceDeduction?.reasons).toEqual(["whole_price"]);
  });
  it("같은 세대 상속 전 거주를 더해야 10년이면 250만원 + 고지", () => {
    const r = run({ residencePeriodMonths: 60, acquisitionCause: "inheritance", decedentSameHouseholdBeforeInheritance: true, decedentCohabitationResidenceMonths: 100 });
    expect(r.longResidenceDeduction).toEqual({ applied: false, reasons: ["residence_period"] });
  });
  it("재개발 신축주택은 나눠 입력한 거주기간을 본다 — 단일 칸에 남은 값을 읽지 않는다", () => {
    const apt = (prior: number, next: number, single: number) => run({
      propertyType: "redevelopment_apt", transferPrice: 2_500_000_000, acquisitionDate: D("2002-04-09"), acquisitionPrice: 100_000_000, residencePeriodMonths: single,
      redevelopment: { subject: "apt", approvalLawBasis: "urban_renovation_art_74", approvalDate: D("2018-10-23"), rightsValue: 1_300_000_000, settlementDirection: "pay", settlementAmount: 600_000_000, preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "housing", exemptionEligibleAtApproval: true, priorHouseResidenceMonths: prior, newHouseResidenceMonths: next } as never,
    }).basicDeduction;
    expect([apt(40, 20, 130), apt(70, 60, 0)]).toEqual([2_500_000, 25_000_000]);
  });
});

describe("비사업용 토지(배율 초과분)가 섞인 주택", () => {
  const parsed = parseRatesFromMap(rates);
  // 소득 1억 = 비사업용 3천만 + 주택 7천만. 일반분 250만은 세율이 높은 비사업용에서, 초과분 2,250만은 주택에서만 빠진다.
  const ctx = (income: number, ratio: number) => {
    const taxRateInput = house({ isNonBusinessLand: true, nonBusinessLandAreaRatio: ratio });
    const nonHousing = nonHousingIncomeOf(income, undefined, taxRateInput);
    const excess = longResidenceExcess({ housingIncome: income - nonHousing, nonHousingIncome: nonHousing, general: 2_500_000, used: 0 });
    return { taxBase: income - 2_500_000 - excess, transferIncome: income, basicDeduction: 2_500_000 + excess, longResidenceBasic: excess, splitDetail: undefined, parsedRates: parsed, taxRateInput };
  };
  it("비사업용 파트에서는 일반분만 빠진다", () => {
    const { parts } = resolveSplitAwareTax(ctx(100_000_000, 0.3)).splitPartDetail!;
    expect(parts.map((p) => [p.kind, p.income, p.allocatedBasicDeduction])).toEqual([["non_business_land", 30_000_000, 2_500_000], ["land", 70_000_000, 22_500_000]]);
  });
  it("주택 소득이 작으면 초과분은 주택 소득까지만", () => {
    const { parts } = resolveSplitAwareTax(ctx(100_000_000, 0.9)).splitPartDetail!;
    expect(parts.map((p) => p.allocatedBasicDeduction)).toEqual([2_500_000, 10_000_000]);
  });
  it("토지만 본인이고 증축으로 늘어난 토지가 섞인 주택 — 통산으로 소득이 줄면 비율로 가른다", () => {
    // 토지분 소득 4천만(과세차익 2억 − 80%) 중 늘어난 몫 1억 − 80% = 2천만. 통산 뒤 2천만이면 그 절반
    const split = { land: { gain: 500_000_000, taxableGainAfterProration: 200_000_000, longTermDeduction: 160_000_000 }, building: { gain: 0, taxableGainAfterProration: 0, longTermDeduction: 0 }, extensionLandPart: { addedArea: 1, withinLimitArea: 5, gain: 100_000_000 } } as unknown as Parameters<typeof nonHousingIncomeOf>[1];
    const input = house({ selfOwns: "land_only", buildingOwnerSameHousehold: true });
    expect([nonHousingIncomeOf(40_000_000, split, input), nonHousingIncomeOf(20_000_000, split, input)]).toEqual([20_000_000, 10_000_000]);
  });
  it("단건 = 자산 1건 다건(국세 · 지방)", () => {
    for (const o of [{}, { isNonBusinessLand: true, nonBusinessLandAreaRatio: 0.3 }, { isNonBusinessLand: true, nonBusinessLandAreaRatio: 0.9 }, { annualBasicDeductionUsed: 7_000_000 }] as Partial<TransferTaxInput>[]) {
      const s = run(o);
      const a = calculateTransferTaxAggregate({ taxYear: 2027, properties: [{ ...house(o), propertyId: "p", propertyLabel: "p" } as unknown as TransferTaxItemInput], annualBasicDeductionUsed: o.annualBasicDeductionUsed ?? 0 }, rates);
      expect([a.basicDeduction, a.calculatedTax, a.localIncomeTax], JSON.stringify(o)).toEqual([s.basicDeduction, s.calculatedTax, s.localIncomeTax]);
    }
  });
});

describe("감면 자산과 함께 — §90① C에는 초과분을 넣지 않고, 산출세액 × 감면율을 넘지 않는다(계획서 Q-10)", () => {
  const expro = { reductions: [{ type: "public_expropriation", cashCompensation: 2_000_000_000, bondCompensation: 0, businessApprovalDate: D("2025-01-01") }] } as unknown as Partial<TransferTaxInput>;
  const items = (landIncome: number) => [
    { ...baseTransferInput({ propertyType: "land", transferDate: D("2027-03-01"), acquisitionDate: D("2025-01-15"), transferPrice: landIncome + 100_000_000, acquisitionPrice: 100_000_000, householdHousingCount: 0, isOneHousehold: false, residencePeriodMonths: 0 }), propertyId: "토지", propertyLabel: "토지" },
    { ...house(expro), propertyId: "주택", propertyLabel: "주택" },
  ] as unknown as TransferTaxItemInput[];
  const agg = (p: TransferTaxItemInput[]) => calculateTransferTaxAggregate({ taxYear: 2027, properties: p, annualBasicDeductionUsed: 0 }, rates);
  it("토지(9,200만) 먼저 + 감면 주택(8천만) — C = 0: 36,010,000 × 8천만 ÷ 1억 4,700만 × 15%", () => {
    const r = agg(items(92_000_000));
    // 172,000,000 − 25,000,000 = 147,000,000 × 35% − 15,440,000 = 36,010,000
    expect([r.taxBase, r.calculatedTax]).toEqual([147_000_000, 36_010_000]);
    expect(r.reductionAmount).toBe(Math.floor((36_010_000 * 12_000_000) / 147_000_000));
  });
  it("감면소득이 두 호에 걸친 주택 — 호별 C에도 초과분을 넣지 않는다", () => {
    const [land, h] = items(400_000_000);
    // 토지 · 건물을 나눠 취득하고 부수토지가 배율을 넘는 주택 — 주택(1호) + 배율 초과 토지(8호)
    const split = {
      ...h, transferPrice: 3_000_000_000, acquisitionPrice: 900_000_000, landTransferPrice: 2_250_000_000, buildingTransferPrice: 750_000_000,
      landStandardPriceAtTransfer: 2_250_000_000, buildingStandardPriceAtTransfer: 750_000_000, landAcquisitionPrice: 630_000_000, buildingAcquisitionPrice: 270_000_000,
      landAcquisitionDate: D("2008-01-01"), isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", buildingFootprintArea: 60, acquisitionArea: 900,
      appurtenantLandZone: "non_urban", reductions: [{ type: "public_expropriation", cashCompensation: 3_000_000_000, bondCompensation: 0, businessApprovalDate: D("2025-01-01") }],
    } as unknown as TransferTaxItemInput;
    const r = calculateTransferTaxAggregate({ taxYear: 2027, properties: [land, split], annualBasicDeductionUsed: 2_500_000 }, rates);
    expect(r.longResidenceBasicDeduction).toBeGreaterThan(0);
    const rows = r.reductionBreakdown[0].clauseRows!;
    expect(rows).toHaveLength(2);
    // 기사용 250만원이라 일반분은 0 — 호마다 감면소득이 과세표준보다 작아 상한도 걸리지 않는다
    for (const row of rows) {
      expect(row.eligibleIncomeBeforeRate).toBeLessThanOrEqual(row.taxBase);
      expect(row.basicDeductionApplied).toBe(0);
    }
  });
  it("감면 주택만이면 산출세액의 15%까지다", () => {
    const r = agg(items(92_000_000).slice(1));
    expect([r.calculatedTax, r.reductionAmount]).toEqual([7_440_000, 1_116_000]);
    expect(r.lawChangeNotices?.find((n) => n.id === "basic_deduction_applied")?.text).toContain("소득세법 §90①");
  });
});

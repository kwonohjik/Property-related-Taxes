/**
 * 부담부증여 수증자가 증여자와 같은 세대이면 §155①·②·④⑤ 의제가 서지 않는다 — 증여세 화면 ④ · 양도세 계산기 ④ → route(⑫·⑭) → 엔진.
 *
 * 근거: 서면인터넷방문상담5팀-1191(①) · 재산세과-150 · 부동산거래관리과-38(④) · 부동산거래관리과-1505(②) · 서면인터넷방문상담5팀-166(중과 배제) ·
 * 서면인터넷방문상담5팀-640(세대의 주택이 한 채뿐이면 비과세 유지). 금액은 mock 세율표 실측이다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { giftForm, giftItem, run, bodyOf, type Obj } from "./_gift-burdened-pr7-harness";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";

beforeEach(() => vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates()));
afterEach(() => vi.unstubAllGlobals());

type Bgt = Partial<BurdenedGiftTransferTaxInput>;
const OPTS = { standardPrice: 1_000_000_000, debt: 600_000_000 };
const TEMP: Bgt = {
  acquisitionDate: new Date("2015-01-01"),
  standardPriceAtAcquisition: 400_000_000,
  residencePeriodMonths: 36,
  householdHousingCount: 2,
  temporaryTwoHouse: { previousAcquisitionDate: new Date("2015-01-01"), newAcquisitionDate: new Date("2024-01-01") },
};
const MERGE: Bgt = { ...TEMP, temporaryTwoHouse: undefined, marriageDate: "2022-01-01", isFirstTransferredInMerge: true };
const CARE: Bgt = { ...MERGE, marriageDate: undefined, parentalCareMergeDate: "2022-01-01", parentalCareParentAge: "over_60" };

const gift = (bgt: Bgt, donor: string, giftDate = "2025-06-01") =>
  run(buildGiftBurdenedTransferBody(giftItem(bgt, OPTS), { ...giftForm(giftDate), donor } as unknown as FormState));
const total = (r: Obj) => (r.determinedTax as number) + (r.localIncomeTax as number);
const warns = (r: Obj) => ((r.warnings as string[] | undefined) ?? []).join("\n");

const NOT_APPLIED = "증여자와 같은 세대라";
const OTHER = "직접 다룬 해석은 찾지 못했습니다";

describe("증여세 화면 → route", () => {
  it.each([
    ["①일시적 2주택", TEMP],
    ["⑤혼인 합가", MERGE],
    ["④동거봉양 합가", CARE],
  ])("%s: 별도세대 비과세 · 같은 세대 과세 + 사유", async (_n, bgt) => {
    const separate = await gift({ ...bgt, doneeSameHousehold: false }, "father");
    expect(separate.isExempt).toBe(true);
    expect(warns(separate)).not.toContain(NOT_APPLIED);
    const same = await gift({ ...bgt, doneeSameHousehold: true }, "father");
    expect(same.isExempt).toBe(false);
    expect(total(same)).toBe(94_997_320);
    expect(warns(same)).toContain(NOT_APPLIED);
  });

  it("배우자는 답과 무관하게 같은 세대다 — 남은 「별도세대」 답을 읽지 않는다", async () => {
    const r = await gift({ ...TEMP, doneeSameHousehold: false }, "spouse");
    expect(r.isExempt).toBe(false);
    expect(total(r)).toBe(94_997_320);
  });

  it("답하지 않은 API 호출은 불성립 + 확인 필요", async () => {
    const r = await gift({ ...TEMP, doneeSameHousehold: undefined }, "father");
    expect(r.isExempt).toBe(false);
    expect(warns(r)).toContain("확인 필요: 수증자가 증여자와 같은 세대인지 입력되지 않아");
  });

  it("세대의 주택이 그 한 채뿐이면 같은 세대원에게 넘겨도 비과세 — 고지 없음(5팀-640)", async () => {
    const r = await gift({ ...TEMP, householdHousingCount: 1, temporaryTwoHouse: undefined }, "spouse");
    expect(r.isExempt).toBe(true);
    expect(warns(r)).not.toContain("같은 세대");
  });

  it("중과 배제도 함께 막힌다 — 조정대상지역 2주택 · 2027년(5팀-166)", async () => {
    const bgt: Bgt = { ...TEMP, isRegulatedArea: true, temporaryTwoHouse: { ...TEMP.temporaryTwoHouse!, newAcquisitionDate: new Date("2025-06-01") } };
    const separate = await gift({ ...bgt, doneeSameHousehold: false }, "father", "2027-06-01");
    const same = await gift({ ...bgt, doneeSameHousehold: true }, "father", "2027-06-01");
    expect(separate.isExempt).toBe(true);
    expect(same.surchargeType).toBe("multi_house_2");
  });

  it("의제를 막아도 세액이 같으면 「적용하지 않았습니다」를 말하지 않는다 — 기한이 지난 일시적 2주택", async () => {
    const r = await gift({ ...TEMP, temporaryTwoHouse: { ...TEMP.temporaryTwoHouse!, newAcquisitionDate: new Date("2018-01-01") }, doneeSameHousehold: true }, "father");
    expect(r.isExempt).toBe(false);
    expect(warns(r)).not.toContain(NOT_APPLIED);
  });
});

// ─── 양도세 계산기 ─────────────────────────────────────────────────

const asset = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    addressJibun: "충청남도 서산시 테스트동 1-1",
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2015-01-01",
    transferType: "burdened_gift",
    bgValuationMode: "sangjeungbeop_standard",
    bgDonorRelation: "lineal_ascendant_adult",
    bgLendingDepositTotal: "600000000",
    bgMortgageDebtAmount: "0",
    standardPriceAtTransfer: "1000000000",
    standardPriceAtAcq: "400000000",
    residenceInputMode: "direct",
    residencePeriodMonthsAsset: "36",
    ...over,
  }) as AssetForm;
const row = (over: Obj = {}) => ({ id: "h2", acquisitionDate: "2024-01-01", region: "non_capital", officialPrice: "500000000", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionOrigin: "general", ...over });
const calcForm = (a: Partial<AssetForm>, over: Obj = {}): TransferFormData =>
  ({
    transferDate: "2025-06-01",
    filingDate: "2025-08-31",
    assets: [asset(a)],
    houses: [row()],
    presaleRights: [],
    contractTotalPrice: "600000000",
    totalTransferExpense: "0",
    householdHousingCount: "2",
    isOneHousehold: true,
    residencePeriodMonths: "36",
    ...over,
  }) as unknown as TransferFormData;
const calc = async (f: TransferFormData): Promise<Obj> =>
  run({
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
    isUnregistered: false,
    isNonBusinessLand: false,
    annualBasicDeductionUsed: 0,
    ...(await bodyOf(() => callTransferTaxAPI(f))),
  });
const doneeIssue = (f: TransferFormData) => collectStepIssues(0, f).filter((i) => i.field === "bgDoneeSameHousehold");

describe("양도세 계산기 → route", () => {
  it("①(명부에서 도출): 별도세대 비과세 · 같은 세대·배우자 과세 — 증여 화면과 같은 세액", async () => {
    expect((await calc(calcForm({ bgDoneeSameHousehold: "no" }))).isExempt).toBe(true);
    for (const a of [{ bgDoneeSameHousehold: "yes" }, { bgDonorRelation: "spouse", bgDoneeSameHousehold: "no" }] as Partial<AssetForm>[]) {
      const r = await calc(calcForm(a));
      expect(r.isExempt).toBe(false);
      expect(total(r)).toBe(94_997_320);
      expect(warns(r)).toContain(NOT_APPLIED);
    }
  });

  const INHERITED = row({ isInherited: true, inheritedDate: "2020-01-01", acquisitionDate: "2020-01-01", decedentHouseholdSeparate: true });

  it("②상속주택: 같은 세대면 주택 수에서 빼지 않는다(부동산거래관리과-1505)", async () => {
    const f = (v: "yes" | "no") => calcForm({ bgDoneeSameHousehold: v }, { houses: [INHERITED] });
    const body = await bodyOf(() => callTransferTaxAPI(f("no")));
    expect((body.houses as Obj[]).some((h) => h.isInherited === true)).toBe(true);
    const separate = await calc(f("no"));
    const same = await calc(f("yes"));
    expect(separate.isExempt).toBe(true);
    expect(same.isExempt).toBe(false);
    expect(warns(same)).toContain("상속주택");
  });

  it("③공동상속 소수지분: 직접 해석이 없어 계산은 그대로 두고 확인 필요만 알린다", async () => {
    const co = { ...INHERITED, isCoInherited: true, isLargestCoInheritedShareholder: false };
    const same = await calc(calcForm({ bgDoneeSameHousehold: "yes" }, { houses: [co] }));
    expect(same.isExempt).toBe(true);
    expect(warns(same)).toContain(OTHER);
  });

  it("⑧: 특례 사실이 있는데 답이 없으면 자산 카드에서 막는다 · 배우자·답변·1주택은 막지 않는다", () => {
    expect(doneeIssue(calcForm({}))).toHaveLength(1);
    expect(doneeIssue(calcForm({ bgDoneeSameHousehold: "no" }))).toHaveLength(0);
    expect(doneeIssue(calcForm({ bgDonorRelation: "spouse" }))).toHaveLength(0);
    expect(doneeIssue(calcForm({}, { houses: [], householdHousingCount: "1" }))).toHaveLength(0);
    expect(doneeIssue(calcForm({ transferType: "regular" }))).toHaveLength(0);
  });
});

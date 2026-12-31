/**
 * 4개 특례(합가 · 장기저당 · 일시적 2주택 · 상속) 사유 격자 검사(2026-12-29)에서 나온 4건.
 *
 * | # | 결함 | 주장 |
 * |---|---|---|
 * | 1 | §155의2②만 「세 특례」 상한(S01-2)이 없었다 — 같은 세대가 §155④로는 과세, §155의2②로는 비과세 | 상속주택 ②③ 동시 제외 + §155의2② → 과세 · 확인 필요 |
 * | 2 | 1주택 세대에 「세대 주택 수가 1채라서」라는 틀린 사유 | §155의2② 카드를 만들지 않고 검토표가 진짜 원인을 말한다 |
 * | 3 | 일시적 2주택이 특정된 3주택 과세에 사유 0건 | 주택 수 사유 |
 * | 4 | 2005.1.1. 전 양도에 「계약 요건 미충족」 | 시행일 사유 |
 *
 * 근거: 「소득세법 시행령」 §155의2② · 사전-2023-법규재산-0209(①②③ 중첩 불허) · 대통령령 제18705호 부칙 제11조.
 * §155의2②와 ②③의 겹침을 정면으로 다룬 해석은 확인하지 못했다(확인 필요) — 사용자 결정 2026-12-29.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { checkExemption } from "@/lib/tax-engine/transfer-tax-exemption";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { OneHouseJudgeInput } from "@/lib/tax-engine/one-house/types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { buildCaseForm } from "./one-house-rulings/harness";
import { mkCase, observeRaw } from "./_one-house-pr3a-judge-route";
import { handoff } from "./_one-house-pr6a-routes";
import { runCalc } from "./_one-house-pr3a-calc-route";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(new Date("2025-05-01")) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});

const LTM = "155-2-2-long-term-mortgage-merge";
const TEMP = "155-1-temporary-two-house";
type Unmet = { id: string; reasons: string[] };
const TODAY = "2025-05-10";
const row = { region: "non_capital", acquisitionOrigin: "general" };
const PARENT = { ...row, id: "parent", acquisitionDate: "2005-01-01" };
const inherited = (id: string, date: string, isCoInherited: boolean) => ({
  ...row, id, acquisitionDate: "2000-01-01", isInherited: true, inheritedDate: date, isCoInherited,
  isLargestCoInheritedShareholder: false, decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true,
});
const SOLE = inherited("sole", "2021-06-01", false);
const CO = inherited("co", "2022-04-18", true);
const base = {
  isOneHousehold: true,
  transferDate: "2025-05-01",
  contractTotalPrice: "900000000",
  asset: { assetKind: "housing", acquisitionDate: "2015-01-01", residenceInputMode: "direct", residencePeriodMonthsAsset: "24", addressJibun: "강원특별자치도 춘천시 효자동 1", fixedAcquisitionPrice: "300000000" },
  longTermMortgageSpecial: true,
  longTermMortgageContractDate: "2020-01-01",
  longTermMortgageBorrowerAge: "70",
  longTermMortgageContractYears: "15",
  longTermMortgageMaturityLumpSum: true,
  longTermMortgageTransferredBeforeMaturity: false,
  longTermMortgageIsTransferredHouseMortgaged: false,
  longTermMortgageParentalCareMerge: true,
  isFirstTransferredInMerge: true,
};
const form = (houses: object[], over: object = {}) => mkCase(TODAY, { ...base, houses, ...over });
const reasonsOf = (j: { unmetExceptions?: Unmet[] }, id: string) => j.unmetExceptions?.find((u) => u.id === id)?.reasons.join("\n");

describe("1 — 상속주택 ②③ 동시 제외 + §155의2②는 세 특례라 불성립", () => {
  it("판정 메뉴: 과세 · 확인 필요 사유", async () => {
    const r = await observeRaw(form([PARENT, SOLE, CO]));
    expect(r.issues.filter((x) => x.startsWith("error"))).toEqual([]);
    expect(r.j.isExempt).toBe(false);
    expect(reasonsOf(r.j, LTM)).toContain("사전-2023-법규재산-0209");
    expect(reasonsOf(r.j, LTM)).toContain("확인 필요");
    expect(reasonsOf(r.j, LTM)).toContain("합가 특례(§155의2②)까지 겹친 세 특례"); // 조사 병기 「이(가)」를 쓰지 않는다
  });
  it.each([["② 단독상속만", [PARENT, SOLE]], ["③ 소수지분만", [PARENT, CO]], ["상속 없음", [PARENT]]])("긍정 짝 — %s → 비과세 유지", async (_l, houses) => {
    const r = await observeRaw(form(houses));
    expect(r.issues.filter((x) => x.startsWith("error"))).toEqual([]);
    expect(r.j.isExempt).toBe(true);
    expect(r.j.appliedExceptions.map((e: { id: string }) => e.id)).toContain(LTM);
  });
  it("계산기로 보내기: 같은 결론(과세)이고 사유가 경고에 나온다", async () => {
    const three = await runCalc(handoff(buildCaseForm(form([PARENT, SOLE, CO]))));
    expect(three.err).toBeUndefined();
    expect(three.isExempt).toBe(false);
    expect((three.warnings ?? []).join("\n")).toContain("장기저당담보주택 동거봉양 합가 특례(§155의2②)");
    const two = await runCalc(handoff(buildCaseForm(form([PARENT, SOLE]))));
    expect(two.err).toBeUndefined();
    expect(two.isExempt).toBe(true);
  });
});

const rules = parseRatesFromMap(makeMockRates()).oneHouseSpecialRules;
const D = (s: string) => new Date(s);
const judge = (over: Partial<TransferTaxInput>) => checkExemption(baseTransferInput(over) as OneHouseJudgeInput, rules, D("2021-01-01"));
const MORTGAGE = {
  contractDate: D("2001-01-01"), borrowerAgeAtContract: 65, contractYears: 15, maturityLumpSumRepayment: true,
  transferredBeforeMaturity: false, isTransferredHouseMortgaged: false, parentalCareMerge: true,
};

describe("2 — 1주택 세대에는 §155의2② 불성립 카드를 만들지 않는다", () => {
  it("거주 부족 과세 → 카드 없음 · 검토표 거주 행이 미충족", () => {
    const r = judge({
      householdHousingCount: 1, acquisitionDate: D("2018-05-10"), transferDate: D("2026-06-01"), wasRegulatedAtAcquisition: true,
      residencePeriodMonths: 0, longTermMortgageHouse: MORTGAGE,
    });
    expect(r.isExempt).toBe(false);
    expect(reasonsOf(r, LTM)).toBeUndefined();
    expect(r.requirementReview?.items.find((i) => i.id === "residence")?.status).toBe("unmet");
  });
  it("대조 — 3주택은 주택 수 사유가 남는다", () => {
    const r = judge({ householdHousingCount: 3, isFirstTransferredInMerge: true, longTermMortgageHouse: MORTGAGE });
    expect(reasonsOf(r, LTM)).toContain("3채");
  });
});

describe("3 — 일시적 2주택이 특정된 3주택 과세", () => {
  const three: Partial<TransferTaxInput> = {
    householdHousingCount: 3, acquisitionDate: D("2015-01-01"), transferDate: D("2026-06-01"),
    temporaryTwoHouse: { previousAcquisitionDate: D("2015-01-01"), newAcquisitionDate: D("2025-01-01") },
  };
  it("주택 수 사유를 낸다", () => {
    const r = judge(three);
    expect(r.isExempt).toBe(false);
    expect(reasonsOf(r, TEMP)).toContain("세대 주택 수가 3채입니다");
  });
  it("음성 짝 — 2주택 비과세에는 없다", () => {
    const r = judge({ ...three, householdHousingCount: 2 });
    expect(r.isExempt).toBe(true);
    expect(r.unmetExceptions).toEqual([]);
  });
  it("겹침 특례를 선언했으면 그 카드가 말하고 되풀이하지 않는다", () => {
    const r = judge({ ...three, marriageMerge: { marriageDate: D("2020-01-01") } });
    expect(reasonsOf(r, TEMP)).toBeUndefined();
    expect(reasonsOf(r, "155-5-marriage-merge")).toBeTruthy();
  });
});

describe("4 — §155의2 시행(2005.1.1.) 전 양도", () => {
  const two: Partial<TransferTaxInput> = {
    householdHousingCount: 2, acquisitionDate: D("1998-01-01"), residencePeriodMonths: 60, isFirstTransferredInMerge: true, longTermMortgageHouse: MORTGAGE,
  };
  it("2004-12-31 양도 → 시행일 사유(계약 요건 문구 아님)", () => {
    const text = reasonsOf(judge({ ...two, transferDate: D("2004-12-31") }), LTM);
    expect(text).toContain("2005-01-01 이후 양도분부터");
    expect(text).not.toContain("장기저당담보대출계약 요건");
  });
  it("대조 — 2005-01-01 이후 계약기간 미달은 계약 요건 사유", () => {
    const r = judge({ ...two, transferDate: D("2006-01-01"), longTermMortgageHouse: { ...MORTGAGE, contractYears: 5 } });
    expect(reasonsOf(r, LTM)).toContain("장기저당담보대출계약 요건");
  });
});

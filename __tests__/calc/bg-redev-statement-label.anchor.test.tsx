/**
 * anchor — 부담부증여 × 재개발·재건축 자산의 취득가액·필요경비 (단건 · 함께 양도) + 이월과세 환산의 「인가전 분 필요경비」(세액)
 *
 * 계획서: docs/00-pm/bg-redev-statement-label.plan.md · 사용자 결정 2026-12-25 Q-1~Q-3 모두 (a).
 *  A 원조합원 기준시가 · B 승계조합원 개산공제·단서 · C 이월과세 함께 양도 금액 · T 세액 · D-1~D-4. 세율 mock.
 *  문구만 바꾼 경우의 세액·양도차익은 수정 전 master 실측값과 같다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({ ...(await o<typeof import("@/lib/api/rate-limit")>()), checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }), shouldBypassRateLimit: vi.fn().mockReturnValue(true) }));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { captureBody, postTransfer } from "./_helpers/redev-one-house-route";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { filingFormAnnotations } from "@/components/calc/results/transfer/filing-annotations";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { RedevelopmentBlock } from "@/components/calc/transfer/RedevelopmentBlock";
import { redevPreApprovalExpensesUnused, redevPreApprovalExpensesScenarioDependent } from "@/lib/calc/redev-pre-approval-acq-mode";
import { bgCollateralForcesStdAcq } from "@/lib/calc/burdened-gift-collateral-win";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = any;
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });
afterEach(cleanup);
const APT: B = { addressJibun: "서울 강남구 테스트동 1-1", assetKind: "redevelopment_apt", acquisitionCause: "purchase", acquisitionDate: "2009-03-01", transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1,500,000,000", bgMortgageDebtAmount: "600,000,000", bgDonorRelation: "lineal_descendant", bgAcquisitionMethod: "converted", bgActualAcquisitionTotal: "300,000,000", standardPriceAtTransfer: "1,500,000,000", standardPriceAtAcq: "", redevSubject: "apt", redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2018-06-01", redevRightsValue: "500,000,000", redevSettlementDirection: "pay", redevSettlementAmount: "200,000,000", redevPreApprovalExpenses: "0", redevPostApprovalExpenses: "0", redevCompletionDate: "2021-09-01", redevManagementDisposalHousingPrice: "400,000,000", redevAcquisitionHousingPrice: "300,000,000", redevActualAcquisitionPrice: "", useEstimatedAcquisition: false };
const STD: B = { ...APT, bgValuationMode: "sangjeungbeop_standard", standardPriceAtAcq: "100,000,000" };
const LAND: B = { addressJibun: "서울 강남구 테스트동 9-9", assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2009-03-01", transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgMortgageDebtAmount: "200,000,000", bgDonorRelation: "lineal_descendant", bgAcquisitionMethod: "actual", acquisitionArea: "100", transferArea: "100", standardPriceAtTransfer: "500,000,000", standardPriceAtAcq: "100,000,000" };
const co = (d: string, ap: string, c: string, std: string, val = "300,000,000"): B => ({ acquisitionCause: "carryover_gift", acquisitionDate: d, redevApprovalDate: ap, redevCompletionDate: c, bgActualAcquisitionTotal: val, bgCoDonorLandStdPriceAtAcq: "0", bgCoDonorBuildingStdPriceAtAcq: std, bgCoDonorActualAcquisitionTotal: "50,000,000", redevAcquisitionHousingPrice: std, carryover: { ...(makeDefaultAsset(1) as B).carryover, giftRegistryDate: d, donorAcquisitionDate: "2005-03-01", donorAcquisitionPrice: "50000000", giftDateValuation: "150000000", giftTaxAmount: "5000000", donorRelation: "spouse" } });
const EXP = co("2017-05-01", "2018-06-01", "2021-09-01", "50,000,000");
const CB = co("2023-02-01", "2023-06-01", "2025-09-01", "390,000,000");
const CA = co("2023-02-01", "2023-06-01", "2025-09-01", "50,000,000", "490,000,000");
const CAP = { capitalExpenditure: "10,000,000" };
const SUCC: B = { redevIsSuccessorMember: "yes", acquisitionDate: "2019-07-01", redevSettlementAmount: "0", standardPriceAtAcq: "100,000,000" };
const R = { redevSettlementDirection: "receive", redevSettlementSaleDate: "2026-01-02" };

const mk = (as: B[]) => rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), { transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", isOneHousehold: false, householdHousingCount: "2", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, contractTotalPrice: "", assets: as.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })) })) as B;
const text = (n: B) => renderToStaticMarkup(<div>{n}</div>).replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();

async function view(a: B, kind: "단건" | "함께") {
  const f = mk(kind === "함께" ? [a, LAND] : [a]);
  const body = await captureBody(f);
  const r = await postTransfer(body);
  expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
  const d = r.json.data; const g = d.aggregated;
  const res = g ? { ...aggregateToFilingResult(g), transferBurdenedGiftBreakdown: d.transferBurdenedGiftBreakdown } : d.result;
  const meta = g ? ({ properties: g.properties, aggregated: g } as B) : undefined;
  const items = buildStatementItems(res, f, f.assets[0], meta, undefined);
  const notes = filingFormAnnotations({ result: res, aggregate: meta, formData: f, redevSubject: "apt", redevSettlementDirection: a.redevSettlementDirection } as B).filter((x: B) => /필요경비/.test(x.item)).map((x: B) => x.text as string);
  const get = (k: string) => { const i = items.get(k as never) as B; return { value: i.value as number, formula: text(i.formula), rows: (i.perAsset ?? []).map((x: B) => ({ value: x.value as number, formula: String(x.formula) })) }; };
  const p = g ? g.properties[0] : d.result;
  return { acq: get("acquisitionPrice"), exp: get("expenses"), notes, gain: p.transferGain as number, tax: (g ?? d.result).determinedTax as number, body: body as B };
}
const NOTE = "자본적지출·양도비 10,000,000은 필요경비개산공제로 갈음되어 차감되지 않습니다 (소득세법 시행령 §163⑥)";
const STD_LABEL = "취득시 기준시가 × 채무비율";

describe("T — 이월과세 환산(부담부증여)의 「인가전 분 필요경비」", () => {
  const PRE = { redevPreApprovalExpenses: "10,000,000" };
  it.each([
    ["기간 경과 · 환산", EXP, {}, 106_847_428],
    ["기간 경과 · 실지", EXP, { bgAcquisitionMethod: "actual" }, 106_847_428],
    ["세액 비교 B · 환산", CB, {}, 124_150_286],
    ["세액 비교 B · 실지", CB, { bgAcquisitionMethod: "actual" }, 124_150_286],
    ["A 채택 · 환산", CA, {}, 121_903_428],
  ] as [string, B, B, number][])("%s", async (_n, c, m, tax) => {
    const r = await view({ ...APT, ...c, ...m, ...PRE }, "단건");
    expect(r.body.redevelopment.preApprovalExpenses).toBe(10_000_000);
    expect(r.tax).toBe(tax);
  });
  it("이월과세가 아니면 환산은 종전대로 0을 보낸다", async () => {
    const r = await view({ ...APT, ...PRE }, "단건");
    expect(r.body.redevelopment.preApprovalExpenses).toBe(0);
  });
  it("술어 — 이월과세 · 시가 · 환산 · 담보 승 아님 · 원조합원 아파트일 때만 칸이 열린다", () => {
    const base = { ...makeDefaultAsset(1), ...APT, ...CB } as AssetForm;
    expect([redevPreApprovalExpensesScenarioDependent(base), redevPreApprovalExpensesUnused(base)]).toEqual([true, false]);
    const collateral = { ...base, bgMarketValueAtTransfer: "500000000", bgMortgageDebtAmount: "600000000", bgMortgageSetAmount: "720000000" } as AssetForm;
    expect(bgCollateralForcesStdAcq(collateral)).toBe(true);
    expect([redevPreApprovalExpensesScenarioDependent(collateral), redevPreApprovalExpensesUnused(collateral)]).toEqual([false, true]);
    for (const o of [{ acquisitionCause: "purchase" }, { bgValuationMode: "sangjeungbeop_standard" }, { bgAcquisitionMethod: "actual" }, { redevIsSuccessorMember: "yes" }, { redevSubject: "right" }, { assetKind: "right_to_move_in" }])
      expect(redevPreApprovalExpensesScenarioDependent({ ...base, ...o } as AssetForm), JSON.stringify(o)).toBe(false);
  });
  it("화면 — 칸과 채무비율 안내가 보인다", () => {
    const c = render(<RedevelopmentBlock asset={{ ...makeDefaultAsset(1), ...APT, ...CB } as AssetForm} onChange={() => {}} transferDate="2026-02-16" />).container;
    expect(c.querySelector('[data-field="redevPreApprovalExpenses"]')).not.toBeNull();
    expect(c.querySelector('[data-testid="redev-pre-expense-lump-notice"]')).toBeNull();
    expect(c.textContent).toContain("증여 당시 평가액 × 채무비율)이 채택될 때만 채무비율만큼 공제되고");
  });
});

describe("A 원조합원 × 기준시가 × 함께 양도", () => {
  it.each([
    ["납부", STD, `취득가액 120,000,000 = 인가 전 분 ${STD_LABEL} 40,000,000 + 납부한 청산금 80,000,000`, "개산공제 1,200,000 — 소득세법 §97 ② 2호 + 시행령 §163 ⑥", 157_439_428],
    ["수령", { ...STD, ...R }, `취득가액 40,000,000 = 인가 전 분 ${STD_LABEL} 24,000,000 + 청산금 수령분의 취득가액 16,000,000`, "필요경비 1,200,000 = 개산공제 720,000 + 청산금 분 개산공제 480,000 — 소득세법 §97 ② 2호 + 시행령 §163 ⑥", 197_504_400],
  ] as [string, B, string, string, number][])("%s", async (_n, a, acq, exp, tax) => {
    const r = await view(a, "함께");
    expect([r.acq.rows[0].formula, r.exp.rows[0].formula, r.tax]).toEqual([acq, exp, tax]);
    expect(r.acq.formula).toBe(`자산별 취득가액 합계 — ${STD_LABEL} (시행령 §159①1호)`);
  });
});

describe("B 승계조합원", () => {
  const LUMP_ONE = "개산공제 1,200,000 (소득세법 시행령 §163⑥ — 부담부증여 취득시 기준시가 × 채무비율)";
  it.each([
    ["기준시가", { ...STD, ...SUCC }, `${STD_LABEL} = 40,000,000`, STD_LABEL],
    ["환산", { ...APT, ...SUCC }, "환산취득가액 × 채무비율 = 40,000,000", "환산취득가"],
  ] as [string, B, string, string][])("%s — 단건은 개산공제, 함께는 방식 이름", async (_n, a, single, label) => {
    const s = await view(a, "단건");
    expect(s.acq.rows[1].formula).toMatch(single.replace(/[()]/g, "\\$&"));
    expect([s.exp.rows[1].formula, s.tax]).toEqual([LUMP_ONE, 178_930_320]);
    const b = await view(a, "함께");
    expect([b.acq.rows[0].formula, b.exp.rows[0].formula, b.tax]).toEqual([`자산별 취득가액(${label}) = 40,000,000`, "개산공제 1,200,000 — 소득세법 §97 ② 2호 + 시행령 §163 ⑥", 225_617_520]);
  });
  it("단서 — 환산취득가액을 빼지 않았다고 적는다", async () => {
    const a = { ...APT, ...SUCC, capitalExpenditure: "900,000,000" };
    const s = await view(a, "단건");
    expect(s.acq.rows[1].formula).toContain("환산취득가액 차감 안 함");
    expect(s.exp.rows[1].formula).toBe("자본적지출·양도비 등 360,000,000 (소득세법 §97②2호 단서 — 환산취득가액 대신)");
    const b = await view(a, "함께");
    expect(b.acq.rows[0].formula).toBe("자산별 취득가액 = 0 ※ 환산취득가액은 차감하지 않습니다(소득세법 §97 ② 2호 단서)");
    expect(b.exp.rows[0].formula).toBe("자본적지출·양도비 등 360,000,000 — 소득세법 §97 ② 2호 단서");
  });
});

describe("C 이월과세 × 함께 양도 — 금액이 단건과 같다", () => {
  it.each([
    ["기준시가", { ...APT, ...EXP, bgValuationMode: "sangjeungbeop_standard", standardPriceAtAcq: "100,000,000" }, [120_000_000, 1_200_000]],
    ["시가 환산", { ...APT, ...EXP }, [200_000_000, 0]],
    ["시가 실지 · 실비", { ...APT, ...EXP, bgAcquisitionMethod: "actual", redevPreApprovalExpenses: "10,000,000" }, [200_000_000, 4_000_000]],
  ] as [string, B, number[]][])("%s", async (_n, a, want) => {
    const [s, b] = [await view(a, "단건"), await view(a, "함께")];
    expect([s.acq.value, s.exp.value]).toEqual(want);
    expect([b.acq.rows[0].value, b.exp.rows[0].value]).toEqual(want);
    expect(600_000_000 - want[0] - want[1]).toBe(b.gain);
  });
});

describe("D", () => {
  it("D-1 청산금 분 — 개산공제를 안분한 몫", async () => {
    const r = await view({ ...APT, ...R }, "단건");
    expect(r.exp.rows[2].formula).toBe("청산금 분 개산공제 1,440,000 (개산공제를 청산금 비율로 안분 — 소득세법 시행령 §163⑥ · §166①2호)");
  });
  it("D-2 이월과세 A 환산 × 함께 — §166③ 환산·개산공제", async () => {
    const r = await view({ ...APT, ...CA }, "함께");
    expect(r.acq.rows[0].formula).toContain("인가 전 분 §166③ 환산 25,000,000 포함");
    expect(r.exp.rows[0].formula).toContain("개산공제 600,000 + 이월과세 증여세 상당액 2,000,000");
  });
  it("D-3 이월과세 B — 증여일 평가액 × 채무비율", async () => {
    const s = await view({ ...APT, ...CB }, "단건");
    expect(s.acq.rows[0].formula).toContain("증여일 현재 평가액 × 채무비율");
    const b = await view({ ...APT, ...CB }, "함께");
    expect(b.acq.rows[0].formula).toBe("취득가액 200,000,000 = 인가 전 분 증여일 평가액 × 채무비율 120,000,000 + 납부한 청산금 80,000,000");
  });
  it.each([
    ["원조합원 환산 함께", { ...APT, capitalExpenditure: "10,000,000" }, "함께", [NOTE]],
    ["승계 환산 단건", { ...APT, ...SUCC, capitalExpenditure: "10,000,000" }, "단건", [NOTE]],
    ["승계 환산 함께", { ...APT, ...SUCC, capitalExpenditure: "10,000,000" }, "함께", [NOTE]],
    ["원조합원 환산 단건 — 재개발 상세 카드가 안내", { ...APT, capitalExpenditure: "10,000,000" }, "단건", []],
    ["입력 없음", APT, "함께", []],
  ] as [string, B, "단건" | "함께", string[]][])("D-4 %s", async (_n, a, kind, want) => {
    expect((await view(a, kind)).notes).toEqual(want);
  });
});

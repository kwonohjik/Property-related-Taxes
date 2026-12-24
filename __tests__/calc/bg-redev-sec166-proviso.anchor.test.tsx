/**
 * anchor — 부담부증여 × 재개발·재건축 완공 아파트(원조합원) × 시가 · 환산(K-5): 「소득세법」 §97②2호 단서 비교 (폼 → route → 엔진 → 카드).
 * 계획서 `docs/00-pm/sec164-8-remaining-limits-fix.plan.md` §4 (Q-3 a · 2026-12-24).
 *
 * 종전: §166③ 환산 경로가 부담부증여만 단서 비교를 건너뛰었고(자본적지출이 얼마든 세액이 같다), §159 명세는 쓰지 않는 일반 환산 값 0원과 비교해
 * 「단서 적용」을 실었다. 묶음 카드는 「종전 부동산 취득가」에 그 0원을 그렸다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { redevSec166DisplayOf } from "@/lib/calc/redev-pre-approval-acq-mode";
import { bgRedevFiling } from "@/lib/tax-engine/burdened-gift-totals";
import { BurdenedGiftDetailCard } from "@/components/calc/results/transfer/BurdenedGiftDetailCard";
import { RedevelopmentBlock } from "@/components/calc/transfer/RedevelopmentBlock";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { allIssues, captureBody } from "./_one-house-pr3a-calc-route";
import { rosterForDeclaredCount } from "./_helpers/roster-for-declared-count";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
afterEach(cleanup);

type O = Record<string, unknown>;
type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** 시가 15억 · 채무 6억(40%) · 평가액 5억 · 취득일 기준시가 3억 · 인가일 기준시가 4억 → 가목 = 150,000,000 + 3,600,000 */
const apt = (i: number, o: O = {}): O => ({
  ...makeDefaultAsset(i), addressJibun: "서울 강남구 테스트동 1-1", assetKind: "redevelopment_apt", acquisitionCause: "purchase", acquisitionDate: "2009-03-01",
  transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1500000000", bgMortgageDebtAmount: "600000000",
  bgDonorRelation: "lineal_descendant", bgAcquisitionMethod: "converted", standardPriceAtTransfer: "1500000000", standardPriceAtAcq: "",
  redevSubject: "apt", redevOriginalAssetType: "housing", redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2018-06-01", redevRightsValue: "500000000",
  redevSettlementDirection: "pay", redevSettlementAmount: "200000000", redevCompletionDate: "2021-09-01", redevManagementDisposalHousingPrice: "400000000",
  redevAcquisitionHousingPrice: "300000000", ...o,
});
const form = (assets: O[], over: O = {}) =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2024-03-01", filingDate: "2024-05-31", contractTotalPrice: "1500000000", householdHousingCount: "2", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets, ...over,
  })) as TransferFormData;
async function post(f: TransferFormData): Promise<Loose> {
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(await captureBody(f)),
  }));
  const j = (await res.json()) as Loose;
  expect(res.status, JSON.stringify(j.error ?? null)).toBe(200);
  return j.data;
}
const RECEIVE = { redevSettlementDirection: "receive", redevSettlementAmount: "100000000", redevSettlementSaleDate: "2021-09-02" };
const single = async (o: O) => (await post(form([apt(1, o)]))).result as Loose;

describe("SP-1 세액 — 가목 153,600,000과 나목(× 40%)의 비교", () => {
  it.each([
    ["실비 없음", {}, 366_400_000, 83_520_971, undefined],
    ["3.83억 → 153,200,000 (본문)", { capitalExpenditure: "383000000" }, 366_400_000, 83_520_971, "estimated"],
    ["3.84억 → 153,600,000 동률은 본문", { capitalExpenditure: "384000000" }, 366_400_000, 83_520_971, "estimated"],
    ["1원 초과부터 단서", { capitalExpenditure: "384000003" }, 366_399_999, 83_520_971, "direct"],
    ["4억 → 160,000,000", { capitalExpenditure: "400000000" }, 360_000_000, 81_818_571, "direct"],
    ["자본적지출 3.8억 + 양도비 2천만 — 같은 합", { capitalExpenditure: "380000000", transferExpense: "20000000" }, 360_000_000, 81_818_571, "direct"],
    ["청산금 수령 동시신고 4억", { ...RECEIVE, capitalExpenditure: "400000000" }, 472_000_000, 105_220_000, "direct"],
  ] as const)("%s", async (_n, o, gain, tax, chosen) => {
    expect(allIssues(form([apt(1, o)]))).toEqual([]);
    const r = await single(o);
    expect([r.transferGain, r.determinedTax]).toEqual([gain, tax]);
    expect(r.redevelopmentDetail.conversionProvisoComparison?.chosen).toBe(chosen);
    // 비교는 §166 경로가 한다 — 명세에 다른 가목(0원)으로 낸 결론이 실리지 않는다
    expect(r.transferBurdenedGiftBreakdown.necessaryExpenseSwap).toBeUndefined();
  });

  // 서버 계산만 본다 — 양도일이 소유권이전 고시일 다음날이 아니라 ⑧에서는 막히는 시료다
  it("청산금 수령분 단독 신고 4억 — 40,000,000 − 160,000,000 × 1/5", async () => {
    const r = await single({ ...RECEIVE, redevReceiveOnlyMode: "yes", capitalExpenditure: "400000000" });
    expect([r.transferGain, r.determinedTax]).toEqual([8_000_000, 1_430_000]);
    expect(r.redevelopmentDetail.receiveOnlyProvisoComparison).toEqual({ estimatedSide: 153_600_000, directSide: 160_000_000, chosen: "direct" });
    expect(r.transferBurdenedGiftBreakdown.necessaryExpenseSwap).toBeUndefined();
  });

  it("화면에서 숨은 「인가전 분 필요경비」 저장값은 나목에 섞이지 않는다", async () => {
    const r = await single({ redevPreApprovalExpenses: "10000000", capitalExpenditure: "384000000" });
    expect(r.redevelopmentDetail.conversionProvisoComparison.directSide).toBe(153_600_000);
  });

  it("실지(K-4)는 비교하지 않는다", async () => {
    const r = await single({ bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "300000000", capitalExpenditure: "400000000" });
    expect(r.redevelopmentDetail.conversionProvisoComparison).toBeUndefined();
  });
});

describe("SP-2 단건 명세 카드", () => {
  const card = (r: Loose) =>
    render(
      <BurdenedGiftDetailCard breakdown={r.transferBurdenedGiftBreakdown} propertyType="redevelopment_apt" redevSec166={redevSec166DisplayOf(r as never)}
        redevFilingAcquisition={bgRedevFiling(r as never)?.acquisition} redevFilingExpenses={bgRedevFiling(r as never)?.expenses} />,
    ).container;

  it("단서면 환산 산식 대신 취득가액 0과 자본적지출·양도비 160,000,000을 적는다", async () => {
    const c = card(await single({ capitalExpenditure: "400000000" }));
    expect(c.querySelector('[data-testid="bg-redev-sec166-acquisition"]')).toBeNull();
    expect(c.querySelector('[data-testid="bg-redev-sec166-proviso-acquisition"]')?.lastElementChild?.textContent).toBe("0");
    const expense = c.querySelector('[data-testid="bg-redev-sec166-proviso-expense"]');
    expect(expense?.textContent).toContain("153,600,000보다 커서");
    expect(expense?.lastElementChild?.textContent).toBe("160,000,000");
  });

  it("본문이면 종전 환산·개산공제 줄 그대로다", async () => {
    const c = card(await single({ capitalExpenditure: "383000000" }));
    expect(c.querySelector('[data-testid="bg-redev-sec166-proviso-expense"]')).toBeNull();
    expect(c.querySelector('[data-testid="bg-redev-sec166-acquisition"]')?.parentElement?.lastElementChild?.textContent).toBe("150,000,000");
  });
});

describe("SP-3 지분 묶음 카드 — 60% · 40%", () => {
  const share = (i: number, n: string, o: O) => apt(i, { assetId: `a${i}`, ownershipNumerator: n, ownershipDenominator: "100", redevSettlementAmount: n === "60" ? "120000000" : "80000000", ...o });
  const run = async (o: O) => {
    const d = await post(form([share(1, "60", o), share(2, "40", o)], { assetSplitMode: "fractional" }));
    const bg = d.transferBurdenedGiftBreakdown ?? d.aggregated.transferBurdenedGiftBreakdown;
    const c = render(<BurdenedGiftDetailCard breakdown={bg} propertyType="redevelopment_apt" />).container;
    const last = (sel: string) => Array.from(c.querySelectorAll(sel)).map((x) => x.lastElementChild?.textContent);
    return { gain: d.aggregated.totalTransferGain as number, bg, c, last };
  };

  it("본문 — 종전 부동산 취득가는 §166③ 값(종전 0)이고 합계와 맞는다", async () => {
    const v = await run({});
    expect(v.gain).toBe(366_400_000);
    expect(v.last('[data-testid="bg-bundle-card-acquisition"]')).toEqual(["90,000,000", "60,000,000"]);
    expect(v.last('[data-testid="bg-bundle-acquisition-total"]')).toEqual(["150,000,000"]);
    expect(v.c.querySelector('[data-testid="bg-bundle-card"]')?.textContent).toContain("시행령 §166③");
    expect(v.bg.perAsset.building.estimatedDeduction + v.bg.perAsset.land.estimatedDeduction).toBe(3_600_000);
  });

  it("단서 — 지분마다 나목을 적고 합계 필요경비는 160,000,000이다", async () => {
    const v = await run({ capitalExpenditure: "400000000" });
    expect(v.gain).toBe(360_000_000);
    expect(v.last('[data-testid="bg-redev-sec166-proviso-expense"]')).toEqual(["96,000,000", "64,000,000"]);
    expect(v.last('[data-testid="bg-bundle-acquisition-total"]')).toEqual(["0"]);
    expect(v.bg.perAsset.building.estimatedDeduction + v.bg.perAsset.land.estimatedDeduction).toBe(160_000_000);
  });
});

describe("SP-4 ③ 「인가전 분 필요경비」 자리 안내", () => {
  const notice = (o: O) =>
    render(<RedevelopmentBlock asset={apt(1, o) as unknown as AssetForm} onChange={() => {}} transferDate="2024-03-01" />).container.querySelector('[data-testid="redev-pre-expense-lump-notice"]')?.textContent;

  it("환산은 인가 전 지출을 자본적지출·양도비 칸으로 보내고, 기준시가는 쓰이지 않는다고 말한다", () => {
    expect(notice({})).toContain("취득일 기준시가 × 채무비율 × 율");
    expect(notice({})).toContain("그 비용은 필요경비의 「자본적 지출액」·「양도비」 칸에 넣으세요");
    cleanup();
    expect(notice({ bgValuationMode: "sangjeungbeop_standard", bgAcquisitionMethod: "", standardPriceAtAcq: "300000000" })).toContain("인가 전에 쓴 실제 비용은 계산에 쓰이지 않습니다");
  });
});

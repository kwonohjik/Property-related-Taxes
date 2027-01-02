/**
 * 2026.12.22. 공포 개정세법 「개정 미반영」 고지 — 판정 메뉴 3종·§104⑤ 크로스 (계획서 transfer-2027-amendment §6.1 PR-1)
 *
 * 실제 route 응답의 `lawChangeNotices` 발동 경계와 그 응답을 그린 화면을 본다. 문구 자체는 leaf anchor가 고정한다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST as POST_SURCHARGE } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { POST as POST_ONE_HOUSE } from "@/app/api/calc/one-house-exemption/route";
import { POST as POST_CROSS } from "@/app/api/calc/cross-104-5/route";
import { CrossResult } from "@/app/calc/cross-104-5/Cross1045Client";
import { StepSimulation } from "@/app/calc/multi-house-surcharge/steps/StepSimulation";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { NblJudgmentResultView } from "@/components/calc/results/NblJudgmentResultView";
import { OneHouseJudgmentResultView } from "@/components/calc/results/OneHouseJudgmentResultView";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildNblJudgmentApiBody } from "@/lib/calc/non-business-land-judgment-api";
import { createInitialNblJudgmentForm } from "@/lib/stores/nbl-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { MENU_GRID, landForm, postMenu } from "./_helpers/nbl-judgment-menu";
import { buildCaseForm } from "./one-house-rulings/harness";
import type { RulingCase } from "./one-house-rulings/harness";

vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label?: string }) => <span>{label}</span> }));
afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const GANGNAM = "1168010100";
const BUSAN = "2611010100";
const ids = (d: J): string[] => (d.lawChangeNotices ?? []).map((n: J) => n.id);
/** 화면에 그린 고지 줄 수 — 같은 화면에 두 번 나오면 배로 잡힌다 */
const noticeLines = (c: HTMLElement) => Array.from(c.querySelectorAll("li")).filter((li) => li.textContent?.match(/^\[(개정 미반영|확인 필요)\]/));

async function call(post: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await post(
    new NextRequest("http://localhost/api/calc/x", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}

describe("다주택 중과 판정", () => {
  const form = (otherHouses: number, transferDate: string, over: Record<string, unknown> = {}): OneHouseJudgmentFormData => ({
    ...buildCaseForm({
      id: "amend", docNo: "", docDate: "", basis: "current", today: "2026-12-23", summary: "", bucket: "match",
      form: {
        transferDate, contractTotalPrice: "1000000000", isOneHousehold: true,
        asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" },
        houses: Array.from({ length: otherHouses }, (_, i) => ({ id: `h${i + 1}`, regionCode: GANGNAM, officialPrice: "500000000", acquisitionDate: "2015-01-01" })),
      },
    } as unknown as RulingCase),
    ...over,
  });
  const SIM = { acquisitionPrice: 500_000_000, expenses: 10_000_000 };
  const judge = (f: OneHouseJudgmentFormData, simulation?: unknown) => call(POST_SURCHARGE, { ...buildMultiHouseSurchargeApiBody(f), simulation });

  it.each([
    ["2026-12-31", []],
    ["2027-01-01", ["purchased_rental_apartment"]],
    ["2027-12-31", ["purchased_rental_apartment"]],
    ["2028-01-01", ["purchased_rental_apartment"]],
    ["2029-01-01", []],
  ])("3주택 중과 · %s → %j", async (date, expected) => {
    const d = await judge(form(2, date));
    expect(d.rateImpact.isRateSurchargeApplied).toBe(true);
    expect(ids(d)).toEqual(expected);
    expect("lawChangeNotices" in d).toBe(expected.length > 0);
  });
  it("완화는 세율 영향 카드가 말한다 — 3주택 2027-12-31은 10%p, 2028-01-01은 15%p", async () => {
    expect((await judge(form(2, "2027-12-31"))).rateImpact.reliefNote).toContain("가산율이 10%p입니다");
    expect((await judge(form(2, "2028-01-01"))).rateImpact.reliefNote).toContain("가산율이 15%p입니다");
  });
  it("완화 대상으로 답하면 카드 · 설명문 · 시뮬레이션이 모두 완화 가산율이다", async () => {
    const f = form(2, "2027-06-01");
    f.assets = f.assets.map((a) => ({ ...a, surchargeReliefHouse: "yes" as const }));
    const [yes, blank] = [await judge(f, SIM), await judge(form(2, "2027-06-01"), SIM)];
    expect([blank.rateImpact.addonRate, yes.rateImpact.addonRate]).toEqual([0.3, 0.1]);
    expect(JSON.stringify(yes.headline.narrative)).toContain("기본세율 +10%p");
    expect(yes.rateImpact.reliefNote).toContain("완화 가산율 10%p로 판정했습니다");
    expect([blank.simulation.withSurcharge.surchargeRate, yes.simulation.withSurcharge.surchargeRate]).toEqual([0.3, 0.1]);
    expect(yes.rateImpact.lthdExcluded).toBe(true);
  });
  it("2026.5.10.~12.31. 양도는 신고 시기까지 «예»여야 완화 가산율이다(부칙 §14②)", async () => {
    const f = (filedFrom2027: "yes" | "no" | "") => {
      const x = form(2, "2026-11-30", { filedFrom2027 });
      x.assets = x.assets.map((a) => ({ ...a, surchargeReliefHouse: "yes" as const }));
      return x;
    };
    const [yes, no, blank] = [await judge(f("yes"), SIM), await judge(f("no"), SIM), await judge(f(""), SIM)];
    expect([yes, no, blank].map((d) => d.rateImpact.addonRate)).toEqual([0.1, 0.3, 0.3]);
    expect([yes, no, blank].map((d) => d.simulation.withSurcharge.surchargeRate)).toEqual([0.1, 0.3, 0.3]);
    expect(no.rateImpact.reliefNote).toBeUndefined();
    expect(blank.rateImpact.reliefNote).toContain("2027.1.1. 이후 예정신고 또는 확정신고하면 가산율이 10%p");
  });
  it("중과가 걸리지 않으면 없다 — 한시 유예(2026-05-09)·1주택·미등기(70% 단일세율)", async () => {
    const suspended = await judge(form(2, "2026-05-09"));
    expect(suspended.rateImpact.suspension).not.toBeNull();
    const single = await judge(form(0, "2027-06-01"));
    const unregistered = await judge(form(2, "2027-06-01", { isUnregistered: true }));
    expect(unregistered.rateImpact.isUnregistered).toBe(true);
    for (const d of [suspended, single, unregistered]) expect("lawChangeNotices" in d).toBe(false);
  });
  it("결과 화면·시뮬레이션 화면이 각각 한 번씩 그린다", async () => {
    const f = form(2, "2027-06-01");
    const d = await judge(f, SIM);
    expect(ids(d.simulation)).toEqual(["surcharge_relief", "purchased_rental_apartment"]);
    const view = render(<MultiHouseSurchargeResultView result={d} formHouses={f.houses} formRights={[]} sellingStdPrice="500000000" />);
    // 판정 결과는 완화를 세율 영향 카드 한 줄(`reliefNote`)로 말한다 — 고지 줄은 매입임대아파트 특례(D-1) 하나다
    expect(noticeLines(view.container)).toHaveLength(1);
    expect(noticeLines(view.container)[0].textContent).toContain("매입임대아파트");
    expect(view.getByTestId("surcharge-rate-relief").textContent).toContain("10%p");
    cleanup();
    const step = render(
      <StepSimulation form={f} result={d} input={{ acquisitionPrice: "500000000", expenses: "10000000" }} onInputChange={() => {}} onSimulate={() => {}} isLoading={false} error={null} />,
    );
    expect(noticeLines(step.container)).toHaveLength(2); // 중과 완화 + 매입임대아파트 특례(D-1)
  });
  it("2028년 시뮬레이션은 「중과가 없다면」 쪽 장기보유특별공제 개편도 알린다", async () => {
    expect(ids((await judge(form(2, "2027-12-31"), SIM)).simulation)).not.toContain("long_residence_deduction");
    expect(ids((await judge(form(2, "2028-01-01"), SIM)).simulation)).toContain("long_residence_deduction");
  });
});

describe("1세대1주택 비과세 판정", () => {
  const BASE = {
    propertyType: "housing", transferDate: "2027-01-01", acquisitionDate: "2014-06-01", transferPrice: 2_000_000_000, acquisitionPrice: 300_000_000,
    expenses: 0, useEstimatedAcquisition: false, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, isNonBusinessLand: false,
    isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 120, annualBasicDeductionUsed: 0, reductions: [], regionCode: BUSAN,
    sellingHouseId: "selling",
    houses: [{
      id: "selling", region: "non_capital", acquisitionDate: "2014-06-01", officialPrice: 300_000_000, isInherited: false, isLongTermRental: false,
      isApartment: false, isOfficetel: false, isUnsoldHousing: false,
    }],
  };
  const judge = (o: Record<string, unknown> = {}) => call(POST_ONE_HOUSE, { ...BASE, ...o });

  it("12억 초과 부분 비과세 — 2027년까지 없음 → 2028-01-01 장기보유특별공제", async () => {
    const before = await judge({ transferDate: "2026-12-31" });
    expect(before.judgment).toMatchObject({ isExempt: false, isPartialExempt: true });
    expect("lawChangeNotices" in before).toBe(false);
    expect(ids(await judge())).toEqual([]);
    expect(ids(await judge({ transferDate: "2027-12-31" }))).toEqual([]);
    expect(ids(await judge({ transferDate: "2028-01-01" }))).toEqual(["long_residence_deduction"]);
  });
  it("12억은 전액 비과세라 없고 12억 1원은 있다", async () => {
    const exempt = await judge({ transferPrice: 1_200_000_000, transferDate: "2028-01-01" });
    expect(exempt.judgment.isExempt).toBe(true);
    expect("lawChangeNotices" in exempt).toBe(false);
    expect(ids(await judge({ transferPrice: 1_200_000_001, transferDate: "2028-01-01" }))).toEqual(["long_residence_deduction"]);
  });
  it("지역코드는 엔진 입력을 읽는다", async () => {
    expect(ids(await judge({ regionCode: GANGNAM }))).toEqual(["capital_area_relocation"]);
  });
  it("결과 화면이 한 번 그린다", async () => {
    const { container } = render(<OneHouseJudgmentResultView result={await judge({ transferDate: "2028-01-01" })} transferDate="2028-01-01" />);
    expect(noticeLines(container)).toHaveLength(1);
  });
});

describe("비사업용 토지 판정", () => {
  const judge = async (gridId: string, transferDate: string) => {
    const f = landForm(MENU_GRID.find((r) => r.id === gridId)!.asset, { transferDate });
    const r = await postMenu(buildNblJudgmentApiBody(f.assets[0], f.transferDate));
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    return r.data as J;
  };
  it("비사업용 — 2027-12-31 없음 → 2028-01-01 있음, 화면에 한 번", async () => {
    const before = await judge("G1-vacant", "2027-12-31");
    expect(before.judgment.isNonBusinessLand).toBe(true);
    expect("lawChangeNotices" in before).toBe(false);
    const after = await judge("G1-vacant", "2028-01-01");
    expect(ids(after)).toEqual(["nbl_designated_area"]);
    const { container } = render(<NblJudgmentResultView result={after} form={createInitialNblJudgmentForm()} />);
    expect(noticeLines(container)).toHaveLength(1);
  });
  it("사업용이면 없다", async () => {
    const d = await judge("G2-farm-self", "2028-01-01");
    expect(d.judgment.isNonBusinessLand).toBe(false);
    expect("lawChangeNotices" in d).toBe(false);
  });
});

describe("§104⑤ 크로스 합산", () => {
  const side = (nbl: number) => ({
    taxBase: 200_000_000 + nbl, clause1TaxBase: 200_000_000, clause1Tax: 56_060_000, nblClauseTaxBase: nbl, nblClauseTax: nbl ? 96_940_000 : 0,
    clause2Tax: 56_060_000 + (nbl ? 96_940_000 : 0),
  });
  const cross = (taxYear: number, c8: number, c9: number) => call(POST_CROSS, { taxYear, realEstate: side(c8), otherAsset: side(c9) });

  it("과세연도 2028년 이후이고 8호·9호 과세표준이 있을 때만 — 8호·9호 세율은 2028부터 +20%p", async () => {
    const y2027 = await cross(2027, 243_500_000, 243_500_000);
    const y2028 = await cross(2028, 243_500_000, 243_500_000);
    expect("lawChangeNotices" in y2027).toBe(false);
    expect("lawChangeNotices" in (await cross(2028, 0, 0))).toBe(false);
    expect(y2028.lawChangeNotices.map((n: J) => n.label)).toEqual(["지정지역 비사업용 토지 추가 세율"]);
    expect((await cross(2028, 243_500_000, 0)).lawChangeNotices).toHaveLength(1);
    expect("lawChangeNotices" in (await cross(2028, 0, 243_500_000))).toBe(false);
    // 1호 합산 134,060,000 + 8·9호 4억8,700만 × 50%(2027) / 60%(2028) − 25,940,000
    expect([y2027.calculatedTax, y2028.calculatedTax]).toEqual([351_620_000, 400_320_000]);
  });
  it("편입한 부동산 결과의 고지를 잇되 같은 항목은 한 번만 그린다", async () => {
    const result = await cross(2028, 243_500_000, 0);
    const other = { id: "surcharge_relief", label: "x", text: "부동산 고지", legalBasis: "y" };
    const agg = { lawChangeNotices: [result.lawChangeNotices[0], other] };
    for (const realEstateResult of [agg, { mode: "bundled", aggregated: agg }]) {
      const { container } = render(<CrossResult result={result} realEstateResult={realEstateResult} />);
      expect(noticeLines(container)).toHaveLength(2);
      cleanup();
    }
    expect(noticeLines(render(<CrossResult result={result} />).container)).toHaveLength(1);
  });
});

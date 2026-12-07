/**
 * anchor(⑦) — 설명문 `sources` 출처 줄 (MHS2612-MS-52 · P-11 §5.7 단언 1·3).
 * 단언 1은 실제 route 응답을 렌더한다(손 fixture는 엔진과 어긋나도 초록). 단언 2(위기 취득 부칙 · MHS2612-C37)는 P-11-a2.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { SurchargeSellingDetail } from "@/components/calc/results/surcharge/SurchargeSellingDetail";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { SurchargeNarrative } from "@/lib/tax-engine/multi-house-surcharge-narrative-steps";
import { CRISIS_ACQ_SOURCES } from "@/lib/tax-engine/legal-codes/surcharge-transition";
import { makeHouse } from "./one-house-rulings/harness";

const badgeSpy = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/law-article-modal", () => ({
  LawArticleModal: ({ label, legalBasis }: { label: string; legalBasis: string }) => {
    badgeSpy(legalBasis);
    return <span>{label}</span>;
  },
}));
afterEach(() => {
  cleanup();
  badgeSpy.mockClear();
});

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const NOTICE = "2017-08-03 고시 — 서울특별시 강남구 지정";
const row = (id: string, over: Partial<HouseEntry>) =>
  makeHouse(id, { acquisitionDate: "2010-01-01", regionCode: GANGNAM, officialPrice: "500000000", acquisitionOrigin: "general", ...over });

function form(transferDate: string, houses: HouseEntry[]): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate,
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "", residenceInputMode: "direct", residencePeriods: [] }],
    houses,
    presaleRights: [],
  } as OneHouseJudgmentFormData;
}
async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data;
}

describe("MHS2612-MS-52 출처 줄", () => {
  it("[단언 1] 강남 양도·서초 2021-06-01 — ① 안에 출처 줄이 보이고 고시 문구는 법령 배지로 가지 않는다", async () => {
    const f = form("2021-06-01", [row("h1", { regionCode: SEOCHO })]);
    const result = await judge(f);
    render(<MultiHouseSurchargeResultView result={result} formHouses={f.houses} formRights={f.presaleRights} sellingStdPrice="" />);
    const regulated = within(screen.getByTestId("surcharge-step-regulated"));
    expect(regulated.getByTestId("surcharge-step-sources").textContent).toContain(`출처 · ${NOTICE}`);
    expect(badgeSpy.mock.calls.map((c) => c[0])).not.toContain(NOTICE);
    expect(badgeSpy.mock.calls.length).toBeGreaterThan(0); // 구별력 — 다른 단계의 법령 배지는 그려진다
  });

  it("[단언 2] 위기 취득(2010-06-01 취득) — ⑤ 출처 줄에 부칙·해석례가 보이고 법령 배지로 가지 않는다 (MHS2612-C37)", async () => {
    const f = form("2021-06-01", [row("h1", { regionCode: SEOCHO })]);
    f.assets[0] = { ...f.assets[0], acquisitionDate: "2010-06-01" };
    const result = await judge(f);
    render(<MultiHouseSurchargeResultView result={result} formHouses={f.houses} formRights={f.presaleRights} sellingStdPrice="" />);
    const suspension = within(screen.getByTestId("surcharge-step-suspension"));
    expect(suspension.getByTestId("surcharge-step-sources").textContent).toBe(`출처 · ${CRISIS_ACQ_SOURCES.ADDENDUM} / ${CRISIS_ACQ_SOURCES.RULING}`);
    // 계획 §5.7 — 같은 응답에서 ①도 출처(고시)가 있다
    expect(within(screen.getByTestId("surcharge-step-regulated")).getByTestId("surcharge-step-sources").textContent).toContain(`출처 · ${NOTICE}`);
    const badges = badgeSpy.mock.calls.map((c) => c[0]);
    expect(badges).not.toContain(CRISIS_ACQ_SOURCES.ADDENDUM);
    expect(badges).not.toContain(CRISIS_ACQ_SOURCES.RULING);
  });

  it("[단언 3] 손 fixture — ⑤ 단계에 basis 1·sources 2를 주면 배지는 basis 1건만", () => {
    const narrative: SurchargeNarrative = {
      stage: "suspended",
      checks: [],
      steps: [
        { id: "suspension", title: "한시 유예·취득 시기 특례", verdict: "한시 유예", decisive: true, sentences: ["문장"], houseNotes: [], basis: ["소득세법 시행령 제167조의10"], sources: ["출처 갑", "출처 을"] },
      ],
    };
    render(<SurchargeSellingDetail narrative={narrative} formHouses={[]} />);
    expect(badgeSpy.mock.calls.map((c) => c[0])).toEqual(["소득세법 시행령 제167조의10"]);
    expect(within(screen.getByTestId("surcharge-step-suspension")).getByTestId("surcharge-step-sources").textContent).toBe("출처 · 출처 갑 / 출처 을");
  });

  it("[단언 3b] sources가 비면 출처 줄이 없다", () => {
    const narrative: SurchargeNarrative = {
      stage: "surcharged",
      checks: [],
      steps: [{ id: "conclusion", title: "결론", verdict: "중과", decisive: true, sentences: [], houseNotes: [], basis: [], sources: [] }],
    };
    render(<SurchargeSellingDetail narrative={narrative} formHouses={[]} />);
    expect(screen.queryByTestId("surcharge-step-sources")).toBeNull();
  });
});

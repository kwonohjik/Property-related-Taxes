/**
 * anchor — SR1225-105 (결정 16): 「조세특례제한법」 §71의2① 인구감소지역주택 경로도 법정동 코드가 있고 취득일 현재 인구감소지역·관심지역
 * 목록에 없으면 고시 판정(대상 아님)이다. 켠 토글 · 유형 라디오를 인정하지 않는다(중과 12호 다·라목과 같은 답 — 추가 결정 2).
 * 끈 답은 지금처럼 따르고, ①3호(2027.1.1. 이후 취득 · 수도권 밖 그 밖의 지역) 후보 처리는 바꾸지 않는다.
 *
 * 공통 시료: 강남 주택(2015-01-01 취득 5억 → 10억) 1세대 + 경북 구미시(목록 밖) 주택 g(2024-03-01 취득 · 취득 당시 기준시가 2억)
 * · 2027-06-01 양도(구미 취득 후 3년이 지나 일시적 2주택이 받치지 않는다). 토글을 켜고 「인구감소지역(다목)」을 고른 행이다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { POST as JUDGE } from "@/app/api/calc/one-house-exemption/route";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { popDeclineRowCandidate, popDeclineRowDecreePending } from "@/lib/calc/pop-decline-71-2-scope";
import { POP_DECLINE_71_2_ARTICLE, resolvePopulationDecline71_2 } from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import type { PopDeclineHouse } from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import { buildCaseForm, type RulingCase } from "../calc/one-house-rulings/harness";
import { calcForm, row, GANGNAM, GUMI, SAMCHEOK } from "./_helpers/sr1225-twelve-ho-forms";
import { POST as CALC } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import type { Obj } from "./_helpers/sr1225-twelve-ho-forms";

const D = (s: string) => new Date(`${s}T00:00:00Z`);
const OUT_OF_LIST = /취득 당시 인구감소지역·인구감소관심지역 목록에 없어/;

/** 구미 g — 토글 켬 · 「인구감소지역(다목)」 · §71의2 과거 사실(취득 당시 1채 · 증여 아님) */
const g = (o: Obj = {}): Obj =>
  row("g", {
    region: "non_capital", regionCode: GUMI, acquisitionDate: "2024-03-01", officialPrice: "200000000", acquisitionOfficialPrice: "200000000",
    isPopulationDeclineArea: true, populationAreaType: "decline", popDeclSoleAtAcquisition: "yes", popDeclAcquiredByGift: "no", ...o,
  });
const T = { transferDate: "2027-06-01", price: "1000000000", asset: { acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "500000000" } };

/** 계산기 — ⑧ 오류 0건 확인 → ④ → ⑫⑭. 결과(`result`)를 돌려준다 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function calc(houses: Obj[]): Promise<any> {
  const f = calcForm({ ...T, houses });
  expect([0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => `${i.field}: ${i.message}`))).toEqual([]);
  const res = await CALC(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTransferTaxRequestBody(f)) }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  const r = json.data.result;
  return { ...r, totalTax: r.total ? (r.total.totalTax ?? r.total.transferTax + (r.total.localTax ?? 0)) : r.totalTax };
}

/** 1세대1주택 판정 메뉴 route — 판정과 주택 수 명세(제외 · 빼지 않은 사유) */
async function judge(house: Obj) {
  const c: RulingCase = {
    id: "sr105", docNo: "-", docDate: "-", basis: "current", today: "2027-06-02", summary: "-", bucket: "match",
    form: {
      isOneHousehold: true, transferDate: T.transferDate, contractTotalPrice: T.price,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM },
      houses: [{ ...house, acquisitionOrigin: "general" }],
    } as RulingCase["form"],
  };
  const res = await JUDGE(
    new NextRequest("http://localhost/api/calc/one-house-exemption", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(buildOneHouseExemptionApiBody(buildCaseForm(c))),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return {
    isExempt: json.data.judgment.isExempt as boolean,
    excluded: ((json.data.houseCount?.excluded ?? []) as { houseId?: string }[]).map((x) => x.houseId),
    notApplied: (json.data.houseCount?.notApplied ?? []) as { houseId?: string; reasons: string[] }[],
  };
}

const evalRow = (c: Partial<PopDeclineHouse>) =>
  resolvePopulationDecline71_2({
    houses: [
      { id: "selling", acquisitionDate: D("2015-01-01"), regionCode: GANGNAM, isInherited: false },
      { id: "g", acquisitionDate: D("2024-03-01"), regionCode: GUMI, acquisitionOfficialPrice: 200_000_000, isInherited: false, popDeclSoleAtAcquisition: "yes", popDeclAcquiredByGift: "no", ...c },
    ],
    sellingHouseId: "selling",
    transferDate: D("2027-06-01"),
    presaleRights: [],
    alreadyExcludedIds: new Set(),
    otherExcludedCount: 0,
    householdHousingCount: 2,
    sellingIsHousing: true,
  });

describe("SR1225-105 §71의2 — 코드가 있고 목록 밖이면 켠 토글 · 라디오를 쓰지 않는다(결정 16)", () => {
  it("OL-1 계산기 — 구미 · 토글 + 다목: 비과세 0 → 과세, 명세에 「제외 불가」 사유", async () => {
    const r = await calc([g()]);
    expect([r.isExempt, r.totalTax]).toEqual([false, 137_566_000]);
    expect(r.specialHouseExclusionDetail?.entries).toEqual([
      expect.objectContaining({ article: POP_DECLINE_71_2_ARTICLE, houseId: "g", eligible: false, reason: expect.stringMatching(OUT_OF_LIST) }),
    ]);
    expect(r.specialHouseExclusionDetail?.entries[0].unconfirmed).toBeUndefined();
  });

  it("OL-2 (대조) 같은 행을 토글 없이 두면 지금과 같은 과세 · 명세 없음 — 켠 답은 세액을 바꾸지 않는다", async () => {
    const r = await calc([g({ isPopulationDeclineArea: undefined, populationAreaType: undefined })]);
    expect([r.isExempt, r.totalTax]).toEqual([false, 137_566_000]);
    expect(r.specialHouseExclusionDetail).toBeUndefined();
  });

  it("OL-3 (대조) 삼척(목록 안) · 같은 사실 — 비과세 0", async () => {
    const r = await calc([g({ regionCode: SAMCHEOK })]);
    expect([r.isExempt, r.totalTax]).toEqual([true, 0]);
  });

  it("OL-4 1세대1주택 판정 메뉴 — 과세 · 「주택 수에서 빼지 않음」에 사유가 보인다", async () => {
    const m = await judge(g());
    expect(m.isExempt).toBe(false);
    expect(m.excluded).not.toContain("g");
    expect(m.notApplied).toEqual([expect.objectContaining({ houseId: "g", reasons: [expect.stringMatching(OUT_OF_LIST)] })]);
  });

  it("OL-5 ⑤ 질문 노출 — 목록 밖 코드 행은 켠 토글로 후보가 되지 않는다 · 코드 없는 행은 지금처럼 토글대로", () => {
    const base = { acquisitionDate: "2024-03-01", isPopulationDeclineArea: true, populationAreaType: "decline" as const };
    expect(popDeclineRowCandidate({ ...base, regionCode: GUMI })).toBe(false);
    expect(popDeclineRowCandidate({ ...base, regionCode: "" })).toBe(true);
    expect(popDeclineRowCandidate({ ...base, regionCode: SAMCHEOK })).toBe(true);
  });

  it("OL-6 끈 답은 지금처럼 — 삼척(목록 안) · 끔: 불성립 + 확인 필요", () => {
    const r = evalRow({ regionCode: SAMCHEOK, isPopulationDeclineArea: false });
    expect(r.entries).toEqual([expect.objectContaining({ eligible: false, unconfirmed: true })]);
  });

  it("OL-7 코드 없음 · 토글 + 다목 — 지금처럼 후보로 평가(주소가 없어 불성립 + 확인 필요)", () => {
    const r = evalRow({ regionCode: undefined, isPopulationDeclineArea: true, populationAreaType: "decline" });
    expect(r.entries).toEqual([expect.objectContaining({ eligible: false, unconfirmed: true })]);
  });

  it("OL-8 ①3호 — 구미 2027-02-01 취득 · 토글 + 다목: 시행령 대기 후보로 본다(토글이 없을 때와 같은 처리)", () => {
    const on = resolvePopulationDecline71_2({
      houses: [
        { id: "selling", acquisitionDate: D("2015-01-01"), regionCode: GANGNAM, isInherited: false },
        { id: "g", acquisitionDate: D("2027-02-01"), regionCode: GUMI, acquisitionOfficialPrice: 200_000_000, isInherited: false, popDeclSoleAtAcquisition: "yes", popDeclAcquiredByGift: "no", isPopulationDeclineArea: true, populationAreaType: "decline" },
      ],
      sellingHouseId: "selling", transferDate: D("2030-06-01"), presaleRights: [], alreadyExcludedIds: new Set(), otherExcludedCount: 0, householdHousingCount: 2, sellingIsHousing: true,
    });
    expect(on.entries).toEqual([expect.objectContaining({ eligible: false, unconfirmed: true, pendingDecree: true })]);
    const scope = { acquisitionDate: "2027-02-01", regionCode: GUMI, isPopulationDeclineArea: true, populationAreaType: "decline" as const };
    expect([popDeclineRowCandidate(scope), popDeclineRowDecreePending(scope)]).toEqual([true, true]);
  });
});

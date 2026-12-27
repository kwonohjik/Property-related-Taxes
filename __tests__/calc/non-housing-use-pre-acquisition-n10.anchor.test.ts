/**
 * N-10 · 결정 Q-6 (a) — 동일세대 상속·증여 통산 기간 중의 주택 외 용도(점포) 사용분도 입력받아 통산에서 빼고 확인 필요를 낸다.
 * 정면 해석은 확인하지 못했다. 근거: 서면5팀-1245(2008.6.11.)·재산세과-1382(2009.7.8.) 「주택으로 사용한 기간을 통산」(상속 사안 아님).
 * 재현: 가평(비조정) · 세대 보유 2019.1.1. · 상속·증여 2023.1.1. · 양도 2024.6.1. · 점포 2019.6.1.~2022.12.1. → 기산일 2022.7.3.(1년 10개월).
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { judge } from "./_one-house-pr11-helpers";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import { nonHousingUseRuleIssues, sameHouseholdHoldingStartOf } from "@/lib/calc/non-housing-use-rules";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { mkCase } from "./_one-house-pr3a-judge-route";
import { handoff } from "./_one-house-pr6a-routes";
import { captureBody } from "./_one-house-pr3a-calc-route";
import { POST as CALC_POST } from "@/app/api/calc/transfer/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";

const PRE = "154-8-3-non-housing-use-before-acquisition-unverified";
const INHERIT = {
  acquisitionCause: "inheritance",
  decedentAcquisitionDate: "2019-01-01",
  decedentSameHouseholdBeforeInheritance: true,
  decedentCohabitationHoldingStartDate: "2019-01-01",
};
const GIFT = {
  acquisitionCause: "gift",
  donorAcquisitionDate: "2019-01-01",
  giftSameHousehold: "yes",
  giftHouseholdHoldingStartDate: "2019-01-01",
  giftDonorRelation: "lineal",
};
const use = (a: string, b: string) => ({ nonHousingUse: true, nonHousingUseStartDate: a, nonHousingUseEndDate: b });
const run = (asset: Record<string, unknown>, top: Record<string, unknown>) =>
  judge({ regionCode: "4182025021", acq: "2023-01-01", transfer: "2024-06-01", asset, top });
const form = (asset: Record<string, unknown>, top: Record<string, unknown>) =>
  buildCaseForm({
    id: "n10", docNo: "-", docDate: "-", basis: "era", today: "2024-06-01", summary: "-", bucket: "match",
    form: {
      isOneHousehold: true, transferDate: "2024-06-01", contractTotalPrice: "900000000",
      asset: { assetKind: "housing", acquisitionDate: "2023-01-01", regionCode: "4182025021", ...asset },
      ...top,
    },
  } as RulingCase);
const errors = (f: ReturnType<typeof form>) =>
  validateAllSteps(f).filter((e) => e.severity === "error" && e.field.startsWith("nonHousingUse"));

describe.each([
  ["동일세대 상속", INHERIT],
  ["동일세대 증여", GIFT],
])("%s — 취득 전 점포 기간", (_name, asset) => {
  it("⑧ 통과 · ④ 전송", () => {
    const f = form(asset, use("2019-06-01", "2022-12-01"));
    expect(errors(f)).toEqual([]);
    expect(buildOneHouseExemptionApiBody(f)).toMatchObject({ nonHousingUsePeriod: { startDate: "2019-06-01", endDate: "2022-12-01" } });
  });

  it("통산에서 빼 과세 + 확인 필요 / 기간이 없으면 비과세(고지 없음)", async () => {
    const off = await run(asset, {});
    expect(off.isExempt).toBe(true);
    expect(off.undetermined).not.toContain(PRE);
    const on = await run(asset, use("2019-06-01", "2022-12-01"));
    expect(on.isExempt).toBe(false);
    expect(on.undetermined).toContain(PRE);
  }, 60_000);

  it("결론이 같으면 확인 필요를 내지 않는다(짧은 점포 기간)", async () => {
    const on = await run(asset, use("2019-06-01", "2019-09-01"));
    expect(on.isExempt).toBe(true);
    expect(on.undetermined).not.toContain(PRE);
  }, 60_000);

  it("세대 보유 시작일 이전은 여전히 ⑧ 오류", () => {
    expect(errors(form(asset, use("2019-01-01", "2022-12-01")))).toHaveLength(1);
  });
});

describe("취득 전 점포 기간이 허용되지 않는 경우", () => {
  it("별도세대 상속 · 매매는 취득일보다 뒤여야 한다", () => {
    const separate = { ...INHERIT, decedentSameHouseholdBeforeInheritance: false };
    expect(errors(form(separate, use("2019-06-01", "2022-12-01")))).toHaveLength(1);
    expect(errors(form({}, use("2019-06-01", "2022-12-01")))).toHaveLength(1);
  });

  it("보유 중 비거주 기간(귀국일 입력, 출국일 빈칸)이 취득 전 점포 기간과 겹치면 막는다", () => {
    const f = form(INHERIT, { ...use("2019-06-01", "2022-12-01"), nonResidentPeriod: true, residentFromDate: "2021-01-01" });
    expect(errors(f)).toHaveLength(1);
  });

  it("⑫ leaf — 세대 보유 시작일 파생과 경계", () => {
    const acq = "2023-01-01";
    expect(sameHouseholdHoldingStartOf({ acquisitionDate: acq, ...INHERIT })).toBe("2019-01-01");
    expect(
      sameHouseholdHoldingStartOf({
        acquisitionDate: acq, acquisitionCause: "gift", donorAcquisitionDate: "2019-01-01",
        giftSameHouseholdContinuous: true, giftHouseholdHoldingStartDate: "2019-01-01",
      }),
    ).toBe("2019-01-01");
    expect(sameHouseholdHoldingStartOf({ acquisitionDate: acq })).toBeUndefined();
    const p = { startDate: "2019-06-01", endDate: "2022-12-01", acquisitionDate: acq, transferDate: "2024-06-01", hasNonHousingToHousingConversion: false };
    expect(nonHousingUseRuleIssues(p).map((i) => i.field)).toEqual(["startDate"]);
    expect(nonHousingUseRuleIssues({ ...p, householdStartDate: "2019-01-01" })).toEqual([]);
  });
});

describe("⑫⑭ 계산기 route — 같은 규칙", () => {
  const base = buildCaseForm(mkCase("2024-05-01", {
    isOneHousehold: true, transferDate: "2024-06-01", contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2023-01-01", regionCode: "4182025021", addressJibun: "경기도 가평군 가평읍 읍내리 1", residenceInputMode: "direct", residencePeriods: [] },
    houses: [],
  }));
  const post = async (over: Record<string, unknown>) => {
    const t = handoff(base);
    const body = await captureBody({ ...t, assets: [{ ...t.assets[0], fixedAcquisitionPrice: "300000000" }, ...t.assets.slice(1)] } as never);
    const res = await CALC_POST(new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ ...body, ...over }),
    }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, json: (await res.json()) as any };
  };
  const period = { nonHousingUsePeriod: { startDate: "2019-06-01", endDate: "2022-12-01" } };

  it.each([
    ["상속", INHERIT],
    ["증여", { acquisitionCause: "gift", donorAcquisitionDate: "2019-01-01", giftSameHouseholdContinuous: true, giftHouseholdHoldingStartDate: "2019-01-01" }],
  ])("동일세대 %s — 200 · 과세 · 확인 필요 경고", async (_n, facts) => {
    const r = await post({ ...facts, ...period });
    expect(r.status).toBe(200);
    expect(r.json.data.result.isExempt).toBe(false);
    expect((r.json.data.result.warnings as string[]).some((w) => w.includes("상속개시일·증여일 전 동일세대"))).toBe(true);
  }, 60_000);

  it("매매는 400(필드 nonHousingUsePeriod.startDate)", async () => {
    const r = await post(period);
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.error.fieldErrors)).toEqual(["nonHousingUsePeriod.startDate"]);
  }, 60_000);
});

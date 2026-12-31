/**
 * 보유 중 주택 외 용도(점포 등) 사용 기간 — 판정 메뉴 전용 (집행기준 89-154-24 「점포를 주택으로 용도 변경한 경우 보유기간 계산」).
 *
 * 주택 → 점포 → 주택으로 바꿔 양도하면 비과세 보유기간은 취득일부터 양도일까지 중 **주택으로 사용한 기간만 통산**한다.
 * 2024.2.29. 이후 양도분은 시행령 §154⑤ 단서(「사실상 주거용으로 사용한 날부터」)의 문언과 달라 — 문언대로 세면 결론이 바뀔 때만 확인 필요를 낸다.
 * 실측(2026-12-12): 강남(조정) · 9억 · 거주 0 · 취득 2017.8.3. 이전이라 보유 2년만 요건. 취득 2015.1.1.부터는 통산 셈이 2년 이상인지가 결론을 가른다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { judge } from "./_one-house-pr11-helpers";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { nonHousingUseRuleIssues } from "@/lib/calc/non-housing-use-rules";
import { residenceMonthsOutside } from "@/lib/stores/calc-wizard-asset-residence";
import { excludeNonHousingUseHoldingPeriod } from "@/lib/tax-engine/one-house/non-housing-use-holding";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { POST as CALC_POST } from "@/app/api/calc/transfer/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { mkCase } from "./_one-house-pr3a-judge-route";
import { handoff } from "./_one-house-pr6a-routes";
import { captureBody } from "./_one-house-pr3a-calc-route";

const READING = "154-5-non-housing-use-reading-unverified";
const D = (s: string) => new Date(s);

const j = (acq: string, transfer: string, use?: [string, string]) =>
  judge({
    acq,
    transfer,
    top: use ? { nonHousingUse: true, nonHousingUseStartDate: use[0], nonHousingUseEndDate: use[1] } : {},
  });

describe("엔진 — 주택 외 용도 기간만큼 보유 기산일을 뒤로 민다", () => {
  const base = { transferDate: D("2024-06-01") };
  it("[NH-1] 기간 없음 / 전환 입력과 함께면 기산일 그대로", () => {
    expect(excludeNonHousingUseHoldingPeriod(base, D("2015-01-01"))).toEqual(D("2015-01-01"));
    expect(
      excludeNonHousingUseHoldingPeriod(
        {
          ...base,
          nonHousingUsePeriod: { startDate: D("2016-01-01"), endDate: D("2020-01-01") },
          nonHousingToHousingConversion: { residentialUseStartDate: D("2018-01-01"), residenceMonthsTrimmed: 0 },
        },
        D("2015-01-01"),
      ),
    ).toEqual(D("2015-01-01"));
  });
  it("[NH-2] 점포 사용 4년(1,461일) → 기산일이 그만큼 뒤로", () => {
    const out = excludeNonHousingUseHoldingPeriod(
      { ...base, nonHousingUsePeriod: { startDate: D("2016-01-01"), endDate: D("2020-01-01") } },
      D("2015-01-01"),
    );
    expect(out).toEqual(D("2019-01-01"));
  });
  it("[NH-3] 양도일 뒤로 걸친 끝날은 양도일로 자르고, 기산일 앞 시작은 기산일부터 센다", () => {
    const out = excludeNonHousingUseHoldingPeriod(
      { transferDate: D("2024-06-01"), nonHousingUsePeriod: { startDate: D("2010-01-01"), endDate: D("2030-01-01") } },
      D("2015-01-01"),
    );
    expect(out).toEqual(D("2024-06-01"));
  });
});

describe("판정 메뉴 — 보유기간 통산(1세대1주택 비과세)", () => {
  it("[NH-4] 2024.2.28. 양도(단서 시행 전) — 통산 5.2년은 비과세, 확인 필요 없음 / 기간을 안 넣으면 같은 비과세", async () => {
    const on = await j("2005-01-01", "2024-02-28", ["2010-01-01", "2023-12-01"]);
    expect(on.isExempt).toBe(true);
    expect(on.undetermined).not.toContain(READING);
    expect((await j("2005-01-01", "2024-02-28")).isExempt).toBe(true);
  }, 60_000);

  it("[NH-5] 2024.2.29. 양도(단서 시행일) — 같은 통산은 비과세인데 다시 주택이 된 날부터 세면 3개월이라 확인 필요", async () => {
    const on = await j("2005-01-01", "2024-02-29", ["2010-01-01", "2023-12-01"]);
    expect(on.isExempt).toBe(true);
    expect(on.undetermined).toContain(READING);
  }, 60_000);

  it("[NH-6] 점포 기간이 길어 통산이 2년 미만이면 과세 — 종전(취득일부터 센 9년)은 비과세였다(보유기간 과다 산정 해소)", async () => {
    const off = await j("2015-01-01", "2024-02-01");
    expect(off.isExempt).toBe(true);
    const on = await j("2015-01-01", "2024-02-01", ["2015-06-01", "2023-01-01"]);
    expect(on.isExempt).toBe(false);
    expect(on.undetermined).not.toContain(READING);
  }, 60_000);

  it("[NH-7] 2024.2.29. 이후 양도인데 문언대로 세어도 같은 결론(과세)이면 확인 필요를 내지 않는다", async () => {
    const on = await j("2015-01-01", "2024-06-01", ["2015-06-01", "2023-09-01"]);
    expect(on.isExempt).toBe(false);
    expect(on.undetermined).not.toContain(READING);
  }, 60_000);

  it("[NH-8] 문언대로 세어도 2년을 채우면(어느 독법이든 비과세) 확인 필요 없음", async () => {
    const on = await j("2015-01-01", "2026-02-01", ["2020-01-01", "2024-01-15"]);
    expect(on.isExempt).toBe(true);
    expect(on.undetermined).not.toContain(READING);
  }, 60_000);

  it("[NH-9] 통산이 2년 이상이라 비과세인데 문언대로면 11.5개월 — 확인 필요", async () => {
    const on = await j("2015-01-01", "2025-01-01", ["2020-01-01", "2024-01-15"]);
    expect(on.isExempt).toBe(true);
    expect(on.undetermined).toContain(READING);
  }, 60_000);

  it("[NH-10] 경계 — 통산이 정확히 2년(초일 산입)이면 비과세, 하루 모자라면 과세", async () => {
    // 취득 2015.1.1. · 점포 2016.1.1.~2020.1.1.(1,461일) → 기산일 2019.1.1.
    expect((await j("2015-01-01", "2020-12-31", ["2016-01-01", "2020-01-01"])).isExempt).toBe(true);
    expect((await j("2015-01-01", "2020-12-30", ["2016-01-01", "2020-01-01"])).isExempt).toBe(false);
  }, 60_000);
});

describe("④⑧ — 화면 층", () => {
  const form = (patch: Record<string, unknown> = {}, asset: Record<string, unknown> = {}) =>
    buildCaseForm({
      id: "nhu", docNo: "-", docDate: "-", basis: "era", today: "2024-06-01", summary: "-", bucket: "match",
      form: {
        isOneHousehold: true, transferDate: "2024-06-01", contractTotalPrice: "900000000",
        asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: "1168010100", ...asset },
        nonHousingUse: true, nonHousingUseStartDate: "2016-01-01", nonHousingUseEndDate: "2020-01-01",
        ...patch,
      },
    } as RulingCase);
  const issues = (f: ReturnType<typeof form>, severity: "error" | "warning", field: string) =>
    validateAllSteps(f).filter((e) => e.severity === severity && e.field === field);

  it("[NH-11] ④ — 선언했을 때만 싣는다(토글 OFF·입주권 양도는 싣지 않는다)", () => {
    expect(buildOneHouseExemptionApiBody(form())).toMatchObject({ nonHousingUsePeriod: { startDate: "2016-01-01", endDate: "2020-01-01" } });
    expect(buildOneHouseExemptionApiBody(form({ nonHousingUse: false }))).not.toHaveProperty("nonHousingUsePeriod");
    expect(buildOneHouseExemptionApiBody(form({}, { assetKind: "right_to_move_in", redevSubject: "right" }))).not.toHaveProperty("nonHousingUsePeriod");
    expect(buildOneHouseExemptionApiBody(createInitialOneHouseJudgmentForm())).not.toHaveProperty("nonHousingUsePeriod");
  });

  it("[NH-12] 계산기 인계 — 폼 키를 패치에서 뺀다", () => {
    const patch = toTransferFormPatch(form()) as Record<string, unknown>;
    expect(patch).not.toHaveProperty("nonHousingUse");
    expect(patch).not.toHaveProperty("nonHousingUseStartDate");
    expect(patch).not.toHaveProperty("nonHousingUseEndDate");
  });

  it("[NH-13] ⑧ 오류 — 날짜 없음 · 취득일 이전 · 끝이 시작보다 앞 · 끝이 양도일 이후", () => {
    expect(issues(form({ nonHousingUseStartDate: "" }), "error", "nonHousingUseStartDate")).toHaveLength(1);
    expect(issues(form({ nonHousingUseEndDate: "" }), "error", "nonHousingUseEndDate")).toHaveLength(1);
    expect(issues(form({ nonHousingUseStartDate: "2015-01-01" }), "error", "nonHousingUseStartDate")).toHaveLength(1);
    expect(issues(form({ nonHousingUseEndDate: "2016-01-01" }), "error", "nonHousingUseEndDate")).toHaveLength(1);
    expect(issues(form({ nonHousingUseEndDate: "2024-06-01" }), "error", "nonHousingUseEndDate")).toHaveLength(1);
    expect(issues(form(), "error", "nonHousingUseStartDate")).toHaveLength(0);
    expect(issues(form({ nonHousingUse: false, nonHousingUseStartDate: "" }), "error", "nonHousingUseStartDate")).toHaveLength(0);
  });

  it("[NH-14] ⑧ 오류 — 비주택 취득 전환 입력(§154⑤ 단서)과 함께 쓸 수 없다", () => {
    const f = form({}, { hasNonHousingConversion: true, residentialUseStartDate: "2018-01-01" });
    expect(issues(f, "error", "nonHousingUse")).toHaveLength(1);
  });

  it("[NH-15] ⑧ 오류 — 비거주 기간과 겹치면 같은 날을 두 번 빼므로 막는다 / 겹치지 않으면 통과", () => {
    const overlap = form({ nonResidentPeriod: true, nonResidentStartDate: "2017-01-01", residentFromDate: "2019-01-01" });
    expect(issues(overlap, "error", "nonHousingUse")).toHaveLength(1);
    const apart = form({ nonResidentPeriod: true, nonResidentStartDate: "2021-01-01", residentFromDate: "2022-01-01" });
    expect(issues(apart, "error", "nonHousingUse")).toHaveLength(0);
  });

  it("[NH-16] ⑧ 경고 — 정상 선언은 계산기로 넘기면 취득일부터 센다는 경고 1건", () => {
    expect(issues(form(), "warning", "nonHousingUse")).toHaveLength(1);
  });
});

describe("⑫ 규칙 leaf — ⑧과 같은 규칙", () => {
  const ok = { startDate: "2016-01-01", endDate: "2020-01-01", acquisitionDate: "2015-01-01", transferDate: "2024-06-01", hasNonHousingToHousingConversion: false };
  it("[NH-17] 정상은 위반 없음, 위반마다 한 건씩", () => {
    expect(nonHousingUseRuleIssues(ok)).toEqual([]);
    expect(nonHousingUseRuleIssues({ ...ok, startDate: "2015-01-01" }).map((i) => i.field)).toEqual(["startDate"]);
    expect(nonHousingUseRuleIssues({ ...ok, endDate: "2016-01-01" }).map((i) => i.field)).toEqual(["endDate"]);
    expect(nonHousingUseRuleIssues({ ...ok, endDate: "2024-06-01" }).map((i) => i.field)).toEqual(["endDate"]);
    expect(nonHousingUseRuleIssues({ ...ok, hasNonHousingToHousingConversion: true }).map((i) => i.field)).toEqual(["both"]);
  });
});

describe("route — 계산기도 같은 ⑫ 규칙을 적용한다", () => {
  // 계산기가 받는 유효한 본문(판정 폼 → 계산기 인계 → ④ 본문 가로채기)에 입력만 얹는다 — 본문이 달라서 400이 나는 오탐을 막는다.
  const base = buildCaseForm(mkCase("2024-05-01", {
    isOneHousehold: true, transferDate: "2024-06-01", contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: "4182025021", addressJibun: "경기도 가평군 가평읍 읍내리 1", residenceInputMode: "direct", residencePeriods: [] },
    houses: [],
  }));
  const post = async (over: Record<string, unknown>) => {
    const t = handoff(base);
    const body = await captureBody({ ...t, assets: [{ ...t.assets[0], fixedAcquisitionPrice: "300000000" }, ...t.assets.slice(1)] } as never);
    const res = await CALC_POST(
      new NextRequest("http://localhost/api/calc/transfer", {
        method: "POST",
        headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify({ ...body, ...over }),
      }),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, json: (await res.json()) as any };
  };
  it("[NH-18] 정상 기간은 200, 끝날이 양도일 이후·전환 입력과 병용은 400(필드 경로 nonHousingUsePeriod)", async () => {
    expect((await post({})).status).toBe(200);
    expect((await post({ nonHousingUsePeriod: { startDate: "2016-01-01", endDate: "2020-01-01" } })).status).toBe(200);
    const late = await post({ nonHousingUsePeriod: { startDate: "2016-01-01", endDate: "2025-01-01" } });
    expect(late.status).toBe(400);
    expect(Object.keys(late.json.error.fieldErrors)).toEqual(["nonHousingUsePeriod.endDate"]);
    const both = await post({
      nonHousingUsePeriod: { startDate: "2016-01-01", endDate: "2020-01-01" },
      nonHousingToHousingConversion: { residentialUseStartDate: "2018-01-01", residenceMonthsTrimmed: 0 },
    });
    expect(both.status).toBe(400);
    // 전환 입력 자체는 유효해야 한다 — 그 스키마 오류가 이 단언을 대신 채우지 않도록 필드 경로를 정확히 비교한다.
    expect(Object.keys(both.json.error.fieldErrors)).toEqual(["nonHousingUsePeriod"]);
  }, 60_000);
});

/**
 * 집행기준 89-154-24 원문 — 「거주기간 및 보유기간 계산은 … 주택으로 사용한 기간을 통산」.
 * 종전: 보유기간만 뺐다. 강남(조정) 2018.1.1. 취득 · 거주 2018.1.1.~2020.7.1.(30개월) 중 2019년 점포 → 실제 18개월인데 비과세였다.
 */
describe("거주기간도 주택으로 사용한 기간만 통산", () => {
  const top = { nonHousingUse: true, nonHousingUseStartDate: "2019-01-01", nonHousingUseEndDate: "2020-01-01" };
  const run = (o: { residence?: string; moveOut?: string; use?: boolean }) =>
    judge({
      acq: "2018-01-01",
      transfer: "2024-06-01",
      top: o.use === false ? {} : top,
      residence: o.residence,
      asset: o.moveOut ? { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2018-01-01", moveOutDate: o.moveOut }] } : {},
    });

  it("[NH-19] 구간 나눠 세기 — 앞 12개월 + 뒤 6개월, 기간 밖 구간은 그대로", () => {
    const span = { startDate: "2019-01-01", endDate: "2020-01-01" };
    expect(residenceMonthsOutside("2018-01-01", "2020-06-30", span)).toBe(18);
    expect(residenceMonthsOutside("2018-01-01", "2018-12-31", span)).toBe(12);
    expect(residenceMonthsOutside("2020-01-01", "2020-06-30", span)).toBe(6);
    expect(residenceMonthsOutside("2019-03-01", "2019-09-30", span)).toBe(0);
  });

  it("[NH-20] 구간 입력 — 점포 기간의 거주를 빼면 2년 미만이라 과세 / 점포 기간 입력이 없으면 비과세", async () => {
    expect((await run({ moveOut: "2020-07-01" })).isExempt).toBe(false);
    expect((await run({ moveOut: "2020-07-01", use: false })).isExempt).toBe(true);
    // 점포 앞 12 + 뒤 12 = 24개월 — 비과세
    expect((await run({ moveOut: "2020-12-31" })).isExempt).toBe(true);
  }, 60_000);

  it("[NH-21] 직접 입력 — 주택으로 사용한 기간(65개월)을 넘으면 ⑧ 차단, 이내면 통과", async () => {
    expect((await run({ residence: "66" })).validationErrors.some((e) => e.includes("주택으로 사용한 기간 65개월"))).toBe(true);
    expect((await run({ residence: "65" })).validationErrors).toEqual([]);
  }, 60_000);

  it("[NH-22] ⑫ leaf — 같은 상한을 넘으면 residence 위반", () => {
    const p = { startDate: "2019-01-01", endDate: "2020-01-01", acquisitionDate: "2018-01-01", transferDate: "2024-06-01", hasNonHousingToHousingConversion: false };
    expect(nonHousingUseRuleIssues({ ...p, residenceMonths: 66 }).map((i) => i.field)).toEqual(["residence"]);
    expect(nonHousingUseRuleIssues({ ...p, residenceMonths: 65 })).toEqual([]);
  });
});

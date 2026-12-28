/**
 * anchor — 「소득세법」 §89② 예외의 **상속 입주권(⑦·⑤ 포함) · 합가 · 상속주택** 축에서도 헐고 다시 지은 주택의 «종전(기존)주택 취득일»은
 * 헐기 전 주택 취득일이다(사용자 결정). 그 날짜와 「취득일」(사용승인일)의 결론이 갈리면 「확인 필요」를 표시한다.
 *
 * 공통 시료: 강남 주택 5억 → 8억 · 헐기 전 2012-05-01 · 사용승인 2020-07-01 · 2023-05-01 양도 · 거주 30개월.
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

import { POST as CALC_POST } from "@/app/api/calc/transfer/route";
import { POST as JUDGE_POST } from "@/app/api/calc/one-house-exemption/route";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { mkForm } from "./_helpers/sr1225-card-only-forms";
import type { Obj } from "./_helpers/sr1225-card-only-forms";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

const PREDECESSOR = "2012-05-01";
const COMPLETION = "2020-07-01";
const SELF: Obj = { sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: PREDECESSOR, selfRebuildDemolitionDate: "2018-01-01" };
const MEMBER: Obj = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: PREDECESSOR };

const presale = (date: string, over: Obj = {}): Obj => ({ id: "r1", type: "presale_right", acquisitionDate: date, region: "capital", regionCode: "1165010100", ...over });
const right = (id: string, date: string, over: Obj = {}): Obj => ({
  id, type: "redevelopment_right", acquisitionDate: date, region: "capital", regionCode: "1165010100", memberOrigin: "successor", ...over,
});
/** 별도세대 상속 입주권 — 상속개시 = 취득 */
const inherited = (date: string): Obj =>
  right("r0", date, { isInherited: true, inheritedDate: date, decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false });

const calcForm = (a: { asset?: Obj; rights: Obj[]; houses?: Obj[]; form?: Obj }): TransferFormData =>
  mkForm({
    transferDate: "2023-05-01",
    price: "800000000",
    houses: a.houses,
    form: { presaleRights: a.rights, householdNoPresaleRightsConfirmed: false, isRegulatedArea: false, ...(a.form ?? {}) },
    asset: { acquisitionDate: COMPLETION, residencePeriodMonthsAsset: "30", ...(a.asset ?? {}) },
  });

const NOTE = "헐기 전 주택 취득일";
async function calc(f: TransferFormData) {
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f)));
  const res = await CALC_POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const json = await res.json();
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const r = json.data.result ?? json.data.aggregated;
  const notes = ((r.warnings ?? []) as string[]).filter((w) => w.includes(NOTE) && w.includes("확인"));
  return { total: r.totalTax as number, notes };
}

async function judge(f: TransferFormData) {
  const menu = {
    ...createInitialOneHouseJudgmentForm(),
    transferDate: f.transferDate,
    contractTotalPrice: f.contractTotalPrice,
    isOneHousehold: true,
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
    assets: f.assets,
    houses: f.houses,
    presaleRights: f.presaleRights,
    householdNoPresaleRightsConfirmed: f.householdNoPresaleRightsConfirmed,
  } as OneHouseJudgmentFormData;
  const body = JSON.parse(JSON.stringify(buildOneHouseExemptionApiBody(menu)));
  const res = await JUDGE_POST(
    new NextRequest("http://localhost/api/calc/one-house-exemption", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const json = await res.json();
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const j = json.data.judgment;
  return {
    exempt: j.isExempt as boolean,
    note: (j.undetermined as { id: string; reason: string }[]).some((u) => u.id.startsWith("89-2-reading:") && u.reason.includes(NOTE)),
  };
}

describe("§156의2⑦ 모양 — 상속 입주권 + 일반주택 + 상속 외 분양권", () => {
  // 상속(2021-01-10)은 사용승인 뒤. 상속 외 분양권(2021-03-01)은 헐기 전 날짜에서만 1년이 지난다.
  const rights = [inherited("2021-01-10"), presale("2021-03-01")];
  it("헐기 전 날짜를 종전주택 취득일로 → 비과세 + 확인 필요(자가 재건축 · 원조합원)", async () => {
    for (const asset of [SELF, MEMBER]) {
      const r = await calc(calcForm({ asset, rights }));
      expect({ total: r.total, notes: r.notes.length }).toEqual({ total: 0, notes: 1 });
    }
  });
  it("대조 — 일반 취득은 과세 · 확인 필요 없음 / 두 날짜 결론이 같으면(사용승인 2015) 고지 없음", async () => {
    const general = await calc(calcForm({ rights }));
    expect(general.total).toBeGreaterThan(0);
    expect(general.notes).toHaveLength(0);
    const same = await calc(calcForm({ asset: { ...SELF, acquisitionDate: "2015-07-01", selfRebuildDemolitionDate: "2014-01-01" }, rights }));
    expect({ total: same.total, notes: same.notes.length }).toEqual({ total: 0, notes: 0 });
  });
});

describe("§156의2⑥ — 상속 입주권 + 일반주택: 「상속개시 당시 보유한 주택」", () => {
  // 상속개시 2019-01-10 — 헐기 전 주택은 보유 중, 신축(2020-07-01)은 상속 뒤다. 자가 재건축 시료는 공사 중 상속(멸실 2018-01-01).
  const rights = [inherited("2019-01-10")];
  it("헐기 전 주택 보유로 본다 → 비과세 + 확인 필요", async () => {
    for (const asset of [SELF, MEMBER]) {
      const r = await calc(calcForm({ asset, rights }));
      expect({ total: r.total, notes: r.notes.length }).toEqual({ total: 0, notes: 1 });
      expect(r.notes[0]).toContain("서면-2021-부동산-5845");
    }
  });
  it("판정 메뉴도 같은 결론 · 같은 고지", async () => {
    for (const asset of [SELF, MEMBER]) expect(await judge(calcForm({ asset, rights }))).toEqual({ exempt: true, note: true });
    expect(await judge(calcForm({ rights }))).toEqual({ exempt: false, note: false });
  });
  it("대조 — 일반 취득은 과세 / 상속개시가 사용승인 뒤면 고지 없음", async () => {
    const general = await calc(calcForm({ rights }));
    expect(general.total).toBeGreaterThan(0);
    const after = await calc(calcForm({ asset: SELF, rights: [inherited("2021-01-10")] }));
    expect({ total: after.total, notes: after.notes.length }).toEqual({ total: 0, notes: 0 });
  });
});

describe("§156의2⑨ — 혼인 합가 전 보유 구성의 「합친 날 이전에 소유하던 주택」", () => {
  // 혼인 2018-05-01 — 헐기 전 주택은 혼인 전, 사용승인은 혼인 뒤. 입주권 2개(합가 전 구성 house_only).
  const rights = [right("r1", "2017-01-10"), right("r2", "2017-03-10")];
  const form = { marriageDate: "2018-05-01", isFirstTransferredInMerge: true, mergedHouseholdFirstHouseKind: "house_only" };
  it("헐기 전 날짜로 보아 비과세 + 확인 필요", async () => {
    const r = await calc(calcForm({ asset: MEMBER, rights, form }));
    expect({ total: r.total, notes: r.notes.length }).toEqual({ total: 0, notes: 1 });
  });
  it("대조 — 일반 취득은 과세", async () => {
    const r = await calc(calcForm({ rights, form }));
    expect(r.total).toBeGreaterThan(0);
    expect(r.notes).toHaveLength(0);
  });
});

describe("혼인 후 분양권(서면-2021-부동산-7572) — 「나중에 취득한 주택」의 1년", () => {
  // 혼인 2020-09-01 · 배우자 주택 2015-01-01 · 분양권 2021-03-01. 「취득일」(2020-07-01)로 세면 1년 미만, 헐기 전 날짜면 배우자 주택이 나중 취득.
  const rights = [presale("2021-03-01")];
  const houses = [{ id: "b", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, region: "capital", regionCode: "1165010100", acquisitionDate: "2015-01-01", acquisitionOrigin: "general", mergeOrigin: "counterpart_side", officialPrice: "500000000" }];
  const form = { marriageDate: "2020-09-01", isFirstTransferredInMerge: true };
  it("헐기 전 날짜로 판정 · 결론이 갈리므로 확인 필요", async () => {
    const general = await calc(calcForm({ rights, houses, form }));
    const rebuilt = await calc(calcForm({ asset: MEMBER, rights, houses, form }));
    expect(general.total).toBeGreaterThan(0);
    expect(rebuilt.total).toBeLessThan(general.total);
    expect(rebuilt.notes).toHaveLength(1);
  });
});

describe("혼인 후 분양권 — 차이가 다른 보유 주택(배우자 쪽) 행에서 오면 그 행을 밝힌다", () => {
  // 양도 주택은 일반 매매(2010-03-01). 배우자 행만 자가 재건축(헐기 전 2015-01-01 · 사용승인 2020-08-01) — 분양권 2021-03-01.
  const rights = [presale("2021-03-01")];
  const form = { marriageDate: "2020-09-01", isFirstTransferredInMerge: true };
  const spouse = (over: Obj): Obj => ({
    id: "b", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, region: "capital", regionCode: "1165010100",
    acquisitionDate: "2020-08-01", mergeOrigin: "counterpart_side", officialPrice: "500000000", ...over,
  });
  const run = (row: Obj) => calc(calcForm({ asset: { acquisitionDate: "2010-03-01" }, rights, houses: [spouse(row)], form }));

  it("배우자 행의 헐기 전 날짜를 밝히고, 양도 주택 「취득일」 날짜는 말하지 않는다", async () => {
    const general = await run({ acquisitionOrigin: "general" });
    expect(general.total).toBeGreaterThan(0);
    const rebuilt = await run({ acquisitionOrigin: "self_rebuild", rightAcquisitionDate: "2015-01-01" });
    expect(rebuilt.total).toBe(0);
    expect(rebuilt.notes).toHaveLength(1);
    expect(rebuilt.notes[0]).toContain("함께 보유한 다른 주택(배우자 쪽)");
    expect(rebuilt.notes[0]).toContain("2015.1.1.");
    expect(rebuilt.notes[0]).toContain("2020.8.1.");
    expect(rebuilt.notes[0]).not.toContain("2010.3.1.");
    expect(rebuilt.notes[0]).not.toContain("「취득일」 칸의 날짜");
  });
});

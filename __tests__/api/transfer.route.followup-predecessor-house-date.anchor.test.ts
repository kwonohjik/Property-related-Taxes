/**
 * anchor — 헐고 다시 지은 주택(자가 재건축 · 원조합원 신축주택)의 「소득세법 시행령」 §156의2 · §156의3 일시적 특례 «종전주택 취득일»은
 * **헐기 전 주택 취득일**이다(사용자 결정). 직접 해석이 있는 칸은 원조합원 × 조합원입주권 §156의2④(서면-2020-부동산-6134)뿐이라,
 * 그 밖의 칸은 「취득일」(사용승인일)로 보면 결론이 갈릴 때 결과에 「확인 필요」를 낸다. 보유기간 · 장기보유특별공제 · 세율의 취득일은 그대로다.
 *
 * 공통 시료: 강남 주택 5억 → 8억 · 헐기 전 2012-05-01 · 사용승인 2020-07-01 · 양도 2023-05-01 · 거주 30개월(취득 당시 조정대상지역 거주요건은 「취득일」로 본다).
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
import { mkForm, row, blockedFields, pathForm } from "./_helpers/sr1225-card-only-forms";
import type { Obj } from "./_helpers/sr1225-card-only-forms";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { rightThreeYearExceptionVisible } from "@/lib/calc/right-three-year-exception-scope";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

const PREDECESSOR = "2012-05-01";
const COMPLETION = "2020-07-01";
const SELF: Obj = { sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: PREDECESSOR };
const MEMBER: Obj = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: PREDECESSOR };

const presale = (date: string): Obj => ({ id: "r1", type: "presale_right", acquisitionDate: date, region: "capital", regionCode: "1165010100" });
const right = (date: string, memberOrigin = "successor"): Obj => ({
  id: "r1", type: "redevelopment_right", acquisitionDate: date, region: "capital", regionCode: "1165010100", memberOrigin,
});

interface Args {
  asset?: Obj;
  rights: Obj[];
  houses?: Obj[];
  transferDate?: string;
  price?: string;
  form?: Obj;
}
const calcForm = (a: Args): TransferFormData =>
  mkForm({
    transferDate: a.transferDate ?? "2023-05-01",
    price: a.price ?? "800000000",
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
  return {
    total: r.totalTax as number,
    warnings: (r.warnings ?? []) as string[],
    lthdRate: r.longTermHoldingRate as number | undefined,
    predecessorNote: ((r.warnings ?? []) as string[]).some((w) => w.includes(NOTE) && w.includes("확인")),
  };
}

const menuForm = (f: TransferFormData): OneHouseJudgmentFormData =>
  ({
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
  }) as OneHouseJudgmentFormData;

async function judge(f: TransferFormData) {
  const body = JSON.parse(JSON.stringify(buildOneHouseExemptionApiBody(menuForm(f))));
  const res = await JUDGE_POST(
    new NextRequest("http://localhost/api/calc/one-house-exemption", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const json = await res.json();
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const j = json.data.judgment;
  return {
    exempt: j.isExempt as boolean,
    predecessorNote: (j.undetermined as { id: string; reason: string }[]).some((u) => u.id.startsWith("89-2-reading:") && u.reason.includes(NOTE)),
  };
}

describe("§156의2 · §156의3 일시적 특례 — 종전주택 취득일 = 헐기 전 주택 취득일", () => {
  // [이름, 양도 주택 답, 권리, 확인 필요]
  const cells: [string, Obj, Obj, boolean][] = [
    ["자가 재건축 × 분양권 §156의3②", SELF, presale("2021-03-01"), true],
    ["원조합원 × 분양권 §156의3②", MEMBER, presale("2021-03-01"), true],
    ["원조합원 × 조합원입주권 §156의2③", MEMBER, right("2021-03-01"), true],
    ["자가 재건축 × 조합원입주권 §156의2③", SELF, right("2021-03-01"), true],
  ];
  it.each(cells)("%s — 계산기 · 판정 메뉴 비과세 + 확인 필요", async (_l, asset, r, note) => {
    const f = calcForm({ asset, rights: [r] });
    expect(blockedFields(f), "⑧").toEqual([]);
    const c = await calc(f);
    expect({ total: c.total, note: c.predecessorNote }).toEqual({ total: 0, note });
    expect(await judge(f)).toEqual({ exempt: true, predecessorNote: note });
  });

  it("대조 — 일반 취득(「취득일」= 사용승인일)은 과세, 「취득일」= 헐기 전 날짜는 비과세 · 둘 다 확인 필요 없음", async () => {
    const completion = await calc(calcForm({ rights: [presale("2021-03-01")] }));
    expect(completion.total).toBeGreaterThan(0);
    expect(completion.predecessorNote).toBe(false);
    const early = await calc(calcForm({ asset: { acquisitionDate: PREDECESSOR }, rights: [presale("2021-03-01")] }));
    expect({ total: early.total, note: early.predecessorNote }).toEqual({ total: 0, note: false });
  });

  it.each([
    ["분양권", presale("2021-03-01"), "§156의3의 일시적 특례", "§156의2·"],
    ["조합원입주권", right("2021-03-01"), "§156의2의 일시적 특례", "§156의3"],
  ])("확인 필요 문구는 %s에 적용한 조문만 「적용했습니다」로 적는다", async (_l, r, applied, other) => {
    const note = (await calc(calcForm({ asset: MEMBER, rights: [r] }))).warnings.find((w) => w.includes(NOTE))!;
    expect(note).toContain(applied);
    expect(note).not.toContain(other);
  });

  it("두 날짜의 결론이 같으면 확인 필요를 내지 않는다", async () => {
    const c = await calc(calcForm({ asset: { ...SELF, acquisitionDate: "2015-07-01" }, rights: [presale("2021-03-01")] }));
    expect({ total: c.total, note: c.predecessorNote }).toEqual({ total: 0, note: false });
  });

  it("원조합원 · 자가 재건축 × 조합원입주권 §156의2④(3년 경과) — 둘 다 확인 필요(원조합원의 직접 해석은 재건축 주택뿐이고 재개발은 입력으로 가를 수 없다)", async () => {
    // 양도 주택 사용승인 2022-05-01 · 입주권 2017-01-15(그 전에 취득) → 2025-06-01 양도, ④ 완성 후 이사 · 거주 선언
    const form = { rightThreeYearExceptionKind: "new_house", rightNewHouseCompletionDate: "2024-05-01", rightMovedInWithin3Years: true, rightResidedOneYearOrMore: true };
    const of = (asset: Obj) =>
      calcForm({ asset: { acquisitionDate: "2022-05-01", ...asset }, rights: [right("2017-01-15")], transferDate: "2025-06-01", form });
    const member = of({ ...MEMBER });
    expect(rightThreeYearExceptionVisible(member), "⑤ 3년 경과 예외 카드 — 헐기 전 날짜 뒤에 취득한 권리").toBe(true);
    const m = await calc(member);
    expect({ total: m.total, note: m.predecessorNote }).toEqual({ total: 0, note: true });
    // 원조합원 문구 — 직접 해석의 범위(재건축)와 확인이 필요한 경우(재개발)를 말한다
    const text = m.warnings.find((w) => w.includes(NOTE))!;
    expect(text).toContain("재개발");
    expect(text).toContain("서면-2020-부동산-6134");
    const s = await calc(of({ ...SELF }));
    expect({ total: s.total, note: s.predecessorNote }).toEqual({ total: 0, note: true });
    // 대조 — 일반 취득은 카드가 닫히고 과세
    const general = of({});
    expect(rightThreeYearExceptionVisible(general)).toBe(false);
    expect((await calc(general)).total).toBeGreaterThan(0);
  });

  it("보유기간 · 장기보유특별공제의 취득일은 「취득일」 칸 그대로다(12억 초과)", async () => {
    // 「취득일」(2020-07-01)부터 3년 미만 — 장기보유특별공제 없음. 헐기 전 날짜로 셌다면 표2가 붙는다.
    const a = await calc(calcForm({ asset: SELF, rights: [presale("2021-03-01")], price: "1500000000" }));
    expect(a.lthdRate).toBe(0);
    const b = await calc(calcForm({ asset: { acquisitionDate: PREDECESSOR }, rights: [presale("2021-03-01")], price: "1500000000" }));
    expect(b.lthdRate).toBeGreaterThan(0);
    expect(a.total).toBeGreaterThan(b.total);
  });

  it("「재개발/재건축 APT」(주택 출자 원조합원) 경로와 결론이 같다", async () => {
    const rights = [presale("2021-03-01")];
    const apt = pathForm(
      "redevApt",
      { acquisitionDate: PREDECESSOR, redevNewHouseCompletionDate: COMPLETION, redevApprovalDate: "2017-06-01", actualSalePrice: "800000000", residencePeriodMonthsAsset: "30" },
      { transferDate: "2023-05-01", form: { presaleRights: rights, householdNoPresaleRightsConfirmed: false, isRegulatedArea: false } },
    );
    expect((await calc(apt)).total).toBe((await calc(calcForm({ asset: MEMBER, rights }))).total);
  });

  it("기존주택 원조합원 입주권(§155①)도 헐기 전 날짜가 종전주택 취득일이다 — 확인 필요 없음", async () => {
    const rights = [right("2021-03-01", "original_house")];
    const c = await calc(calcForm({ asset: SELF, rights }));
    expect({ total: c.total, note: c.predecessorNote }).toEqual({ total: 0, note: false });
    expect((await calc(calcForm({ rights }))).total).toBeGreaterThan(0);
  });

  it("상속 입주권 ⑦ · ⑤(상속 권리 1 + 상속 외 권리 1)도 헐기 전 날짜로 판정하고 확인 필요를 낸다(사용자 결정)", async () => {
    // 상속(2021-01-10)은 사용승인 뒤라 「상속개시 당시 보유한 주택」 요건이 선다. 상속 외 분양권(2021-03-01)은 헐기 전 날짜에서만 1년이 지난다.
    const inherited: Obj = { ...right("2021-01-10"), id: "r0", isInherited: true, inheritedDate: "2021-01-10", decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false };
    const rights = [inherited, presale("2021-03-01")];
    const withDate = await calc(calcForm({ asset: SELF, rights }));
    const without = await calc(calcForm({ rights }));
    expect({ total: withDate.total, note: withDate.predecessorNote }).toEqual({ total: 0, note: true });
    expect(without.total).toBeGreaterThan(0);
    // 시료 확인 — 「취득일」 자체가 헐기 전 날짜면 1년 요건을 넘어 비과세다(⑦ 모양이 성립한 시료)
    expect((await calc(calcForm({ asset: { acquisitionDate: PREDECESSOR }, rights }))).total).toBe(0);
  });

  it("판정 메뉴 ⑧ — 권리만 있는 세대도 갈래를 고르고 날짜를 비우면 막는다", () => {
    const f = calcForm({ asset: { ...SELF, sellingHouseExistingAcquisitionDate: "" }, rights: [presale("2021-03-01")] });
    expect(validateStepByIndex(menuForm(f), 2).map((e) => e.field)).toContain("sellingHouseExistingAcquisitionDate");
    expect(blockedFields(f)).toContain("sellingHouseExistingAcquisitionDate");
  });

  it("명부 주택 행이 함께 있어도(2주택 + 1권리) 같은 날짜를 싣는다", () => {
    const f = calcForm({ asset: SELF, rights: [presale("2021-03-01")], houses: [row("h1", { acquisitionDate: "2014-01-01" })] });
    const selling = (body: unknown) => ((body as { houses?: Obj[] }).houses ?? []).find((h) => h.id === "selling");
    expect(selling(buildOneHouseExemptionApiBody(menuForm(f)))).toMatchObject({ selfRebuildHouseAcquisitionDate: PREDECESSOR });
    expect(selling(buildTransferTaxRequestBody(f))).toMatchObject({ selfRebuildHouseAcquisitionDate: PREDECESSOR });
  });
});

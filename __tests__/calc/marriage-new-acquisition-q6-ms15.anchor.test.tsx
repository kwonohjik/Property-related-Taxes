/**
 * @vitest-environment jsdom
 *
 * MHS2612-MS-15 (P-02-b) — 「혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권이 있나요」 새 입력 칸 14지점 anchor.
 * ① ② ③ 폼 · ④ 변환 · ⑤ 위젯 · ⑧ 검증 · ⑫ Zod · ⑭ Route (단건 · 판정 메뉴 · 다건) · 다건 대조 · 인계·전환.
 *
 * 공통 시료: 혼인 2019-06-01 · 양도 2021-03-02 · 양도 주택 취득 2015-03-01 · 조정(강남) · 배우자 쪽 b(2013)·c(2014)가 「예」.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { POST as SURCHARGE_POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { HousesListSection } from "@/app/calc/transfer-tax/steps/step4-sections/HousesListSection";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { collectMultiRosterIssues } from "@/lib/calc/multi-roster-parity";
import { marriageMergeFact } from "@/lib/calc/transfer-tax-api-body-blocks";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { collectStep1Issues } from "@/lib/calc/transfer-tax-validate-step1";
import { collectWithFields } from "@/lib/calc/transfer-tax-validate-field";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { marriageNewAcquisitionUnanswered, marriageWindowQuestionApplies, spouseHoldingQuestionApplies, spouseHoldingUnansweredIndexes } from "@/lib/calc/spouse-holding-scope";
import { householdFactsFormView } from "@/lib/calc/household-facts-view";
import { migratePersistedTransferForm, createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialOneHouseJudgmentForm, normalizeOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { calcForm, runCalc } from "./_one-house-pr11-helpers";
import { makeHouse } from "./one-house-rulings/harness";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const M = "2019-06-01";
const T = "2021-03-02";
const row = (id: string, acquisitionDate: string, over: Partial<HouseEntry> = {}): HouseEntry =>
  makeHouse(id, { acquisitionDate, mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", ...over });
const form = (rows: HouseEntry[], top: Record<string, unknown> = {}): TransferFormData =>
  calcForm({
    acq: "2015-03-01",
    transfer: T,
    top: { marriageDate: M, householdHousingCount: String(rows.length + 1), isRegulatedArea: true, houses: rows, ...top } as never,
  });
const BC = () => [row("b", "2013-01-01"), row("c", "2014-01-01")];
const view = (f: TransferFormData) => householdFactsFormView(f);
const NEW_ACQ_ISSUE = "혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권";
const newAcqIssues = (f: TransferFormData) => collectStep1Issues(f).filter((i) => i.message.includes(NEW_ACQ_ISSUE));

async function capturedBody(f: TransferFormData): Promise<Record<string, unknown>> {
  const cap: { body?: Record<string, unknown> } = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    cap.body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as unknown as Response;
  }));
  try { await callTransferTaxAPI(f); } catch { /* 본문만 본다 */ }
  vi.unstubAllGlobals();
  return cap.body ?? {};
}

describe("⑤ 위젯 (HousesListSection 한 곳)", () => {
  const renderList = (f: TransferFormData, extra: { hideSpouseOwned?: boolean; onChange?: (p: Partial<TransferFormData>) => void } = {}) =>
    render(
      <HousesListSection
        form={f}
        onChange={extra.onChange ?? (() => {})}
        hideSpouseOwned={extra.hideSpouseOwned}
        mergeContext={{ kind: "marriage", mergeDate: M }}
      />,
    );

  it("[W-1] 창이 열리면 선택지 3개 · hint 150자 이하·숫자 없음 · data-field · 「예」를 골라도 남는다", () => {
    const { rerender } = renderList(form(BC()));
    const box = screen.getByTestId("marriage-new-acq");
    expect(box.getAttribute("data-field")).toBe("marriageNewAcquisition");
    for (const k of ["yes", "no", "unknown"]) expect(screen.getByTestId(`marriage-new-acq-${k}`)).toBeTruthy();
    const hint = Array.from(box.querySelectorAll("p")).map((p) => p.textContent ?? "").find((t) => t.includes("이미 처분한 것도 「예」")) ?? "";
    expect(hint.length).toBeGreaterThan(0);
    expect(hint.length).toBeLessThanOrEqual(150);
    expect(hint).toContain("같은 날 먼저 양도하는 주택 포함");
    expect(/\d/.test(hint)).toBe(false);
    rerender(
      <HousesListSection form={form(BC(), { marriageNewAcquisition: "yes" })} onChange={() => {}} mergeContext={{ kind: "marriage", mergeDate: M }} />,
    );
    expect(screen.getByTestId("marriage-new-acq")).toBeTruthy(); // 「예」여도 위젯은 남는다(0-7)
  });

  it("[W-2] 선택하면 onChange가 marriageNewAcquisition patch를 보낸다", () => {
    const onChange = vi.fn();
    renderList(form(BC()), { onChange });
    fireEvent.click(screen.getByTestId("marriage-new-acq-no"));
    expect(onChange).toHaveBeenCalledWith({ marriageNewAcquisition: "no" });
  });

  it("[W-3] 게이트가 닫히면(5년 경과·2주택·1주택 메뉴) 숨는다", () => {
    renderList(form(BC(), { transferDate: "2024-06-01" }));
    expect(screen.queryByTestId("marriage-new-acq")).toBeNull();
    cleanup();
    renderList(form([row("b", "2013-01-01")]));
    expect(screen.queryByTestId("marriage-new-acq")).toBeNull();
    cleanup();
    renderList(form(BC()), { hideSpouseOwned: true });
    expect(screen.queryByTestId("marriage-new-acq")).toBeNull();
    cleanup();
    // 비조정 양도 주택 — 양도일 조정대상지역이 아니면 숨는다(계획 5.4 「비조정」)
    renderList(calcForm({ regionCode: "5115010100", acq: "2015-03-01", transfer: T, top: { marriageDate: M, householdHousingCount: "3", isRegulatedArea: false, houses: BC() } as never }));
    expect(screen.queryByTestId("marriage-new-acq")).toBeNull();
  });

  it("[W-4] 「예」면 배우자 보유 질문(⑤)·⑧은 닫히고 새 취득 질문 술어는 열려 있다(술어 분리)", () => {
    const f = form(BC(), { marriageNewAcquisition: "yes" });
    expect(marriageWindowQuestionApplies(view(f))).toBe(true);
    expect(spouseHoldingQuestionApplies(view(f))).toBe(false);
    expect(spouseHoldingUnansweredIndexes(view(f))).toEqual([]);
    expect(spouseHoldingQuestionApplies(view(form(BC(), { marriageNewAcquisition: "no" })))).toBe(true);
  });

  it("[W-5] NH-14 — 첫 자산이 토지 + 함께 양도 주택(세대 기준 자산)이면 위젯이 보이고 미선택이면 ⑧이 막는다(⑤ = ⑧)", () => {
    const f = form(BC());
    const land = { ...f.assets[0], assetId: "land-1", assetKind: "land" } as TransferFormData["assets"][number];
    const nh = { ...f, assets: [land, f.assets[0]] } as TransferFormData;
    expect(view(nh).assets[0].assetKind).toBe("housing");
    renderList(view(nh));
    expect(screen.getByTestId("marriage-new-acq")).toBeTruthy();
    expect(newAcqIssues(nh)).toHaveLength(1);
  });
});

describe("⑧ 검증", () => {
  it("[V-1] 계산기는 미선택·깨진 값을 막고 field가 marriageNewAcquisition이다 · 「모름」·「예」·「아니오」는 통과", () => {
    expect(marriageNewAcquisitionUnanswered(view(form(BC())))).toBe(true);
    const issues = newAcqIssues(form(BC()));
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain("소득세법 시행령 §167의3⑨");
    expect(issues[0].message).toContain("소득세법 시행령 §167의4⑤");
    // ⑧ 오류 → data-field 이동 연결(S12) — fieldError가 field를 기록한다
    const { result, fieldOf } = collectWithFields(() => collectStep1Issues(form(BC())).filter((i) => i.message.includes(NEW_ACQ_ISSUE)));
    expect(result).toHaveLength(1);
    expect(fieldOf(result[0].message)).toBe("marriageNewAcquisition");
    expect(newAcqIssues(form(BC(), { marriageNewAcquisition: "maybe" as never }))).toHaveLength(1); // 깨진 값 = 미선택(0-16)
    for (const v of ["yes", "no", "unknown"] as const) expect(newAcqIssues(form(BC(), { marriageNewAcquisition: v })), v).toHaveLength(0);
  });

  it("[V-3] 판정 메뉴 ⑧(validateAllSurchargeSteps)은 미응답 폼을 이 칸으로 막지 않는다", () => {
    const j = { ...createInitialOneHouseJudgmentForm(), ...form(BC()) } as OneHouseJudgmentFormData;
    expect(marriageNewAcquisitionUnanswered(view(form(BC())))).toBe(true);
    expect(validateAllSurchargeSteps(j).filter((e) => e.message.includes(NEW_ACQ_ISSUE))).toHaveLength(0);
  });

  it("[V-2] 창이 닫힌 폼은 막지 않는다(5년 경과 · 2주택)", () => {
    expect(newAcqIssues(form(BC(), { transferDate: "2024-06-01" }))).toHaveLength(0);
    expect(newAcqIssues(form([row("b", "2013-01-01")]))).toHaveLength(0);
  });
});

describe("④ 변환 — marriageMergeFact 단일 생산 지점", () => {
  it("[B-1] 응답이 있으면 게이트 없이 싣고, 빈 문자열·깨진 값은 싣지 않는다", () => {
    expect(marriageMergeFact({ marriageDate: M, marriageNewAcquisition: "yes" })).toEqual({
      marriageMerge: { marriageDate: M, newAcquisitionSinceMarriage: "yes" },
    });
    expect(marriageMergeFact({ marriageDate: M, marriageNewAcquisition: "" })).toEqual({ marriageMerge: { marriageDate: M } });
    expect(marriageMergeFact({ marriageDate: M, marriageNewAcquisition: "maybe" })).toEqual({ marriageMerge: { marriageDate: M } });
    expect(marriageMergeFact({ marriageNewAcquisition: "yes" })).toEqual({});
  });

  it("[B-2] 계산기 단건 body — 응답과 같은 날 먼저 양도 행(혼인 뒤 취득)의 취득일을 싣는다 · 양도일 당일·혼인 전 행은 싣지 않는다", async () => {
    const n = (id: string, acq: string) => row(id, acq, { mergeOrigin: "seller_side", spouseHeldAtTransfer: undefined, soldSameDay: true, sameDayTransferOrder: "first" });
    const f = form([...BC(), n("n1", "2020-12-01"), n("n2", T), n("n3", "2019-01-01")], { marriageNewAcquisition: "no" });
    const body = await capturedBody(f);
    expect(body.marriageMerge).toEqual({ marriageDate: M, newAcquisitionSinceMarriage: "no", sameDayPriorAcquisitionDates: ["2020-12-01"] });
  });

  it("[B-3] 다건 payload·판정 메뉴 body도 같은 leaf를 쓴다", () => {
    const f = form(BC(), { marriageNewAcquisition: "unknown" });
    expect((buildPropertyPayload(f) as { marriageMerge?: unknown }).marriageMerge).toEqual({ marriageDate: M, newAcquisitionSinceMarriage: "unknown" });
    const j = { ...createInitialOneHouseJudgmentForm(), ...f } as OneHouseJudgmentFormData;
    expect((buildMultiHouseSurchargeApiBody(j).property as { marriageMerge?: unknown }).marriageMerge).toEqual({ marriageDate: M, newAcquisitionSinceMarriage: "unknown" });
  });
});

describe("① ② ③ 폼 상태", () => {
  it("[S-1] initial `\"\"` · 구 세션(키 없음) 복원도 `\"\"` · 판정 폼도 같은 키를 상속한다", () => {
    expect(createDefaultTransferFormData().marriageNewAcquisition).toBe("");
    const { marriageNewAcquisition: _drop, ...legacy } = createDefaultTransferFormData();
    void _drop;
    expect(migratePersistedTransferForm(legacy as never).marriageNewAcquisition).toBe("");
    expect(createInitialOneHouseJudgmentForm().marriageNewAcquisition).toBe("");
    const { marriageNewAcquisition: _drop2, ...legacyJ } = createInitialOneHouseJudgmentForm();
    void _drop2;
    expect(normalizeOneHouseJudgmentForm(legacyJ as never).marriageNewAcquisition).toBe("");
  });

  it("[S-2] 판정 → 계산기 인계가 키를 넘기고 다른 칸 전환(swap)도 유지한다 — 인계 patch", () => {
    const j = { ...createInitialOneHouseJudgmentForm(), marriageDate: M, marriageNewAcquisition: "no" } as OneHouseJudgmentFormData;
    expect((toTransferFormPatch(j) as { marriageNewAcquisition?: string }).marriageNewAcquisition).toBe("no");
  });
});

describe("⑫ Zod", () => {
  it("[Z-1] marriageMerge의 새 키가 strip되지 않는다 · 잘못된 enum·날짜는 400", () => {
    const base = { propertyType: "housing" } as Record<string, unknown>;
    void base;
    const ok = propertySchema.shape.marriageMerge.safeParse({
      marriageDate: M,
      newAcquisitionSinceMarriage: "unknown",
      sameDayPriorAcquisitionDates: ["2020-12-01"],
    });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data).toEqual({ marriageDate: M, newAcquisitionSinceMarriage: "unknown", sameDayPriorAcquisitionDates: ["2020-12-01"] });
    expect(propertySchema.shape.marriageMerge.safeParse({ marriageDate: M, newAcquisitionSinceMarriage: "maybe" }).success).toBe(false);
    expect(propertySchema.shape.marriageMerge.safeParse({ marriageDate: M, sameDayPriorAcquisitionDates: ["12월 1일"] }).success).toBe(false);
  });
});

describe("⑫⑭ 왕복 — 엔진 결론까지", () => {
  const calcTax = async (f: TransferFormData) => (await runCalc(f)).totalTax as number;
  const statusOf = async (f: TransferFormData) => {
    const r = await runCalc(f);
    expect(r.status, JSON.stringify(r.result)).toBe(200);
    return (r.result?.multiHouseSurchargeDetail as { marriageSubtractionStatus?: { state: string; reasons?: string[]; answerDecides?: boolean } }).marriageSubtractionStatus;
  };

  it("[RT-1] 단건 route — 「예」면 차감 없음(declared_new_acquisition) · 「아니오」면 차감 · 「예」 세액 > 「아니오」 세액", async () => {
    const yes = form(BC(), { marriageNewAcquisition: "yes" });
    const no = form(BC(), { marriageNewAcquisition: "no" });
    expect(await statusOf(yes)).toMatchObject({ state: "closed", reasons: ["declared_new_acquisition"], answerDecides: true });
    expect(await statusOf(no)).toMatchObject({ state: "open" });
    expect(await calcTax(yes)).toBeGreaterThan(await calcTax(no));
  });

  it("[RT-2] 같은 날 먼저 양도한 혼인 뒤 취득 주택 — 응답이 「아니오」여도 닫힘(new_acquisition_in_roster) · 질문은 숨는다", async () => {
    const n = row("n", "2020-12-01", { mergeOrigin: "seller_side", spouseHeldAtTransfer: undefined, soldSameDay: true, sameDayTransferOrder: "first" });
    const f = form([...BC(), n], { marriageNewAcquisition: "no", householdHousingCount: "4" });
    expect(marriageWindowQuestionApplies(view(f))).toBe(false);
    expect(await statusOf(f)).toMatchObject({ state: "closed", reasons: ["new_acquisition_in_roster"] });
    expect(((await runCalc(f)).result?.multiHouseSurchargeEvaluation as { surchargeType?: string }).surchargeType).toBe("multi_house_3plus");
    // 같은 폼 — 판정 메뉴 route도 같은 결론(L04·S05 왕복)
    const j = { ...createInitialOneHouseJudgmentForm(), ...f } as OneHouseJudgmentFormData;
    const res = await SURCHARGE_POST(
      new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
        method: "POST",
        headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(buildMultiHouseSurchargeApiBody(j)),
      }),
    );
    const menu = (await res.json()) as { data: MultiHouseSurchargeJudgmentResponse };
    expect(res.status, JSON.stringify(menu).slice(0, 300)).toBe(200);
    expect(menu.data.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(menu.data.headline!.result.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["new_acquisition_in_roster"] });
    // 같은 폼에서 그 행을 「나중에」로 바꾸면(명부에 남음) 같은 닫힘이지만 출처가 명부 행이다 — 날짜 배열은 싣지 않는다
    expect(marriageMergeFact({ marriageDate: M, houses: [{ ...n, sameDayTransferOrder: "later" }], transferDate: T, primaryKind: "housing" })).toEqual({ marriageMerge: { marriageDate: M } });
  });

  it("[RT-3 G-5c] 혼인 뒤 양도일 당일 취득 행(먼저 양도)은 단서가 아니다 — 질문이 열리고 「아니오」면 차감한다", async () => {
    const z = row("z", T, { mergeOrigin: "seller_side", spouseHeldAtTransfer: undefined, soldSameDay: true, sameDayTransferOrder: "first" });
    const f = form([...BC(), z], { marriageNewAcquisition: "no", householdHousingCount: "4" });
    expect(marriageWindowQuestionApplies(view(f))).toBe(true);
    expect(await statusOf(f)).toMatchObject({ state: "open" });
  });

  it("[RT-4] 판정 메뉴 route — 「예」가 Zod에서 지워지지 않아 엔진 결론이 바뀐다 · 미응답은 막지 않고 확인 필요", async () => {
    const run = async (v: string) => {
      const f = { ...createInitialOneHouseJudgmentForm(), ...form(BC(), { marriageNewAcquisition: v }) } as OneHouseJudgmentFormData;
      const res = await SURCHARGE_POST(
        new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
          method: "POST",
          headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
        }),
      );
      const json = (await res.json()) as { data: MultiHouseSurchargeJudgmentResponse };
      expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
      return json.data.headline!.result;
    };
    expect((await run("yes")).marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["declared_new_acquisition"] });
    expect((await run("no")).marriageSubtractionStatus).toMatchObject({ state: "open" });
    const blank = await run("");
    expect(blank.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["new_acquisition_unanswered"] });
    expect(blank.warnings.some((w) => w.includes("새로 취득한 주택·분양권·입주권이 있는지 확인되지 않아(미응답 또는 모름)"))).toBe(true);
  });

  it("[RT-5] 다건 route(⑭ 두 번째 매핑) — 「예」 세액 > 「아니오」 세액", async () => {
    const total = async (v: string) => {
      const payload = buildPropertyPayload(form(BC(), { marriageNewAcquisition: v })) as Record<string, unknown>;
      const res = await MULTI_POST(
        new NextRequest("http://localhost/api/calc/transfer/multi", {
          method: "POST",
          headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: JSON.stringify({ taxYear: 2021, properties: [{ propertyId: "p1", propertyLabel: "건1", ...payload }] }),
        }),
      );
      const json = await res.json();
      expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
      return (json.data.result?.totalTax ?? json.data.totalTax) as number;
    };
    expect(await total("yes")).toBeGreaterThan(await total("no"));
  });
});

describe("⑭ 다건 route — 같은 날 먼저 양도 단서 날짜 왕복", () => {
  it("[RT-6] 다건 route도 sameDayPriorAcquisitionDates를 단서 행(same_day_prior_transfer)으로 받는다 · 날짜 없는 짝은 열림", async () => {
    const n = row("n", "2020-12-01", { mergeOrigin: "seller_side", spouseHeldAtTransfer: undefined, soldSameDay: true, sameDayTransferOrder: "first" });
    const post = async (f: TransferFormData) => {
      const payload = buildPropertyPayload(f) as Record<string, unknown>;
      const res = await MULTI_POST(
        new NextRequest("http://localhost/api/calc/transfer/multi", {
          method: "POST",
          headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: JSON.stringify({ taxYear: 2021, properties: [{ propertyId: "p1", propertyLabel: "건1", ...payload }] }),
        }),
      );
      const json = await res.json();
      expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
      return JSON.stringify(json);
    };
    const closed = await post(form([...BC(), n], { marriageNewAcquisition: "no", householdHousingCount: "4" }));
    expect(closed).toContain("same_day_prior_transfer");
    expect(closed).toContain("new_acquisition_in_roster");
    expect(await post(form(BC(), { marriageNewAcquisition: "no" }))).not.toContain("same_day_prior_transfer");
  });
});

describe("다건 대조 (multi-roster-parity)", () => {
  const item = (propertyId: string, f: TransferFormData): PropertyItem => ({ propertyId, propertyLabel: propertyId, form: f }) as PropertyItem;
  // 건 i — 혼인 뒤(2020-01-01) 취득해 건 j 양도일(T) 전(2020-12-01)에 양도한 주택
  const earlier = (kind = "housing") => {
    const f = calcForm({ acq: "2020-01-01", transfer: "2020-12-01", asset: { assetKind: kind, addressJibun: "다른 주소 2" } });
    return item("i", f);
  };

  it("[P-1] 건 j가 「아니오」 + 건 i 주택이 혼인 뒤 취득·j 전 양도 → blocking 1건(건 i 지목) · 「예」·「모름」은 모순 아님", () => {
    const j = (v: string) => item("j", form(BC(), { marriageNewAcquisition: v }));
    const issues = collectMultiRosterIssues([j("no"), earlier()]).filter((x) => x.kind === "marriage_new_acquisition_contradiction");
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ blocking: true, propertyId: "j" });
    expect(issues[0].message).toContain('"i"');
    for (const v of ["yes", "unknown", ""]) {
      expect(collectMultiRosterIssues([j(v), earlier()]).filter((x) => x.kind.startsWith("marriage_new_acquisition")), v).toHaveLength(0);
    }
  });

  it("[P-2] 건 i가 분양권 건이면 고지만(non-blocking)", () => {
    const j = item("j", form(BC(), { marriageNewAcquisition: "no" }));
    const issues = collectMultiRosterIssues([j, earlier("presale_right")]).filter((x) => x.kind === "marriage_new_acquisition_right_notice");
    expect(issues).toHaveLength(1);
    expect(issues[0].blocking).toBe(false);
  });

  const hits = (a: PropertyItem[]) => collectMultiRosterIssues(a).filter((x) => x.kind.startsWith("marriage_new_acquisition"));
  const jNo = (top: Record<string, unknown> = {}) => item("j", form(BC(), { marriageNewAcquisition: "no", ...top }));
  const houseI = (acq: string, transfer: string) => item("i", calcForm({ acq, transfer, asset: { addressJibun: "다른 주소 2" } }));

  it("[P-3 음성] 창이 닫힌 건 j · 혼인 전 취득 건 i · j보다 늦게 양도한 건 i · 명부에 적힌 건 i는 막지 않는다", () => {
    // 창 닫힘(5년 경과)
    expect(hits([jNo({ transferDate: "2024-06-01" }), houseI("2020-01-01", "2020-12-01")])).toHaveLength(0);
    // 혼인 전 취득
    expect(hits([jNo(), houseI("2018-01-01", "2020-12-01")])).toHaveLength(0);
    // j보다 늦게 양도
    expect(hits([jNo(), houseI("2020-01-01", "2021-04-01")])).toHaveLength(0);
    // 명부에 적힌 건 i(취득일·주소가 맞는 행) — 혼인 뒤 취득 행은 명부 단서라 창이 닫혀 질문이 없다(`rows.some(rowMatches)` 제외는 그 방어선과 겹치는 이중 방어 — 뮤턴트가 살아남는 동치)
    const i = houseI("2020-01-01", "2020-12-01");
    const listed = row("i-row", "2020-01-01", { mergeOrigin: "seller_side", spouseHeldAtTransfer: undefined, addressJibun: "다른 주소 2" } as never);
    expect(hits([item("j", form([...BC(), listed], { marriageNewAcquisition: "no", householdHousingCount: "4" })), i])).toHaveLength(0);
    // 대조군 — 같은 입력에서 위 조건을 다 만족하면 막는다
    expect(hits([jNo(), i])).toHaveLength(1);
  });

  it("[P-4 같은 날] 건 i가 j와 같은 날 양도하고 j 명부에 없으면 먼저 양도로 보아 막는다 · 문구에 「같은 날」", () => {
    const issues = hits([jNo(), houseI("2020-01-01", T)]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ kind: "marriage_new_acquisition_contradiction", blocking: true, propertyId: "j" });
    expect(issues[0].message).toContain("같은 날 양도한");
  });
});

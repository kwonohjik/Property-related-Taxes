/**
 * anchor: 중과 가산율 완화(소득세법 §104⑧ · 부칙 §14②) × 가산세 — 미납세액과 병기 세액
 *
 *  ① 「가산세 계산하기」 · 기납부세액 칸이 채운 미납세액은 사람이 적은 값이 아니다 — 기납부가 없으면 «자동»(결정세액 전액 미납)이라
 *     지방소득세도 지방 결정세액 전액이 미납이다.
 *  ② 병기 계산은 «낸 세액»을 고정한다 — 직접 입력한 미납세액은 원칙 결정세액에서 낸 세액을 뺀 값이다.
 *  ③ 다건은 완화 여부가 예정신고 가산세만 바꿔도 병기와 고지가 나온다.
 *
 * 기대값은 손계산이다(국세 납부지연 = 법정납부기한이 2027.1.1. 이후면 납부일까지 · 2026년이면 전날까지, 지방 = 국세 기한 + 2개월 다음 날부터 납부일까지, 1일 10만분의 22).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/transfer-tax",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
vi.mock("@/lib/storage/use-auto-save-calculation", () => ({ useAutoSaveCalculation: () => ({ savedId: null }) }));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import TransferTaxCalculator from "@/app/calc/transfer-tax/TransferTaxCalculator";
import { Step6 } from "@/app/calc/transfer-tax/steps/Step6";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, useCalcWizardStore, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { useMultiTransferStore } from "@/lib/stores/multi-transfer-tax-store";
import { withIdentityStdInBody } from "../tax-engine/_helpers/mixed-use-identity-std";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세와 지방의 세율이 갈리는 경로의 안전망(helper 머리 주석)
const localRelief = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig(), () => localRelief.on));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const M = 1_000_000;
const GANGNAM = "1168010600";
const request = (body: string) => new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body });

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(request(JSON.stringify(body)));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const house = (sale: number, acq: number, relief: string, acquisitionDate = "2014-05-01") => ({
  assetKind: "housing", acquisitionDate, fixedAcquisitionPrice: String(acq), actualSalePrice: String(sale), residencePeriodMonthsAsset: "0", noResidenceDeclared: true, surchargeReliefHouse: relief,
});
const land = (sale: number, acq: number, acquisitionDate: string) => ({
  assetKind: "land", landNature: "standalone", acquisitionDate, fixedAcquisitionPrice: String(acq), actualSalePrice: String(sale),
  acquisitionArea: "100", transferArea: "100", addressJibun: "제주시 9-9", regionCode: "5011010100",
});
function form(over: object, assets: J[]): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    bundledSaleMode: "actual", householdNoPresaleRightsConfirmed: true, isOneHousehold: false, householdHousingCount: "0",
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}),
    ...over,
    assets: assets.map((a, i) => ({
      ...makeDefaultAsset(i + 1), noResidenceDeclared: true, acquisitionCause: "purchase", residenceInputMode: "direct", addressJibun: `서울특별시 강남구 역삼동 ${i + 1}`, regionCode: GANGNAM, ...a,
    })),
  } as unknown as TransferFormData;
}
/** 조정대상지역 다주택 세대 — 양도 주택 말고 `n − 1`채 */
const household = (n: number) => ({
  isOneHousehold: true, householdHousingCount: String(n), isRegulatedArea: true,
  houses: Array.from({ length: n - 1 }, (_, i) => ({
    ...createHouseEntry(`h${i + 1}`), acquisitionOrigin: "general", acquisitionDate: "2015-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM,
  })),
});
const single = async (f: TransferFormData) => (await post(SINGLE, buildTransferTaxRequestBody(f))).result;
const bundled = async (f: TransferFormData) => (await post(SINGLE, buildTransferTaxRequestBody(f))).aggregated;
const multi = (taxYear: number, forms: TransferFormData[]) =>
  post(MULTI, {
    taxYear, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
    properties: forms.map((f, i) => ({ ...(buildPropertyPayload(f) as J), propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번` })),
  });
/** 병기 금액의 지방소득세분을 국세 금액의 10%로 보았을 때 붙는 문장 */
const NOTE = "이 금액의 지방소득세 가산세는 입력한 당초 신고세액·기납부세액·미납세액의 지방소득세분을 그 금액의 10%로 보고 계산했습니다 — 확인 필요.";
const reliefNotice = (r: J): string | undefined => r.lawChangeNotices?.find((n: J) => n.id === "surcharge_relief")?.text;

/** 2주택 · 2027-09-15 · 9억/3억 · 무신고 · 2028-06-20 납부 — 원칙 334,510,000 · 완화 244,885,000 · 지방 33,451,000 */
const CASE_A = (relief: string, over: object = {}) =>
  form(
    { transferDate: "2027-09-15", ...household(2), enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2027-11-30", actualPaymentDate: "2028-06-20", ...over },
    [house(900 * M, 300 * M, relief, "2016-08-10")],
  );
/** 3주택 · 2026-10-20(소급) · 15억/7억 · 정상신고 · 2027-12-01 납부 — 원칙 538,260,000 · 완화 378,760,000 · 지방 53,826,000 */
const CASE_B = (relief: string, over: object = {}) =>
  form(
    { transferDate: "2026-10-20", ...household(3), filedFrom2027: relief === "yes" ? "yes" : "", filingDate: "", enablePenalty: true, filingType: "correct", paymentDeadline: "2026-12-31", actualPaymentDate: "2027-12-01", ...over },
    [house(1500 * M, 700 * M, relief, "2015-03-02")],
  );
const manual = (unpaidTax: number) => ({ unpaidTax: String(unpaidTax), unpaidTaxMode: "manual" });
const issuesOf = (f: TransferFormData) => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f));

describe("화면이 채운 미납세액 — 기납부가 없으면 «자동»", () => {
  const store = () => useCalcWizardStore.getState() as J;
  /** 3주택 · 2028-03-10 · 12억/4억 · 납부지연만 */
  const f = (relief: string, over: object = {}) =>
    form(
      { transferDate: "2028-03-10", ...household(3), enablePenalty: true, filingType: "correct", paymentDeadline: "2028-05-31", actualPaymentDate: "2028-12-15", ...over },
      [house(1200 * M, 400 * M, relief)],
    );
  beforeEach(() => {
    useCalcWizardStore.getState().reset();
    useMultiTransferStore.getState().reset();
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_i, init) => SINGLE(request(String(init?.body))));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  /** 「가산세 계산하기」 버튼을 누른 뒤의 저장된 폼 */
  async function pressPenaltyButton(formData: TransferFormData): Promise<TransferFormData> {
    render(<TransferTaxCalculator />);
    act(() => useCalcWizardStore.setState({ formData, result: null, currentStep: 3 } as J));
    fireEvent.click(screen.getByRole("button", { name: "가산세 계산하기" }));
    await waitFor(() => expect(document.body.textContent).toContain("가산세 합계"), { timeout: 30_000 });
    return store().formData;
  }

  it("LI2-11 지방 완화(§103의3⑪) 적용 — 지방 41,863,500 · 지방 납부지연 1,261,765 · 총 479,996,005", async () => {
    // (797,500,000 × 57% − 35,940,000) = 418,635,000의 10% = 41,863,500 · × 0.022% × 137일 = 1,261,765
    localRelief.on = true;
    try {
      const r = await single(f("yes"));
      expect([r.localIncomeTax, r.localIncomePenalty.total, r.totalTax]).toEqual([41_863_500, 1_261_765, 479_996_005]);
    } finally {
      localRelief.on = false;
    }
  });

  it("버튼을 눌러도 지방소득세 납부지연가산세 1,622,315 · 총 492,319,055 그대로다", async () => {
    const before = await single(f("yes"));
    const saved = await pressPenaltyButton(f("yes"));
    expect(saved.unpaidTaxMode).toBe("auto");
    // 화면 — «자동»이 켜지고 결과 카드의 미납세액은 결정세액 전액이다
    expect((screen.getByRole("radio", { name: /^자동/ }) as HTMLInputElement).checked).toBe(true);
    const panel = screen.getByText("가산세 계산 결과").parentElement!.textContent!;
    expect(panel).toContain("미납세액418,635,000");
    expect(collectStepIssues(3, saved)).toEqual([]);
    const after = await single(saved);
    for (const r of [before, after])
      expect([r.localIncomePenalty.delayed.unpaidLocalTax, r.localIncomePenalty.total, r.totalTax]).toEqual([53_826_000, 1_622_315, 492_319_055]);
    // «자동»을 «직접 입력»으로 바꾸면 채워 둔 금액이 보인다
    fireEvent.click(screen.getByRole("radio", { name: /^직접 입력/ }));
    expect(screen.getAllByDisplayValue("418,635,000").length).toBeGreaterThan(0);
  }, 60_000);

  it("다건 — 그 해 기본공제를 먼저 쓴 자산이 있어도 버튼 앞뒤가 같다", async () => {
    const first = form({ transferDate: "2028-01-10" }, [land(300 * M, 200 * M, "2014-05-01")]);
    const before = await multi(2028, [first, f("yes")]);
    const after = await multi(2028, [first, await pressPenaltyButton(f("yes"))]);
    // 기본공제는 먼저 양도한 토지가 쓴다 — 주택 예정신고 세액 8억 × 57% − 35,940,000, 지방 8억 × 72% − 35,940,000의 10%
    expect(after.properties[1].penaltyDetail.delayedPaymentPenalty.unpaidTax).toBe(420_060_000);
    expect(after.properties[1].localIncomePenalty.delayed.unpaidLocalTax).toBe(54_006_000);
    expect(after.totalTax).toBe(before.totalTax);
  }, 60_000);

  it("기납부가 있으면 종전대로 «직접 입력» — 결정세액에서 뺀 값, 지방은 그 금액의 10%", async () => {
    const saved = await pressPenaltyButton(f("yes", { priorPaidTax: "60000000" }));
    expect([saved.unpaidTaxMode, saved.unpaidTax]).toEqual(["manual", "358635000"]);
    expect((await single(saved)).localIncomePenalty.delayed.unpaidLocalTax).toBe(35_863_500);
  }, 60_000);

  it("완납(결정세액 ≤ 기납부)은 종전대로 «직접 입력» 0 — 납부지연가산세가 없다", async () => {
    const saved = await pressPenaltyButton(f("yes", { priorPaidTax: "500000000" }));
    expect([saved.unpaidTaxMode, saved.unpaidTax]).toEqual(["manual", "0"]);
    expect((await single(saved)).totalTax).toBe(418_635_000 + 53_826_000);
  }, 60_000);

  it("기납부세액 칸 — 비우거나 0이면 «자동», 금액이 있으면 «직접 입력»", () => {
    const patchOf = (typed: string, initial: string) => {
      const onChange = vi.fn();
      render(<Step6 form={f("yes", { priorPaidTax: initial })} onChange={onChange} determinedTax={418_635_000} />);
      const input = screen.getByText("기납부세액").closest("div")!.parentElement!.querySelector<HTMLInputElement>("input")!;
      fireEvent.change(input, { target: { value: typed } });
      cleanup();
      return onChange.mock.calls.at(-1)![0];
    };
    expect(patchOf("", "60000000")).toMatchObject({ unpaidTax: "418635000", unpaidTaxMode: "auto" });
    expect(patchOf("60000000", "")).toMatchObject({ unpaidTax: "358635000", unpaidTaxMode: "manual" });
    expect(patchOf("500000000", "")).toMatchObject({ unpaidTax: "0", unpaidTaxMode: "manual" });
  });
});

describe("병기 세액 — 직접 입력한 미납세액은 «낸 세액»을 고정해 다시 구한다", () => {
  const D = { A: { principal: 334_510_000, relief: 345_977_414 }, B: { principal: 538_260_000, relief: 463_661_915 } };
  it("단건 — 전액 미납을 직접 입력해도 «자동»과 같은 병기, 본 세액은 그대로", async () => {
    for (const [f, d] of [[CASE_A, D.A], [CASE_B, D.B]] as const) {
      const [auto, typed, yes] = [await single(f("")), await single(f("", manual(d.principal))), await single(f("yes"))];
      expect(typed.surchargeReliefReference.totalTax).toBe(d.relief);
      expect(yes.totalTax).toBe(d.relief);
      expect(auto.surchargeReliefReference).toEqual(typed.surchargeReliefReference);
      expect(typed.totalTax).toBe(auto.totalTax);
      expect(reliefNotice(typed)).toContain(`총 납부세액 ${d.relief.toLocaleString("ko-KR")}원`);
    }
  });
  it("단건 — 4천만원을 냈으면 완화 결정세액에서도 4천만원을 낸 것이다", async () => {
    const paid = { priorPaidTax: "40000000" };
    // A: 244,885,000 − 40,000,000 = 204,885,000 미납 — 무신고 40,977,000 · 지연 9,150,164 · 지방 가산세 4,097,700 + 635,553
    const a = await single(CASE_A("", { ...paid, ...manual(294_510_000) }));
    expect(a.surchargeReliefReference.totalTax).toBe(333_196_417);
    expect((await single(CASE_A("yes", { ...paid, ...manual(204_885_000) }))).totalTax).toBe(333_196_417);
    // 본 세액은 입력한 미납세액 그대로다
    expect(a.penaltyDetail.delayedPaymentPenalty.unpaidTax).toBe(294_510_000);
    const b = await single(CASE_B("", { ...paid, ...manual(498_260_000) }));
    expect(b.surchargeReliefReference.totalTax).toBe(459_520_129);
  });
  it("단건 — 결정세액보다 많이 적은 미납세액은 초과분이 병기에도 남고, 지방소득세도 전액 미납에 초과분을 더한다", async () => {
    const r = await single(CASE_A("", manual(334_510_000 + 10_000_000)));
    expect(r.penaltyDetail.delayedPaymentPenalty.unpaidTax).toBe(344_510_000);
    // 278,336,000 + 무신고 48,977,000 · 6,690,200 + 254,885,000 × 203일 11,383,164 + 지방 (33,451,000 + 1,000,000) × 141일 1,068,670
    expect(r.surchargeReliefReference.totalTax).toBe(346_455_034);
    // 정상신고 — 전액 미납에서 1원을 더 적어도 병기가 끊기지 않는다. 10%로 본 금액이 아니므로 그 문장도 없다
    const correct = (unpaid: number) => CASE_A("", { filingType: "correct", ...manual(unpaid) });
    for (const [unpaid, total] of [[334_510_000, 290_310_214], [334_510_001, 290_310_214], [334_600_000, 290_314_512]] as const) {
      expect(issuesOf(correct(unpaid))).toEqual([]);
      const s = await single(correct(unpaid));
      expect(s.surchargeReliefReference.totalTax, String(unpaid)).toBe(total);
      expect(reliefNotice(s), String(unpaid)).not.toContain(NOTE);
    }
  });
  it("단건 — 완납(0)이면 병기에도 납부지연가산세가 없다", async () => {
    const r = await single(CASE_A("", { filingType: "correct", ...manual(0) }));
    expect(r.totalTax).toBe(334_510_000 + 33_451_000);
    expect(r.surchargeReliefReference.totalTax).toBe(244_885_000 + 33_451_000);
  });
  it("다건 — 기준은 예정신고 세액이다", async () => {
    const one = await multi(2027, [CASE_A("", manual(334_510_000))]);
    expect(one.surchargeReliefReference.totalTax).toBe(D.A.relief);
    // 먼저 양도한 토지가 기본공제를 쓴다 — 주택 예정신고 세액은 원칙 6억 × 62% − 35,940,000 = 336,060,000
    const first = form({ transferDate: "2027-04-20" }, [land(400 * M, 250 * M, "2015-02-02")]);
    const typed = await multi(2027, [first, CASE_A("", manual(336_060_000))]);
    expect(typed.surchargeReliefReference.totalTax).toBe(373_574_197);
    expect((await multi(2027, [first, CASE_A("yes")])).totalTax).toBe(373_574_197);
    // 4천만원을 냈다 — 완화 예정신고 세액 246,060,000 − 40,000,000
    const paid = await multi(2027, [first, CASE_A("", { priorPaidTax: "40000000", ...manual(296_060_000) })]);
    const paidYes = await multi(2027, [first, CASE_A("yes", { priorPaidTax: "40000000", ...manual(206_060_000) })]);
    expect(paid.surchargeReliefReference.totalTax).toBe(paidYes.totalTax);
  });
  it("다건 — 완화 여부에 답한 다른 자산의 직접 입력 미납세액은 병기에서도 그대로다", async () => {
    const answered = CASE_A("yes", manual(244_885_000));
    const other = (relief: string) => form({ transferDate: "2027-10-20", ...household(2) }, [house(800 * M, 500 * M, relief)]);
    const r = await multi(2027, [answered, other("")]);
    expect(r.surchargeReliefReference.totalTax).toBe((await multi(2027, [answered, other("yes")])).totalTax);
  });
  it("다건 — 답한 자산도 앞선 주택의 완화로 감면 한도(조특법 §133)가 풀려 예정신고 세액이 달라지면 «낸 세액»을 고정한다", async () => {
    // 보상액이 양도가액보다 1원 적다 — 전액 §77이면 영 §167의3①5호로 중과가 빠져(SR1225-60) 완화 병기 자체가 없다. 감면세액은 보상액이 아니라 산출세액 × 15%라 아래 산식은 그대로다.
    const taken = (sale: number) => ({
      transferCause: "public_expropriation", expropriationNoticeDate: "2026-06-01",
      reductions: [{ type: "public_expropriation", expropriationCash: String(sale - 1), expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "" }],
    });
    const first = (relief: string) => form({ transferDate: "2027-03-10", ...household(3) }, [{ ...house(2600 * M, 300 * M, relief), ...taken(2600 * M) }]);
    const LATE = { enablePenalty: true, filingType: "correct", paymentDeadline: "2027-12-31", actualPaymentDate: "2028-06-30" };
    const second = (relief: string, over: object) => form({ transferDate: "2027-10-10", ...household(2), ...LATE, ...over }, [{ ...house(900 * M, 300 * M, relief), ...taken(900 * M) }]);
    // ①의 감면은 완화면 (2,297,500,000 × 55% − 65,940,000) × 15% = 179,652,750 → ②의 남은 한도 20,347,250(원칙이면 0).
    // ②의 예정신고 세액: «아니오» 336,060,000 → 315,712,750, «예» 246,060,000 → 225,712,750. 국세 182일 · 지방 122일(지방 미납 = 국세 미납의 10%).
    // 가산세 밖: 결정세액 + 지방소득세 179,324,500 + 농특세 40,000,000 + 농특세 납부지연 162,940
    const NO = 1_333_745_000 + 179_324_500 + 40_000_000 + 162_940;
    const YES = NO - 90_000_000;
    const cases = [
      ["no", {}, NO + 12_641_138 + 847_373],
      ["no", manual(336_060_000), NO + 12_641_138 + 847_373],
      ["no", manual(286_060_000), NO + 10_639_138 + 713_173], // 5천만원을 냈다
      ["no", manual(346_060_000), NO + 13_041_538 + 874_213], // 1천만원을 더 적었다
      ["no", manual(0), NO], // 완납
      ["yes", manual(246_060_000), YES + 9_037_538 + 605_813],
    ] as const;
    expect(issuesOf(first(""))).toEqual([]);
    for (const [answer, over, total] of cases) {
      const f = second(answer, over);
      expect(issuesOf(f)).toEqual([]);
      const r = await multi(2027, [first(""), f]);
      expect(r.surchargeReliefReference.totalTax, `${answer} ${JSON.stringify(over)}`).toBe(total);
      // 본 세액의 미납세액은 입력한 그대로다
      if ("unpaidTax" in over) expect(r.properties[1].penaltyDetail.delayedPaymentPenalty.unpaidTax).toBe(Number(over.unpaidTax));
    }
    // ①이 완화였던 신고의 총액과 같다
    expect((await multi(2027, [first("yes"), second("no", {})])).totalTax).toBe(cases[0][2]);
  }, 60_000);
  it("함께 양도 — 신고 단위 미납세액", async () => {
    // 명부 기준 2주택 · 두 카드 각 차익 5억 — 과세표준 997,500,000 · 원칙 +20%p 582,510,000 · 완화 +5%p 432,885,000 · 지방 58,251,000
    const f = (relief: string, over: object) =>
      form(
        { transferDate: "2027-06-01", ...household(2), enablePenalty: true, filingType: "correct", paymentDeadline: "2027-08-31", actualPaymentDate: "2028-01-31", ...over },
        [house(1000 * M, 500 * M, relief), house(1000 * M, 500 * M, relief)],
      );
    const full = await bundled(f("", manual(582_510_000)));
    expect(full.determinedTax).toBe(582_510_000);
    // 국세 432,885,000 × 153일 = 14,570,909 · 지방 58,251,000 × 91일 = 1,166,185
    expect(full.surchargeReliefReference.totalTax).toBe(432_885_000 + 58_251_000 + 14_570_909 + 1_166_185);
    // 1억원을 냈다 — 국세 332,885,000 × 153일 = 11,204,909 · 지방 33,288,500 × 91일 = 666,435
    const paid = await bundled(f("", manual(482_510_000)));
    expect(paid.surchargeReliefReference.totalTax).toBe(432_885_000 + 58_251_000 + 11_204_909 + 666_435);
    expect(paid.filingUnitPenaltyDetail.delayedPaymentPenalty.unpaidTax).toBe(482_510_000);
    // 주택 차익 5억 + 토지 차손 1억 — 과세표준 397,500,000 · 원칙 212,560,000 · 완화 152,935,000 · 지방 21,256,000
    // 1천만원을 더 적었다 — 국세 162,935,000 × 153일 = 5,484,392 · 지방 22,256,000 × 91일 = 445,565
    const over = form(
      { transferDate: "2027-06-01", ...household(2), enablePenalty: true, filingType: "correct", paymentDeadline: "2027-08-31", actualPaymentDate: "2028-01-31", ...manual(222_560_000) },
      [house(1000 * M, 500 * M, ""), land(200 * M, 300 * M, "2014-05-01")],
    );
    expect(issuesOf(over)).toEqual([]);
    const r = await bundled(over);
    expect(r.determinedTax).toBe(212_560_000);
    expect(r.surchargeReliefReference.totalTax).toBe(152_935_000 + 21_256_000 + 5_484_392 + 445_565);
  });
  it("함께 양도 — 완화 「예」인 주택이 섞여 본 결과의 지방소득세가 이미 갈려 있어도, 완화가 세액을 바꾸지 않으면 고지가 없다", async () => {
    const f = (acquisitionDate: string, over: object) =>
      form(
        { transferDate: "2027-06-01", ...household(2), enablePenalty: true, filingType: "correct", paymentDeadline: "2027-08-31", actualPaymentDate: "2028-01-31", ...over },
        [house(1000 * M, 500 * M, "yes"), house(1000 * M, 500 * M, "", acquisitionDate)],
      );
    // 답하지 않은 주택이 보유 1년 미만 — 단기세율 70%가 중과보다 크다. 547,310,000 · 지방 62,231,000
    for (const over of [{}, manual(547_310_000), manual(547_310_001), manual(557_310_000), manual(447_310_000), manual(0)]) {
      const r = await bundled(f("2026-12-01", over));
      expect(r.determinedTax).toBe(547_310_000);
      expect([r.surchargeReliefReference, reliefNotice(r)], JSON.stringify(over)).toEqual([undefined, undefined]);
    }
    // 완화가 세액을 바꾸는 신고(원칙 471,620,000 → 432,885,000)는 전액 미납이면 지방 58,251,000 × 91일이다
    for (const over of [{}, manual(471_620_000), manual(471_620_001)])
      expect((await bundled(f("2014-05-01", over))).surchargeReliefReference.totalTax, JSON.stringify(over)).toBe(432_885_000 + 58_251_000 + 14_570_909 + 1_166_185);
  });
  it("같은 주택을 지분으로 나눠 취득 — 첫 지분만 완화 「예」로 답하고 늦게 취득한 지분은 비웠어도, 완화가 세액을 바꾸지 않으면 고지가 없다", async () => {
    const half = { ownershipNumerator: "50", ownershipDenominator: "100", addressJibun: "서울특별시 강남구 역삼동 1" };
    const f = (over: object) =>
      form(
        {
          transferDate: "2027-06-01", ...household(2), assetSplitMode: "fractional", contractTotalPrice: String(2000 * M),
          enablePenalty: true, filingType: "correct", paymentDeadline: "2027-08-31", actualPaymentDate: "2028-01-31", ...over,
        },
        [{ ...house(2000 * M, 500 * M, "yes"), ...half }, { ...house(2000 * M, 500 * M, "", "2026-12-01"), ...half }],
      );
    // 지분마다 차익 7억 5천만원 — 늦게 취득한 지분은 70%(747,500,000 → 523,250,000), 첫 지분은 47%(316,560,000 · 지방 62% 429,060,000). 지방 95,231,000
    // 전액 미납 직접 입력 — 국세 839,810,000 × 153일 = 28,268,004 · 지방 83,981,000 × 91일 = 1,681,299
    for (const over of [manual(839_810_000), manual(839_810_001), manual(849_810_000), manual(739_810_000), manual(0), {}]) {
      expect(issuesOf(f(over))).toEqual([]);
      const r = await bundled(f(over));
      expect([r.determinedTax, r.localIncomeTax]).toEqual([839_810_000, 95_231_000]);
      if ("unpaidTax" in over && over.unpaidTax === "839810000") expect(r.totalTax).toBe(964_990_303);
      expect([r.surchargeReliefReference, reliefNotice(r)], JSON.stringify(over)).toEqual([undefined, undefined]);
    }
  });
  it("겸용 — 합산 미납세액", async () => {
    const mixed = async (surchargeReliefHouse: "yes" | undefined, delayed: object) =>
      (await post(SINGLE, withIdentityStdInBody({
        transferPrice: 5_000 * M, transferDate: "2027-03-01", acquisitionPrice: 300 * M, acquisitionDate: "2009-03-01", expenses: 0,
        useEstimatedAcquisition: false, householdHousingCount: 2, isRegulatedArea: true, wasRegulatedAtAcquisition: false, isUnregistered: false,
        isNonBusinessLand: false, isOneHousehold: false, annualBasicDeductionUsed: 0, residencePeriodMonths: 0, noResidenceDeclared: true, propertyType: "mixed-use-house", reductions: [],
        mixedUse: {
          isMixedUseHouse: true, residentialFloorArea: 60, nonResidentialFloorArea: 40, buildingFootprintArea: 50, totalLandArea: 100,
          landAcquisitionDate: "2009-03-01", buildingAcquisitionDate: "2009-03-01",
          transferStandardPrice: { housingPrice: 300 * M, commercialBuildingPrice: 100 * M, landPricePerSqm: 2 * M },
          acquisitionStandardPrice: { housingPrice: 150 * M, commercialBuildingPrice: 50 * M, landPricePerSqm: M },
          residencePeriodYears: 0, zoneType: "general_residential",
        },
        surchargeReliefHouse,
        delayedPaymentDetails: { paymentDeadline: "2027-05-31", actualPaymentDate: "2027-12-15", ...delayed },
      }))).result;
    const auto = { unpaidTax: 0, unpaidTaxMode: "auto" };
    const [yes, no] = [await mixed("yes", auto), await mixed(undefined, auto)];
    const [P, R] = [no.total.determinedTax, yes.total.determinedTax];
    expect(P).toBeGreaterThan(R);
    const full = await mixed(undefined, { unpaidTax: P, unpaidTaxMode: "manual" });
    expect(full.surchargeReliefReference.totalTax).toBe(yes.total.totalPayable);
    const paid = await mixed(undefined, { unpaidTax: P - 100 * M, unpaidTaxMode: "manual" });
    expect(paid.surchargeReliefReference.totalTax).toBe((await mixed("yes", { unpaidTax: R - 100 * M, unpaidTaxMode: "manual" })).total.totalPayable);
    expect(paid.total.penaltyDetail.delayedPaymentPenalty.unpaidTax).toBe(P - 100 * M);
    expect([reliefNotice(paid)?.endsWith(NOTE), reliefNotice(full)?.includes(NOTE)]).toEqual([true, false]);
    const over = await mixed(undefined, { unpaidTax: P + 1, unpaidTaxMode: "manual" });
    expect(over.surchargeReliefReference.totalTax - full.surchargeReliefReference.totalTax).toBeLessThanOrEqual(1);
    expect(reliefNotice(over)).not.toContain(NOTE);
  });
});

describe("병기 문장 — 지방소득세분을 10%로 본 금액이면 밝힌다", () => {
  it("단건 · 다건 · 함께 양도 — 일부를 낸 신고만", async () => {
    const both = (over: object) =>
      form(
        { transferDate: "2027-06-01", ...household(2), enablePenalty: true, filingType: "correct", paymentDeadline: "2027-08-31", actualPaymentDate: "2028-01-31", ...over },
        [house(1000 * M, 500 * M, ""), house(1000 * M, 500 * M, "")],
      );
    const cases: [string, (over: object) => Promise<J>, number][] = [
      ["단건", (o) => single(CASE_A("", o)), 334_510_000],
      ["다건", (o) => multi(2027, [CASE_A("", o)]), 334_510_000],
      ["함께 양도", (o) => bundled(both(o)), 582_510_000],
    ];
    for (const [name, run, tax] of cases) {
      const paid = await run(manual(tax - 40 * M));
      expect(reliefNotice(paid)?.endsWith(`원입니다. ${NOTE}`), name).toBe(true);
      // 본 세액은 원칙 세율이라 국세와 지방이 갈리지 않는다 — 결과의 가산세 가정에는 이 문장이 없다
      expect(JSON.stringify(paid).split("10%로 보").length, name).toBe(2);
      for (const over of [{}, manual(tax), manual(0)]) expect(reliefNotice(await run(over)), name).not.toContain(NOTE);
    }
  });
  it("지방 납부기한 전에 나머지를 내 지방소득세 가산세가 0원이면 붙지 않는다", async () => {
    const f = (actualPaymentDate: string) => CASE_A("", { filingType: "correct", priorPaidTax: "40000000", ...manual(294_510_000), actualPaymentDate });
    expect(issuesOf(f("2027-12-20"))).toEqual([]);
    // 국세 204,885,000 × 20일 = 901,494 · 지방 기한은 2028-01-31이라 0일
    for (const r of [await single(f("2027-12-20")), await multi(2027, [f("2027-12-20")])]) {
      expect(r.surchargeReliefReference.totalTax).toBe(244_885_000 + 33_451_000 + 901_494);
      expect(reliefNotice(r)).toContain("총 납부세액 279,237,494원입니다.");
      expect(reliefNotice(r)).not.toContain(NOTE);
    }
    // 하루라도 넘기면 지방 가산세가 생긴다 — 20,488,500 × 1일 = 4,507
    const late = await single(f("2028-02-01"));
    expect(late.surchargeReliefReference.totalTax).toBe(244_885_000 + 33_451_000 + 2_839_706 + 4_507);
    expect(reliefNotice(late)?.endsWith(NOTE)).toBe(true);
  });
  it("무신고 — 지방 무신고가산세는 지방 결정세액 전액이 기준이고 납부지연은 0원이면 붙지 않는다", async () => {
    // 3주택 · 14억/5억 — 과세표준 897,500,000 · 원칙 610,260,000 · 완화 430,760,000 · 지방 61,026,000. 6천만원을 냈고 기납부세액 칸은 비웠다
    const f = (relief: string, unpaid: number, over: object = {}) =>
      form(
        { transferDate: "2027-06-10", ...household(3), enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2027-08-31", actualPaymentDate: "2027-10-15", ...manual(unpaid), ...over },
        [house(1400 * M, 500 * M, relief, "2017-04-10")],
      );
    // 무신고 국세 86,152,000 · 지방 12,205,200. 국세 370,760,000 × 45일 = 3,670,524, 지방 기한은 2027-11-01이라 0일
    const NON_FILING = 430_760_000 + 61_026_000 + 86_152_000 + 12_205_200;
    expect(issuesOf(f("", 550_260_000))).toEqual([]);
    for (const r of [await single(f("", 550_260_000)), await multi(2027, [f("", 550_260_000)])]) {
      expect(r.surchargeReliefReference.totalTax).toBe(NON_FILING + 3_670_524);
      expect(reliefNotice(r)).toContain("총 납부세액 593,813,724원입니다.");
      expect(reliefNotice(r)).not.toContain(NOTE);
    }
    // 완화 「예」의 본 결과도 같은 금액이고, 가정 목록에 그 문장이 없다
    const yes = await single(f("yes", 370_760_000));
    expect(yes.totalTax).toBe(NON_FILING + 3_670_524);
    expect(JSON.stringify(yes)).not.toContain("10%로 보");
    // 지방 기한을 하루 넘기면 37,076,000 × 1일 = 8,156(국세 63일 5,138,733) — 10%로 본 금액이 들어간다
    const late = { actualPaymentDate: "2027-11-02" };
    const blankLate = await single(f("", 550_260_000, late));
    expect(blankLate.surchargeReliefReference.totalTax).toBe(NON_FILING + 5_138_733 + 8_156);
    expect(reliefNotice(blankLate)?.endsWith(NOTE)).toBe(true);
    expect(JSON.stringify(await single(f("yes", 370_760_000, late))).split("10%로 보")).toHaveLength(2);
    // 기납부세액 칸에 적었으면 지방 무신고가산세의 기준이 370,760,000의 10%다(국세 74,152,000 · 지방 7,415,200) — 납부지연이 0원이어도 붙는다
    const prior = await single(f("", 550_260_000, { priorPaidTax: "60000000" }));
    expect(prior.surchargeReliefReference.totalTax).toBe(430_760_000 + 61_026_000 + 74_152_000 + 7_415_200 + 3_670_524);
    expect(reliefNotice(prior)?.endsWith(NOTE)).toBe(true);
    // 지방 예정신고기한(2027-11-01) 이내에 기한 후 신고했으면 지방 무신고가산세가 없다 — 기납부세액 칸에 적은 금액도 지방 가산세에 닿지 않는다. 국세 무신고는 50% 감면해 37,076,000
    const inLocalTerm = { priorPaidTax: "60000000", filingDate: "2027-10-15" };
    const yesInTerm = f("yes", 370_760_000, inLocalTerm);
    expect(issuesOf(yesInTerm)).toEqual([]);
    const paidInTerm = await single(yesInTerm);
    expect(paidInTerm.totalTax).toBe(430_760_000 + 61_026_000 + 37_076_000 + 3_670_524);
    expect(JSON.stringify(paidInTerm)).not.toContain("10%로 보");
    // 미납세액 «자동»으로 2028-01-31 납부 — 국세 430,760,000 × 153일 = 14,499,381 · 지방 61,026,000 × 91일 = 1,221,740(지방 결정세액 전액 기준)
    const autoInTerm = await single(f("", 0, { ...inLocalTerm, unpaidTax: "0", unpaidTaxMode: "auto", actualPaymentDate: "2028-01-31" }));
    expect(autoInTerm.surchargeReliefReference.totalTax).toBe(430_760_000 + 61_026_000 + 37_076_000 + 14_499_381 + 1_221_740);
    expect(reliefNotice(autoInTerm)).not.toContain(NOTE);
    // 지방 예정신고기한을 하루 넘겨 신고하면 지방 무신고가산세가 생겨 문장이 붙는다
    expect(JSON.stringify(await single(f("yes", 370_760_000, { ...inLocalTerm, filingDate: "2027-11-02", actualPaymentDate: "2027-11-02" }))).split("10%로 보")).toHaveLength(2);
  });
});

describe("다건 — 완화 여부가 가산세만 바꾸는 신고", () => {
  const NONE = { enablePenalty: true, filingType: "none", penaltyReason: "normal" };
  /** 2주택 주택 차익 3억(2027-02-10) + 토지 차손 4억 — 연간 세액 0. 예정신고 세액은 원칙 152,610,000 · 완화 107,985,000 */
  const withLoss = (relief: string, over: object) => [
    form({ transferDate: "2027-02-10", ...household(2), ...over }, [house(700 * M, 400 * M, relief)]),
    form({ transferDate: "2027-10-10" }, [land(300 * M, 700 * M, "2016-01-05")]),
  ];
  it("차손 통산으로 연간 세액이 0 — 총 33,574,200, 병기 24,649,200과 고지", async () => {
    const r = await multi(2027, withLoss("", NONE));
    // 무신고 20%: 국세 30,522,000 · 지방 15,261,000 × 20% = 3,052,200
    expect([r.determinedTax, r.totalTax]).toEqual([0, 33_574_200]);
    expect(r.surchargeReliefReference).toEqual({ determinedTax: 0, localIncomeTax: 0, totalTax: 24_649_200 });
    expect(reliefNotice(r)).toContain("총 납부세액 24,649,200원");
    expect((await multi(2027, withLoss("yes", NONE))).totalTax).toBe(24_649_200);
  });
  it("전체 누진이 이겨 연간 세액이 같은 신고 — 예정신고 가산세 차이만큼 갈린다", async () => {
    // 2028년 2주택 차익 8천만 + 토지 차익 20억 — 합산 20.775억 × 45% − 65,940,000 = 868,935,000이 양쪽 모두에서 이긴다
    const forms = (relief: string) => [
      form({ transferDate: "2028-04-10", ...household(2), ...NONE }, [house(480 * M, 400 * M, relief)]),
      form({ transferDate: "2028-09-10" }, [land(2300 * M, 300 * M, "2026-01-05")]),
    ];
    const r = await multi(2028, forms(""));
    // 예정신고 세액 원칙 28,340,000 · 완화(+10%p) 20,590,000 — 무신고 20%, 지방은 양쪽 566,800
    expect([r.determinedTax, r.localIncomeTax, r.totalTax]).toEqual([868_935_000, 86_893_500, 868_935_000 + 86_893_500 + 5_668_000 + 566_800]);
    expect(r.surchargeReliefReference).toEqual({ determinedTax: 868_935_000, localIncomeTax: 86_893_500, totalTax: 868_935_000 + 86_893_500 + 4_118_000 + 566_800 });
    expect(reliefNotice(r)?.match(/완화 대상으로 계산하면/g)).toHaveLength(1);
  });
  it("완화해도 세액이 같은 신고는 미납세액을 결정세액보다 많이 적어도 고지와 병기가 없다", async () => {
    const LATE = { enablePenalty: true, filingType: "correct", paymentDeadline: "2027-08-31", actualPaymentDate: "2028-03-31" };
    // 보유 1년 미만 단기세율 70%가 중과보다 크다 — 주택 348,250,000 + 토지 4,290,000 · 지방 35,254,000 · 미납 3억6천만원 × 213일 · 지방 3,600만원 × 151일
    const shortTerm = (relief: string) => [
      form({ transferDate: "2027-06-16", ...household(2), ...LATE, ...manual(360 * M) }, [house(1000 * M, 500 * M, relief, "2026-12-01")]),
      form({ transferDate: "2027-12-05" }, [land(250 * M, 200 * M, "2014-05-01")]),
    ];
    // 주택이 양도차손 — 결정세액 0
    const loss = (relief: string) => [
      form({ transferDate: "2027-06-16", ...household(2), ...LATE, ...manual(50 * M) }, [house(400 * M, 500 * M, relief)]),
      form({ transferDate: "2027-12-05" }, [land(250 * M, 600 * M, "2014-05-01")]),
    ];
    for (const [forms, total] of [[shortTerm, 352_540_000 + 35_254_000 + 16_869_600 + 1_195_920], [loss, 2_343_000 + 166_100]] as const) {
      for (const relief of ["", "yes", "no"]) expect((await multi(2027, forms(relief))).totalTax, relief).toBe(total);
      const blank = await multi(2027, forms(""));
      expect([blank.surchargeReliefReference, reliefNotice(blank)]).toEqual([undefined, undefined]);
    }
    // 함께 양도 — 주택 차익 5억 + 토지 차손 8억
    const sold = await bundled(form({ transferDate: "2027-06-16", ...household(2), ...LATE, ...manual(50 * M) }, [house(1000 * M, 500 * M, ""), land(100 * M, 900 * M, "2014-05-01")]));
    expect([sold.totalTax, sold.surchargeReliefReference, reliefNotice(sold)]).toEqual([2_343_000 + 166_100, undefined, undefined]);
  });
  it("가산세까지 같으면 고지와 병기가 없다", async () => {
    // 정상신고 · 완납 — 가산세 입력은 있으나 어느 쪽이든 0원이다
    const settled = { enablePenalty: true, filingType: "correct", paymentDeadline: "2027-04-30", actualPaymentDate: "2027-12-31", ...manual(0) };
    // 가산세 입력이 없는 신고도 같다
    for (const over of [settled, {}]) {
      const r = await multi(2027, withLoss("", over));
      expect(r.totalTax).toBe(0);
      expect([r.surchargeReliefReference, reliefNotice(r)]).toEqual([undefined, undefined]);
    }
  });
});

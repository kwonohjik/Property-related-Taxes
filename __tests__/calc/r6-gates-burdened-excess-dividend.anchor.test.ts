/**
 * anchor — §58 R-6 차단을 양도세 부담부증여·증여의제 초과배당 화면에도(사용자 결정 2026-12-22 「1번으로 구현해」).
 *
 * 두 화면의 증여세는 증여세 마법사를 거치지 않고 따로 계산된다(부담부증여 `buildBurdenedGiftGiftTax` · 초과배당 정산 2-pass →
 * `calcGiftTax`). 차단이 없어 겹쳐 쌓이지 않는 합산(재산세과-602)·빠진 더 이른 증여가 ⑭를 조용히 0으로 떨어뜨렸다.
 * 증여세 마법사와 같은 판정 함수(`giftDropoutPriorDeductionIssue`)를 엔진과 같은 행 매핑으로 ⑧·⑫에서 부른다.
 *
 * 사실관계: 법규과-2208(부 2003·2011·2016·2018 → 이번 2025) — 2011 ⑦에 2018 합산기간 밖 2003분. 그 회차 납부세액공제는
 * 같은 사실관계를 증여세 마법사 운영 경로로 계산한 값(3차 1,523,000 · 4차 2,257,000 — gift-58-2-dropout-2208.anchor.test.ts).
 * Pre-Do(수정 전 28386cd0b — 두 화면 조사 실측): 부담부증여 ⑧·⑫ 통과 · ⑭ 0 · 결정세액 339,829,412(증여 마법사 333,442,059) ·
 * 초과배당 ⑧·⑫ 통과 · ⑭ 0. ⚠️ 양도세 화면 수치는 mock 세율표 실측값이다(증여세는 세율표를 쓰지 않는다).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { captureBody } from "./_one-house-pr3a-calc-route";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { excessDividendR6InputDates } from "@/lib/calc/gift-deemed-excess-dividend-prior";
import { bgR6PriorInputDates } from "@/lib/calc/transfer-bg-r6-gate";
import { bgR6PriorGiftIssue } from "@/lib/calc/transfer-bg-r6-gate";
import { giftDropoutPriorDeductionIssue } from "@/lib/calc/gift-required-inputs";
import { bgR6InfoFromAsset } from "@/lib/calc/transfer-bg-prior-gifts";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { EstateItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

const K = 1_000;
const CURRENT = "2025-12-11";
const CREDITS: Record<string, string> = { "2016-12-23": "1523000", "2018-11-02": "2257000" };
const NESTED_NEEDLE = "합산 회차(2016-12-23 · 2018-11-02)";
const EARLIER_NEEDLE = "그 ⑤에 포함된 더 이른 증여";

// ── 양도세 부담부증여 ─────────────────────────────────────────────
type BgRow = AssetForm["bgPriorGifts"][number];
const bgRow = (giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number): BgRow => ({
  giftDate,
  giftAmount: String(giftAmount),
  giftTaxPaid: String(computedTax),
  computedTax: String(computedTax),
  giftTaxBase: String(giftTaxBase),
});
const BG_2003 = bgRow("2003-12-26", 112_094 * K, 82_094 * K, 8_209_400);
const BG_REST = [
  bgRow("2011-06-30", 15_230 * K, 97_324 * K, 9_732_400),
  bgRow("2016-12-23", 57_340 * K, 22_570 * K, 2_257_000),
  bgRow("2018-11-02", 58_509 * K, 81_079 * K, 8_107_900),
];
const withCredits = (rows: BgRow[]): BgRow[] =>
  rows.map((r) => (CREDITS[r.giftDate] ? { ...r, roundPriorTaxCredit: CREDITS[r.giftDate] } : r));

const bgAsset = (rows: BgRow[]): AssetForm =>
  ({
    ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2009-03-01",
    ownershipNumerator: "100", ownershipDenominator: "100",
    transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgDonorRelation: "lineal_ascendant_adult",
    bgLendingDepositTotal: "200000000", bgMortgageDebtAmount: "200000000", standardPriceAtTransfer: "1000000000", standardPriceAtAcq: "500000000",
    bgPriorGifts: rows,
  }) as AssetForm;
const bgForm = (asset: AssetForm): TransferFormData =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate: CURRENT, filingDate: "2026-05-31", assets: [asset], houses: [], presaleRights: [], contractTotalPrice: "1000000000", totalTransferExpense: "0",
    householdHousingCount: "2", isOneHousehold: false,
  }) as TransferFormData;
const r6Issues8 = (f: TransferFormData) => {
  const out: { field?: string; message: string }[] = [];
  for (let s = 0; s <= 5; s++) for (const i of collectStepIssues(s, f)) out.push({ field: i.field as string | undefined, message: i.message });
  return out.filter((i) => i.message.includes("부담부증여 증여세 —"));
};
async function route(f: TransferFormData) {
  const body = await captureBody(f);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }));
  const j = (await res.json()) as { error?: unknown; data?: { result?: { transferBurdenedGiftBreakdown?: { giftTax?: { priorGiftCredit?: number } } } } };
  return { body, status: res.status, text: JSON.stringify(j.error ?? ""), credit: j.data?.result?.transferBurdenedGiftBreakdown?.giftTax?.priorGiftCredit };
}

describe("양도세 부담부증여 — 증여세 마법사와 같은 R-6 차단", () => {
  it("2003 행 + 납부세액공제 공란 → ⑧이 「그 회차 납부세액공제」 칸(2016 행)으로 막고 ⑫(route)도 400", async () => {
    const f = bgForm(bgAsset([BG_2003, ...BG_REST]));
    const issues = r6Issues8(f);
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain(NESTED_NEEDLE);
    expect(issues[0].field).toBe("bgPriorGifts.2.roundPriorTaxCredit");
    const r = await route(f);
    expect(r.status).toBe(400);
    expect(r.text).toContain(NESTED_NEEDLE);
  });

  it("2003 행 없음 → ⑧·⑫가 더 이른 증여 입력 요구", async () => {
    const f = bgForm(bgAsset(BG_REST));
    expect(r6Issues8(f)[0]?.message).toContain(EARLIER_NEEDLE);
    const r = await route(f);
    expect(r.status).toBe(400);
    expect(r.text).toContain(EARLIER_NEEDLE);
  });

  it("납부세액공제 입력 → 통과 · 칸은 합산 회차에만 · ④·⑫가 값을 싣고 엔진 ⑭ 6,584,900(재산세과-602)", async () => {
    const asset = bgAsset(withCredits([BG_2003, ...BG_REST]));
    expect(bgR6PriorInputDates(CURRENT, bgR6InfoFromAsset(asset)).roundCreditDates).toEqual(["2016-12-23", "2018-11-02"]);
    const f = bgForm(asset);
    expect(r6Issues8(f)).toEqual([]);
    const r = await route(f);
    expect(r.status).toBe(200);
    const parsed = burdenedGiftInfoSchema.safeParse(r.body.burdenedGiftInfo);
    expect(parsed.success && parsed.data.priorGiftsWithin10Years?.map((p) => p.roundPriorTaxCredit)).toEqual([undefined, undefined, 1_523_000, 2_257_000]);
    expect(r.credit).toBe(6_584_900);
  });

  it("④ 3-state — 공란은 키 없음 · '0'은 0 · 과세가액도 ⑫가 지우지 않는다", async () => {
    const rows = [{ ...BG_REST[0], roundPriorTaxCredit: "", roundGiftTaxableValue: "0" }, { ...BG_REST[1], roundPriorTaxCredit: "0" }];
    const body = await captureBody(bgForm(bgAsset(rows)));
    const parsed = burdenedGiftInfoSchema.safeParse(body.burdenedGiftInfo);
    expect(parsed.success).toBe(true);
    const p = parsed.success ? parsed.data.priorGiftsWithin10Years ?? [] : [];
    expect("roundPriorTaxCredit" in p[0]).toBe(false);
    expect(p[0].roundGiftTaxableValue).toBe(0);
    expect(p[1].roundPriorTaxCredit).toBe(0);
  });

  it("비해당: 겹치지 않는 합산(2011 ⑤ = 그 회차 가액 · 2003 없음)은 종전대로 통과", async () => {
    const rows = BG_REST.map((r) => (r.giftDate === "2011-06-30" ? { ...r, giftTaxBase: String(15_230 * K) } : r));
    const f = bgForm(bgAsset(rows));
    // 역산 공제 0 < 2011 한도 3천만이라 「그 회차 증여세 과세가액」을 묻는다 — 1,523만(앞 회차 가산 없음)을 넣으면 통과
    expect(r6Issues8(f)[0]?.message).toContain("「그 회차 증여세 과세가액」");
    const ok = bgForm(bgAsset(rows.map((r) => (r.giftDate === "2011-06-30" ? { ...r, roundGiftTaxableValue: String(15_230 * K) } : r))));
    expect(r6Issues8(ok)).toEqual([]);
    expect((await route(ok)).status).toBe(200);
  });
});

// ── 증여세 마법사의 부담부증여 호출(증여 API 통과 뒤 양도 API) ─────────────
describe("증여세 마법사 부담부증여 → 양도 API body — 새 ⑫ 게이트가 증여 ⑫와 같은 판정을 하도록 두 칸을 싣는다", () => {
  it("roundPriorTaxCredit·roundGiftTaxableValue가 burdenedGiftInfo 행에 실린다", () => {
    const item = {
      id: "apt-1", category: "real_estate_apartment", name: "아파트", standardPrice: 400_000_000, marketValue: 500_000_000,
      leaseDeposit: 0, mortgageAmount: 200_000_000, assumedDebtForGift: 200_000_000, monthlyRent: 0,
      burdenedGiftTransferTax: {
        acquisitionDate: new Date("2021-01-01"), standardPriceAtAcquisition: 100_000_000, isOneHousehold: false, householdHousingCount: 2,
        isRegulatedArea: false, wasRegulatedAtAcquisition: false, residencePeriodMonths: 0,
      },
    } as EstateItem;
    const priorGifts = [
      { giftDate: "2011-06-30", giftAmount: 15_230 * K, giftTaxPaid: 0, donor: "father", giftTaxBase: 97_324 * K, computedTax: 9_732_400, roundGiftTaxableValue: 127_324 * K, isHeir: true },
      { giftDate: "2016-12-23", giftAmount: 57_340 * K, giftTaxPaid: 0, donor: "father", giftTaxBase: 22_570 * K, computedTax: 2_257_000, roundPriorTaxCredit: 1_523_000, isHeir: true },
    ] as PriorGift[];
    const body = buildGiftBurdenedTransferBody(item, { ...INITIAL_FORM, giftDate: CURRENT, donor: "father", giftItems: [item], priorGifts } as FormState);
    const rows = (body.burdenedGiftInfo as { priorGiftsWithin10Years: Array<Record<string, unknown>> }).priorGiftsWithin10Years;
    expect(rows.map((r) => [r.roundGiftTaxableValue, r.roundPriorTaxCredit])).toEqual([[127_324 * K, undefined], [undefined, 1_523_000]]);
  });

  /**
   * 리뷰 반영(2026-12-22) — 창업자금·가업승계 특례 행은 §47② 일반 합산에 들지 않는다(증여 엔진). 일반 행으로 실으면 양도 ⑫만
   * 2014 일반 회차를 탈락 회차로 읽어 「그 회차 증여세 과세가액」을 요구했다(증여 화면엔 그 칸이 없어 풀 수 없음). 특례 행은 싣지 않는다.
   * §71 감면 농지 회차·㉯도 같은 행 판정을 위해 싣는다.
   */
  it("특례 행은 싣지 않는다 → 양도 ⑫ R-6 통과 · §71 농지 칸은 싣는다", () => {
    const item = {
      id: "apt-1", category: "real_estate_apartment", name: "아파트", standardPrice: 400_000_000, marketValue: 500_000_000,
      leaseDeposit: 0, mortgageAmount: 200_000_000, assumedDebtForGift: 200_000_000, monthlyRent: 0,
      burdenedGiftTransferTax: {
        acquisitionDate: new Date("2021-01-01"), standardPriceAtAcquisition: 100_000_000, isOneHousehold: false, householdHousingCount: 2,
        isRegulatedArea: false, wasRegulatedAtAcquisition: false, residencePeriodMonths: 0,
      },
    } as EstateItem;
    const priorGifts = [
      { giftDate: "2014-03-01", giftAmount: 100_000_000, giftTaxPaid: 0, donor: "father", giftTaxBase: 80_000_000, computedTax: 6_000_000, isHeir: true },
      { giftDate: "2018-01-01", giftAmount: 600_000_000, giftTaxPaid: 0, donor: "father", specialTreatmentType: "startup", priorSpecialTaxPaid: 10_000_000, isHeir: true },
      { giftDate: "2019-01-01", giftAmount: 50_000_000, giftTaxPaid: 0, donor: "father", giftTaxBase: 30_000_000, computedTax: 3_000_000, farmlandReductionApplied: true, farmlandTaxablePortion: 20_000_000, farmlandReductionAmount: 1_000_000, isHeir: true },
    ] as PriorGift[];
    const infoOf = (rows: PriorGift[]) =>
      buildGiftBurdenedTransferBody(item, { ...INITIAL_FORM, giftDate: "2025-06-01", donor: "father", giftItems: [item], priorGifts: rows } as FormState)
        .burdenedGiftInfo as Parameters<typeof bgR6PriorGiftIssue>[1];
    const giftSide = (rows: PriorGift[]) => giftDropoutPriorDeductionIssue("2025-06-01", "father", rows);

    // 특례 + 2014 일반: 증여·양도 모두 통과(수정 전: 양도만 「그 회차 증여세 과세가액」 요구)
    const special = priorGifts.slice(0, 2);
    expect(infoOf(special)?.priorGiftsWithin10Years?.map((r) => r.giftDate)).toEqual(["2014-03-01"]);
    expect([giftSide(special), bgR6PriorGiftIssue("2025-06-01", infoOf(special))]).toEqual([undefined, undefined]);

    // §71 농지 회차 칸이 실려 양도 쪽도 증여 쪽과 같은 판정·같은 문구
    const info = infoOf(priorGifts);
    expect(info?.priorGiftsWithin10Years?.[1]).toMatchObject({ farmlandReductionApplied: true, farmlandTaxablePortion: 20_000_000 });
    expect(burdenedGiftInfoSchema.parse(info).priorGiftsWithin10Years?.[1].farmlandTaxablePortion).toBe(20_000_000);
    expect(bgR6PriorGiftIssue("2025-06-01", info)).toBe(giftSide(priorGifts));
  });
});

// ── 증여의제 초과배당 ────────────────────────────────────────────
type EdForm = typeof INITIAL_DEEMED;
type EdRow = NonNullable<EdForm["edPriorGifts"]>[number];
const edRow = (id: string, giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number): EdRow => ({
  id, giftDate, giftAmount: String(giftAmount), giftTaxBase: String(giftTaxBase), computedTax: String(computedTax), surcharge: "",
});
const ED_2003 = edRow("a", "2003-12-26", 112_094 * K, 82_094 * K, 8_209_400);
const ED_REST = [
  edRow("b", "2011-06-30", 15_230 * K, 97_324 * K, 9_732_400),
  edRow("c", "2016-12-23", 57_340 * K, 22_570 * K, 2_257_000),
  edRow("d", "2018-11-02", 58_509 * K, 81_079 * K, 8_107_900),
];
/** 2025-12-11 초과배당 2억 · 실제 소득세 7천만 · 부 → 성년 자녀 · 정산 */
const edForm = (rows: EdRow[]): EdForm =>
  ({
    ...INITIAL_DEEMED,
    type: "excess_dividend",
    giftDate: CURRENT,
    edShareholders: [
      { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
      { id: "r", role: "related_party", name: "자녀", ownershipRatioPctStr: "50", actualDividendStr: "400000000" },
    ] as EdForm["edShareholders"],
    edDonorRelationship: "lineal_ascendant_adult",
    edSettlementMode: true,
    edActualIncomeTax: "70000000",
    edPriorGifts: rows,
  }) as EdForm;
const edParse = (f: EdForm) => deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));

describe("증여의제 초과배당 — 증여세 마법사와 같은 R-6 차단", () => {
  it("2003 행 + 납부세액공제 공란 → ⑧·⑫ 차단", () => {
    const f = edForm([ED_2003, ...ED_REST]);
    expect(validateDeemedInput(f)).toContain(NESTED_NEEDLE);
    const parsed = edParse(f);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.some((i) => i.message.includes(NESTED_NEEDLE))).toBe(true);
  });

  it("2003 행 없음 → ⑧·⑫가 더 이른 증여 입력 요구", () => {
    const f = edForm(ED_REST);
    expect(validateDeemedInput(f)).toContain(EARLIER_NEEDLE);
    expect(edParse(f).error?.issues.some((i) => i.message.includes(EARLIER_NEEDLE))).toBe(true);
  });

  it("납부세액공제 입력 → 통과 · 칸은 합산 회차에만 · 당초·정산 ⑭ 6,584,900(재산세과-602)", () => {
    const rows = [ED_2003, ...ED_REST].map((r) => (CREDITS[r.giftDate] ? { ...r, roundPriorTaxCredit: CREDITS[r.giftDate] } : r));
    const f = edForm(rows);
    expect(excessDividendR6InputDates(f).roundCreditDates).toEqual(["2016-12-23", "2018-11-02"]);
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = edParse(f);
    expect(parsed.success).toBe(true);
    const result = calcDeemedGift(parsed.data as never);
    if (result.type !== "excess_dividend") throw new Error("type");
    const agg = result.excessDividendDetail!.settlement!.priorAggregation!;
    expect(agg.initialPriorTaxCredit).toBe(6_584_900);
    expect(agg.settlementPriorTaxCredit).toBe(6_584_900);
  });
});

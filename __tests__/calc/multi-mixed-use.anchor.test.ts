/**
 * anchor — 연간 합산(다건)이 겸용주택을 계산한다 (계획서 `docs/00-pm/multi-open-five-blocked-types.plan.md` PR-3 · Q-1 a).
 *
 * 종전: ⑧·⑫가 막았다. 차단만 풀면 2주택 산출세액이 705,060,744 대신 907,435,000이 된다(주택·상가를 나누지 않은 일반 주택 계산).
 * 지금: ⑭가 단건과 같은 입력으로 겸용 엔진을 돌리고 그 결과를 카드로 펼쳐 합산한다(`multi-mixed-use-expansion.ts`).
 * 폼 → ④ → ⑫ → ⑭ → 합산 엔진(시드 세율). 대조는 단건 route와 「함께 양도」 route다.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { checkRealEstateRecalc } from "@/lib/calc/cross-104-5-recalc";
import { MULTI_MIXED_USE_INPUT_REQUIRED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { buildMultiItemPayload } from "@/lib/calc/multi-transfer-tax-api";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { HOUSE, LAND, MIX, MIX_BG, blockedFields, mkForm, type J } from "../api/_helpers/sr1225-mixed-forms";
import { APT, redevForm } from "./_helpers/sr1225-redev-route";

const post = async (handler: typeof POST, url: string, body: unknown) => {
  const res = await handler(
    new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }),
  );
  return { status: res.status, json: (await res.json()) as J };
};
const single = async (f: J) => {
  const r = await post(POST, "/api/calc/transfer", buildTransferTaxRequestBody(f));
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return (r.json.data.result ?? r.json.data.aggregated) as J;
};
const multiBody = (forms: J[], used = 0, top: J = {}, amendment = false) => ({
  taxYear: Number(forms[0].transferDate.slice(0, 4)), annualBasicDeductionUsed: used, ...top,
  properties: forms.map((f, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번`, ...buildMultiItemPayload(f, amendment) })),
});
const multi = async (forms: J[], used = 0, top: J = {}, amendment = false) => {
  const r = await post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", multiBody(forms, used, top, amendment));
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return r.json.data as J;
};
/** 산출 · 결정 · 지방소득세 · 총세액(가산세 포함) — 겸용 단건 결과는 `total` 아래에 있다 */
const money = (r: J) =>
  r.housingPart !== undefined
    ? [r.total.transferTax, r.total.determinedTax ?? r.total.transferTax, r.total.localTax, r.total.totalPayable]
    : [r.calculatedTax, r.determinedTax, r.localIncomeTax, r.totalTax];
const PENALTY = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2026-08-31", actualPaymentDate: "2026-12-31" };
const BG_ANSWERED = { bgDoneeSameHousehold: "no" };

const SAMPLES: [string, J, number][] = [
  ["2주택 중과", mkForm(), 705_060_744],
  ["1주택(12억 초과 안분)", mkForm({ houses: [] }), 153_989_032],
  ["1주택 · 거주 60개월", mkForm({ houses: [], assets: [MIX({ residencePeriodMonthsAsset: "60" })] }), 141_884_960],
  ["배율 초과 토지", mkForm({ assets: [MIX({ mixedUseTotalLandArea: "1200", mixedResidentialLandAreaOverride: "", mixedCommercialLandAreaOverride: "" })] }), 491_760_367],
  ["환산취득가액", mkForm({ assets: [MIX({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "" })] }), 434_469_822],
  ["부담부증여(채무 8억)", mkForm({ assets: [MIX_BG(BG_ANSWERED)] }), 248_997_620],
];

describe("MX-1 연간 합산 1건 = 단건", () => {
  it.each(SAMPLES)("%s — 기본 · 기사용 공제 100만원 · 가산세", async (_n, f, tax) => {
    expect(validateMultiSupportedMode(f)).toBeNull();
    const s = await single(f);
    expect(s.total.transferTax).toBe(tax);
    expect(money(await multi([f]))).toEqual(money(s));
    const used = { ...f, annualBasicDeductionUsed: "1000000" };
    expect(money(await multi([used], 1_000_000))).toEqual(money(await single(used)));
    const late = { ...f, ...PENALTY };
    const lateSingle = await single(late);
    expect(lateSingle.total.totalPayable).toBeGreaterThan(s.total.totalPayable);
    expect(money(await multi([late]))).toEqual(money(lateSingle));
  });
  it("전제 — 일반 시료는 단건 ⑧을 통과한다", () => {
    for (const [name, f] of SAMPLES.slice(0, 5)) expect(blockedFields(f), name).toEqual([]);
  });
});

describe("MX-2 단건 결과의 고지·부담부증여 명세가 빠지지 않는다", () => {
  it.each(SAMPLES)("%s — 단건 겸용 결과의 고지 전부가 합산 결과에 있다", async (_n, f) => {
    const s = await single(f);
    const text = (await multi([f])).warnings.join("\n");
    for (const w of s.warnings as string[]) expect(text).toContain(w);
  });
  it("부담부증여 — 채무 귀속·증여세 명세가 단건과 같다(재배분 모델 아님)", async () => {
    const f = SAMPLES[5][1];
    const s = await single(f);
    expect((await multi([f])).mixedUseBgDetailsByAsset).toEqual({ p1: s.burdenedGift });
    expect(s.burdenedGift.assumedDebtAmount).toBe(800_000_000);
  });
});

describe("MX-3 연간 합산 2건 = 함께 양도(같은 날)", () => {
  const land = LAND({ assetId: "B", fixedAcquisitionPrice: "50000000" });
  it.each(SAMPLES.slice(0, 5))("%s + 차익 5천만원 토지", async (_n, f) => {
    const own = { ...f.assets[0], assetId: "A" };
    const bundled = { ...f, assets: [own, land], contractTotalPrice: "2100000000" };
    const landOnly = mkForm({ houses: [], assets: [land], form: { isOneHousehold: false, householdHousingCount: "0" } });
    expect(money(await multi([f, landOnly]))).toEqual(money(await single(bundled)));
  });
});

describe("MX-3b 일반건물과 겸용주택이 함께 있는 신고(V-4)", () => {
  const gb = (o: J = {}): J => ({
    ...makeDefaultAsset(2), assetId: "B", addressJibun: "서울특별시 강남구 역삼동 77-7", assetKind: "general_building", acquisitionCause: "purchase", acquisitionDate: "2015-03-01", gbBuildingAcquisitionCause: "purchase",
    gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbZoneType: "general_residential", gbTransferLandPricePerSqm: "2000000", gbTransferBuildingValue: "200000000",
    gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "100000000", actualSalePrice: "1000000000", fixedAcquisitionPrice: "600000000", ...o,
  });
  const GBS: [string, J][] = [["기본", gb()], ["배율 초과 토지", gb({ gbBuildingFootprintArea: "10", gbLandArea: "400" })], ["차손", gb({ fixedAcquisitionPrice: "1500000000" })]];
  const gbForm = (a: J) => mkForm({ houses: [], assets: [a], form: { isOneHousehold: false, householdHousingCount: "0" } });
  it.each([SAMPLES[0], SAMPLES[1], SAMPLES[3]].flatMap(([mn, f]) => GBS.map(([gn, g]) => [`${mn} + 일반건물 ${gn}`, f, g] as [string, J, J])))("%s — 함께 양도와 같고 입력 순서와 무관하다", async (_n, f, g) => {
    const bundled = { ...f, assets: [{ ...f.assets[0], assetId: "A" }, g], contractTotalPrice: "3000000000" };
    const r = money(await multi([f, gbForm(g)]));
    expect(r).toEqual(money(await single(bundled)));
    expect(money(await multi([gbForm(g), f]))).toEqual(r);
  });
});

describe("MX-4 섞인 신고 · 다른 날", () => {
  const zero = mkForm({ houses: [], transferDate: "2026-02-10", assets: [LAND()], form: { isOneHousehold: false, householdHousingCount: "0" } });
  it("먼저 판 차익 0원 토지는 기본공제를 쓰지 않는다 — 겸용 단건 세액 그대로", async () => {
    expect(money(await multi([SAMPLES[0][1], zero]))).toEqual(money(await single(SAMPLES[0][1])));
  });
  it("겸용 + 재개발 완공 APT + 일반 주택 — 입력 순서와 무관하고, 건별 양도소득금액이 단건과 같다", async () => {
    const redev = { ...redevForm("2026-09-10", APT, 1) };
    const house = mkForm({ transferDate: "2026-03-10", assets: [HOUSE()] });
    const forms = [SAMPLES[0][1], redev, house];
    const r = await multi(forms);
    expect(money(await multi([house, SAMPLES[0][1], redev]))).toEqual(money(r));
    const incomeOf = (id: string) => r.properties.filter((p: J) => p.propertyId === id || p.propertyId.endsWith(`#${id}`)).reduce((s: number, p: J) => s + p.income, 0);
    const mixed = await single(forms[0]);
    expect(incomeOf("p1")).toBe(mixed.housingPart.incomeAmount + mixed.commercialPart.incomeAmount + (mixed.nonBusinessLandPart?.incomeAmount ?? 0));
    for (const [id, f] of [["p2", redev], ["p3", house]] as const) {
      const s = await single(f);
      expect(incomeOf(id)).toBe(s.taxableGain - s.longTermHoldingDeduction);
    }
  });
});

describe("MX-5 수정신고 — 당초 결정세액과의 차액이 단건과 같다(V-3)", () => {
  it.each([["겸용", SAMPLES[0][1]], ["재개발", redevForm("2026-06-10", APT, 1)]])("%s", async (_n, f) => {
    const a = {
      amendmentMode: true, correctionKind: "amend", originalDeterminedTax: "300000000", originalRuralSurtax: "0", originalLocalDeterminedTax: "30000000",
      applyUnderReportingPenalty: true, underReportingReason: "normal", underReductionMode: "exempt", statutoryFilingDeadline: "2026-08-31", applyLatePaymentPenalty: false,
    };
    const s = await single({ ...f, ...a });
    const amendment = (buildTransferTaxRequestBody({ ...f, ...a }) as J).amendment;
    const m = await multi([f], 0, { amendment }, true);
    expect(m.amendmentDetail.additionalTax).toBe(s.amendmentDetail.additionalTax);
    expect(m.amendmentDetail).toEqual(s.amendmentDetail);
  });
});

describe("MX-6 경계", () => {
  const send = (over: J) => {
    const b = multiBody([SAMPLES[0][1]]) as J;
    return post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", { ...b, properties: [{ ...b.properties[0], ...over }] });
  };
  it.each([["겸용 입력 없이 자산 종류만", { mixedUse: undefined }], ["자산 종류 없이 겸용 입력만", { propertyType: "housing" }]])("직접 API — %s 오면 400", async (_n, over) => {
    const r = await send(over);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain(MULTI_MIXED_USE_INPUT_REQUIRED_MESSAGE);
  });
  it("직접 API — 2022.1.1. 전 양도는 겸용 분리계산 범위 밖이라 400(500이 아니다)", async () => {
    const b = multiBody([{ ...SAMPLES[0][1], transferDate: "2021-06-10" }]);
    const r = await post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", b);
    expect(r.status).toBe(400);
  });
  it("기타자산 합산의 「다시 계산」은 겸용을 계속 막는다 — 단건·다건 이력 모두(Q-3 a)", () => {
    const f = SAMPLES[0][1];
    for (const inputData of [f, { __multiTransfer: true, properties: [{ propertyId: "p1", propertyLabel: "p1", form: f }] }]) {
      const r = checkRealEstateRecalc({ inputData, resultData: { mode: "x" } } as never);
      expect(!r.ok && r.reason).toContain("겸용주택");
    }
  });
});

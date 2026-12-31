/**
 * anchor — 사전증여 행 증여일 상한 ⑧ ↔ ⑫ (RO2612 별건 2, 2026-12-10)
 *
 * 엔진은 사전증여 행의 하한(10년·5년)만 거른다. 그래서 기준일보다 **뒤**인 행도
 *   · 증여세: 상증법 §47② 합산 · §58 공제 · 조특법 §30의5① 후단 특례 누적에
 *   · 상속세: 상증법 §13 가산 · §28 공제에
 * 그대로 들어갔다(아래 「근거」의 엔진 실측). §47②는 「해당 증여일 전 10년 이내」, §13①은 「상속개시일 전」 증여만 더한다
 * (KoreanLaw MCP 실독 — 시행 2026.1.2.). 입력 단계(⑧·⑫)에서 막는다 — 엔진은 바꾸지 않는다.
 *
 * 사용자 결정: 증여세(부담부증여 포함)는 **뒤 날짜만** 차단하고 같은 날은 허용(#4188 같은 날 기록 배제 판정 유지 — 남은 확인 1번은 열어 둠).
 * 상속세는 개시일 **뒤** 차단 · 같은 날은 허용하고 행에 안내(재삼46014-2243·재삼46014-398 — 같은 날 사망 전 증여의 가산 여부는 확인 필요).
 * 증여일이 빈 행은 ⑧에서도 막는다(종전 「⑧ 통과 ↔ ⑫ 형식 400」 모순).
 *
 * ⚠️ 양도세 화면 수치는 mock 세율표 실측값이다.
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
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { refineBgPriorGiftDates } from "@/lib/api/transfer-tax-schema-required-refines";
import { inheritancePriorGiftSameDayNotice } from "@/lib/calc/prior-gift-date-rule";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

const EOK = 100_000_000;
const AFTER_GIFT = (d: string) =>
  `증여일(${d.replace(/-/g, ".")}.)이 이번 증여일보다 뒤입니다. 사전증여는 이번 증여일 전에 받은 증여만 입력합니다(일반 증여 합산 상증법 §47② 「해당 증여일 전」 · 창업자금·가업승계 특례 기록도 이번 증여일 전 증여만 해당) — 증여일을 확인하세요.`;
const AFTER_INH = (d: string) =>
  `증여일(${d.replace(/-/g, ".")}.)이 상속개시일보다 뒤입니다. 상속세 과세가액에 더하는 증여는 상속개시일 전 증여뿐입니다(상증법 §13①) — 증여일을 확인하세요.`;
const EMPTY = "증여일을 입력하세요.";

type Issue = { path: string; message: string };
const zodIssues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }): Issue[] =>
  r.success ? [] : r.error!.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
const dateIssues = (issues: Issue[]) => issues.filter((i) => i.path.endsWith("giftDate"));

// ─────────────────────────────── 증여세 ───────────────────────────────

const cash = (v: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: v }) as EstateItem;
const gPrior = (giftDate: string, extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate, isHeir: false, giftAmount: 1 * EOK, giftTaxBase: 50_000_000, computedTax: 5_000_000, giftTaxPaid: 4_850_000,
  donor: "father", ...extra,
});
const gForm = (priorGifts: PriorGift[], extra: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, giftDate: "2024-06-01", donor: "father", giftItems: [cash(2 * EOK)], priorGifts, priorUsedDeduction: "0", ...extra,
});
const SP = { specialTreatment: "startup", specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65", startupInvestmentCompleted: true } as Partial<FormState>;
const spPrior = (d: string) => gPrior(d, { specialTreatmentType: "startup", giftAmount: 3 * EOK, priorSpecialTaxPaid: 0, giftTaxBase: undefined, computedTax: undefined, giftTaxPaid: 0 });

/** ⑧ 첫 단계 오류 · ⑫ 이슈(JSON 왕복 — 이력 복원·fetch 형태) · 엔진 결정세액 */
function gLayers(f: FormState) {
  const v8 = [0, 1, 2, 3, 4, 5].map((s) => validateStep(s, f)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(f);
  const z = zodIssues(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))));
  return { v8, z, finalTax: calcGiftTax(input).finalTax };
}

describe("근거 — 엔진은 뒤 날짜 행도 합산한다(엔진 불변 · 직접 호출 경로는 그대로)", () => {
  it("증여세: 뒤 날짜 동일인 행이 앞 날짜 행과 같은 세액(§47② 합산 + §58 공제)", () => {
    expect(calcGiftTax(buildGiftTaxInput(gForm([]))).finalTax).toBe(19_400_000);
    expect(calcGiftTax(buildGiftTaxInput(gForm([gPrior("2023-01-01")]))).finalTax).toBe(33_950_000);
    expect(calcGiftTax(buildGiftTaxInput(gForm([gPrior("2025-03-01")]))).finalTax).toBe(33_950_000);
  });
});

describe("증여세 주 건 ⑧ ↔ ⑫ 격자 — 이번 증여일 2024-06-01", () => {
  it.each([
    ["G2 뒤 2025-03-01 부", [gPrior("2025-03-01")], {}, "2025-03-01"],
    ["G4 뒤 2034-07-01 부(10년 밖 미래)", [gPrior("2034-07-01")], {}, "2034-07-01"],
    ["G5 뒤 2025 모(배우자 포함 동일인)", [gPrior("2025-03-01", { donor: "mother" })], {}, "2025-03-01"],
    ["G6 뒤 2025 조부(다른 동일인 · 세액 무관)", [gPrior("2025-03-01", { donor: "grandparent", sameDonorAsCurrent: true })], { priorUsedDeduction: "" }, "2025-03-01"],
    ["G9 창업 특례 + 뒤 2025 창업 특례 행", [spPrior("2025-03-01")], { ...SP, giftItems: [cash(10 * EOK)] }, "2025-03-01"],
  ] as const)("%s → ⑧·⑫ 같은 문구로 차단", (_l, priors, extra, d) => {
    const { v8, z } = gLayers(gForm([...priors], extra as Partial<FormState>));
    expect(v8).toBe(`사전증여 1: ${AFTER_GIFT(d)}`);
    expect(dateIssues(z)).toEqual([{ path: "priorGiftsWithin10Years.0.giftDate", message: AFTER_GIFT(d) }]);
  });

  it.each([
    ["G0 사전증여 없음", [], {}, 19_400_000],
    ["G1 앞 2023-01-01 부", [gPrior("2023-01-01")], {}, 33_950_000],
    // 2024.1.1. 이후 직계존속 합산 행은 「그 회차 혼인·출산 공제액」이 필수라 0(공제 없음)을 채운다 — 세액 불변
    ["G3 같은 날 2024-06-01 부(사용자 결정 2-1 — 허용)", [gPrior("2024-06-01", { roundMarriageBirthDeduction: 0 })], {}, 33_950_000],
    ["G6b 앞 2023 조부(§53 후단)", [gPrior("2023-01-01", { donor: "grandparent", sameDonorAsCurrent: true })], { priorUsedDeduction: "50,000,000" }, undefined],
    ["G7 창업 특례, 사전 없음", [], { ...SP, giftItems: [cash(10 * EOK)] }, 50_000_000],
    ["G8 창업 특례 + 앞 2023 창업 특례 행", [spPrior("2023-01-01")], { ...SP, giftItems: [cash(10 * EOK)] }, 80_000_000],
  ] as const)("%s → 날짜 차단 없음 · 세액 불변", (_l, priors, extra, tax) => {
    const { v8, z, finalTax } = gLayers(gForm([...priors], extra as Partial<FormState>));
    expect(v8).toBeNull();
    expect(dateIssues(z)).toEqual([]);
    if (tax !== undefined) expect(finalTax).toBe(tax);
  });

  it("G6b는 「10년 내 기사용 공제」를 요구한다(형제 안전망 유지) — 뒤 날짜 G6은 그 앞에서 날짜로 막힌다", () => {
    expect(gLayers(gForm([gPrior("2023-01-01", { donor: "grandparent", sameDonorAsCurrent: true })], { priorUsedDeduction: "" })).v8).toMatch(/§53 후단/);
  });

  it("G10 증여일이 빈 행 → ⑧도 막는다(⑫ 형식 검사와 일치)", () => {
    const { v8, z } = gLayers(gForm([gPrior("")]));
    expect(v8).toBe(`사전증여 1: ${EMPTY}`);
    expect(dateIssues(z).map((i) => i.path)).toContain("priorGiftsWithin10Years.0.giftDate");
    expect(dateIssues(z).map((i) => i.message)).toContain(EMPTY);
  });
});

describe("증여세 동시증여 추가 건 — 주 건 증여일로 판정", () => {
  const sub = (priors: PriorGift[], over: Partial<GiftSubFormState> = {}): GiftSubFormState =>
    ({ ...INITIAL_FORM, giftDate: "2023-02-02", donor: "grandparent", giftItems: [cash(EOK)], priorGifts: priors, priorUsedDeduction: "0", ...over }) as GiftSubFormState;
  const form = (s: GiftSubFormState): FormState => ({
    ...INITIAL_FORM, giftDate: "2023-02-02", donor: "sibling", giftItems: [cash(EOK)], simultaneousGiftForms: [s],
  });
  const zod = (f: FormState) => {
    const [base, ...rest] = buildSimultaneousGiftInputs(f);
    return zodIssues(giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify({ ...base, simultaneousGiftForms: rest }))));
  };
  const gpRow = (d: string) => gPrior(d, { donor: "grandparent", sameDonorAsCurrent: true });

  it("뒤 날짜 행 → ⑧ 「동시증여 건 1: 사전증여 1: …」 · ⑫ prefixed 경로", () => {
    // 추가 건 폼에 남은 옛 증여일(2024-01-01)은 쓰지 않는다 — ⑧은 주 건 날짜로 덮어쓰고 ⑫는 같은 날짜를 강제한다
    const f = form(sub([gpRow("2023-03-01")], { giftDate: "2024-01-01" }));
    expect(validateStep(3, f)).toBe(`동시증여 건 1: 사전증여 1: ${AFTER_GIFT("2023-03-01")}`);
    expect(dateIssues(zod(f))).toEqual([
      { path: "simultaneousGiftForms.0.priorGiftsWithin10Years.0.giftDate", message: AFTER_GIFT("2023-03-01") },
    ]);
  });

  it.each(["2023-02-02", "2022-05-02"])("짝: 같은 날·앞 날짜(%s)는 통과", (d) => {
    const f = form(sub([gpRow(d)]));
    expect(validateStep(3, f)).toBeNull();
    expect(dateIssues(zod(f))).toEqual([]);
  });
});

// ─────────────────────────────── 상속세 ───────────────────────────────

const HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", residentNumber: "6001012000000" },
  { id: "c1", relation: "child", name: "자녀1", birthDate: "1990-01-01", residentNumber: "9001011000000" },
] as Heir[];
const iGift = (giftDate: string, extra: Partial<PriorGift> = {}): PriorGift =>
  ({ giftDate, isHeir: true, giftAmount: 5 * EOK, giftTaxBase: 450_000_000, giftTaxPaid: 80_000_000, doneeId: "c1", beneficiaryType: "heir", ...extra }) as PriorGift;
const iInput = (pre: PriorGift[], credit: PriorGift[] = pre, deathDate = "2024-06-01") =>
  ({
    decedentType: "resident", deathDate, estateItems: [{ id: "land", category: "cash", name: "현금", marketValue: 30 * EOK }], debtItems: [],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: pre, heirs: HEIRS,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    deductionInput: { heirs: HEIRS, spouseActualAmount: 3_000_000_000, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: credit, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
/** 이력 복원(JSON 왕복) 형태로 ⑧·⑫ */
function iLayers(inp: InheritanceTaxInput) {
  const json = JSON.parse(JSON.stringify(inp)) as InheritanceTaxInput;
  return { v8: validateInheritanceTaxInput(json), z: zodIssues(inheritanceTaxInputSchema.safeParse(json)), finalTax: calcInheritanceTax(inp).finalTax };
}

describe("근거 — 상속세 엔진은 개시일 뒤 행도 §13 가산·§28 공제한다", () => {
  it("I0 없음 144,045,000 · I2 뒤 2025 자녀 124,645,000 · I4 뒤 2030 비상속인 230,860,000", () => {
    expect(calcInheritanceTax(iInput([])).finalTax).toBe(144_045_000);
    expect(calcInheritanceTax(iInput([iGift("2025-01-01")])).finalTax).toBe(124_645_000);
    expect(calcInheritanceTax(iInput([iGift("2030-01-01", { isHeir: false, doneeId: undefined, beneficiaryType: "legatee" })])).finalTax).toBe(230_860_000);
  });
});

describe("상속세 ⑧ ↔ ⑫ 격자 — 상속개시일 2024-06-01 (JSON 왕복 입력)", () => {
  it.each([
    ["I2 뒤 2025-01-01 자녀", iGift("2025-01-01"), "2025-01-01"],
    ["I4 뒤 2030 비상속인", iGift("2030-01-01", { isHeir: false, doneeId: undefined, beneficiaryType: "legatee" }), "2030-01-01"],
    ["I5 뒤 2025 창업 특례 행", iGift("2025-01-01", { specialTreatmentType: "startup", giftTaxBase: undefined, giftTaxPaid: 0 }), "2025-01-01"],
  ] as const)("%s → ⑧ 「사전증여 1: …」 · ⑫ 두 목록 경로", (_l, g, d) => {
    const { v8, z } = iLayers(iInput([g]));
    expect(v8).toBe(`사전증여 1: ${AFTER_INH(d)}`);
    expect(dateIssues(z)).toEqual([
      { path: "preGiftsWithin10Years.0.giftDate", message: AFTER_INH(d) },
      { path: "creditInput.priorGifts.0.giftDate", message: AFTER_INH(d) },
    ]);
  });

  it("세액공제 목록(creditInput.priorGifts)에만 있어도 ⑧·⑫가 막는다", () => {
    const { v8, z } = iLayers(iInput([], [iGift("2025-01-01")]));
    expect(v8).toBe(`사전증여 1: ${AFTER_INH("2025-01-01")}`);
    expect(dateIssues(z)).toEqual([{ path: "creditInput.priorGifts.0.giftDate", message: AFTER_INH("2025-01-01") }]);
  });

  it.each([
    ["I0 없음", [], 144_045_000],
    ["I1 앞 2020-01-01", [iGift("2020-01-01")], 124_645_000],
    ["I3 같은 날 2024-06-01(사용자 결정 2-2 — 허용)", [iGift("2024-06-01")], 124_645_000],
    ["I5b 앞 2020 창업 특례 행", [iGift("2020-01-01", { specialTreatmentType: "startup", giftTaxBase: undefined, giftTaxPaid: 0 })], 202_245_000],
  ] as const)("%s → 날짜 차단 없음 · 세액 불변", (_l, gifts, tax) => {
    const { v8, z, finalTax } = iLayers(iInput([...gifts]));
    expect(v8).toBeNull();
    expect(dateIssues(z)).toEqual([]);
    expect(finalTax).toBe(tax);
  });

  it("I6 증여일이 빈 행 → ⑧도 막는다(⑫ 형식 검사와 일치)", () => {
    const { v8, z } = iLayers(iInput([iGift("")]));
    expect(v8).toBe(`사전증여 1: ${EMPTY}`);
    expect(dateIssues(z).map((i) => i.path)).toEqual(expect.arrayContaining(["preGiftsWithin10Years.0.giftDate", "creditInput.priorGifts.0.giftDate"]));
    expect(dateIssues(z).map((i) => i.message)).toContain(EMPTY);
  });
});

// ─────────────────────────── 부담부증여(양도세 화면) ───────────────────────────
// 증여세 계산일 = 양도일(소령 §159 · 엔진 transfer-tax-burdened-gift-step.ts `giftDate: rawInput.transferDate`,
// 합산 info는 route가 같은 transferDate를 넘긴다 — bundled-route.ts·general-building-fractional.ts·multi-gb-expansion.ts).

const bgRow = (giftDate: string) => ({ giftDate, giftAmount: "100000000", giftTaxPaid: "4850000", computedTax: "5000000", giftTaxBase: "50000000" });
const bgAsset = (id: number, rows: AssetForm["bgPriorGifts"], over: Record<string, unknown> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(id), addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2009-03-01",
    ownershipNumerator: "100", ownershipDenominator: "100",
    transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgDonorRelation: "lineal_descendant",
    bgLendingDepositTotal: "200000000", bgMortgageDebtAmount: "200000000", standardPriceAtTransfer: "1000000000", standardPriceAtAcq: "500000000",
    bgPriorGifts: rows,
    ...over,
  }) as AssetForm;
const bgForm = (assets: AssetForm[], contractTotalPrice = "1000000000"): TransferFormData =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate: "2024-03-01", filingDate: "2024-05-31", assets, houses: [], presaleRights: [], contractTotalPrice, totalTransferExpense: "0",
    householdHousingCount: "2", isOneHousehold: false,
  }) as TransferFormData;
const bgV8 = (f: TransferFormData) => {
  const out: { field?: string; message: string }[] = [];
  for (let s = 0; s <= 5; s++) for (const i of collectStepIssues(s, f)) out.push({ field: i.field as string | undefined, message: i.message });
  return out.filter((i) => i.message.includes("사전증여"));
};
async function bgZod(f: TransferFormData) {
  const body = await captureBody(f);
  return { body, z: dateIssues(zodIssues(propertySchema.safeParse(body))) };
}
async function bgRoute(f: TransferFormData) {
  const body = await captureBody(f);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }));
  const j = (await res.json()) as { data?: { result?: { transferBurdenedGiftBreakdown?: { giftTax?: { finalTax: number } } } } };
  return { status: res.status, giftTax: j.data?.result?.transferBurdenedGiftBreakdown?.giftTax?.finalTax };
}

describe("부담부증여 단건 — 양도일(= 증여일) 2024-03-01", () => {
  it("뒤 날짜 행 → ⑧ 자산 칸 · ⑫ burdenedGiftInfo 경로 · route 400", async () => {
    const f = bgForm([bgAsset(1, [bgRow("2024-05-01")])]);
    const v8 = bgV8(f);
    expect(v8).toHaveLength(1);
    expect(v8[0].field).toBe("bgPriorGifts.0.giftDate");
    expect(v8[0].message).toMatch(/: 사전증여 #1 — /);
    expect(v8[0].message.endsWith(AFTER_GIFT("2024-05-01"))).toBe(true);
    const { z } = await bgZod(f);
    expect(z).toEqual([{ path: "burdenedGiftInfo.priorGiftsWithin10Years.0.giftDate", message: AFTER_GIFT("2024-05-01") }]);
    expect((await bgRoute(f)).status).toBe(400);
  });

  it.each(["2024-03-01", "2020-01-01"])("짝: 같은 날·앞 날짜(%s)는 ⑧·⑫ 통과 · route 200", async (d) => {
    const f = bgForm([bgAsset(1, [bgRow(d)])]);
    expect(bgV8(f)).toEqual([]);
    expect((await bgZod(f)).z).toEqual([]);
    expect((await bgRoute(f)).status).toBe(200);
  });
});

describe("부담부증여 컴패니언(다른 물건) — 자산마다 ⑧ ↔ 컴패니언·합산 info ⑫", () => {
  it("컴패니언 자산의 뒤 날짜 행 → ⑫ companionAssets[0].burdenedGiftInfo 경로", async () => {
    const f = bgForm([bgAsset(1, []), bgAsset(2, [bgRow("2024-05-01")], { bgLendingDepositTotal: "0", bgMortgageDebtAmount: "0", standardPriceAtTransfer: "600000000", standardPriceAtAcq: "300000000" })], "1600000000");
    const v8 = bgV8(f);
    expect(v8.map((i) => i.field)).toEqual(["bgPriorGifts.0.giftDate"]);
    expect(v8[0].message.endsWith(AFTER_GIFT("2024-05-01"))).toBe(true);
    const { body, z } = await bgZod(f);
    expect(body.companionAssets).toBeDefined();
    expect(z).toEqual([{ path: "companionAssets.0.burdenedGiftInfo.priorGiftsWithin10Years.0.giftDate", message: AFTER_GIFT("2024-05-01") }]);
  });

  it("주 자산의 뒤 날짜 행 → 주 info와 합산 info(burdenedGiftWholeInfo — 주 자산 사전증여를 물려받음) 둘 다", async () => {
    const f = bgForm([bgAsset(1, [bgRow("2024-05-01")]), bgAsset(2, [], { bgLendingDepositTotal: "0", bgMortgageDebtAmount: "0", standardPriceAtTransfer: "600000000", standardPriceAtAcq: "300000000" })], "1600000000");
    expect(bgV8(f).map((i) => i.field)).toEqual(["bgPriorGifts.0.giftDate"]);
    const { body, z } = await bgZod(f);
    expect(body.burdenedGiftWholeInfo).toBeDefined();
    expect(z.map((i) => i.path).sort()).toEqual([
      "burdenedGiftInfo.priorGiftsWithin10Years.0.giftDate",
      "burdenedGiftWholeInfo.priorGiftsWithin10Years.0.giftDate",
    ]);
  });
});

describe("부담부증여 ⑫ 진입점 전수 — 일반건물 지분 카드(generalBuildingShares)", () => {
  // 일반건물 축 B 지분 카드 payload는 픽스처가 커서 진입점 함수를 직접 부른다(propertySchema·propertyItemSchema 모두 refinePropertyRequiredInputs 경유)
  it("지분 카드 burdenedGiftInfo의 뒤 날짜 행 → generalBuildingShares[i] 경로 · 같은 날은 통과", () => {
    const issues: Issue[] = [];
    const ctx = { addIssue: (i: { path: PropertyKey[]; message: string }) => issues.push({ path: i.path.join("."), message: i.message }) } as never;
    const info = (d: string) => ({ priorGiftsWithin10Years: [{ giftDate: d }] });
    refineBgPriorGiftDates({ transferDate: "2024-03-01", generalBuildingShares: [{ burdenedGiftInfo: info("2024-03-01") }, { burdenedGiftInfo: info("2024-03-02") }] }, ctx);
    expect(issues).toEqual([{ path: "generalBuildingShares.1.burdenedGiftInfo.priorGiftsWithin10Years.0.giftDate", message: AFTER_GIFT("2024-03-02") }]);
  });
});

describe("상속세 같은 날 행 안내 — 막지 않고 행에 알린다(사용자 결정 2-2)", () => {
  it("같은 날이면 안내 · 앞 날짜·뒤 날짜·빈 날짜는 안내 없음", () => {
    expect(inheritancePriorGiftSameDayNotice("2024-06-01", "2024-06-01")).toBe(
      "같은 날이면 사망 전에 한 증여일 때만 입력하세요 — 사망이 먼저였다면 그 재산은 상속재산입니다(재삼46014-2243·재삼46014-398). 같은 날 증여의 상속세 과세가액 가산 여부는 확인 필요",
    );
    for (const d of ["2024-05-31", "2024-06-02", ""]) expect(inheritancePriorGiftSameDayNotice(d, "2024-06-01")).toBeNull();
  });
});

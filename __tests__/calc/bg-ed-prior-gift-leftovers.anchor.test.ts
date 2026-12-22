/**
 * anchor — 양도세 부담부증여(BG)·증여의제 초과배당(ED) 사전증여 행의 남은 칸(2026-12-22 별건 검토 ①②③④, 사용자 결정 「전부」).
 *
 * 두 화면의 증여세는 증여세 마법사를 거치지 않고 같은 엔진(`calcGiftTax`)으로 따로 계산된다. 엔진·API는 이미 아래 값을 받지만
 * 화면 행에 칸이 없어 조용히 틀렸다(검토 workflow probe 실측·반박 재실측, 수정 전 1d8035a95):
 *   ① 부과제척기간 만료(§58① 단서) — BG·ED. 가상 ⑦을 넣으면 그 ⑦ 전액 공제(사례 A 44,000,000 과소).
 *   ② 직계존속의 배우자 회차 사망일 — BG·ED. 모 행을 넣으면 합산·공제가 틀림(S1 +9,700,000 등).
 *   ③ BG 안내에 배우자 포함 문구 없음 · BG 「당시 세대생략 할증세액」 칸 없음(S4 1,455,000 과대).
 *   ④ ED 「그 회차 혼인·출산 공제액」 칸 없음 — 앞 회차 혼인 공제 1억이 합산 과세표준에 남음(당초·정산 각 +19,400,000).
 * 기준값은 증여세 마법사와 같은 엔진 입력(행 필드를 직접 실은 경로)이다 — 화면 경로가 그 값과 같아야 한다.
 */
import { describe, expect, it } from "vitest";

import { bgR6InfoFromAsset, toBgPriorGiftsInput, bgPriorRowContext } from "@/lib/calc/transfer-bg-prior-gifts";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { buildBurdenedGiftGiftTax } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";
import type { EstateItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { excessDividendRoundMarriageBirthRequired } from "@/lib/calc/gift-deemed-excess-dividend-prior";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";

const M = 1_000_000;
type BgRow = AssetForm["bgPriorGifts"][number];

const bgAsset = (rows: BgRow[], over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2009-03-01",
    ownershipNumerator: "100", ownershipDenominator: "100",
    transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgDonorRelation: "lineal_ascendant_adult",
    bgLendingDepositTotal: "200000000", bgMortgageDebtAmount: "200000000", standardPriceAtTransfer: "500000000", standardPriceAtAcq: "300000000",
    bgPriorGifts: rows,
    ...over,
  }) as AssetForm;
const bgForm = (asset: AssetForm, transferDate: string): TransferFormData =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate, filingDate: "2026-05-31", assets: [asset], houses: [], presaleRights: [], contractTotalPrice: "500000000", totalTransferExpense: "0",
    householdHousingCount: "2", isOneHousehold: false,
  }) as TransferFormData;
const issues8 = (f: TransferFormData) => {
  const out: { field?: string; message: string }[] = [];
  for (let s = 0; s <= 5; s++) for (const i of collectStepIssues(s, f)) out.push({ field: i.field as string | undefined, message: i.message });
  return out;
};

/** 화면 행 → ④(`bgR6InfoFromAsset`) → ⑫ Zod → 엔진. C·B는 증여재산가액·채무 */
function bgScreenTax(asset: AssetForm, giftDate: string, c: number, b: number, over: Partial<BurdenedGiftInfo> = {}) {
  const r6 = bgR6InfoFromAsset(asset);
  const rows = burdenedGiftInfoSchema.shape.priorGiftsWithin10Years.parse(r6.priorGiftsWithin10Years);
  return bgEngineTax({ ...r6, priorGiftsWithin10Years: rows, ...over }, giftDate, c, b);
}
function bgEngineTax(info: Partial<BurdenedGiftInfo>, giftDate: string, c: number, b: number) {
  return buildBurdenedGiftGiftTax({
    info: { donorRelation: "lineal_ascendant_adult", ...info } as BurdenedGiftInfo,
    giftDate: new Date(giftDate),
    giftValuationMax: c,
    assumedDebtAmount: b,
    gratuitousPortion: c - b,
  })!;
}

describe("BG ③ — 세대생략 「당시 세대생략 할증세액」(상증령 §46의3② 종전 납부 할증과세액)", () => {
  // 이번 조부 → 손자(성년) 2024-06-01 · 사전증여 조모 2020 1억(⑤5천만·⑦500만·할증 150만)
  const row: BgRow = { giftDate: "2020-03-01", giftAmount: "100000000", giftTaxPaid: "6500000", computedTax: "5000000", giftTaxBase: "50000000" };
  const skip = { bgIsGenerationSkip: true } as Partial<AssetForm>;

  it("공란이면 ⑧이 그 칸으로 막는다 · 0은 통과", () => {
    const blank = issues8(bgForm(bgAsset([row], skip), "2024-06-01")).filter((i) => i.field === "bgPriorGifts.0.surcharge");
    expect(blank).toHaveLength(1);
    expect(issues8(bgForm(bgAsset([{ ...row, surcharge: "0" }], skip), "2024-06-01")).filter((i) => i.field === "bgPriorGifts.0.surcharge")).toEqual([]);
  });

  it("입력한 할증세액이 ⑫를 지나 엔진에 닿아 이번 할증에서 빠진다 — 칸 없던 값보다 할증 1,500,000 적음", () => {
    const withSurcharge = bgScreenTax(bgAsset([{ ...row, surcharge: "1500000" }], skip), "2024-06-01", 500 * M, 200 * M);
    const zero = bgScreenTax(bgAsset([{ ...row, surcharge: "0" }], skip), "2024-06-01", 500 * M, 200 * M);
    expect((zero.generationSkipSurcharge ?? 0) - (withSurcharge.generationSkipSurcharge ?? 0)).toBe(1_500_000);
    // 증여세 마법사와 같은 엔진 입력(행에 할증세액 직접)과 같다
    const ref = bgEngineTax(
      { isGenerationSkip: true, priorGiftsWithin10Years: [{ giftDate: "2020-03-01", giftAmount: 100 * M, giftTaxPaid: 6_500_000, computedTax: 5 * M, giftTaxBase: 50 * M, additionalGenerationSkipSurcharge: 1_500_000 }] },
      "2024-06-01", 500 * M, 200 * M,
    );
    expect(withSurcharge.finalTax).toBe(ref.finalTax);
  });

  it("세대생략이 아니면 남은 할증세액 값을 싣지 않는다", () => {
    const rows = toBgPriorGiftsInput([{ ...row, surcharge: "1500000" }], bgPriorRowContext({ bgDonorRelation: "lineal_ascendant_adult", bgIsGenerationSkip: false }));
    expect(rows?.[0]).not.toHaveProperty("additionalGenerationSkipSurcharge");
  });

  it("증여세 마법사 → 양도 body도 할증세액을 싣는다", () => {
    const item = {
      id: "apt-1", category: "real_estate_apartment", name: "아파트", standardPrice: 400 * M, marketValue: 500 * M,
      leaseDeposit: 0, mortgageAmount: 200 * M, assumedDebtForGift: 200 * M, monthlyRent: 0,
      burdenedGiftTransferTax: {
        acquisitionDate: new Date("2021-01-01"), standardPriceAtAcquisition: 100 * M, isOneHousehold: false, householdHousingCount: 2,
        isRegulatedArea: false, wasRegulatedAtAcquisition: false, residencePeriodMonths: 0,
      },
    } as EstateItem;
    const priorGifts = [
      { giftDate: "2020-03-01", giftAmount: 100 * M, giftTaxPaid: 0, donor: "grandparent", giftTaxBase: 50 * M, computedTax: 5 * M, wasGenerationSkip: true, additionalGenerationSkipSurcharge: 1_500_000, isHeir: true },
    ] as PriorGift[];
    const body = buildGiftBurdenedTransferBody(item, { ...INITIAL_FORM, giftDate: "2024-06-01", donor: "grandparent", giftItems: [item], priorGifts } as FormState);
    const rows = (body.burdenedGiftInfo as { priorGiftsWithin10Years: Array<Record<string, unknown>> }).priorGiftsWithin10Years;
    expect(rows[0].additionalGenerationSkipSurcharge).toBe(1_500_000);
  });
});

describe("BG ② — 직계존속의 배우자 회차 「증여자 사망일」", () => {
  // 이번 부 → 성년 자녀 2025-06-01 · 순증여 3억(C 5억·B 2억) · 모 2020-01-01 2억(⑤1.5억·⑦2천만), 모 2022-01-01 사망
  const mother: BgRow = { giftDate: "2020-01-01", giftAmount: "200000000", giftTaxPaid: "20000000", computedTax: "20000000", giftTaxBase: "150000000" };

  it("[S1] 사망일 표시 + 기사용 공제 5천만 → 증여세 마법사와 같은 값(모 회차 합산 제외)", () => {
    const asset = bgAsset([{ ...mother, donorDeceasedDate: "2022-01-01" }], { bgPriorUsedDeduction: "50000000" });
    const screen = bgScreenTax(asset, "2025-06-01", 500 * M, 200 * M, { priorUsedDeduction: 50 * M });
    const ref = bgEngineTax(
      { priorUsedDeduction: 50 * M, priorGiftsWithin10Years: [{ giftDate: "2020-01-01", giftAmount: 200 * M, giftTaxPaid: 20 * M, computedTax: 20 * M, giftTaxBase: 150 * M, donorDeceasedDate: "2022-01-01" }] },
      "2025-06-01", 500 * M, 200 * M,
    );
    expect(screen.finalTax).toBe(ref.finalTax);
    expect(screen.finalTax).toBe(48_500_000);
    // 표시 없이 넣으면(종전 유일 경로) 58,200,000 — 9,700,000 과대
    expect(bgScreenTax(bgAsset([mother]), "2025-06-01", 500 * M, 200 * M).finalTax).toBe(58_200_000);
  });

  it("[S2] 사망한 모 회차를 합산한 부 회차 — 곱셈 안분(서일46014-11750)으로 54,966,667", () => {
    const father: BgRow = { giftDate: "2023-01-01", giftAmount: "100000000", giftTaxPaid: "20000000", computedTax: "40000000", giftTaxBase: "250000000", roundPriorTaxCredit: "20000000" };
    const asset = bgAsset([{ ...mother, donorDeceasedDate: "2024-01-01" }, father], { bgPriorUsedDeduction: "50000000" });
    expect(bgScreenTax(asset, "2025-06-01", 500 * M, 200 * M, { priorUsedDeduction: 50 * M }).finalTax).toBe(54_966_667);
  });

  it("⑧ — 사망일 칸이 비었으면 막고, 사망 회차가 있는데 기사용 공제가 공란이면 그 칸으로 막는다", () => {
    const blankDate = issues8(bgForm(bgAsset([{ ...mother, donorDeceasedDate: "" }]), "2025-06-01"));
    expect(blankDate.some((i) => i.field === "bgPriorGifts.0.donorDeceasedDate")).toBe(true);
    const noUsed = issues8(bgForm(bgAsset([{ ...mother, donorDeceasedDate: "2022-01-01" }]), "2025-06-01"));
    expect(noUsed.some((i) => i.field === "bgPriorUsedDeduction" && i.message.includes("증여자 사망"))).toBe(true);
    const ok = issues8(bgForm(bgAsset([{ ...mother, donorDeceasedDate: "2022-01-01" }], { bgPriorUsedDeduction: "50000000" }), "2025-06-01"));
    expect(ok.filter((i) => i.field?.startsWith("bgPrior"))).toEqual([]);
  });

  it("관계가 직계존속이 아니면 남은 사망일 값을 싣지 않는다", () => {
    const rows = toBgPriorGiftsInput([{ ...mother, donorDeceasedDate: "2022-01-01" }], bgPriorRowContext({ bgDonorRelation: "spouse", bgIsGenerationSkip: false }));
    expect(rows?.[0]).not.toHaveProperty("donorDeceasedDate");
  });
});

describe("BG ① — 「증여세 부과제척기간 만료」", () => {
  // 2011-05-10 3억(⑤2.7억·⑦4,400만) 무신고 만료 · 이번 2020-03-15 C 8억·B 3억(기한 후)
  const row: BgRow = { giftDate: "2011-05-10", giftAmount: "300000000", giftTaxPaid: "0", computedTax: "44000000", giftTaxBase: "270000000" };
  it("표시하면 ⑫를 지나 공제 0 — 결정세액 165,000,000(표시 없으면 121,000,000)", () => {
    const late = { isFiledOnTime: false } as Partial<BurdenedGiftInfo>;
    expect(bgScreenTax(bgAsset([{ ...row, giftTaxTimeBarred: true }]), "2020-03-15", 800 * M, 300 * M, late).finalTax).toBe(165_000_000);
    expect(bgScreenTax(bgAsset([row]), "2020-03-15", 800 * M, 300 * M, late).finalTax).toBe(121_000_000);
  });
});

// ── 증여의제 초과배당 ────────────────────────────────────────────
type EdForm = typeof INITIAL_DEEMED;
type EdRow = NonNullable<EdForm["edPriorGifts"]>[number];
const edForm = (rows: EdRow[], over: Partial<EdForm> = {}): EdForm =>
  ({
    ...INITIAL_DEEMED,
    type: "excess_dividend",
    giftDate: "2025-06-30",
    edShareholders: [
      { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
      { id: "r", role: "related_party", name: "자녀", ownershipRatioPctStr: "50", actualDividendStr: "240000000" },
    ] as EdForm["edShareholders"],
    edDonorRelationship: "lineal_ascendant_adult",
    edSettlementMode: true,
    edActualIncomeTax: "15000000",
    edPriorGifts: rows,
    ...over,
  }) as EdForm;
const edRun = (f: EdForm) => {
  expect(validateDeemedInput(f)).toBeNull();
  const parsed = deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
  expect(parsed.success).toBe(true);
  const result = calcDeemedGift(parsed.data as never);
  if (result.type !== "excess_dividend") throw new Error("type");
  return result.excessDividendDetail!.settlement!;
};

describe("ED ④ — 「그 회차 혼인·출산 공제액」(부표 3 ⑨ 재차감)", () => {
  // 2024-05-01 부 2억(⑤5천만 = 2억 − 5천만 − 혼인 1억 · ⑦500만)
  const row: EdRow = { id: "a", giftDate: "2024-05-01", giftAmount: "200000000", giftTaxBase: "50000000", computedTax: "5000000", surcharge: "" };

  it("칸이 열리고 공란이면 ⑧이 막는다", () => {
    expect(excessDividendRoundMarriageBirthRequired(edForm([row]), row)).toBe(true);
    expect(validateDeemedInput(edForm([row]))).toContain("혼인·출산");
  });

  it("1억 입력 → 정산 15,520,000(증여세 마법사와 같은 재차감 — 수정 전 34,920,000) · 당초·정산 모두 19,400,000 낮아짐", () => {
    const s = edRun(edForm([{ ...row, roundMarriageBirthDeduction: "100000000" }]));
    const zero = edRun(edForm([{ ...row, roundMarriageBirthDeduction: "0" }]));
    expect([s.settlementGiftTax, zero.settlementGiftTax]).toEqual([15_520_000, 34_920_000]);
    expect(zero.initialGiftTax - s.initialGiftTax).toBe(19_400_000);
  });

  it("2024 전 회차·직계존속 아닌 관계는 칸이 없다", () => {
    expect(excessDividendRoundMarriageBirthRequired(edForm([row]), { ...row, giftDate: "2023-12-31" })).toBe(false);
    expect(excessDividendRoundMarriageBirthRequired(edForm([row], { edDonorRelationship: "other_relative" } as Partial<EdForm>), row)).toBe(false);
  });

  /** 반박 검토 — ⑫는 화면 ④를 거치지 않은 요청도 받는다. ⑧과 같은 술어(`excessDividendRoundMarriageBirthIssue`)로 막는다 */
  const body = (f: EdForm, patch: (rows: Array<Record<string, unknown>>) => void) => {
    const input = JSON.parse(JSON.stringify(buildDeemedGiftInput(f))) as { giftTaxContext: { priorGifts: Array<Record<string, unknown>> } };
    patch(input.giftTaxContext.priorGifts);
    return deemedGiftInputSchema.safeParse(input);
  };
  const mbIssue = (r: ReturnType<typeof body>) => r.error?.issues.find((i) => i.path.join(".").endsWith("roundMarriageBirthDeduction"))?.message;

  it("⑫ — 필수 행 공란 · 2024 전 회차의 값 · 합계 1억 초과를 막는다", () => {
    const f = edForm([{ ...row, roundMarriageBirthDeduction: "100000000" }]);
    expect(body(f, () => {}).success).toBe(true);
    expect(mbIssue(body(f, (rows) => delete rows[0].roundMarriageBirthDeduction))).toContain("혼인·출산 증여재산공제액을 입력하세요");
    expect(mbIssue(body(edForm([{ ...row, giftDate: "2023-05-01" }]), (rows) => (rows[0].roundMarriageBirthDeduction = 100 * M)))).toContain("2024.1.1. 전");
    const two = edForm([
      { ...row, roundMarriageBirthDeduction: "100000000" },
      { ...row, id: "b", giftDate: "2024-08-01", roundMarriageBirthDeduction: "100000000" },
    ]);
    expect(mbIssue(body(two, () => {}))).toContain("통산 한도 1억원");
  });

  it("⑧ — 합계 1억 초과를 막는다(증여세 마법사·부담부증여와 같다)", () => {
    const two = edForm([
      { ...row, roundMarriageBirthDeduction: "100000000" },
      { ...row, id: "b", giftDate: "2024-08-01", roundMarriageBirthDeduction: "100000000" },
    ]);
    expect(validateDeemedInput(two)).toContain("통산 한도 1억원");
  });
});

describe("BG — 사망 표시 회차는 「그 회차 혼인·출산 공제액」을 요구하지 않는다(엔진이 읽지 않음 — 증여세 마법사와 같다)", () => {
  const mother2024: BgRow = { giftDate: "2024-03-01", giftAmount: "200000000", giftTaxPaid: "10000000", computedTax: "10000000", giftTaxBase: "100000000" };
  it("사망일 2024-12-01(이번 증여 2025-06-01 전) → 혼인·출산 칸 요구 없음 · 값 > 0이면 쓰이지 않는 값으로 막음", () => {
    const asset = (r: BgRow) => bgAsset([r], { bgPriorUsedDeduction: "50000000" });
    const mb = (r: BgRow) => issues8(bgForm(asset(r), "2025-06-01")).filter((i) => i.field === "bgPriorGifts.0.roundMarriageBirthDeduction");
    expect(mb({ ...mother2024, donorDeceasedDate: "2024-12-01" })).toEqual([]);
    expect(mb({ ...mother2024, donorDeceasedDate: "2024-12-01", roundMarriageBirthDeduction: "100000000" })[0]?.message).toContain("사망해 합산에서 빠지므로");
    expect(mb(mother2024)).toHaveLength(1); // 사망 표시가 없으면 종전대로 필수
  });
});

describe("ED ①② — 증여자 사망일·부과제척기간 만료가 ⑫를 지나 엔진에 닿는다", () => {
  const mother: EdRow = { id: "m", giftDate: "2020-01-01", giftAmount: "200000000", giftTaxBase: "150000000", computedTax: "20000000", surcharge: "" };

  it("사망 표시 + 기적용 공제 → 모 회차 합산 제외(수정 전에는 합산)", () => {
    expect(validateDeemedInput(edForm([{ ...mother, donorDeceasedDate: "2022-01-01" }]))).toContain("증여자 사망");
    const f = edForm([{ ...mother, donorDeceasedDate: "2022-01-01" }], { edPriorDeductionApplied: "50000000" } as Partial<EdForm>);
    const deceased = edRun(f);
    const plain = edRun(edForm([mother], { edPriorDeductionApplied: "0" } as Partial<EdForm>));
    expect(deceased.priorAggregation?.priorGiftValue ?? 0).toBe(0);
    expect(plain.priorAggregation?.priorGiftValue).toBe(200 * M);
  });

  it("만료 표시 → §58 공제 0(합산은 유지)", () => {
    const barred = edRun(edForm([{ ...mother, giftTaxTimeBarred: true }]));
    expect(barred.priorAggregation?.priorGiftValue).toBe(200 * M);
    expect(barred.priorAggregation?.initialPriorTaxCredit).toBe(0);
    expect(edRun(edForm([mother])).priorAggregation?.initialPriorTaxCredit).toBeGreaterThan(0);
  });
});

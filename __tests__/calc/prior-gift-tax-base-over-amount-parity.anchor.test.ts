/**
 * anchor — 상속세 사전증여 행 과세표준 > 증여재산가액 차단 ⑧ ↔ ⑫ (RO2612 별건 3 사용자 결정 3-2, 2026-12-10)
 *
 * 행 giftTaxBase는 상증법 §28② 「가산한 증여재산의 과세표준」(그 회차분)이다. 서면인터넷방문상담4팀-916(2004.6.22.)
 * 「…증여재산공제가 적용되지 아니한 경우에는 가산한 증여재산의 가액에 의하는 것」 — 그 회차분은 가액을 넘지 못한다.
 * 넘으면 앞 회차를 합산한 신고서 ⑤(수정 전 이력 불러오기가 넣던 값)다. 엔진은 그 값을 그대로 §28② 한도·§19① E항·§24 3호·
 * 배부에 쓰므로 입력 단계(⑧·⑫)에서 같은 술어(`lib/calc/prior-gift-tax-base-rule.ts`)·같은 문구로 막는다. 엔진 불변.
 *
 * Pre-Do(수정 전 — 이 브랜치 eb264cfec, 술어 배선 전 실측): 아래 차단 격자 전부 ⑧ null·⑫ giftTaxBase 이슈 0건으로
 * 조용히 계산됐다(H2o 합산 ⑤ 행 토지 20억 결정세액 12,610,000 — 그 회차분 300,000,000이면 19,622,049).
 *
 * 범위 밖(통과): 영리법인 행(이력 asCorporate가 합산 ⑤를 넣는다 — 별건)·과세표준 빈 행·같음.
 * 조특법 특례 행은 2026-12-14 사용자 결정으로 막는다(과세표준 직접 입력 모드가 특례 행에도 열려 있음 — 아래 「특례 행」 블록).
 * 정상 입력을 막지 않는지: 수정 후 이력 불러오기 행(H2o·부담부증여 X2)은 모두 가액 이하라 통과. §71 감면 농지 이력은 2026-12-25부터
 * 상속 후보에서 빠지므로(N-04) 제외 문구대로 직접 입력한 행으로 본다.
 */
import { describe, it, expect } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { inheritancePriorGiftTaxBaseIssue } from "@/lib/calc/prior-gift-tax-base-rule";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

const EOK = 100_000_000;
const DEATH = "2025-06-01";
const OVER = (base: string, amount: string) =>
  `과세표준(${base}원)이 증여재산가액(${amount}원)보다 큽니다 — 앞 회차를 합산한 과세표준이면 그 회차분을 입력하거나(과세표준 입력 방식 「직접 입력」에서 수정) 이력에서 다시 불러오세요.`;

type Issue = { path: string; message: string };
const zodIssues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }): Issue[] =>
  r.success ? [] : r.error!.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
const baseIssues = (issues: Issue[]) => issues.filter((i) => i.path.endsWith("giftTaxBase"));

const HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", residentNumber: "6001012000000" },
  { id: "c1", relation: "child", name: "자녀1", birthDate: "1990-01-01", residentNumber: "9001011000000" },
] as Heir[];
const row = (extra: Partial<PriorGift> = {}): PriorGift =>
  ({ giftDate: "2021-03-01", isHeir: true, giftAmount: 3 * EOK, giftTaxBase: 450_000_000, giftTaxPaid: 60_000_000, doneeId: "c1", beneficiaryType: "heir", ...extra }) as PriorGift;
const iInput = (pre: PriorGift[], credit: PriorGift[] = pre, land = 20 * EOK) =>
  ({
    decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: land }], debtItems: [],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: pre, heirs: HEIRS,
    // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
    deductionInput: { heirs: HEIRS, spouseActualAmount: land, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: credit, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
/** 이력 복원(JSON 왕복) 형태로 ⑧·⑫ */
function layers(inp: InheritanceTaxInput) {
  const json = JSON.parse(JSON.stringify(inp)) as InheritanceTaxInput;
  return { v8: validateInheritanceTaxInput(json), z: baseIssues(zodIssues(inheritanceTaxInputSchema.safeParse(json))) };
}

describe("근거 — 엔진은 합산 ⑤ 행을 그대로 쓴다(엔진 불변 · 직접 호출 경로는 그대로)", () => {
  it("가액 3억·기납부 60,000,000 행 과세표준 450,000,000(합산 ⑤) 12,610,000 vs 300,000,000(그 회차분) 19,622,049 — §28② 한도", () => {
    const over = calcInheritanceTax(iInput([row()])).finalTax;
    const round = calcInheritanceTax(iInput([row({ giftTaxBase: 300_000_000 })])).finalTax;
    expect([over, round]).toEqual([12_610_000, 19_622_049]); // 별건 3 단계 1 anchor H2만과 같은 값
  });
});

describe("⑧ ↔ ⑫ 격자 — 차단(같은 문구 · ⑫ 두 목록 경로)", () => {
  it("두 목록 모두 → ⑧ 「사전증여 1: …」 · ⑫ preGiftsWithin10Years·creditInput.priorGifts 각각", () => {
    const { v8, z } = layers(iInput([row()]));
    expect(v8).toBe(`사전증여 1: ${OVER("450,000,000", "300,000,000")}`);
    expect(z).toEqual([
      { path: "preGiftsWithin10Years.0.giftTaxBase", message: OVER("450,000,000", "300,000,000") },
      { path: "creditInput.priorGifts.0.giftTaxBase", message: OVER("450,000,000", "300,000,000") },
    ]);
  });

  it("세액공제 목록에만 있어도 ⑧·⑫가 막는다", () => {
    const { v8, z } = layers(iInput([], [row()]));
    expect(v8).toBe(`사전증여 1: ${OVER("450,000,000", "300,000,000")}`);
    expect(z).toEqual([{ path: "creditInput.priorGifts.0.giftTaxBase", message: OVER("450,000,000", "300,000,000") }]);
  });

  it("둘째 행 → 「사전증여 2: …」 · 경로 인덱스 1 · 1원 초과도 막는다", () => {
    const rows = [row({ giftTaxBase: 1 * EOK }), row({ giftTaxBase: 300_000_001 })];
    const { v8, z } = layers(iInput(rows));
    expect(v8).toBe(`사전증여 2: ${OVER("300,000,001", "300,000,000")}`);
    expect(z.map((i) => i.path)).toEqual(["preGiftsWithin10Years.1.giftTaxBase", "creditInput.priorGifts.1.giftTaxBase"]);
  });

  it("수증자가 배우자인 행·비상속인 수유자 행도 막는다(자연인)", () => {
    for (const g of [row({ doneeId: "sp" }), row({ isHeir: false, doneeId: undefined, beneficiaryType: "legatee" })]) {
      const { v8, z } = layers(iInput([g]));
      expect(v8).toBe(`사전증여 1: ${OVER("450,000,000", "300,000,000")}`);
      expect(z).toHaveLength(2);
    }
  });
});

describe("조특법 특례 행도 막는다 (2026-12-14 사용자 결정 — 결정 3-2의 특례 제외 철회)", () => {
  // 상속 모드 「과세표준 직접 입력」은 특례 행에도 열려 있다. 특례 행 그 회차 과세표준 = 가액 − 특례 공제(조특법 §30의5①·§30의6①) ≤ 가액.
  it.each([
    ["창업자금", "startup"],
    ["가업승계", "family_business"],
  ] as const)("%s 행 과세표준 6억 > 가액 5억 → ⑧·⑫ 같은 문구", (_l, type) => {
    const { v8, z } = layers(iInput([row({ specialTreatmentType: type, giftAmount: 5 * EOK, giftTaxBase: 6 * EOK, giftTaxPaid: 0 })]));
    expect(v8).toBe(`사전증여 1: ${OVER("600,000,000", "500,000,000")}`);
    expect(z.map((i) => i.path)).toEqual(["preGiftsWithin10Years.0.giftTaxBase", "creditInput.priorGifts.0.giftTaxBase"]);
    expect(z.every((i) => i.message === OVER("600,000,000", "500,000,000"))).toBe(true);
  });

  it("막지 않으면 상속인별 결정세액이 음수가 되는 입력이다(Pre-Do 실측 고정 — 엔진 불변)", () => {
    const sp = row({ specialTreatmentType: "startup", giftDate: "2020-01-01", giftAmount: 12 * EOK, giftTaxBase: 20 * EOK, giftTaxPaid: 70_000_000 });
    const r = calcInheritanceTax(iInput([sp], [sp], 5 * EOK));
    expect(Object.values(r.heirAllocationResult?.perHeir ?? {}).some((h) => h.finalTax < 0)).toBe(true);
  });
});

describe("⑧ ↔ ⑫ 격자 — 통과(이 차단은 나오지 않는다)", () => {
  it.each([
    ["같음(그 회차 공제 없음 — 서면4팀-916 가액 그대로)", row({ giftTaxBase: 300_000_000 })],
    ["작음", row({ giftTaxBase: 250_000_000 })],
    ["과세표준 0", row({ giftTaxBase: 0 })],
    ["과세표준 빈 행(자동 도출)", row({ giftTaxBase: undefined })],
    ["조특법 특례 행 — 과세표준 직접 입력이 가액 이하(그 회차분 = 가액 − 특례 공제)", row({ specialTreatmentType: "startup", giftAmount: 5 * EOK, giftTaxBase: 0, giftTaxPaid: 0 })],
    ["조특법 특례 행 — 과세표준 빈 행(특례 공제로 도출)", row({ specialTreatmentType: "startup", giftAmount: 5 * EOK, giftTaxBase: undefined, giftTaxPaid: 0 })],
  ] as const)("%s → ⑧ null · ⑫ giftTaxBase 이슈 0건", (_l, g) => {
    const { v8, z } = layers(iInput([g]));
    expect(v8).toBeNull();
    expect(z).toEqual([]);
  });

  it("영리법인 행(asCorporate — 합산 ⑤) → 술어 null · ⑫ giftTaxBase 이슈 0건", () => {
    const corp = row({ beneficiaryType: "corporate", isHeir: false, giftTaxPaid: 0, corporateGiftComputedTax: 50_000_000 });
    expect(inheritancePriorGiftTaxBaseIssue(corp)).toBeNull();
    const { v8, z } = layers(iInput([corp]));
    expect(v8 ?? "").not.toContain("보다 큽니다");
    expect(z).toEqual([]);
  });
});

// ── 이력 불러오기 경로 — 수정 후 행은 통과, 수정 전 모양(합산 ⑤)은 차단 ──

const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(form));
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-01-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)), resultData: JSON.parse(JSON.stringify(result)),
  } as unknown as CalculationRecord;
}
const gift = (date: string, donor: GiftDonorRelation, v: number, priors: PriorGift[] = [], items?: EstateItem[]): FormState =>
  ({ ...INITIAL_FORM, giftDate: date, donor, donorRelation: "lineal_ascendant_adult", giftItems: items ?? [cash(`g${date}`, v)], priorGifts: priors }) as FormState;
function giftRows(records: CalculationRecord[], date: string, ids: string[]): PriorGift[] {
  const { candidates } = filterPriorGiftCandidates(records, date, null, [], "father");
  return ids.flatMap((id) => candidateToPriorGifts(candidates.find((x) => x.calculationId === id)!));
}
function inhRows(records: CalculationRecord[], ids: string[]): PriorGift[] {
  const { candidates } = filterInheritancePriorGiftCandidates(records, DEATH, [], "male");
  return ids.flatMap((id) =>
    candidateToPriorGifts(candidates.find((x) => x.calculationId === id)!, { forInheritance: true }).map((g) => ({
      ...g, doneeId: "c1", beneficiaryType: "heir" as const, isHeir: true,
    })),
  );
}

const H1o = rec("H1o", gift("2014-03-01", "father", 2 * EOK)); // 상속 10년 밖, H2o 합산엔 포함
const H2o = rec("H2o", gift("2021-03-01", "father", 3 * EOK, giftRows([H1o], "2021-03-01", ["H1o"])));
const apt = { id: "apt", category: "real_estate_apartment", name: "아파트", marketValue: 3 * EOK, standardPrice: 2 * EOK, assumedDebtForGift: 2 * EOK } as unknown as EstateItem;
const X1 = rec("X1", gift("2016-03-01", "father", 3 * EOK));
const X2 = rec("X2", gift("2021-03-01", "father", 3 * EOK, giftRows([X1], "2021-03-01", ["X1"]), [apt]));
const farm = { id: "farm", category: "real_estate_land", name: "농지", marketValue: 3 * EOK, isFarmlandGiftReduction: true } as unknown as EstateItem;
const F1 = rec("F1", gift("2020-03-01", "father", 3 * EOK, [], [farm]));
const F2 = rec("F2", gift("2020-03-01", "father", 10 * EOK, [], [{ ...farm, marketValue: 10 * EOK }]));

describe("이력 불러오기 행 — 정상 입력을 막지 않는다 · 수정 전 모양은 막는다", () => {
  it("H2o(앞 회차 10년 밖): 불러온 행 300,000,000 → 통과 · 수정 전 모양(합산 ⑤ 450,000,000) → 차단", () => {
    const rows = inhRows([H1o, H2o], ["H2o"]);
    expect(rows.map((g) => [g.giftAmount, g.giftTaxBase])).toEqual([[300_000_000, 300_000_000]]);
    expect(layers(iInput(rows))).toEqual({ v8: null, z: [] });
    const legacy = rows.map((g) => ({ ...g, giftTaxBase: (H2o.resultData as { taxBase: number }).taxBase }));
    expect(layers(iInput(legacy)).v8).toBe(`사전증여 1: ${OVER("450,000,000", "300,000,000")}`);
  });

  it("부담부증여 X2(가액 3억·채무 2억, 합산 ⑤ 350,000,000 > 가액): 불러온 행 [250,000,000, 100,000,000] → 통과", () => {
    const rows = inhRows([X1, X2], ["X1", "X2"]);
    // X2 행 가액 300,000,000 → 100,000,000(RO2612 남은 별건 2, 2026-12-11): 이력 불러오기 일반 행 giftAmount = 그 회차 과세가액 중
    // 이번 회차분(3억 − 인수 채무 2억, 상증법 §47①). 과세표준 100,000,000 ≤ 행 가액이라 여전히 통과(이 테스트의 주제).
    expect(rows.map((g) => [g.giftAmount, g.giftTaxBase])).toEqual([[300_000_000, 250_000_000], [100_000_000, 100_000_000]]);
    expect(layers(iInput(rows))).toEqual({ v8: null, z: [] });
  });

  it("§71 감면 농지 — 전액 감면 F1은 상속 후보에서 빠지고(조특법 §71⑥), 일부 감면 F2는 나눠 불러온 행도 직접 입력한 행도 통과", () => {
    // 2026-12-25(상속세액공제 리뷰 N-04) 전에는 F1 행 [300,000,000 · 250,000,000]을 그대로 불러왔다
    expect((F1.resultData as { farmlandReductionDetail?: unknown }).farmlandReductionDetail).toBeTruthy();
    const { candidates, warnings } = filterInheritancePriorGiftCandidates([F1, F2], DEATH, [], "male");
    expect(warnings.map((w) => w.reason)).toEqual(["farmland_reduced"]);
    // F2 농지 10억: 10억 − 10억 × 감면 1억 ÷ 산출 2.25억 = 555,555,556 · 과세표준은 같은 가액 비율(사용자 결정 2027-01-01)
    expect(candidates.map((c) => c.calculationId)).toEqual(["F2"]);
    const [loaded] = candidateToPriorGifts(candidates[0], { forInheritance: true });
    expect([loaded.giftAmount, loaded.giftTaxBase, loaded.giftTaxPaid]).toEqual([555_555_556, 527_777_778, 125_000_000]);
    expect(layers(iInput([row({ giftDate: "2020-03-01", giftAmount: 555_555_556, giftTaxBase: 527_777_778, giftTaxPaid: 125_000_000 })]))).toEqual({ v8: null, z: [] });
    // 직접 입력할 때의 과세표준은 증여재산공제 5천만원을 이 부분에서 모두 뺀 값 505,555,556부터 가액 555,555,556까지 어느 쪽이든 막지 않는다
    for (const giftTaxBase of [505_555_556, 555_555_556]) {
      expect(layers(iInput([row({ giftDate: "2020-03-01", giftAmount: 555_555_556, giftTaxBase, giftTaxPaid: 125_000_000 })]))).toEqual({ v8: null, z: [] });
    }
  });
});

/**
 * RO2612 별건 Q — 영리법인 이력 행 과세표준 = 증여재산가액 (④ 정제본 `applyCorporateGiftTaxBase`).
 *
 * 이력에서 영리법인으로 옮긴 행(`candidateToPriorGift` asCorporate)은 자연인 증여세의 합산 ⑤(§53 공제 뒤 값)를 giftTaxBase로 갖는다.
 * 영리법인에는 §53 공제가 없어(§53 「거주자가」·§2 8호) 그 값이 §24 3호에 받을 수 없는 공제(가액 − 과세표준)를 만들었다
 * (한 번도 고치지 않은 행: 토지 5억 0 vs 가액 기준 9,700,000). 별건 N(편집기에서 가액을 고칠 때만 비움)의 남은 경로 — 결정 K2 별건.
 * 이 값은 영리법인 §28② 면제 한도의 분자로도 읽혀, 결정세액은 입력에 따라 늘기도 줄기도 한다([B] 표).
 *
 * 검증 축:
 *   [A] 정제 함수 — 영리법인 행만, 가액으로, 모드 비움, 값이 같으면 같은 참조
 *   [B] ④→⑧→⑫→엔진 전체 경로 — 토지별 결정세액(수정 전 정제 대비 늘거나 준다)
 *   [C] 결과 화면 — 영리법인 행에 자연인 라벨 「자동 도출(§53)」이 아니라 가액이 과세표준으로 나온다
 */
import { describe, it, expect } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { candidateToPriorGift } from "@/lib/calc/prior-gift-lookup";
import type { PriorGiftCandidate } from "@/lib/calc/prior-gift-lookup";
import { applyCorporateGiftTaxBase } from "@/lib/calc/prior-gift-auto-tax";
import { applyCorporateGiftTaxFallback } from "@/lib/calc/prior-gift-auto-tax";
import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { PriorGiftSummaryTable } from "@/components/calc/results/source-summary/PriorGiftSummaryTable";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const EOK = 100_000_000;
/** 부 → 자녀 2022-06-01 3억 증여 이력(합산 ⑤ 2.5억 · 산출세액 40,000,000) */
const CANDIDATE = {
  calculationId: "R1", giftDate: "2022-06-01", donor: "father", donorRelation: "lineal_descendant",
  grossGiftValue: 3 * EOK, aggregationValue: 3 * EOK, taxBase: 2.5 * EOK,
  computedTax: 40_000_000, roundComputedTax: 40_000_000, finalTax: 40_000_000,
  additionalGenerationSkipSurcharge: 0, wasGenerationSkip: false, hasInnerPriorGifts: false,
  createdAt: "2022-06-01T00:00:00Z", clientId: null, title: "R1",
} as unknown as PriorGiftCandidate;

const SPOUSE = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", residentNumber: "6001012000000" } as unknown as Heir;
const CHILD = { id: "h1", relation: "child", name: "자녀", birthDate: "1990-01-01", residentNumber: "9001011000000" } as unknown as Heir;
const CORP = { id: "corp-1", relation: "corporate", name: "법인", isForProfit: true } as unknown as Heir;
const HEIRS = [SPOUSE, CHILD, CORP];

/** 이력에서 영리법인으로 불러온 행 + 법인 수증자 지정(안 하면 ⑧ doneeId 필수) */
// ⑩a는 40,000,000으로 고정한다 — 이 파일은 과세표준 정제(별건 Q)를 본다. 불러올 때 ⑩a 값(가액 기준 자동값)은 별건 R [D]에서 따로 고정한다.
const corpHistory = (): PriorGift =>
  ({ ...candidateToPriorGift(CANDIDATE, { asCorporate: true }), doneeId: "corp-1", corporateGiftComputedTax: 40_000_000 }) as PriorGift;

/** 별건 Q 전 정제(⑩a 보정 + 특례 교체) — 수정 전 값을 같은 경로로 재현하는 대조군 */
const beforeQ = (rows: PriorGift[]): PriorGift[] => applySpecialPriorGiftTaxMigration(applyCorporateGiftTaxFallback(rows));

/** 상속세 ④(정제) → ⑧ → ⑫ → 엔진 — InheritanceTaxForm 운영 경로와 같다 */
function finalTax(rows: PriorGift[], land: number, normalize: (g: PriorGift[]) => PriorGift[] = normalizeInheritancePriorGifts): number | string {
  const gifts = normalize(rows);
  const input = JSON.parse(JSON.stringify({
    decedentType: "resident", deathDate: "2026-06-01",
    estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: land }],
    debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: gifts, heirs: HEIRS,
    deductionInput: { heirs: HEIRS, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  })) as InheritanceTaxInput;
  const v8 = validateInheritanceTaxInput(input);
  if (v8) return `⑧ ${v8}`;
  const z = inheritanceTaxInputSchema.safeParse(input);
  if (!z.success) return `⑫ ${z.error.issues[0].message}`;
  return calcInheritanceTax(input).finalTax;
}

describe("[A] applyCorporateGiftTaxBase — 영리법인 행 과세표준 = 증여재산가액", () => {
  it("이력 영리법인 행: 불러온 ⑤(2.5억)를 가액(3억)으로 · 다른 칸 그대로 · store 행 불변", () => {
    const row = corpHistory();
    expect(row).toMatchObject({ giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, beneficiaryType: "corporate", corporateGiftComputedTax: 40_000_000 });
    const [out] = applyCorporateGiftTaxBase([row]);
    expect(out).toEqual({ ...row, giftTaxBase: 3 * EOK, priorGiftTaxBaseInputMode: undefined });
    expect(row.giftTaxBase).toBe(2.5 * EOK);
  });

  it("과세표준이 없는 영리법인 행도 가액으로 채운다(결과 화면이 「자동 도출(§53)」 자연인 라벨을 쓰지 않게)", () => {
    const row = { ...corpHistory(), giftTaxBase: undefined } as PriorGift;
    expect(applyCorporateGiftTaxBase([row])[0].giftTaxBase).toBe(3 * EOK);
  });

  it("옛 저장분의 「직접 입력」 모드 잔재는 비운다 — 영리법인 행에는 모드 라디오·과세표준 칸이 없다", () => {
    const row = { ...corpHistory(), priorGiftTaxBaseInputMode: "manual" } as PriorGift;
    expect(applyCorporateGiftTaxBase([row])[0]).toMatchObject({ giftTaxBase: 3 * EOK, priorGiftTaxBaseInputMode: undefined });
  });

  it("이미 가액이고 모드가 없는 영리법인 행은 같은 참조를 돌려준다(불필요한 복제 없음)", () => {
    const row = { ...corpHistory(), giftTaxBase: 3 * EOK } as PriorGift;
    const list = [row];
    expect(applyCorporateGiftTaxBase(list)[0]).toBe(row);
  });

  it("영리법인이 아닌 행은 건드리지 않는다 — 자연인 행의 §53 공제 뒤 과세표준·직접 입력 모드 보존", () => {
    const natural = { giftDate: "2022-06-01", isHeir: true, giftAmount: 3 * EOK, giftTaxPaid: 40_000_000, giftTaxBase: 2.5 * EOK, doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "manual" } as PriorGift;
    const special = { ...natural, specialTreatmentType: "startup", giftTaxBase: undefined, priorGiftTaxBaseInputMode: undefined } as PriorGift;
    const out = applyCorporateGiftTaxBase([natural, special]);
    expect(out[0]).toBe(natural);
    expect(out[1]).toBe(special);
  });

  it("목록 안 혼합: 영리법인 행만 바뀌고 자연인 행·순서는 그대로", () => {
    const natural = { giftDate: "2021-01-01", isHeir: true, giftAmount: EOK, giftTaxPaid: 0, giftTaxBase: 0.5 * EOK, doneeRelation: "lineal_descendant" } as PriorGift;
    const out = applyCorporateGiftTaxBase([natural, corpHistory()]);
    expect(out[0]).toBe(natural);
    expect(out[1].giftTaxBase).toBe(3 * EOK);
  });

  it("normalizeInheritancePriorGifts: ⑩a 산출세액 fallback과 과세표준 정제가 함께 적용된다", () => {
    const row = { ...corpHistory(), corporateGiftComputedTax: 0 } as PriorGift;
    const [out] = normalizeInheritancePriorGifts([row]);
    expect(out.giftTaxBase).toBe(3 * EOK);
    expect(out.corporateGiftComputedTax).toBeGreaterThan(0);
  });
});

describe("[B] ④→⑧→⑫→엔진 — 고치지 않은 이력 영리법인 행의 결정세액", () => {
  it.each([
    [3, 9_700_000],
    [5, 9_700_000],
    [8, 9_700_000],
    [20, 76_145_000],
  ])("토지 %i억: 과세표준을 가액으로 본다 → %i원 (수정 전: 3·5·8억 0 · 20억 76,145,000)", (land, expected) => {
    expect(finalTax([corpHistory()], land * EOK)).toBe(expected);
  });

  it("doneeRelation이 있는 영리법인 행: 과세표준을 undefined가 아니라 가액으로 둬야 §24 3호가 관계공제 도출로 빠지지 않는다(토지 3억 9,700,000)", () => {
    // giftTaxBase가 undefined이고 doneeRelation이 있으면 computePriorGiftDeductionForLimit branch 2(관계공제 도출)로 간다 — 이 조합에서만
    // 「가액으로 둔다」와 「비운다」가 갈린다(리뷰 실측: undefined 정제는 토지 3억 0).
    const row = { ...corpHistory(), doneeRelation: "lineal_descendant" } as PriorGift;
    expect(finalTax([row], 3 * EOK)).toBe(9_700_000);
    expect(applyCorporateGiftTaxBase([row])[0].giftTaxBase).toBe(3 * EOK);
  });

  // 같은 규칙(과세표준 = 가액)이 §24 3호 공제와 영리법인 §28② 면제 한도 분자 두 경로로 읽혀 세액이 늘기도 줄기도 한다 — 수정 전 정제 대비 고정.
  // 아래 행은 편집기를 거치지 않은 이력 영리법인 행(법인 수증자 지정)이다. ⑩a 0은 ④ fallback이 가액 기준 자동값으로 채운다.
  const corpRow = (amount: number, base: number, cgct: number): PriorGift =>
    ({ giftDate: "2022-06-01", isHeir: false, giftAmount: amount, giftTaxPaid: 0, giftTaxBase: base, beneficiaryType: "corporate", corporateGiftComputedTax: cgct, doneeId: "corp-1", sourceCalculationId: "R1" }) as PriorGift;
  it.each([
    ["가액 3억·⑤2.5억·⑩a 4천만, 토지 12억 (늚)", corpRow(3 * EOK, 2.5 * EOK, 40_000_000), 12, 4_850_000, 9_700_000],
    ["가액 10억·⑤9.5억·⑩a 2.4억, 토지 12억 (줆 — 면제 한도 분자)", corpRow(10 * EOK, 9.5 * EOK, 240_000_000), 12, 5_782_693, 0],
    ["가액 5억·⑤0·⑩a 0, 토지 8억 (줆)", corpRow(5 * EOK, 0, 0), 8, 47_530_000, 0],
    ["가액 5억·⑤0·⑩a 0, 토지 20억 (줆)", corpRow(5 * EOK, 0, 0), 20, 173_145_000, 85_845_000],
    ["가액 1억·⑤0·⑩a 0, 토지 20억 (줆)", corpRow(1 * EOK, 0, 0), 20, 66_930_000, 57_230_000],
  ])("정제 전후: %s → 수정 전 %i원 · 수정 후 %i원", (_label, row, land, before, after) => {
    expect(finalTax([row], land * EOK, beforeQ)).toBe(before);
    expect(finalTax([row], land * EOK)).toBe(after);
  });

  it("가액을 과세표준으로 정제한 값 = 엔진의 giftTaxBase ?? giftAmount fallback과 같다(과세표준 비운 행과 같은 결정세액)", () => {
    const row = corpHistory();
    for (const land of [3, 5, 20]) {
      expect(finalTax([row], land * EOK)).toBe(finalTax([{ ...row, giftTaxBase: undefined }], land * EOK));
    }
  });

  it("편집기를 거친 행(별건 N 수정 뒤 과세표준을 비운 행)과도 같다 — 두 경로의 기준이 하나", () => {
    const edited = { ...corpHistory(), giftAmount: 3.1 * EOK, giftTaxBase: undefined, corporateGiftComputedTax: 33_000_000, priorGiftTaxSource: "manual" } as PriorGift;
    const untouchedEquivalent = { ...edited, giftTaxBase: 2.5 * EOK };
    expect(finalTax([edited], 5 * EOK)).toBe(18_430_000);
    expect(finalTax([untouchedEquivalent], 5 * EOK)).toBe(18_430_000);
  });

  it("옛 저장분 — 과세표준 없이 「직접 입력」 모드만 남은 영리법인 행: ⑧ 「직접 입력 모드」 차단 없이 계산된다", () => {
    const legacy = { ...corpHistory(), giftTaxBase: undefined, priorGiftTaxBaseInputMode: "manual" } as PriorGift;
    expect(finalTax([legacy], 5 * EOK)).toBe(9_700_000);
  });

  it("자연인 행이 섞여도 자연인 행의 과세표준은 그대로 쓰인다 — 영리법인 정제는 자연인 결과를 바꾸지 않는다", () => {
    const natural = { giftDate: "2023-01-01", isHeir: true, giftAmount: 2 * EOK, giftTaxPaid: 0, giftTaxBase: 1.5 * EOK, doneeRelation: "lineal_descendant", doneeId: "h1", beneficiaryType: "heir", priorGiftTaxBaseInputMode: "manual" } as PriorGift;
    expect(normalizeInheritancePriorGifts([natural, corpHistory()])[0]).toBe(natural);
    // 자연인 행 단독 결과는 영리법인 행을 더해도 그 행의 §24 3호 공제(가액 − 과세표준 = 5천만)에 영향이 없어야 한다 — 영리법인 공제 0
    const alone = finalTax([natural], 5 * EOK);
    const withCorp = finalTax([natural, corpHistory()], 5 * EOK);
    expect(typeof alone).toBe("number");
    expect(typeof withCorp).toBe("number");
    // 영리법인 행이 더해지면 과세가액이 커져 세액이 줄 수는 없다(공제가 없다)
    expect(withCorp as number).toBeGreaterThanOrEqual(alone as number);
  });
});

describe("[C] 결과 화면 — 영리법인 행의 사전증여 요약", () => {
  it("정제본을 그리면 영리법인 행은 「자동 도출(§53)」이 아니라 과세표준 = 가액 · 증여재산공제 「-」", () => {
    render(<PriorGiftSummaryTable priorGifts={normalizeInheritancePriorGifts([corpHistory()])} />);
    const table = screen.getByTestId("prior-gift-summary-table");
    expect(table.textContent).not.toContain("자동 도출(§53)");
    const cells = Array.from(table.querySelectorAll("tbody tr")[0].querySelectorAll("td")).map((td) => td.textContent?.trim());
    // [관계, 증여일시, 증여물건, 세부내역, 증여재산가액, 증여재산공제, 증여세 과세표준, 증여세 산출세액, 비고]
    expect(cells[4]).toBe("300,000,000");
    expect(cells[5]).toBe("-");
    expect(cells[6]).toBe("300,000,000");
    expect(cells[8]).toBe("§28");
  });

  it("대조(수정 전 입력): 정제하지 않은 행은 자연인 §53 공제 뒤 2.5억이 과세표준으로, 공제 5천만이 영리법인 행에 표시된다", () => {
    render(<PriorGiftSummaryTable priorGifts={[corpHistory()]} />);
    const cells = Array.from(screen.getByTestId("prior-gift-summary-table").querySelectorAll("tbody tr")[0].querySelectorAll("td")).map((td) => td.textContent?.trim());
    expect(cells[5]).toBe("50,000,000");
    expect(cells[6]).toBe("250,000,000");
  });
});

// ─────────── [D] 별건 R(사용자 결정 R-1) — 이력을 영리법인 행으로 옮길 때 ⑩a = 가액 기준 자동값 ───────────
// 상증법 §28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」 · 재산세과-7(영리법인이 증여받을 때 계산되는 산출세액 — 가액 전체에 세율) ·
// §53 「거주자가」. 이력 산출세액(⑦)은 자연인 §53 공제·§47② 앞 회차 합산이 섞여 영리법인 기준과 어긋난다. 이력 유형과 무관하게 같은 값이어야 한다.

describe("[D] 이력 → 영리법인 행: ⑩a는 이력 ⑦이 아니라 가액 기준 — 이력 유형과 무관한 결정세액", () => {
  const history = (over: Partial<PriorGiftCandidate>): PriorGift =>
    ({ ...candidateToPriorGift({ ...CANDIDATE, ...over }, { asCorporate: true }), doneeId: "corp-1" }) as PriorGift;
  const A = { taxBase: 2.5 * EOK, computedTax: 40_000_000, roundComputedTax: 40_000_000 }; // 자연인 §53 공제 5천만 반영
  const B = { taxBase: 3 * EOK, computedTax: 50_000_000, roundComputedTax: 50_000_000 }; // 비친족(공제 없음)
  const C = { taxBase: 3.5 * EOK, computedTax: 60_000_000, roundComputedTax: 55_000_000, hasInnerPriorGifts: true }; // 앞 회차 1억 합산

  it.each([
    ["자연인 공제 반영 이력(⑦ 40,000,000)", A],
    ["비친족 이력(⑦ 50,000,000)", B],
    ["앞 회차 합산 이력(⑦ 60,000,000)", C],
  ])("%s → ⑩a 50,000,000 · 토지 5억 0 · 토지 20억 66,445,000", (_label, over) => {
    const row = history(over);
    expect(row.corporateGiftComputedTax).toBe(50_000_000);
    expect(finalTax([row], 5 * EOK)).toBe(0);
    expect(finalTax([row], 20 * EOK)).toBe(66_445_000);
  });

  it("대조(수정 전 — 이력 ⑦을 ⑩a로): 자연인 공제 이력 토지 20억 76,145,000 · 앞 회차 합산 이력 56,989,538 · 비친족 이력은 같음", () => {
    const old = (over: Partial<PriorGiftCandidate>) => ({ ...history(over), corporateGiftComputedTax: over.computedTax }) as PriorGift;
    expect(finalTax([old(A)], 20 * EOK)).toBe(76_145_000);
    expect(finalTax([old(B)], 20 * EOK)).toBe(66_445_000);
    expect(finalTax([old(C)], 20 * EOK)).toBe(56_989_538);
    // 토지 3~12억에서는 자연인 공제 이력이 9,700,000(⑩a 40,000,000)이었다
    expect(finalTax([old(A)], 5 * EOK)).toBe(9_700_000);
  });

  it("별건 S(사용자 결정 S-1): 인수 채무 4억이 있는 이력(총액 10억·순액 6억) — 순액 기준 가액 6억·⑩a 120,000,000 · 토지 12억 0 · 20억 85,845,000 · 30억 230,860,000", () => {
    const row = history({ grossGiftValue: 10 * EOK, aggregationValue: 6 * EOK, taxBase: 5.5 * EOK, computedTax: 105_000_000, roundComputedTax: 105_000_000 });
    expect(row).toMatchObject({ giftAmount: 6 * EOK, corporateGiftComputedTax: 120_000_000 });
    expect(finalTax([row], 12 * EOK)).toBe(0);
    expect(finalTax([row], 20 * EOK)).toBe(85_845_000);
    expect(finalTax([row], 30 * EOK)).toBe(230_860_000);
    // 대조(별건 R — 총액 가액 10억·⑩a 240,000,000): 토지 20억 114,460,000 · 30억 269,660,000
    const gross = { ...row, giftAmount: 10 * EOK, corporateGiftComputedTax: 240_000_000 } as PriorGift;
    expect(finalTax([gross], 20 * EOK)).toBe(114_460_000);
    expect(finalTax([gross], 30 * EOK)).toBe(269_660_000);
  });
});

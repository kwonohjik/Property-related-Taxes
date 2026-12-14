/**
 * 과세표준 명시 행(이력 행·직접 입력 모드)도 §53의2 혼인·출산 공제 수증자별 합산 1억 한도를 쓴다
 * (2026-12-14 사전증여 리뷰 4번 별건 ②).
 *
 * 상증법 §53의2③ 「제1항 및 제2항에 따라 증여세 과세가액에서 공제받았거나 받을 금액을 합한 금액이 1억원을 초과하는 경우
 * 그 초과하는 부분은 공제하지 아니한다」. 수정 전: 명시 행은 캡 계산에서 빠져, 같은 수증자 뒤 회차가 1억을 다시 받았다.
 *   - 명시 행의 §53의2 = 행의 marriageBirthDeduction(이력 불러오기는 그 회차 증여세 결과 deductionDetail에서 옮긴다).
 *   - 명시 과세표준에는 이미 반영돼 있으므로 엔진은 그 행 과세표준에서 다시 빼지 않고, 한도에서만 뺀다.
 * 기준: 같은 사실을 「앞 회차 이력 행 + 뒤 회차」와 「두 회차 모두 자동」으로 넣은 결과가 같아야 한다.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { computePriorGiftDeductionForLimit } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const CHILD: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1980-01-01" };
const row = (giftDate: string, giftAmount: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid: 0,
  isHeir: true,
  doneeId: "c1",
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  ...over,
});

// 2024-03 1.5억 — 그 회차 §53 5천만 + 혼인 1억 → 과세표준 0 · 2025-03 1.5억(혼인 8천만 입력)
const HIST = row("2024-03-01", 1.5 * E, { giftTaxBase: 0, marriageBirthDeduction: E, sourceCalculationId: "h1" });
const AUTO = row("2024-03-01", 1.5 * E, { marriageBirthDeduction: E });
const LATER = row("2025-03-01", 1.5 * E, { marriageBirthDeduction: 80_000_000 });

function inherit(gifts: PriorGift[], cash = 10 * E, deathDate = "2026-06-01") {
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: cash }],
    heirs: [CHILD],
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    deductionInput: {
      heirs: [CHILD],
      deathDate,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: 0,
      farmingAssetValue: 0,
      familyBusinessValue: 0,
      legateeAmountNonHeir: 0,
    },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
}

describe("엔진 — 명시 행이 §53의2 한도를 쓴다", () => {
  it("뒤 회차 과세표준 1.5억(§53·§53의2 모두 앞 회차가 다 씀) · 명시 행 값은 그대로 — 수정 전 7천만", () => {
    expect(derivePriorGiftTaxBase([HIST, LATER], [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, 1.5 * E]);
  });

  it("두 회차 모두 자동과 같다", () => {
    expect(derivePriorGiftTaxBase([AUTO, LATER], [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, 1.5 * E]);
  });

  it("명시 행이 1억 중 일부만 썼으면 남은 만큼 — 혼인 6천만 반영 이력 행 → 뒤 회차 4천만 공제", () => {
    const part = row("2024-03-01", 1.5 * E, { giftTaxBase: 40_000_000, marriageBirthDeduction: 60_000_000, sourceCalculationId: "h1" });
    expect(derivePriorGiftTaxBase([part, LATER], [CHILD])[1].giftTaxBase).toBe(1.5 * E - 40_000_000);
  });

  it("뒤 회차가 먼저 입력돼도 같다(증여일 순)", () => {
    expect(derivePriorGiftTaxBase([LATER, HIST], [CHILD]).map((g) => g.giftTaxBase)).toEqual([1.5 * E, 0]);
  });

  it("같은 날 자동 행이 먼저 입력돼도 명시 행이 받은 §53의2를 먼저 뺀다 — 혼인 6천만 반영 이력 행 + 같은 날 혼인 1억 자동 행 → 4천만만", () => {
    const P = row("2023-01-01", 50_000_000);
    const X = row("2024-03-01", 1.5 * E, { giftTaxBase: 90_000_000, marriageBirthDeduction: 60_000_000, sourceCalculationId: "h1" });
    const Y = row("2024-03-01", 2 * E, { marriageBirthDeduction: E });
    expect(derivePriorGiftTaxBase([P, X, Y], [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, 90_000_000, 160_000_000]);
    expect(derivePriorGiftTaxBase([P, Y, X], [CHILD]).map((g) => g.giftTaxBase)).toEqual([0, 160_000_000, 90_000_000]);
  });

  it("§24 3호 공제 합계(단독 호출) = 명시 행 실액 1.5억 + 뒤 회차 0 — 수정 전 2.3억", () => {
    expect(computePriorGiftDeductionForLimit([HIST, LATER], "2026-06-01")).toBe(1.5 * E);
  });

  it.each([
    // 현금 3억 — 수정 전 이력 경로 9,215,000(뒤 회차 혼인 8천만을 §24 3호·§28② 분자에서 한 번 더 뺌)
    ["현금 3억 · 뒤 회차 기납부 0", 3 * E, 0, 19_400_000],
    // 현금 10억 — 수정 전 이력 경로 157,899,528(뒤 회차 과세표준 7천만이 §28② 한도 분자를 줄임)
    ["현금 10억 · 뒤 회차 기납부 20,000,000", 10 * E, 20_000_000, 153_745_000],
  ])("결정세액이 두 입력 경로에서 같다 — %s", (_, cash, paid, expected) => {
    const later = { ...LATER, giftTaxPaid: paid };
    expect(inherit([HIST, later], cash).finalTax).toBe(expected);
    expect(inherit([AUTO, later], cash).finalTax).toBe(expected);
  });

  it("특례 행의 명시 과세표준·§53의2 값은 한도를 쓰지 않는다(특례 증여에는 §53의2가 없다)", () => {
    const sp = row("2024-03-01", 1.5 * E, { giftTaxBase: 0, marriageBirthDeduction: E, specialTreatmentType: "startup" });
    expect(derivePriorGiftTaxBase([sp, LATER], [CHILD])[1].giftTaxBase).toBe(1.5 * E - 50_000_000 - 80_000_000);
  });
});

describe("화면 기납부 자동값 — 명시 행 §53의2가 합산·한도에 들어간다", () => {
  it("뒤 회차 = 합산(3억 − §53 5천만 − 혼인 1억 = 1.5억) 20,000,000 − 앞 회차 공제 0 — 수정 전 24,000,000", () => {
    expect(autoComputePriorGiftTaxInList([HIST, LATER], 1)).toBe(20_000_000);
    expect(autoComputePriorGiftTaxInList([AUTO, LATER], 1)).toBe(20_000_000);
  });
});

describe("이력 불러오기 — 그 회차 §53의2를 행에 싣는다", () => {
  const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
  const form = (date: string, v: number, marriage: string): FormState =>
    ({
      ...INITIAL_FORM,
      giftDate: date,
      donor: "father",
      donorRelation: "lineal_ascendant_adult",
      giftItems: [cash(`g${date}`, v)],
      priorGifts: [],
      marriageExemption: marriage,
    }) as FormState;
  const rec = (id: string, f: FormState): CalculationRecord =>
    ({
      id,
      taxType: "gift",
      clientId: null,
      title: id,
      createdAt: "2026-01-01T00:00:00Z",
      inputData: JSON.parse(JSON.stringify(f)),
      resultData: JSON.parse(JSON.stringify(calcGiftTax(buildGiftTaxInput(f)))),
    }) as unknown as CalculationRecord;

  it("혼인 1억 이력 → 후보·행 marriageBirthDeduction 1억 · 과세표준 0", () => {
    const { candidates } = filterInheritancePriorGiftCandidates([rec("r1", form("2024-03-01", 1.5 * E, "100000000"))], "2026-06-01", []);
    expect(candidates[0].marriageBirthDeduction).toBe(E);
    const [g] = candidateToPriorGifts(candidates[0], { forInheritance: true });
    expect(g).toMatchObject({ marriageBirthDeduction: E, giftTaxBase: 0, doneeRelation: "lineal_descendant" });
  });

  it("실제로 공제되지 않은 §53의2는 싣지 않는다 — 3천만 증여 + 혼인 7천만(관계 3천만·혼인 3천만·합계 3천만 → 혼인 몫 0)", () => {
    const r = rec("r1", form("2024-08-12", 30_000_000, "70000000"));
    const detail = (r.resultData as { deductionDetail: { relationDeduction: number; marriageBirthDeduction: number; totalDeduction: number } }).deductionDetail;
    expect([detail.relationDeduction, detail.marriageBirthDeduction, detail.totalDeduction]).toEqual([30_000_000, 30_000_000, 30_000_000]);
    const { candidates } = filterInheritancePriorGiftCandidates([r], "2026-06-01", []);
    expect(candidates[0].marriageBirthDeduction).toBeUndefined();
  });

  it("혼인 공제 없는 이력 → 필드 없음", () => {
    const { candidates } = filterInheritancePriorGiftCandidates([rec("r1", form("2024-03-01", 1.5 * E, ""))], "2026-06-01", []);
    expect(candidates[0].marriageBirthDeduction).toBeUndefined();
    expect(candidateToPriorGifts(candidates[0], { forInheritance: true })[0].marriageBirthDeduction).toBeUndefined();
  });
});

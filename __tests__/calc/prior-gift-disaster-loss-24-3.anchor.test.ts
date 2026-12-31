/**
 * 상속세 §24 3호 — 사전증여 기간 증여세 재해손실공제(상증법 §54) 수동 칸 · 안내 · ⑧ 비차단 경고 anchor (2026-12-19)
 *
 * §24 3호(현행 2026.1.2. 시행본): 「…제53조, 제53조의2 또는 제54조에 따라 공제받은 금액이 있으면 그 증여재산가액에서 그 공제받은 금액을 뺀 가액」.
 * 엔진(무변경)은 「사전증여 증여재산공제 합계」 직접 입력(priorGiftDeductionTotal)이 꺼져 있으면 과세표준 있는 행의 공제를
 * 「가액 − 그 회차 과세표준」으로 센다 — 이력에서 불러온 행은 §54가 그 차액에 이미 들어 있다. 직접 입력이 켜져 있으면 그 값이
 * 자동 도출을 대신해 행 과세표준의 §54가 빠지므로 수동 §54 칸이 필요하다(검증자 경로 G).
 *
 * 이력은 운영 경로로 만든다 — 증여 폼 → ④ buildGiftTaxInput → calcGiftTax → resultData(JSON) → 상속 후보 → candidateToPriorGifts.
 * 증여: 2025-03-10 건물 3억(부 → 성년 자녀) · 2025-04-20 재해 손실 3천만 → §53 5천만 · §54 3천만 · 과세표준 2.2억.
 * 상속: 2025-06-01 개시 · 배우자·자녀 · 토지 7억(장례비 최소 5백만 → 과세가액 9.95억) · 공제 한도가 걸려 과세표준 = 순 차감액.
 *
 * | ID        | 입력                                              | 공제 합계   | 순 차감액   |
 * |-----------|---------------------------------------------------|-------------|-------------|
 * | S24-DL-1  | 이력 불러오기 행 · 수동 0                         | 80,000,000  | 220,000,000 |
 * | (이중)    | 이력 불러오기 행 · 수동 §54 3천만(경고 대상)      | 80,000,000  | 190,000,000 |
 * | S24-DL-2  | 과세표준 빈 행(직계비속 3억) · 수동 §54 3천만      | 50,000,000  | 220,000,000 |
 * | G         | 이력 행 · 직접 입력 5천만 · §54 빈칸              | 50,000,000  | 250,000,000 |
 * | G2        | 이력 행 · 직접 입력 5천만 · §54 3천만              | 50,000,000  | 220,000,000 |
 * | S24-DL-4  | 특례(창업자금) 행만                               | 0           | 0           |
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM as GIFT_INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState as GiftFormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM as INH_INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState as InhFormState } from "@/components/calc/inheritance/shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { priorGiftDisasterLossDoubleCountWarning } from "@/lib/calc/prior-gift-disaster-loss-rule";
import { PRIOR_GIFT_DISASTER_LOSS_DOUBLE_WARNING } from "@/lib/calc/prior-gift-disaster-loss-rule";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const DEATH = "2025-06-01";
const GIFT_DATE = "2025-03-10";

const S: Heir = { id: "s", name: "배우자", relation: "spouse", residentNumber: "6001012234567" } as Heir;
const A: Heir = { id: "a", name: "자녀A", relation: "child", residentNumber: "8501011234567" } as Heir;
/** 배우자 + 자녀 — 일괄공제 5억 + 배우자 최소 5억 = 10억이 한도(9.95억 − 순 차감액)를 넘어 한도가 과세표준을 정한다 */
const HEIRS = [S, A];

function giftRecord(id: string, loss: number): CalculationRecord {
  const bld = {
    id: "b", category: "real_estate_building", name: "건물", marketValue: 3 * EOK,
    ...(loss > 0 ? { giftDisasterLoss: { lossValue: loss, disasterDate: "2025-04-20" } } : {}),
  } as unknown as EstateItem;
  const form = { ...GIFT_INITIAL_FORM, giftDate: GIFT_DATE, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: [bld] } as GiftFormState;
  const result = calcGiftTax(buildGiftTaxInput(form));
  return {
    id, taxType: "gift", clientId: null,
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(result)),
    createdAt: "2026-01-01T00:00:00Z", title: id,
  } as unknown as CalculationRecord;
}

function importedRows(rec: CalculationRecord): PriorGift[] {
  const { candidates, warnings } = filterInheritancePriorGiftCandidates([rec], DEATH, [], "male");
  const c = candidates.find((x) => x.calculationId === rec.id);
  if (!c) throw new Error(`상속 모드 후보 없음: ${JSON.stringify(warnings)}`);
  return candidateToPriorGifts(c, { forInheritance: true }).map((g) => ({ ...g, doneeId: "a", beneficiaryType: "heir" as const, isHeir: true }));
}

/** 과세표준 칸이 빈 행 — 화면 「자동 도출 (§53 관계공제)」 */
const blankRow: PriorGift = {
  giftDate: GIFT_DATE, giftAmount: 3 * EOK, giftTaxPaid: 0, isHeir: true, beneficiaryType: "heir",
  doneeId: "a", doneeRelation: "lineal_descendant",
} as unknown as PriorGift;

/** 창업자금 특례 행 — 증여일 시행본 특례 공제 5억 → 과세표준 0 */
const specialRow: PriorGift = {
  giftDate: GIFT_DATE, giftAmount: 3 * EOK, giftTaxPaid: 0, isHeir: true, beneficiaryType: "heir",
  doneeId: "a", specialTreatmentType: "startup",
} as unknown as PriorGift;

/** 영리법인 수증 행 — 화면에 과세표준 칸이 없다(GiftRowEditor `!isCorporate` 게이트). 정제(applyCorporateGiftTaxBase)가 과세표준 = 가액으로 채운다 */
const corporateRow: PriorGift = {
  giftDate: GIFT_DATE, giftAmount: 3 * EOK, giftTaxPaid: 0, isHeir: false, beneficiaryType: "corporate",
} as unknown as PriorGift;

function limit(rows: PriorGift[], ded: { priorGiftDeductionTotal?: number; disasterLossDeduction?: number } = {}) {
  const input = {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: 7 * EOK } as unknown as EstateItem],
    heirs: HEIRS,
    preGiftsWithin10Years: rows,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: HEIRS, deathDate: DEATH, ...ded },
    creditInput: { priorGifts: rows, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
  const r = calcInheritanceTax(input);
  const d = r.deductionDetail.deductionLimitDetail!;
  return {
    total: d.totalPriorGiftAmount,
    pgd: d.priorGiftDeductionTotal,
    disaster: d.disasterLossDeduction,
    net: d.netPriorGiftDeducted,
    ceiling: d.ceiling,
    taxBase: r.taxBase,
  };
}

function inhForm(rows: PriorGift[], f: { override?: string; disaster?: string } = {}): InhFormState {
  return {
    ...INH_INITIAL_FORM,
    deathDate: DEATH,
    heirs: HEIRS,
    priorGifts: rows,
    priorGiftDeductionTotal: f.override ?? "",
    disasterLossDeduction: f.disaster ?? "",
  } as InhFormState;
}

const REC = giftRecord("G54", 30_000_000);

describe("전제 — 증여 이력과 불러온 행", () => {
  it("증여 결과: ㉛ §54 30,000,000 · 과세표준 220,000,000", () => {
    const r = REC.resultData as unknown as { disasterLossDeduction: number; taxBase: number };
    expect([r.disasterLossDeduction, r.taxBase]).toEqual([30_000_000, 220_000_000]);
  });

  it("상속 불러오기 행: 가액 300,000,000 · 과세표준 220,000,000(§53 5천만 + §54 3천만 반영)", () => {
    expect(importedRows(REC).map((g) => [g.giftAmount, g.giftTaxBase])).toEqual([[3 * EOK, 220_000_000]]);
  });
});

describe("§24 3호 엔진 경로(무변경) — 수동 §54 칸이 맞는 경우·틀리는 경우", () => {
  it("S24-DL-1 이력 행 · 수동 0 → 공제 80,000,000(§53+§54) · 순 차감액 220,000,000", () => {
    expect(limit(importedRows(REC))).toMatchObject({ total: 3 * EOK, pgd: 80_000_000, disaster: 0, net: 220_000_000, ceiling: 775_000_000, taxBase: 220_000_000 });
  });

  it("이력 행 · 수동 §54 3천만 → 순 차감액 190,000,000(3천만 이중 차감 — ⑧ 경고 대상)", () => {
    expect(limit(importedRows(REC), { disasterLossDeduction: 30_000_000 })).toMatchObject({ pgd: 80_000_000, disaster: 30_000_000, net: 190_000_000, ceiling: 805_000_000, taxBase: 190_000_000 });
  });

  it("S24-DL-2 과세표준 빈 행 · 수동 §54 3천만 → 공제 50,000,000 + 3천만 · 순 차감액 220,000,000", () => {
    expect(limit([blankRow], { disasterLossDeduction: 30_000_000 })).toMatchObject({ pgd: 50_000_000, disaster: 30_000_000, net: 220_000_000, ceiling: 775_000_000 });
  });

  it("G 이력 행 · 직접 입력 5천만 · §54 빈칸 → 순 차감액 250,000,000(행 과세표준의 §54가 빠짐)", () => {
    expect(limit(importedRows(REC), { priorGiftDeductionTotal: 50_000_000 })).toMatchObject({ pgd: 50_000_000, disaster: 0, net: 250_000_000, ceiling: 745_000_000, taxBase: 250_000_000 });
  });

  it("G2 이력 행 · 직접 입력 5천만 · §54 3천만 → 순 차감액 220,000,000 · 과세표준 220,000,000", () => {
    expect(limit(importedRows(REC), { priorGiftDeductionTotal: 50_000_000, disasterLossDeduction: 30_000_000 })).toMatchObject({
      pgd: 50_000_000, disaster: 30_000_000, net: 220_000_000, ceiling: 775_000_000, taxBase: 220_000_000,
    });
  });

  it("S24-DL-4 특례(창업자금) 행만 → §24 3호 가액·공제 0 · 순 차감액 0 / 이력 행과 섞여도 이력 행 값 그대로(220,000,000)", () => {
    expect(limit([specialRow])).toMatchObject({ total: 0, pgd: 0, net: 0 });
    expect(limit([specialRow, ...importedRows(REC)])).toMatchObject({ total: 3 * EOK, pgd: 80_000_000, net: 220_000_000 });
  });
});

describe("⑧ 비차단 경고 — 직접 입력 꺼짐 && §54 > 0 && 대상 행이 전부 과세표준 입력 행", () => {
  const warn = (f: InhFormState) => priorGiftDisasterLossDoubleCountWarning(f);

  it("이력 행만 · §54 3천만 → 경고", () => {
    expect(warn(inhForm(importedRows(REC), { disaster: "30,000,000" }))).toBe(PRIOR_GIFT_DISASTER_LOSS_DOUBLE_WARNING);
  });

  it("직접 입력 켬(G2) → 경고 없음", () => {
    expect(warn(inhForm(importedRows(REC), { override: "50,000,000", disaster: "30,000,000" }))).toBeNull();
  });

  // 종전 기대값은 경고 — 0을 빈칸으로 보고 자동 도출했기 때문이다. 이제 0은 0원으로 보낸다(사용자 결정 2026-12-25)
  it("직접 입력 칸 0 → 자동 도출을 대신하므로 경고 없음", () => {
    expect(warn(inhForm(importedRows(REC), { override: "0", disaster: "30,000,000" }))).toBeNull();
  });

  it("과세표준 빈 행이 하나라도 있으면(S24-DL-2·혼합) → 경고 없음", () => {
    expect(warn(inhForm([blankRow], { disaster: "30,000,000" }))).toBeNull();
    expect(warn(inhForm([blankRow, ...importedRows(REC)], { disaster: "30,000,000" }))).toBeNull();
  });

  it("§54 칸 비었거나 0 → 경고 없음", () => {
    expect(warn(inhForm(importedRows(REC)))).toBeNull();
    expect(warn(inhForm(importedRows(REC), { disaster: "0" }))).toBeNull();
  });

  it("체크리스트에서 §54 항목을 끔(값은 남음 — ④가 보내지 않음) → 경고 없음", () => {
    const f = { ...inhForm(importedRows(REC), { disaster: "30,000,000" }), deductionChecklistOverrides: { disasterAdjust: false } } as InhFormState;
    expect(warn(f)).toBeNull();
  });

  it("특례 행은 판정에서 뺀다 — 특례 행 + 이력 행이면 경고 · 특례 행만이면 경고 없음", () => {
    expect(warn(inhForm([specialRow, ...importedRows(REC)], { disaster: "30,000,000" }))).toBe(PRIOR_GIFT_DISASTER_LOSS_DOUBLE_WARNING);
    expect(warn(inhForm([specialRow], { disaster: "30,000,000" }))).toBeNull();
  });

  it("§13 기간 밖 빈 행은 판정에서 뺀다 — 11년 전 빈 행 + 이력 행이면 경고", () => {
    const old = { ...blankRow, giftDate: "2014-01-01" } as PriorGift;
    expect(warn(inhForm([old, ...importedRows(REC)], { disaster: "30,000,000" }))).toBe(PRIOR_GIFT_DISASTER_LOSS_DOUBLE_WARNING);
  });

  it("영리법인 행은 판정에서 뺀다 — 정제본 과세표준 = 가액이라 §24 3호 공제 0(§54가 들어 있지 않음) · 영리법인 행만이면 경고 없음 · 이력 행과 섞이면 경고", () => {
    expect(normalizeInheritancePriorGifts([corporateRow]).map((g) => g.giftTaxBase)).toEqual([3 * EOK]);
    expect(limit(normalizeInheritancePriorGifts([corporateRow]))).toMatchObject({ total: 3 * EOK, pgd: 0 });
    expect(warn(inhForm([corporateRow], { disaster: "30,000,000" }))).toBeNull();
    expect(warn(inhForm([corporateRow, ...importedRows(REC)], { disaster: "30,000,000" }))).toBe(PRIOR_GIFT_DISASTER_LOSS_DOUBLE_WARNING);
    expect(warn(inhForm([corporateRow, blankRow], { disaster: "30,000,000" }))).toBeNull();
  });
});

/**
 * N-17 — 칸 안내의 근거. 2026-08-10 상속 · 아들 현금 8억 · 딸 2019-05-01 증여 6억(§54 1억).
 * 칸은 §24 한도만 바꾸고, 행에 과세표준·기납부를 직접 넣어야 상속인별 배분과 §28이 따라온다.
 */
describe("N-17 §54 칸과 행 직접 입력의 차이", () => {
  const son = { id: "son", relation: "child", name: "아들", birthDate: "1970-04-04", isHeir: true } as Heir;
  const dau = { id: "dau", relation: "child", name: "딸", birthDate: "1973-07-07", isHeir: true } as Heir;
  const run = (over: Partial<PriorGift>, ded: object = {}) => {
    const gifts = normalizeInheritancePriorGifts([
      { giftDate: "2019-05-01", giftAmount: 6 * EOK, giftTaxPaid: 80_000_000, isHeir: true, doneeId: "dau", beneficiaryType: "heir", doneeRelation: "lineal_descendant", ...over } as PriorGift,
    ]);
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-08-10",
      estateItems: [{ id: "c", category: "cash", name: "현금", marketValue: 8 * EOK, heirAllocations: [{ heirId: "son", amount: 8 * EOK }] }],
      funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs: [son, dau],
      deductionInput: { heirs: [son, dau], ...ded }, creditInput: { priorGifts: gifts, isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    const per = r.heirAllocationResult!.perHeir;
    return [per.dau.finalTax, per.son.finalTax, r.finalTax];
  };
  const manual = { giftTaxBase: 4.5 * EOK, priorGiftTaxBaseInputMode: "manual" as const };

  it("칸에 1억을 넣어도 상속인별 금액은 그대로다(한도가 걸리지 않는 구성)", () => {
    expect(run({}, { disasterLossDeduction: EOK })).toEqual(run({}));
  });

  it("행에 과세표준 4.5억·기납부 8천만을 직접 넣으면 배분이 바뀐다 · 총액은 같다", () => {
    expect(run(manual)).toEqual([24_087_430, 100_557_570, 124_645_000]);
  });

  it("과세표준만 넣고 기납부를 자동값(1.05억)으로 두면 총액이 달라진다 — 둘 다 넣어야 한다", () => {
    expect(run({ ...manual, giftTaxPaid: 105_000_000 })).toEqual([0, 100_557_570, 100_557_570]);
  });
});

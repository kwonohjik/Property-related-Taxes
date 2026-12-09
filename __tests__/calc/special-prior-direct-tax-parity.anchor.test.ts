/**
 * 상속세 사전증여 특례 행 — 자동값을 계산하지 않는 행의 기납부 증여세 직접 입력 차단 (RO2612 확인 필요 2 리뷰 반영)
 *
 * 자동값을 계산하지 않는 특례 행(prior-gift-auto-tax.ts `specialPriorGiftDirectTaxReason`):
 *   - 조특법 §30의6② 가업승계 수증자 2명 이상 — 「…거주자가 2인 이상인 경우에는 각 거주자가 증여받은 주식등을 1인이 모두
 *     증여받은 것으로 보아 증여세를 부과한다. 이 경우 각 거주자가 납부하여야 하는 증여세액은 대통령령으로 정하는 방법에 따라
 *     계산한 금액으로 한다.」 <신설 2019.12.31> · 법률 제16835호 부칙 §2④ 「이 법 중 상속세 및 증여세에 관한 개정규정은 이 법
 *     시행 이후 상속이 개시되거나 증여받는 경우부터 적용한다」(시행 2020.1.1.) — 2020.1.1. 이후 증여 행만.
 *     (2026-12-09 KoreanLaw MCP — MST 212779 본문·부칙 원문)
 *   - 수증자 미선택 행 — 같은 수증자의 앞 특례 증여(합산)·다른 수증자를 가릴 수 없다.
 * 이 행의 기납부 증여세가 비었는데 그 행 혼자 특례 세액이 0보다 크거나(각자 세액·합산 세액은 그보다 작을 수 없다),
 * 예전 일반 산식 자동값이 남아 있으면 ⑧ validateInheritanceTaxInput과 ⑫ refineInheritanceRequiredInputs가 같은 술어로 막는다.
 *
 * RO2612 별건 3(사용자 결정 3): 「상속인에게 증여」 켜진 특례 행은 수증자 선택 필수 — 그 행은 ⑧이 수증자 문구로 먼저 막는다
 * (special-prior-donee-required.anchor.test.ts). 직접 입력 차단 안전망은 토글 꺼진 행(상속인이 아닌 사람)으로 옮겨 유지하고,
 * 토글 켜진 미선택 행의 「직접 입력하면 통과」 단언은 차단 단언으로 바꿨다(직접 입력으로는 더 이상 통과하지 않는다).
 * 통과 단언은 ⑧ null·⑫ 이슈 0건으로 강화했다(옛 두 문구 부재만 보면 새 문구로 막혀도 초록으로 남는다).
 *
 * 수정 전(이 브랜치 695a6d26d): 아래 차단 사례가 모두 ⑧ null·⑫ 통과 — 예전 값이면 일반 산식 세액이, 형제 행을 고친 뒤면 0이
 * §30의5⑩ 공제로 엔진에 갔다(같은 저장 데이터인데 결정세액 5,099,775,000 / 7,054,325,000).
 */
import { describe, expect, it } from "vitest";

import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax";
import { refreshAggregatedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { specialPriorGiftDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { SPECIAL_PRIOR_MULTI_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_NO_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { checkSpecialTreatmentDoneeRule } from "@/lib/calc/special-treatment-era-rule";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const A: Heir = { id: "a", name: "자녀A", relation: "child", residentNumber: "8001011234567" } as Heir;
const B: Heir = { id: "b", name: "자녀B", relation: "child", residentNumber: "8201011234567" } as Heir;
const DEATH = "2025-06-01";

const fb = (giftDate: string, giftAmount: number, giftTaxPaid: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "a",
  doneeRelation: "lineal_descendant",
  giftAmount,
  giftTaxBase: Math.max(0, giftAmount - 10 * EOK), // 과세표준 직접 입력(§30의6② 과세표준 자동 도출 차단은 별개 검사)
  giftTaxPaid,
  specialTreatmentType: "family_business",
  ...over,
});
const input = (gifts: PriorGift[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "c", category: "cash", name: "현금", marketValue: 100 * EOK } as EstateItem],
    heirs: [A, B],
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [A, B], deathDate: DEATH },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const zodIssues = (i: InheritanceTaxInput) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
  return z.success ? [] : z.error.issues.map((x) => ({ path: x.path.join("."), message: x.message }));
};
/** ⑧ 문구와 ⑫ 두 경로(preGiftsWithin10Years·creditInput.priorGifts)가 같은 회차·같은 문구인지 */
function expectBlocked(gifts: PriorGift[], at: number, note: string) {
  const i = input(gifts);
  expect(validateInheritanceTaxInput(i)).toBe(`사전증여 ${at + 1}: ${note}`);
  const issues = zodIssues(i);
  expect(issues).toContainEqual({ path: `preGiftsWithin10Years.${at}.giftTaxPaid`, message: note });
  expect(issues).toContainEqual({ path: `creditInput.priorGifts.${at}.giftTaxPaid`, message: note });
}
/** 통과 — ⑧ null·⑫ 이슈 0건(강한 단언) */
function expectNotBlocked(gifts: PriorGift[]) {
  const i = input(gifts);
  expect(validateInheritanceTaxInput(i)).toBeNull();
  expect(zodIssues(i)).toEqual([]);
}
/** 「상속인에게 증여」 켜진 미선택 특례 행 — ⑧ 첫 문구 = 수증자 문구, ⑫ 두 경로 doneeId */
function expectDoneeRequired(gifts: PriorGift[], at: number) {
  const i = input(gifts);
  const note = checkSpecialTreatmentDoneeRule(gifts[at]) as string;
  expect(note).toMatch(/수증자를 선택하세요\.$/);
  expect(validateInheritanceTaxInput(i)).toBe(`사전증여 ${at + 1}: ${note}`);
  const issues = zodIssues(i);
  expect(issues).toContainEqual({ path: `preGiftsWithin10Years.${at}.doneeId`, message: note });
  expect(issues).toContainEqual({ path: `creditInput.priorGifts.${at}.doneeId`, message: note });
}

describe("§30의6② 가업승계 수증자 2명 이상(2020.1.1. 이후 증여) — 리뷰 재현", () => {
  // 예전 일반 산식 자동값: (50억 − 5천만) × 50% − 4.6억
  const legacy = autoComputePriorGiftTax(50 * EOK, "lineal_descendant", "2021-06-01");
  const stored = [fb("2021-06-01", 50 * EOK, legacy), fb("2021-06-01", 50 * EOK, legacy, { doneeId: "b" })];

  it("전제 — 예전 값이 남은 저장 데이터를 엔진에 그대로 넣으면 결정세액이 그 값에 따라 달라진다", () => {
    expect(legacy).toBe(2_015_000_000);
    expect(applySpecialPriorGiftTaxMigration(stored)).toBe(stored); // 다수 수증자 행은 교체하지 않는다
    expect(calcInheritanceTax(input(stored)).finalTax).toBe(5_099_775_000);
    // 형제 행(2번째)만 고친 뒤 목록 갱신 결과 [0, 2,015,000,000] — 고치지 않은 1번째 행의 공제가 0이 된다
    expect(calcInheritanceTax(input([{ ...stored[0], giftTaxPaid: 0 }, stored[1]])).finalTax).toBe(7_054_325_000);
  });

  it("예전 일반 산식 값이 남아 있으면 ⑧·⑫가 막는다", () => {
    expect(specialPriorGiftDirectTaxReason(stored, 0)).toBe("multi_donee");
    expectBlocked(stored, 0, SPECIAL_PRIOR_MULTI_DONEE_NOTE);
  });

  it("형제 행을 고친 뒤 목록 갱신이 이 행 자동값을 0으로 비워도 ⑧·⑫가 막는다(같은 저장 데이터 → 어느 경로든 차단)", () => {
    // 형제 행 금액은 한도 안(50억 + 45억 ≤ 2021 한도 100억)으로 둔다 — RO2612 별건 2(§30의6② 1인 의제 한도 누적)부터
    // 51억(합 101억)이면 ⑧ 첫 문구가 한도 문구로 바뀐다. 이 테스트의 검사 대상은 직접 입력 차단이라 단언은 그대로 두고 픽스처만 바꿨다.
    const next = [stored[0], { ...stored[1], giftAmount: 45 * EOK }];
    const out = refreshAggregatedPriorGiftTaxes(stored, next);
    expect(out[0].giftTaxPaid).toBe(0);
    expectBlocked(out, 0, SPECIAL_PRIOR_MULTI_DONEE_NOTE);
  });

  it("직접 입력한 값(예전 자동값이 아님)·이력에서 불러온 행은 통과", () => {
    expectNotBlocked([fb("2021-06-01", 50 * EOK, 250_000_000), fb("2021-06-01", 50 * EOK, 250_000_000, { doneeId: "b" })]);
    expectNotBlocked(stored.map((g) => ({ ...g, sourceCalculationId: "calc-1" })));
  });

  it("2020.1.1. 전 증여 행은 1인 의제 규정이 없어 수증자마다 특례 자동값을 계산한다(2인 이상 처리 방법은 확인 필요)", () => {
    const pre = [fb("2015-06-01", 20 * EOK, 0), fb("2015-06-01", 20 * EOK, 0, { doneeId: "b" })];
    expect(specialPriorGiftDirectTaxReason(pre, 0)).toBeNull();
    // 2015 가업: (20억 − 5억) × 10%
    expect(autoComputePriorGiftTaxInList(pre, 0)).toBe(150_000_000);
    expect(autoComputePriorGiftTaxInList(pre, 1)).toBe(150_000_000);
  });
});

describe("수증자 미선택 특례 행 — 자동값을 채우지 않고 직접 입력을 요구한다", () => {
  // 직접 입력 안전망 — 토글 꺼진 행(상속인이 아닌 사람)에만 남는다. 토글 켜진 행은 수증자 문구가 먼저(expectDoneeRequired)
  const noDonee = (g: PriorGift): PriorGift => ({ ...g, doneeId: undefined, isHeir: false, beneficiaryType: "legatee" });
  const heirNoDonee = (g: PriorGift): PriorGift => ({ ...g, doneeId: undefined });

  it("가업 2012 25억 2회(수증자 미선택) — 자동값 0, 비어 있으면 ⑧·⑫ 차단", () => {
    const gifts = [noDonee(fb("2012-06-01", 25 * EOK, 0)), noDonee(fb("2013-06-01", 5 * EOK, 0))];
    expect(specialPriorGiftDirectTaxReason(gifts, 0)).toBe("no_donee");
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(0);
    expectBlocked(gifts, 0, SPECIAL_PRIOR_NO_DONEE_NOTE);
    // 같은 행이 「상속인에게 증여」 켜짐이면 수증자 문구가 먼저(⑫는 직접 입력 문구도 함께)
    const heirRows = gifts.map((g) => ({ ...g, isHeir: true, beneficiaryType: "heir" as const }));
    expectDoneeRequired(heirRows, 0);
    expect(zodIssues(input(heirRows))).toContainEqual({ path: "preGiftsWithin10Years.0.giftTaxPaid", message: SPECIAL_PRIOR_NO_DONEE_NOTE });
  });

  it("창업 2016 20억 + 2017 20억(수증자 미선택) — 2회차에 1회차 세액만 남아 있어도(합산 세액보다 작다) 비어 있으면 차단", () => {
    const gifts = [
      noDonee(fb("2016-06-01", 20 * EOK, 150_000_000, { specialTreatmentType: "startup" })),
      noDonee(fb("2017-06-01", 20 * EOK, 0, { specialTreatmentType: "startup" })),
    ];
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(0);
    expectBlocked(gifts, 1, SPECIAL_PRIOR_NO_DONEE_NOTE);
    // 상속인이 아닌 사람의 행은 신고서 값을 직접 넣으면 통과
    expectNotBlocked([gifts[0], { ...gifts[1], giftTaxPaid: 200_000_000 }]);
    // 「상속인에게 증여」 켜진 행은 직접 입력해도 수증자를 고르기 전에는 차단(RO2612 별건 3 — 종전 통과 단언 반전)
    const heirRows = [
      heirNoDonee(fb("2016-06-01", 20 * EOK, 150_000_000, { specialTreatmentType: "startup" })),
      heirNoDonee(fb("2017-06-01", 20 * EOK, 200_000_000, { specialTreatmentType: "startup" })),
    ];
    expectDoneeRequired(heirRows, 0);
  });

  it("그 행 혼자 특례 세액이 0인 금액(창업 2012 3억 — 공제 5억 이하)은 0이어도 직접 입력을 요구하지 않는다", () => {
    const row = fb("2012-06-01", 3 * EOK, 0, { specialTreatmentType: "startup", giftTaxBase: undefined });
    expectNotBlocked([noDonee(row)]);
    // 「상속인에게 증여」 켜진 행은 수증자 미선택으로 차단(RO2612 별건 3 — 종전 통과 단언 반전)
    expectDoneeRequired([heirNoDonee(row)], 0);
  });
});

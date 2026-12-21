/**
 * 상속세 사전증여 가업승계 특례 행 — 2020.1.1. 이후 증여는 수증자가 달라도 1인 의제로 한도 누적 (RO2612 별건 2, 사용자 결정 2-1)
 *
 * 법령(2026-12-10 KoreanLaw MCP 원문 — 조사·검증 재확인):
 *   - 조특법 §30의6② 「제1항을 적용할 때 주식등을 증여받고 가업을 승계한 거주자가 2인 이상인 경우에는 각 거주자가 증여받은
 *     주식등을 1인이 모두 증여받은 것으로 보아 증여세를 부과한다.」<신설 2019.12.31> — ①의 한도(「…을 한도로 한다」)가
 *     1인 의제 합계에 걸린다.
 *   - 법률 제16835호 부칙 §2④ 「이 법 시행 이후 상속이 개시되거나 증여받는 경우부터 적용한다」(시행 2020.1.1.).
 *   - 사용자 결정 2-1: 2020.1.1. 이후 증여 행끼리만 더한다(수증자 무관·토글 꺼진 행 포함·회사 구분 칸 없음). 2020.1.1. 전
 *     다른 수증자 행은 막지 않고 「포함 여부 확인 필요」 행 안내.
 * 같은 수증자 앞 회차(`earlierSameDoneeSpecialIndices`)는 자동 세액도 쓰므로 그대로 두고 한도 검사 안에서만 더한다.
 * 이 검사는 입력을 막을 뿐 통과하던 입력의 결정세액은 바꾸지 않는다(아래 통과 사례 결정세액 고정).
 *
 * 수정 전(이 브랜치 37a121eed): 「차단」 사례가 모두 ⑧ null·⑫ 통과 — 같은 날 A 60억·B 60억(2021)은 결정세액
 * 8,426,875,000으로 한도 100억 초과분까지 특례(기간 무관 가산·§30의5⑩ 전액 공제)로 계산됐다.
 */
import { describe, expect, it } from "vitest";

import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { checkSpecialTreatmentLimitRule } from "@/lib/calc/special-treatment-era-rule";
import { familyBusinessPre2020OtherDoneeNotice } from "@/lib/calc/special-treatment-era-rule";
import { FAMILY_BUSINESS_PRE_2020_OTHER_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentNonHeirLimitNotice } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_NON_HEIR_LIMIT_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_NON_HEIR_FB_MULTI_DONEE_LIMIT_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { familyBusinessMultiDoneeGiftNotice } from "@/lib/calc/special-treatment-era-rule";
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

/** 가업승계 특례 행 — 과세표준·기납부 증여세 직접 입력(§30의6② 자동 도출·자동값 차단은 별개 검사) */
const fb = (giftDate: string, giftAmount: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "a",
  doneeRelation: "lineal_descendant",
  giftAmount,
  giftTaxBase: Math.max(0, giftAmount - 5 * EOK),
  giftTaxPaid: 4 * EOK,
  specialTreatmentType: "family_business",
  ...over,
});
const toB = { doneeId: "b" };
/** 상속인이 아닌 사람(「상속인에게 증여」 꺼짐·수증자 미선택) */
const nonHeir: Partial<PriorGift> = { doneeId: undefined, isHeir: false, beneficiaryType: "legatee" };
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
function expectLimitBlocked(gifts: PriorGift[], at: number): string {
  const msg = checkSpecialTreatmentLimitRule(gifts, at) as string;
  expect(msg).toContain("「일반 증여」 행으로 나눠 입력하세요");
  const i = input(gifts);
  expect(validateInheritanceTaxInput(i)).toBe(`사전증여 ${at + 1}: ${msg}`);
  const issues = zodIssues(i);
  expect(issues).toContainEqual({ path: `preGiftsWithin10Years.${at}.specialTreatmentType`, message: msg });
  expect(issues).toContainEqual({ path: `creditInput.priorGifts.${at}.specialTreatmentType`, message: msg });
  return msg;
}
function expectPass(gifts: PriorGift[]) {
  const i = input(gifts);
  expect(validateInheritanceTaxInput(i)).toBeNull();
  expect(zodIssues(i)).toEqual([]);
}

describe("§30의6② 2020.1.1. 이후 가업승계 특례 — 다른 수증자 행까지 더해 한도 검사", () => {
  it("같은 날 A 60억·B 60억(2021, 한도 100억) → 사전증여 2 차단 + 같은 날 증여분 전체 안내", () => {
    const gifts = [fb("2021-06-01", 60 * EOK, { giftTaxPaid: 8 * EOK }), fb("2021-06-01", 60 * EOK, { ...toB, giftTaxPaid: 8 * EOK })];
    expect(checkSpecialTreatmentLimitRule(gifts, 0)).toBeNull();
    const msg = expectLimitBlocked(gifts, 1);
    expect(msg).toContain("2020.1.1. 이후 가업승계 특례 증여는 수증자가 달라도 1인이 모두 받은 것으로 보므로(조특법 §30의6②)");
    expect(msg).toContain("12,000,000,000원");
    expect(msg).toContain("100억원");
    expect(msg).toContain("같은 날 증여분 전체를 증여세 신고서대로 나눠 입력하세요");
    expect(msg).toContain("다른 부모가 한 가업승계 특례 증여는 더하지 못합니다");
    // 입력 순서를 바꿔도 뒤 행(입력 순)이 막힌다
    expectLimitBlocked([gifts[1], gifts[0]], 1);
  });

  it("순차 A 2020-06-01 60억 · B 2021-06-01 50억 → 사전증여 2 차단(같은 날 문구 없음)", () => {
    const msg = expectLimitBlocked([fb("2020-06-01", 60 * EOK), fb("2021-06-01", 50 * EOK, toB)], 1);
    expect(msg).toContain("11,000,000,000원");
    expect(msg).not.toContain("같은 날");
  });

  it("경계 — 앞 수증자 증여일 2020-01-01은 더하고 2019-12-31은 더하지 않는다(행 안내만)", () => {
    expectLimitBlocked([fb("2020-01-01", 60 * EOK), fb("2021-06-01", 50 * EOK, toB)], 1);
    const pre = [fb("2019-12-31", 60 * EOK), fb("2021-06-01", 50 * EOK, toB)];
    expectPass(pre);
    expect(familyBusinessPre2020OtherDoneeNotice(pre, 1)).toBe(FAMILY_BUSINESS_PRE_2020_OTHER_DONEE_NOTE);
    expect(familyBusinessPre2020OtherDoneeNotice(pre, 0)).toBeNull(); // 2020 전 행 자신에는 없음
    expect(FAMILY_BUSINESS_PRE_2020_OTHER_DONEE_NOTE).toContain("해석례가 없습니다 — 확인 필요");
  });

  it("A 2019 60억 · B 2021 50억 → 통과 + 행 안내, 결정세액 불변", () => {
    const gifts = [fb("2019-06-01", 60 * EOK, { giftTaxPaid: 8 * EOK }), fb("2021-06-01", 50 * EOK, { ...toB, giftTaxPaid: 6 * EOK })];
    expectPass(gifts);
    expect(familyBusinessPre2020OtherDoneeNotice(gifts, 1)).toBe(FAMILY_BUSINESS_PRE_2020_OTHER_DONEE_NOTE);
    // 같은 수증자의 2020 전 행은 종전대로 같은 수증자 누적이라 안내 없음
    expect(familyBusinessPre2020OtherDoneeNotice([fb("2019-06-01", 30 * EOK), fb("2021-06-01", 50 * EOK)], 1)).toBeNull();
  });

  it("토글 꺼진 행(상속인이 아닌 사람·수증자 미선택)도 1인 의제 누적에 들어간다", () => {
    const gifts = [fb("2021-06-01", 60 * EOK), fb("2021-07-01", 60 * EOK, nonHeir)];
    expect(checkSpecialTreatmentLimitRule(gifts, 1)).toContain("§30의6②");
    // 토글 꺼진 행이 앞이어도 뒤 상속인 행 누적에 들어간다
    expect(checkSpecialTreatmentLimitRule([fb("2021-06-01", 60 * EOK, nonHeir), fb("2021-07-01", 60 * EOK)], 1)).toContain("§30의6②");
    // 토글 꺼진 행 안내 — 2020 이후 가업 행은 「누적 검사를 할 수 없다」가 아니라 1인 의제 누적 안내
    expect(specialTreatmentNonHeirLimitNotice(gifts[1])).toBe(SPECIAL_PRIOR_NON_HEIR_FB_MULTI_DONEE_LIMIT_NOTE);
    expect(specialTreatmentNonHeirLimitNotice(fb("2019-06-01", 10 * EOK, nonHeir))).toBe(SPECIAL_PRIOR_NON_HEIR_LIMIT_NOTE);
    expect(specialTreatmentNonHeirLimitNotice({ ...fb("2021-06-01", 10 * EOK, nonHeir), specialTreatmentType: "startup" })).toBe(
      SPECIAL_PRIOR_NON_HEIR_LIMIT_NOTE,
    );
  });

  it("한도 안 A 40억·B 40억(2021) → 통과, 결정세액 7,262,875,000 그대로", () => {
    const gifts = [fb("2021-06-01", 40 * EOK), fb("2021-06-01", 40 * EOK, toB)];
    expectPass(gifts);
    expect(calcInheritanceTax(input(gifts)).finalTax).toBe(7_262_875_000);
  });

  it("같은 수증자만 넘는 경우는 종전 문구(같은 수증자) 그대로", () => {
    const msg = checkSpecialTreatmentLimitRule([fb("2020-06-01", 60 * EOK), fb("2021-06-01", 50 * EOK)], 1) as string;
    expect(msg).toContain("같은 수증자가 받은 가업승계 특례 증여를 증여일 순서로 더하면 11,000,000,000원");
    expect(msg).not.toContain("§30의6②");
  });
});

describe("창업자금은 그대로 — 수증자별 누적", () => {
  it("창업 2023 A 60억·B 60억(고용 10명 이상 — 한도 100억) → 통과(다른 수증자 더하지 않음)", () => {
    const st = (d: string, v: number, over: Partial<PriorGift> = {}) =>
      fb(d, v, { specialTreatmentType: "startup", startupNewHiresAtLeast10: true, giftTaxBase: undefined, giftTaxPaid: 0, ...over });
    const gifts = [st("2023-06-01", 60 * EOK), st("2023-06-01", 60 * EOK, toB)];
    expect(checkSpecialTreatmentLimitRule(gifts, 0)).toBeNull();
    expect(checkSpecialTreatmentLimitRule(gifts, 1)).toBeNull();
    expect(familyBusinessPre2020OtherDoneeNotice(gifts, 1)).toBeNull();
  });
});

describe("증여세 계산기 ⑤ 안내(사용자 결정 2-2 — 안내만) 노출 조건", () => {
  it.each([
    ["family_business", "2020-01-01", true],
    ["family_business", "2021-06-01", true],
    ["family_business", "2019-12-31", false],
    ["startup", "2021-06-01", false],
    ["", "2021-06-01", false],
    ["family_business", "", false],
  ] as const)("%s %s → %s", (type, date, shown) => {
    const n = familyBusinessMultiDoneeGiftNotice(type, date);
    if (!shown) return expect(n).toBeNull();
    expect(n).toContain("조특령 §27의6②2호에 따라 그 사람을 수증자로 보아 계산합니다");
    expect(n).toContain("같은 가업의 주식");
    expect(n).toContain("같은 항 1호)는 이 계산기가 계산하지 않습니다 — 확인 필요.");
  });
});

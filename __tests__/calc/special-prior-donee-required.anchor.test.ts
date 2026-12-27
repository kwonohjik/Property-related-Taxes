/**
 * 상속세 사전증여 특례 행 — 「상속인에게 증여」가 켜진 창업자금·가업승계 특례 행은 수증자 선택 필수 (RO2612 별건 3 · 사용자 결정 3)
 *
 * 조특법 §30의5①(현행, 2026-12-09 KoreanLaw MCP 원문) 「…창업자금[증여세 과세가액 50억원(…100억원)을 한도로 하며 …] …
 * 이 경우 창업자금을 2회 이상 증여받거나 부모로부터 각각 증여받는 경우에는 각각의 증여세 과세가액을 합산하여 적용한다.」 —
 * 한도와 합산은 증여받는 거주자(수증자)별이라 수증자를 모르면 같은 사람의 앞 특례 증여를 가릴 수 없다.
 * 조특법 §30의6①(「…증여세 과세가액(다음 각 호의 구분에 따른 금액을 한도로 한다)…」)·②(「…거주자가 2인 이상인 경우에는 …
 * 1인이 모두 증여받은 것으로 보아…」) — 가업승계는 한도·2인 이상 수증 여부 판정에 수증자가 필요하다(① 후단 같은 합산 문장은
 * 없다 — 합산 근거는 별건 확인 필요라 문구에 인용하지 않는다).
 *
 * 범위: 「상속인에게 증여」(isHeir) 켜진 특례 행만. 영리법인 행은 기존 규칙(prior-gift-corporate-rule.ts — doneeId 필수)이,
 * 토글 꺼진 특례 행(상속인이 아닌 사람 — 예: 증여 뒤 먼저 사망한 자녀)은 막지 않고 행 안내만 한다(상속인 목록에 넣을 수 없다).
 *
 * 수정 전(이 브랜치 6413e8c59): S1·S2·S5 미선택·S8 모두 수증자 문구 없이 ⑧ 통과(또는 다른 문구가 먼저)·⑫ doneeId 경로 없음.
 * S1은 엔진 결정세액 6,583,875,000으로 계산됐다(수증자 A로 고르면 한도 초과로 차단되는 입력 — 같은 사람이면 60억 > 50억).
 */
import { describe, expect, it } from "vitest";

import { MANUAL_HEIR_WITHOUT_DONEE_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { FAMILY_BUSINESS_MULTI_DONEE_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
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

const STARTUP_DONEE =
  "창업자금 증여세 과세특례는 증여받은 사람별로 한도를 적용하고 같은 사람이 2회 이상 받으면 합산합니다(조특법 §30의5①) — 수증자를 선택하세요.";
const FB_DONEE =
  "가업승계 증여세 과세특례는 특례 한도·2인 이상 수증 여부(조특법 §30의6①·②) 판정에 수증자가 필요합니다 — 수증자를 선택하세요.";

/** 「상속인에게 증여」 켜진 창업자금 특례 행, 수증자 미선택 */
const sp = (giftDate: string, giftAmount: number, giftTaxPaid: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  giftAmount,
  giftTaxPaid,
  specialTreatmentType: "startup",
  ...over,
});
const offToggle = { isHeir: false, beneficiaryType: "legatee" as const };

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
const doneePaths = (i: InheritanceTaxInput) =>
  zodIssues(i)
    .filter((x) => x.path.endsWith(".doneeId"))
    .map((x) => x.path);

/** ⑧ 첫 문구 = 「사전증여 N: 문구」, ⑫ = 막힌 회차마다 두 경로(preGiftsWithin10Years·creditInput.priorGifts).doneeId 같은 문구 */
function expectDoneeBlocked(gifts: PriorGift[], blocked: number[], note: string) {
  const i = input(gifts);
  expect(validateInheritanceTaxInput(i)).toBe(`사전증여 ${blocked[0] + 1}: ${note}`);
  const issues = zodIssues(i);
  for (const at of blocked) {
    expect(issues).toContainEqual({ path: `preGiftsWithin10Years.${at}.doneeId`, message: note });
    expect(issues).toContainEqual({ path: `creditInput.priorGifts.${at}.doneeId`, message: note });
  }
  expect(doneePaths(i)).toHaveLength(blocked.length * 2);
}

describe("「상속인에게 증여」 켜진 특례 행 — 수증자 미선택 차단(⑧↔⑫ 짝)", () => {
  it("S1 창업 2016 30억 + 2017 30억 둘 다 미선택 — 전제: 수정 전에는 결정세액 6,583,875,000으로 계산됐다", () => {
    const gifts = [sp("2016-06-01", 30 * EOK, 250_000_000), sp("2017-06-01", 30 * EOK, 250_000_000)];
    expect(calcInheritanceTax(input(gifts)).finalTax).toBe(6_583_875_000);
    expectDoneeBlocked(gifts, [0, 1], STARTUP_DONEE);
  });

  it("S2 1건 선택(A)·1건 미선택 — 미선택 회차만 막는다(앞·뒤 어느 쪽이 비어도)", () => {
    expectDoneeBlocked(
      [sp("2016-06-01", 30 * EOK, 250_000_000, { doneeId: "a" }), sp("2017-06-01", 30 * EOK, 250_000_000)],
      [1],
      STARTUP_DONEE,
    );
    expectDoneeBlocked(
      [sp("2016-06-01", 30 * EOK, 250_000_000), sp("2017-06-01", 30 * EOK, 250_000_000, { doneeId: "a" })],
      [0],
      STARTUP_DONEE,
    );
  });

  it("단건 미선택도 막는다 — 창업 2012 3억(공제 이하라 세액 0) · 가업 2016 20억", () => {
    expectDoneeBlocked([sp("2012-06-01", 3 * EOK, 0)], [0], STARTUP_DONEE);
    expectDoneeBlocked(
      [sp("2016-06-01", 20 * EOK, 150_000_000, { specialTreatmentType: "family_business", giftTaxBase: 10 * EOK })],
      [0],
      FB_DONEE,
    );
  });

  it("S8 가업 2016·2017 60억 미선택·과세표준 빔 — ⑧ 첫 문구는 다수 수증자 문구가 아니라 수증자 문구(⑫는 둘 다)", () => {
    const gifts = [
      sp("2016-06-01", 60 * EOK, 0, { specialTreatmentType: "family_business" }),
      sp("2017-06-01", 60 * EOK, 0, { specialTreatmentType: "family_business" }),
    ];
    expectDoneeBlocked(gifts, [0, 1], FB_DONEE);
    expect(zodIssues(input(gifts)).map((x) => x.message)).toContain(FAMILY_BUSINESS_MULTI_DONEE_MESSAGE);
  });

  it("순서 — S5 창업 단건 70억(최대 한도 50억 초과) 미선택: 수증자 문구가 먼저, 수증자를 고르면 한도 문구", () => {
    expectDoneeBlocked([sp("2016-06-01", 70 * EOK, 0)], [0], STARTUP_DONEE);
    const picked = validateInheritanceTaxInput(input([sp("2016-06-01", 70 * EOK, 0, { doneeId: "a" })]));
    expect(picked).toMatch(/^사전증여 1: 창업자금 증여세 과세특례\(조특법 §30의5①\)는 증여일 시행본의 증여세 과세가액 한도/);
  });
});

describe("막지 않는 짝", () => {
  it("S4 두 행 모두 수증자 선택(A·B) — ⑧ null·⑫ 이슈 없음, 결정세액 6,583,875,000 그대로", () => {
    const gifts = [
      sp("2016-06-01", 30 * EOK, 250_000_000, { doneeId: "a" }),
      sp("2017-06-01", 30 * EOK, 250_000_000, { doneeId: "b" }),
    ];
    expect(validateInheritanceTaxInput(input(gifts))).toBeNull();
    expect(zodIssues(input(gifts))).toEqual([]);
    expect(calcInheritanceTax(input(gifts)).finalTax).toBe(6_583_875_000);
  });

  it("토글 꺼진 특례 행(상속인이 아닌 사람) — 수증자 없이 통과(기납부 증여세 직접 입력 시)", () => {
    const gifts = [
      sp("2016-06-01", 20 * EOK, 150_000_000, offToggle),
      sp("2017-06-01", 20 * EOK, 150_000_000, offToggle),
    ];
    expect(validateInheritanceTaxInput(input(gifts))).toBeNull();
    expect(zodIssues(input(gifts))).toEqual([]);
  });

  it("일반 사전증여 행 미선택(S6)은 이 규칙 밖 — 특례 문구가 아니라 켠 수동 행 차단(2026-12-17)만 걸린다", () => {
    // 수동 경로 직계비속 행은 증여 당시 미성년 여부가 필요하다(prior-gift-manual-row-rule.ts) — 이 테스트의 주제가 아니라 답을 넣는다
    const gifts = [sp("2020-06-01", 5 * EOK, 80_000_000, { specialTreatmentType: undefined, doneeWasMinorAtGift: false })];
    expect(validateInheritanceTaxInput(input(gifts))).toBe(`사전증여 1: ${MANUAL_HEIR_WITHOUT_DONEE_MESSAGE}`);
    const msgs = zodIssues(input(gifts)).filter((x) => x.path.endsWith(".doneeId")).map((x) => x.message);
    expect(msgs.length).toBeGreaterThan(0);
    expect(msgs.every((m) => m === MANUAL_HEIR_WITHOUT_DONEE_MESSAGE)).toBe(true);
    // 「상속인에게 증여」를 끈 비상속인 일반 행이면 아무 규칙에도 걸리지 않는다
    const off = [sp("2021-06-01", 5 * EOK, 80_000_000, { specialTreatmentType: undefined, isHeir: false, beneficiaryType: "legatee", doneeRelation: "other_relative" })];
    expect(validateInheritanceTaxInput(input(off))).toBeNull();
    expect(doneePaths(input(off))).toEqual([]);
  });

  it("영리법인 특례 행은 기존 규칙(수증자 필수 — prior-gift-corporate-rule.ts) 그대로, 수증자 문구 없음", () => {
    const gifts = [
      sp("2016-06-01", 20 * EOK, 0, { isHeir: false, beneficiaryType: "corporate", corporateGiftComputedTax: 150_000_000 }),
    ];
    expect(validateInheritanceTaxInput(input(gifts))).toBe("영리법인 사전증여 2016-06-01 — 수증자를 선택하세요. 고를 영리법인이 없으면 1단계에서 먼저 추가하세요.");
    const msgs = zodIssues(input(gifts)).map((x) => x.message);
    expect(msgs).not.toContain(STARTUP_DONEE);
  });

  it("신설 전 증여일·가액 0 특례 행은 다른 검사가 다룬다(수증자 문구 없음)", () => {
    const pre = input([sp("2005-06-01", 3 * EOK, 0)]);
    expect(validateInheritanceTaxInput(pre)).toMatch(/2006\.1\.1\. 시행 후 최초로 증여하는 분부터/);
    expect(doneePaths(pre)).toEqual([]);
    expect(doneePaths(input([sp("2016-06-01", 0, 0)]))).toEqual([]);
  });
});

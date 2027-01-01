/**
 * 조특법 §30의5⑭·§30의6⑦ 창업자금·가업승계 특례 중복 적용 배제 — 입력 모순 차단 ⑧ ↔ ⑫ (RO2612 별건 1 단계 2, 2026-12-10)
 *
 * 법문(KoreanLaw MCP 현행 2026.9.18. 시행본 실독): §30의5⑭ 「제1항을 적용받는 거주자는 제30조의6을 적용하지 아니한다.」 ·
 * §30의6⑦ 「제1항을 적용받는 거주자는 제30조의5를 적용하지 아니한다.」 — 주체는 수증자, 증여자·기간 제한 없음(문언).
 *
 * 메인 판단 ②③(재논의 금지):
 *   ② 사전증여 기록 행끼리 같은 수증자에게 두 유형 특례 → ⑧·⑫ 차단. 상속은 같은 doneeId(수증자 미선택 행은 규칙 밖 — 안내만),
 *      증여는 목록 전체, 동시증여는 모든 건 목록의 특례 행 합집합(엔진·⑤와 같은 `giftFormSpecialExclusionPriors`).
 *   ③ 동시증여 주 건·추가 건이 서로 다른 특례를 선택 → ⑧·⑫ 차단(「하나만 선택」).
 * (본 증여 특례가 다른 유형 「기록」 때문에 서지 않는 경우는 막지 않는다 — 엔진 폴백, special-treatment-exclusion.anchor.test.ts)
 *
 * 수정 전(fad275855): 아래 차단 사례가 모두 ⑧ 통과·⑫ 통과. 상속 I1(같은 자녀의 2012 창업 10억 + 2014 가업 20억)은
 * 결정세액 1,539,875,000으로 계산됐다(뒤 행을 일반 증여로 고친 입력 764,360,000 — 특례 행은 §30의5⑨ 기간 무관 가산).
 */
import { describe, expect, it } from "vitest";

import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { priorSpecialExclusionMessage } from "@/lib/calc/special-treatment-exclusion-rule";
import { simultaneousSpecialTypeConflictMessage } from "@/lib/calc/special-treatment-exclusion-rule";
import { specialPriorNoDoneeExclusionNote } from "@/lib/calc/special-treatment-exclusion-rule";
import { inheritancePriorSpecialNoDoneeExclusionNotice } from "@/lib/calc/special-treatment-exclusion-rule";
import { simultaneousSpecialTypeConflictIndex } from "@/lib/calc/special-treatment-exclusion-rule";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
// 2027.7.1. 전 증여일의 문구 — 개정 뒤 항 번호는 맨 아래 describe
const MSG = priorSpecialExclusionMessage("2025-01-15");
const SIM = simultaneousSpecialTypeConflictMessage("2025-01-15");
const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
type Issue = { path: string; message: string };
const issuesOf = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }): Issue[] =>
  r.success ? [] : r.error!.issues.map((x) => ({ path: x.path.map(String).join("."), message: x.message }));

it("문구 — 사용자 지시 문언과 법령 상수", () => {
  expect(MSG).toBe(
    "같은 수증자는 창업자금 특례와 가업승계 특례를 함께 받을 수 없습니다(조특법 §30의5⑭·조특법 §30의6⑦). " +
      "실제로 과세특례를 받은 증여만 특례로 입력하고 나머지는 일반 증여로 입력하세요.",
  );
  expect(SIM).toBe(
    "같은 수증자는 같은 날 창업자금 특례와 가업승계 특례를 함께 받을 수 없습니다(조특법 §30의5⑭·조특법 §30의6⑦) — 하나만 선택하세요.",
  );
});

// ── 상속 ─────────────────────────────────────────────
const CHILD: Heir = { id: "a", name: "자녀", relation: "child", residentNumber: "8001011234567" } as Heir;
const CHILD2: Heir = { id: "b", name: "자녀2", relation: "child", residentNumber: "8201011234567" } as Heir;
const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", residentNumber: "5501012234567" } as Heir;
/** probe I1과 같은 상속인(자녀·배우자) — 다른 doneeId 사례만 자녀2를 더한다 */
const HEIRS = [CHILD, SPOUSE];
const DEATH = "2026-01-01";
const row = (type: PriorGift["specialTreatmentType"], giftDate: string, amount: number, paid: number, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "a",
  giftAmount: amount,
  giftTaxPaid: paid,
  specialTreatmentType: type,
  ...over,
});
const inhInput = (gifts: PriorGift[], heirs: Heir[] = HEIRS): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [cash("c", 50 * EOK)],
    heirs,
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const inhZod = (i: InheritanceTaxInput) => issuesOf(inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i))));
/** ⑧ 첫 문구 = 「사전증여 at+1: MSG」, ⑫ 두 경로 모두 두 유형 행 각각에 같은 문구 */
function expectInhBlocked(gifts: PriorGift[], at: number, rows: number[]) {
  const i = inhInput(gifts);
  expect(validateInheritanceTaxInput(i)).toBe(`사전증여 ${at + 1}: ${MSG}`);
  const issues = inhZod(i);
  for (const r of rows) {
    expect(issues).toContainEqual({ path: `preGiftsWithin10Years.${r}.specialTreatmentType`, message: MSG });
    expect(issues).toContainEqual({ path: `creditInput.priorGifts.${r}.specialTreatmentType`, message: MSG });
  }
}

describe("상속 — 같은 doneeId의 창업자금·가업승계 특례 행 공존 ⑧ validateInheritanceTaxInput ↔ ⑫ inheritanceTaxInputSchema", () => {
  // I1: 같은 자녀의 창업 10억(2012, 기납부 5천만) + 가업 20억(2014, 기납부 1.5억)
  const I1 = [row("startup", "2012-06-01", 10 * EOK, 50_000_000), row("family_business", "2014-06-01", 20 * EOK, 150_000_000)];

  it("I1 — 수정 전 통과해 1,539,875,000으로 계산되던 입력을 ⑧·⑫가 막는다(두 행 모두 경로에 문구)", () => {
    // 엔진은 그대로(⑧·⑫만 막는다) — 수정 전 실측값 고정
    expect(calcInheritanceTax(inhInput(I1)).finalTax).toBe(1_539_875_000);
    expectInhBlocked(I1, 0, [0, 1]);
  });

  it("I1 — 뒤 행을 일반 증여로 고치면 통과하고 764,360,000(개시 전 10년 밖 일반 증여는 가산 안 함)", () => {
    const fixed = [I1[0], { ...I1[1], specialTreatmentType: undefined }];
    const i = inhInput(fixed);
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain(MSG);
    expect(inhZod(i).map((x) => x.message)).not.toContain(MSG);
    expect(calcInheritanceTax(i).finalTax).toBe(764_360_000);
  });

  it("행 순서와 무관 — 가업 행이 앞이어도 첫 행부터 문구", () => {
    expectInhBlocked([I1[1], I1[0]], 0, [0, 1]);
  });

  it("2006~2007 창업 기록 + 2008 이후 가업 기록도 막는다(엔진 배제 게이트와 같은 판정)", () => {
    expectInhBlocked([row("startup", "2007-06-01", 3 * EOK, 0), row("family_business", "2016-06-01", 20 * EOK, 150_000_000)], 0, [0, 1]);
  });

  it("세액공제 목록(creditInput.priorGifts)에만 같은 doneeId 두 유형 행 — ⑧·⑫ 모두 그 목록 분기로 막는다", () => {
    // ⑧은 첫 오류만 돌려줘 I1 픽스처에서는 preGiftsWithin10Years 분기가 먼저 걸린다 — 이 분기를 따로 지킨다(리뷰 반영 M10)
    const i = { ...inhInput(I1), preGiftsWithin10Years: [] } as InheritanceTaxInput;
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 1: ${MSG}`);
    const issues = inhZod(i);
    expect(issues).toContainEqual({ path: "creditInput.priorGifts.0.specialTreatmentType", message: MSG });
    expect(issues).toContainEqual({ path: "creditInput.priorGifts.1.specialTreatmentType", message: MSG });
    expect(issues.some((x) => x.path.startsWith("preGiftsWithin10Years"))).toBe(false);
  });

  it("다른 doneeId(자녀 a 창업 · 자녀 b 가업)는 통과 — ⑧ null · ⑫ 이슈 0건", () => {
    const gifts = [I1[0], { ...I1[1], doneeId: "b" }];
    const i = inhInput(gifts, [CHILD, CHILD2, SPOUSE]);
    expect(validateInheritanceTaxInput(i)).toBeNull();
    expect(inhZod(i)).toEqual([]);
  });

  it("같은 유형(창업 + 창업) 같은 doneeId는 이 규칙 밖", () => {
    const i = inhInput([row("startup", "2012-06-01", 3 * EOK, 0), row("startup", "2014-06-01", 2 * EOK, 0)]);
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain(MSG);
    expect(inhZod(i).map((x) => x.message)).not.toContain(MSG);
  });

  it("수증자 미선택(「상속인에게 증여」 꺼진) 행은 규칙 밖 — 막지 않고 한계 안내만", () => {
    const off = (g: PriorGift): PriorGift => ({ ...g, doneeId: undefined, isHeir: false, beneficiaryType: "legatee" });
    const gifts = I1.map(off);
    const i = inhInput(gifts);
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain(MSG);
    expect(inhZod(i).map((x) => x.message)).not.toContain(MSG);
    expect(inheritancePriorSpecialNoDoneeExclusionNotice(gifts[0])).toBe(specialPriorNoDoneeExclusionNote(gifts[0].giftDate));
    // 수증자를 고른 행·「상속인에게 증여」 켜진 행(수증자 필수 문구가 먼저)·일반 행에는 안내 없음
    expect(inheritancePriorSpecialNoDoneeExclusionNotice(I1[0])).toBeNull();
    expect(inheritancePriorSpecialNoDoneeExclusionNotice({ ...I1[0], doneeId: undefined })).toBeNull();
    expect(inheritancePriorSpecialNoDoneeExclusionNotice(off({ ...I1[0], specialTreatmentType: undefined }))).toBeNull();
  });

  it("이력 복원 — 수정 전에 저장된 같은 입력(JSON 왕복)을 다시 계산하면 어느 행을 고칠지 알려 주는 문구로 막힌다", () => {
    const restored = JSON.parse(JSON.stringify(inhInput(I1))) as InheritanceTaxInput;
    const msg = validateInheritanceTaxInput(restored);
    expect(msg).toBe(`사전증여 1: ${MSG}`);
    expect(msg).toContain("실제로 과세특례를 받은 증여만 특례로 입력하고 나머지는 일반 증여로 입력하세요");
  });
});

// ── 증여 ─────────────────────────────────────────────
const DATE = "2025-01-15";
const prior = (type: PriorGift["specialTreatmentType"], donor: PriorGift["donor"], over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2020-05-02",
  isHeir: false,
  giftAmount: 3 * EOK,
  giftTaxPaid: 0,
  donor,
  specialTreatmentType: type,
  priorSpecialTaxPaid: 0,
  ...over,
});
const giftForm = (priors: PriorGift[]): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor: "father",
  giftItems: [cash("m", EOK)],
  priorGifts: priors,
});
const giftZod = (f: FormState) => issuesOf(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f)))));
const simZod = (f: FormState) => {
  const [base, ...rest] = buildSimultaneousGiftInputs(f);
  return issuesOf(giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify({ ...base, simultaneousGiftForms: rest }))));
};

describe("증여 — 사전증여 목록의 두 유형 특례 행 공존 ⑧ priorGiftRowsError(validateStep 2) ↔ ⑫ giftTaxInputSchema", () => {
  it("G4 — 가업 행(부) + 창업 행(모): 증여자가 달라도 같은 수증자라 막는다(문언 「적용받는 거주자」)", () => {
    const f = giftForm([prior("family_business", "father", { giftAmount: 20 * EOK }), prior("startup", "mother")]);
    expect(validateStep(2, f)).toBe(`사전증여 1: ${MSG}`);
    const issues = giftZod(f);
    expect(issues).toContainEqual({ path: "priorGiftsWithin10Years.0.specialTreatmentType", message: MSG });
    expect(issues).toContainEqual({ path: "priorGiftsWithin10Years.1.specialTreatmentType", message: MSG });
  });

  it("긍정 짝 — 같은 유형 두 행·특례 행 하나 + 일반 행은 통과", () => {
    for (const priors of [
      [prior("startup", "father"), prior("startup", "mother")],
      [prior("family_business", "father", { giftAmount: 20 * EOK }), prior(undefined, "mother", { priorSpecialTaxPaid: undefined })],
    ]) {
      const f = giftForm(priors);
      expect(validateStep(2, f) ?? "").not.toContain(MSG);
      expect(giftZod(f).map((x) => x.message)).not.toContain(MSG);
    }
  });
});

describe("동시증여 — 모든 건 목록 합집합(②) · 주 건·추가 건 다른 특례 선택(③)", () => {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  const sub = (over: Partial<GiftSubFormState> = {}): GiftSubFormState => ({
    ...base,
    giftDate: "",
    donor: "grandparent",
    giftItems: [cash("g", EOK)],
    ...over,
  });

  it("② 주 건 목록 창업 행 + 추가 건 목록 가업 행 — 각 목록 안에는 모순이 없어도 합집합으로 막는다", () => {
    const f: FormState = {
      ...giftForm([prior("startup", "father")]),
      simultaneousGiftForms: [sub({ priorGifts: [prior("family_business", "grandparent", { giftAmount: 20 * EOK })] })],
    };
    expect(validateStep(2, f)).toBe(`사전증여 1: ${MSG}`);
    expect(validateStep(3, f)).toBe(`동시증여 건 1: 사전증여 1: ${MSG}`);
    const issues = simZod(f);
    expect(issues).toContainEqual({ path: "priorGiftsWithin10Years.0.specialTreatmentType", message: MSG });
    expect(issues).toContainEqual({ path: "simultaneousGiftForms.0.priorGiftsWithin10Years.0.specialTreatmentType", message: MSG });
    // 대조: 추가 건 행을 창업으로 바꾸면 통과
    const same: FormState = { ...f, simultaneousGiftForms: [sub({ priorGifts: [prior("startup", "grandparent")] })] };
    expect(validateStep(2, same) ?? "").not.toContain(MSG);
    expect(validateStep(3, same) ?? "").not.toContain(MSG);
    expect(simZod(same).map((x) => x.message)).not.toContain(MSG);
  });

  // 주 건 부 창업자금 현금 10억(투자 완료) + 추가 건 조부(§57① 단서) 가업승계 — 특례 요건 칸은 모두 채운다
  const startupMain = (subs: GiftSubFormState[]): FormState => ({
    ...giftForm([]),
    giftItems: [cash("m", 10 * EOK)],
    specialTreatment: "startup",
    startupInvestmentCompleted: true,
    specialTreatmentDoneeAge: "30",
    specialTreatmentDonorAge: "65",
    simultaneousGiftForms: subs,
  });
  const fbSub = sub({
    isSubstituteGift: true,
    specialTreatment: "family_business",
    familyBusinessYears: "30",
    specialTreatmentDoneeAge: "30",
    specialTreatmentDonorAge: "85",
    giftItems: [
      {
        id: "s",
        category: "unlisted_stock",
        name: "s",
        marketValue: 30 * EOK,
        unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 30 * EOK },
        corporateTotalAssets: 30 * EOK,
      } as EstateItem,
    ],
  });

  it("③ G3 주 건 창업 + 추가 건 가업 → ⑧ 「동시증여 건 1: …」 = ⑫ simultaneousGiftForms.0.creditInput.specialTreatment", () => {
    const f = startupMain([fbSub]);
    expect(validateStep(3, f)).toBe(`동시증여 건 1: ${SIM}`);
    expect(simZod(f)).toContainEqual({ path: "simultaneousGiftForms.0.creditInput.specialTreatment", message: SIM });
  });

  it("③ 긍정 짝 — 같은 특례·한쪽만 특례는 통과", () => {
    for (const f of [
      startupMain([{ ...fbSub, specialTreatment: "", familyBusinessYears: "", giftItems: [cash("g", EOK)] }]),
      { ...startupMain([fbSub]), specialTreatment: "" as const, startupInvestmentCompleted: false },
    ]) {
      expect(validateStep(3, f) ?? "").not.toContain(SIM);
      expect(simZod(f).map((x) => x.message)).not.toContain(SIM);
    }
  });

  it("③ 위치 — 앞서 고른 특례와 다른 첫 건(0 = 주 건)", () => {
    expect(simultaneousSpecialTypeConflictIndex(["startup", "family_business"])).toBe(1);
    expect(simultaneousSpecialTypeConflictIndex(["", "startup", "", "family_business"])).toBe(3);
    expect(simultaneousSpecialTypeConflictIndex(["family_business", "", "family_business"])).toBe(-1);
    expect(simultaneousSpecialTypeConflictIndex(["", undefined, ""])).toBe(-1);
  });
});

// ── 2027.7.1. 개정 — §30의6 중복 배제 ⑦ → ⑧ (⑦은 업종 안분 · MST 292831 efYd 20270701 실독) ──
describe.each([
  ["2027-06-30", "조특법 §30의6⑦"],
  ["2027-07-01", "조특법 §30의6⑧"],
])("문구의 항 번호 — 모순 행 가운데 늦은 증여일 %s → %s", (d, clause) => {
  const laws = `(조특법 §30의5⑭·${clause})`;
  const has = (issues: Issue[], path: string) =>
    expect(issues.find((x) => x.path === path && x.message.includes("함께 받을 수 없습니다"))?.message).toContain(laws);

  it("상속 사전증여 ⑧·⑫ — 어느 유형이 늦은 행이든", () => {
    for (const gifts of [
      [row("startup", "2012-06-01", 10 * EOK, 0), row("family_business", d, 20 * EOK, 0)],
      [row("startup", d, 10 * EOK, 0), row("family_business", "2014-06-01", 20 * EOK, 0)],
    ]) {
      const i = { ...inhInput(gifts), deathDate: "2028-01-01" };
      expect(validateInheritanceTaxInput(i)).toContain(laws);
      has(inhZod(i), "preGiftsWithin10Years.0.specialTreatmentType");
      has(inhZod(i), "preGiftsWithin10Years.1.specialTreatmentType");
    }
  });

  it("상속 수증자 미선택 안내 — 그 행의 증여일", () => {
    const g = row("family_business", d, 20 * EOK, 0, { doneeId: undefined, isHeir: false, beneficiaryType: "legatee" });
    expect(inheritancePriorSpecialNoDoneeExclusionNotice(g)).toContain(laws);
  });

  it("증여 사전증여 ⑧·⑫", () => {
    const f: FormState = {
      ...giftForm([prior("startup", "mother"), prior("family_business", "father", { giftDate: d, giftAmount: 20 * EOK })]),
      giftDate: "2027-07-15",
    };
    expect(validateStep(2, f)).toContain(laws);
    has(giftZod(f), "priorGiftsWithin10Years.0.specialTreatmentType");
    has(giftZod(f), "priorGiftsWithin10Years.1.specialTreatmentType");
  });

  it("동시증여 주 건·추가 건 선택 충돌 ⑧·⑫ — 이번 증여일", () => {
    const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
    const f: FormState = {
      ...giftForm([]),
      giftDate: d,
      specialTreatment: "startup",
      startupInvestmentCompleted: true,
      specialTreatmentDoneeAge: "30",
      specialTreatmentDonorAge: "65",
      simultaneousGiftForms: [
        { ...base, giftDate: "", donor: "grandparent", giftItems: [cash("g", EOK)], specialTreatment: "family_business" },
      ],
    };
    expect(validateStep(3, f)).toContain(laws);
    has(simZod(f), "simultaneousGiftForms.0.creditInput.specialTreatment");
  });
});

/**
 * §23의2 동거주택 상속인별 지분(협의분할) 미입력 — 단계 ⑧ · 최종 ⑧ · ⑫ · 엔진 share_missing 정합 격자.
 *
 * 술어는 `resolveCohabitShareSource`(엔진 헬퍼) 하나다. heirs는 보지 않는다(엔진 판정과 정확히 같게).
 * 엔진은 지분이 없으면 주택 전체를 동거 상속인 몫으로 보지 않고(자동 안분 금지) 0으로 둔다.
 */
import { describe, expect, it } from "vitest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const SON: Heir = {
  id: "s1",
  name: "아들",
  relation: "child",
  birthDate: "1980-01-01",
  isCohabitant: true,
  cohabitStartDate: "2010-01-01",
};
const SPOUSE: Heir = { id: "sp", name: "배우자", relation: "spouse", birthDate: "1950-01-01" };
const HEIRS = [SPOUSE, SON];

const cash: EstateItem = { id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 };
const house = (extra: Partial<EstateItem> = {}): EstateItem => ({
  id: "h",
  category: "real_estate_apartment",
  name: "동거주택",
  marketValue: 500_000_000,
  ...extra,
});

interface Case {
  name: string;
  items: EstateItem[];
  stdPrice?: number;
  direct?: number;
  decedentType?: "resident" | "non_resident";
  blocked: boolean;
  /** 엔진이 share_missing으로 0을 두는지 */
  engineShareMissing: boolean;
}

const CASES: Case[] = [
  { name: "missing_house — 주택 미지정·상속주택가액만", items: [cash, house()], stdPrice: 5e8, blocked: true, engineShareMissing: true },
  {
    name: "multiple_houses — 동거주택 2건 지정",
    items: [
      house({ isCohabitantHouse: true, heirAllocations: [{ heirId: "s1", amount: 5e8 }] }),
      house({ id: "h2", isCohabitantHouse: true, heirAllocations: [{ heirId: "s1", amount: 5e8 }] }),
    ],
    stdPrice: 5e8,
    blocked: true,
    engineShareMissing: true,
  },
  { name: "missing_allocation — 분배 없음", items: [cash, house({ isCohabitantHouse: true })], stdPrice: 5e8, blocked: true, engineShareMissing: true },
  { name: "missing_allocation — 분배 []", items: [cash, house({ isCohabitantHouse: true, heirAllocations: [] })], stdPrice: 5e8, blocked: true, engineShareMissing: true },
  { name: "직접 입력 모드 — 지분 불필요", items: [cash, house({ isCohabitantHouse: true })], direct: 3e8, blocked: false, engineShareMissing: false },
  {
    name: "1+1 입주권 — 자산 종류 게이트가 먼저",
    items: [cash, house({ isCohabitantHouse: true, cohabitHouseRightType: "one_plus_one_right" })],
    stdPrice: 5e8,
    blocked: false,
    engineShareMissing: false,
  },
  { name: "비거주자 — 엔진이 동거주택공제 0", items: [cash, house({ isCohabitantHouse: true })], stdPrice: 5e8, decedentType: "non_resident", blocked: false, engineShareMissing: true },
  {
    name: "ok — 지정 1건·분배 있음",
    items: [cash, house({ isCohabitantHouse: true, heirAllocations: [{ heirId: "s1", amount: 5e8 }] })],
    stdPrice: 5e8,
    blocked: false,
    engineShareMissing: false,
  },
];

function input(c: Case): InheritanceTaxInput {
  const rightType = c.items.find((i) => i.isCohabitantHouse)?.cohabitHouseRightType;
  return {
    decedentType: c.decedentType ?? "resident",
    deathDate: "2024-03-01",
    estateItems: c.items,
    heirs: HEIRS,
    preGiftsWithin10Years: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    deductionInput: {
      heirs: HEIRS,
      ...(c.stdPrice !== undefined ? { cohabitHouseStdPrice: c.stdPrice } : {}),
      ...(c.direct !== undefined ? { cohabitDirectAmount: c.direct } : {}),
      ...(rightType ? { cohabitHouseRightType: rightType } : {}),
    },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as InheritanceTaxInput;
}

const SHARE_MSG = /동거주택 상속공제\(§23의2\)/;

describe("동거주택 지분 미입력 — ⑧·⑫·단계 ⑧·엔진 격자", () => {
  it.each(CASES)("$name", (c) => {
    const body = input(c);
    // 최종 ⑧
    const v8 = validateInheritanceTaxInput(body);
    expect(v8 !== null && SHARE_MSG.test(v8)).toBe(c.blocked);
    // ⑫
    const z = inheritanceTaxInputSchema.safeParse(body);
    const zHit = !z.success && z.error.issues.some((i) => SHARE_MSG.test(i.message));
    expect(zHit).toBe(c.blocked);
    // 단계 ⑧ (Step1 상속재산) — 폼 상태로 같은 판정
    const form = {
      ...INITIAL_FORM,
      deathDate: "2024-03-01",
      decedentType: c.decedentType ?? "resident",
      heirs: HEIRS,
      estateItems: c.items,
      cohabitHouseStdPrice: c.stdPrice !== undefined ? String(c.stdPrice) : "",
      cohabitDirectAmount: c.direct !== undefined ? String(c.direct) : "",
    };
    expect(collectStepErrors(1, form).some((e) => SHARE_MSG.test(e))).toBe(c.blocked);
    // 엔진 — 같은 술어로 share_missing(비거주자는 공제 자체가 0)
    const r = calcInheritanceTax(body);
    expect(r.deductionDetail.cohabitDeductionDetail?.exclusionReason === "share_missing").toBe(
      c.engineShareMissing,
    );
    if (c.blocked) expect(r.deductionDetail.cohabitationDeduction).toBe(0);
  });

  it("⑫ 경로 — missing_allocation은 estateItems.{i}.heirAllocations", () => {
    const z = inheritanceTaxInputSchema.safeParse(input(CASES[2]));
    expect(z.success).toBe(false);
    if (!z.success) {
      const iss = z.error.issues.find((i) => SHARE_MSG.test(i.message));
      expect(iss?.path).toEqual(["estateItems", 1, "heirAllocations"]);
    }
  });
});

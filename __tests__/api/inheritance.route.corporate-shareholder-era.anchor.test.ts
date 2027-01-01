/**
 * anchor: 영리법인 주주의 납부의무자 범위(상속개시일별) — ⑧ validateInheritanceTaxInput · 1단계 진행 · ⑫ Zod가 같은 판정·같은 문구.
 *
 * 납부의무자: 2013.12.31. 이전 없음 · 2014.1.1.~2025.12.31. 상속인과 그 직계비속 · 2026.1.1. 이후 배우자 2종 포함
 *   (구 상증법 §3① 단서 · §3의2② · 법률 제12168호·제21219호 부칙 §2).
 * 시료·손계산은 __tests__/tax-engine/inheritance/corporate-shareholder-era.anchor.test.ts와 같다(갑 30% ⑪ = 438,000,000 × 30% = 131,400,000).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";
import { corporateShareholderEraIssue } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import type {
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  ShareholderInfo,
} from "@/lib/tax-engine/types/inheritance-gift.types";

type Relation = ShareholderInfo["relation"];
const sh = (relation: Relation): ShareholderInfo => ({
  id: "s1",
  relation,
  name: "주주갑",
  shareRatio: 0.3,
  ...(relation === "heir" ? { heirRef: "gap" } : {}),
});
const heirsOf = (shareholders: ShareholderInfo[], isForProfit = true): Heir[] => [
  { id: "gap", relation: "child", name: "갑", birthDate: "1968-05-05", isHeir: true },
  { id: "corp", relation: "corporate", name: "(주)대한", isHeir: false, isForProfit, shareholders },
];
function input(deathDate: string, heirs: Heir[], over: Partial<InheritanceTaxInput> = {}): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate,
    estateItems: [
      {
        id: "e1",
        category: "real_estate_land",
        name: "토지",
        marketValue: 2_000_000_000,
        heirAllocations: [{ heirId: "corp", amount: 2_000_000_000 }],
      },
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate, legateeAmountNonHeir: 2_000_000_000 },
    creditInput: { isFiledOnTime: true },
    ...over,
  };
}
async function post(body: InheritanceTaxInput) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as {
    result?: InheritanceTaxResult;
    issues?: { path: string[]; message: string }[];
  };
  return { status: res.status, ...json };
}

const RELATIONS: Relation[] = ["heir", "heir_spouse", "lineal_descendant_of_heir", "spouse_of_lineal_descendant"];
const ALLOWED: Record<string, Relation[]> = {
  "2022-03-10": ["heir", "lineal_descendant_of_heir"],
  "2025-12-31": ["heir", "lineal_descendant_of_heir"],
  "2026-01-01": RELATIONS,
};

/** 2016.1.1. 전 상속은 ⑧·⑫가 하한으로 먼저 막는다 — 옛 시기 판정은 술어 직접 호출로 고정한다 */
const eraMessage = (deathDate: string, relation: Relation) =>
  corporateShareholderEraIssue(heirsOf([sh(relation)]), deathDate)?.message;

describe("2013.12.31. 이전 — 관계 4 모두 납부의무 없음(술어)", () => {
  it.each(RELATIONS)("%s", (r) => {
    expect(corporateShareholderEraIssue(heirsOf([sh(r)]), "2013-12-31")).toMatchObject({
      heirIndex: 1,
      shareholderIndex: 0,
      message: expect.stringContaining("(주)대한"),
    });
  });
});

describe("⑧ ↔ 1단계 진행 ↔ ⑫ 같은 판정 — 상속개시일 3 × 관계 4", () => {
  it.each(Object.keys(ALLOWED).flatMap((d) => RELATIONS.map((r) => [d, r] as const)))("%s · %s", async (d, r) => {
    const heirs = heirsOf([sh(r)]);
    const body = input(d, heirs);
    const fe = validateInheritanceTaxInput(body);
    const stepErrors = collectStepErrors(0, { ...INITIAL_FORM, deathDate: d, heirs });
    const res = await post(body);
    if (ALLOWED[d].includes(r)) {
      expect(fe).toBeNull();
      expect(stepErrors).toEqual([]);
      expect(res.status, JSON.stringify(res.issues)).toBe(200);
      return;
    }
    expect(fe).toContain("(주)대한");
    expect(stepErrors).toEqual([fe]);
    expect(res.status).toBe(400);
    expect(res.issues).toEqual([
      expect.objectContaining({ path: ["heirs", "1", "shareholders", "0", "relation"], message: fe }),
    ]);
  });

  it("문구: 배우자 2종은 관계·상속개시일·근거 조문, 2013년 이전은 주주 명세를 지우라고 안내", () => {
    const spouse = validateInheritanceTaxInput(input("2022-03-10", heirsOf([sh("heir_spouse")])))!;
    expect(spouse).toContain("주주 「주주갑」(상속인의 배우자)");
    expect(spouse).toContain("상속개시일 2022.3.10.에는");
    expect(spouse).toContain("(상증법 §3의2②)");
    expect(eraMessage("2015-06-01", "heir_spouse")).toContain("(구 상증법 §3① 단서)");
    expect(eraMessage("2013-12-31", "heir")).toContain("「(주)대한」의 주주 명세를 지우세요");
  });

  it("2022-03-10 갑 30%만 → 200 · ㊱ 131,400,000", async () => {
    const res = await post(input("2022-03-10", heirsOf([{ ...sh("heir"), name: "갑" }])));
    expect(res.status).toBe(200);
    expect(bequestCorporateExemptedPayable(res.result!)).toBe(131_400_000);
  });
});

describe("차단 범위", () => {
  it("비영리로 바꾼 법인에 남은 배우자 주주는 막지 않는다 — 주주 칸이 화면에 없어 지울 수 없다", async () => {
    const body = input("2022-03-10", heirsOf([sh("heir_spouse")], false));
    expect(validateInheritanceTaxInput(body)).toBeNull();
    const res = await post(body);
    expect(res.status, JSON.stringify(res.issues)).toBe(200);
    expect(bequestCorporateExemptedPayable(res.result!)).toBe(0);
  });

  it("사전증여만 받은 영리법인도 배우자 주주가 있으면 ⑧·⑫가 같은 문구로 막는다(의도된 동작 — 1단계에서는 유증 여부를 모른다)", async () => {
    const preGifts: InheritanceTaxInput["preGiftsWithin10Years"] = [
      {
        giftDate: "2020-05-21",
        giftAmount: 700_000_000,
        giftTaxPaid: 0,
        isHeir: false,
        beneficiaryType: "corporate",
        doneeId: "corp",
        corporateGiftComputedTax: 150_000_000,
      },
    ];
    const make = (relation: Relation) => {
      const heirs = heirsOf([sh(relation)]);
      return input("2022-03-10", heirs, {
        estateItems: [{ id: "e1", category: "real_estate_land", name: "토지", marketValue: 2_000_000_000 }],
        preGiftsWithin10Years: preGifts,
        creditInput: { priorGifts: preGifts, isFiledOnTime: true },
        deductionInput: { heirs, deathDate: "2022-03-10" },
      });
    };
    const body = make("heir_spouse");
    const fe = validateInheritanceTaxInput(body);
    expect(fe).toContain("주주 「주주갑」(상속인의 배우자)");
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(res.issues?.map((i) => i.message)).toEqual([fe]);
    // 대조: 상속인 주주로 바꾸면 통과하고 ㊱은 0(§28 공제라 지분상당액이 없다)
    expect(validateInheritanceTaxInput(make("heir"))).toBeNull();
    const ok = await post(make("heir"));
    expect(ok.status, JSON.stringify(ok.issues)).toBe(200);
    expect(bequestCorporateExemptedPayable(ok.result!)).toBe(0);
  });
});

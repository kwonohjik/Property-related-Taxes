/**
 * 상속세 세액공제 리뷰(2026-12-25) low 묶음 — 사전증여 입력·이력 불러오기
 * 보고서: docs/review/inheritance-tax-credit-2026-12/report.md 「## 4. low」
 *
 *   N-56  과세표준 「직접 입력」 0원이 ⑧·⑫·⑭·엔진·이력 복원까지 0으로 간다(자동 도출로 바뀌지 않는다)
 *   N-67  영리법인 사전증여 오류 문구에 내부 식별자를 쓰지 않는다
 *   N-72  상속 모드로 불러온 이력도 재산 종류·이름을 증여 모드와 같은 규칙으로 옮긴다
 *   N-73  상속개시일과 같은 날 증여 이력은 「이후」라고 적지 않고 직접 입력을 안내한다
 *
 * 화면(직접 입력 칸·이력 조회 창)은 같은 이름의 `.test.tsx`(components)가 고정한다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { INITIAL_FORM as GIFT_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState as GiftFormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { applyRestoredInheritanceForm } from "@/components/calc/inheritance/shared";
import { pruneOrphanHeirReferences } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import { toPriorGiftPropertyTypeCode } from "@/components/calc/results/inheritance-filing-form-helpers";
import { priorGiftLocationOrName } from "@/lib/calc/besshi-buppyo-2-data";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { checkCorporateGiftRule } from "@/lib/calc/prior-gift-corporate-rule";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, Heir, InheritanceTaxInput, InheritanceTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const DEATH = "2025-06-01";
const SON = { id: "son", relation: "child", name: "아들", birthDate: "1970-04-04" } as Heir;
const DAU = { id: "dau", relation: "child", name: "딸", birthDate: "1973-07-07" } as Heir;
const CO = { id: "co", relation: "corporate", name: "주식회사 갑", isHeir: false, isForProfit: true } as unknown as Heir;

const body = (gifts: PriorGift[], heirs: Heir[] = [SON, DAU]) => ({
  decedentType: "resident",
  deathDate: DEATH,
  estateItems: [
    {
      id: "x", category: "cash", name: "예금", marketValue: 20 * EOK,
      heirAllocations: [{ heirId: "son", amount: 10 * EOK }, { heirId: "dau", amount: 10 * EOK }],
    },
  ],
  preGiftsWithin10Years: gifts,
  heirs,
  deductionInput: { heirs },
  creditInput: { priorGifts: gifts, isFiledOnTime: true },
});
async function run(gifts: PriorGift[]) {
  const b = body(gifts);
  const v8 = validateInheritanceTaxInput(b as unknown as InheritanceTaxInput);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b),
    }),
  );
  return { v8, status: res.status, r: (await res.json()).result as InheritanceTaxResult };
}
const row = (o: Partial<PriorGift>): PriorGift =>
  ({
    giftDate: "2020-06-01", isHeir: true, beneficiaryType: "heir", doneeId: "son", doneeRelation: "lineal_descendant",
    giftAmount: EOK, giftTaxPaid: 5_000_000, priorGiftTaxSource: "manual", ...o,
  }) as PriorGift;
const manual = (base: number | undefined) => row({ priorGiftTaxBaseInputMode: "manual", giftTaxBase: base });

describe("N-56 — 과세표준 「직접 입력」 0원", () => {
  it("⑧ 통과 · ⑫ 200 · 상속인별 배부와 §28② 한도 분자가 0이다 — 빈칸은 여전히 막는다", async () => {
    const { v8, status, r } = await run(normalizeInheritancePriorGifts([manual(0)]));
    expect([v8, status]).toEqual([null, 200]);
    expect(r.priorGiftAggregated).toBe(EOK);
    expect(r.heirAllocationResult!.perHeir.son.directTaxBaseShare).toBe(0);
    expect(r.creditDetail.giftTaxCredit).toBe(0); // 한도 = 산출세액 × 0 ÷ 과세표준

    expect((await run([manual(undefined)])).v8).toMatch(/^직접 입력 모드: 그 회차 증여분의 과세표준을 입력하세요/);
  });

  it("자동 도출(5천만)·1원 입력과 비교 — 0은 자동값으로 바뀌지 않고 1원과 이어진다", async () => {
    const auto = (await run([row({ priorGiftTaxBaseInputMode: "auto" })])).r;
    const one = (await run([manual(1)])).r;
    const zero = (await run([manual(0)])).r;
    const direct = (r: InheritanceTaxResult) => r.heirAllocationResult!.perHeir.son.directTaxBaseShare;
    expect([direct(auto), direct(one), direct(zero)]).toEqual([0.5 * EOK, 1, 0]);
    expect(auto.creditDetail.giftTaxCredit).toBe(5_000_000);
    expect(one.creditDetail.giftTaxCredit).toBe(0);
    expect(zero.finalTax).toBe(one.finalTax);
    expect(zero.finalTax).toBeGreaterThan(auto.finalTax);
  });

  it("비상속인 증여(§28② 전단 한도)도 0이다", async () => {
    const outsider = { ...manual(0), isHeir: false, beneficiaryType: "legatee" as const, doneeId: undefined, doneeRelation: "other_relative" as const, giftDate: "2021-06-01" };
    const { v8, status, r } = await run([outsider]);
    expect([v8, status]).toEqual([null, 200]);
    expect(r.creditDetail.giftTaxCredit).toBe(0);
    const { r: blank } = await run([{ ...outsider, priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined }]);
    expect(blank.creditDetail.giftTaxCredit).toBeGreaterThan(0);
  });

  it("이력 저장(JSON) → 「수정」 복원에서 0이 남는다", () => {
    const saved = JSON.parse(JSON.stringify({ ...INITIAL_FORM, deathDate: DEATH, heirs: [SON, DAU], priorGifts: [manual(0)] })) as FormState;
    expect(applyRestoredInheritanceForm(INITIAL_FORM, saved).priorGifts[0]).toMatchObject({ priorGiftTaxBaseInputMode: "manual", giftTaxBase: 0 });
  });
});

describe("N-67 — 영리법인 사전증여 오류 문구", () => {
  const corp = row({ isHeir: false, beneficiaryType: "corporate", doneeId: "co", doneeRelation: undefined, giftTaxPaid: 0, corporateGiftComputedTax: 10_000_000 });

  it("영리법인 카드를 지운 뒤 — 수증자를 고르라고 화면 용어로 알린다", () => {
    const form = { ...INITIAL_FORM, deathDate: DEATH, heirs: [SON, DAU], priorGifts: [corp] } as FormState;
    const gifts = pruneOrphanHeirReferences(form, [SON, DAU, CO]).priorGifts;
    expect(gifts[0].doneeId).toBeUndefined();
    expect(validateInheritanceTaxInput(body(gifts) as unknown as InheritanceTaxInput)).toBe(
      "영리법인 사전증여 2020-06-01 — 수증자를 선택하세요. 고를 영리법인이 없으면 1단계에서 먼저 추가하세요.",
    );
  });

  it("네 문구 모두 내부 식별자(영문 낱말)가 없다 · 정상 행은 통과", () => {
    const bad: PriorGift[] = [
      { ...corp, isHeir: true },
      { ...corp, corporateGiftComputedTax: undefined },
      { ...corp, giftTaxPaid: 1 },
      { ...corp, doneeId: undefined },
    ];
    const messages = bad.map(checkCorporateGiftRule);
    expect(new Set(messages).size).toBe(4);
    for (const m of messages) {
      expect(m).toMatch(/^영리법인 사전증여 2020-06-01 — /);
      expect(m).not.toMatch(/[A-Za-z]{2,}/);
    }
    expect(checkCorporateGiftRule(corp)).toBeNull();
  });
});

const estate = (category: string, name: string, v: number): Partial<EstateItem> => ({ id: name || category, category: category as EstateItem["category"], name, marketValue: v });
function rec(id: string, giftDate: string, o: Partial<GiftFormState>): CalculationRecord {
  const form = { ...GIFT_FORM, giftDate, donor: "father", donorRelation: "lineal_ascendant_adult", ...o } as GiftFormState;
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-01-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)), resultData: JSON.parse(JSON.stringify(calcGiftTax(buildGiftTaxInput(form)))),
  } as unknown as CalculationRecord;
}
const items = (...list: Partial<EstateItem>[]) => ({ giftItems: list as EstateItem[] });

describe("N-72 — 이력의 재산 종류·이름", () => {
  const inheritanceRow = (r: CalculationRecord) =>
    candidateToPriorGifts(filterInheritancePriorGiftCandidates([r], DEATH, []).candidates[0], { forInheritance: true })[0];
  const giftRow = (r: CalculationRecord) => candidateToPriorGifts(filterPriorGiftCandidates([r], DEATH, null, []).candidates[0])[0];
  const land = rec("L", "2021-03-01", items(estate("real_estate_land", " 양평 토지 ", 3 * EOK)));

  it("토지 이력 — 부표 코드 02 · 소재지 칸에 재산명(종전 12 · 「사전증여 (날짜)」)", () => {
    const g = inheritanceRow(land);
    expect([g.propertyCategory, g.propertyName]).toEqual(["real_estate_land", "양평 토지"]);
    expect(toPriorGiftPropertyTypeCode(g)).toBe("02");
    expect(priorGiftLocationOrName(g)).toBe("양평 토지");
  });

  it.each([
    ["단일 재산", land, ["real_estate_land", "양평 토지"]],
    ["같은 종류 여러 재산 = 첫 재산", rec("M", "2021-03-01", items(estate("cash", "현금1", EOK), estate("cash", "현금2", 2 * EOK))), ["cash", "현금1"]],
    ["주식만", rec("S", "2021-03-01", { giftItems: [], stockItems: [estate("listed_stock", "갑전자", EOK)] as EstateItem[] }), ["listed_stock", "갑전자"]],
    ["받는 자산 종류에 없는 재산(대여금) — 이름만", rec("R", "2021-03-01", items({ ...estate("receivable", "대여금", EOK), receivablePrincipal: EOK })), [undefined, "대여금"]],
    ["이름 없음", rec("N", "2021-03-01", items(estate("cash", "  ", EOK))), ["cash", undefined]],
  ] as const)("증여 모드와 같다 — %s", (_n, r, expected) => {
    for (const g of [inheritanceRow(r), giftRow(r)]) expect([g.propertyCategory, g.propertyName]).toEqual(expected);
  });

  it("창업자금 특례 이력 — 특례 행·일반 행 모두 같은 값", () => {
    const s = rec("ST", "2021-06-01", {
      ...items(estate("cash", "창업자금", 6 * EOK)),
      specialTreatment: "startup", startupInvestmentCompleted: true, specialTreatmentDoneeAge: "35", specialTreatmentDonorAge: "65",
    } as Partial<GiftFormState>);
    const [c] = filterInheritancePriorGiftCandidates([s], DEATH, []).candidates;
    const rows = candidateToPriorGifts(c, { forInheritance: true });
    expect(rows[0]).toMatchObject({ specialTreatmentType: "startup", propertyCategory: "cash", propertyName: "창업자금" });
  });

  it("세액·상속인별 세액·공제액은 옮기기 전과 같다 — 물납 재산 구분만 「종류 미선택」에서 부동산으로 바뀐다", async () => {
    const g = { ...inheritanceRow(land), doneeId: "son", beneficiaryType: "heir" as const, doneeRelation: "lineal_descendant" as const };
    const before = { ...g, propertyCategory: undefined, propertyName: undefined };
    const [a, b] = [await run([g]), await run([before])];
    expect([a.v8, a.status, b.v8, b.status]).toEqual([null, 200, null, 200]);
    const { paymentInKindGifts: ga, ...ra } = a.r as unknown as Record<string, unknown>;
    const { paymentInKindGifts: gb, ...rb } = b.r as unknown as Record<string, unknown>;
    expect(ra).toEqual(rb);
    expect(ga).toEqual({ total: 3 * EOK, unlistedStock: 0, realEstate: 3 * EOK, unknownType: 0 });
    expect(gb).toEqual({ total: 3 * EOK, unlistedStock: 0, realEstate: 0, unknownType: 3 * EOK });
  });

  it("종류가 섞인 이력 — 상속 모드는 종류를 비우고 재산명만 옮긴다(물납 구분은 「종류 미선택」) · 증여 모드는 종전대로 첫 재산", async () => {
    const mix = rec("X", "2021-03-01", items(estate("real_estate_land", "토지", EOK), estate("cash", "현금", 9 * EOK)));
    const g = inheritanceRow(mix);
    expect([g.propertyCategory, g.propertyName]).toEqual([undefined, "토지"]);
    expect([giftRow(mix).propertyCategory, giftRow(mix).propertyName]).toEqual(["real_estate_land", "토지"]);
    const { r } = await run([{ ...g, doneeId: "son", beneficiaryType: "heir" as const, doneeRelation: "lineal_descendant" as const }]);
    expect((r as unknown as Record<string, unknown>).paymentInKindGifts).toEqual({ total: 10 * EOK, unlistedStock: 0, realEstate: 0, unknownType: 10 * EOK });
  });

  it("재산 종류가 섞인 상속 모드 후보에만 확인 표시를 단다", () => {
    const flag = (r: CalculationRecord) => filterInheritancePriorGiftCandidates([r], DEATH, []).candidates[0].mixedPropertyTypes;
    expect(flag(rec("A", "2021-03-01", items(estate("real_estate_land", "토지", EOK), estate("cash", "현금", EOK))))).toBe(true);
    expect(flag(rec("B", "2021-03-01", { giftItems: items(estate("cash", "현금", EOK)).giftItems, stockItems: [estate("listed_stock", "갑", EOK)] as EstateItem[] }))).toBe(true);
    expect(flag(rec("C", "2021-03-01", items(estate("cash", "현금1", EOK), estate("cash", "현금2", EOK))))).toBeUndefined();
    expect(flag(land)).toBeUndefined();
  });
});

describe("N-73 — 상속개시일과 같은 날 증여 이력", () => {
  const lookup = (giftDate: string) => filterInheritancePriorGiftCandidates([rec("H", giftDate, items(estate("cash", "현금", EOK)))], DEATH, []);

  it("같은 날 — 제외는 그대로, 직접 입력을 안내하고 가산 여부는 확인 필요로 둔다", () => {
    const { candidates, warnings } = lookup(DEATH);
    expect(candidates).toEqual([]);
    expect(warnings).toEqual([
      {
        calculationId: "H", reason: "future_date",
        message: "H: 상속개시일과 같은 날 증여 (2025-06-01) — 피상속인이 사망 전에 한 증여이면 「직접 입력하기」로 넣으세요. 같은 날 증여의 상속세 과세가액 가산 여부는 확인 필요",
      },
    ]);
  });

  it("반대편 부모·감면 농지 이력은 같은 날이어도 그 사유로 제외한다 — 직접 입력을 권하는 같은 날 안내를 붙이지 않는다", () => {
    const mother = rec("MO", DEATH, { ...items(estate("cash", "현금", EOK)), donor: "mother" } as Partial<GiftFormState>);
    const farm = rec("FARM", DEATH, items({ ...estate("real_estate_land", "농지", 3 * EOK), isFarmlandGiftReduction: true }));
    const { candidates, warnings } = filterInheritancePriorGiftCandidates([mother, farm], DEATH, [], "male");
    expect(candidates).toEqual([]);
    expect(warnings.map((w) => w.reason)).toEqual(["not_decedent_parent", "farmland_reduced"]);
    expect(warnings.map((w) => w.message).join()).not.toContain("같은 날 증여");
  });

  it("다음 날은 종전 문구 · 전날은 후보", () => {
    expect(lookup("2025-06-02").warnings[0].message).toBe("H: 증여일이 상속개시일 이후 (2025-06-02)");
    expect(lookup("2025-05-31").candidates).toHaveLength(1);
  });
});

/**
 * 영농상속공제(§18의3) 시기 게이트 — ④·⑧·⑫·라우트 anchor
 *
 * N-92 조세포탈·회계부정 배제 = 2023.1.1. 이후 상속개시분 (법률 제19195호 부칙 §8②)
 * N-94 염전 = 2020.2.11. 이후 상속개시분 (대통령령 제30391호 부칙 §2, 상증령 §16⑤1호사목)
 * N-95 2016.2.5. 전 상속 = 영농상속재산 전부를 영농 상속인이 받아야 함 (구 상증령 §16①·③2호)
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { suggestFarmingAssetValue } from "@/lib/calc/inheritance-deduction-suggest";
import { FARMING_TYPED_NOTICE } from "@/lib/tax-engine/deductions/farming-notices";
import type { FarmingHeirAssessment } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const HEIRS: Heir[] = [
  { id: "a", relation: "child", name: "갑", birthDate: "1980-01-01" },
  { id: "b", relation: "child", name: "을", birthDate: "1982-01-01" },
];
/** 상속인이 아닌 수유자 */
const LEGATEE: Heir = { id: "c", relation: "legatee", name: "병", birthDate: "1975-01-01" };
const personal: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const corporate: FarmingInheritanceInput = {
  ...personal, type: "corporate", decedentCorporateMet: true, heirCorporateOfficer: true,
};
const assess = (heirId: string, over: Partial<FarmingHeirAssessment> = {}): FarmingHeirAssessment => ({
  heirId, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, heirCorporateOfficer: true, ...over,
});
/** a만 자격 · a·b 모두 자격 */
const onlyA = [assess("a"), assess("b", { heirTwoYearFarming: false })];
const both = [assess("a"), assess("b")];
const cash: EstateItem = { id: "z", category: "cash", name: "현금", marketValue: 20 * E };
const land = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "f", category: "real_estate_land", name: "농지", farmingCategory: "farmland", marketValue: 10 * E, ...over }) as EstateItem;
const salt = (over: Partial<EstateItem> = {}): EstateItem =>
  land({ id: "y", name: "염전", farmingCategory: "salt_field", ...over });
const stock = (over: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "s", category: "listed_stock", name: "영농법인", farmingCategory: "corporate_stock",
    listedStockAvgPrice: 10_000, listedStockShares: 100_000,
    isSection22NotMajorConfirmed: false, isSection22MajorShareholder: true, ...over,
  }) as EstateItem;
const alloc = (rows: [string, number][]) => ({ heirAllocations: rows.map(([heirId, n]) => ({ heirId, amount: n * E })) });

interface Scenario {
  items: EstateItem[];
  deathDate: string;
  farming?: FarmingInheritanceInput | null;
  heirs?: Heir[];
}

/** ④ 자동값 → ⑧ → ⑫·라우트 */
async function run({ items, deathDate, farming = personal, heirs = HEIRS }: Scenario) {
  const f = farming ?? undefined;
  const suggested = suggestFarmingAssetValue(items, f, deathDate, heirs);
  const input = {
    decedentType: "resident", deathDate, heirs, estateItems: items, preGiftsWithin10Years: [],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs, farming: f, farmingAssetValue: suggested.value > 0 ? suggested.value : undefined },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput;
  expect(validateInheritanceTaxInput(input)).toBeNull();
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    }),
  );
  const json = (await res.json()) as { result: InheritanceTaxResult };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  const r = json.result;
  return {
    value: suggested.value,
    notes: (suggested.notes ?? []).join("\n"),
    deduction: r.deductionDetail.farmingDeduction,
    reasons: (r.deductionDetail.farmingDetail?.ineligibleReasons ?? []).join(" / "),
    warnings: (r.warnings ?? []).join("\n"),
    finalTax: r.finalTax,
  };
}

const toA = alloc([["a", 10]]);
const half = alloc([["a", 5], ["b", 5]]);

describe("N-92 조세포탈·회계부정 배제는 2023.1.1. 이후 상속개시분부터", () => {
  const items = [land(toA), cash];
  const fraud = { ...personal, hasTaxFraudConviction: true };

  it.each([
    ["2016-01-15", 394_200_000],
    ["2022-06-01", 424_860_000],
    ["2022-12-31", 424_860_000],
  ])("%s 상속은 남은 값이 있어도 공제한다", async (deathDate, finalTax) => {
    const r = await run({ items, farming: fraud, deathDate });
    expect(r).toMatchObject({ deduction: 10 * E, finalTax, reasons: "" });
  });

  it("경계 당일 2023-01-01은 배제한다", async () => {
    const r = await run({ items, farming: fraud, deathDate: "2023-01-01" });
    expect(r).toMatchObject({ deduction: 0, finalTax: 812_860_000 });
    expect(r.reasons).toContain("§18의3⑥");
  });

  it("법인 영농도 같다", async () => {
    const farming = { ...corporate, hasTaxFraudConviction: true };
    const before = await run({ items: [stock(), cash], farming, deathDate: "2022-06-01" });
    expect(before).toMatchObject({ deduction: 10 * E, finalTax: 424_860_000 });
    expect((await run({ items: [stock(), cash], farming, deathDate: "2023-01-01" })).deduction).toBe(0);
  });

  it("상속인별 평가를 켜도 같다", async () => {
    const farming = { ...fraud, heirAssessments: onlyA };
    expect((await run({ items, farming, deathDate: "2022-06-01" })).deduction).toBe(10 * E);
    expect((await run({ items, farming, deathDate: "2023-01-01" })).deduction).toBe(0);
  });
});

describe("N-94 염전은 2020.2.11. 이후 상속개시분부터", () => {
  const items = [salt(toA), cash];

  it("경계 전일 2020-02-10은 빼고 알린다", async () => {
    const r = await run({ items, deathDate: "2020-02-10" });
    expect(r).toMatchObject({ value: 0, deduction: 0, finalTax: 812_860_000 });
    expect(r.notes).toContain("염전 1건 제외");
    expect(r.warnings).toContain("염전 1건 제외");
  });

  it("경계 당일 2020-02-11은 넣는다", async () => {
    const r = await run({ items, deathDate: "2020-02-11" });
    expect(r).toMatchObject({ value: 10 * E, deduction: 10 * E, finalTax: 424_860_000 });
  });

  it("2016-01-01", async () => {
    expect(await run({ items, deathDate: "2016-01-01" })).toMatchObject({ deduction: 0, finalTax: 754_200_000 });
  });

  it("농지와 함께면 농지만 넣고 직접 입력 확인 문구에 자산 종류를 적는다", async () => {
    const mixed = [salt({ marketValue: 5 * E, ...alloc([["a", 5]]) }), land({ marketValue: 5 * E, ...alloc([["a", 5]]) }), cash];
    const r = await run({ items: mixed, deathDate: "2020-02-10" });
    expect(r).toMatchObject({ value: 5 * E, deduction: 5 * E, finalTax: 618_860_000 });
    expect(r.warnings).toContain("자산 종류");
  });

  it("요건 미입력이어도 뺀다", async () => {
    expect((await run({ items, farming: null, deathDate: "2020-02-10" })).value).toBe(0);
  });
});

describe("N-95 2016.2.5. 전 상속은 영농상속재산 전부를 영농 상속인이 받아야 한다", () => {
  const perHeir = { ...personal, heirAssessments: onlyA };
  const items = [land(half), cash];

  it.each([
    ["2016-02-04", 0, 754_200_000],
    ["2016-01-01", 0, 754_200_000],
    ["2016-02-05", 5 * E, 574_200_000],
  ])("%s 비영농 상속인이 일부를 받으면", async (deathDate, deduction, finalTax) => {
    const r = await run({ items, farming: perHeir, deathDate });
    expect(r).toMatchObject({ deduction, finalTax });
    if (deduction === 0) expect(r.reasons).toContain("전부");
    else expect(r.reasons).toBe("");
  });

  it("④ 안내 — 자격자 직접 지정도 같다", async () => {
    const r = await run({ items, farming: { ...personal, qualifiedHeirIds: ["a"] }, deathDate: "2016-02-04" });
    expect(r).toMatchObject({ value: 5 * E, deduction: 0 });
    expect(r.notes).toContain("2016.2.5. 전 상속 — 영농상속재산 전부");
    const after = await run({ items, farming: { ...personal, qualifiedHeirIds: ["a"] }, deathDate: "2016-02-05" });
    expect(after.notes).not.toContain("2016.2.5. 전 상속 — 영농상속재산 전부");
  });

  it("전부를 영농 상속인이 받으면 그대로 공제한다", async () => {
    const d = "2016-02-04";
    expect(await run({ items: [land(toA), cash], farming: perHeir, deathDate: d }))
      .toMatchObject({ deduction: 10 * E, finalTax: 394_200_000 });
    expect(await run({ items, farming: { ...personal, heirAssessments: both }, deathDate: d }))
      .toMatchObject({ deduction: 10 * E, finalTax: 394_200_000 });
    // 취득 2년 이내 자산은 영농상속재산이 아니므로 비영농 상속인이 받아도 된다
    const recent = land({ id: "n", marketValue: 5 * E, farmingAcquisitionDate: "2015-06-01", ...alloc([["b", 5]]) });
    expect(await run({ items: [land(toA), recent, cash], farming: perHeir, deathDate: d }))
      .toMatchObject({ deduction: 10 * E, finalTax: 574_200_000 });
  });

  it("법인 영농 주식은 상속인 1명이 전부", async () => {
    const farming = { ...corporate, heirAssessments: both };
    const split = [stock(half), cash];
    const before = await run({ items: split, farming, deathDate: "2016-02-04" });
    expect(before).toMatchObject({ deduction: 0, finalTax: 754_200_000 });
    expect(before.reasons).toContain("1명");
    expect((await run({ items: [stock(toA), cash], farming, deathDate: "2016-02-04" })).deduction).toBe(10 * E);
    expect((await run({ items: split, farming, deathDate: "2016-02-05" })).deduction).toBe(10 * E);
  });

  it("법인 — 받는 사람에 영농후계자가 있으면 막지 않고 확인 필요를 알린다", async () => {
    const successor = { ...corporate, heirAssessments: [assess("a", { isDesignatedSuccessor: true }), assess("b")] };
    const split = [stock(half), cash];
    const r = await run({ items: split, farming: successor, deathDate: "2016-02-04" });
    expect(r).toMatchObject({ deduction: 10 * E, finalTax: 394_200_000 });
    expect(r.notes).toContain("확인 필요");
    expect(r.warnings).toContain("상속인 1명");
    const after = await run({ items: split, farming: successor, deathDate: "2016-02-05" });
    expect(after.warnings).not.toContain("상속인 1명");
  });

  it("법인 — 후계자가 있어도 비영농자가 받으면 배제한다", async () => {
    const farming = {
      ...corporate,
      heirAssessments: [assess("a", { isDesignatedSuccessor: true }), assess("b", { heirTwoYearFarming: false })],
    };
    expect((await run({ items: [stock(half), cash], farming, deathDate: "2016-02-04" })).deduction).toBe(0);
  });

  it.each([personal, null])("수유자가 일부를 받으면 배제한다 (요건 %o)", async (farming) => {
    const toLegatee = [land(alloc([["a", 5], ["c", 5]])), cash];
    const heirs = [...HEIRS, LEGATEE];
    const before = await run({ items: toLegatee, heirs, farming, deathDate: "2016-02-04" });
    expect(before.deduction).toBe(0);
    expect(before.reasons).toContain("전부");
    expect((await run({ items: toLegatee, heirs, farming, deathDate: "2016-02-05" })).deduction).toBe(5 * E);
  });

  it("직접 입력만 한 경우에는 전부 요건 확인 문구를 더한다", async () => {
    const input = async (deathDate: string) => {
      const res = await POST(
        new NextRequest("http://localhost/api/calc/inheritance", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decedentType: "resident", deathDate, heirs: HEIRS, estateItems: [land({ farmingCategory: undefined }), cash],
            preGiftsWithin10Years: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
            deductionInput: { heirs: HEIRS, farmingAssetValue: 10 * E }, creditInput: { isFiledOnTime: true },
          }),
        }),
      );
      return ((await res.json()) as { result: InheritanceTaxResult }).result.warnings?.join("\n") ?? "";
    };
    expect(await input("2016-02-04")).toContain(FARMING_TYPED_NOTICE);
    expect(await input("2016-02-04")).toContain("2016.2.5. 전 상속은 영농상속재산 전부");
    expect(await input("2016-02-05")).not.toContain("2016.2.5. 전 상속은 영농상속재산 전부");
  });
});

/** 사용자 답을 기다리는 경우 — 종전 동작을 그대로 둔다 (바꾸면 이 단언을 함께 고친다) */
describe("N-95 결정 대기 — 현재 동작 유지", () => {
  const d = "2016-02-04";

  it("자격자를 알 수 없는데 2명이 받으면 공제한다", async () => {
    for (const [items, farming] of [
      [[land(half), cash], personal],
      [[stock(half), cash], corporate],
    ] as const) {
      expect(await run({ items: [...items], farming, deathDate: d }))
        .toMatchObject({ deduction: 10 * E, finalTax: 394_200_000 });
    }
  });

  it("협의분할 미입력 + 비자격 상속인은 자격자 법정상속분을 공제한다", async () => {
    const r = await run({ items: [land(), cash], farming: { ...personal, heirAssessments: onlyA }, deathDate: d });
    expect(r).toMatchObject({ deduction: 5 * E, finalTax: 574_200_000 });
  });
});

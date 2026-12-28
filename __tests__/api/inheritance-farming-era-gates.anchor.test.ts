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
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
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
  /** 「영농상속재산가액」에 직접 넣은 값 — 없으면 ④ 자동값 */
  typed?: number;
  /** 2016.2.5. 전 + 분류 자산 없는 직접 입력의 「전부 수령」 확인 칸 */
  confirmed?: boolean;
  decedentType?: InheritanceTaxInput["decedentType"];
}

/** ④ 자동값(또는 직접 입력)으로 만든 API 입력 */
function build({ items, deathDate, farming = personal, heirs = HEIRS, typed, confirmed, decedentType = "resident" }: Scenario) {
  const f = farming ?? undefined;
  const suggested = suggestFarmingAssetValue(items, f, deathDate, heirs);
  const input = {
    decedentType, deathDate, heirs, estateItems: items, preGiftsWithin10Years: [],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: {
      heirs, farming: f, farmingAssetValue: typed ?? (suggested.value > 0 ? suggested.value : undefined),
      farmingWholeReceiptConfirmed: confirmed,
    },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput;
  return { input, suggested };
}
const post = (input: InheritanceTaxInput) =>
  POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    }),
  );

/** ④ 자동값 → ⑧ → ⑫·라우트 */
async function run(scenario: Scenario) {
  const { input, suggested } = build(scenario);
  expect(validateInheritanceTaxInput(input)).toBeNull();
  const res = await post(input);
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
            deductionInput: { heirs: HEIRS, farmingAssetValue: 10 * E, farmingWholeReceiptConfirmed: true },
            creditInput: { isFiledOnTime: true },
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

/** 2단계 협의분할·5단계 요건 입력에서 그대로 만든 폼 — 단계 진행 게이트용 */
function stepErrors(step: number, { items, deathDate, farming = personal, heirs = HEIRS, typed }: Scenario) {
  return collectStepErrors(step, {
    ...INITIAL_FORM, deathDate, heirs, estateItems: items,
    farming: farming ?? undefined,
    farmingAssetValue: typed === undefined ? "" : String(typed),
  });
}

const QUALIFY = "누가 영농에 종사하는 상속인인지 알 수 없습니다";
const toB = alloc([["b", 10]]);
/** 농지 2필지를 갑·을이 하나씩 */
const eachOne = [land(toA), land({ id: "g", name: "밭", ...toB }), cash];
const split = [land(half), cash];
const stockSplit = [stock(half), cash];

/** 사용자 결정 1a — 자격자를 알 수 없는데 2명 이상이 영농재산을 받으면 계산을 막는다 */
describe("N-95 1a 영농 상속인을 알 수 없으면 차단 (2016.2.5. 전)", () => {
  const d = "2016-02-04";
  const BLOCKED: [string, Scenario][] = [
    ["농지 5:5 · 요건 미입력", { items: split, farming: null, deathDate: d }],
    ["농지 5:5 · 일괄", { items: split, deathDate: d }],
    ["농지 미분할 · 요건 미입력", { items: [land(), cash], farming: null, deathDate: d }],
    ["법인 주식 5:5 · 일괄", { items: stockSplit, farming: corporate, deathDate: d }],
    ["2필지를 갑·을이 하나씩", { items: eachOne, deathDate: d }],
    ["5:5 + 3억 직접 입력", { items: split, deathDate: d, typed: 3 * E }],
    ["2016-01-01", { items: split, deathDate: "2016-01-01" }],
  ];

  it.each(BLOCKED)("%s — ⑧·⑫·단계 진행이 같은 문구로 막는다", async (_name, scenario) => {
    const { input } = build(scenario);
    const message = validateInheritanceTaxInput(input);
    expect(message).toContain(QUALIFY);
    const res = await post(input);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { issues: { path: string[]; message: string }[] };
    expect(json.issues).toEqual([expect.objectContaining({ path: ["deductionInput", "farming"], message })]);
    expect(stepErrors(4, scenario)).toContain(message);
    for (const step of [0, 1, 2, 3]) expect(stepErrors(step, scenario)).not.toContain(message);
  });

  it.each([["갑", toA], ["을", toB]])("%s 1명이 전부 받으면 공제한다", async (_name, allocation) => {
    for (const farming of [personal, null]) {
      const scenario = { items: [land(allocation), cash], farming, deathDate: d };
      expect(await run(scenario)).toMatchObject({ deduction: 10 * E, finalTax: 394_200_000 });
      expect(stepErrors(4, scenario)).toEqual([]);
    }
  });

  it("상속인 1명이면 미분할이어도 막지 않는다", async () => {
    const r = await run({ items: [land(), cash], heirs: [HEIRS[0]], deathDate: d });
    expect(r.deduction).toBe(10 * E);
  });

  it("영농 분류 자산이 없는 직접 입력 · 직접 0 · 비거주자는 막지 않는다", async () => {
    const unclassified = [land({ farmingCategory: undefined, ...half }), cash];
    // 막지는 않되, 「전부 수령」 확인이 없으면 공제하지 않는다
    expect((await run({ items: unclassified, deathDate: d, typed: 10 * E })).deduction).toBe(0);
    expect((await run({ items: unclassified, deathDate: d, typed: 10 * E, confirmed: true })).deduction).toBe(10 * E);
    const zero = { items: split, deathDate: d, typed: 0 };
    expect((await run(zero)).deduction).toBe(0);
    expect(stepErrors(4, zero)).toEqual([]);
    expect(validateInheritanceTaxInput(build({ items: split, deathDate: d, decedentType: "non_resident" }).input) ?? "")
      .not.toContain(QUALIFY);
  });

  it("일괄 상속인 요건 미충족은 지금처럼 사유만 낸다", async () => {
    const r = await run({ items: split, farming: { ...personal, heirTwoYearFarming: false }, deathDate: d });
    expect(r.deduction).toBe(0);
  });

  it.each([
    ["상속인별 둘 다 자격", { ...personal, heirAssessments: both }],
    ["일괄 + 직접 선택 갑·을", { ...personal, qualifiedHeirIds: ["a", "b"] }],
  ])("%s — 고르면 풀린다", async (_name, farming) => {
    const scenario = { items: split, farming, deathDate: d };
    expect(await run(scenario)).toMatchObject({ deduction: 10 * E, finalTax: 394_200_000 });
    expect(stepErrors(4, scenario)).toEqual([]);
  });

  it("④ 안내에도 차단 사유를 적는다", () => {
    expect(build({ items: split, deathDate: d }).suggested.notes?.join("\n")).toContain(QUALIFY);
    expect(build({ items: split, deathDate: "2016-02-05" }).suggested.notes?.join("\n") ?? "").not.toContain(QUALIFY);
  });
});

/** 사용자 결정 2a — 협의분할 미입력 + 영농에 종사하지 않는 법정상속인 → 0원 + 협의분할 입력 안내 */
describe("N-95 2a 미분할에 비영농 상속인 몫이 있으면 0 (2016.2.5. 전)", () => {
  const d = "2016-02-04";
  const perHeir = { ...personal, heirAssessments: onlyA };
  const SPOUSE: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1980-01-01" };
  const FETUS: Heir = { id: "t", relation: "child", name: "태아", isFetus: true };

  it.each([
    ["상속인별 갑만", { items: [land(), cash], farming: perHeir, deathDate: d }, 754_200_000],
    ["직접 선택 갑", { items: [land(), cash], farming: { ...personal, qualifiedHeirIds: ["a"] }, deathDate: d }, 754_200_000],
    ["3억 직접 입력", { items: [land(), cash], farming: perHeir, deathDate: d, typed: 3 * E }, 754_200_000],
    ["갑 필지 + 미분할 필지", { items: [land(toA), land({ id: "g", name: "밭" }), cash], farming: perHeir, deathDate: d }, 1_158_750_000],
    ["법인 주식", { items: [stock(), cash], farming: { ...corporate, heirAssessments: onlyA }, deathDate: d }, 754_200_000],
  ] as [string, Scenario, number][])("%s — 공제 0 · 협의분할 안내", async (_name, scenario, finalTax) => {
    const r = await run(scenario);
    expect(r).toMatchObject({ deduction: 0, finalTax });
    expect(r.reasons).toContain("전부");
    expect(r.reasons).toContain("협의분할");
    expect(r.notes).toContain("협의분할 직접 입력");
    expect(r.notes).not.toContain("법정상속분(1/2)만");
    expect(stepErrors(4, scenario)).toEqual([]);
  });

  it("협의분할로 갑 전액을 입력하면 공제한다", async () => {
    const r = await run({ items: [land(toA), cash], farming: perHeir, deathDate: d });
    expect(r).toMatchObject({ deduction: 10 * E, finalTax: 394_200_000 });
  });

  it("미분할이어도 법정상속인이 모두 자격이면 공제한다", async () => {
    const r = await run({ items: [land(), cash], farming: { ...personal, heirAssessments: both }, deathDate: d });
    expect(r).toMatchObject({ deduction: 10 * E, finalTax: 394_200_000 });
  });

  it("법인 주식 미분할 + 둘 다 자격은 5:5와 같이 1명 요건으로 배제하고, 후계자면 확인 필요만 알린다", async () => {
    const r = await run({ items: [stock(), cash], farming: { ...corporate, heirAssessments: both }, deathDate: d });
    expect(r).toMatchObject({ deduction: 0, finalTax: 754_200_000 });
    expect(r.reasons).toContain("1명");
    const successor = { ...corporate, heirAssessments: [assess("a", { isDesignatedSuccessor: true }), assess("b")] };
    const s = await run({ items: [stock(), cash], farming: successor, deathDate: d });
    expect(s.deduction).toBe(10 * E);
    expect(s.notes).toContain("확인 필요");
  });

  it("태아의 법정상속분이 있으면 공제하지 않고(차단 아님), 배우자가 전부 받으면 공제한다", async () => {
    const heirs = [SPOUSE, FETUS];
    const undivided = await run({ items: [land(), cash], heirs, farming: null, deathDate: d });
    expect(undivided.deduction).toBe(0);
    expect(undivided.reasons).toContain("협의분할");
    const toSpouse = [land(alloc([["s", 10]])), cash];
    expect((await run({ items: toSpouse, heirs, farming: null, deathDate: d })).deduction).toBe(10 * E);
    const after = await run({ items: [land(), cash], heirs, farming: null, deathDate: "2016-02-05" });
    expect(after.deduction).toBe(10 * E);
  });
});

/** 2016.2.5. 이후 상속은 1a·2a 입력에도 그대로다 */
describe("N-95 1a·2a 경계 2016-02-05", () => {
  const d = "2016-02-05";

  it.each([
    ["농지 5:5 · 요건 미입력", { items: split, farming: null, deathDate: d }, 10 * E, 394_200_000],
    ["농지 미분할 · 요건 미입력", { items: [land(), cash], farming: null, deathDate: d }, 10 * E, 394_200_000],
    ["법인 주식 5:5 · 일괄", { items: stockSplit, farming: corporate, deathDate: d }, 10 * E, 394_200_000],
    ["미분할 · 갑만 자격", { items: [land(), cash], farming: { ...personal, heirAssessments: onlyA }, deathDate: d }, 5 * E, 574_200_000],
    ["법인 미분할 · 둘 다", { items: [stock(), cash], farming: { ...corporate, heirAssessments: both }, deathDate: d }, 10 * E, 394_200_000],
  ] as [string, Scenario, number, number][])("%s", async (_name, scenario, deduction, finalTax) => {
    expect(await run(scenario)).toMatchObject({ deduction, finalTax });
    expect(stepErrors(4, scenario)).toEqual([]);
  });
});

describe("N-95 1a ④ 자동값 안내는 ⑧과 같은 조건", () => {
  const notes = (gate?: Parameters<typeof suggestFarmingAssetValue>[4]) =>
    (suggestFarmingAssetValue(split, personal, "2016-02-04", HEIRS, gate).notes ?? []).join("\n");

  it("거주자 · 빈칸(자동값)이면 안내한다", () => {
    expect(notes()).toContain(QUALIFY);
    expect(notes({ decedentType: "resident" })).toContain(QUALIFY);
  });

  it.each([
    ["비거주자", { decedentType: "non_resident" as const }],
    ["직접 0", { decedentType: "resident" as const, typedValue: 0 }],
  ])("%s — 계산이 막히지 않으므로 안내하지 않는다", (_name, gate) => {
    expect(notes(gate)).not.toContain(QUALIFY);
  });
});

describe("N-95 법인 영농 주식의 1명 요건 — 미분할이면 입력 방법을 함께 적는다", () => {
  const qualifiedBoth = { ...corporate, qualifiedHeirIds: ["a", "b"] };
  const HOW = "1명이 전부 받았다면 2단계 자산 카드의 「협의분할 직접 입력」";

  it("미분할 — 0원과 입력 안내, 1명에게 입력하면 공제", async () => {
    const undivided = await run({ items: [stock(), cash], farming: qualifiedBoth, deathDate: "2016-02-04" });
    expect(undivided.deduction).toBe(0);
    expect(undivided.reasons).toContain("구 상증령 §16③2호");
    expect(undivided.reasons).toContain(HOW);
    expect((await run({ items: [stock(toA), cash], farming: qualifiedBoth, deathDate: "2016-02-04" })).deduction).toBe(10 * E);
  });

  it("5:5로 입력한 경우에는 입력 안내를 붙이지 않는다", async () => {
    const r = await run({ items: stockSplit, farming: qualifiedBoth, deathDate: "2016-02-04" });
    expect(r.deduction).toBe(0);
    expect(r.reasons).not.toContain(HOW);
  });
});

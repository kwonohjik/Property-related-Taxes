/**
 * 별지 제2호서식 영농상속공제신고서 — 데이터 빌더 anchor
 * 서식 원문: 상증칙 별지 제2호서식 <개정 2025. 3. 21.>
 *
 * 값은 ④와 같은 인자의 `suggestFarmingAssetValue` → 실엔진 `calcInheritanceTax` 결과를 옮긴다.
 */
import { describe, it, expect } from "vitest";
import { buildBesshi2Data } from "@/lib/calc/besshi-2-farming-data";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { suggestFarmingAssetValue } from "@/lib/calc/inheritance-deduction-suggest";
import { farmingAssetRows } from "@/lib/calc/farming-asset-value-suggest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  EstateItem,
  FarmingInheritanceInput,
  Heir,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-05-03";
const C1: Heir = { id: "c1", relation: "child", name: "일", birthDate: "1975-01-01", residentNumber: "750101-1111111" };
const C2: Heir = { id: "c2", relation: "child", name: "이", birthDate: "1978-01-01", residentNumber: "780101-2222222" };

const personalFarming = (extra: Partial<FarmingInheritanceInput> = {}): FarmingInheritanceInput => ({
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
  ...extra,
});

const land = (extra: Partial<EstateItem> = {}): EstateItem => ({
  id: "land",
  category: "real_estate_land",
  name: "밭",
  marketValue: 500_000_000,
  farmingCategory: "farmland",
  areaSqm: 1000,
  estateAddress: { road: "", jibun: "경기도 여주시 가남읍 1-1", pnu: "" },
  ...extra,
});

const corpStock = (extra: Partial<EstateItem> = {}): EstateItem => ({
  id: "st",
  category: "unlisted_stock",
  name: "영농법인",
  marketValue: 600_000_000,
  farmingCategory: "corporate_stock",
  ...extra,
});

const NBA = { nonBusinessLand: 500_000_000, nonOperatingFinancial: 233_200_000 };

function run(
  items: EstateItem[],
  opts: {
    deathDate?: string;
    farming?: FarmingInheritanceInput;
    typed?: number;
    heirs?: Heir[];
    decedentType?: "resident" | "non_resident";
  } = {},
) {
  const deathDate = opts.deathDate ?? DEATH;
  const heirs = opts.heirs ?? [C1];
  const suggest = suggestFarmingAssetValue(items, opts.farming, deathDate, heirs);
  const result = calcInheritanceTax({
    decedentType: opts.decedentType ?? "resident",
    deathDate,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    estateItems: items,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate, farming: opts.farming, farmingAssetValue: opts.typed ?? suggest.value },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
  const d = buildBesshi2Data(result, items, opts.farming, heirs, "피상속", "450101-1234567", deathDate);
  return { suggest, result, d };
}

const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);

describe("별지 2호 — 「소득세법」 영농", () => {
  it("농지 1건 단독 상속 — ①=⑧=영농재산가액, ⑩=공제액=부표3 ㉕", () => {
    const { result, d } = run([land()]);
    expect(d!.target).toBe(result.deductionDetail.farmingDetail!.appliedAssetValue);
    expect(d!.deduction).toBe(result.deductionDetail.farmingDeduction);
    expect(d!.deduction).toBe(buildBuppyo3Data(result, []).deduction.farming);
    expect(d!.personalTotal).toBe(d!.target);
    expect(d!.personalRows).toEqual([
      { code: "① 농지", location: "경기도 여주시 가남읍 1-1", quantity: "1,000㎡", amount: 500_000_000 },
    ]);
    expect(d!.limit).toBe(3_000_000_000);
    expect(d!.corporateRows).toEqual([]);
    expect([d!.corporateTotal, d!.corporate, d!.corporateTarget]).toEqual([null, null, null]);
    expect(d!.decedentName).toBe("피상속");
    expect(d!.decedentResidentNumber).toBe("450101-1234567");
    expect(d!.heirName).toBe("일");
    expect(d!.heirResidentNumber).toBe("750101-1111111");
    expect(d!.notes).toEqual([]);
  });

  it.each([
    ["2026-05-03", 400_000_000, true],
    ["2026-02-26", 500_000_000, false],
  ])("담보채무 — %s 상속은 가액 %i원", (deathDate, expected, noted) => {
    const { suggest, d } = run([land({ leaseDeposit: 100_000_000 })], { deathDate });
    expect(d!.personalRows[0].amount).toBe(expected);
    expect(d!.personalTotal).toBe(suggest.value);
    expect(d!.notes.some((n) => n.includes("담보채무를 뺀"))).toBe(noted);
  });

  it("담보채무가 평가액 이상이면 행은 남고 가액 0", () => {
    const items = [land({ leaseDeposit: 500_000_000 }), land({ id: "l2", areaSqm: 10, marketValue: 100_000_000 })];
    const { d } = run(items);
    expect(d!.personalRows.map((r) => r.amount)).toEqual([0, 100_000_000]);
  });

  it("자격자 1명에게 배분된 몫만 — 면적은 자격자 배분 합, 없으면 빈칸", () => {
    const farming = personalFarming({ qualifiedHeirIds: ["c1"] });
    const alloc = [
      { heirId: "c1", amount: 300_000_000, areaM2: 600 },
      { heirId: "c2", amount: 200_000_000, areaM2: 400 },
    ];
    const withArea = run([land({ heirAllocations: alloc })], { farming, heirs: [C1, C2] });
    expect(withArea.d!.personalRows[0]).toMatchObject({ quantity: "600㎡", amount: 300_000_000 });
    expect(withArea.d!.personalTotal).toBe(withArea.suggest.value);
    expect(withArea.d!.heirName).toBe("일");
    expect(withArea.d!.heirResidentNumber).toBe("750101-1111111");

    const noArea = run([land({ heirAllocations: alloc.map(({ heirId, amount }) => ({ heirId, amount })) })], {
      farming,
      heirs: [C1, C2],
    });
    expect(noArea.d!.personalRows[0].quantity).toBeUndefined();
  });

  it("미분할 — 자격자의 법정상속분, 수량 빈칸 + 주석", () => {
    const farming = personalFarming({ qualifiedHeirIds: ["c1"] });
    const { suggest, d } = run([land()], { farming, heirs: [C1, C2] });
    expect(d!.personalRows[0].amount).toBe(250_000_000);
    expect(d!.personalRows[0].quantity).toBeUndefined();
    expect(d!.personalTotal).toBe(suggest.value);
    expect(d!.notes.join()).toContain("법정상속분");
  });

  it("자격자가 2명 이상이면 성명을 나열하고 주민등록번호는 비운다", () => {
    const { d } = run([land()], { farming: personalFarming({ qualifiedHeirIds: ["c1", "c2"] }), heirs: [C1, C2] });
    expect(d!.heirName).toBe("일, 이");
    expect(d!.heirResidentNumber).toBeUndefined();
  });

  it("자격자를 정하지 않으면 영농자산 수령자", () => {
    const { d } = run([land({ heirAllocations: [{ heirId: "c2", amount: 500_000_000 }] })], { heirs: [C1, C2] });
    expect(d!.heirName).toBe("이");
  });

  it("영농 종류 7가지 → 코드 ①~⑦", () => {
    const categories = [
      "farmland",
      "pasture",
      "forest_land",
      "fishing_vessel",
      "fishing_right",
      "agricultural_building",
      "salt_field",
    ] as const;
    const items = categories.map((c, i) => land({ id: c, farmingCategory: c, marketValue: 10_000_000 + i }));
    const { d } = run(items);
    expect(d!.personalRows.map((r) => r.code.slice(0, 1))).toEqual(["①", "②", "③", "④", "⑤", "⑥", "⑦"]);
  });
});

describe("별지 2호 — 「법인세법」 영농", () => {
  it("법인 1건 — ④·㉮~㉲·⑤~⑦·가-2(③×⑦)가 엔진 값과 일치", () => {
    const { result, d } = run([corpStock({ corporateTotalAssets: 2_000_000_000, corporateNonBusinessAssets: NBA })]);
    expect(d!.corporateRows).toEqual([{ name: "영농법인", amount: 600_000_000 }]);
    expect(d!.corporateTotal).toBe(600_000_000);
    expect(d!.corporate).toEqual({
      totalAssets: 2_000_000_000,
      lines: { land: 500_000_000, rented: 0, loans: 0, excessCash: 0, financial: 233_200_000 },
      nonBusinessTotal: 733_200_000,
      businessAssets: 1_266_800_000,
      ratio: "63.34%",
    });
    expect(d!.corporateTarget).toBe(380_040_000);
    expect(d!.target).toBe(380_040_000);
    expect(d!.deduction).toBe(result.deductionDetail.farmingDeduction);
    expect(d!.deduction).toBe(380_040_000);
    expect(d!.personalRows).toEqual([]);
    expect(d!.personalTotal).toBeNull();
    expect(d!.notes).toEqual([]);
  });

  it("상장주식 — 주식수·1주당 가액, 일부만 받으면 주식수 빈칸·가액은 받는 몫", () => {
    const listed = corpStock({
      category: "listed_stock",
      marketValue: undefined,
      companyName: "상장영농",
      listedStockShares: 1_000,
      listedStockAvgPrice: 50_000,
    });
    const whole = run([listed]);
    expect(whole.d!.corporateRows).toEqual([
      { name: "상장영농", shares: 1_000, perShare: 50_000, amount: 50_000_000 },
    ]);

    const part = run(
      [
        {
          ...listed,
          heirAllocations: [
            { heirId: "c1", amount: 30_000_000 },
            { heirId: "c2", amount: 20_000_000 },
          ],
        },
      ],
      {
        farming: {
          type: "corporate",
          decedentCorporateMet: true,
          heirIsAdult: true,
          heirTwoYearFarming: true,
          heirCorporateOfficer: true,
          qualifiedHeirIds: ["c1"],
        } as FarmingInheritanceInput,
        heirs: [C1, C2],
      },
    );
    expect(part.d!.corporateRows[0].shares).toBeUndefined();
    expect(part.d!.corporateRows[0].amount).toBe(30_000_000);
  });

  it("총자산가액을 넣지 않으면 ④~⑦ 빈칸 + 주석", () => {
    const { d } = run([corpStock()]);
    expect(d!.corporate).toBeNull();
    expect(d!.corporateTarget).toBe(600_000_000);
    expect(d!.notes.join()).toContain("총자산가액");
  });

  it("법인 2건 — ④~⑦ 빈칸, 가-2(③×⑦)는 합계 + 주석", () => {
    const items = [
      corpStock({ corporateTotalAssets: 2_000_000_000, corporateNonBusinessAssets: NBA }),
      corpStock({ id: "st2", name: "둘째법인", marketValue: 100_000_000 }),
    ];
    const { suggest, d } = run(items);
    expect(d!.corporate).toBeNull();
    expect(d!.corporateTotal).toBe(700_000_000);
    expect(d!.corporateTarget).toBe(suggest.value);
    expect(d!.corporateTarget).toBe(480_040_000);
    expect(d!.notes.join()).toContain("2건");
  });
});

describe("별지 2호 — ⑧·⑨·⑩과 표시 조건", () => {
  it("직접 입력액이 분류 합계와 다르면 ⑧은 행 합계, ⑩은 엔진 값 + 주석", () => {
    const { result, d } = run([land()], { typed: 300_000_000 });
    expect(d!.target).toBe(500_000_000);
    expect(d!.deduction).toBe(result.deductionDetail.farmingDeduction);
    expect(d!.deduction).toBe(300_000_000);
    expect(d!.notes.join()).toContain("300,000,000원");
  });

  it("분류한 재산 없이 직접 입력 — ⑧=입력액, 가-1·가-2 빈 표", () => {
    const cash: EstateItem = { id: "cash", category: "cash", name: "예금", marketValue: 4_000_000_000 };
    const { d } = run([cash], { typed: 1_000_000_000 });
    expect(d!.personalRows).toEqual([]);
    expect(d!.corporateRows).toEqual([]);
    expect(d!.personalTotal).toBeNull();
    expect(d!.target).toBe(1_000_000_000);
    expect(d!.deduction).toBe(1_000_000_000);
    expect(d!.heirName).toBe("일");
    expect(d!.notes.join()).toContain("⑧");
  });

  it("한도 — 30억 초과는 ⑩=30억, 2022년 상속은 ⑨=20억 + 주석", () => {
    const big = run([land({ marketValue: 3_500_000_000 })]);
    expect(big.d!.deduction).toBe(3_000_000_000);
    expect(big.d!.notes).toEqual([]);

    const old = run([land({ marketValue: 3_500_000_000 })], { deathDate: "2022-06-01" });
    expect(old.d!.limit).toBe(2_000_000_000);
    expect(old.d!.deduction).toBe(2_000_000_000);
    expect(old.d!.notes.join()).toContain("당시 한도");
  });

  it("공제액이 없으면 서식이 없다 — 요건 미충족·비거주자·재산 없음", () => {
    expect(run([land()], { farming: personalFarming({ decedentResidenceMet: false }) }).d).toBeNull();
    expect(run([land()], { decedentType: "non_resident" }).d).toBeNull();
    expect(run([], {}).d).toBeNull();
  });
});

describe("별지 2호 — 주석 문구와 상속인 칸", () => {
  it("담보채무를 뺀 행이 없으면 담보채무를 말하지 않는다 (2026.2.27. 전 · 자격자 1명 · 미분할)", () => {
    const { d } = run([land({ leaseDeposit: 100_000_000 })], {
      deathDate: "2025-05-01",
      farming: personalFarming({ qualifiedHeirIds: ["c1"] }),
      heirs: [C1, C2],
    });
    expect(d!.personalRows[0].amount).toBe(250_000_000);
    expect(d!.notes.join()).not.toContain("담보채무");
    expect(d!.notes.join()).toContain("영농상속인이 받는 몫");
    expect(d!.notes.join()).toContain("법정상속분");
  });

  it("⑦이 나누어떨어지지 않으면 가-2 계산 방식을 주석으로 알린다", () => {
    const { d } = run([
      corpStock({
        marketValue: 1_200_000_000,
        corporateTotalAssets: 3_000_000_000,
        corporateNonBusinessAssets: { nonBusinessLand: 1_000_000_000 },
      }),
    ]);
    expect(d!.corporate!.ratio).toBe("66.67%");
    expect(d!.corporateTarget).toBe(800_000_000);
    expect(d!.notes.join()).toContain("반올림하지 않고");
  });

  it("최대주주 할증 상장주식 — 주식수 × 1주당 가액이 가액과 다르면 알린다", () => {
    const { d } = run([
      corpStock({
        category: "listed_stock",
        marketValue: undefined,
        companyName: "상장영농",
        listedStockShares: 10_000,
        listedStockAvgPrice: 100_000,
        isMaxShareholder: true,
        companySize: "large",
      }),
    ]);
    expect(d!.corporateRows[0]).toMatchObject({ shares: 10_000, perShare: 100_000, amount: 1_200_000_000 });
    expect(d!.notes.join()).toContain("할증");
  });

  it("영농 상속인을 알 수 없고 상속인이 2명 이상이면 상속인 칸을 비운다", () => {
    const { d } = run([land()], { heirs: [C1, C2] });
    expect(d!.heirName).toBeUndefined();
    expect(d!.heirResidentNumber).toBeUndefined();
  });
});

describe("farmingAssetRows — 자동 합산과 같은 행", () => {
  it("Σ(value − mortgage) = suggest.value, grossValue는 사업무관자산 차감 전", () => {
    const items = [
      land({ leaseDeposit: 100_000_000 }),
      corpStock({ corporateTotalAssets: 2_000_000_000, corporateNonBusinessAssets: NBA }),
    ];
    const rows = farmingAssetRows(items, undefined, DEATH, [C1]);
    expect(rows.reduce((s, r) => s + r.value - r.mortgage, 0)).toBe(
      suggestFarmingAssetValue(items, undefined, DEATH, [C1]).value,
    );
    expect(rows.map((r) => [r.grossValue, r.value, r.mortgage])).toEqual([
      [500_000_000, 500_000_000, 100_000_000],
      [600_000_000, 380_040_000, 0],
    ]);
    const { d } = run(items);
    expect(sum(d!.personalRows) + d!.corporateTarget!).toBe(d!.target);
  });
});

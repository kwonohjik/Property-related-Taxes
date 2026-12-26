/**
 * 영리법인 유증 §3의2② — 배부표(⑩c/⑩d·*3)·별지 9호(㉙·㉞·㉟·㊳) 표시 anchor.
 *
 * 계획서 docs/00-pm/inheritance-corporate-bequest-exemption.plan.md PR-2.
 * 서식 대조(KoreanLaw 2026-11-30, 별지 9호 2024.3.22. 개정본): 「유증 등 재산가액」·「면제세액」은 번호 없는 줄,
 *   ㉟ = 면제분 납부세액(합계액), 납부할 세액 = ㉔ + ㉕ − ㉖ − ㉗ + ㉟ (+ 가산세).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-06-01";
const heirs: Heir[] = [
  { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true },
  {
    id: "daehan",
    relation: "corporate",
    name: "(주)대한",
    isHeir: false,
    isForProfit: true,
    shareholders: [
      { id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 },
      { id: "eul", relation: "lineal_descendant_of_heir", name: "을", shareRatio: 0.3 },
    ],
  },
];
const input: InheritanceTaxInput = {
  decedentType: "resident",
  deathDate: DEATH,
  estateItems: [
    {
      id: "e1",
      category: "real_estate_land",
      name: "토지",
      marketValue: 500_000_000,
      heirAllocations: [{ heirId: "daehan", amount: 500_000_000 }],
    },
  ],
  funeralExpense: 0,
  funeralIncludesBongan: false,
  debts: 0,
  preGiftsWithin10Years: [],
  heirs,
  deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: 500_000_000 },
  creditInput: { isFiledOnTime: true },
};
const result = calcInheritanceTax(input);

describe("배부표 — 유증분 면제는 증여세액공제(⑩c)가 아니다", () => {
  const table = buildSummaryTable(result, heirs);
  const row = (id: string) => table.rows.find((r) => r.rowId === id);
  it("⑩c 합계 0 · ⑩d 89,000,000 (영리법인 열)", () => {
    expect(row("row-10c-corpCredit")?.total ?? 0).toBe(0);
    expect(row("row-10d-corpBequest")?.total).toBe(89_000_000);
    expect(row("row-10d-corpBequest")?.perHeir["daehan"]).toBe(89_000_000);
  });
  it("*3 상속인등 과세표준상당액 = Σ납부의무자 열 (영리법인 유증분 제외)", () => {
    const r = row("row-s3-afterCorpGifts");
    const sum = Object.values(r?.perHeir ?? {}).reduce<number>((s, v) => s + (v ?? 0), 0);
    expect(r?.total ?? 0).toBe(sum);
  });
});

describe("별지 9호 — 영리법인 면제 블록", () => {
  const f = buildFilingForm9Data(result, heirs, DEATH);
  it("㉚ 0 · ㉟ 89,000,000 · ㉕ − ㉘ = 결정세액 0", () => {
    expect(f.values["㉚"]).toBe(0);
    expect(f.values["㉟"]).toBe(89_000_000);
    expect(f.values["㉕"] - f.values["㉘"]).toBe(result.finalTax);
  });
  it("유증 등 재산가액 5억 · ㊱ 면제분 납부세액 27,300,000 · ㊶ = ㉕ − ㉘ + ㊱", () => {
    expect(f.corporateBequestValue).toBe(500_000_000);
    expect(f.values["㊱"]).toBe(27_300_000);
    expect(f.values["㊶"]).toBe(f.values["㉕"] - f.values["㉘"] + f.values["㊱"]);
  });
});

describe("별지 9호 — ㊱ 면제분 납부세액이 신고불성실가산세(㊴) 기준 금액에 포함", () => {
  // 무신고 20%: 기준 금액 = 결정세액 0 + ㊱ 27,300,000 → ㊴ 5,460,000 · ㊶ = ㊲ − ㊳ + ㊴ + ㊵
  const late = calcInheritanceTax({ ...input, filingPenalty: { filingStatus: "none" } });
  const f = buildFilingForm9Data(late, heirs, DEATH);
  it("㊴ 5,460,000 · ㊲ 27,300,000 · ㊶ 32,760,000", () => {
    expect(f.values["㊱"]).toBe(27_300_000);
    expect(f.values["㊴"]).toBe(5_460_000);
    expect(f.values["㊲"]).toBe(27_300_000);
    expect(f.values["㊶"]).toBe(f.values["㊲"] - f.values["㊳"] + f.values["㊴"] + f.values["㊵"]);
    expect(f.values["㊶"]).toBe(32_760_000);
  });
  it("결정세액(㉕ − ㉘)은 가산세와 무관하게 0 그대로", () => {
    expect(f.values["㉕"] - f.values["㉘"]).toBe(late.finalTax);
    expect(late.finalTax).toBe(0);
  });
});

describe("별지 9호 — 재산을 받은 사람이 없으면 면제분을 내는 주주 상속인이 신고인", () => {
  type Holder = NonNullable<Heir["shareholders"]>[number];
  const declarantOf = (holders: Holder[]) => {
    const hs = heirs.map((h) => (h.id === "daehan" ? { ...h, shareholders: holders } : h));
    const r = calcInheritanceTax({ ...input, heirs: hs, deductionInput: { ...input.deductionInput, heirs: hs } });
    return buildFilingForm9Data(r, hs, DEATH);
  };
  const linked: Holder = { id: "sh1", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 };

  it("상속인과 연결한 주주 → ①⑤에 그 상속인, 빈칸 안내 없음", () => {
    const f = declarantOf([linked]);
    expect(f.declarant).toMatchObject({ name: "갑", relationLabel: "자" });
    expect(f.declarantNote).toBeUndefined();
  });
  it("연결 칸이 없는 옛 이력은 성명이 같은 상속인 — 주주 칸 화면과 같은 규칙", () => {
    const f = declarantOf([{ ...linked, heirRef: undefined }]);
    expect(f.declarant?.name).toBe("갑");
  });
  it.each<[string, Holder[]]>([
    ["상속인의 배우자(§67① 상속인·수유자가 아니다)", [{ id: "sh2", relation: "heir_spouse", name: "갑", shareRatio: 0.4 }]],
    ["지분율 0 — 낼 면제분이 없다", [{ ...linked, shareRatio: 0 }]],
    ["주주 명세 없음", []],
  ])("빈칸 유지: %s", (_label, holders) => {
    const f = declarantOf(holders);
    expect(f.declarant).toBeNull();
    expect(f.declarantNote).toBeDefined();
  });
});

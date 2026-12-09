/**
 * @vitest-environment jsdom
 *
 * CulturalHeritageDeferralCard — 상증령 §76① 분모(상속세 과세가액)·세대생략 할증 중 문화유산 몫 행 (RO2612 별건).
 * | # | 주장 |
 * |---|---|
 * | K-1 | 새 echo: 「상속세 과세가액」 행 + 기본 몫 행 + 할증 몫 행 — 화면 숫자로 기본 몫 + Σ할증 몫 = 징수유예세액(자기일관) |
 * | K-2 | 옛 이력(denominatorTaxableValue 없음 · totalEstateWithPriorGifts만): 종전 라벨·값, undefined 렌더 없음 |
 * | K-3 | 비율 상한 1.0 고지(엔진 notices)가 카드에 보인다 · 고지 없는 결과엔 고지 영역 없음 |
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { CulturalHeritageDeferralCard } from "@/components/calc/results/inheritance/CulturalHeritageDeferralCard";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const DEATH = "2026-06-01";
const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
const GRANDSON = {
  id: "g1", relation: "legatee", name: "손자", birthDate: "1995-01-01", isHeir: false, isGenerationSkipBeneficiary: true,
} as Heir;
const item = (id: string, amount: number, allocs: Array<[string, number]>, heritage?: EstateItem["culturalHeritageType"]) =>
  ({
    id, category: heritage ? "other" : "real_estate_land", name: id, marketValue: amount, culturalHeritageType: heritage,
    heirAllocations: allocs.map(([heirId, a]) => ({ heirId, amount: a })),
  }) as EstateItem;
const calc = (heirs: Heir[], estateItems: EstateItem[], over: Partial<InheritanceTaxInput> = {}) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, preGiftsWithin10Years: [], heirs, deductionInput: { heirs, deathDate: DEATH },
    creditInput: { isFiledOnTime: true }, ...over,
  } as InheritanceTaxInput);
const amt = (s: string) => Number(s.replace(/[^\d]/g, ""));
/** dt 라벨로 같은 행 dd 금액 */
const rowValue = (container: HTMLElement, pred: (label: string) => boolean): number[] =>
  [...container.querySelectorAll("dt")]
    .filter((dt) => pred(dt.textContent ?? ""))
    .map((dt) => amt(dt.nextElementSibling?.textContent ?? ""));

describe("K-1 새 echo — 분모·기본 몫·할증 몫 행, 화면 산식 자기일관", () => {
  // S3d: 문화유산 10억을 자녀·손자 5억씩 — 기본 몫 322,277,847 + 손자 할증 몫 48,341,677 = 370,619,524
  const r = calc([CHILD, GRANDSON], [
    item("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
    item("e2", 1_000_000_000, [["c1", 500_000_000], ["g1", 500_000_000]], "designated"),
  ]);

  it("상속세 과세가액 3,995,000,000 · 기본 몫 + 할증 몫 = 징수유예세액(별지9호 ㉗)", () => {
    const { container } = render(<CulturalHeritageDeferralCard result={wire(r)} />);
    expect(rowValue(container, (l) => l === "상속세 과세가액")).toEqual([3_995_000_000]);
    const base = rowValue(container, (l) => l.startsWith("기본 몫"));
    const shares = rowValue(container, (l) => l.includes("세대생략 할증 중 문화유산 몫"));
    const total = rowValue(container, (l) => l.includes("징수유예세액 (별지9호 ㉗)"));
    expect(base).toEqual([322_277_847]);
    expect(shares).toEqual([48_341_677]);
    expect(total).toEqual([370_619_524]);
    expect(base[0] + shares.reduce((s, x) => s + x, 0)).toBe(total[0]);
    expect(container.textContent).toContain("손자 세대생략 할증 중 문화유산 몫 (상증법 §27)");
    expect(container.textContent).not.toContain("상속재산가액 (§13 가산증여 포함)");
    expect(container.textContent).not.toContain("÷");
  });

  it("할증 몫이 없으면 기본 몫 = 징수유예세액", () => {
    const r1 = calc([CHILD], [
      item("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      item("e2", 1_000_000_000, [["c1", 1_000_000_000]], "designated"),
    ]);
    const { container } = render(<CulturalHeritageDeferralCard result={wire(r1)} />);
    expect(rowValue(container, (l) => l.includes("세대생략 할증 중 문화유산 몫"))).toEqual([]);
    expect(rowValue(container, (l) => l.startsWith("기본 몫"))).toEqual(
      rowValue(container, (l) => l.includes("징수유예세액 (별지9호 ㉗)")),
    );
    expect(screen.queryByTestId("cultural-deferral-notices")).toBeNull();
  });
});

describe("K-2 옛 이력 — 종전 라벨", () => {
  it("denominatorTaxableValue·baseDeferredTax 없음 + totalEstateWithPriorGifts 4,000,000,000 → 종전 행, undefined 없음", () => {
    const r = calc([CHILD], [
      item("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      item("e2", 1_000_000_000, [["c1", 1_000_000_000]], "designated"),
    ]);
    const d = r.culturalHeritageDeferralDetail!;
    const old = {
      ...r,
      culturalHeritageDeferredTax: 321_875_000,
      culturalHeritageDeferralDetail: {
        qualifyingAssetValue: d.qualifyingAssetValue, totalEstateWithPriorGifts: 4_000_000_000,
        deferralRatio: 0.25, computedTaxBase: d.computedTaxBase, items: d.items,
        hasCollateralExemption: d.hasCollateralExemption, warnings: d.warnings,
      },
    };
    const { container } = render(<CulturalHeritageDeferralCard result={wire(old)} />);
    expect(rowValue(container, (l) => l === "÷ 상속재산가액 (§13 가산증여 포함)")).toEqual([4_000_000_000]);
    expect(rowValue(container, (l) => l.startsWith("기본 몫"))).toEqual([]);
    expect(container.textContent).not.toContain("undefined");
    expect(container.textContent).not.toContain("NaN");
  });
});

describe("K-3 확인 필요 고지", () => {
  it("채무 60억(분자 50억 > 과세가액 19.95억) → 상한 고지 표시", () => {
    const r = calc([CHILD], [
      item("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      item("e2", 5_000_000_000, [["c1", 5_000_000_000]], "designated"),
    ], { debts: 6_000_000_000 });
    render(<CulturalHeritageDeferralCard result={wire(r)} />);
    expect(screen.getByTestId("cultural-deferral-notices").textContent).toContain(
      "분자(문화유산 가액)에서 관련 채무를 빼는지 해석례 없음 — 확인 필요",
    );
  });
});

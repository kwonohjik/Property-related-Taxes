/**
 * PDF에 실리는 산식·라벨에 글꼴 스택에 없는 기호(Σ·₌)와 영어 변수명이 없다 (RO2612 r2-pdf-robust-02·pdf-besshi-gift-stock-09).
 *
 * 결함: 「계산 단계」·별지 산식이 Σ(U+03A3)·₌(U+208C)를 써서, 등록 글꼴(NanumGothic·IBM Plex Sans KR)에
 * 글리프가 없어 「£」로 겹쳐 찍히거나 빈 상자로 나왔다. 상속 배부 라벨은 taxBase·grossEstateWithGifts를 그대로 노출했다.
 * 결정 D3 — Σ는 한국어(「합계」)로 바꾼다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { BESSHI_P5_SECTION6 as P5_LABELS } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const NO_GLYPH = /[Σ₌⚠]/;
const ENGLISH_VAR = /\b(taxBase|grossEstateWithGifts|prior)\b/;

describe("증여 세대생략 할증 — ⑨ 누적 기할증과세액", () => {
  const input: GiftTaxInput = {
    giftDate: "2018-05-02",
    donorRelation: "lineal_descendant",
    donor: "grandparent",
    giftItems: [{ id: "c1", category: "cash", name: "현금", marketValue: 300_000_000 }],
    priorGiftsWithin10Years: [],
    isGenerationSkip: true,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: { isFiledOnTime: true },
  };
  const result = calcGiftTax(input);

  it("계산 단계(breakdown) 라벨", () => {
    const step9 = result.breakdown.find((b) => b.label.startsWith("⑨"));
    expect(step9?.label).toBe("⑨ 누적 기할증과세액 (직전 증여 ⑫의 합계)");
    for (const b of result.breakdown) expect(b.label).not.toMatch(NO_GLYPH);
  });

  it("신고서 행(filingFormRows) 산식", () => {
    const row9 = result.filingFormRows?.find((r) => r.number === "⑨");
    expect(row9?.formula).toBe("직전 ⑫의 합계");
    for (const r of result.filingFormRows ?? []) expect(r.formula ?? "").not.toMatch(NO_GLYPH);
  });
});

it("상속 배부 계산 단계 라벨 — Σ·영어 변수명 없음", () => {
  const heirs = [
    { id: "h1", relation: "spouse", name: "배우자", birthDate: "1960-01-01", isHeir: true, isGenerationSkipBeneficiary: false },
    { id: "h2", relation: "child", name: "자녀", birthDate: "1990-01-01", isHeir: true, isGenerationSkipBeneficiary: false },
  ];
  const r = calcInheritanceTax({
    decedentType: "resident",
    deathDate: "2024-03-05",
    estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 2_000_000_000 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    exemptions: [],
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as never);
  const labels = r.breakdown.map((b) => b.label);
  expect(labels).toContain("간접배부 분자 (과세표준 − 상속인 직접배부 과세표준 합계 − 수유자가 아닌 영리법인 사전증여 과세표준)");
  expect(labels).toContain("간접배부 분모 (상속세 과세가액 − 사전증여재산가액 합계)");
  expect(labels).toContain("산출세액상당액 분모 (과세표준 − 수유자가 아닌 영리법인 등 사전증여 과세표준)");
  for (const l of labels) {
    expect(l).not.toMatch(NO_GLYPH);
    expect(l).not.toMatch(ENGLISH_VAR);
  }
});

it("비상장 별지 제5쪽 「사. 영업권 계산액」 산식 — Σ·₌ 없음", () => {
  expect(P5_LABELS.goodwillCalcFormula).not.toMatch(NO_GLYPH);
  expect(P5_LABELS.goodwillCalcFormula).toBe("(나 − 마) / (1 + 0.1)ⁿ 을 n = 1부터 바(지속연수)까지 합한 금액");
});

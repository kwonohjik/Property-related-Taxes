/**
 * anchor: RO2612 서식 대조 — 종합부동산세 신고서 화면을 현행 서식으로 전환
 *
 * 현행 서식(KoreanLaw get_annexes 종합부동산세법 시행규칙 bylSeq 003100·003500, 모두 <개정 2025. 3. 21.>, 시행 2025. 6. 4.):
 *   - 별지 제31호서식 종합부동산세 신고서 ①~⑰ + 농어촌특별세 ⑱~㉕
 *   - 별지 제31호서식 부표 과세표준 계산명세서 ①~⑨
 *   - 별지 제35호서식 세부담 상한 초과세액 계산명세서 ①~⑳ (⑯ 상한비율 150% 한 칸)
 *   - 별지 제35호서식 부표 직전연도 종합부동산세상당액 계산서 ①~⑫ (번호 불변)
 * 종전 화면은 2022.9.23. 시행 시행규칙의 별지 제3호서식 <개정 2021. 3. 16.>·별지 제5호서식 <개정 2019. 3. 20.>을 그렸다
 * (법에 없는 「1세대1주택자 추가공제」 칸, 고령자·장기보유 2칸, 물납 칸, 상한비율 3행).
 *
 * 칸 라벨은 공백을 지운 원문과 비교한다(서식의 글자 사이 띄움 「산 출 세 액」은 표기상 공백).
 * 부표 ⑨ 괄호 산식은 원문 인쇄가 「(⑤ × ⑥ / ⑦)」이지만 칸 번호상 오기로 보아 「(⑥ × ⑦ / ⑧)」로 적는다(사용자 결정).
 * 세액은 바뀌지 않는다 — 모든 값은 엔진 결과에서 읽는다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { ComprehensiveFilingFormSection } from "@/components/calc/results/comprehensive-filing/ComprehensiveFilingFormSection";
import { REQUIRED_DOCS } from "@/components/calc/results/comprehensive-filing/comprehensive-filing-constants";
import { PAPER_SPEC } from "@/components/calc/results/comprehensive-filing/comprehensive-filing-constants";
import { COMPREHENSIVE_PRINT_SECTIONS } from "@/lib/print/comprehensive-print-sections";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput } from "@/lib/tax-engine/types/comprehensive.types";
import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";

afterEach(cleanup);

const n = (v: number) => v.toLocaleString("ko-KR");
const strip = (s: string) => s.replace(/\s+/g, "");
const CIRCLED = /^[①-⑳㉑-㉕]$/;

function renderForms(result: ComprehensiveTaxResult) {
  const { container } = render(
    <ComprehensiveFilingFormSection result={result} selectedPrintIds={new Set()} />,
  );
  const scope = (id: string) => container.querySelector(`[data-print-id="${id}"]`) as HTMLElement;
  const cell = (id: string) => container.querySelector(`[data-besshi-cell="${id}"]`)?.textContent ?? null;
  return { container, scope, cell };
}

/** 서식 안 칸 번호 셀 목록 (표 안 단독 동그라미 숫자 셀) */
function numberCells(scope: HTMLElement): HTMLTableCellElement[] {
  return [...scope.querySelectorAll("td")].filter((td) => CIRCLED.test(td.textContent ?? ""));
}

/** 칸 번호 → 그 행의 라벨 셀 글자 (공백 제거) */
function labelOf(scope: HTMLElement, no: string): string {
  const td = numberCells(scope).find((c) => c.textContent === no);
  expect(td, `칸 ${no} 없음`).toBeDefined();
  return strip(td!.nextElementSibling?.textContent ?? "");
}

// 2026 귀속 1세대 1주택 — 공시 20억(직전 19억 자동계산), 1955.3.1. 생(71세 40%), 2012.1.1. 취득(14년 40%)
const oneHouse2026 = () =>
  calculateComprehensiveTax({
    assessmentYear: 2026,
    isOneHouseOwner: true,
    birthDate: new Date("1955-03-01"),
    acquisitionDate: new Date("2012-01-01"),
    properties: [{ propertyId: "p1", assessedValue: 2_000_000_000, exclusionType: "none" }],
    previousYearAuto: {
      assessedValue: 1_900_000_000,
      isOneHouseOwner: true,
      birthDate: new Date("1955-03-01"),
      acquisitionDate: new Date("2012-01-01"),
    },
  } as ComprehensiveTaxInput);

// 2022 귀속 3주택 — 당시 §10 다주택 상한 300%
const threeHouse2022 = () =>
  calculateComprehensiveTax({
    assessmentYear: 2022,
    isOneHouseOwner: false,
    properties: [
      { propertyId: "p1", assessedValue: 1_000_000_000, exclusionType: "none" },
      { propertyId: "p2", assessedValue: 1_000_000_000, exclusionType: "none" },
      { propertyId: "p3", assessedValue: 1_000_000_000, exclusionType: "none" },
    ],
    previousYearTotalTax: 1_000_000,
  } as ComprehensiveTaxInput);

// 국세청 2022 사례12 — 직전연도 자동계산(별지 제35호서식 부표)
const case12Auto = () =>
  calculateComprehensiveTax({
    assessmentYear: 2022,
    isOneHouseOwner: true,
    birthDate: new Date("1955-03-01"),
    acquisitionDate: new Date("2012-01-01"),
    properties: [{ propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none" }],
    previousYearAuto: {
      assessedValue: 1_400_000_000,
      isOneHouseOwner: true,
      birthDate: new Date("1955-03-01"),
      acquisitionDate: new Date("2012-01-01"),
    },
  } as ComprehensiveTaxInput);

describe("별지 제31호서식 신고서 — 칸 번호·라벨 원문", () => {
  const MAIN_LABELS: [string, string][] = [
    ["①", "과세물건수"],
    ["②", "감면 후 공시가격"],
    ["③", "과세표준"],
    ["④", "세 율"],
    ["⑤", "종합부동산세액"],
    ["⑥", "공제할재산세액"],
    ["⑦", "산 출 세 액(⑤-⑥)"],
    ["⑧", "1세대 1주택자 세액공제액"],
    ["⑨", "세부담상한초과세액"],
    ["⑩", "결정세액(⑤-⑥-⑧-⑨)"],
    ["⑪", "이자상당가산액"],
    ["⑫", "과소신고가산세"],
    ["⑬", "납부지연가산세"],
    ["⑭", "납부할총세액(⑩+⑪+⑫+⑬)"],
    ["⑮", "납부유예세액"],
    ["⑯", "분납할세액"],
    ["⑰", "신고기한 이내 납부할 세액(⑭-⑮-⑯)"],
    ["⑱", "과세표준(⑩+⑪)"],
    ["⑲", "세율"],
    ["⑳", "산 출 세 액 (⑱×⑲)"],
    ["㉑", "납부지연가산세"],
    ["㉒", "납부할총세액(⑳ +㉑ )"],
    ["㉓", "납부유예세액"],
    ["㉔", "분납할세액"],
    ["㉕", "신고기한 이내 납부할 세액(㉒-㉓-㉔)"],
  ];

  it("칸은 ①~㉕ 25개이고 라벨이 원문과 같다", () => {
    const { scope } = renderForms(oneHouse2026());
    const main = scope("filing-form-main");
    expect(numberCells(main).map((c) => c.textContent)).toEqual(MAIN_LABELS.map(([no]) => no));
    for (const [no, label] of MAIN_LABELS) expect(labelOf(main, no), `칸 ${no}`).toBe(strip(label));
  });

  it("머리·신고 구분·제출 서류·용지 규격이 현행 원문이다", () => {
    const { scope } = renderForms(oneHouse2026());
    const text = scope("filing-form-main").textContent ?? "";
    expect(text).toContain("별지 제31호서식");
    expect(text).toContain("<개정 2025. 3. 21.>");
    expect(strip(text)).toContain(strip("[ ]수정신고, [ ]경정청구"));
    expect(text).toContain("제출 서류");
    expect(REQUIRED_DOCS).toEqual([
      "종합부동산세 과세표준 계산명세서 1부",
      "과세대상 물건명세서 1부",
      "세부담 상한 초과세액 계산명세서(세부담 상한을 신청하는 경우로 한정합니다) 1부",
      "합산배제 (변동)신고서, 1세대 1주택자 판단 시 주택 수 산정 제외 (변경)신청서, 세율 적용 시 주택 수 산정 제외 (변경)신청서, 법인 주택분 종합부동산세 일반 누진세율 적용 신고서, 1세대 1주택자 보유기간 계산 특례 (변경)신청서, 종합부동산세 공동명의 1주택자 특례 (변경)신청서, 주택분 종합부동산세액 납부유예 신청서(각각 해당하는 경우에만 제출합니다) 각 1부",
    ]);
    for (const doc of REQUIRED_DOCS) expect(text).toContain(doc);
    expect(PAPER_SPEC).toBe("210mm×297mm(백상지 80g/㎡ 또는 중질지 80g/㎡)");
    expect(text).toContain(PAPER_SPEC);
    expect(text).toContain(
      "「종합부동산세법」 제16조(정기신고), 「국세기본법」 제45조(수정신고), 같은 법 제45조의3(기한 후 신고) 및 「농어촌특별세법」 제7조제1항(신고ㆍ납부 등)에 따라 신고하며, 위 내용을 충분히 검토하였고 신고인이 알고 있는 사실 그대로 정확하게 적었음을 확인합니다.",
    );
    expect(text).toContain("세무대리인은 조세전문자격자로서 위 신고서를 성실하고 공정하게 작성하였음을 확인합니다.");
  });

  it("세무대리인 칸 — 관리번호·생년월일이 있다", () => {
    const { scope } = renderForms(oneHouse2026());
    const text = scope("filing-form-main").textContent ?? "";
    for (const lbl of ["성명(상호)", "사업자등록번호", "관리번호", "생년월일", "전화번호"]) expect(text).toContain(lbl);
  });

  it("2026 귀속 1주택 — ② 감면 후 공시가격 · ⑧ 세액공제 1칸 = deductionAmount · ⑰ = ⑭ · 농특세 ⑳ ㉒ ㉕", () => {
    const r = oneHouse2026();
    expect(r.oneHouseDeduction?.deductionAmount).toBeGreaterThan(0);
    const { cell } = renderForms(r);
    expect(cell("comp-main-②-housing")).toBe(n(r.effectiveIncludedAssessedValue));
    expect(cell("comp-main-③-housing")).toBe(n(r.taxBase));
    expect(cell("comp-main-⑤-housing")).toBe(n(r.calculatedTax));
    expect(cell("comp-main-⑥-housing")).toBe(n(r.propertyTaxCredit.creditAmount));
    expect(cell("comp-main-⑦-housing")).toBe(n(r.taxAfterPropertyCredit));
    expect(cell("comp-main-⑧-housing")).toBe(n(r.oneHouseDeduction!.deductionAmount));
    expect(cell("comp-main-⑩-housing")).toBe(n(r.determinedHousingTax));
    expect(cell("comp-main-⑭-housing")).toBe(n(r.determinedHousingTax));
    expect(cell("comp-main-⑮-housing")).toBe("");
    expect(cell("comp-main-⑯-housing")).toBe("");
    expect(cell("comp-main-⑰-housing")).toBe(n(r.determinedHousingTax));
    expect(cell("comp-main-⑱-housing")).toBe(n(r.determinedHousingTax));
    expect(cell("comp-main-⑳-housing")).toBe(n(r.housingRuralSpecialTax));
    expect(cell("comp-main-㉒-housing")).toBe(n(r.housingRuralSpecialTax));
    expect(cell("comp-main-㉕-housing")).toBe(n(r.housingRuralSpecialTax));
  });

  it("종부세 비대상 토지 — 본표 ② 토지 열 = 부표 ② 토지 열 (작성방법 4: 부표 ② 금액을 적는다)", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2026,
      isOneHouseOwner: false,
      properties: [
        { propertyId: "p1", assessedValue: 1_000_000_000, exclusionType: "none" },
        { propertyId: "p2", assessedValue: 1_000_000_000, exclusionType: "none" },
      ],
      landAggregate: { totalOfficialValue: 300_000_000, propertyTaxBase: 210_000_000, propertyTaxAmount: 500_000 },
    } as ComprehensiveTaxInput);
    expect(r.aggregateLandTax!.isSubjectToTax, "전제: 비대상").toBe(false);
    const { cell } = renderForms(r);
    expect(cell("comp-b3-②-agg-land")).toBe("300,000,000");
    expect(cell("comp-main-②-agg-land")).toBe(cell("comp-b3-②-agg-land"));
  });

  it("2022 귀속 3주택 — 본표 ⑨ 세부담상한초과세액 = 별지 제35호서식 ⑳ (작성방법 10)", () => {
    const r = threeHouse2022();
    expect(r.taxCap?.isApplied, "전제: 상한 적용").toBe(true);
    const { cell } = renderForms(r);
    const v = cell("comp-main-⑨-housing");
    expect(v).toBe(cell("comp-b5-⑳-housing"));
    expect(v).toBe(n(r.taxBeforeCap - r.taxCap!.cappedTax));
    expect(r.taxBeforeCap - r.taxCap!.cappedTax).toBeGreaterThan(0);
  });

  it("옛 구성(고령자·장기보유 2칸, 물납, 분납 현금, 구비서류, ㉖~㉘)이 남아 있지 않다", () => {
    const { container, scope } = renderForms(oneHouse2026());
    const text = scope("filing-form-main").textContent ?? "";
    for (const old of ["고령자", "장기보유", "물납", "현금", "차감납부", "자진납부", "구비서류", "일반용지 70g", "2022년판"]) {
      expect(text, old).not.toContain(old);
    }
    for (const no of ["㉖", "㉗", "㉘"]) {
      expect(container.querySelector(`[data-besshi-cell^="comp-main-${no}"]`), no).toBeNull();
    }
  });
});

describe("별지 제31호서식 부표 과세표준 계산명세서", () => {
  const B3_LABELS: [string, string][] = [
    ["①", "과세물건수"],
    ["②", "감면후 공시가격"],
    ["③", "공제금액"],
    ["④", "공정시장가액비율"],
    ["⑤", "종 합 부 동 산 세 과 세 표 준 (②-③) × ④"],
    ["⑥", "해당연도재산세액"],
    ["⑦", "과세표준 표준세율 재 산 세 액"],
    ["⑧", "총표준세율재산세액"],
    // 원문 인쇄 「(⑤ × ⑥ / ⑦)」 — 칸 번호상 오기로 보아 의미대로 적는다(사용자 결정)
    ["⑨", "공 제 할 재 산 세 액 (⑥ × ⑦ / ⑧)"],
  ];

  it("칸은 ①~⑨이고 라벨이 원문과 같다 · 원문 인쇄 표기는 각주로 남긴다", () => {
    const { scope } = renderForms(oneHouse2026());
    const b3 = scope("filing-form-buppyo3");
    expect(numberCells(b3).map((c) => c.textContent)).toEqual(B3_LABELS.map(([no]) => no));
    for (const [no, label] of B3_LABELS) expect(labelOf(b3, no), `칸 ${no}`).toBe(strip(label));
    const text = b3.textContent ?? "";
    expect(text).toContain("별지 제31호서식 부표");
    expect(text).toContain("<개정 2025. 3. 21.>");
    expect(text).toContain("(⑤ × ⑥ / ⑦)");
  });

  it("2026 귀속 1주택 — ③ 공제금액 1,200,000,000 한 칸 · 과세면적·추가공제 행 없음", () => {
    const r = oneHouse2026();
    const { container, scope, cell } = renderForms(r);
    expect(cell("comp-b3-②-housing")).toBe(n(r.effectiveIncludedAssessedValue));
    expect(cell("comp-b3-③-housing")).toBe("1,200,000,000");
    expect(cell("comp-b3-④-housing")).toBe("60%");
    expect(cell("comp-b3-⑤-housing")).toBe(n(r.taxBase));
    expect(cell("comp-b3-⑥-housing")).toBe(n(r.propertyTaxCredit.totalPropertyTax));
    expect(cell("comp-b3-⑦-housing")).toBe(n(r.propertyTaxCredit.comprehensiveTaxBase));
    expect(cell("comp-b3-⑧-housing")).toBe(n(r.propertyTaxCredit.propertyTaxBase));
    expect(cell("comp-b3-⑨-housing")).toBe(n(r.propertyTaxCredit.creditAmount));
    const text = scope("filing-form-buppyo3").textContent ?? "";
    expect(text).not.toContain("추가공제");
    expect(text).not.toContain("과세면적");
    for (const id of ["comp-b3-②-land-housing", "comp-b3-②-building-housing", "comp-b3-⑩-housing", "comp-b3-⑪-housing"]) {
      expect(container.querySelector(`[data-besshi-cell="${id}"]`), id).toBeNull();
    }
  });
});

describe("별지 제35호서식 세부담 상한 초과세액 계산명세서", () => {
  const B5_LABELS: [string, string][] = [
    ["①", "감면 후 공시가격"],
    ["②", "공제금액"],
    ["③", "공정시장 가액비율"],
    ["④", "종합부동산세 과세표준 (①-②)×③"],
    ["⑤", "세율"],
    ["⑥", "재산세 공제 전 종합부동산세액"],
    ["⑦", "해당연도 재산세액"],
    ["⑧", "과세표준 표준세율 재산세액"],
    ["⑨", "총표준세율 재산세액"],
    ["⑩", "공제할 재산세액 (⑦×⑧/⑨)"],
    ["⑪", "1세대 1주택자 세액공제액"],
    ["⑫", "세부담상한 전 종합부동산세액 (⑥-⑩-⑪)"],
    ["⑬", "재산세"],
    ["⑭", "종합부동산세"],
    ["⑮", "합계(⑬+⑭)"],
    ["⑯", "상한비율"],
    ["⑰", "세부담상한액 (⑮×⑯)"],
    ["⑱", "해당연도 총세액상당액 (⑦+⑫)"],
    ["⑲", "세부담상한액(⑰)"],
    ["⑳", "세부담상한초과세액 (⑱-⑲>0)"],
  ];

  it("칸은 ①~⑳이고 라벨이 원문으로 끝난다 · 머리 원문", () => {
    const { scope } = renderForms(oneHouse2026());
    const b5 = scope("filing-form-buppyo5");
    expect(numberCells(b5).map((c) => c.textContent)).toEqual(B5_LABELS.map(([no]) => no));
    for (const [no, label] of B5_LABELS) expect(labelOf(b5, no).endsWith(strip(label)), `칸 ${no}: ${labelOf(b5, no)}`).toBe(true);
    const text = b5.textContent ?? "";
    expect(text).toContain("별지 제35호서식");
    expect(text).toContain("<개정 2025. 3. 21.>");
    expect(text).toContain("세부담 상한 초과세액 계산명세서");
  });

  it("2026 귀속 1주택 — ② 공제금액 12억 한 칸 · ⑪ 세액공제 · ⑯ 150% · 추가공제·3행 상한비율 없음", () => {
    const r = oneHouse2026();
    expect(r.taxCap?.capRate).toBe(1.5);
    const { container, scope, cell } = renderForms(r);
    expect(cell("comp-b5-①-housing")).toBe(n(r.effectiveIncludedAssessedValue));
    expect(cell("comp-b5-②-housing")).toBe("1,200,000,000");
    expect(cell("comp-b5-④-housing")).toBe(n(r.taxBase));
    expect(cell("comp-b5-⑥-housing")).toBe(n(r.calculatedTax));
    expect(cell("comp-b5-⑦-housing")).toBe(n(r.propertyTaxCredit.totalPropertyTax));
    expect(cell("comp-b5-⑩-housing")).toBe(n(r.propertyTaxCredit.creditAmount));
    expect(cell("comp-b5-⑪-housing")).toBe(n(r.oneHouseDeduction!.deductionAmount));
    expect(cell("comp-b5-⑫-housing")).toBe(n(r.taxBeforeCap));
    expect(cell("comp-b5-⑬-housing")).toBe(n(r.previousYearEquivalent!.propertyTaxEquiv));
    expect(cell("comp-b5-⑭-housing")).toBe(n(r.previousYearEquivalent!.comprehensiveTaxEquiv));
    expect(cell("comp-b5-⑮-housing")).toBe(n(r.previousYearEquivalent!.total));
    expect(cell("comp-b5-⑯-housing")).toBe("150%");
    expect(cell("comp-b5-⑰-housing")).toBe(n(r.taxCap!.capAmount));
    expect(cell("comp-b5-⑱-housing")).toBe(n(r.currentYearTotalEquivalent!));
    expect(cell("comp-b5-⑲-housing")).toBe(n(r.taxCap!.capAmount));
    expect(cell("comp-b5-⑳-housing")).toBe(n(Math.max(0, r.taxBeforeCap - r.taxCap!.cappedTax)));
    const text = scope("filing-form-buppyo5").textContent ?? "";
    expect(text).not.toContain("추가공제");
    expect(text).not.toContain("현행 서식 원문은 150%");
    for (const id of ["comp-b5-㉑-housing", "comp-b5-⑰-150-housing", "comp-b5-⑰-200-housing", "comp-b5-⑰-300-housing"]) {
      expect(container.querySelector(`[data-besshi-cell="${id}"]`), id).toBeNull();
    }
  });

  it("2022 귀속 3주택 — ⑯에 실제 적용 300% · 「현행 서식 원문은 150%」 주석", () => {
    const r = threeHouse2022();
    expect(r.taxCap?.capRate).toBe(3);
    const { scope, cell } = renderForms(r);
    expect(cell("comp-b5-⑯-housing")).toBe("300%");
    expect(scope("filing-form-buppyo5").textContent).toContain("현행 서식 원문은 150%");
  });

  it("주택 직전 총세액 직접입력(previousYearEquivalent 없음) — ⑮ = 입력 직전 총세액 · ⑬⑭ 빈칸 · ⑰ = ⑮ × ⑯", () => {
    const r = threeHouse2022();
    expect(r.previousYearEquivalent, "전제: 직접입력 경로").toBeUndefined();
    const { cell } = renderForms(r);
    expect(cell("comp-b5-⑬-housing")).toBe("");
    expect(cell("comp-b5-⑭-housing")).toBe("");
    expect(cell("comp-b5-⑮-housing")).toBe("1,000,000");
    expect(cell("comp-b5-⑰-housing")).toBe(n(r.taxCap!.capAmount));
    expect(r.taxCap!.capAmount).toBe(3_000_000);
  });
});

describe("별지 제35호서식 부표 직전연도 종합부동산세상당액 계산서", () => {
  it("번호 ①~⑫ 유지 · 별지 번호 현행 · ② 공제금액은 실제 적용 공제액 한 칸", () => {
    const r = case12Auto();
    const { scope, cell } = renderForms(r);
    const sub = scope("filing-form-buppyo5sub");
    expect(numberCells(sub).map((c) => c.textContent)).toEqual(["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩", "⑪", "⑫"]);
    expect(sub.textContent).toContain("별지 제35호서식 부표");
    expect(cell("comp-b5sub-②-housing")).toBe("1,100,000,000");
    expect(sub.textContent).not.toContain("1세대1주택:");
  });
});

describe("섹션 제목·인쇄 항목 라벨 — 현행판 표기 (E2E 셀렉터 /신고서 서식/ 유지)", () => {
  it("섹션 제목에 「신고서 서식」이 남고 「2022년판」은 없다", () => {
    const { container } = renderForms(oneHouse2026());
    const btn = container.querySelector("button")!;
    expect(btn.textContent).toMatch(/신고서 서식/);
    expect(container.textContent).not.toContain("2022년판");
  });

  it("인쇄 선택 그룹·하위 라벨이 현행 별지 번호다 (id 불변)", () => {
    const group = COMPREHENSIVE_PRINT_SECTIONS.find((g) => g.id === "group:filing-forms")!;
    expect(group.label).toMatch(/신고서 서식/);
    expect(group.label).not.toContain("2022년판");
    const labels = Object.fromEntries(group.children.map((c) => [c.id, c.label]));
    expect(labels["filing-form-buppyo3"]).toContain("별지 제31호서식 부표");
    expect(labels["filing-form-buppyo5"]).toContain("별지 제35호서식");
    expect(labels["filing-form-buppyo5sub"]).toContain("별지 제35호서식 부표");
  });
});

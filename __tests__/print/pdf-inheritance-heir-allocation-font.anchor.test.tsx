/**
 * 상속세 PDF — 「상속인별 상속세부담액 집계」 섹션이 등록된 글꼴로 렌더되는지 (RO2612 pdf-core-01).
 *
 * 결함: 섹션 스타일이 등록되지 않은 family "Korean"을 써서 react-pdf가
 * 「Font family not registered: Korean」을 던졌다 → 집계 섹션이 들어간 선택(전체 선택 포함)은 PDF 생성 자체가 실패.
 */
import { it, expect } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { registerFonts } from "@/lib/pdf/fonts";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildInheritancePdfInputData } from "@/lib/pdf/inheritance-gift-pdf-input";

it("상속인별 집계 섹션 포함 선택·전체 선택 모두 PDF 렌더 성공", async () => {
  registerFonts();
  const heirs = [
    { id: "h1", relation: "spouse", name: "배우자", birthDate: "1960-01-01", isHeir: true, isGenerationSkipBeneficiary: false },
    { id: "h2", relation: "child", name: "자녀", birthDate: "1990-01-01", isHeir: true, isGenerationSkipBeneficiary: false },
  ];
  const estateItems = [{ id: "e1", category: "cash", name: "예금", marketValue: 2_000_000_000 }];
  const raw = calcInheritanceTax({
    decedentType: "resident",
    deathDate: "2024-03-05",
    estateItems,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    exemptions: [],
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as never);
  // 화면은 API JSON을 받는다 — 직렬화 경유
  const result = JSON.parse(JSON.stringify(raw));
  expect(result.heirAllocationResult).toBeDefined();
  const inputData = buildInheritancePdfInputData({
    heirs: heirs as never,
    estateItems: estateItems as never,
    debtItems: [],
    priorGifts: [],
    exemptions: [],
    deathDate: "2024-03-05",
  } as never);

  for (const ids of [["heir-allocation-summary"], ["tax-summary", "heir-allocation-summary"], undefined]) {
    const buf = await renderToBuffer(
      <ResultPdfDocument
        taxType="inheritance"
        taxTypeLabel="상속세"
        createdAt="2026-12-07"
        resultData={result}
        inputData={inputData as never}
        selectedSectionIds={ids}
      />
    );
    expect(buf.length).toBeGreaterThan(1000);
  }
});

/**
 * V-3 (계획: docs/00-pm/acquisition-residual-values.plan.md PR-3) — 부담부증여 PDF 계산 내역이
 * 부분별 세율 행으로 렌더된다(react-pdf 렌더가 던지지 않는다 · 비부담부증여 경로도 그대로).
 */
import { it, expect } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";

it("부담부증여(유상 8% · 무상 12%) · 매매 — tax-detail 포함 PDF 렌더 성공", async () => {
  const bg = calcAcquisitionTax({
    propertyType: "housing", acquisitionCause: "burdened_gift", acquiredBy: "individual", reportedPrice: 0,
    marketValue: 500_000_000, standardValue: 400_000_000, wholeHouseStandardValue: 400_000_000,
    encumbrance: 200_000_000, houseCountAfter: 2, isRegulatedArea: true, isMetropolitanRegion: true,
    areaSqm: 84, contractDate: "2026-11-01",
  } as never);
  expect(bg.burdenedGiftBreakdown?.onerousRate).toBe(0.08);
  const purchase = calcAcquisitionTax({
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 500_000_000, houseCountAfter: 1, balancePaymentDate: "2026-11-01",
  } as never);
  for (const r of [bg, purchase]) {
    for (const ids of [undefined, ["tax-detail"]]) {
      const buf = await renderToBuffer(
        <ResultPdfDocument taxType="acquisition" taxTypeLabel="취득세" createdAt="2026-11-29" resultData={r as never} selectedSectionIds={ids} />,
      );
      expect(buf.length).toBeGreaterThan(1000);
    }
  }
});

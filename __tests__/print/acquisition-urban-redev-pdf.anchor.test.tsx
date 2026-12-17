/**
 * 취득세 PDF — §74 감면 상세(적용 규정 경로·면제분/과세분·§177의2 85%·불성립 사유·확인 필요·근거 조문 중복 없음)
 * 화면 결과 카드(UrbanRedevReductionDetailCard)와 같은 정보가 PDF에 실린다. 구조 순회로 문구를 확인하고, 문서 전체 렌더가 던지지 않는지도 본다.
 */
import { describe, it, expect } from "vitest";
import type { ReactNode } from "react";
import { isValidElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { AcquisitionUrbanRedevPdf } from "@/lib/pdf/sections/acquisition-urban-redev-section";
import { urbanBuild } from "../tax-engine/_helpers/urban-redev";

function texts(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (isValidElement(node)) return texts((node.props as { children?: ReactNode }).children);
  return [];
}
const pdfText = (r: unknown) => texts(AcquisitionUrbanRedevPdf({ r: r as never })).join("\n");

const B_OWNER = {
  urbanRedevProject: "redevelopment", urbanRedevClause: "owner", urbanRedevOwnerStatus: "owner", urbanRedevHousehold: "one_house",
  urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: false, minTaxSameOwnerPriorTax: 0,
} as const;

describe("§74 감면 상세 PDF", () => {
  it("종전 ⓑ 청산금 1억 — 적용 규정·면제분·과세분·85%·감면액·근거 조문이 나온다", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevLiquidationAmount: 100_000_000 });
    const t = pdfText(r);
    expect(t).toContain("재개발사업(⑤)");
    expect(t).toContain("적용 규정: 종전 규정 — 재개발 소유자");
    expect(t).toContain("면제분 취득세");
    expect(t).toContain("4,000,000");
    expect(t).toContain("과세분 과세표준");
    expect(t).toContain("100,000,000");
    expect(t).toContain("과세분 취득세");
    expect(t).toContain("100분의 85 감면");
    expect(t).toContain("감면 취득세");
    expect(t).toContain(r.urbanRedevDetail!.amount.toLocaleString("ko-KR"));
    expect(t).toContain("(확인 필요)");
    const basis = t.split("\n").find((x) => x.startsWith("근거:"))!;
    const parts = basis.replace("근거: ", "").split(" · ");
    expect(parts).toEqual([...new Set(parts)]);
  });
  it("불성립 — 사유가 나온다", () => {
    const r = urbanBuild(500_000_000, 59, "2025-06-10", { urbanRedevProject: "housing_improvement", urbanRedevClause: "owner", urbanRedevOwnerStatus: "none", minTaxSameOwnerPriorTax: 0 });
    expect(r.urbanRedevDetail?.isEligible).toBe(false);
    const t = pdfText(r);
    expect(t).toContain("요건 미충족 — 감면 미적용");
    expect(t).toContain("• 정비구역지정 고시일 현재 부동산의 소유자");
  });
  it("§74 감면이 없으면 아무것도 싣지 않는다", () => {
    expect(pdfText(urbanBuild(500_000_000, 59, "2025-06-10", { isUrbanRedevReduction: false }))).toBe("");
  });
  it("문서 전체 렌더 성공(전체·tax-detail 선택)", async () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevLiquidationAmount: 100_000_000 });
    for (const ids of [undefined, ["tax-detail"]]) {
      const buf = await renderToBuffer(
        <ResultPdfDocument taxType="acquisition" taxTypeLabel="취득세" createdAt="2026-12-17" resultData={r as never} selectedSectionIds={ids} />,
      );
      expect(buf.length).toBeGreaterThan(1000);
    }
  });
});

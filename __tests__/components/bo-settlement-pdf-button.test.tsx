/**
 * @vitest-environment jsdom
 *
 * 사업기회 결과 화면(정산)의 「정산 신고서 PDF」 버튼 — 정산 서식 카드에만 있고, 링크는 정산 서식 Document와 정산사업연도 파일명을 받는다.
 * `PDFDownloadLink`는 브라우저 빌드 전용이라(노드 빌드는 던진다) 받은 props만 기록하는 대역으로 바꾼다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";

let linkState: { loading: boolean; error: unknown; url: string | null } = { loading: false, error: null, url: "blob:ready" };
const seen: { fileName: string; document: ReactElement<{ detail: unknown }> }[] = [];
vi.mock("@react-pdf/renderer", async (orig) => ({
  ...(await orig<typeof import("@react-pdf/renderer")>()),
  PDFDownloadLink: (p: { fileName: string; document: ReactElement<{ detail: unknown }>; children: (s: { loading: boolean; error: unknown; url: string | null }) => React.ReactNode; "data-testid": string }) => {
    seen.push({ fileName: p.fileName, document: p.document });
    return <a data-testid={p["data-testid"]}>{p.children(linkState)}</a>;
  },
}));

import { BoBesshiDeemedSection } from "@/components/calc/results/BusinessOpportunityBesshiSection";
import { BoBesshiSettlementPdfDocument } from "@/lib/pdf/GiftBusinessOpportunityBesshiPdf";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import type { BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

afterEach(() => { cleanup(); seen.length = 0; linkState = { loading: false, error: null, url: "blob:ready" }; });

const A: BusinessOpportunityInput = {
  fiscalYearEndDate: "2025-12-31", fiscalYearMonths: 12, corpTaxComputed: 350_000_000, corpTaxCredits: 10_000_000, corpIncome: 2_200_000_000,
  doneeRatio: { numer: 44, denom: 100 }, groupRatio: { numer: 78, denom: 100 }, providerRelated: true, providerIsSme: false, providerOwnedByBeneficiary50: false,
  provisionMethodMet: true, dividendIncome: 205_650_000, distributableProfit: 2_000_000_000, profitMode: "division", divisionProfit: 2_850_000_000,
};
const SET = calcBusinessOpportunityGift({
  ...A,
  settlement: {
    provisionDate: "2025-01-01",
    years: [
      { fiscalYearEndDate: "2026-12-31", months: 12, divisionProfit: 3_370_000_000, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000 },
      { fiscalYearEndDate: "2027-12-31", months: 12, divisionProfit: 2_600_000_000, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000 },
    ],
    dividendIncome: 205_650_000, initialDeemedValue: 2_536_350_000, initialTaxPaid: 828_903_800, filedOnTime: true,
  },
}).businessOpportunityDetail!;

describe("정산 신고서 PDF 버튼", () => {
  it("B-1 정산 서식 카드에 버튼이 있고 링크가 정산 Document · 정산사업연도 파일명을 받는다", async () => {
    const { container } = render(<BoBesshiDeemedSection detail={SET} />);
    await waitFor(() => expect(container.querySelector('[data-testid="bo104-pdf-button"]')).not.toBeNull());
    expect(container.querySelector('[data-testid="bo104-pdf-button"]')?.textContent).toBe("📄 정산 신고서 PDF");
    const last = seen[seen.length - 1];
    expect(last.fileName).toBe("별지제10호의4_정산신고_2027-12-31.pdf");
    expect(last.document.type).toBe(BoBesshiSettlementPdfDocument);
    expect(last.document.props.detail).toBe(SET);
  });
  it("B-2 당초 서식 카드에는 버튼이 없다(당초 서식은 증여세 결과 PDF가 맡는다)", async () => {
    const { container } = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift(A).businessOpportunityDetail!} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.querySelector('[data-testid="bo104-pdf-button"], [data-testid="bo104-pdf-loading"]')).toBeNull();
    expect(seen.length).toBe(0);
  });
  it("B-3 PDF 주소가 생기기 전(react-pdf 첫 렌더: loading=false·url=null)에는 「생성 중」 — 이때 누르면 아무 일도 없으니 준비된 것처럼 보이면 안 된다", async () => {
    linkState = { loading: false, error: null, url: null };
    const { container } = render(<BoBesshiDeemedSection detail={SET} />);
    await waitFor(() => expect(container.querySelector('[data-testid="bo104-pdf-button"]')).not.toBeNull());
    expect(container.querySelector('[data-testid="bo104-pdf-button"]')?.textContent).toBe("PDF 생성 중...");
    cleanup();
    linkState = { loading: true, error: null, url: "blob:old" };
    const r2 = render(<BoBesshiDeemedSection detail={SET} />);
    await waitFor(() => expect(r2.container.querySelector('[data-testid="bo104-pdf-button"]')).not.toBeNull());
    expect(r2.container.querySelector('[data-testid="bo104-pdf-button"]')?.textContent).toBe("PDF 생성 중...");
    cleanup();
    linkState = { loading: false, error: new Error("x"), url: null };
    const r3 = render(<BoBesshiDeemedSection detail={SET} />);
    await waitFor(() => expect(r3.container.querySelector('[data-testid="bo104-pdf-button"]')).not.toBeNull());
    expect(r3.container.querySelector('[data-testid="bo104-pdf-button"]')?.textContent).toBe("⚠ PDF 오류");
  });
});

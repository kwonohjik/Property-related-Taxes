/**
 * 문구 미확인 31건 중 입력 화면 — 영업권 표(4) · 연부취득(5) · 초과배당(6·7) · 공동주택가격 조회(25) · NBL 상세 판정(30) · 조문 팝업(31)
 */
import { describe, it, afterEach, expect } from "vitest";
import { useState } from "react";
import { render, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { Page5GoodwillTable } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page5GoodwillTable";
import { InstallmentPaymentsSection, type InstallmentRow } from "@/components/calc/acquisition/InstallmentPaymentsSection";
import { ExcessDividendFields } from "@/components/calc/deemed-gift/other-forms";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { CurrencyInputWithLookup } from "@/components/calc/shared/CurrencyInputWithLookup";
import { NblSectionContainer } from "@/components/calc/transfer/nbl/NblSectionContainer";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { FiscalYearBreakdown, UnlistedGoodwillResult } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { expectRendered, bodyText } from "./_helpers";

afterEach(cleanup);

describe("입력·표 화면 — 미확인 문구 렌더", () => {
  it("[4] 영업권 표 — 나−마 양수인데 자=0 이면 안내 문장", () => {
    const fy = {
      label: "2023", taxableIncome: 0, addTotal: 0, subTotal: 0, adjustedNetIncome: 0,
      capitalIncreaseAdjustment: 0, finalNetIncome: 0, convertedShares: 1, perShareNetIncome: 0,
    } as FiscalYearBreakdown;
    const goodwill = {
      weightedAvg3y: 100_000_000, weightedAvgHalf: 50_000_000, selfCapital: 400_000_000, rate: 0.1,
      selfCapitalRate: 40_000_000, annualExcessProfit: 10_000_000, durationYears: 5, goodwillCalc: 0,
      intangibleDeduction: 0, goodwillFinal: 0,
    } as UnlistedGoodwillResult;
    render(<Page5GoodwillTable goodwill={goodwill} fiscalYearBreakdowns={[fy, fy, fy]} />);
    expectRendered("양수이나 5년 PV 산식 적용 후 영업권 평가액이 0으로 산출되었습니다. 상세 근거는 계산 결과의 적용 규칙·경고를 참고하세요.");
  });

  it("[5] 연부취득 — 매매계약일(없으면 첫 회차)~마지막 회차 2년 미만 경고", () => {
    const rows: InstallmentRow[] = [
      { id: "a", paymentDate: "2025-01-10", amount: "10,000,000" },
      { id: "b", paymentDate: "2025-09-10", amount: "10,000,000" },
    ];
    render(<InstallmentPaymentsSection installments={rows} onChange={() => {}} />);
    expectRendered("매매계약일(없으면 첫 회차)부터 마지막 회차까지 2년 미만입니다. 연부취득 요건(지방세법 §6 제20호)을 확인하세요. 2년 미만이면 일반 매매로 계산합니다.");
  });

  it("[6][7] 초과배당 — 종합과세 확정 선택 시 ⓑ 힌트·산식 안내", () => {
    function H() {
      const [form, setForm] = useState<DeemedFormState>({
        ...INITIAL_DEEMED,
        giftDate: "2025-06-30",
        edIncomeTaxMode: "comprehensive",
      } as DeemedFormState);
      return <ExcessDividendFields form={form} set={(p) => setForm((f) => ({ ...f, ...p }))} />;
    }
    render(<H />);
    expectRendered("미입력 시 ⓐ − 초과배당금액으로 자동 추정합니다");
    expectRendered("(ⓐ과세표준 세율 적용액 − ⓑ차감액 세율 적용액)과 (초과배당금액 × 14%) 중 큰 금액 — 계산 후 결과에 표시됩니다.");
  });

  it("[25] 공동주택가격 조회 버튼 — 비활성 툴팁(title)", () => {
    const { container } = render(<CurrencyInputWithLookup label="공동주택가격" value="" onChange={() => {}} />);
    const btn = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "자동조회");
    expect(btn).toBeTruthy();
    expect(btn!.getAttribute("title")).toBe("국토부 공동주택가격 연동 예정");
    expect(btn!.hasAttribute("disabled")).toBe(true);
  });

  it("[30] NBL 상세 판정 시작 버튼 설명", () => {
    const asset: AssetForm = { ...makeDefaultAsset(), nblUseDetailedJudgment: false } as AssetForm;
    render(<NblSectionContainer asset={asset} onAssetChange={() => {}} transferDate="2025-06-30" />);
    expectRendered("지목·거주 이력·부득이한 사유 등을 입력하여 자동으로 사업용/비사업용을 판정합니다.");
  });

  it("[31] 조문 팝업 — 해석 못 하는 인용을 열면 안내 문장", async () => {
    render(<LawArticleModal legalBasis="알 수 없는 인용" />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    await waitFor(() => expect(bodyText()).toContain("조문 정보를 읽을 수 없습니다."));
  });
});

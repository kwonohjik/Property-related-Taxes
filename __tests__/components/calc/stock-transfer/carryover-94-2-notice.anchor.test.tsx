/**
 * @vitest-environment jsdom
 *
 * anchor ST-23 ⑤⑦ — §94② 제4호(기타자산) 주식은 증여자 칸 대신 안내, 결과에 미적용 사유
 *
 * 설계: docs/02-design/features/stock-review-high-B.ui.design.md §2.3 · §2.4
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { AcquisitionInfoBlock } from "@/components/calc/stock-transfer/AcquisitionInfoBlock";
import { AcquisitionLotCard } from "@/components/calc/stock-transfer/AcquisitionLotCard";
import { StockCarryoverComparisonCard } from "@/components/calc/results/StockCarryoverComparisonCard";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";

afterEach(cleanup);

const NOTICE = "carryover-94-2-excluded-notice";
const IGNORED = "carryover-94-2-ignored-note";

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "예제법인",
    marketType: "unlisted",
    isHeavyRealEstateForRate: true,
    acquisitionCause: "carryover_gift",
    acquisitionDate: "2025-06-01",
    transferDate: "2026-03-10",
    shareCount: "20000",
    donorAcquisitionDate: "2010-01-01",
    donorRelation: "spouse",
    donorAcquisitionPrice: "5000",
    ...o,
  };
}

const donorRelationRadios = () => document.querySelectorAll('input[name="donorRelation"]');

function InfoHarness({ initial }: { initial: StockTransferFormData }) {
  const [f, setF] = useState(initial);
  return (
    <>
      <button type="button" onClick={() => setF((p) => ({ ...p, isHeavyRealEstateForRate: !p.isHeavyRealEstateForRate }))}>
        라목 전환
      </button>
      <AcquisitionInfoBlock form={f} onChange={(p) => setF((prev) => ({ ...prev, ...p }))} />
    </>
  );
}

describe("ST-23 1단계 취득 카드", () => {
  it("제4호면 증여자 칸이 없고 안내가 뜬다 — 토글을 끄면 저장값이 그대로 나온다", () => {
    render(<InfoHarness initial={form()} />);
    expect(screen.getByTestId(NOTICE).textContent).toContain("§97의2① 이월과세 대상이 아닙니다");
    expect(donorRelationRadios()).toHaveLength(0);
    expect(document.body.textContent).not.toContain("§104②2호가 적용됩니다");
    fireEvent.click(screen.getByText("라목 전환"));
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(donorRelationRadios()).toHaveLength(3);
    expect(screen.getByDisplayValue("5,000")).toBeTruthy();
  });

  it.each<[string, Partial<StockTransferFormData>]>([
    ["시장 「기타자산」 직접 선택", { marketType: "other_asset" }],
    [
      "다목 요건 충족",
      {
        isHeavyRealEstateForRate: false,
        isQualifyingBlockShareholder: true,
        blockShareholderRealEstateRatio: "60",
        blockShareholderOwnershipRatio: "60",
        cumulativeTransferRatio: "60",
        aggregationFirstTransferDate: "2026-03-10",
      },
    ],
  ])("%s — 안내", (_n, patch) => {
    render(<InfoHarness initial={form(patch)} />);
    expect(screen.getByTestId(NOTICE)).toBeTruthy();
  });

  it("다목 요건 미달(3호) — 종전 증여자 칸", () => {
    render(
      <InfoHarness
        initial={form({
          isHeavyRealEstateForRate: false,
          isQualifyingBlockShareholder: true,
          blockShareholderRealEstateRatio: "60",
          blockShareholderOwnershipRatio: "60",
          cumulativeTransferRatio: "40",
          aggregationFirstTransferDate: "2026-03-10",
        })}
      />,
    );
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(donorRelationRadios()).toHaveLength(3);
  });
});

describe("ST-23 매수 건 카드", () => {
  const lot = {
    ...createEmptyAcquisitionLot(),
    acquisitionCause: "carryover_gift" as const,
    donorRelation: "spouse" as const,
    donorAcquisitionPrice: "5000",
  };
  const renderLot = (fbForm: StockTransferFormData) =>
    render(<AcquisitionLotCard lot={lot} idx={0} onUpdate={() => {}} onDelete={() => {}} radioNamePrefix="t" fbForm={fbForm} />);

  it("제4호면 증여자 칸 대신 안내", () => {
    renderLot(form({ lotsMode: "split" }));
    expect(screen.getByTestId(NOTICE)).toBeTruthy();
    expect(document.body.textContent).not.toContain("증여자 취득일");
    expect(document.body.textContent).not.toContain("증여세 과세가액");
  });

  it("3호 주식이면 종전 칸", () => {
    renderLot(form({ lotsMode: "split", isHeavyRealEstateForRate: false }));
    expect(screen.queryByTestId(NOTICE)).toBeNull();
    expect(document.body.textContent).toContain("증여자 취득일");
  });
});

describe("ST-23 Step1 · Step2", () => {
  it("1단계 원인이 이월과세면 기타자산 토글 아래 한 줄 안내", () => {
    render(<Step1 form={form()} onChange={() => {}} />);
    expect(screen.getByTestId(IGNORED)).toBeTruthy();
  });

  it("분할 매수 건만 이월과세여도 안내한다", () => {
    render(
      <Step1
        form={form({
          acquisitionCause: "purchase",
          lotsMode: "split",
          acquisitionLots: [{ ...createEmptyAcquisitionLot(), acquisitionCause: "carryover_gift" }],
        })}
        onChange={() => {}}
      />,
    );
    expect(screen.getByTestId(IGNORED)).toBeTruthy();
  });

  it.each<[string, Partial<StockTransferFormData>]>([
    ["매매", { acquisitionCause: "purchase" }],
    ["3호 주식", { marketType: "kospi", isHeavyRealEstateForRate: false }],
  ])("%s — 안내 없음", (_n, patch) => {
    render(<Step1 form={form(patch)} onChange={() => {}} />);
    expect(screen.queryByTestId(IGNORED)).toBeNull();
  });

  it("Step2 — 증여자 취득가액 안내 문장·환산 분모를 그리지 않는다", () => {
    render(<Step2 form={form({ donorAcquisitionMethod: "estimated" })} onChange={() => {}} />);
    expect(screen.getByTestId("gift-valuation-only-notice").textContent).not.toContain("증여자 취득가액");
    expect(screen.queryByTestId("carryover-donor-conversion")).toBeNull();
  });

  it("Step2 대조군 — 3호 주식은 종전대로", () => {
    render(
      <Step2 form={form({ isHeavyRealEstateForRate: false, donorAcquisitionMethod: "estimated" })} onChange={() => {}} />,
    );
    expect(screen.getByTestId("gift-valuation-only-notice").textContent).toContain("증여자 취득가액");
    expect(screen.getByTestId("carryover-donor-conversion")).toBeTruthy();
  });
});

describe("ST-23 결과 카드", () => {
  const base = { appliedTotalTax: 0, excludedTotalTax: 0, donorCapexIncluded: 0, giftTaxIncluded: 0 };

  it("사유 코드 — 한 문장만, 비교표·각주 없음", () => {
    render(
      <StockCarryoverComparisonCard detail={{ ...base, outcome: "excluded", exclusionReason: "not_eligible_asset" }} />,
    );
    const text = document.body.textContent ?? "";
    expect(text).toContain("§94② 제4호(기타자산) 주식은 §97의2① 대상 자산이 아닙니다");
    expect(text).not.toContain("배제되었거나");
    expect(text).not.toContain("위 두 세액");
    expect(document.querySelector("table")).toBeNull();
  });

  it("사유 코드 없는 배제는 종전 문구", () => {
    render(<StockCarryoverComparisonCard detail={{ ...base, outcome: "excluded", excludedTotalTax: 100 }} />);
    expect(document.body.textContent).toContain("배제되었거나");
    expect(document.querySelector("table")).not.toBeNull();
  });
});

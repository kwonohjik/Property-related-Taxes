/**
 * §163⑩1호 과세받은 증여재산가액 — ⑤ 카드 · ⑦ 결과 카드 · 기존 문구(Step2 hint·안내, 특수관계인 블록·결과 카드) anchor.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { AcquisitionAddBackCards } from "@/components/calc/stock-transfer/AcquisitionAddBackCards";
import { StockTaxedGiftResultCard } from "@/components/calc/results/StockTaxedGiftResultCard";
import { StockRelatedPartyPriceResultCard } from "@/components/calc/results/StockRelatedPartyPriceResultCard";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

afterEach(cleanup);

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    marketType: "kosdaq",
    acquisitionCause: "gift",
    acquisitionDate: "2021-07-01",
    transferDate: "2024-06-03",
    shareCount: "10000",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: "190000000",
    taxedGiftOn: true,
    taxedGiftProvision: "s41_3_5",
    taxedGiftAmount: "1510000000",
    taxedGiftTargetShares: "10000",
    ...o,
  };
}

const text = (id: string) => screen.getByTestId(id).textContent ?? "";

describe("⑤ 입력 카드", () => {
  it("[TGC-1] 조문 미선택 시작 · 가산 기본 · 대상 주식수 자동 채움 없음", () => {
    render(<AcquisitionAddBackCards form={form({ taxedGiftProvision: "", taxedGiftAmount: "", taxedGiftTargetShares: "" })} onChange={vi.fn()} />);
    const provisions = screen.getAllByRole("radio").filter((r) => (r as HTMLInputElement).name === "taxedGiftProvision") as HTMLInputElement[];
    expect(provisions.map((r) => r.value)).toEqual(["s41_3_5", "s35", "other"]);
    expect(provisions.some((r) => r.checked)).toBe(false);
    const dirs = screen.getAllByRole("radio").filter((r) => (r as HTMLInputElement).name === "taxedGiftDirection") as HTMLInputElement[];
    expect(dirs.filter((r) => r.checked).map((r) => r.value)).toEqual(["add"]);
    expect((screen.getByTestId("tg163-target-shares") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("tg163-preview")).toBeNull();
    expect(screen.queryByTestId("tg163-subtract-notice")).toBeNull();
  });

  it("[TGC-2] 미리보기 — 반영액 산식과 취득가액", () => {
    render(<AcquisitionAddBackCards form={form()} onChange={vi.fn()} />);
    expect(text("tg163-preview-delta")).toContain("취득가액에 더하는 금액 1,510,000,000");
    expect(text("tg163-preview-delta")).toContain("= 과세받은 증여재산가액 1,510,000,000 ×");
    expect(text("tg163-preview-delta")).toContain("양도 주식수 10,000");
    expect(text("tg163-preview-delta")).toContain("과세 대상 주식수 10,000");
    expect(text("tg163-preview-total")).toContain("취득가액 1,700,000,000");
    expect(text("tg163-preview-total")).toContain("= 입력한 취득가액 190,000,000 + 1,510,000,000");
  });

  it("[TGC-3] 차감 — 빼는 금액·뺄셈 산식·환급 확인 필요 안내", () => {
    render(<AcquisitionAddBackCards form={form({ taxedGiftDirection: "subtract", taxedGiftAmount: "50000000" })} onChange={vi.fn()} />);
    expect(text("tg163-preview-delta")).toContain("취득가액에서 빼는 금액 50,000,000");
    expect(text("tg163-preview-total")).toContain("취득가액 140,000,000");
    expect(text("tg163-preview-total")).toContain("= 입력한 취득가액 190,000,000 − 50,000,000");
    expect(text("tg163-subtract-notice")).toContain("§41의3④ 환급의 감액 금액은 확인 필요");
  });

  it("[TGC-4] 조문 선택 · 토글 변경은 onChange만 부른다", () => {
    const onChange = vi.fn();
    render(<AcquisitionAddBackCards form={form({ taxedGiftProvision: "" })} onChange={onChange} />);
    fireEvent.click(screen.getByTestId("tg163-provision-s35"));
    expect(onChange).toHaveBeenCalledWith({ taxedGiftProvision: "s35" });
  });

  it("[TGC-5] 숨는 구조 — 켜져 있으면 안내 한 줄, 꺼져 있으면 아무것도 없다", () => {
    const { rerender } = render(<AcquisitionAddBackCards form={form({ acquisitionMode: "estimated" })} onChange={vi.fn()} />);
    expect(screen.queryByTestId("tg163-toggle")).toBeNull();
    expect(text("tg163-hidden-note")).toContain("입력해 둔 금액은 이 방식에서는 반영하지 않습니다");
    rerender(<AcquisitionAddBackCards form={form({ acquisitionMode: "estimated", taxedGiftOn: false })} onChange={vi.fn()} />);
    expect(screen.queryByTestId("tg163-hidden-note")).toBeNull();
  });

  it("[TGC-11] «그 밖의 1호 열거 조문»만 자산 관련성 판결 안내 — 다른 조문·미선택에는 없다", () => {
    const { rerender } = render(<AcquisitionAddBackCards form={form({ taxedGiftProvision: "other" })} onChange={vi.fn()} />);
    expect(text("tg163-other-relevance-notice")).toContain("서울고등법원 2025누6217(2025.11.28.)");
    expect(text("tg163-other-relevance-notice")).toContain("§37 부동산 무상사용이익은 취득가액에 가산하지 않았습니다");
    expect(text("tg163-other-relevance-notice")).toContain("확정 여부는 확인 필요");
    for (const taxedGiftProvision of ["s41_3_5", "s35", ""] as const) {
      rerender(<AcquisitionAddBackCards form={form({ taxedGiftProvision })} onChange={vi.fn()} />);
      expect(screen.queryByTestId("tg163-other-relevance-notice")).toBeNull();
    }
  });
});

describe("기존 문구", () => {
  it("[TGC-6] 증여 취득가액 hint·안내 — 아래 칸 안내, 이월과세에는 붙이지 않는다", () => {
    const { rerender, container } = render(<Step2 form={form({ taxedGiftOn: false })} onChange={vi.fn()} />);
    expect(container.textContent).toContain("§60~66 평가가액 합계 (원) — 소득세법 시행령 §163⑨");
    expect(container.textContent).toContain("과세받은 증여재산가액은 이 칸에 더하지 말고 아래 칸에");
    expect(text("gift-valuation-only-notice")).toContain("§163⑩1호");
    expect(text("gift-valuation-only-notice")).toContain("제34조~제39조");
    rerender(<Step2 form={form({ taxedGiftOn: false, acquisitionCause: "carryover_gift" })} onChange={vi.fn()} />);
    expect(container.textContent).not.toContain("아래 칸에");
    expect(text("gift-valuation-only-notice")).not.toContain("§163⑩1호");
  });

  it("[TGC-7] 특수관계인 결과 — 다른 가산이 겹치면 좌변을 «§35 가산 후 거래대가»로", () => {
    const purchase = {
      side: "purchase",
      applied: true,
      basis: "163_10_1",
      contractPrice: 100_000_000,
      adjustedPrice: 350_000_000,
      giftAmount: 250_000_000,
      breakdown: [],
    } as unknown as NonNullable<NonNullable<StockTransferResult["relatedPartyPriceAdjustment"]>["purchase"]>;
    const { rerender } = render(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: { purchase } }} />);
    expect(text("rp-result-purchase-formula")).toBe("취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000");
    rerender(
      <StockRelatedPartyPriceResultCard
        result={{ relatedPartyPriceAdjustment: { purchase }, taxedGiftAdjustmentDetail: {} as never }}
      />,
    );
    expect(text("rp-result-purchase-formula")).toBe("§35 가산 후 거래대가 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000");
  });
});

describe("⑦ 결과 카드", () => {
  const echo = {
    provision: "s41_3_5" as const,
    direction: "add" as const,
    amount: 1_510_000_000,
    targetShares: 10_000,
    soldShares: 10_000,
    signedDelta: 1_510_000_000,
    acquisitionBefore: 190_000_000,
    acquisitionAfter: 1_700_000_000,
  };

  it("[TGC-8] 가산 — 조문·반영액·취득가액 산식", () => {
    render(<StockTaxedGiftResultCard result={{ taxedGiftAdjustmentDetail: echo }} />);
    expect(text("tg163-result-card")).toContain("§41의3·§41의5 상장이익");
    expect(text("tg163-result-delta")).toContain("취득가액에 더한 금액 1,510,000,000");
    expect(text("tg163-result-delta")).toContain("과세 대상 주식수 10,000");
    expect(text("tg163-result-total")).toContain("취득가액 1,700,000,000");
    expect(text("tg163-result-total")).toContain("= 가감 전 취득가액 190,000,000 + 1,510,000,000");
  });

  it("[TGC-9] 차감 · 기신고 합산이 있으면 «당회차 취득가액»", () => {
    render(
      <StockTaxedGiftResultCard
        result={{
          taxedGiftAdjustmentDetail: { ...echo, direction: "subtract", signedDelta: -50_000_000, amount: 50_000_000, acquisitionAfter: 140_000_000 },
          priorAggregation: { acquisitionPrice: 10 } as never,
        }}
      />,
    );
    expect(text("tg163-result-delta")).toContain("취득가액에서 뺀 금액 50,000,000");
    expect(text("tg163-result-total")).toContain("당회차 취득가액 140,000,000");
    expect(text("tg163-result-total")).toContain("− 50,000,000");
  });

  it("[TGC-10] 입력이 없으면 그리지 않는다", () => {
    const { container } = render(<StockTaxedGiftResultCard result={{}} />);
    expect(container.innerHTML).toBe("");
  });
});

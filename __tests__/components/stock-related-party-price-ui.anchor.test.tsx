/**
 * ⑤⑦ anchor — 주식 양도세 특수관계인 가격 조정 입력 블록·결과 카드 (PR-6)
 *
 * 노출 범위·판정은 lib 술어(`evaluateStockRelatedPartyForm`)가 단일 소스다(`__tests__/calc/stock-related-party-price-ui.anchor.test.ts`).
 * 여기는 화면이 그 술어를 실제로 읽는지 — 숨김·안내·입력·미리보기·결과 산식 — 만 본다.
 */
import "fake-indexeddb/auto";
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { RelatedPartyPriceBlock } from "@/components/calc/stock-transfer/RelatedPartyPriceBlock";
import { StockRelatedPartyPriceResultCard } from "@/components/calc/results/StockRelatedPartyPriceResultCard";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { adjustRelatedPartyPrice } from "@/lib/tax-engine/related-party-price-adjustment";
import { STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE } from "@/lib/calc/stock-related-party-price-scope";
import { STOCK_RELATED_PARTY_STRUCTURE_MESSAGES } from "@/lib/calc/stock-related-party-price-scope";

afterEach(cleanup);

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "예제법인",
    marketType: "unlisted",
    acquisitionDate: "2020-01-01",
    transferDate: "2026-06-01",
    shareCount: "1000",
    transferActualInputMode: "total",
    transferTotalPrice: "500000000",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: "100000000",
    ...o,
  };
}
const B: Partial<StockTransferFormData> = { transferRelatedKind: "unrelated", transferMarketValue: "100000000", transferJustifiableReason: "none" };
const C: Partial<StockTransferFormData> = { acqRelatedKind: "related_person", acqWholeSold: "yes", acqMarketValue: "500000000", acqGiftTaxed: "yes" };

describe("⑤ RelatedPartyPriceBlock — 노출 범위", () => {
  it("비상장(노출): 양도·취득 카드와 상대방 5택이 그려진다", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form()} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-sale-block")).toBeTruthy();
    for (const label of ["해당 없음", "특수관계법인", "특수관계인(개인)", "특수관계 없는 개인", "특수관계 없는 법인"]) expect(screen.getByText(label)).toBeTruthy();
    // 상대방 «해당 없음» — 시가·3-state 칸은 아직 없다
    expect(screen.queryByTestId("rp-sale-market-value")).toBeNull();
  });
  it("상대방을 고르면 onChange가 폼 필드 patch를 낸다(store 미러링 없음)", () => {
    const onChange = vi.fn();
    render(<RelatedPartyPriceBlock side="sale" form={form()} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText(/특수관계인\(개인\)/));
    expect(onChange).toHaveBeenCalledWith({ transferRelatedKind: "related_person" });
  });
  it("상장 양도 장내 — 양도측 섹션을 그리되 선택지는 «해당 없음·특수관계법인»뿐, 근거 한 줄이 따른다(취득측은 별개 거래 — 상대방 «해당 없음»이면 장소 질문 없음)", () => {
    const f = form({ marketType: "kospi", isOnMarketTransaction: true });
    const { rerender } = render(<RelatedPartyPriceBlock side="sale" form={f} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-sale-block")).toBeTruthy();
    const note = screen.getByTestId("rp-listed-regular-note").textContent ?? "";
    expect(note).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.listed_on_market); // ⑧·⑫ 정본 문구 — 시간외시장·다자간매매체결회사 단서 포함
    expect(note).toContain("상증령 §26①2호");
    expect(note).toContain("시간외대량매매");
    expect(note).toContain("특수관계법인");
    const radios = screen.getByTestId("rp-sale-kind").querySelectorAll('input[type="radio"]');
    expect(radios.length).toBe(2);
    for (const label of ["해당 없음", "특수관계법인"]) expect(screen.getByText(label)).toBeTruthy();
    for (const label of ["특수관계인(개인)", "특수관계 없는 개인", "특수관계 없는 법인"]) expect(screen.queryByText(label)).toBeNull();
    expect(screen.queryByTestId("bg-history-sale")).toBeNull(); // 증여이익 이력은 개인·비특수 값만 채운다 — 전부 막히는 값이라 숨김
    expect(screen.queryByTestId("rp-sale-structure-error")).toBeNull();
    rerender(<RelatedPartyPriceBlock side="purchase" form={f} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-block")).toBeTruthy();
    expect(screen.queryByTestId("rp-purchase-venue")).toBeNull();
    expect(screen.queryByTestId("rp-listed-regular-note")).toBeNull();
  });
  it("상장 양도 장내 + 특수관계법인 — 시가·소득처분 칸이 열리고 시가 칸 hint가 법인세법 시행령 §89①(불특정다수 거래가격·거래소 최종시세가액·20% 가산)을 안내한다(150자 미만)", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form({ marketType: "kospi", isOnMarketTransaction: true, transferRelatedKind: "related_corp" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-sale-market-value")).toBeTruthy();
    expect(screen.getByTestId("rp-sale-corp-disposition")).toBeTruthy();
    expect(screen.queryByTestId("rp-sale-structure-error")).toBeNull();
    const text = document.body.textContent ?? "";
    expect(text).toContain("법인세법 시행령 §89");
    expect(text).toContain("불특정다수 거래가격");
    expect(text).toContain("거래소 최종시세가액");
    expect(text).toContain("20% 가산");
  });
  it("상장 장외 양도·비상장 + 특수관계법인 — 시가 칸 hint는 기존 문구(법인세법 §52 시가)이고 §89① 안내는 정규장에만", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form({ transferRelatedKind: "related_corp" })} onChange={vi.fn()} />);
    expect(document.body.textContent).toContain("법인세법 §52에 따른 양도 당시 시가");
    expect(document.body.textContent).not.toContain("불특정다수 거래가격");
  });
  it("상장 양도 장내 — 남은 개인·비특수 상대방 값은 선택지에 없으니 정본 문구로 막고(고르면 사라진다), 해당 없음을 고르면 patch가 나간다", () => {
    const onChange = vi.fn();
    render(<RelatedPartyPriceBlock side="sale" form={form({ ...B, marketType: "kospi", isOnMarketTransaction: true })} onChange={onChange} />);
    expect(screen.getByTestId("rp-sale-structure-error").textContent).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.listed_on_market);
    expect(screen.queryByTestId("rp-listed-regular-note")).toBeNull(); // 같은 문구 중복 없음
    expect(screen.queryByTestId("rp-sale-market-value")).toBeNull();
    fireEvent.click(screen.getByLabelText(/해당 없음/));
    expect(onChange).toHaveBeenCalledWith({ transferRelatedKind: "none", transferHistorySource: undefined });
  });
  it("상장 장외 거래(isOnMarketTransaction false)는 노출", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form({ marketType: "kospi", isOnMarketTransaction: false })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-sale-block")).toBeTruthy();
  });
  it.each([
    ["국외주식", { marketType: "foreign_stock" as const }],
    ["국외전출세", { marketType: "exit_tax" as const }],
    ["분할(lotsMode split)", { lotsMode: "split" as const }],
  ])("%s — 아무것도 그리지 않는다", (_n, patch) => {
    const { container } = render(<RelatedPartyPriceBlock side="sale" form={form(patch)} onChange={vi.fn()} />);
    expect(container.innerHTML).toBe("");
  });
  it("범위 밖 구조(증여 취득)에서 상대방 «해당 없음» — 입력 대신 안내 한 줄", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form({ acquisitionCause: "gift" })} onChange={vi.fn()} />);
    expect(screen.queryByTestId("rp-purchase-block")).toBeNull();
    expect(screen.getByTestId("rp-purchase-structure-note").textContent).toContain("취득원인이 매매일 때만");
  });
  it("범위 밖 구조에서 이미 상대방이 골라져 있으면 카드를 보여 «해당 없음»으로 되돌릴 수 있다 + 이유", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form({ ...C, acquisitionCause: "gift" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-block")).toBeTruthy();
    expect(screen.getByTestId("rp-purchase-structure-error").textContent).toContain("취득원인이 매매일 때만");
    expect(screen.queryByTestId("rp-purchase-market-value")).toBeNull();
  });
  it("다종목 합산 — 안내 한 줄 · 남은 값이 있으면 카드 + 거부 사유", () => {
    const { rerender } = render(<RelatedPartyPriceBlock side="sale" form={form()} onChange={vi.fn()} isMultiFiling />);
    expect(screen.getByTestId("rp-multi-note").textContent).toBe(STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE);
    rerender(<RelatedPartyPriceBlock side="sale" form={form(B)} onChange={vi.fn()} isMultiFiling />);
    expect(screen.getByTestId("rp-multi-error").textContent).toContain(STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE);
  });
});

describe("⑤ 취득 거래 장소 — 상장 3시장 + 취득 상대방을 고른 경우에만(상증령 §26①2호)", () => {
  const L: Partial<StockTransferFormData> = { marketType: "kospi", isOnMarketTransaction: true, ...C };
  it("상장 + 취득 상대방 → 4택 라디오, 장소를 고르기 전에는 시가·3-state 칸을 그리지 않는다", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form(L)} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-venue")).toBeTruthy();
    for (const label of ["증권시장 정규장 · 시간외 종가·단일가", "시간외대량매매 (당일 종가 제외)", "다자간매매체결회사", "장외 (증권시장 밖)"]) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByTestId("rp-purchase-market-value")).toBeNull();
    expect(screen.queryByTestId("rp-purchase-venue-error")).toBeNull(); // 고르기 전 빨간 글씨 없음(⑧이 막는다)
  });
  it("장소를 고르면 onChange가 폼 필드 patch를 낸다(store 미러링 없음)", () => {
    const onChange = vi.fn();
    render(<RelatedPartyPriceBlock side="purchase" form={form(L)} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText(/장외 \(증권시장 밖\)/));
    expect(onChange).toHaveBeenCalledWith({ acqTradeVenue: "otc" });
  });
  it.each(["after_hours", "otc"] as const)("%s → 시가·3-state 칸이 그려지고 장소 오류는 없다 — 양도 장내여도 같다", (venue) => {
    render(<RelatedPartyPriceBlock side="purchase" form={form({ ...L, acqTradeVenue: venue })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-market-value")).toBeTruthy();
    expect(screen.queryByTestId("rp-purchase-venue-error")).toBeNull();
  });
  it.each([
    ["regular", "acq_listed_regular"],
    ["ats", "acq_listed_ats"],
  ] as const)("%s → 정본 문구(⑧·⑫와 같은 문장)를 보이고 나머지 칸은 그리지 않는다", (venue, code) => {
    render(<RelatedPartyPriceBlock side="purchase" form={form({ ...L, acquisitionDate: "2026-03-02", acqTradeVenue: venue })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-venue-error").textContent).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES[code]);
    expect(screen.queryByTestId("rp-purchase-market-value")).toBeNull();
  });
  it("ats + 2026.2.27. 전 취득 → 나목이 없던 때라 장외와 같이 시가 칸이 열리고 장소 오류가 없다", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form({ ...L, acquisitionDate: "2026-02-26", acqTradeVenue: "ats" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-market-value")).toBeTruthy();
    expect(screen.queryByTestId("rp-purchase-venue-error")).toBeNull();
  });
  it("특수관계법인 선택 → 장소 칸을 숨기고(정규장이 남아 있어도) 시가(선택)·소득처분 칸이 바로 열린다 — 영 §163⑩2호는 §35와 무관", () => {
    const corp: Partial<StockTransferFormData> = { ...L, acqRelatedKind: "related_corp", acqTradeVenue: "regular" };
    const { rerender } = render(<RelatedPartyPriceBlock side="purchase" form={form(corp)} onChange={vi.fn()} />);
    expect(screen.queryByTestId("rp-purchase-venue")).toBeNull();
    expect(screen.queryByTestId("rp-purchase-venue-error")).toBeNull();
    expect(screen.getByTestId("rp-purchase-market-value")).toBeTruthy();
    expect(screen.getByTestId("rp-purchase-corp-disposition")).toBeTruthy();
    // 다른 상대방으로 바꾸면 장소 칸이 다시 나오고 남은 정규장 값이 정본 문구로 막는다(불변)
    rerender(<RelatedPartyPriceBlock side="purchase" form={form({ ...corp, acqRelatedKind: "related_person" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-venue")).toBeTruthy();
    expect(screen.getByTestId("rp-purchase-venue-error").textContent).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.acq_listed_regular);
    expect(screen.queryByTestId("rp-purchase-market-value")).toBeNull();
    rerender(<RelatedPartyPriceBlock side="purchase" form={form({ ...corp, acqRelatedKind: "unrelated_corp" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-venue")).toBeTruthy();
  });
  it("비상장은 장소를 묻지 않는다 — 시가 칸이 바로 보인다", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form({ ...C, acqTradeVenue: "" })} onChange={vi.fn()} />);
    expect(screen.queryByTestId("rp-purchase-venue")).toBeNull();
    expect(screen.getByTestId("rp-purchase-market-value")).toBeTruthy();
  });
  it("양도측 블록에는 장소 칸이 없다(양도 장소는 «거래 장소» 토글이 따로 맡는다)", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form({ marketType: "kospi", isOnMarketTransaction: false, ...B })} onChange={vi.fn()} />);
    expect(screen.queryByTestId("rp-purchase-venue")).toBeNull();
    expect(screen.getByTestId("rp-sale-market-value")).toBeTruthy();
  });
});

describe("⑤ 전량 양도 질문 — §35 경로 취득측만(상증법 §43② 거래 단위 · RP-1)", () => {
  it("미선택 → 질문만 보이고 시가 칸은 닫힌다(빨간 글씨 없음)", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form({ ...C, acqWholeSold: "" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-whole-sold")).toBeTruthy();
    expect(screen.queryByTestId("rp-purchase-market-value")).toBeNull();
    expect(screen.queryByTestId("rp-purchase-whole-sold-error")).toBeNull();
  });
  it("「아니오」 → 수동 영 §163⑩1호 칸 안내 오류 · 시가 칸 닫힘", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form({ ...C, acqWholeSold: "no" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-whole-sold-error").textContent).toBe(STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.acq_partial_sale);
    expect(screen.queryByTestId("rp-purchase-market-value")).toBeNull();
  });
  it("「예」 → 시가 칸·미리보기(350,000,000) · 특수관계법인은 질문 없음", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form(C)} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-market-value")).toBeTruthy();
    expect(screen.getByTestId("rp-preview").textContent).toContain("조정 후 취득가액 350,000,000");
    cleanup();
    render(<RelatedPartyPriceBlock side="purchase" form={form({ acqRelatedKind: "related_corp" })} onChange={vi.fn()} />);
    expect(screen.queryByTestId("rp-purchase-whole-sold")).toBeNull();
  });
});

describe("⑤ RelatedPartyPriceBlock — 입력·미리보기", () => {
  it("교재 B — 시가·정당한 사유 칸 + 미리보기(조정 후 양도가액 400,000,000 · 증여재산가액)", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form(B)} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-sale-market-value")).toBeTruthy();
    expect(screen.getByTestId("rp-sale-justifiable")).toBeTruthy();
    const preview = screen.getByTestId("rp-preview").textContent ?? "";
    expect(preview).toContain("조정 후 양도가액 400,000,000");
    expect(preview).toContain("증여재산가액");
  });
  it("특수관계 없는 법인 + 2026 양도 → 정당한 사유·처분 유무(나목) 칸 · 처분 없음 → 4억, 있음 → 안내 · 2025-12-31 양도는 처분 칸 없음", () => {
    const corp = { transferRelatedKind: "unrelated_corp" as const, transferMarketValue: "100000000", transferJustifiableReason: "none" as const };
    const { rerender } = render(<RelatedPartyPriceBlock side="sale" form={form(corp)} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-sale-corp-disposition")).toBeTruthy();
    expect(screen.getByTestId("rp-sale-justifiable")).toBeTruthy();
    expect(screen.queryByTestId("rp-preview")).toBeNull(); // 처분 미선택 — ⑧이 막는다
    rerender(<RelatedPartyPriceBlock side="sale" form={form({ ...corp, transferCorpDisposition: "no" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-preview").textContent).toContain("조정 후 양도가액 400,000,000");
    rerender(<RelatedPartyPriceBlock side="sale" form={form({ ...corp, transferCorpDisposition: "yes" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-sale-issue").textContent).toContain("소득세법 시행령 §161의3");
    rerender(<RelatedPartyPriceBlock side="sale" form={form({ ...corp, transferDate: "2025-12-31" })} onChange={vi.fn()} />);
    expect(screen.queryByTestId("rp-sale-corp-disposition")).toBeNull();
    expect(screen.getByTestId("rp-preview").textContent).toContain("조정 후 양도가액 400,000,000");
  });
  it("특수관계 없는 법인 + 처분 모름 → 조정 후 4억 미리보기에 나목 확인 필요 문구가 함께 보인다(후속 리뷰 F-3)", () => {
    const corp = { transferRelatedKind: "unrelated_corp" as const, transferMarketValue: "100000000", transferJustifiableReason: "none" as const, transferCorpDisposition: "unknown" as const };
    render(<RelatedPartyPriceBlock side="sale" form={form(corp)} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-preview").textContent).toContain("조정 후 양도가액 400,000,000");
    expect(screen.getByTestId("rp-preview-confirm").textContent).toContain("배당·기타소득 처분 여부를 모름");
    expect(screen.getByTestId("rp-preview-confirm").textContent).toContain("확인 필요");
  });
  it("취득측 특수관계법인 — 시가 칸은 선택(필수 표시 없음) · 시가 없이 처분금액으로 미리보기 120,000,000 · 그 밖의 상대방은 필수", () => {
    const corp = { acqRelatedKind: "related_corp" as const, acqCorpDisposition: "yes" as const, acqCorpDispositionAmount: "20000000" };
    const { rerender } = render(<RelatedPartyPriceBlock side="purchase" form={form(corp)} onChange={vi.fn()} />);
    expect(screen.getByText("시가 (선택)").closest("label")?.textContent).not.toContain("*");
    expect(screen.getByTestId("rp-preview").textContent).toContain("조정 후 취득가액 120,000,000");
    rerender(<RelatedPartyPriceBlock side="purchase" form={form({ acqRelatedKind: "unrelated_corp", acqWholeSold: "yes" })} onChange={vi.fn()} />);
    expect(screen.getByText("시가").closest("label")?.textContent).toContain("*");
    expect(screen.getByTestId("rp-purchase-gift-taxed")).toBeTruthy();
    expect(screen.getByTestId("rp-purchase-justifiable")).toBeTruthy();
  });
  it("교재 C — 증여세 과세 3-state 칸 + 미리보기(조정 후 취득가액 350,000,000)", () => {
    render(<RelatedPartyPriceBlock side="purchase" form={form(C)} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-gift-taxed")).toBeTruthy();
    expect(screen.getByTestId("rp-preview").textContent).toContain("조정 후 취득가액 350,000,000");
    expect(screen.getByText(/실제 지급한 대가만 입력/)).toBeTruthy();
  });
  it("특수관계법인 — 소득처분 3-state, «있음»이면 처분금액 칸(취득측)", () => {
    const f = form({ acqRelatedKind: "related_corp", acqMarketValue: "300000000", acqCorpDisposition: "yes" });
    render(<RelatedPartyPriceBlock side="purchase" form={f} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-purchase-corp-disposition")).toBeTruthy();
    expect(screen.getByTestId("rp-purchase-corp-amount")).toBeTruthy();
  });
  it("3-state 미선택·시가 미입력 — ⑧과 같은 사유가 입력 칸 아래 오류로 보인다", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form({ transferRelatedKind: "unrelated" })} onChange={vi.fn()} />);
    const issues = screen.getAllByTestId("rp-sale-issue").map((n) => n.textContent);
    expect(issues.length).toBeGreaterThan(0);
  });
  it("모름 — 조정 없음 + 확인 필요 사유를 미리보기에 남긴다", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form({ ...B, transferJustifiableReason: "unknown" })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-preview").textContent).toContain("확인 필요");
  });
  it("양도측 안내 — 증권거래세는 조정 전 거래대가 기준", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form(B)} onChange={vi.fn()} />);
    expect(screen.getByText(/증권거래세는 조정 전 거래대가 기준/)).toBeTruthy();
  });
  it("시가 자동 채움 없음 — 평가 도구 링크만", () => {
    render(<RelatedPartyPriceBlock side="sale" form={form(B)} onChange={vi.fn()} />);
    expect(screen.getByText(/주식 평가 도구/).closest("a")?.getAttribute("href")).toBe("/tools/stock-valuation");
  });
});

describe("⑤ Step2 통합 — 양도가액 ① 뒤 · 취득가액 ② 뒤에 한 번씩", () => {
  it("비상장 단건 — 두 블록이 순서대로 그려진다(양도측 → 취득측)", () => {
    const { container } = render(<Step2 form={form()} onChange={vi.fn()} />);
    const sale = screen.getByTestId("rp-sale-block");
    const purchase = screen.getByTestId("rp-purchase-block");
    expect(sale.compareDocumentPosition(purchase) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="rp-sale-block"]').length).toBe(1);
  });
  it("상장 양도 장내 — Step2에 양도측 블록(선택지 제한 + 근거 한 줄)과 취득측 블록이 그려진다", () => {
    render(<Step2 form={form({ marketType: "kospi", isOnMarketTransaction: true })} onChange={vi.fn()} />);
    expect(screen.getByTestId("rp-sale-block")).toBeTruthy();
    expect(screen.getByTestId("rp-purchase-block")).toBeTruthy();
    expect(screen.getByTestId("rp-listed-regular-note")).toBeTruthy();
  });
  it("확정 종목이 있으면(isMultiFiling) 합산 거부 안내", () => {
    render(<Step2 form={form()} onChange={vi.fn()} isMultiFiling />);
    expect(screen.getByTestId("rp-multi-note")).toBeTruthy();
  });
});

describe("⑦ StockRelatedPartyPriceResultCard — 한국어 풀어쓰기 산식", () => {
  const echoOf = (side: "sale" | "purchase", over: Parameters<typeof adjustRelatedPartyPrice>[0]) => ({ [side]: adjustRelatedPartyPrice(over) });
  const d = new Date("2026-06-01");

  it("조정 없음(echo 없음) → 렌더 안 함", () => {
    const { container } = render(<StockRelatedPartyPriceResultCard result={{}} />);
    expect(container.innerHTML).toBe("");
  });
  it("양도측 2호 가목 — 「양도가액 = 거래대가 − 증여재산가액」 · 증권거래세 조정 전 기준 부기", () => {
    const echo = echoOf("sale", { side: "sale", counterparty: "unrelated", contractPrice: 500_000_000, marketValue: 100_000_000, justifiableReason: "none", tradeDate: d });
    render(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: echo }} />);
    expect(screen.getByTestId("rp-result-sale-formula").textContent).toBe("양도가액 400,000,000 = 거래대가 500,000,000 − 증여재산가액 100,000,000");
    expect(screen.getByTestId("rp-result-sale").textContent).toContain("증권거래세는 조정 전 거래대가 500,000,000 기준");
  });
  it("양도측 2호 근거 문구는 호 단위 — 2017~2025 양도분에는 가목이 없다(부동산 결과 카드와 같은 표기)", () => {
    const echo = echoOf("sale", { side: "sale", counterparty: "unrelated", contractPrice: 500_000_000, marketValue: 100_000_000, justifiableReason: "none", tradeDate: d });
    render(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: echo }} />);
    const text = screen.getByTestId("rp-result-sale").textContent ?? "";
    expect(text).toContain("소득세법 §96③2호 (증여재산가액을 양도가액에서 뺌");
    expect(text).not.toContain("가목");
  });
  it("취득측 — 「취득가액 = 거래대가 + 증여재산가액」", () => {
    const echo = echoOf("purchase", { side: "purchase", counterparty: "related_person", contractPrice: 100_000_000, marketValue: 500_000_000, giftTaxed: "yes", tradeDate: d });
    render(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: echo }} />);
    expect(screen.getByTestId("rp-result-purchase-formula").textContent).toBe("취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000");
  });
  it("상장주식 취득측 — 취득 거래 장소 한 줄(시간외시장·장외), 장소 없으면 줄 없음", () => {
    const purchase = adjustRelatedPartyPrice({ side: "purchase", counterparty: "related_person", contractPrice: 100_000_000, marketValue: 500_000_000, giftTaxed: "yes", tradeDate: d });
    const { rerender } = render(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: { purchase, acqVenue: "otc" } }} />);
    expect(screen.getByTestId("rp-result-acq-venue").textContent).toContain("장외(증권시장 밖)");
    rerender(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: { purchase, acqVenue: "after_hours" } }} />);
    expect(screen.getByTestId("rp-result-acq-venue").textContent).toContain("시간외대량매매(당일 종가 제외)");
    rerender(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: { purchase, acqVenue: "ats" } }} />);
    expect(screen.getByTestId("rp-result-acq-venue").textContent).toContain("2026.2.27. 전 취득");
    rerender(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: { purchase } }} />);
    expect(screen.queryByTestId("rp-result-acq-venue")).toBeNull();
  });
  it("취득 거래 장소 한 줄은 증여재산가액을 더한 경우(영 §163⑩1호)만 — 소득세법 시행령 §163⑩2호 소득처분 가산에는 §35 근거를 달지 않는다", () => {
    const corp = adjustRelatedPartyPrice({ side: "purchase", counterparty: "related_corp", contractPrice: 100_000_000, marketValue: 0, corpDisposition: "yes", corpDispositionAmount: 50_000_000, tradeDate: d });
    expect(corp.basis).toBe("163_10_2");
    render(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: { purchase: corp, acqVenue: "otc" } }} />);
    expect(screen.queryByTestId("rp-result-acq-venue")).toBeNull();
  });
  it("미적용(정당한 사유 있음) — 한 줄 사유, 산식 없음 · 숫자 끝 «원» 없음", () => {
    const echo = echoOf("sale", { side: "sale", counterparty: "unrelated", contractPrice: 500_000_000, marketValue: 100_000_000, justifiableReason: "exists", tradeDate: d });
    render(<StockRelatedPartyPriceResultCard result={{ relatedPartyPriceAdjustment: echo }} />);
    const line = screen.getByTestId("rp-result-sale-formula").textContent ?? "";
    expect(line).toContain("양도가액 조정 없음");
    expect(line.match(/조정 없음/g)).toHaveLength(1); // 사유 문구 끝의 «— 조정 없음»과 겹치지 않는다
    expect(line).not.toMatch(/\d원/);
  });
  it("엔진 결과 echo를 그대로 읽는다 — 교재 B를 엔진에 넣어 나온 echo로 같은 산식", () => {
    const r = calculateStockTransferTax({
      marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1e8, isLargestShareholderGroup: false,
      combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: new Date("2025-12-31"),
      isQualifyingBlockShareholder: false, isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false,
      isSmallMediumEnterprise: false, isMidsizeEnterprise: false, isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false,
      acquisitionDate: new Date("2020-01-01"), transferDate: d, shareCount: 1000, totalIssuedShares: 1_000_000,
      acquisitionCause: "purchase", transferPriceMode: "actual", transferActualInputMode: "total", transferTotalPrice: 500_000_000,
      acquisitionMode: "actual", acquisitionActualInputMode: "total", acquisitionTotalPrice: 100_000_000,
      expenseMode: "actual", filingType: "preliminary", filingDate: new Date("2026-08-31"), isElectronicFiling: false,
      filingViolation: "none", isFraudulent: false, isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
      rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none",
    } as never);
    render(<StockRelatedPartyPriceResultCard result={r as unknown as StockTransferResult} />);
    expect(screen.getByTestId("rp-result-sale-formula").textContent).toBe("양도가액 400,000,000 = 거래대가 500,000,000 − 증여재산가액 100,000,000");
  });
});

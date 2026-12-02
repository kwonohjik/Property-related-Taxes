/**
 * ⑤ 특수관계인 가격 조정 섹션(양도측·취득측) — 노출 게이트 · 입력 · 미리보기 · 막다른 길 없음 (계획서 §4.3 · PR-4)
 * 섹션은 편집 중인 폼(마법사 store)에서 ④와 같은 본문으로 범위를 판정한다 — 이 테스트는 store에 폼을 넣고 그 경로를 그대로 탄다.
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { RelatedPartySalePriceSection } from "@/components/calc/transfer/RelatedPartySalePriceSection";
import { RelatedPartyAcqPriceSection } from "@/components/calc/transfer/RelatedPartyAcqPriceSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

function seed(asset: Partial<AssetForm>, form: Partial<TransferFormData> = {}) {
  const a: AssetForm = {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionCause: "purchase",
    acquisitionDate: "2018-06-01",
    fixedAcquisitionPrice: "100000000",
    actualSalePrice: "1000000000",
    ...asset,
  };
  useCalcWizardStore.setState({
    formData: { ...createDefaultTransferFormData(), transferDate: "2026-06-01", contractTotalPrice: a.actualSalePrice, assets: [a], ...form } as TransferFormData,
  });
}

function Sale({ isPrimary = true }: { isPrimary?: boolean }) {
  const asset = useCalcWizardStore((s) => s.formData.assets[0]);
  return (
    <RelatedPartySalePriceSection
      asset={asset}
      isPrimary={isPrimary}
      onChange={(p) => useCalcWizardStore.setState((s) => ({ formData: { ...s.formData, assets: [{ ...s.formData.assets[0], ...p }] } }))}
    />
  );
}
function Acq({ isPrimary = true }: { isPrimary?: boolean }) {
  const asset = useCalcWizardStore((s) => s.formData.assets[0]);
  return (
    <RelatedPartyAcqPriceSection
      asset={asset}
      isPrimary={isPrimary}
      onChange={(p) => useCalcWizardStore.setState((s) => ({ formData: { ...s.formData, assets: [{ ...s.formData.assets[0], ...p }] } }))}
    />
  );
}
const radio = (name: string, label: string) =>
  screen.getByRole("radio", { name: new RegExp(label) }) as HTMLInputElement;

beforeEach(() => seed({}));

describe("양도측 섹션", () => {
  it("해당 없음(기본)이면 라디오만 — 시가·3-state 칸이 없다", () => {
    render(<Sale />);
    expect(screen.getByTestId("rp-sale-section")).toBeTruthy();
    expect(radio("rpSaleCounterparty", "해당 없음").checked).toBe(true);
    expect(screen.queryByTestId("rp-sale-market-value")).toBeNull();
  });

  it("특수관계인(개인) 선택 → 시가 칸 · 입력하면 미리보기가 조정 후 양도가액 6.5억(교재 Y)", () => {
    render(<Sale />);
    fireEvent.click(radio("rpSaleCounterparty", "특수관계인\\(개인\\)"));
    const input = screen.getByRole("textbox", { name: /시가/ });
    fireEvent.change(input, { target: { value: "500000000" } });
    const prev = screen.getByTestId("rp-sale-preview");
    expect(prev.textContent).toContain("650,000,000");
    expect(prev.textContent).toContain("350,000,000"); // 증여재산가액
    expect(prev.getAttribute("data-applied")).toBe("true");
  });

  it("비특수관계인 → 정당한 사유 3-state · 「모름」은 조정하지 않고 확인 필요", () => {
    seed({ rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "unknown", actualSalePrice: "500000000" });
    render(<Sale />);
    expect(screen.getByTestId("rp-sale-preview").textContent).toContain("확인 필요");
    expect(screen.getByTestId("rp-sale-preview").getAttribute("data-applied")).toBeNull();
    fireEvent.click(radio("rpSaleJustifiableReason", "정당한 사유 없음"));
    expect(screen.getByTestId("rp-sale-preview").textContent).toContain("400,000,000"); // 교재 B
  });

  it("특수관계법인 → 소득처분 3-state(교재 X: 있음 → 시가 3억)", () => {
    seed({ rpSaleCounterparty: "related_corp", rpSaleMarketValue: "300000000", actualSalePrice: "500000000" });
    render(<Sale />);
    expect(screen.queryByTestId("rp-sale-preview")).toBeNull(); // 소득처분 미선택 — ⑧이 막는다(칸을 고르자마자 빨갛게 띄우지 않는다)
    fireEvent.click(radio("rpSaleCorpDisposition", "처분금액 있음"));
    expect(screen.getByTestId("rp-sale-preview").textContent).toContain("300,000,000");
  });

  it("상대방 5택 — 「특수관계 없는 개인」(값 unrelated 유지) · 「특수관계 없는 법인」 · 옛 라벨 「특수관계인이 아닌 자」는 없다", () => {
    render(<Sale />);
    for (const label of ["해당 없음", "특수관계법인", "특수관계인\\(개인\\)", "특수관계 없는 개인", "특수관계 없는 법인"]) expect(radio("rpSaleCounterparty", label)).toBeTruthy();
    expect(screen.queryByText("특수관계인이 아닌 자")).toBeNull();
    fireEvent.click(radio("rpSaleCounterparty", "특수관계 없는 개인"));
    expect(useCalcWizardStore.getState().formData.assets[0].rpSaleCounterparty).toBe("unrelated");
  });

  it("특수관계 없는 법인 + 2026 양도 → 처분 3-state(나목) · 없음 → 교재 B 4억 · 있음 → 안내(v1 미지원) · 모름 → 4억 + 확인 필요", () => {
    seed({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "none", actualSalePrice: "500000000" });
    render(<Sale />);
    expect(screen.getByTestId("rpSaleCorpDisposition-group")).toBeTruthy();
    expect(screen.queryByTestId("rp-sale-preview")).toBeNull(); // 처분 미선택 — ⑧이 막는다
    fireEvent.click(radio("rpSaleCorpDisposition", "처분금액 없음"));
    expect(screen.getByTestId("rp-sale-preview").textContent).toContain("400,000,000");
    fireEvent.click(within(screen.getByTestId("rpSaleCorpDisposition-group")).getByRole("radio", { name: /모름/ }));
    const prev = screen.getByTestId("rp-sale-preview").textContent ?? "";
    expect(prev).toContain("400,000,000");
    expect(prev).toContain("처분 여부를 모름");
    fireEvent.click(radio("rpSaleCorpDisposition", "처분금액 있음"));
    expect(screen.getByTestId("rp-sale-issue").textContent).toContain("소득세법 시행령 §161의3");
    expect(screen.queryByTestId("rp-sale-preview")).toBeNull();
  });

  it("특수관계 없는 법인 + 2025-12-31 양도 → 처분 질문 없이 정당한 사유만(나목 시행 전) · 특수관계 없는 개인은 2026에도 처분 질문 없음", () => {
    seed({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "none", actualSalePrice: "500000000" }, { transferDate: "2025-12-31" });
    render(<Sale />);
    expect(screen.queryByTestId("rpSaleCorpDisposition-group")).toBeNull();
    expect(screen.getByTestId("rp-sale-preview").textContent).toContain("400,000,000");
    cleanup();
    seed({ rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "none", actualSalePrice: "500000000" });
    render(<Sale />);
    expect(screen.queryByTestId("rpSaleCorpDisposition-group")).toBeNull();
    expect(screen.getByTestId("rp-sale-preview").textContent).toContain("400,000,000");
  });

  it("시가 평가 근거 hint는 상대방별 — 특수관계법인(1호)은 법인세법 §52 · 그 밖은 상증법 §60~§66 · 칸 이름은 양도 당시 시가", () => {
    seed({ rpSaleCounterparty: "related_corp", actualSalePrice: "500000000" });
    render(<Sale />);
    expect(screen.getByRole("textbox", { name: /양도 당시 시가/ })).toBeTruthy();
    expect(screen.getByTestId("rp-sale-section").textContent).toContain("법인세법 §52");
    expect(screen.getByTestId("rp-sale-section").textContent).not.toContain("상증법 §60");
    cleanup();
    seed({ rpSaleCounterparty: "related_person", actualSalePrice: "500000000" });
    render(<Sale />);
    expect(screen.getByTestId("rp-sale-section").textContent).toContain("상증법 §60~§66");
    expect(screen.getByTestId("rp-sale-section").textContent).not.toContain("법인세법 §52");
  });

  it("「모름」 고지는 한 번만 — 확인 필요가 두 번 나오지 않는다", () => {
    seed({ rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "unknown", actualSalePrice: "500000000" });
    render(<Sale />);
    const text = screen.getByTestId("rp-sale-preview").textContent ?? "";
    expect(text.split("확인 필요").length - 1).toBe(1);
  });

  it("범위 밖 구조 + 해당 없음 → 입력칸 대신 이유 한 줄", () => {
    seed({ transferType: "burdened_gift" });
    render(<Sale />);
    expect(screen.getByTestId("rp-sale-unsupported").textContent).toContain("부담부증여");
    expect(screen.queryByTestId("rp-sale-section")).toBeNull();
  });

  it("범위 밖 구조에 상대방이 남아 있으면 라디오를 그린다 — 「해당 없음」으로 되돌려 막힘을 풀 수 있다(막다른 길 없음)", () => {
    seed({ transferType: "burdened_gift", rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000" });
    render(<Sale />);
    expect(screen.getByTestId("rp-sale-structure-issue").textContent).toContain("부담부증여");
    expect(screen.queryByTestId("rp-sale-market-value")).toBeNull();
    fireEvent.click(radio("rpSaleCounterparty", "해당 없음"));
    expect(screen.queryByTestId("rp-sale-structure-issue")).toBeNull();
    expect(screen.getByTestId("rp-sale-unsupported")).toBeTruthy();
  });

  it("함께 양도하는 자산 카드(첫 자산이 아님)에는 그리지 않는다", () => {
    render(<Sale isPrimary={false} />);
    expect(screen.queryByTestId("rp-sale-section")).toBeNull();
    expect(screen.queryByTestId("rp-sale-unsupported")).toBeNull();
  });

  it("양도일이 2017.1.1. 전이면 이유가 보인다(칸을 고르자마자) — 연혁 하한", () => {
    seed({ rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000", acquisitionDate: "2010-01-01" }, { transferDate: "2016-12-31" });
    render(<Sale />);
    expect(screen.getByTestId("rp-sale-issue").textContent).toContain("2017");
  });
});

describe("취득측 섹션", () => {
  beforeEach(() => seed({ actualSalePrice: "800000000", acquisitionDate: "2020-01-01" }));

  it("매매 + 실가: 특수관계인(개인) → 시가 · 증여세 과세받음 → 조정 후 취득가액 3.5억(교재 C)", () => {
    render(<Acq />);
    fireEvent.click(radio("rpAcqCounterparty", "특수관계인\\(개인\\)"));
    fireEvent.change(screen.getByRole("textbox", { name: /시가/ }), { target: { value: "500000000" } });
    expect(screen.queryByTestId("rp-acq-preview")).toBeNull(); // 증여세 과세 여부 미선택 — ⑧이 막는다
    fireEvent.click(radio("rpAcqGiftTaxed", "증여세 과세받음"));
    expect(screen.getByTestId("rp-acq-preview").textContent).toContain("350,000,000");
    expect(screen.getByTestId("rp-acq-section").textContent).toContain("실제 지급한 대가만 입력");
  });

  it("안내 문구는 상대방별 — 특수관계법인은 법인세법 §67 처분금액(증여재산가액 아님) · 칸 이름은 취득 당시 시가", () => {
    seed({ actualSalePrice: "800000000", acquisitionDate: "2020-01-01", rpAcqCounterparty: "related_corp" });
    render(<Acq />);
    const text = screen.getByTestId("rp-acq-section").textContent ?? "";
    expect(screen.getByRole("textbox", { name: /취득 당시 시가/ })).toBeTruthy();
    expect(text).toContain("법인세법 §67 처분금액은 계산에서 더합니다");
    expect(text).not.toContain("증여재산가액은 계산에서 더합니다");
  });

  it("특수관계법인 → 소득처분 있음 → 처분금액 칸이 열린다", () => {
    seed({ actualSalePrice: "800000000", acquisitionDate: "2020-01-01", rpAcqCounterparty: "related_corp", rpAcqMarketValue: "500000000", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: "20000000" });
    render(<Acq />);
    expect(screen.getByTestId("rp-acq-corp-disposition-amount")).toBeTruthy();
    expect(screen.getByTestId("rp-acq-preview").textContent).toContain("120,000,000");
  });

  it("특수관계법인 — 시가 칸은 선택(필수 표시 없음) · 시가 없이 처분금액 2천만만으로 조정 후 취득가액 1억2천만 · 미리보기에 시가 줄 없음", () => {
    seed({ actualSalePrice: "800000000", acquisitionDate: "2020-01-01", rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: "20000000" });
    render(<Acq />);
    expect(screen.getByRole("textbox", { name: /취득 당시 시가/ })).toBeTruthy();
    expect(screen.getByText(/취득 당시 시가 \(원, 선택\)/).closest("label")?.textContent).not.toContain("*"); // 필수 표시 없음
    expect(screen.getByTestId("rp-acq-section").textContent).toContain("(원, 선택)");
    expect(screen.getByTestId("rp-acq-section").textContent).toContain("취득가액 계산에는 쓰이지 않습니다");
    const prev = screen.getByTestId("rp-acq-preview");
    expect(prev.textContent).toContain("120,000,000");
    expect(prev.textContent).not.toContain("시가");
    expect(screen.queryByTestId("rp-acq-issue")).toBeNull();
  });

  it("그 밖의 상대방(개인·비특수 법인)은 시가 필수 유지 · 비특수 법인은 정당한 사유·증여세 과세 여부를 받는다(교재 D 2억)", () => {
    seed({ actualSalePrice: "800000000", acquisitionDate: "2020-01-01", rpAcqCounterparty: "unrelated_corp" });
    render(<Acq />);
    expect(screen.getByText(/취득 당시 시가 \(원\)/).closest("label")?.textContent).toContain("*"); // 필수 표시
    expect(screen.getByTestId("rpAcqJustifiableReason-group")).toBeTruthy();
    expect(screen.getByTestId("rpAcqGiftTaxed-group")).toBeTruthy();
    expect(screen.queryByTestId("rpAcqCorpDisposition-group")).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: /취득 당시 시가/ }), { target: { value: "500000000" } });
    fireEvent.click(radio("rpAcqJustifiableReason", "정당한 사유 없음"));
    fireEvent.click(radio("rpAcqGiftTaxed", "증여세 과세받음"));
    expect(screen.getByTestId("rp-acq-preview").textContent).toContain("200,000,000");
  });

  it("상속·증여 취득은 섹션도 안내도 없다(양도측 섹션이 구조 사유를 맡는다)", () => {
    seed({ acquisitionCause: "gift", actualSalePrice: "800000000" });
    const { container } = render(<Acq />);
    expect(container.firstChild).toBeNull();
  });

  it("환산 취득은 이유 한 줄 — 이미 상대방을 골랐다면 라디오가 남아 되돌릴 수 있다", () => {
    seed({ useEstimatedAcquisition: true, standardPriceAtAcq: "50000000", standardPriceAtTransfer: "200000000", actualSalePrice: "800000000" });
    render(<Acq />);
    expect(screen.getByTestId("rp-acq-unsupported").textContent).toContain("환산");
    cleanup();
    seed({ useEstimatedAcquisition: true, standardPriceAtAcq: "50000000", standardPriceAtTransfer: "200000000", actualSalePrice: "800000000", rpAcqCounterparty: "related_person" });
    render(<Acq />);
    expect(screen.getByTestId("rp-acq-structure-issue").textContent).toContain("환산");
    fireEvent.click(radio("rpAcqCounterparty", "해당 없음"));
    expect(screen.queryByTestId("rp-acq-structure-issue")).toBeNull();
  });

  it("함께 양도하는 자산 카드에는 그리지 않는다", () => {
    const { container } = render(<Acq isPrimary={false} />);
    expect(container.firstChild).toBeNull();
  });
});

/**
 * PR-8 — 증여이익 이력 불러오기(양도세·주식 양도세 가격 조정 카드) — 모달 후보 · 선택 시 prefill·배지 · 수정 시 배지 제거 · 엔진 미도달 (계획서 §4.6)
 */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { CalculationRecord } from "@/lib/storage/types";

const records = vi.hoisted(() => ({ value: [] as unknown[], fail: false }));
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: {
    list: vi.fn(async () => {
      if (records.fail) throw new Error("idb");
      return records.value;
    }),
  },
}));

import { RelatedPartySalePriceSection } from "@/components/calc/transfer/RelatedPartySalePriceSection";
import { RelatedPartyAcqPriceSection } from "@/components/calc/transfer/RelatedPartyAcqPriceSection";
import { RelatedPartyPriceBlock } from "@/components/calc/stock-transfer/RelatedPartyPriceBlock";
import { calculationRepository } from "@/lib/storage/calculation-repository";
import { makeDefaultAsset, migrateAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialStockFormData, normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { buildRelatedPartyPricePayload } from "@/lib/calc/related-party-price-payload";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { bargRecord } from "./_helpers/bargain-gift-record";

const Y = { bargType: "sale", bargRelated: true, bargMarketValue: "500000000", bargPrice: "1000000000" } as const;
const B = { bargType: "sale", bargRelated: false, bargJustifiable: false, bargMarketValue: "100000000", bargPrice: "500000000" } as const;
const C = { bargType: "purchase", bargRelated: true, bargMarketValue: "500000000", bargPrice: "100000000" } as const;

beforeEach(() => {
  records.fail = false;
  records.value = [
    bargRecord("y", "2026-03-02T00:00:00.000Z", Y),
    bargRecord("c", "2026-03-03T00:00:00.000Z", C),
    bargRecord("b", "2026-03-04T00:00:00.000Z", B),
  ] as CalculationRecord[];
});
afterEach(() => {
  cleanup();
  vi.mocked(calculationRepository.list).mockClear();
});

function seed(asset: Partial<AssetForm>) {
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
    formData: { ...createDefaultTransferFormData(), transferDate: "2026-06-01", contractTotalPrice: a.actualSalePrice, assets: [a] } as TransferFormData,
  });
}
const patchAsset = (p: Partial<AssetForm>) =>
  useCalcWizardStore.setState((s) => ({ formData: { ...s.formData, assets: [{ ...s.formData.assets[0], ...p }] } }));
const asset0 = () => useCalcWizardStore.getState().formData.assets[0];

function Sale() {
  const asset = useCalcWizardStore((s) => s.formData.assets[0]);
  return <RelatedPartySalePriceSection asset={asset} isPrimary onChange={patchAsset} />;
}
function Acq() {
  const asset = useCalcWizardStore((s) => s.formData.assets[0]);
  return <RelatedPartyAcqPriceSection asset={asset} isPrimary onChange={patchAsset} />;
}

describe("양도측 — 고가양도 이력만", () => {
  beforeEach(() => seed({}));

  it("열기 전에는 이력을 읽지 않고, 열면 gift_deemed 이력을 읽어 고가양도 2건(최신순) + 반대 방향 고지", async () => {
    render(<Sale />);
    expect(calculationRepository.list).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    await waitFor(() => expect(screen.getByTestId("bg-history-list")).toBeTruthy());
    expect(calculationRepository.list).toHaveBeenCalledWith({ taxType: "gift_deemed", clientId: null });
    const items = within(screen.getByTestId("bg-history-list")).getAllByRole("button");
    expect(items.map((b) => b.getAttribute("data-testid"))).toEqual(["bg-history-item-b", "bg-history-item-y"]);
    expect(screen.getByTestId("bg-history-warning-other_direction").textContent).toContain("1건");
    expect(screen.getByTestId("bg-history-notice").textContent).toContain("정당한 사유·거래대가·증여재산가액은 가져오지 않습니다");
  });

  it("교재 Y 선택 → 상대방·시가 채움 + 배지 + 미리보기 6.5억 · 거래대가는 건드리지 않는다", async () => {
    render(<Sale />);
    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    fireEvent.click(await screen.findByTestId("bg-history-item-y"));
    await waitFor(() => expect(asset0().rpSaleCounterparty).toBe("related_person"));
    expect(asset0().rpSaleMarketValue).toBe("500000000");
    expect(asset0().rpSaleHistorySource).toEqual({ id: "y", title: "증여이익 — 저가양수·고가양도 (y)" });
    expect(asset0().actualSalePrice).toBe("1000000000"); // 거래대가 승계 없음
    expect(screen.getByTestId("bg-history-sale-badge").textContent).toContain("이력에서 불러옴");
    expect(screen.getByTestId("rp-sale-preview").textContent).toContain("650,000,000");
    expect(screen.queryByTestId("bg-history-list")).toBeNull(); // 모달 닫힘
  });

  it("교재 B 선택 → 특수관계 없는 개인 · 시가 채움 · 정당한 사유는 비워 둔다(사용자가 «없음»을 직접 고르면 미리보기 4억)", async () => {
    seed({ actualSalePrice: "500000000" });
    render(<Sale />);
    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    fireEvent.click(await screen.findByTestId("bg-history-item-b"));
    await waitFor(() => expect(asset0().rpSaleCounterparty).toBe("unrelated"));
    expect(asset0().rpSaleJustifiableReason).toBe("");
    expect(screen.queryByTestId("rp-sale-preview")).toBeNull(); // 정당한 사유 미선택 — 조정 전
    fireEvent.click(screen.getByRole("radio", { name: /정당한 사유 없음/ }));
    expect(asset0().rpSaleJustifiableReason).toBe("none");
    expect(asset0().rpSaleHistorySource).toBeDefined(); // 정당한 사유는 이력으로 채운 값이 아니라 고쳐도 배지가 남는다
    expect(screen.getByTestId("rp-sale-preview").textContent).toContain("400,000,000");
  });

  it("채운 뒤 시가를 고치면 배지가 사라진다 · 상대방을 바꿔도 사라진다", async () => {
    render(<Sale />);
    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    fireEvent.click(await screen.findByTestId("bg-history-item-y"));
    await screen.findByTestId("bg-history-sale-badge");
    fireEvent.change(screen.getByRole("textbox", { name: /시가/ }), { target: { value: "400000000" } });
    expect(screen.queryByTestId("bg-history-sale-badge")).toBeNull();
    expect(asset0().rpSaleHistorySource).toBeUndefined();

    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    fireEvent.click(await screen.findByTestId("bg-history-item-y"));
    await screen.findByTestId("bg-history-sale-badge");
    fireEvent.click(screen.getByRole("radio", { name: /해당 없음/ }));
    expect(screen.queryByTestId("bg-history-sale-badge")).toBeNull();
  });

  it("이력이 없으면 빈 안내 · 조회가 실패하면 오류 안내(직접 입력)", async () => {
    records.value = [];
    const { unmount } = render(<Sale />);
    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    expect((await screen.findByTestId("bg-history-empty")).textContent).toContain("고가 양도");
    unmount();
    cleanup();
    records.fail = true;
    render(<Sale />);
    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    expect((await screen.findByTestId("bg-history-error")).textContent).toContain("직접 입력");
  });

  it("모달 카드에 증여일이 보이고 로딩 문구는 role=status이며, 선택 뒤 배지에 법인 안내가 남는다", async () => {
    render(<Sale />);
    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    expect(screen.getByRole("status").textContent).toContain("불러오는 중");
    const list = await screen.findByTestId("bg-history-list");
    expect(list.textContent).toContain("증여일 2026-03-01");
    fireEvent.click(screen.getByTestId("bg-history-item-y"));
    expect((await screen.findByTestId("bg-history-sale-badge")).textContent).toContain("법인이면");
  });

  it("범위 밖 구조(다필지 등으로 구조 사유가 있는 폼)에서는 런처가 없다", () => {
    seed({ assetKind: "building" });
    useCalcWizardStore.setState((s) => ({
      formData: { ...s.formData, assets: [{ ...s.formData.assets[0], rpSaleCounterparty: "related_person" }, { ...makeDefaultAsset(2) }] },
    }));
    render(<Sale />);
    expect(screen.queryByTestId("bg-history-sale-launch")).toBeNull();
  });
});

describe("취득측 — 저가양수 이력만", () => {
  beforeEach(() => seed({ acquisitionDate: "2020-01-01", actualSalePrice: "800000000" }));

  it("저가양수 1건만 보이고 교재 C 선택 → 시가 5억 채움 · 증여세 과세 여부는 비워 둔다", async () => {
    render(<Acq />);
    fireEvent.click(screen.getByTestId("bg-history-purchase-launch"));
    await screen.findByTestId("bg-history-list");
    expect(within(screen.getByTestId("bg-history-list")).getAllByRole("button")).toHaveLength(1);
    expect(screen.getByTestId("bg-history-warning-other_direction").textContent).toContain("2건");
    fireEvent.click(screen.getByTestId("bg-history-item-c"));
    await waitFor(() => expect(asset0().rpAcqCounterparty).toBe("related_person"));
    expect(asset0().rpAcqMarketValue).toBe("500000000");
    expect(asset0().rpAcqGiftTaxed).toBe(""); // 이력에 없는 사실 — 사용자가 고른다
    expect(asset0().rpAcqHistorySource?.id).toBe("c");
    // 증여세 과세 여부는 이력과 무관 — 고쳐도 배지 유지
    fireEvent.click(screen.getByRole("radio", { name: /증여세 과세받음/ }));
    expect(screen.getByTestId("bg-history-purchase-badge")).toBeTruthy();
    expect(screen.getByTestId("rp-acq-preview").textContent).toContain("350,000,000");
  });
});

describe("③ normalize · ④ 엔진 미도달", () => {
  it("출처 메타는 ④ payload·요청 본문에 실리지 않는다", () => {
    seed({
      rpSaleCounterparty: "related_person",
      rpSaleMarketValue: "500000000",
      rpSaleHistorySource: { id: "y", title: "t" },
      rpAcqCounterparty: "related_person",
      rpAcqMarketValue: "500000000",
      rpAcqHistorySource: { id: "c", title: "t" },
    });
    const a = asset0();
    expect(JSON.stringify(buildRelatedPartyPricePayload(a))).not.toContain("HistorySource");
    expect(JSON.stringify(buildTransferTaxRequestBody(useCalcWizardStore.getState().formData))).not.toContain("HistorySource");
  });

  it("주식 ④ 요청 본문에도 출처 메타가 실리지 않는다(rp 키는 그대로)", () => {
    const body = buildStockTransferApiBody({
      ...createInitialStockFormData(),
      securityName: "예제법인",
      marketType: "unlisted",
      acquisitionDate: "2020-01-01",
      transferDate: "2026-06-01",
      shareCount: "100",
      transferActualInputMode: "total",
      transferTotalPrice: "1000000000",
      acquisitionActualInputMode: "total",
      acquisitionTotalPrice: "100000000",
      transferRelatedKind: "related_person",
      transferMarketValue: "500000000",
      transferHistorySource: { id: "y", title: "t" },
      acqHistorySource: { id: "c", title: "t" },
    });
    expect(body).toMatchObject({ rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 });
    expect(JSON.stringify(body)).not.toContain("HistorySource");
  });

  it("부동산 자산: 유효한 출처는 보존 · 손상 값·없음은 키 없이 정리", () => {
    const ok = migrateAsset({ ...makeDefaultAsset(1), rpSaleHistorySource: { id: "y", title: "t" } } as never) as unknown as Record<string, unknown>;
    expect(ok.rpSaleHistorySource).toEqual({ id: "y", title: "t" });
    expect("rpAcqHistorySource" in ok).toBe(false);
    const bad = migrateAsset({ ...makeDefaultAsset(1), rpSaleHistorySource: "x", rpAcqHistorySource: { id: 3 } } as never) as unknown as Record<string, unknown>;
    expect("rpSaleHistorySource" in bad).toBe(false);
    expect("rpAcqHistorySource" in bad).toBe(false);
  });

  it("주식 폼: 유효한 출처 보존 · 손상 값은 undefined · 신규 폼 기본은 undefined", () => {
    expect(createInitialStockFormData().transferHistorySource).toBeUndefined();
    const n = normalizeStockFormData({ transferHistorySource: { id: "y", title: "t" }, acqHistorySource: 5 });
    expect(n.transferHistorySource).toEqual({ id: "y", title: "t" });
    expect(n.acqHistorySource).toBeUndefined();
  });
});

describe("주식 양도세 카드", () => {
  function stockForm(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
    return {
      ...createInitialStockFormData(),
      securityName: "예제법인",
      marketType: "unlisted",
      acquisitionDate: "2020-01-01",
      transferDate: "2026-06-01",
      shareCount: "100",
      transferActualInputMode: "total",
      transferTotalPrice: "1000000000",
      acquisitionActualInputMode: "total",
      acquisitionTotalPrice: "100000000",
      ...o,
    };
  }
  function Host({ side, initial }: { side: "sale" | "purchase"; initial: StockTransferFormData }) {
    const [form, setForm] = React.useState(initial);
    return <RelatedPartyPriceBlock side={side} form={form} onChange={(p) => setForm((f) => ({ ...f, ...p }))} />;
  }

  it("양도측: 교재 B 선택 → 상대방·시가 채움(정당한 사유는 비움) + 배지 · 시가를 고치면 배지 제거", async () => {
    render(<Host side="sale" initial={stockForm({ transferTotalPrice: "500000000" })} />);
    fireEvent.click(screen.getByTestId("bg-history-sale-launch"));
    expect(await screen.findAllByRole("button", { name: /증여이익 — / })).toHaveLength(2);
    fireEvent.click(screen.getByTestId("bg-history-item-b"));
    await screen.findByTestId("bg-history-sale-badge");
    expect(screen.getByLabelText(/특수관계 없는 개인/)).toBeChecked();
    for (const r of within(screen.getByTestId("rp-sale-justifiable")).getAllByRole("radio")) expect(r).not.toBeChecked(); // 정당한 사유는 비어 있다
    expect((screen.getByTestId("rp-sale-market-value") as HTMLInputElement).value).toContain("100,000,000");
    fireEvent.change(screen.getByTestId("rp-sale-market-value"), { target: { value: "200000000" } });
    expect(screen.queryByTestId("bg-history-sale-badge")).toBeNull();
  });

  it("취득측: 저가양수 이력만 · 교재 C 선택 → 특수관계인(개인) · 시가 5억", async () => {
    render(<Host side="purchase" initial={stockForm()} />);
    fireEvent.click(screen.getByTestId("bg-history-purchase-launch"));
    await screen.findByTestId("bg-history-list");
    expect(within(screen.getByTestId("bg-history-list")).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(screen.getByTestId("bg-history-item-c"));
    await screen.findByTestId("bg-history-purchase-badge");
    expect(screen.getByLabelText(/특수관계인\(개인\)/)).toBeChecked();
    // 전량 양도 여부는 이력에 없는 사실 — 채우지 않고, 답하기 전에는 시가 칸을 열지 않는다(상증법 §43② 거래 단위)
    expect(screen.queryByTestId("rp-purchase-market-value")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /예 — 모두 양도/ }));
    expect((screen.getByTestId("rp-purchase-market-value") as HTMLInputElement).value).toContain("500,000,000");
  });

  it("다종목 합산이면 상대방을 고른 값이 남아 카드가 보여도 런처는 없다(route가 거부하는 상태)", () => {
    render(
      <RelatedPartyPriceBlock
        side="sale"
        form={stockForm({ transferRelatedKind: "related_person" })}
        onChange={() => {}}
        isMultiFiling
      />,
    );
    expect(screen.getByTestId("rp-multi-error")).toBeTruthy();
    expect(screen.queryByTestId("bg-history-sale-launch")).toBeNull();
  });

  it("상장 정규장(섹션 숨김)에서는 런처가 없다", () => {
    render(<Host side="sale" initial={stockForm({ marketType: "kospi", isOnMarketTransaction: true })} />);
    expect(screen.queryByTestId("bg-history-sale-launch")).toBeNull();
  });
});

/**
 * @vitest-environment jsdom
 *
 * anchor ST-24·ST-25 ⑤ — 일자별 다건은 매수 건이 정본: 1단계 안내 · 첫 행 이관 · 남은 값 안내 · 사망 토글
 *
 * 설계: docs/02-design/features/stock-review-high-B.ui.design.md §3.3
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { AcquisitionInfoBlock } from "@/components/calc/stock-transfer/AcquisitionInfoBlock";
import { AcquisitionLotCard } from "@/components/calc/stock-transfer/AcquisitionLotCard";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { SYNTH_SINGLE_TRANSFER_ID } from "@/lib/stores/calc-wizard-stock-types";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";

afterEach(cleanup);

const UNUSED = "single-cause-unused-in-lots";

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "예제법인",
    marketType: "kosdaq",
    acquisitionCause: "carryover_gift",
    acquisitionDate: "2025-08-04",
    transferDate: "2026-04-20",
    shareCount: "2000",
    perShareAcquisitionPrice: "60000",
    acquisitionActualInputMode: "per_share",
    donorAcquisitionDate: "2015-01-01",
    donorRelation: "spouse",
    donorAcquisitionPrice: "20000",
    giftTaxAmount: "8000000",
    giftTaxableValue: "120000000",
    transferredAssetValue: "100000000",
    ...o,
  };
}

const lotsForm = (o: Partial<StockTransferFormData> = {}) =>
  form({ acquisitionActualInputMode: "lots", acquisitionLots: [createEmptyAcquisitionLot()], ...o });

const clickLotsRadio = () =>
  fireEvent.click(document.querySelector('input[name="acquisitionActualInputMode"][value="lots"]')!);

describe("ST-24 1단계 취득 카드", () => {
  it("다건이면 취득원인·증여자 칸 없이 안내만, 취득일은 남는다", () => {
    render(<AcquisitionInfoBlock form={lotsForm()} onChange={() => {}} />);
    expect(screen.getByTestId("single-cause-moved-to-lots").textContent).toContain("매수 건에서 정합니다");
    expect(document.querySelector('input[name="acquisitionCause"]')).toBeNull();
    expect(document.querySelector('input[name="donorRelation"]')).toBeNull();
    expect(document.body.textContent).toContain("취득일");
  });

  it("1주당 단가로 돌아가면 1단계 저장값이 다시 보인다", () => {
    render(<AcquisitionInfoBlock form={form()} onChange={() => {}} />);
    expect(screen.queryByTestId("single-cause-moved-to-lots")).toBeNull();
    expect(screen.getByDisplayValue("20,000")).toBeTruthy();
  });
});

describe("ST-25 Step2 첫 매수 행", () => {
  it("행이 없으면 1단계 값을 옮긴 행을 만든다", () => {
    const onChange = vi.fn();
    render(<Step2 form={form({ acquisitionLots: [] })} onChange={onChange} />);
    clickLotsRadio();
    const patch = onChange.mock.calls[0][0] as Partial<StockTransferFormData>;
    expect(patch.acquisitionActualInputMode).toBe("lots");
    expect(patch.acquisitionLots).toHaveLength(1);
    expect(patch.acquisitionLots![0]).toMatchObject({
      acquisitionDate: "2025-08-04",
      shareCount: "2000",
      perShareAcquisitionPrice: "60000",
      acquisitionCause: "carryover_gift",
      donorAcquisitionPrice: "20000",
      donorGiftTaxAmount: "8000000",
    });
  });

  it("행이 이미 있으면 덮어쓰지 않는다", () => {
    const onChange = vi.fn();
    render(<Step2 form={form({ acquisitionLots: [createEmptyAcquisitionLot()] })} onChange={onChange} />);
    clickLotsRadio();
    expect(onChange.mock.calls[0][0]).toEqual({ acquisitionActualInputMode: "lots" });
  });
});

describe("ST-25 Step1 단일 → 분할", () => {
  it("증여자 칸까지 첫 매수 건으로 옮긴다", () => {
    const onChange = vi.fn();
    render(<Step1 form={form()} onChange={onChange} />);
    fireEvent.click(document.querySelector('input[name="lotsMode"][value="split"]')!);
    const patch = onChange.mock.calls[0][0] as Partial<StockTransferFormData>;
    expect(patch.acquisitionLots![0]).toMatchObject({
      acquisitionCause: "carryover_gift",
      donorAcquisitionDate: "2015-01-01",
      donorAcquisitionPrice: "20000",
      donorGiftTaxAmount: "8000000",
    });
  });
});

describe("ST-24 남은 값 안내", () => {
  it("1단계 원인이 매매가 아니면 안내하고 버튼은 원인만 되돌린다", () => {
    const onChange = vi.fn();
    render(<Step2 form={lotsForm({ donorAcquisitionMethod: "estimated" })} onChange={onChange} />);
    const text = screen.getByTestId(UNUSED).textContent ?? "";
    expect(text).toContain("일자별 다건에서 쓰지 않습니다");
    expect(text).toContain("매수 건 주식수를 확인하세요");
    expect(text).toContain("양도한 해당 자산가액");
    expect(text).toContain("증여자 실지거래가액만");
    fireEvent.click(screen.getByRole("button", { name: "1단계 취득원인을 매매로 되돌리기" }));
    expect(onChange).toHaveBeenCalledWith({ acquisitionCause: "purchase" });
  });

  it("상속이면 이월과세 전용 문장은 없다", () => {
    render(<Step2 form={lotsForm({ acquisitionCause: "inheritance" })} onChange={() => {}} />);
    const text = screen.getByTestId(UNUSED).textContent ?? "";
    expect(text).not.toContain("양도한 해당 자산가액");
    expect(text).not.toContain("증여자 실지거래가액만");
  });

  it("매매면 안내 없음", () => {
    render(<Step2 form={lotsForm({ acquisitionCause: "purchase" })} onChange={() => {}} />);
    expect(screen.queryByTestId(UNUSED)).toBeNull();
  });
});

describe("ST-25 매수 건 카드 사망 토글", () => {
  const renderLot = (o: Partial<AcquisitionLotForm>, onUpdate = vi.fn()) => {
    render(
      <AcquisitionLotCard
        lot={{ ...createEmptyAcquisitionLot(), acquisitionCause: "carryover_gift", ...o }}
        idx={0}
        onUpdate={onUpdate}
        onDelete={() => {}}
        radioNamePrefix="t"
        fbForm={lotsForm()}
      />,
    );
    return onUpdate;
  };

  it.each<[AcquisitionLotForm["donorRelation"], string]>([
    ["spouse", "사망으로 혼인관계가 소멸"],
    ["lineal", "증여자가 양도 당시 사망"],
  ])("%s — 토글을 켜면 lot에 반영", (relation, title) => {
    const onUpdate = renderLot({ donorRelation: relation });
    expect(screen.getByText(title)).toBeTruthy();
    fireEvent.click(screen.getByRole("switch"));
    expect(onUpdate).toHaveBeenCalledWith({ donorDeceased: true });
  });

  it.each<[string, AcquisitionLotForm["donorRelation"]]>([
    ["그 밖의 관계", "other"],
    ["관계 미선택", undefined],
  ])("%s — 토글 없음", (_n, relation) => {
    renderLot({ donorRelation: relation });
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

const lastPatch = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as Partial<StockTransferFormData>;
const clickMode = (value: "single" | "split") =>
  fireEvent.click(document.querySelector(`input[name="lotsMode"][value="${value}"]`)!);

describe("R2 「합계 직접 입력」에서 옮길 때", () => {
  it("화면에 없던 1주당 단가는 옮기지 않고 ⑧이 입력을 요구한다", () => {
    const onChange = vi.fn();
    const f = form({ acquisitionActualInputMode: "total", acquisitionTotalPrice: "90000000", acquisitionLots: [] });
    render(<Step2 form={f} onChange={onChange} />);
    clickLotsRadio();
    const patch = lastPatch(onChange);
    expect(patch.acquisitionLots![0].perShareAcquisitionPrice).toBe("");
    expect(patch.acquisitionLots![0].acquisitionDate).toBe("2025-08-04");
    expect(validateAllSteps({ ...f, ...patch }).map((e) => e.field)).toContain(
      "acquisitionLots[0].perShareAcquisitionPrice",
    );
  });
});

describe("R3 (ST-51) 일자별 다건 → 분할 양도", () => {
  const lots = [
    { ...createEmptyAcquisitionLot(), id: "a", acquisitionDate: "2024-01-10", shareCount: "1500", perShareAcquisitionPrice: "11000" },
    { ...createEmptyAcquisitionLot(), id: "b", acquisitionDate: "2025-01-10", shareCount: "500", perShareAcquisitionPrice: "13000" },
  ];

  it("고친 매수 행을 그대로 두고, 개별법 배정은 첫 매도 건으로 옮긴다", () => {
    const onChange = vi.fn();
    render(
      <Step1
        form={lotsForm({
          acquisitionLots: lots,
          costAllocationMethod: "specific",
          specificMatchings: [
            { transferLotId: SYNTH_SINGLE_TRANSFER_ID, acquisitionLotId: "a", shareCount: "1500" },
            { transferLotId: SYNTH_SINGLE_TRANSFER_ID, acquisitionLotId: "b", shareCount: "500" },
          ],
        })}
        onChange={onChange}
      />,
    );
    clickMode("split");
    const patch = lastPatch(onChange);
    expect(patch.acquisitionLots).toEqual(lots);
    const saleId = patch.transferLots![0].id;
    expect(patch.specificMatchings).toEqual([
      { transferLotId: saleId, acquisitionLotId: "a", shareCount: "1500" },
      { transferLotId: saleId, acquisitionLotId: "b", shareCount: "500" },
    ]);
  });

  it("다건이 아니면 남아 있던 매수 행 대신 1단계 값으로 만든다", () => {
    const onChange = vi.fn();
    render(<Step1 form={form({ acquisitionLots: lots })} onChange={onChange} />);
    clickMode("split");
    expect(lastPatch(onChange).acquisitionLots).toHaveLength(1);
    expect(lastPatch(onChange).acquisitionLots![0].perShareAcquisitionPrice).toBe("60000");
  });
});

describe("R4 분할 → 단일", () => {
  const toSingle = (first: Partial<AcquisitionLotForm>, o: Partial<StockTransferFormData> = {}) => {
    const onChange = vi.fn();
    render(
      <Step1
        form={form({
          lotsMode: "split",
          acquisitionLots: [{ ...createEmptyAcquisitionLot(), id: "a", acquisitionCause: "carryover_gift", ...first }],
          ...o,
        })}
        onChange={onChange}
      />,
    );
    clickMode("single");
    fireEvent.click(screen.getByRole("button", { name: "삭제하고 단일 모드로" }));
    return lastPatch(onChange);
  };

  it("매수 건에서 고친 증여자·가업상속 값과 사망을 되돌려 담는다", () => {
    const patch = toSingle({
      perShareAcquisitionPrice: "70000",
      donorAcquisitionDate: "2016-02-02",
      donorRelation: "lineal",
      donorDeceased: true,
      donorAcquisitionPrice: "25000",
      donorCapitalExpenditure: "1000000",
      donorGiftTaxAmount: "9000000",
      donorGiftTaxableValue: "130000000",
      familyBusinessInheritance: true,
      fbDeductionAmount: "500000000",
    });
    expect(patch).toMatchObject({
      perShareAcquisitionPrice: "70000",
      acquisitionActualInputMode: "per_share",
      donorAcquisitionDate: "2016-02-02",
      donorRelation: "lineal",
      donorDeceased: true,
      donorAcquisitionMethod: "actual",
      donorAcquisitionPrice: "25000",
      donorCapitalExpenditure: "1000000",
      giftTaxAmount: "9000000",
      giftTaxableValue: "130000000",
      familyBusinessInheritance: true,
      fbDeductionAmount: "500000000",
    });
  });

  it("매수 건에서 지운 값은 1단계 옛 값으로 되살아나지 않는다", () => {
    const patch = toSingle({});
    expect(patch).toMatchObject({
      donorAcquisitionDate: "",
      donorRelation: "",
      donorDeceased: false,
      donorAcquisitionPrice: "",
      giftTaxAmount: "",
      giftTaxableValue: "",
    });
  });

  it("1단계가 증여자 환산이고 매수 건 단가가 비었으면 환산 방식을 그대로 둔다", () => {
    const patch = toSingle({}, { donorAcquisitionMethod: "estimated" });
    expect("donorAcquisitionPrice" in patch).toBe(false);
    expect("donorAcquisitionMethod" in patch).toBe(false);
  });
});

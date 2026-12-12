/**
 * @vitest-environment jsdom
 *
 * anchor: 분할로 취득한 주식의 1주당 취득가액(소득세법 시행령 §163①5호 · 집행기준 97-163-9) — ⑤ 카드 · ⑥ 사이드바·미리보기 · ⑦ 결과 카드
 * 계획서: docs/00-pm/stock-acq-cost-97-163.plan.md §2-4·§2-5
 *
 * C 카드 노출·토글·칸 순서 · P 산출 미리보기(사례 7,800) · L lot 카드 · S 사이드바 · V 미리보기(lot) · R 결과 카드 · M Step1 이관 · H hint · K 자본조정 비율 칸(건 1 · Q-7)
 */
import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { SplitAcquisitionCostCard } from "@/components/calc/stock-transfer/SplitAcquisitionCostCard";
import { AcquisitionLotCard } from "@/components/calc/stock-transfer/AcquisitionLotCard";
import { AcquisitionLotsMatrix } from "@/components/calc/stock-transfer/AcquisitionLotsMatrix";
import { SplitLotsBlock } from "@/components/calc/stock-transfer/SplitLotsBlock";
import { StockSidebar } from "@/components/calc/stock-transfer/StockSidebar";
import { StockSplitAcquisitionResultCard } from "@/components/calc/results/StockSplitAcquisitionResultCard";
import { CapitalAdjustmentsBlock } from "@/components/calc/stock-transfer/CapitalAdjustmentsBlock";
import { createEmptyAcquisitionLot, createInitialStockFormData, useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import type { AcquisitionLotForm, StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { previewSplitAllocation } from "@/lib/calc/stock-split-preview";
import { buildSplitAcquisitionDetail } from "@/lib/tax-engine/stock-transfer/stock-split-acquisition";

afterEach(cleanup);

const CASE = {
  splitAcqPreSplitTotalCost: "13000000000",
  splitAcqPreSplitShares: "5000000",
  splitAcqReducedShares: "3000000",
  splitAcqDeliveredShares: "1000000",
} as const;

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "B법인",
    marketType: "unlisted",
    acquisitionCause: "merger_split",
    acquisitionDate: "2002-01-01",
    preMergerAcquisitionDate: "2000-01-01",
    transferDate: "2025-07-01",
    shareCount: "1000000",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "per_share",
    ...o,
  };
}

function Harness({ initial }: { initial: StockTransferFormData }) {
  const [f, setF] = useState(initial);
  return <SplitAcquisitionCostCard form={f} onChange={(p) => setF((prev) => ({ ...prev, ...p }))} />;
}

const toggle = () => within(screen.getByTestId("split-acq-toggle")).getByRole("switch");

describe("C 카드 노출·토글", () => {
  it("C-1 합병·분할 + 실가 단건 — 토글이 보이고 기본 OFF, 칸은 닫혀 있다", () => {
    render(<Harness initial={form()} />);
    expect(screen.getByTestId("split-acq-toggle")).toBeTruthy();
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByTestId("split-acq-body")).toBeNull();
    // OFF 설명에 범위 안내(합병·물적분할은 대상 아님)
    expect(screen.getByTestId("split-acq-toggle").textContent).toContain("합병(소령 §163①4호)·물적분할은 이 계산 대상이 아닙니다");
  });

  it("C-2 취득원인이 매매면 카드가 없다 · 환산 모드·일자별 다건·국외주식도 없다(술어 공유)", () => {
    const { rerender } = render(<Harness initial={form({ acquisitionCause: "purchase" })} />);
    expect(screen.queryByTestId("split-acq-toggle")).toBeNull();
    rerender(<Harness initial={form({ acquisitionMode: "estimated" })} />);
    expect(screen.queryByTestId("split-acq-toggle")).toBeNull();
    rerender(<Harness initial={form({ acquisitionActualInputMode: "lots" })} />);
    expect(screen.queryByTestId("split-acq-toggle")).toBeNull();
    rerender(<Harness initial={form({ marketType: "foreign_stock" })} />);
    expect(screen.queryByTestId("split-acq-toggle")).toBeNull();
  });

  it("C-3 토글 ON — 집행기준 산식 순서로 칸이 열린다(빈칸 시작·자동 채움 없음)", () => {
    render(<Harness initial={form()} />);
    fireEvent.click(toggle());
    const body = screen.getByTestId("split-acq-body");
    const order = ["pre-split-cost", "pre-split-shares", "reduced-shares", "deemed-dividend", "cash-received", "delivered-shares"].map((k) =>
      screen.getByTestId(`split-acq-${k}`),
    );
    order.forEach((el) => expect((el as HTMLInputElement).value).toBe(""));
    // DOM 순서 = 산식 순서
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // 범위 안내 — 합병·물적분할·존속법인 주식은 대상 아님(수치 없음)
    expect(within(body).getByTestId("split-acq-scope-notice").textContent).toContain("존속하는 분할법인 주식의 취득가액은 이 계산 대상이 아닙니다");
    // 선택 두 칸은 빈칸 = 0 안내
    expect(body.textContent).toContain("없으면 비워두세요");
  });
});

describe("P 산출 미리보기", () => {
  it("P-1 필수 4종 미입력 — 산출 대기 안내(0·추정값 없음)", () => {
    render(<Harness initial={form({ splitAcqOn: true })} />);
    expect(screen.getByTestId("split-acq-preview-pending")).toBeTruthy();
    expect(screen.queryByTestId("split-acq-preview-per-share")).toBeNull();
  });

  it("P-2 집행기준 사례 — 1주당 7,800 · 감소분 취득비용 7,800,000,000 · 끝수 문구 없음", () => {
    render(<Harness initial={form({ splitAcqOn: true, ...CASE })} />);
    const per = screen.getByTestId("split-acq-preview-per-share");
    expect(per.textContent).toContain("1주당 취득가액");
    expect(per.textContent).toContain("7,800");
    expect(screen.getByTestId("split-acq-preview-reduced-cost").textContent).toContain("7,800,000,000");
    expect(screen.queryByTestId("split-acq-preview-remainder")).toBeNull();
    // 한국어 풀어쓰기 — 변수 약어·floor·「원」 접미 없음
    const text = screen.getByTestId("split-acq-preview").textContent ?? "";
    expect(text).toContain("분할 전 주식 취득비용");
    expect(text).not.toMatch(/floor|P_|Sum_/);
    expect(text).not.toMatch(/\d원/);
  });

  it("P-3 의제배당 가산·교부금 차감 반영 — (7,800,000,000 + 1,200,000,000 − 300,000,000) ÷ 1,000,000 = 8,700", () => {
    render(
      <Harness
        initial={form({ splitAcqOn: true, ...CASE, splitAcqDeemedDividendAmount: "1200000000", splitAcqCashReceived: "300000000" })}
      />,
    );
    expect(screen.getByTestId("split-acq-preview-total-cost").textContent).toContain("8,700,000,000");
    expect(screen.getByTestId("split-acq-preview-per-share").textContent).toContain("8,700");
  });

  it("P-4 끝수가 남으면 — 「끝수 처리(원 미만 절사)는 법령 근거 확인 필요」 표기", () => {
    render(
      <Harness
        initial={form({
          splitAcqOn: true,
          splitAcqPreSplitTotalCost: "1000",
          splitAcqPreSplitShares: "3",
          splitAcqReducedShares: "1",
          splitAcqDeliveredShares: "7",
        })}
      />,
    );
    expect(screen.getByTestId("split-acq-preview-remainder").textContent).toContain("끝수 처리(원 미만 절사)는 법령 근거 확인 필요");
  });

  it("P-5 감소 주식수 > 보유 주식수 — 산출하지 않고 사유를 보인다(⑧과 같은 판정)", () => {
    render(<Harness initial={form({ splitAcqOn: true, ...CASE, splitAcqReducedShares: "6000000" })} />);
    expect(screen.queryByTestId("split-acq-preview-per-share")).toBeNull();
    expect(screen.getByTestId("split-acq-issue").textContent).toContain("넘을 수 없습니다");
  });
});

function lotForm(o: Partial<AcquisitionLotForm> = {}): AcquisitionLotForm {
  return {
    ...createEmptyAcquisitionLot(),
    id: "a",
    acquisitionDate: "2002-01-01",
    shareCount: "1000000",
    acquisitionCause: "merger_split",
    preMergerAcquisitionDate: "2000-01-01",
    ...o,
  };
}

function LotHarness({ initialForm, initialLot }: { initialForm: StockTransferFormData; initialLot: AcquisitionLotForm }) {
  const [l, setL] = useState(initialLot);
  return (
    <AcquisitionLotCard
      lot={l}
      idx={0}
      onUpdate={(p) => setL((prev) => ({ ...prev, ...p }))}
      onDelete={() => {}}
      radioNamePrefix="t"
      fbForm={{ ...initialForm, acquisitionLots: [l] }}
    />
  );
}

describe("L lot 카드", () => {
  const lotsOnly = () => form({ acquisitionActualInputMode: "lots", acquisitionCause: "purchase" });

  it("L-1 합병·분할 lot — 토글이 보이고 OFF면 단가 칸은 평소처럼 입력 가능(hint는 합병·분할 공용 인용)", () => {
    render(<LotHarness initialForm={lotsOnly()} initialLot={lotForm()} />);
    expect(screen.getByTestId("split-acq-lot-0-toggle")).toBeTruthy();
    expect(screen.getByText(/합병·분할로 취득한 주식의 1주당 취득원가 \(원\) — 소령 §163①4·5호/)).toBeTruthy();
  });

  it("L-2 매매 lot에는 카드가 없다", () => {
    render(<LotHarness initialForm={lotsOnly()} initialLot={lotForm({ acquisitionCause: "purchase" })} />);
    expect(screen.queryByTestId("split-acq-lot-0-toggle")).toBeNull();
  });

  it("L-3 토글 ON — 단가 칸은 읽기 전용 자동 산출(7,800)·미완결이면 빈칸", () => {
    const { unmount } = render(<LotHarness initialForm={lotsOnly()} initialLot={lotForm({ splitAcqOn: true })} />);
    const auto = screen.getByTestId("lot-0-per-share-auto") as HTMLInputElement;
    expect(auto.disabled).toBe(true);
    expect(auto.value).toBe("");
    unmount();
    render(<LotHarness initialForm={lotsOnly()} initialLot={lotForm({ splitAcqOn: true, ...CASE })} />);
    expect((screen.getByTestId("lot-0-per-share-auto") as HTMLInputElement).value).toBe("7,800");
    expect(screen.getByTestId("split-acq-lot-0-preview-per-share").textContent).toContain("7,800");
  });

  it("L-4 lot 주식수 > 교부받은 주식수 — 경고(⑧이 막는 조건과 같다) · 잔량 lot(≤ 교부)은 경고 없음", () => {
    const { unmount } = render(
      <LotHarness initialForm={lotsOnly()} initialLot={lotForm({ splitAcqOn: true, ...CASE, shareCount: "1100000" })} />,
    );
    expect(screen.getByText(/교부받은 주식수\(1,000,000\)보다 많이 보유할 수 없습니다/)).toBeTruthy();
    unmount();
    render(<LotHarness initialForm={lotsOnly()} initialLot={lotForm({ splitAcqOn: true, ...CASE, shareCount: "900000" })} />);
    expect(screen.queryByText(/보다 많이 보유할 수 없습니다/)).toBeNull();
  });

  it("L-6 모드 토글(분할 취득 카드)이 영향받는 1주당 단가 칸보다 앞에 있다", () => {
    render(<LotHarness initialForm={lotsOnly()} initialLot={lotForm({ splitAcqOn: true, ...CASE })} />);
    const toggleEl = screen.getByTestId("split-acq-lot-0-toggle");
    const perShare = screen.getByTestId("lot-0-per-share-auto");
    expect(toggleEl.compareDocumentPosition(perShare) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("L-5 분할 양도(lotsMode=split)의 lot도 같은 카드", () => {
    render(<LotHarness initialForm={form({ lotsMode: "split", acquisitionCause: "purchase" })} initialLot={lotForm()} />);
    expect(screen.getByTestId("split-acq-lot-0-toggle")).toBeTruthy();
  });
});

describe("W lot 합계 가중평균 단가 — 분할 취득 lot은 산출값(폼 단가 칸 잔존값 아님)", () => {
  const splitLot = lotForm({ splitAcqOn: true, ...CASE, perShareAcquisitionPrice: "5000" }); // 5,000은 잔존값(inert)

  it("W-1 AcquisitionLotsMatrix — 참고용 평균단가 = 7,800", () => {
    const f = form({ acquisitionActualInputMode: "lots", acquisitionLots: [splitLot] });
    render(
      <AcquisitionLotsMatrix
        lots={f.acquisitionLots}
        onChange={() => {}}
        costAllocationMethod="fifo"
        onCostMethodChange={() => {}}
        specificMatchings={[]}
        onMatchingsChange={() => {}}
        transferShareCount={1_000_000}
        form={f}
      />,
    );
    expect(screen.getByText(/참고용 평균단가/).textContent).toContain("7,800");
    expect(screen.getByText(/참고용 평균단가/).textContent).not.toContain("5,000");
  });

  it("W-2 SplitLotsBlock(이동평균) — 가중평균 단가 = 7,800원", () => {
    const f = form({ lotsMode: "split", costAllocationMethod: "moving_avg", acquisitionLots: [splitLot], transferLots: [] });
    render(<SplitLotsBlock form={f} onChange={() => {}} />);
    expect(screen.getByText(/가중평균 단가:/).textContent).toContain("7,800");
  });

  it("W-3 대조 — 토글 OFF lot은 폼 단가 칸(5,000)을 그대로 쓴다", () => {
    const f = form({ lotsMode: "split", costAllocationMethod: "moving_avg", acquisitionLots: [{ ...splitLot, splitAcqOn: false }], transferLots: [] });
    render(<SplitLotsBlock form={f} onChange={() => {}} />);
    expect(screen.getByText(/가중평균 단가:/).textContent).toContain("5,000");
  });
});

describe("S 사이드바(단건)", () => {
  const sidebar = (f: StockTransferFormData) => {
    useStockTransferStore.setState({ formData: f, result: null });
    return render(<StockSidebar currentStep={1} onStepClick={() => {}} />);
  };

  it("S-1 토글 ON — 취득가액 = 산출 1주당 7,800 × 양도 주식수 1,000,000 (입력 칸 잔존값 50,000이 아니다)", () => {
    sidebar(form({ splitAcqOn: true, ...CASE, perShareAcquisitionPrice: "50000" }));
    expect(screen.getByText("7,800,000,000")).toBeTruthy();
    expect(screen.queryByText("50,000,000,000")).toBeNull();
  });

  it("S-2 토글 ON·필수 미완결 — 행을 생략한다(잔존 1주당 칸으로 떨어뜨리지 않는다)", () => {
    sidebar(form({ splitAcqOn: true, perShareAcquisitionPrice: "50000" }));
    expect(screen.queryByText("50,000,000,000")).toBeNull();
    expect(screen.queryByText("취득가액")).toBeNull();
  });

  it("S-3 토글 OFF — 종전대로 1주당 × 주식수", () => {
    sidebar(form({ splitAcqOn: false, perShareAcquisitionPrice: "50000" }));
    expect(screen.getByText("50,000,000,000")).toBeTruthy();
  });
});

describe("V lot 미리보기(⑥ previewSplitAllocation)", () => {
  const lotsForm = (l: AcquisitionLotForm) =>
    form({
      acquisitionActualInputMode: "lots",
      acquisitionCause: "purchase",
      costAllocationMethod: "fifo",
      perShareTransferPrice: "20000",
      transferActualInputMode: "per_share",
      acquisitionLots: [l],
    });

  it("V-1 분할 취득 lot — 입력 단가 칸이 비어도 산출값으로 매칭 취득가액 7,800,000,000", () => {
    const d = previewSplitAllocation(lotsForm(lotForm({ splitAcqOn: true, ...CASE, perShareAcquisitionPrice: "" })));
    expect(d?.totalAcquisitionPrice).toBe(7_800_000_000);
  });

  it("V-2 토글 OFF·단가 미입력 — 미리보기 없음(null)", () => {
    expect(previewSplitAllocation(lotsForm(lotForm({ splitAcqOn: false, ...CASE, perShareAcquisitionPrice: "" })))).toBeNull();
  });

  it("V-3 토글 ON·산출 불가(필수 미입력) — null(0원·부분 합계 없음)", () => {
    expect(previewSplitAllocation(lotsForm(lotForm({ splitAcqOn: true, perShareAcquisitionPrice: "5000" })))).toBeNull();
  });
});

describe("R 결과 카드", () => {
  const detail = buildSplitAcquisitionDetail({
    preSplitTotalCost: 13_000_000_000,
    preSplitShares: 5_000_000,
    reducedShares: 3_000_000,
    deliveredShares: 1_000_000,
    deemedDividendAmount: 1_200_000_000,
    cashReceived: 300_000_000,
  });

  it("R-1 echo 없으면 렌더하지 않는다", () => {
    const { container } = render(<StockSplitAcquisitionResultCard result={{}} />);
    expect(container.firstChild).toBeNull();
  });

  it("R-2 단건 echo — 한국어 풀어쓰기 산식 + 각 값 인라인(1주당 8,700)", () => {
    render(<StockSplitAcquisitionResultCard result={{ splitAcquisitionDetail: detail }} />);
    const card = screen.getByTestId("split-acq-result-card");
    expect(screen.getByTestId("split-acq-result-per-share").textContent).toContain("8,700");
    expect(screen.getByTestId("split-acq-result-reduced-cost").textContent).toContain("13,000,000,000");
    expect(screen.getByTestId("split-acq-result-total-cost").textContent).toContain("과세된 의제배당액 1,200,000,000");
    expect(screen.getByTestId("split-acq-result-total-cost").textContent).toContain("수령한 교부금 300,000,000");
    expect(card.textContent).not.toMatch(/floor|\d원/);
    // 금액 칸은 고정폭·우측 정렬
    expect(screen.getByTestId("split-acq-result-per-share").querySelector(".font-mono.tabular-nums")).toBeTruthy();
    // 끝수 없으면 끝수 문구 없음
    expect(screen.queryByTestId("split-acq-result-remainder")).toBeNull();
  });

  it("R-3 lot echo — lot마다 산식, hasRemainder면 끝수 확인 필요 표기", () => {
    const d2 = { ...buildSplitAcquisitionDetail({ preSplitTotalCost: 1000, preSplitShares: 3, reducedShares: 1, deliveredShares: 7 }), lotId: "b" };
    render(<StockSplitAcquisitionResultCard result={{ lotSplitAcquisitionDetails: [{ ...detail, lotId: "a" }, d2] }} />);
    expect(screen.getByTestId("split-acq-result-lot-0-per-share").textContent).toContain("8,700");
    expect(screen.getByTestId("split-acq-result-lot-1-remainder").textContent).toContain("법령 근거 확인 필요");
    expect(screen.queryByTestId("split-acq-result-lot-0-remainder")).toBeNull();
  });

  it("R-4 lot echo 번호 = 입력 lot 순번(lotIndex) — 두 번째 lot만 켠 경우 「매수 #2」", () => {
    render(<StockSplitAcquisitionResultCard result={{ lotSplitAcquisitionDetails: [{ ...detail, lotId: "b", lotIndex: 1 }] }} />);
    const block = screen.getByTestId("split-acq-result-lot-0");
    expect(block.textContent).toContain("매수 #2");
    expect(block.textContent).not.toContain("매수 #1");
  });
});

describe("K 자본조정 비율 칸(건 1 · Q-7)", () => {
  const block = (o: Partial<StockTransferFormData>, type = "bonus_capital_reserve") =>
    render(
      <CapitalAdjustmentsBlock
        form={form({ capitalAdjustments: [{ type: type as never, eventDate: "2022-01-01", ratio: "", notes: "" }], ...o })}
        onChange={() => {}}
      />,
    );

  it("K-1 FieldCard 화 — data-field 앵커·유형별 hint(숫자 예시 없음)", () => {
    const { container } = block({});
    const fc = container.querySelector('[data-field="capitalAdjustments[0].ratio"]');
    expect(fc).toBeTruthy();
    expect(fc?.textContent).toContain("보유 1주당 배정받은 신주 주식수");
    expect((fc?.textContent ?? "").replace("1주당", "")).not.toMatch(/\d/); // 숫자 예시 금지(「1주당」의 1 제외)
  });

  it("K-2 단건 모드 — 「표시 전용 — 세액에 영향 없음」", () => {
    const { container } = block({});
    expect(container.querySelector('[data-field="capitalAdjustments[0].ratio"]')?.textContent).toContain("표시 전용 — 세액에 영향 없음");
  });

  it("K-3 lot 모드(일자별 다건) — 세액에 반영되므로 그 문구를 넣지 않는다", () => {
    const { container } = block({ acquisitionActualInputMode: "lots" });
    expect(container.querySelector('[data-field="capitalAdjustments[0].ratio"]')?.textContent).not.toContain("표시 전용");
  });

  it("K-4 감자 유형 hint — 감소 주식수를 감자 전 주식수로 나눈 값", () => {
    const { container } = block({}, "reduction_proportional");
    expect(container.querySelector('[data-field="capitalAdjustments[0].ratio"]')?.textContent).toContain("감소한 주식수를 감자 전 주식수로 나눈 값");
  });

  it("K-5 E2E 셀렉터 호환 — `div:has(> label:has-text('비율')) input`에 해당하는 구조(라벨이 카드 루트의 직계 자식)", () => {
    const { container } = block({});
    const label = Array.from(container.querySelectorAll("label")).find((l) => l.textContent?.trim() === "비율");
    expect(label?.parentElement?.getAttribute("data-slot")).toBe("field-card");
    expect(label?.parentElement?.querySelector('input[type="text"]')).toBeTruthy();
  });
});

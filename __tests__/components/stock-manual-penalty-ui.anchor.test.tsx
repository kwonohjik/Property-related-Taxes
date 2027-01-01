/**
 * @vitest-environment jsdom
 *
 * 가산세 직접 입력(Q-12) · 신고 전체 맞춤(ST-55) — ⑤⑥⑦ 화면
 *
 * 설계 `docs/02-design/features/stock-review-high-E.ui.design.md` 3·4·6절.
 *
 * 결과는 **실제 엔진**에서 만들어 화면에 넣는다(결과 모양을 손으로 지으면 echo 누락을 못 잡는다).
 * 금액은 손계산이다 — H 산출 39,500,000 · H+H 84,375,000 · F 19,500,000 ·
 * 납부지연 10,000,000 × 122일 × 10만분의 22 = 268,400.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { Step3 } from "@/app/calc/stock-transfer-tax/steps/Step3";
import { StockTransferPenaltySection } from "@/components/calc/results/StockTransferPenaltySection";
import { ForeignStockResultCard } from "@/components/calc/results/ForeignStockResultCard";
import { StockAggregateSummaryCard } from "@/components/calc/results/StockAggregateSummaryCard";
import { DeterminedTaxRows } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { StockSidebar } from "@/components/calc/stock-transfer/StockSidebar";
import { StockFilingUnitNotice } from "@/components/calc/stock-transfer/StockFilingUnitNotice";
import { buildRows, deriveColumns } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import {
  calculateStockTransferTax,
  calculateStockTransferTaxAggregate,
} from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateForeignStockTax } from "@/lib/tax-engine/stock-transfer/foreign-stock";
import { createInitialStockFormData, useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import { reconcileStockFilingUnit } from "@/lib/stores/calc-wizard-stock-filing-unit";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { dom, fx, UNPAID } from "../tax-engine/stock-transfer/_helpers/filing-unit-inputs";

afterEach(cleanup);

const under = { filingViolation: "under_report" as const };

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return { ...createInitialStockFormData(), marketType: "kospi", transferDate: "2026-02-20", ...o };
}

// 스위치의 접근성 이름은 감싼 <label>의 글 전체(제목 + 설명)라 정규식으로 찾는다
const filingSwitch = () => screen.queryByRole("switch", { name: /신고불성실가산세 직접 입력/ });
const lateSwitch = () => screen.queryByRole("switch", { name: /납부지연가산세 직접 입력/ });

describe("⑤ 3단계 토글·안내", () => {
  it("MP-UI-1 신고불성실 토글은 위반 선언 때만, 납부지연 토글은 세 축 모두", () => {
    for (const v of ["none", "under_report", "non_report"] as const) {
      cleanup();
      render(<Step3 form={form({ filingViolation: v })} onChange={() => {}} />);
      expect(filingSwitch() !== null).toBe(v !== "none");
      expect(lateSwitch()).not.toBeNull();
      expect(screen.getByText(/신고서 한 장에 한 번 계산합니다/)).toBeTruthy();
    }
  });

  it("MP-UI-2 토글은 폼 값만 바꾼다", () => {
    const onChange = vi.fn();
    render(<Step3 form={form(under)} onChange={onChange} />);
    fireEvent.click(filingSwitch()!);
    expect(onChange).toHaveBeenCalledWith({ filingPenaltyManual: true });
    fireEvent.click(lateSwitch()!);
    expect(onChange).toHaveBeenCalledWith({ latePaymentPenaltyManual: true });
  });

  it("MP-UI-3 켜면 금액 칸 — 0도 보이고 입력이 폼 키로 간다. 무신고만 감면 안내가 붙는다", () => {
    const onChange = vi.fn();
    render(
      <Step3
        form={form({ ...under, filingPenaltyManual: true, filingPenaltyManualAmount: "0" })}
        onChange={onChange}
      />,
    );
    const input = screen.getByRole("textbox", { name: "신고불성실가산세 (직접 입력)" }) as HTMLInputElement;
    expect(input.value).toBe("0");
    fireEvent.change(input, { target: { value: "2000000" } });
    expect(onChange).toHaveBeenCalledWith({ filingPenaltyManualAmount: "2000000" });
    expect(screen.queryByText(/감면한 뒤의 금액을 적으세요/)).toBeNull();

    cleanup();
    render(
      <Step3
        form={form({ filingViolation: "non_report", filingPenaltyManual: true })}
        onChange={() => {}}
      />,
    );
    expect(screen.getByText(/감면한 뒤의 금액을 적으세요/)).toBeTruthy();
  });

  it("MP-UI-3b 종목마다 감면율이 갈리는 기한 후 신고 — 안내 카드와 직접 입력 토글이 함께 보인다 (Q-22)", () => {
    const late = (transferDate: string, filingDate: string) =>
      form({ filingViolation: "non_report", transferDate, filingDate });
    // 2026-02-20 → 기한 2026-08-31(6개월 초과, 0%) · 2026-07-10 → 2027-03-02(3~6개월, 20%)
    render(
      <Step3 form={late("2026-07-10", "2027-07-01")} savedItems={[late("2026-02-20", "2027-07-01")]} onChange={() => {}} />,
    );
    expect(screen.getByTestId("stock-late-filing-split-card").textContent).toContain("가장 낮은 감면율");
    expect(filingSwitch()).not.toBeNull();
    cleanup();
    // 같은 기한 · 한 종목 · 과소신고면 안내가 없다
    render(
      <Step3 form={late("2026-03-10", "2027-07-01")} savedItems={[late("2026-02-20", "2027-07-01")]} onChange={() => {}} />,
    );
    expect(screen.queryByTestId("stock-late-filing-split-card")).toBeNull();
    cleanup();
    render(<Step3 form={late("2026-07-10", "2027-07-01")} onChange={() => {}} />);
    expect(screen.queryByTestId("stock-late-filing-split-card")).toBeNull();
    cleanup();
    render(
      <Step3
        form={{ ...late("2026-07-10", "2027-07-01"), ...under }}
        savedItems={[{ ...late("2026-02-20", "2027-07-01"), ...under }]}
        onChange={() => {}}
      />,
    );
    expect(screen.queryByTestId("stock-late-filing-split-card")).toBeNull();
  });

  it("MP-UI-4 「해당 없음」을 고르면 신고불성실 직접 입력만 비운다", () => {
    const onChange = vi.fn();
    render(<Step3 form={form({ ...under, latePaymentPenaltyManual: true })} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: /해당 없음 \(정상 신고\)/ }));
    const patch = onChange.mock.calls[0][0];
    expect(patch).toMatchObject({ filingViolation: "none", filingPenaltyManual: false, filingPenaltyManualAmount: "" });
    expect(patch).not.toHaveProperty("latePaymentPenaltyManual");
  });
});

describe("⑦ 단건 결과 카드", () => {
  const section = (r: ReturnType<typeof calculateStockTransferTax>, violation: "none" | "under_report") =>
    render(<StockTransferPenaltySection result={r} filingViolation={violation} />);

  it("MP-UI-5 직접 1,234,567 → 적용 1,234,560, 산식은 「자동 계산한 금액」 아래에만", () => {
    section(calculateStockTransferTax(dom({ ...under, manualFilingPenalty: 1_234_567 })), "under_report");
    const row = screen.getByTestId("stock-penalty-manual-filing");
    expect(within(row).getByText("직접 입력")).toBeTruthy();
    expect(within(row).getByText("1,234,560")).toBeTruthy();
    const auto = within(row).getByTestId("stock-penalty-auto-filing");
    expect(auto.textContent).toContain("자동 계산한 금액 3,950,000 (적용하지 않음)");
    expect(auto.textContent).toContain("기준금액 39,500,000 × 10%");
    expect(screen.getAllByText(/기준금액 39,500,000/)).toHaveLength(1);
    expect(screen.getByText(/직접 입력한 금액을 적용했습니다/)).toBeTruthy();
    expect(screen.queryByText(/현재 적용된 분기/)).toBeNull();
  });

  it("MP-UI-6 0을 적용해도 카드가 뜬다", () => {
    section(calculateStockTransferTax(dom({ ...under, manualFilingPenalty: 0 })), "under_report");
    expect(within(screen.getByTestId("stock-penalty-manual-filing")).getByText("0")).toBeTruthy();
    expect(screen.getByTestId("stock-penalty-auto-filing").textContent).toContain("3,950,000");
  });

  it("MP-UI-7 미납세액 없이 납부지연 직접 입력 — 계산하지 않았다고 적는다", () => {
    section(calculateStockTransferTax(dom({ manualLatePaymentPenalty: 300_000 })), "none");
    const row = screen.getByTestId("stock-penalty-manual-late");
    expect(within(row).getByText("300,000")).toBeTruthy();
    expect(screen.getByTestId("stock-penalty-auto-late").textContent).toBe(
      "자동 계산 입력이 없어 계산하지 않았습니다",
    );
    expect(screen.queryByTestId("stock-penalty-manual-filing")).toBeNull();
  });

  it("MP-UI-8 「핵심 결과」 행 — 직접 입력이면 0이어도 남는다", () => {
    render(
      <DeterminedTaxRows foreignCredit={0} electronicFilingCredit={0} penalty={0} manualPenalty finalTax={39_500_000} />,
    );
    expect(screen.getByText("＋ 가산세 (직접 입력 포함)")).toBeTruthy();
  });
});

describe("⑦ 국외·합산 결과 카드", () => {
  it("MP-UI-9 국외 직접 1,000,000 · 납부지연 직접 500,000", () => {
    render(
      <ForeignStockResultCard
        result={calculateForeignStockTax(
          fx(100_000_000, { ...under, manualFilingPenalty: 1_000_000, manualLatePaymentPenalty: 500_000 }),
        )}
      />,
    );
    const filing = screen.getByTestId("stock-penalty-manual-filing");
    expect(within(filing).getByText("1,000,000")).toBeTruthy();
    expect(screen.getByTestId("stock-penalty-auto-filing").textContent).toContain("자동 계산한 금액 1,950,000");
    expect(within(screen.getByTestId("stock-penalty-manual-late")).getByText("500,000")).toBeTruthy();
    // 19,500,000 + 1,000,000 + 500,000
    expect(screen.getByText("21,000,000")).toBeTruthy();
  });

  it("MP-UI-10 납세의무 없음 화면에도 미반영 고지가 보인다", () => {
    render(
      <ForeignStockResultCard
        result={calculateForeignStockTax(
          fx(100_000_000, { yearsResidentInKorea: 3, manualLatePaymentPenalty: 500_000 }),
        )}
      />,
    );
    expect(screen.getByText("납세의무 대상이 아니어서 직접 입력한 가산세를 반영하지 않았습니다")).toBeTruthy();
  });

  // M4 — 과소 + 당초 60,000,000 + 미납: 자동 (84,375,000 − 60,000,000) × 10% = 2,437,500
  const m4 = () => {
    const item = dom({
      ...under,
      ...UNPAID,
      originalFiledTax: 60_000_000,
      manualFilingPenalty: 2_000_000,
    });
    return calculateStockTransferTaxAggregate([item, item]);
  };

  it("MP-UI-11 합산 — 적용 2,000,000 · 자동 2,437,500 · 납부지연 268,400 · 결정 86,643,400", () => {
    render(<StockAggregateSummaryCard aggregate={m4()} names={["가", "나"]} />);
    const filing = screen.getByTestId("stock-penalty-manual-filing");
    expect(within(filing).getByText("2,000,000원")).toBeTruthy();
    expect(screen.getByTestId("stock-penalty-auto-filing").textContent).toContain("자동 계산한 금액 2,437,500");
    expect(screen.queryByTestId("stock-penalty-manual-late")).toBeNull();
    expect(screen.getByText("268,400원")).toBeTruthy();
    expect(screen.getByTestId("stock-aggregate-total-final-tax").textContent).toBe("86,643,400원");
  });

  it("MP-UI-12 신고서 26·27행 — 합계 열은 적용 금액, 주석은 조문 대신 자동 금액", () => {
    const agg = m4();
    const meta = { items: agg.items, aggregated: agg };
    const result = agg.items[agg.items.length - 1];
    const rows = buildRows(result, deriveColumns(result, meta).columns, meta);
    const r26 = rows.find((r) => r.label === "26. 신고불성실 가산세")!;
    const r27 = rows.find((r) => r.label === "27. 납부지연 가산세")!;
    expect(r26.values.total).toBe(2_000_000);
    expect(r26.values.stock0).toBeNull();
    expect(r26.labelNote).toBe("직접 입력한 금액 (자동 계산한 금액 2,437,500)");
    expect(r27.values.total).toBe(268_400);
    expect(r27.labelNote).toBe("국세기본법 §47조의4");
  });

  it("MP-UI-13 신고서 단건 직접 0은 빈칸이 아니라 0", () => {
    const result = calculateStockTransferTax(
      dom({ ...under, manualFilingPenalty: 0, manualLatePaymentPenalty: 0 }),
    );
    const rows = buildRows(result, deriveColumns(result).columns);
    const r26 = rows.find((r) => r.label === "26. 신고불성실 가산세")!;
    const r27 = rows.find((r) => r.label === "27. 납부지연 가산세")!;
    expect([r26.values.total, r27.values.total]).toEqual([0, 0]);
    expect(r26.labelNote).toBe("직접 입력한 금액 (자동 계산한 금액 3,950,000)");
    expect(r27.labelNote).toBe("직접 입력한 금액 (자동 계산 입력 없음)");
  });
});

describe("⑥ 사이드바", () => {
  it("MP-UI-14 직접 입력이 있으면 라벨에 적고 적용 금액을 보인다", () => {
    useStockTransferStore.setState({
      formData: form(),
      savedItems: [],
      result: calculateStockTransferTax(dom({ ...under, manualFilingPenalty: 2_000_000 })),
      aggregateResult: null,
    });
    render(<StockSidebar currentStep={3} onStepClick={() => {}} />);
    expect(screen.getAllByText("가산세 (직접 입력 포함)").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^2,000,000/).length).toBeGreaterThan(0);
  });
});

describe("ST-55 맞춤 안내 카드", () => {
  it("MP-UI-15 적용한 값·쓰지 않는 값을 보이고 「확인」이 닫는다", () => {
    const saved = form({ ...under, securityName: "앞종목", originalFiledTax: "50000000" });
    const editing = form({ ...under, securityName: "뒤종목", originalFiledTax: "60000000" });
    const { notice } = reconcileStockFilingUnit([saved], editing);
    const onDismiss = vi.fn();
    render(<StockFilingUnitNotice notice={notice!} onDismiss={onDismiss} />);
    const card = screen.getByTestId("stock-filing-unit-notice");
    expect(card.textContent).toContain("당초 신고세액: 60,000,000");
    expect(card.textContent).toContain("앞종목에 있던 당초 신고세액 50,000,000은 쓰지 않습니다.");
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("ST-55 새로고침", () => {
  it("MP-UI-16 rehydrate — 맞추고 안내를 저장하며, 확인하면 지운다", async () => {
    const store = () => useStockTransferStore.getState();
    const a = form({ ...under, unpaidTax: "10000000", paymentDeadline: "2027-05-31", actualPaymentDate: "2027-09-30" });
    store().reset();
    sessionStorage.setItem(
      "stock-transfer-tax-wizard",
      JSON.stringify({ state: { formData: a, savedItems: [form({ securityName: "비" })] }, version: 0 }),
    );
    await useStockTransferStore.persist.rehydrate();
    expect(store().savedItems[0]).toMatchObject({ filingViolation: "under_report", unpaidTax: "10000000" });
    expect(store().filingUnitNotice?.adopted.length).toBeGreaterThan(0);
    // 다시 읽어도(이미 같은 값) 안내는 남는다
    await useStockTransferStore.persist.rehydrate();
    expect(store().filingUnitNotice).not.toBeNull();
    store().dismissFilingUnitNotice();
    expect(store().filingUnitNotice).toBeNull();
    store().reset();
  });
});

/**
 * @vitest-environment jsdom
 *
 * ST-56 · ST-57 화면 배선 — 합산 진입 안내 카드 · 신고 단위 «기한 내 무신고» 차단 · 신고서 26행.
 *
 * 설계: docs/02-design/features/stock-review-high-C.ui.design.md 2.4 · 3.5 · 3.6
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import StockTransferTaxCalculator from "@/app/calc/stock-transfer-tax/StockTransferTaxCalculator";
import { useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { buildRows, deriveColumns } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { domForm, postStock } from "../calc/_helpers/stock-late-filing-forms";

// 마법사 머리글의 홈 버튼이 app router를 요구한다
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

beforeEach(() => {
  // 결과 단계의 자동 계산은 이 파일의 관심이 아니다 — 응답을 주지 않아 이력 저장까지 가지 않게 한다
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  vi.stubGlobal("scrollTo", () => {});
  useStockTransferStore.getState().reset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const seed = (s: {
  formData: StockTransferFormData;
  savedItems?: StockTransferFormData[];
  currentStep?: number;
  aggregateEntryNotice?: { clearedFrom: string[] } | null;
}) => useStockTransferStore.setState({ savedItems: [], ...s });

describe("ST-56 — 합산 진입 안내 카드", () => {
  const NOTICE = "stock-aggregate-entry-notice";

  it("입력 단계에서 비운 종목명을 알리고, 결과 단계와 초기화 뒤에는 없다", () => {
    seed({ formData: domForm(), aggregateEntryNotice: { clearedFrom: ["갑", "을"] }, currentStep: 0 });
    render(<StockTransferTaxCalculator />);
    expect(screen.getByTestId(NOTICE).textContent).toContain("신고일과 가산세 칸을 비웠습니다");
    expect(screen.getByTestId(NOTICE).textContent).toContain("가산세 입력을 비운 종목: 갑, 을");
    cleanup();

    useStockTransferStore.getState().reset();
    render(<StockTransferTaxCalculator />);
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });

  it("비운 종목이 없으면 종목명 줄은 없다", () => {
    seed({ formData: domForm(), aggregateEntryNotice: { clearedFrom: [] }, currentStep: 2 });
    render(<StockTransferTaxCalculator />);
    expect(screen.getByTestId(NOTICE).textContent).not.toContain("비운 종목");
  });
});

describe("ST-57 N-15 — 3단계 차단은 신고 단위", () => {
  /** 2026-07-10 양도 → 예정기한 2027-02-28(일)·3.1.(공휴일) → 3.2. 신고일 2026-09-01은 기한 이내 */
  const editor = () => domForm({ transferDate: "2026-07-10" });
  const next = () => fireEvent.click(screen.getByRole("button", { name: "결과 보기" }));

  it("편집 중 종목만 있으면 막는다", () => {
    seed({ formData: editor(), currentStep: 2 });
    render(<StockTransferTaxCalculator />);
    next();
    expect(screen.getByRole("alert").textContent).toContain("법정신고기한(2027-03-02)");
    expect(useStockTransferStore.getState().currentStep).toBe(2);
  });

  it("앞 종목의 기한(2026-08-31)이 지났으면 같은 편집 종목이 통과한다", async () => {
    seed({ formData: editor(), savedItems: [domForm()], currentStep: 2 });
    render(<StockTransferTaxCalculator />);
    expect(screen.queryByText(/법정신고기한\(/)).toBeNull();
    next();
    await waitFor(() => expect(useStockTransferStore.getState().currentStep).toBe(3));
  });
});

describe("ST-57 — 신고서 26행", () => {
  const row26 = async (form: StockTransferFormData) => {
    const { json } = await postStock(buildStockTransferApiBody(form));
    const { columns } = deriveColumns(json.result);
    return buildRows(json.result, columns).find((r) => r.label === "26. 신고불성실 가산세")!;
  };

  it("금액은 감면 후, 주석에 감면율과 감면 전 금액", async () => {
    const row = await row26(domForm());
    expect(row.values.total).toBe(3_950_000);
    expect(row.labelNote).toBe(
      "국세기본법 §47조의2·§47조의3 · 기한 후 신고 감면 50% 반영 (감면 전 7,900,000)",
    );
  });

  it("감면이 없으면 주석은 조문만", async () => {
    const row = await row26(domForm({ lateFilingNotified: true }));
    expect(row.values.total).toBe(7_900_000);
    expect(row.labelNote).toBe("국세기본법 §47조의2·§47조의3");
  });

  /** H1(57-a) + H2 — 합산 산출 84,375,000 × 20% = 16,875,000, 두 종목 모두 라목 50% (2027-05-31) */
  it("다종목은 합계 열의 감면으로 주석을 만든다", async () => {
    const forms = [
      domForm({ filingDate: "2027-05-31" }),
      domForm({ filingDate: "2027-05-31", transferDate: "2026-07-10" }),
    ];
    const { json } = await postStock({ items: forms.map(buildStockTransferApiBody), deductionMode: "aggregate" });
    const aggregate = { items: json.result.items, aggregated: json.result };
    const last = json.result.items.at(-1);
    const { columns } = deriveColumns(last, aggregate);
    const row = buildRows(last, columns, aggregate).find((r) => r.label === "26. 신고불성실 가산세")!;
    expect(row.values.total).toBe(8_437_500);
    expect(row.labelNote).toContain("감면 50% 반영 (감면 전 16,875,000)");
  });
});

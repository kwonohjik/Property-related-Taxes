/**
 * 주식 리뷰 ST-56 — 이력 합산 진입이 예정신고의 가산세 선언·신고일을 비운다 (사용자 결정 Q-13).
 *
 * 국세기본법 §47의2⑤·§47의3⑥: 예정신고와 관련해 가산세가 부과되는 부분에는 확정신고의 신고불성실가산세를
 * 다시 적용하지 않는다.
 *
 * 손계산: H1·H2 각 차익 2억 → 합산 (400,000,000 − 2,500,000) = 397,500,000
 *         → 3억 × 20% + 97,500,000 × 25% = 84,375,000
 *         종전: H1의 무신고가 합계 전체에 붙어 84,375,000 × 20% = 16,875,000
 */
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { buildStockAggregateSession } from "@/lib/calc/stock-aggregate-entry";
import { callStockTransferTaxAggregateAPI } from "@/lib/calc/stock-transfer-tax-api";
import { useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { CalculationRecord } from "@/lib/storage/types";
import { domForm, routeFetch } from "./_helpers/stock-late-filing-forms";

vi.stubGlobal("fetch", routeFetch);
afterAll(() => vi.unstubAllGlobals());

function rec(id: string, form: StockTransferFormData): CalculationRecord {
  return {
    id,
    userId: "local-user",
    taxType: "stock_transfer",
    title: id,
    inputData: form as unknown as Record<string, unknown>,
    resultData: { calculatedTax: 39_500_000, localIncomeTax: 3_950_000 },
    taxLawVersion: "2026",
    linkedCalculationId: null,
    clientId: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
  } as unknown as CalculationRecord;
}

const h1 = (o: Partial<StockTransferFormData> = {}) =>
  rec("h1", domForm({ securityName: "에이", filingType: "preliminary", filingDate: "2026-09-10", ...o }));
const h2 = (o: Partial<StockTransferFormData> = {}) =>
  rec(
    "h2",
    domForm({
      securityName: "비이",
      transferDate: "2026-07-10",
      filingType: "preliminary",
      filingViolation: "none",
      filingDate: "2027-02-28",
      ...o,
    }),
  );

/** 이력 진입 → 3단계에서 확정신고일 입력(store 액션) → 합산 계산 */
async function enterAndCalculate(
  records: CalculationRecord[],
  patch: Partial<StockTransferFormData> = {},
) {
  const session = buildStockAggregateSession(records);
  useStockTransferStore.setState({ formData: session.formData, savedItems: session.savedItems });
  useStockTransferStore.getState().updateFormData({ filingDate: "2027-05-31", ...patch });
  const { formData, savedItems } = useStockTransferStore.getState();
  return { session, result: await callStockTransferTaxAggregateAPI([...savedItems, formData]) };
}

beforeEach(() => useStockTransferStore.getState().reset());

describe("ST-56 — 합산 진입 뒤 합산 확정신고의 가산세", () => {
  it("56-a H1 무신고 + H2 정상 → 가산세 0", async () => {
    const { result } = await enterAndCalculate([h1(), h2({ filingViolation: "none" })]);
    expect(result.totalCalculatedTax).toBe(84_375_000);
    expect(result.totalUnderReportPenalty).toBe(0);
    expect(result.totalFinalTax).toBe(84_375_000);
  });

  it("56-b H1 과소신고 + H2 정상 → 가산세 0", async () => {
    const { result } = await enterAndCalculate([h1({ filingViolation: "under_report" }), h2()]);
    expect(result.totalUnderReportPenalty).toBe(0);
    expect(result.totalFinalTax).toBe(84_375_000);
  });

  it("56-c 둘 다 정상 → 가산세 0", async () => {
    const { result } = await enterAndCalculate([h1({ filingViolation: "none" }), h2()]);
    expect(result.totalFinalTax).toBe(84_375_000);
  });

  it("56-d H1의 미납세액·기한 → 납부지연 0", async () => {
    const { result } = await enterAndCalculate([
      h1({ filingViolation: "none", unpaidTax: "10000000", paymentDeadline: "2026-08-31" }),
      h2(),
    ]);
    expect(result.totalLatePaymentPenalty).toBe(0);
    expect(result.totalFinalTax).toBe(84_375_000);
  });

  it("56-e 1건만 진입하면 이력 값을 그대로 둔다", () => {
    const session = buildStockAggregateSession([
      h1({ unpaidTax: "10000000", paymentDeadline: "2026-08-31" }),
    ]);
    expect(session.savedItems).toEqual([]);
    expect(session.formData.filingViolation).toBe("non_report");
    expect(session.formData.filingDate).toBe("2026-09-10");
    expect(session.formData.unpaidTax).toBe("10000000");
    expect(session.clearedFrom).toEqual([]);
  });

  it("56-f 진입 뒤 확정신고일 2027-05-31 + 무신고를 새로 고르면 50% 감면 8,437,500", async () => {
    // 16,875,000(84,375,000 × 20%) × 50% — 두 종목의 예정기한(2026-08-31 · 2027-03-02)이 모두 지났고 확정기한 이내
    const { result } = await enterAndCalculate([h1(), h2()], { filingViolation: "non_report" });
    expect(result.totalUnderReportPenalty).toBe(8_437_500);
    expect(result.totalFinalTax).toBe(92_812_500);
  });

  it("11개 가산세 칸과 신고일을 모든 종목에서 비우고, 선언이 있던 종목명을 남긴다", () => {
    const session = buildStockAggregateSession([
      h1({
        isFraudulent: true,
        isInternationalTransaction: true,
        originalFiledTax: "1",
        priorPaidTax: "2",
        interestSurcharge: "3",
        fraudulentPortion: "4",
        unpaidTax: "5",
        paymentDeadline: "2026-08-31",
        actualPaymentDate: "2026-09-30",
        lateFilingNotified: true,
      }),
      h2(),
    ]);
    for (const f of [...session.savedItems, session.formData]) {
      expect(f).toMatchObject({
        filingDate: "",
        filingViolation: "none",
        isFraudulent: false,
        isInternationalTransaction: false,
        originalFiledTax: "0",
        priorPaidTax: "0",
        interestSurcharge: "0",
        fraudulentPortion: "",
        unpaidTax: "0",
        paymentDeadline: "",
        actualPaymentDate: "",
        lateFilingNotified: false,
      });
    }
    expect(session.clearedFrom).toEqual(["에이"]);
    // 기납부 자동값은 이력의 신고일 묶음을 읽으므로 그대로다 — 마지막 신고서(H2)를 뺀 H1 산출세액
    expect(session.formData.preliminaryPaidTax).toBe("39500000");
    expect(session.formData.preliminaryPaidLocalTax).toBe("3950000");
  });
});

describe("Q-12 — 합산 진입은 직접 입력도 비운다", () => {
  it("직접 입력 4칸을 기본값으로 되돌리고, 비운 종목명을 알린다", () => {
    const session = buildStockAggregateSession([
      h1({ filingViolation: "none", latePaymentPenaltyManual: true, latePaymentPenaltyManualAmount: "500000" }),
      h2({ filingPenaltyManual: true, filingPenaltyManualAmount: "7" }),
    ]);
    for (const f of [...session.savedItems, session.formData]) {
      expect(f).toMatchObject({
        filingPenaltyManual: false,
        filingPenaltyManualAmount: "",
        latePaymentPenaltyManual: false,
        latePaymentPenaltyManualAmount: "",
      });
    }
    expect(session.clearedFrom).toEqual(["에이"]);
  });
});

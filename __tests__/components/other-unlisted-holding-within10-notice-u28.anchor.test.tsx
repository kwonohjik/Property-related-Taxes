/**
 * U-28 anchor (비상장주식 리뷰 2026-11-28 · 결정 (가) 2026-11-29) — 다른 비상장주식 10% 이하 보유 행.
 * 자동 반영하지 않는 현 설계 유지 + 화면 고지·행별 평가액(엔진 evaluateOtherUnlistedHolding — 단일 소스).
 *
 * 법령: 상증령 §54③(10% 이하 → 취득가액 갈음 · 단서 시가 우선) · §55①(순자산 = 자산 평가가액 − 부채).
 * 종전: 시가·이동평균법 취득가액 칸만 받고 반영 안 됨 안내가 없었다(엔진은 otherUnlistedHoldingsEvaluated 메타만).
 * 세액 불변: 시가 3억 입력 전후 totalValuation 같음 — 화면 표시만 늘었다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { OtherUnlistedHoldingSection } from "@/components/calc/inheritance/unlisted-stock-v2/OtherUnlistedHoldingSection";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { createDefaultUnlistedStockV2 } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { toDate } from "@/lib/api/date-coerce";
import type { OtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(() => cleanup());

const NOTICE =
  "이 평가액은 순자산에 자동 반영되지 않습니다 — (평가액 − 장부가액)을 5번 평가차액 표에 이 주식과 연결한 자산 행으로 넣으세요(상증령 §54③·§55①).";
/** B사 10,000주 중 500주(5%) */
const within = (p: Partial<OtherUnlistedHolding>): OtherUnlistedHolding => ({
  rowId: "b", issuerCorpName: "B사", holdingShares: 500, totalShares: 10_000, ...p,
});

describe("U-28 화면 — 10% 이하 행 고지 + 행별 평가액", () => {
  it("시가 300,000,000 → 「평가액 300,000,000원 (시가 우선)」 + 고지", () => {
    render(<OtherUnlistedHoldingSection holdings={[within({ marketValue: 300_000_000, movingAverageAcquisitionValue: 100_000_000 })]} onChange={() => {}} />);
    expect(screen.getByTestId("other-holding-within10-value").textContent).toBe("평가액 300,000,000원 (시가 우선)");
    expect(screen.getByTestId("other-holding-within10-notice").textContent).toContain(NOTICE);
  });

  it("시가 없음 · 이동평균법 120,000,000 → 그 값", () => {
    render(<OtherUnlistedHoldingSection holdings={[within({ movingAverageAcquisitionValue: 120_000_000 })]} onChange={() => {}} />);
    expect(screen.getByTestId("other-holding-within10-value").textContent).toBe("평가액 120,000,000원 (이동평균법 취득가액)");
  });

  it("둘 다 미입력 → 평가액 줄 없이 고지만", () => {
    render(<OtherUnlistedHoldingSection holdings={[within({})]} onChange={() => {}} />);
    expect(screen.queryByTestId("other-holding-within10-value")).toBeNull();
    expect(screen.getByTestId("other-holding-within10-notice").textContent).toContain(NOTICE);
  });

  it("10% 초과 행(10% 이하 고지 대상 아님)에는 고지 없음(구별력)", () => {
    render(<OtherUnlistedHoldingSection holdings={[within({ holdingShares: 2_000, bookValue: 50_000_000 })]} onChange={() => {}} />);
    expect(screen.queryByTestId("other-holding-within10-notice")).toBeNull();
  });
});

describe("U-28 엔진 — 세액 불변 · 화면 값 = 엔진 메타", () => {
  const base: UnlistedStockValuationInput = {
    ...createDefaultUnlistedStockV2(),
    corpName: "A사",
    businessStartDate: toDate("2000-01-01", "t"),
    evaluationDate: toDate("2025-06-30", "t"),
    totalShares: 10_000,
    ownedShares: 5_000,
    netAssetValueRaw: { ...createDefaultUnlistedStockV2().netAssetValueRaw, bsTotalAssets: 1_000_000_000 },
  };
  it("시가 3억 입력 전후 총평가액 같음 · otherUnlistedHoldingsEvaluated 평가액 300,000,000", () => {
    const before = evaluateUnlistedStockV2({ ...base, otherUnlistedHoldings: [within({})] });
    const after = evaluateUnlistedStockV2({ ...base, otherUnlistedHoldings: [within({ marketValue: 300_000_000 })] });
    expect(after.totalValuation).toBe(before.totalValuation);
    expect(after.totalValuation).toBe(400_000_000);
    expect(after.otherUnlistedHoldingsEvaluated?.[0].valuatedAmount).toBe(300_000_000);
  });
});

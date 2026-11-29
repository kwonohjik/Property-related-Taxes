/**
 * U-25 화면 anchor — 정식평가 1번 섹션(평가대상 비상장법인)에 평가기준일 칸이 있고, 그 값이 상속개시일·증여일과 다르면
 * ⑧과 같은 문구의 rose 안내를 보인다(표시 파생 · store 쓰기 없음). 평가 도구(valuationOnly)는 안내하지 않는다.
 * 차단 문구가 가리키는 칸(「평가기준일」)이 그 섹션에 실제로 있는지도 확인한다(UI 차단 ↔ 고칠 칸 없음 금지).
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { within } from "@testing-library/react";
import { StockValuationForm } from "@/components/calc/StockValuationForm";
import { createDefaultUnlistedStockV2 } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const item = (evaluationDate: string): EstateItem =>
  ({
    id: "u", category: "unlisted_stock", name: "비상장", unlistedValuationMode: "formal",
    unlistedStockValuationV2: { ...createDefaultUnlistedStockV2(), corpName: "㈜비상장", evaluationDate: toDate(evaluationDate, "t") },
  }) as unknown as EstateItem;

function mount(it: EstateItem, valuationDate: string, valuationOnly = false) {
  render(
    <StockValuationForm items={[it]} onChange={() => {}} mode="inheritance" valuationDate={valuationDate} valuationOnly={valuationOnly} />,
  );
  fireEvent.click(screen.getByTestId("stock-card"));
}

describe("U-25 CorporateInfoSection 평가기준일 불일치 안내", () => {
  it("상속개시일과 다르면 rose 안내 — 1번 섹션 안 · 그 섹션에 평가기준일 칸이 있다", () => {
    mount(item("2025-03-01"), "2026-03-01");
    const notice = screen.getByTestId("unlisted-v2-evaluation-date-mismatch");
    expect(notice.textContent).toContain("평가기준일(2025-03-01)이 상속개시일·증여일(2026-03-01)과 다릅니다(상증법 §60①");
    expect(notice.textContent).toContain("정식평가 1번 섹션 「평가대상 비상장법인」의 평가기준일 칸에서 고치세요");
    const section = screen.getByText("평가대상 비상장법인 (별지 1쪽)").closest("[class*='border']") as HTMLElement;
    expect(within(section).getByTestId("unlisted-v2-evaluation-date-mismatch")).toBeTruthy();
    expect(within(section).getByText("평가기준일")).toBeTruthy();
  });

  it("같은 날이면 안내 없음(구별력)", () => {
    mount(item("2026-03-01"), "2026-03-01");
    expect(screen.queryByTestId("unlisted-v2-evaluation-date-mismatch")).toBeNull();
  });

  it("평가 도구(valuationOnly)는 안내하지 않는다", () => {
    mount(item("2025-03-01"), "2026-03-01", true);
    expect(screen.queryByTestId("unlisted-v2-evaluation-date-mismatch")).toBeNull();
  });
});

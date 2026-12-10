/** §42 영 §32①1호 가목 — 화면: 담보를 고르면 차입금·실제 지급이자 칸(시가 칸 없음) + 같은 호 합산 표 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { PropertyServiceUseFields } from "@/components/calc/deemed-gift/other-forms";

afterEach(cleanup);
const noop = () => {};
const base: DeemedFormState = { ...INITIAL_DEEMED, type: "property_service_use", giftDate: "2024-01-01" };

describe("§42 담보 폼", () => {
  it("[CU-1] 🔴 담보: 차입금·실제 지급이자 칸 + 합산 표, 시가 상당액 칸 없음", () => {
    render(<PropertyServiceUseFields form={{ ...base, psuSubType: "collateral" }} set={noop} />);
    expect(screen.getByTestId("psu-subtype-collateral")).toBeInTheDocument();
    expect(screen.getByText("차입금")).toBeInTheDocument();
    expect(screen.getByText("실제 지급이자")).toBeInTheDocument();
    expect(screen.queryByText("재산사용·용역 시가 상당액")).toBeNull();
    expect(screen.getByTestId("psu-prior-tx-table")).toBeInTheDocument();
  });
  it("[CU-2] 짝 — 무상 사용: 시가 상당액 칸, 차입금 칸 없음", () => {
    render(<PropertyServiceUseFields form={{ ...base, psuSubType: "free_use" }} set={noop} />);
    expect(screen.getByText("재산사용·용역 시가 상당액")).toBeInTheDocument();
    expect(screen.queryByText("차입금")).toBeNull();
  });
  it("[CU-3] 담보 힌트에 담보 제공일 적정 이자율(2024 → 4.6%)", () => {
    render(<PropertyServiceUseFields form={{ ...base, psuSubType: "collateral" }} set={noop} />);
    expect(screen.getByText(/차입금×4\.6%/)).toBeInTheDocument();
  });
});

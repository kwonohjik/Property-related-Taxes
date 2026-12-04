/**
 * anchor: §39①3호 전환주식 — 발행 뒤 넘겨받아 전환한 경우 발행 시점 수량 안내(사용자 결정 2026-12-04)
 *
 * 명문 규정·해석례 없음(KoreanLaw MCP: 국세청·조세심판원·판례 조회). 근거는 조심 2023서10122가 인용한
 * 기재부 2017 개정안 설명 — 저가 = (전환 당시 교부받은 주식 평가가액 − 당초 증자 시 평가가액) × 교부받은 주식수.
 * 엔진은 바꾸지 않고 저가 · 발행 시점 칸에만 안내와 「확인 필요」를 둔다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ConvertibleStockFields } from "@/components/calc/deemed-gift/convertible-stock-form";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";

afterEach(cleanup);

const form = (over: Partial<DeemedFormState>): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "convertible_stock",
  ...over,
});

describe("[CST] 전환주식 양수인 전환 — 발행 시점 수량 안내", () => {
  it("[CST-1] 저가 — 발행 시점 칸에 한 번만 보이고 「확인이 필요」를 담는다", () => {
    render(<ConvertibleStockFields form={form({ csDirection: "low", csSubType: "third_party" })} set={() => {}} />);
    const notes = screen.getAllByTestId("cs-issue-transferee-qty-note");
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).toContain("교부받은 주식수");
    expect(notes[0].textContent).toContain("확인이 필요");
  });

  it("[CST-2] 고가 — 실권주주 쪽 수량이라 안내하지 않는다", () => {
    render(<ConvertibleStockFields form={form({ csDirection: "high", csSubType: "third_party" })} set={() => {}} />);
    expect(screen.queryByTestId("cs-issue-transferee-qty-note")).toBeNull();
  });

  it("[CST-3] 저가 다른 갈래(실권주 재배정)에서도 발행 시점에 보인다", () => {
    render(<ConvertibleStockFields form={form({ csDirection: "low", csSubType: "forfeited_realloc" })} set={() => {}} />);
    expect(screen.getAllByTestId("cs-issue-transferee-qty-note")).toHaveLength(1);
  });
});

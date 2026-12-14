// @vitest-environment jsdom
/**
 * ⑤ UI 위젯 anchor — 집행기준 104의3-168의8-5 「일시 휴경농지」 안내 (입력 칸 없음 · 2026-12-14 사용자 결정)
 *
 * 소령 §168의8·§168의14·소칙 §83의5에 휴경 규정이 없고 근거는 국세청 해석(서면인터넷방문상담5팀-857)이다.
 * 그래서 계산에 반영하지 않는다는 사실과 근거·문언 차이(확인 필요)만 화면에 둔다.
 * 안내가 사라지면 사용자는 「휴경 보상 기간은 자동으로 사업용 처리된다」고 오인할 수 있다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { FarmlandDetailSection } from "@/components/calc/transfer/nbl/FarmlandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

describe("일시 휴경농지 안내 (집행기준 104의3-168의8-5)", () => {
  it("계산에 반영하지 않는다는 안내와 근거 해석례·확인 필요가 보인다", () => {
    render(<FarmlandDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
    const el = screen.getByTestId("nbl-fallow-notice");
    expect(el.textContent).toContain("반영하지 않습니다");
    expect(el.textContent).toContain("서면인터넷방문상담5팀-857");
    expect(el.textContent).toContain("확인 필요");
  });

  it("휴경기간 입력 칸을 새로 만들지 않았다", () => {
    const { container } = render(<FarmlandDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
    expect(container.querySelectorAll('[data-testid*="fallow"]').length).toBe(1); // 안내 1개뿐
    expect(container.querySelectorAll('input[aria-label*="휴경"]').length).toBe(0);
  });
});

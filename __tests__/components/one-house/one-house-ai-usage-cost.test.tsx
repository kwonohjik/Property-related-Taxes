/** 1주택 AI 비용 줄 — 구독 CLI로 부르면 「API 요금 없음」 + 정가 환산, API면 종전 문구 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OneHouseAiUsageCost } from "@/components/calc/one-house/OneHouseAiUsageCost";

afterEach(cleanup);
const usage = { input: 2_000, cacheRead: 0, cacheWrite: 0, output: 300 };
const line = () => screen.getByTestId("one-house-ai-usage-cost");

describe("OU — 1주택 AI 비용 줄", () => {
  it("OU-1 API(기본) → 「이번 호출 비용 약 $X (정가 기준 추정)」", () => {
    render(<OneHouseAiUsageCost model="claude-opus-5-5" usage={usage} />);
    expect(line().getAttribute("data-billing")).toBe("api");
    expect(line().textContent).toMatch(/^이번 호출 비용 약 \$0\.014 \(정가 기준 추정\) — 토큰 /);
  });
  it("OU-2 구독 → API 요금 없음 · 「API로 썼다면 약 $X (정가 환산 추정)」 · 「이번 호출 비용」 없음", () => {
    render(<OneHouseAiUsageCost model="claude-opus-5-5" usage={usage} subscription />);
    expect(line().getAttribute("data-billing")).toBe("subscription");
    expect(line().textContent).toMatch(/^Claude 구독으로 호출 — API 요금 없음\(구독 사용 한도에서 차감\) · API로 썼다면 약 \$0\.014 \(정가 환산 추정\) — 토큰 /);
    expect(line().textContent).not.toContain("이번 호출 비용");
  });
  it("OU-3 구독 + 단가표 밖 모델 → 환산 금액 없음 안내", () => {
    render(<OneHouseAiUsageCost model="other-model" usage={usage} subscription />);
    expect(line().textContent).toContain("API 요금 없음(구독 사용 한도에서 차감) · 단가표에 없는 모델(other-model)이라 API 환산 금액을 내지 않습니다");
  });
});

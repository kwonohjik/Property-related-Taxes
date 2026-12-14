// @vitest-environment jsdom
/**
 * 임야 공익림 목록 — 영 §168의9①14호 「재정경제부령이 정하는 임야」 (2026-12-14 사용자 결정 1번: 문구만 정비)
 *
 * 현행 소득세법 시행규칙에는 ①14호를 받는 조항이 없다(§83의3 농지·§83의4 그 밖의 토지·§83의5 부득이한 사유뿐 — KoreanLaw MCP 실독).
 * 그 밖의 토지 영 §168의11①14호를 「사업용 불인정 + 확인 필요」로 둔 것(Q-5 (나))과 같은 방향으로, 14호 줄이 인정되는 사유처럼 읽히지 않게 한다.
 * 계산은 바뀌지 않는다 — 토글은 그대로 `nblForestIsPublicInterest` 하나다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ForestDetailSection } from "@/components/calc/transfer/nbl/ForestDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

const item = (ho: string) => {
  render(<ForestDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
  return screen.getByText((_, el) => el?.tagName === "LI" && (el.textContent ?? "").replace(/\s+/g, " ").startsWith(`${ho} —`));
};

describe("[F14-1] 14호 줄 — 시행규칙에 받는 규정이 없다는 안내", () => {
  it("14호는 규정 없음과 확인 필요를 함께 적는다", () => {
    const t = (item("14호").textContent ?? "").replace(/\s+/g, " ");
    expect(t).toContain("그 밖에 재정경제부령으로 정하는 임야");
    expect(t).toContain("현행 시행규칙에 이를 정한 규정이 없어");
    expect(t).toContain("확인 필요");
  });

  // 긍정 짝 — 안내가 목록 전체에 번진 것이 아님을 보인다.
  it.each(["1호", "3호", "8호", "12호"])("%s는 확인 필요를 붙이지 않는다", (ho) => {
    expect(item(ho).textContent ?? "").not.toContain("확인 필요");
  });
});

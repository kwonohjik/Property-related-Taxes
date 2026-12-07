/**
 * anchor: 국외 부동산 장기할부 고지 (2026-12-07 · 부동산 계획 Q-13 재평가)
 *
 * 법 §118의8이 §98을 준용 → 영 §162①3호 장기할부조건(소칙 §78③) → 영 §178의5②: 장기할부면 양도일(빠른 날)을 수령일로 본다.
 * 화면은 양도가액을 양도일 한 칸의 기준환율로 환산하므로, 장기할부조건이면 «빠른 날»을 양도일로 넣는 것이 곧 법정 환산이다.
 * 종전 고지는 «장기할부 환산은 지원하지 않는다»고 해 반대로 안내했다. 지원하지 않는 쪽은 장기할부가 아닌 분할 수령(영 §178의5①)이다.
 */
import { describe, it, expect } from "vitest";
import { FOREIGN_UNSUPPORTED_ITEMS } from "@/lib/calc/transfer-foreign-messages";

describe("국외 부동산 «대금을 나눠 받은 양도» 고지", () => {
  const text = FOREIGN_UNSUPPORTED_ITEMS.find((i) => i.key === "installment")?.text ?? "";

  it("장기할부조건은 빠른 날을 양도일로 넣으면 영 §178의5② 그대로 계산된다고 안내한다", () => {
    expect(text).toContain("소득세법 시행령 §178의5 ②");
    expect(text).toContain("소득세법 시행령 §162①3호");
    expect(text).toContain("소득세법 시행규칙 §78③");
    expect(text).toContain("빠른 날을 양도일로 넣으면");
    expect(text).not.toMatch(/양도일·취득일 기준 환산은 지원하지 않습니다/);
  });

  it("지원하지 않는 쪽은 장기할부가 아닌 분할 수령(영 §178의5①) — 받은 날마다 환율", () => {
    expect(text).toContain("소득세법 시행령 §178의5 ①");
    expect(text).toContain("받은 날마다 그 날 환율");
    expect(text).toContain("판정하지 않습니다");
  });
});

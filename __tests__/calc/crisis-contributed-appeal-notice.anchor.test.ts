/**
 * 원조합원 위기 취득 안내 — 1심(서울행정법원 2023구단73451)만 적던 것에 항소심(서울고등법원 2025누8368, 2026.9.18. 원고 항소 기각)을 함께 적는다.
 * 항소심 본문은 KoreanLaw MCP 판례 조회(2026-12-27)로 주문 · 1심 이유 인용을 확인했다. 판정(종전주택 취득일)은 그대로이고 확정 여부는 여전히 적지 않는다.
 */
import { describe, expect, it } from "vitest";
import { CRISIS_HOUSE_CONTRIBUTED_NOTICE, CRISIS_SELF_REBUILD_NOTICE } from "@/lib/tax-engine/multi-house-surcharge-holding-start";

describe("원조합원 위기 취득 안내의 판결 인용", () => {
  it("1심 · 항소심 · 회신을 함께 적고 확정 여부는 모른다고 적는다", () => {
    expect(CRISIS_HOUSE_CONTRIBUTED_NOTICE).toContain(
      "서울행정법원 2023구단73451 · 서울고등법원 2025누8368(2026.9.18. 원고 항소 기각) · 서면-2026-부동산-1543(판결의 확정 여부는 확인하지 못했습니다)",
    );
  });

  it("대조 — 자가 재건축 안내는 그대로", () => {
    expect(CRISIS_SELF_REBUILD_NOTICE).not.toContain("2025누8368");
  });
});

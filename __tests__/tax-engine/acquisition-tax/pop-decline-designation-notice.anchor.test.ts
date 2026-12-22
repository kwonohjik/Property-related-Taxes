/**
 * 인구감소지역 주택 감면(지방세특례제한법 §75의5) — 지정 고시 근거 고지 · 지정됐으나 영 §35의6④2호로 빠지는 곳의 사유
 * (리뷰 docs/review/acquisition-reduction-followup-2026-12 · AF-17(P-02) · AF-18(P-03))
 *
 * 고시 원문(law.go.kr 첨부 PDF 직접 확인):
 * - 행정안전부 고시 제2024-15호 「인구감소지역 지정 변경 고시」(2024.2.27. · 부칙 제2조 2023.7.1.부터 적용) — 인구감소지역 89곳
 * - 행정안전부 고시 제2025-78호 「인구감소관심지역 지정 고시」(2026.1.1. 시행 · 첫 관심지역 고시) — 관심지역 18곳만
 * - 행정안전부 고시 제2026-61호 「인구감소지역 및 인구감소관심지역 지정 고시」(2026.10.20. 시행) — 인구감소 92곳·관심 18곳
 */
import { describe, it, expect } from "vitest";
import { house, pop } from "./regional-housing-fixtures";

describe("AF-17 — 2025년 취득분 고지는 그해 효력이 있던 인구감소지역 고시(제2024-15호)를 근거로 적는다", () => {
  const r = house(200_000_000, "2025-06-01", pop());
  it("고성군 2025-06-01 매매 2억 → 감면 성립(형제 대조) · 감면 500,000", () => {
    expect(r.popDeclineDetail?.isEligible).toBe(true);
    expect(r.popDeclineDetail?.amount).toBe(500_000);
  });
  it("고지는 제2024-15호 · 관심지역 고시(제2025-78호)를 근거로 들지 않는다 · 「다를 수 있다」 불확실 고지 없음", () => {
    const w = r.popDeclineDetail?.warnings.join(" ") ?? "";
    expect(w).toContain("행정안전부 고시 제2024-15호");
    expect(w).not.toContain("제2025-78호");
    expect(w).not.toContain("다를 수 있습니다");
  });
  it("2026년 취득분에는 2025년 고지가 붙지 않는다", () => {
    const w = house(200_000_000, "2026-06-01", pop()).popDeclineDetail?.warnings.join(" ") ?? "";
    expect(w).not.toContain("제2024-15호");
  });
});

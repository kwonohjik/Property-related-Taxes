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

describe("AF-18 — 지정 고시엔 있으나 영 §35의6④2호(수도권·광역시 제외)로 빠지는 곳은 「지정됐지만 대상 아님」 사유", () => {
  const why = (sgg: string, date: string) => {
    const d = house(200_000_000, date, pop({ regionCode: sgg })).popDeclineDetail;
    expect(d?.isEligible).toBe(false);
    return d?.ineligibleReasons.join(" ") ?? "";
  };
  const NOT_DESIGNATED = "인구감소지역·인구감소관심지역이 아닙니다";
  it.each([
    // [이름, 코드, 취득일, 지정 종류, 사유]
    ["부산 영도구(제2024-15호 인구감소)", "26200", "2026-06-01", "인구감소지역", "광역시"],
    ["대구 남구(제2024-15호 인구감소) 2025", "27200", "2025-06-01", "인구감소지역", "광역시"],
    ["부산 금정구(제2026-61호 인구감소)", "26410", "2026-11-01", "인구감소지역", "광역시"],
    ["포천(제2025-78호 관심 · 수도권)", "41650", "2026-06-01", "인구감소관심지역", "수도권"],
    ["광주 동구 현행 코드(제2025-78호 관심 · 자치구)", "12210", "2026-08-01", "인구감소관심지역", "광역시"],
    ["광주 동구 구 코드", "29110", "2026-03-01", "인구감소관심지역", "광역시"],
    ["동두천(2026-10-19 · 관심 · 수도권)", "41250", "2026-10-19", "인구감소관심지역", "수도권"],
    ["인천 제물포구(제2026-61호 관심)", "28125", "2026-11-01", "인구감소관심지역", "광역시"],
    ["가평(2025-03-10 · 접경 편입 전 수도권)", "41820", "2025-03-10", "인구감소지역", "수도권"],
  ])("%s → 지정 사실 + %s", (_n, sgg, date, kind, where) => {
    const w = why(sgg, date);
    expect(w).not.toContain(NOT_DESIGNATED);
    expect(w).toContain(`${kind}으로 지정된 곳이지만 ${where}`);
    expect(w).toContain("지방세특례제한법 시행령 §35의6④2호");
  });
  it("지정되지 않은 곳(수원)·관심지역 고시 시행(2026.1.1.) 전 포천은 종전대로 「아닙니다」", () => {
    expect(why("41110", "2026-06-01")).toContain(NOT_DESIGNATED);
    expect(why("41650", "2025-06-01")).toContain(NOT_DESIGNATED);
  });
  it("2026-10-20부터 동두천·가평은 수도권 접경 인구감소지역이라 성립(형제 대조)", () => {
    expect(house(200_000_000, "2026-10-20", pop({ regionCode: "41250" })).popDeclineDetail?.isEligible).toBe(true);
    expect(house(200_000_000, "2025-03-11", pop({ regionCode: "41820" })).popDeclineDetail?.isEligible).toBe(true);
  });
});

describe("AF-17 보완 — 2025년에는 인구감소관심지역 지정이 없다(첫 관심지역 고시 제2025-78호 2026.1.1. 시행)", () => {
  it("강릉 51150 2025-06-01 → 불성립 · 사유에 「관심지역입니다」 없음 · 「인구감소지역이 아닙니다」", () => {
    const d = house(200_000_000, "2025-06-01", pop({ regionCode: "51150" })).popDeclineDetail;
    expect(d?.isEligible).toBe(false);
    const why = d?.ineligibleReasons.join(" ") ?? "";
    expect(why).not.toContain("인구감소관심지역입니다");
    expect(why).toContain("소재지(51150)는 취득일(2025-06-01) 기준 인구감소지역이 아닙니다");
  });
  it("2026년 취득분 강릉은 관심지역으로 판정(형제 대조) — 감면 성립", () => {
    expect(house(200_000_000, "2026-06-01", pop({ regionCode: "51150" })).popDeclineDetail?.isEligible).toBe(true);
  });
});


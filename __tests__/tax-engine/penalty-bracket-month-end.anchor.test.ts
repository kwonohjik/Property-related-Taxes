/**
 * 가산세 감면 「법정신고기한이 지난 후 N개월 이내」의 끝 — 민법 §157·§160 (국세기본법 §4 · 지방세기본법 §23).
 *
 * 기한 다음 날부터 세므로 만료일은 만료 월의 응당일 **전날**이고, 기한이 말일이면 만료 월의 **말일**이다.
 * 종전에는 기한의 응당일(`addMonths(기한, N)`)을 끝으로 잡아 말일 기한에서 하루 짧았다
 * (6.30. 기한 → 1개월 끝 7.30. · 법정 7.31.). 국세 수정신고(§48②1호)는 기한 자체의 토·일·공휴일
 * 연장(국세기본법 §5①)도 빠져 있었다.
 */
import { describe, expect, it } from "vitest";
import {
  resolveLocalAmendmentReduction,
  resolveLocalNonFilingReduction,
} from "@/lib/tax-engine/transfer-tax-local-income-penalty";
import { resolveAmendmentReductionRate } from "@/lib/tax-engine/transfer-tax-amendment";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("지방세기본법 §57② — 감면 구간 끝 = 만료 월의 말일(기한이 말일일 때)", () => {
  // 지방 법정신고기한 2025-06-30(월)
  const base = D("2025-06-30");

  it.each([
    ["2025-07-31", 0.5, "지방세기본법 §57②2호가목"], // 종전 30%(나목)
    ["2025-08-01", 0.3, "지방세기본법 §57②2호나목"],
    ["2025-12-31", 0.2, "지방세기본법 §57②2호다목"], // 종전 감면 0(6개월 초과로 봄)
    ["2026-01-01", 0, ""],
  ])("PBM-L1 기한 후 신고 %s → %s", (filed, rate, ref) => {
    expect(resolveLocalNonFilingReduction({ prelimDeadline: base, filingDate: D(filed) })).toEqual({ rate, ref });
  });

  it.each([
    ["2025-07-31", 0.9], // 종전 75%
    ["2025-08-01", 0.75],
  ])("PBM-L2 수정신고 %s → %s", (amended, rate) => {
    expect(resolveLocalAmendmentReduction({ deadline: base, amendedDate: D(amended) }).rate).toBe(rate);
  });
});

describe("국세기본법 §48②1호 — 수정신고 감면 구간", () => {
  it.each([
    // 기한 2024-04-30(화): 1개월 끝 5.31.
    ["2024-04-30", "2024-05-31", 0.9], // 종전 75%
    ["2024-04-30", "2024-06-03", 0.75],
    // 기한 2024-08-31(토) → 9.2.(월)로 연장(§5①) → 1개월 끝 10.2.
    ["2024-08-31", "2024-10-02", 0.9], // 종전 75%
    ["2024-08-31", "2024-10-04", 0.75],
  ])("PBM-N 기한 %s · 수정신고 %s → %s", (deadline, amended, rate) => {
    expect(resolveAmendmentReductionRate(D(deadline), D(amended), false)).toBe(rate);
  });

  it("PBM-N2 이미 연장된 평일 기한을 넣어도 결과가 같다(이중 연장 없음)", () => {
    expect(resolveAmendmentReductionRate(D("2024-09-02"), D("2024-10-02"), false)).toBe(0.9);
    expect(resolveAmendmentReductionRate(D("2024-09-02"), D("2024-10-04"), false)).toBe(0.75);
  });
});

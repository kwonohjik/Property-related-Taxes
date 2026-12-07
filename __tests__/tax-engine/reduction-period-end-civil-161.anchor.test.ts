/**
 * 가산세 감면 「법정신고기한이 지난 후 N개월 이내」의 마지막 날이 토요일·공휴일이면 익일까지 — 민법 §161.
 * 기간이라 국세기본법 §4 · 지방세기본법 §23으로 민법을 따른다(§5①은 신고·납부 「기한」 특례라 기간에는 없다 —
 * 근로자의 날은 연장 사유가 아니다). 2007.12.21. 전에는 §161에 토요일이 없었다(`deadlineEnd` 연혁).
 */
import { describe, expect, it } from "vitest";
import { reductionPeriodEnd } from "@/lib/tax-engine/civil-period";
import { resolveLateFilingReduction } from "@/lib/tax-engine/late-filing-reduction";
import { resolveAmendmentReductionRate } from "@/lib/tax-engine/transfer-tax-amendment";
import {
  resolveLocalAmendmentReduction,
  resolveLocalNonFilingReduction,
} from "@/lib/tax-engine/transfer-tax-local-income-penalty";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("reductionPeriodEnd — 만료일(§157·§160) + §161", () => {
  it.each([
    ["2025-04-30", 1, "2025-06-02"], // 5/31 토 → 6/2
    ["2025-03-31", 1, "2025-04-30"], // 평일 — 그대로
    ["2025-03-31", 6, "2025-09-30"],
    ["2026-07-31", 3, "2026-11-02"], // 10/31 토 → 11/2
    ["2025-09-03", 1, "2025-10-10"], // 10/3 개천절 · 10/4~10/9 연휴·한글날 → 10/10(금)
    ["2025-03-31", 1, "2025-04-30"],
    ["2026-03-31", 1, "2026-04-30"], // 근로자의 날(5/1)은 사유 아님 — 4/30은 목요일 그대로
  ])("RPE-1 기한 %s + %s개월 → %s", (deadline, months, end) => {
    expect(iso(reductionPeriodEnd(D(deadline), months))).toBe(end);
  });

  it("RPE-2 2007.12.21. 전 — 토요일은 연장하지 않는다(일요일만)", () => {
    expect(iso(reductionPeriodEnd(D("2006-08-31"), 1))).toBe("2006-09-30"); // 토 — 그대로
    expect(iso(reductionPeriodEnd(D("2007-08-31"), 1))).toBe("2007-10-01"); // 9/30 일 → 10/1
  });
});

describe("세 경로 모두 같은 끝을 쓴다", () => {
  it("RPE-3 국세 기한후신고 §48②2호 — 기한 2025-04-30 · 6/2 신고 50%(종전 30%)", () => {
    expect(resolveLateFilingReduction({ statutoryDeadline: "2025-04-30", actualFilingDate: "2025-06-02" }).rate).toBe(0.5);
    expect(resolveLateFilingReduction({ statutoryDeadline: "2025-04-30", actualFilingDate: "2025-06-03" }).rate).toBe(0.3);
  });

  it("RPE-4 국세 수정신고 §48②1호 — 기한 2025-04-30 · 6/2 수정신고 90%(종전 75%)", () => {
    expect(resolveAmendmentReductionRate(D("2025-04-30"), D("2025-06-02"), false)).toBe(0.9);
    expect(resolveAmendmentReductionRate(D("2025-04-30"), D("2025-06-03"), false)).toBe(0.75);
  });

  it("RPE-5 지방 §57②2호·1호 — 기한 2026-07-31 · 3개월 끝 11/2", () => {
    const nonFiling = (f: string) => resolveLocalNonFilingReduction({ prelimDeadline: D("2026-07-31"), filingDate: D(f) }).rate;
    expect(nonFiling("2026-11-02")).toBe(0.3);
    expect(nonFiling("2026-11-03")).toBe(0.2);
    const amend = (f: string) => resolveLocalAmendmentReduction({ deadline: D("2026-07-31"), amendedDate: D(f) }).rate;
    expect(amend("2026-11-02")).toBe(0.75);
    expect(amend("2026-11-03")).toBe(0.5);
  });
});

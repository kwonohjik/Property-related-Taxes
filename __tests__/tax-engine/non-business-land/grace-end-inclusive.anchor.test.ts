/**
 * anchor: 유예기간(영 §168의14①·칙 §83의5①) 행 중 **사용자가 종료일을 넣는 사유**도 종료일 당일을 센다(사용자 결정 2026-12-20).
 *
 * 대상 = event_window(영 ①1~3호 · 칙 ①1·2·3·7·12호) 종료일 · 4호 제공 종료일 · 5호 건설진행 종료일.
 * 법정기간을 자동 산정하는 사유(칙 ①6·8·9·10·11호 · 5호 취득일+2년)는 바뀌지 않는다.
 * 자경·재촌 등 사용 기간 5종과 같은 규칙(`period-end-inclusive.anchor.test.ts`).
 */
import { describe, expect, it } from "vitest";
import { resolveGraceIntervals } from "@/lib/tax-engine/non-business-land/grace-reason-period";
import { graceRowIssue } from "@/lib/tax-engine/non-business-land/grace-row-issue";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (x: Date) => x.toISOString().slice(0, 10);
const ctx = { transferDate: d("2026-06-01"), acquisitionDate: d("2018-01-01"), isRealEstateDealerMatter: false };
const resolve = (code: Parameters<typeof resolveGraceIntervals>[0], anchor?: string, end?: string, secondary?: string) =>
  resolveGraceIntervals(code, anchor ? d(anchor) : undefined, end ? d(end) : undefined, secondary ? d(secondary) : undefined, ctx).map(
    (iv) => [iso(iv.start), iso(iv.end)],
  );

describe("[GRACE-END-INCL] 유예기간 사용자 종료일 당일 포함", () => {
  it("🔴 event_window(영 ①1호 사용 금지·제한) — 반열린 끝 = 종료일 다음 날", () => {
    expect(resolve("use_prohibited", "2020-03-01", "2021-02-28")).toEqual([["2020-03-01", "2021-03-01"]]);
  });

  it("🔴 4호 공공공지 제공 — 제공 종료일 다음 날이 끝", () => {
    expect(resolve("public_open_space", "2020-03-01", "2020-12-31")).toEqual([["2020-03-01", "2021-01-01"]]);
  });

  it("🔴 5호 건설진행 종료일 다음 날이 끝 · 미입력이면 양도일(엔진이 양도일 당일까지 늘린다)", () => {
    expect(resolve("construction_in_progress", undefined, "2023-05-31", "2022-01-01")).toEqual([
      ["2018-01-01", "2020-01-01"],
      ["2022-01-01", "2023-06-01"],
    ]);
    expect(resolve("construction_in_progress", undefined, undefined, "2022-01-01")[1]).toEqual(["2022-01-01", "2026-06-01"]);
  });

  it("법정기간 자동 산정(6호 취득일+2년)은 그대로", () => {
    expect(resolve("mortgage_or_liquidation")).toEqual([["2018-01-01", "2020-01-01"]]);
  });

  it("🔴 같은 날 시작·종료 = 하루 — ⑧·⑫가 막지 않는다 · 역순은 계속 막는다", () => {
    expect(resolve("use_prohibited", "2020-03-01", "2020-03-01")).toEqual([["2020-03-01", "2020-03-02"]]);
    expect(graceRowIssue({ reasonCode: "use_prohibited", anchorDate: "2020-03-01", endDate: "2020-03-01" }, 0)).toBeNull();
    expect(graceRowIssue({ reasonCode: "construction_in_progress", secondaryDate: "2022-01-01", endDate: "2022-01-01" }, 0)).toBeNull();
    expect(graceRowIssue({ reasonCode: "use_prohibited", anchorDate: "2020-03-01", endDate: "2020-02-28" }, 0)?.part).toBe("endDate");
  });
});

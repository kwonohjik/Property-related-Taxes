/**
 * ⑦ 판정 결과 「주택 수 산정」 — 엔진이 실은 재고주택 `houseCount.excluded[]` 항목이 화면 변경 없이 렌더되는가(실제 route 응답 → 실제 결과뷰).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/one-house-exemption/route";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { OneHouseJudgmentResultView } from "@/components/calc/results/OneHouseJudgmentResultView";
import type { OneHouseExemptionResponse } from "@/app/api/calc/one-house-exemption/route";
import { buildCaseForm } from "./one-house-rulings/harness";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("IV-R 판정 결과 — 재고주택 제외 항목", () => {
  it("엔진 항목이 「보유 주택 N (취득일) — 재고주택 …」으로 자동 렌더되고 세는 주택 수가 줄어 있다", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-06T03:00:00Z"));
    const form = buildCaseForm({
      id: "IV-R", docNo: "-", docDate: "-", basis: "current", today: "2026-10-06", summary: "-", bucket: "match",
      form: {
        isOneHousehold: true, transferDate: "2025-12-15", contractTotalPrice: "400000000",
        asset: { assetKind: "housing", acquisitionDate: "2015-06-15", residenceInputMode: "direct", residencePeriodMonthsAsset: "24" },
        houses: [{ id: "a", region: "non_capital", acquisitionDate: "2012-01-01", isInventoryHouse: true }],
      } as never,
    });
    const res = await POST(
      new NextRequest("http://localhost/api/calc/one-house-exemption", {
        method: "POST",
        headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(buildOneHouseExemptionApiBody(form)),
      }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()).data as OneHouseExemptionResponse;
    vi.useRealTimers();
    render(<OneHouseJudgmentResultView result={data} transferDate="2025-12-15" houses={form.houses} />);
    const li = screen.getByTestId("one-house-count-excluded");
    const t = (li.parentElement?.textContent ?? "").replace(/\s+/g, " ");
    expect(t).toContain("보유 주택 1 (2012-01-01 취득)");
    expect(t).toContain("재고주택");
    expect(screen.getByTestId("one-house-counted").textContent).toBe("1채");
    // 항목 본문(라벨)은 집행기준 번호를 쓰지 않는다. 같은 줄의 근거 링크(`legalBasis`)는 엔진 상수(`INVENTORY_HOUSE.EXEMPTION_BASIS`)를 그대로 보인다 — 엔진 단계 소관.
    expect(li.textContent ?? "").not.toContain("집행기준");
  });
});
